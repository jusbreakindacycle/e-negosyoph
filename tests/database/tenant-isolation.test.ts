import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { newClient } from "./connection";
import { asAdmin, asAnon, asUser, createUser, expectError, uuid } from "./helpers";

/**
 * Tenant isolation and server-side authorisation.
 *
 * This is the mandatory negative security suite. The positive case -- "the
 * owner can see their own business" -- proves almost nothing on its own; a
 * completely open database passes it. What matters is every assertion below
 * that starts with "cannot".
 *
 * Every test runs inside a transaction that is rolled back in afterEach.
 */

let client: Client;

beforeEach(async () => {
  client = newClient();
  await client.connect();
  await client.query("begin");
});

afterEach(async () => {
  // Never COMMIT. See tests/database/helpers.ts.
  await client.query("rollback");
  await client.end();
});

async function seedTwoOwners() {
  await asAdmin(client);
  const alice = await createUser(client, `alice-${uuid()}@test.invalid`);
  const bob = await createUser(client, `bob-${uuid()}@test.invalid`);

  await asUser(client, alice);
  const { rows } = await client.query<{ id: string; name: string }>(
    "select * from public.create_business($1, $2)",
    ["Juan's Lugawan", uuid()],
  );
  const businessId = rows[0]?.id;
  if (!businessId) throw new Error("business was not created");

  return { alice, bob, businessId };
}

describe("bootstrap", () => {
  it("creates a profile and a free subscription for a new auth user", async () => {
    await asAdmin(client);
    const userId = await createUser(client, `boot-${uuid()}@test.invalid`);

    const profile = await client.query("select 1 from public.profiles where id = $1", [userId]);
    expect(profile.rowCount).toBe(1);

    const subscription = await client.query<{ plan_code: string }>(
      "select plan_code from public.user_subscriptions where user_id = $1",
      [userId],
    );
    expect(subscription.rows[0]?.plan_code).toBe("free");
  });
});

describe("positive path", () => {
  it("lets the owner read their own business", async () => {
    const { alice, businessId } = await seedTwoOwners();

    await asUser(client, alice);
    const { rows } = await client.query("select id, name from public.businesses where id = $1", [
      businessId,
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0]?.name).toBe("Juan's Lugawan");
  });

  it("creates the owner membership and the initial state in the same transaction", async () => {
    const { alice, businessId } = await seedTwoOwners();
    await asUser(client, alice);

    const membership = await client.query<{ role: string }>(
      "select role from public.business_memberships where business_id = $1 and user_id = $2",
      [businessId, alice],
    );
    expect(membership.rows[0]?.role).toBe("owner");

    const state = await client.query<{ lifecycle: string; version: number }>(
      "select lifecycle, version from public.business_state where business_id = $1",
      [businessId],
    );
    expect(state.rows[0]?.lifecycle).toBe("preparing");
    expect(state.rows[0]?.version).toBe(1);
  });

  it("writes an audit event for the creation", async () => {
    const { alice, businessId } = await seedTwoOwners();
    await asUser(client, alice);

    const { rows } = await client.query<{ action: string }>(
      "select action from public.audit_events where business_id = $1",
      [businessId],
    );
    expect(rows.map((r) => r.action)).toContain("business.created");
  });
});

// ---------------------------------------------------------------------------
// The assertions that actually matter
// ---------------------------------------------------------------------------

describe("cross-tenant isolation", () => {
  it("User B CANNOT read User A's business", async () => {
    const { bob, businessId } = await seedTwoOwners();

    await asUser(client, bob);
    const { rows } = await client.query("select id from public.businesses where id = $1", [
      businessId,
    ]);

    expect(rows).toHaveLength(0);
  });

  it("User B CANNOT read User A's membership rows", async () => {
    const { bob, businessId } = await seedTwoOwners();

    await asUser(client, bob);
    const { rows } = await client.query(
      "select id from public.business_memberships where business_id = $1",
      [businessId],
    );

    expect(rows).toHaveLength(0);
  });

  it("User B CANNOT read User A's activity, classification, location, or state", async () => {
    const { alice, bob, businessId } = await seedTwoOwners();

    await asUser(client, alice);
    await client.query("select public.save_business_activity($1, $2, $3)", [
      businessId,
      "Karinderya sa kanto",
      "fil",
    ]);

    await asUser(client, bob);
    for (const table of [
      "business_activity",
      "business_classification",
      "business_location",
      "business_state",
    ]) {
      const { rows } = await client.query(
        `select business_id from public.${table} where business_id = $1`,
        [businessId],
      );
      expect(rows, `${table} leaked to another tenant`).toHaveLength(0);
    }
  });

  it("User B CANNOT read User A's audit trail", async () => {
    const { bob, businessId } = await seedTwoOwners();

    await asUser(client, bob);
    const { rows } = await client.query(
      "select id from public.audit_events where business_id = $1",
      [businessId],
    );

    expect(rows).toHaveLength(0);
  });

  it("User B CANNOT write to User A's business through any RPC", async () => {
    const { bob, businessId } = await seedTwoOwners();
    await asUser(client, bob);

    await expectError(
      client,
      () => client.query("select public.save_business_activity($1, $2, $3)", [
        businessId,
        "hijacked",
        "en",
      ]),
      "not_authorized",
    );

    await expectError(
      client,
      () => client.query("select public.confirm_business_category($1, $2, $3, $4, $5)", [
        businessId,
        "carinderia_eatery",
        "owner_selected",
        null,
        null,
      ]),
      "not_authorized",
    );

    await expectError(
      client,
      () => client.query(
        "select public.save_business_state($1, $2, null, null, null, null, null, null, false)",
        [businessId, 1],
      ),
      "not_authorized",
    );
  });

  it("does not reveal whether a business id exists", async () => {
    const { bob } = await seedTwoOwners();
    await asUser(client, bob);

    // A real business the caller cannot see and a business that does not
    // exist at all must be indistinguishable, or the error is an oracle for
    // enumerating ids.
    await expectError(
      client,
      () => client.query("select public.save_business_activity($1, $2, $3)", [
        "99999999-9999-9999-9999-999999999999",
        "probe",
        "en",
      ]),
      "not_authorized",
    );
  });
});

describe("no direct table writes", () => {
  it("authenticated holds no INSERT, UPDATE, or DELETE on business tables", async () => {
    const { alice, businessId } = await seedTwoOwners();
    await asUser(client, alice);

    // Even the legitimate owner must go through an RPC. Grants and policies
    // fail independently, so a mistake in one does not open the other.
    await expectError(
      client,
      () => client.query("insert into public.businesses (name) values ('direct insert')"),
      "permission denied",
    );
    await expectError(
      client,
      () => client.query("update public.businesses set name = 'renamed' where id = $1", [businessId]),
      "permission denied",
    );
    await expectError(
      client,
      () => client.query("delete from public.businesses where id = $1", [businessId]),
      "permission denied",
    );
    await expectError(
      client,
      () => client.query(
        "insert into public.business_memberships (business_id, user_id, role) values ($1, $2, 'owner')",
        [businessId, alice],
      ),
      "permission denied",
    );
  });

  it("authenticated cannot grant itself membership to another business", async () => {
    const { bob, businessId } = await seedTwoOwners();
    await asUser(client, bob);

    // The most direct privilege escalation available: write yourself a
    // membership row for someone else's business.
    await expectError(
      client,
      () => client.query(
        "insert into public.business_memberships (business_id, user_id, role) values ($1, $2, 'owner')",
        [businessId, bob],
      ),
      "permission denied",
    );
  });

  it("audit events cannot be forged or altered by a client", async () => {
    const { alice, businessId } = await seedTwoOwners();
    await asUser(client, alice);

    await expectError(
      client,
      () => client.query(
        "insert into public.audit_events (business_id, action, entity_type) values ($1, 'forged', 'business')",
        [businessId],
      ),
      "permission denied",
    );
    await expectError(
      client,
      () => client.query("delete from public.audit_events where business_id = $1", [businessId]),
      "permission denied",
    );
  });
});

describe("private schema exposure is minimal", () => {
  it("authenticated CAN execute only the one helper its RLS policies need", async () => {
    // is_business_member is the sole exception, and it has to be: a policy is
    // evaluated as the querying role, so `authenticated` must be able to call
    // the function its own policies invoke. Revoking this is what broke every
    // read in the app before 20260821110000_fix_rls_predicate_grants.sql.
    //
    // It stays out of reach of clients because PostgREST only serves schemas
    // listed in api.schemas, and `private` is not one of them.
    const { alice, businessId } = await seedTwoOwners();
    await asUser(client, alice);

    const { rows } = await client.query<{ ok: boolean }>(
      "select private.is_business_member($1::uuid, $2::uuid) as ok",
      [businessId, alice],
    );
    expect(rows[0]?.ok).toBe(true);
  });

  it("authenticated CANNOT execute the authorisation, entitlement, or ledger helpers", async () => {
    const { alice, businessId } = await seedTwoOwners();
    await asUser(client, alice);

    // These are called only from inside SECURITY DEFINER RPCs, which run as
    // the definer — so the caller needs no grant, and must not have one.
    for (const call of [
      `select private.require_member('${businessId}'::uuid)`,
      `select private.active_business_limit('${alice}'::uuid)`,
      `select private.active_dataset_id('psic')`,
      `select private.claim_command('${alice}'::uuid, 'create_business', gen_random_uuid())`,
    ]) {
      await expectError(client, () => client.query(call), "permission denied");
    }
  });

  it("hides the command idempotency ledger from clients", async () => {
    const { alice } = await seedTwoOwners();
    await asUser(client, alice);

    await expectError(
      client,
      () => client.query("select * from public.command_executions"),
      "permission denied",
    );
  });
});

describe("anonymous callers", () => {
  it("cannot create a business or read any business data", async () => {
    const { businessId } = await seedTwoOwners();
    await asAnon(client);

    await expectError(
      client,
      () => client.query("select public.create_business($1, $2)", ["Anon Co", uuid()]),
      "permission denied",
    );

    // anon holds no SELECT grant at all, so this is refused at the grant
    // layer before RLS is even consulted. Two independent barriers, and the
    // outer one fires first — which is why the error is "permission denied"
    // rather than an empty result set.
    await expectError(
      client,
      () => client.query("select id from public.businesses where id = $1", [businessId]),
      "permission denied",
    );
  });

  it("cannot read reference data either", async () => {
    await asAnon(client);

    // PSIC and PSGC are public knowledge, but they are still served only to
    // signed-in users — an unauthenticated scrape has no business reason.
    await expectError(
      client,
      () => client.query("select code from public.psgc_entries limit 1"),
      "permission denied",
    );
  });
});
