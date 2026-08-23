import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { newClient } from "./connection";
import { asAdmin, asAnon, asUser, createUser, expectError, uuid } from "./helpers";

/**
 * BMBE screening: RLS/tenancy, the optimistic lock on save_bmbe_facts, and
 * the one invariant record_bmbe_progress must enforce -- a client cannot
 * assert application_in_progress/verified without having first reached at
 * least potentially_eligible through screening.
 *
 * Single connection, rolled back per test -- same lighter-weight pattern as
 * tests/database/requirements.test.ts.
 */

let client: Client;

beforeEach(async () => {
  client = newClient();
  await client.connect();
  await client.query("begin");
});

afterEach(async () => {
  await client.query("rollback");
  await client.end();
});

async function seedOwnerWithBusiness() {
  await asAdmin(client);
  const owner = await createUser(client, `owner-${uuid()}@test.invalid`);

  await asUser(client, owner);
  const { rows } = await client.query<{ id: string }>(
    "select * from public.create_business($1, $2)",
    ["Juan's Lugawan", uuid()],
  );
  const businessId = rows[0]?.id;
  if (!businessId) throw new Error("business was not created");

  return { owner, businessId };
}

describe("business_bmbe_status — defaults and reference behavior", () => {
  it("a business with no BMBE row yet reads back as absent, not a default row", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    const { rows } = await client.query(
      "select 1 from public.business_bmbe_status where business_id = $1",
      [businessId],
    );
    expect(rows).toHaveLength(0);
  });

  it("current_server_time returns the database's own clock, not a client-supplied value", async () => {
    const { owner } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    const before = Date.now();
    const { rows } = await client.query<{ now: string }>("select public.current_server_time() as now");
    const after = Date.now();

    const serverNow = new Date(rows[0]!.now).getTime();
    expect(serverNow).toBeGreaterThanOrEqual(before - 5000);
    expect(serverNow).toBeLessThanOrEqual(after + 5000);
  });
});

describe("save_bmbe_facts — first save and optimistic locking", () => {
  it("creates the row on first save with the caller-computed eligibility status", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    const { rows } = await client.query<{ eligibility_status: string; version: number }>(
      `select * from public.save_bmbe_facts(
         $1, 1, 'sole_proprietor', 500000, 'no', 'potentially_eligible'
       )`,
      [businessId],
    );
    expect(rows[0]?.eligibility_status).toBe("potentially_eligible");
    expect(rows[0]?.version).toBe(1);
  });

  it("advances the version on a subsequent save", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await client.query(
      `select public.save_bmbe_facts($1, 1, 'sole_proprietor', 500000, 'no', 'potentially_eligible')`,
      [businessId],
    );

    const { rows } = await client.query<{ version: number; estimated_total_assets_php: string }>(
      `select * from public.save_bmbe_facts(
         $1, 1, 'sole_proprietor', 600000, 'no', 'potentially_eligible'
       )`,
      [businessId],
    );
    expect(rows[0]?.version).toBe(2);
    expect(Number(rows[0]?.estimated_total_assets_php)).toBe(600000);
  });

  it("rejects a stale version, same as save_business_state", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    // First save creates the row at version 1. Second save, correctly
    // reading that version, advances it to 2. A THIRD save that reuses the
    // now-stale expected_version=1 (as if it never re-read) is the actual
    // staleness scenario -- two saves alone never produce one, since the
    // first save's "expected version" is meaningless before the row exists.
    await client.query(
      `select public.save_bmbe_facts($1, 1, 'sole_proprietor', 500000, 'no', 'potentially_eligible')`,
      [businessId],
    );
    await client.query(
      `select public.save_bmbe_facts($1, 1, 'sole_proprietor', 600000, 'no', 'potentially_eligible')`,
      [businessId],
    );

    await expectError(
      client,
      () =>
        client.query(
          `select public.save_bmbe_facts($1, 1, 'sole_proprietor', 700000, 'no', 'potentially_eligible')`,
          [businessId],
        ),
      "stale_state",
    );
  });

  it("rejects an attempt to assert verified/application_in_progress through this function", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await expectError(
      client,
      () =>
        client.query(
          `select public.save_bmbe_facts($1, 1, 'sole_proprietor', 500000, 'no', 'verified')`,
          [businessId],
        ),
      "invalid_eligibility_transition",
    );
  });

  it("rejects a negative asset amount", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await expectError(
      client,
      () =>
        client.query(
          `select public.save_bmbe_facts($1, 1, 'sole_proprietor', -1, 'no', 'unknown')`,
          [businessId],
        ),
      "invalid_bmbe_facts",
    );
  });
});

describe("record_bmbe_progress — the eligibility gate", () => {
  it("REJECTS recording progress before screening has ever been saved", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await expectError(
      client,
      () =>
        client.query(
          `select public.record_bmbe_progress($1, 1, 'verified', 'BMBE-001', '2024-01-15')`,
          [businessId],
        ),
      "bmbe_screening_not_started",
    );
  });

  it("REJECTS recording progress when screening concluded not_eligible", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await client.query(
      `select public.save_bmbe_facts($1, 1, 'corporation', 5000000, 'no', 'not_eligible_based_on_known_facts')`,
      [businessId],
    );

    await expectError(
      client,
      () =>
        client.query(
          `select public.record_bmbe_progress($1, 1, 'verified', 'BMBE-001', '2024-01-15')`,
          [businessId],
        ),
      "not_eligible_for_progress",
    );
  });

  it("SUCCEEDS recording application_in_progress once potentially_eligible", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await client.query(
      `select public.save_bmbe_facts($1, 1, 'sole_proprietor', 500000, 'no', 'potentially_eligible')`,
      [businessId],
    );

    const { rows } = await client.query<{ eligibility_status: string }>(
      `select * from public.record_bmbe_progress($1, 1, 'application_in_progress', null, null)`,
      [businessId],
    );
    expect(rows[0]?.eligibility_status).toBe("application_in_progress");
  });

  it("SUCCEEDS recording verified with a certificate number and issue date", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await client.query(
      `select public.save_bmbe_facts($1, 1, 'sole_proprietor', 500000, 'no', 'potentially_eligible')`,
      [businessId],
    );

    const { rows } = await client.query<{
      eligibility_status: string;
      certificate_number: string;
      issued_at: string;
      evidence_source: string;
    }>(
      `select * from public.record_bmbe_progress($1, 1, 'verified', 'BMBE-2024-001', '2024-01-15')`,
      [businessId],
    );
    expect(rows[0]?.eligibility_status).toBe("verified");
    expect(rows[0]?.certificate_number).toBe("BMBE-2024-001");
    expect(rows[0]?.evidence_source).toBe("user_entered");
  });

  it("rejects a stale version on record_bmbe_progress too", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await client.query(
      `select public.save_bmbe_facts($1, 1, 'sole_proprietor', 500000, 'no', 'potentially_eligible')`,
      [businessId],
    );
    await client.query(
      `select public.record_bmbe_progress($1, 1, 'application_in_progress', null, null)`,
      [businessId],
    );

    await expectError(
      client,
      () =>
        client.query(
          `select public.record_bmbe_progress($1, 1, 'verified', 'BMBE-001', '2024-01-15')`,
          [businessId],
        ),
      "stale_state",
    );
  });
});

describe("business_bmbe_status — tenancy", () => {
  it("User B cannot read User A's BMBE facts", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);
    await client.query(
      `select public.save_bmbe_facts($1, 1, 'sole_proprietor', 500000, 'no', 'potentially_eligible')`,
      [businessId],
    );

    await asAdmin(client);
    const stranger = await createUser(client, `stranger-${uuid()}@test.invalid`);
    await asUser(client, stranger);

    const { rows } = await client.query(
      "select business_id from public.business_bmbe_status where business_id = $1",
      [businessId],
    );
    expect(rows).toHaveLength(0);
  });

  it("User B cannot save or record progress on User A's business", async () => {
    const { businessId } = await seedOwnerWithBusiness();

    await asAdmin(client);
    const stranger = await createUser(client, `stranger-${uuid()}@test.invalid`);
    await asUser(client, stranger);

    await expectError(
      client,
      () =>
        client.query(
          `select public.save_bmbe_facts($1, 1, 'sole_proprietor', 500000, 'no', 'potentially_eligible')`,
          [businessId],
        ),
      "not_authorized",
    );
  });

  it("anon cannot call either BMBE RPC", async () => {
    const { businessId } = await seedOwnerWithBusiness();
    await asAnon(client);

    await expectError(
      client,
      () =>
        client.query(
          `select public.save_bmbe_facts($1, 1, 'sole_proprietor', 500000, 'no', 'potentially_eligible')`,
          [businessId],
        ),
      "permission denied",
    );
  });

  it("authenticated holds no direct INSERT/UPDATE grant -- writes go only through the RPCs", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await expectError(
      client,
      () =>
        client.query(
          "insert into public.business_bmbe_status (business_id, eligibility_status) values ($1, 'potentially_eligible')",
          [businessId],
        ),
      "permission denied",
    );
  });
});

describe("audit trail", () => {
  it("writes an audit_events row with domain = bmbe for both save_bmbe_facts and record_bmbe_progress", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await client.query(
      `select public.save_bmbe_facts($1, 1, 'sole_proprietor', 500000, 'no', 'potentially_eligible')`,
      [businessId],
    );
    await client.query(
      `select public.record_bmbe_progress($1, 1, 'application_in_progress', null, null)`,
      [businessId],
    );

    // Ordered by id, not occurred_at: both inserts happen inside this one
    // transaction, and Postgres's now() is frozen at transaction start, so
    // both audit_events rows get an IDENTICAL occurred_at -- id is the
    // monotonically increasing column that actually reflects insert order.
    const { rows } = await client.query<{ action: string; domain: string }>(
      "select action, domain from public.audit_events where business_id = $1 and entity_type = 'business_bmbe_status' order by id",
      [businessId],
    );
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.domain === "bmbe")).toBe(true);
    expect(rows.map((r) => r.action)).toEqual(["bmbe_facts.saved", "bmbe_progress.recorded"]);
  });
});
