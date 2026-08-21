import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { newClient } from "./connection";
import { asAdmin, asUser, createUser, expectError, purgeTestData, uuid } from "./helpers";

/**
 * Persistence guarantees: optimistic concurrency and rehydration.
 *
 * ---------------------------------------------------------------------------
 * TWO TRANSACTION STRATEGIES IN THIS FILE, AND WHY
 * ---------------------------------------------------------------------------
 * "optimistic concurrency on business_state" reuses one connection's own
 * transaction and rolls it back afterwards (the pattern used everywhere else
 * under tests/database) -- a transaction always sees its own uncommitted
 * writes, so single-connection tests need nothing more.
 *
 * "cross-connection durability" cannot use that pattern. Its entire point is
 * that a SEPARATE connection -- standing in for "the app was closed and
 * reopened" -- can see the data. Postgres's own isolation rules make an
 * uncommitted transaction's writes invisible to any other connection, so
 * proving real durability requires a real COMMIT. Those tests trade the
 * rollback safety net for explicit cleanup via purgeTestData() in a finally
 * block instead, and are the reason this file exists as two describe blocks
 * with two different lifecycles rather than one shared beforeEach.
 *
 * An earlier version of this file got this wrong: it asserted "a second user
 * cannot see the first user's business" using a business that was still
 * sitting in an uncommitted transaction on another connection. That
 * assertion passed, but for the wrong reason -- the business was invisible
 * to EVERYONE, including the RLS policy being tested, not just to the second
 * user. It was a false positive. Real commits fixed that.
 */

describe("optimistic concurrency on business_state (single connection)", () => {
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

  it("the first write at version 1 succeeds and advances the version", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    const { rows } = await client.query<{ version: number; lifecycle: string }>(
      `select * from public.save_business_state(
         $1, $2, 'operating', 'not_registered', 'no', 'no', 'no', 'no', false
       )`,
      [businessId, 1],
    );

    expect(rows[0]?.version).toBe(2);
    expect(rows[0]?.lifecycle).toBe("operating");
  });

  it("a second write reusing the SAME stale version is rejected, not merged", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    // First device reads version 1, writes, moves to version 2.
    await client.query(
      `select public.save_business_state(
         $1, $2, 'operating', 'not_registered', 'no', 'no', 'no', 'no', false
       )`,
      [businessId, 1],
    );

    // Second device never re-read. It still believes the version is 1 --
    // exactly the "two devices, same business, same stale copy" scenario the
    // master specification requires to be tested (section 59).
    await expectError(
      client,
      () =>
        client.query(
          `select public.save_business_state(
             $1, $2, 'inactive', null, null, null, null, null, false
           )`,
          [businessId, 1],
        ),
      "stale_state",
    );

    // The first writer's data must still be intact -- a rejected write must
    // not have partially applied before failing.
    const { rows } = await client.query<{ lifecycle: string; version: number }>(
      "select lifecycle, version from public.business_state where business_id = $1",
      [businessId],
    );
    expect(rows[0]?.lifecycle).toBe("operating");
    expect(rows[0]?.version).toBe(2);
  });

  it("a device that re-reads before writing succeeds normally", async () => {
    // The unhappy path above must not make the ordinary path look broken:
    // read the current version, write against it, succeed.
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await client.query(
      `select public.save_business_state(
         $1, $2, 'operating', null, null, null, null, null, false
       )`,
      [businessId, 1],
    );

    const { rows: current } = await client.query<{ version: number }>(
      "select version from public.business_state where business_id = $1",
      [businessId],
    );

    const { rows } = await client.query<{ version: number }>(
      `select * from public.save_business_state(
         $1, $2, 'inactive', null, null, null, null, null, false
       )`,
      [businessId, current[0]?.version],
    );

    expect(rows[0]?.version).toBe((current[0]?.version ?? 0) + 1);
  });
});

describe("cross-connection durability (real commits, explicit cleanup)", () => {
  it("exactly one of two concurrent writers wins, never both", async () => {
    const setup = newClient();
    await setup.connect();
    let owner = "";
    let businessId = "";

    try {
      await setup.query("begin");
      await asAdmin(setup);
      owner = await createUser(setup, `owner-${uuid()}@test.invalid`);
      await asUser(setup, owner);
      const { rows } = await setup.query<{ id: string }>(
        "select * from public.create_business($1, $2)",
        ["Juan's Lugawan", uuid()],
      );
      businessId = rows[0]?.id ?? "";
      if (!businessId) throw new Error("business was not created");
      // Committed for real: two OTHER connections below must see this row,
      // and an uncommitted transaction is invisible outside itself.
      await setup.query("commit");

      // Two independent connections authenticated as the SAME owner, both
      // starting from the same version -- "two devices" for real, not two
      // sequential calls reusing one connection's transaction.
      const clientA = newClient();
      const clientB = newClient();
      await clientA.connect();
      await clientB.connect();

      const attempt = async (c: Client): Promise<"success" | "stale_state" | "other_error"> => {
        await c.query("begin");
        await asUser(c, owner);
        try {
          // save_business_state locks the row with `for update`, so whichever
          // transaction commits first serialises the other: the loser wakes
          // up from the lock wait, re-checks the version against its own
          // (now-stale) belief, and raises stale_state -- never a second
          // silent success.
          await c.query(
            `select * from public.save_business_state(
               $1, $2, 'operating', null, null, null, null, null, false
             )`,
            [businessId, 1],
          );
          await c.query("commit");
          return "success";
        } catch (error) {
          await c.query("rollback");
          const message = error instanceof Error ? error.message : String(error);
          return message.includes("stale_state") ? "stale_state" : "other_error";
        }
      };

      try {
        const results = await Promise.all([attempt(clientA), attempt(clientB)]);
        expect(results.filter((r) => r === "success")).toHaveLength(1);
        expect(results.filter((r) => r === "stale_state")).toHaveLength(1);
        expect(results).not.toContain("other_error");
      } finally {
        await clientA.end();
        await clientB.end();
      }
    } finally {
      if (businessId || owner) {
        await purgeTestData(setup, {
          businessIds: businessId ? [businessId] : [],
          userIds: owner ? [owner] : [],
        });
      }
      await setup.end();
    }
  });
});

describe("rehydration: close the app, reopen it, state is correct", () => {
  it("a fresh connection reads back everything written by the onboarding sequence", async () => {
    const setup = newClient();
    await setup.connect();
    let owner = "";
    let businessId = "";
    let cityCode = "";

    try {
      await setup.query("begin");
      await asAdmin(setup);
      owner = await createUser(setup, `owner-${uuid()}@test.invalid`);
      await asUser(setup, owner);

      // The exact sequence app/onboarding/*.tsx drives, end to end, bundled
      // into one committed transaction representing "the owner's onboarding
      // session" -- production runs each RPC as its own committed call, but
      // that only strengthens durability versus what's tested here, it does
      // not weaken it.
      const { rows: created } = await setup.query<{ id: string }>(
        "select * from public.create_business($1, $2)",
        ["Juan's Lugawan", uuid()],
      );
      businessId = created[0]?.id ?? "";
      if (!businessId) throw new Error("business was not created");

      await setup.query("select public.save_business_activity($1, $2, $3)", [
        businessId,
        "Nagbebenta ako ng lutong ulam sa tapat ng bahay",
        "fil",
      ]);

      await setup.query("select public.confirm_business_category($1, $2, $3, $4, $5)", [
        businessId,
        "carinderia_eatery",
        "rule_suggested",
        0.86,
        "activity-classifier@1.0.0",
      ]);

      const { rows: psgc } = await setup.query<{ code: string }>(
        "select code from public.psgc_entries where level = 'city' limit 1",
      );
      cityCode = psgc[0]?.code ?? "";
      if (!cityCode) throw new Error("no seeded PSGC city entry to test against");

      await setup.query(
        `select public.save_business_location(
           $1, $2, null, null, null, $3, $4,
           'resolved', 'address-resolver@1.0.0', 0.8, true
         )`,
        [businessId, "123 Rizal St, Test City", cityCode, "San Isidro"],
      );

      await setup.query(
        `select public.save_business_state(
           $1, $2, 'operating', 'not_registered', 'no', 'no', 'no', 'no', true
         )`,
        [businessId, 1],
      );

      // Committed for real -- this is "the app closes".
      await setup.query("commit");

      // --- "the app reopens": a connection with no shared state at all ---
      const reopened = newClient();
      await reopened.connect();

      try {
        await reopened.query("begin");
        await asUser(reopened, owner);

        // The identical embedded shape src/features/businesses/api.ts
        // requests in loadBusinessFacts, so this proves the query the app
        // actually runs, not a hand-picked simpler one.
        const { rows } = await reopened.query(
          `select
             b.id, b.name,
             a.description as activity_description,
             a.detected_language,
             c.category_code, c.category_confirmed_at, c.psic_status,
             l.city_municipality_code, l.confirmed_at as location_confirmed_at,
             l.barangay_text,
             s.lifecycle, s.registration, s.has_bir_registration, s.version,
             s.onboarding_completed_at
           from public.businesses b
           left join public.business_activity a on a.business_id = b.id
           left join public.business_classification c on c.business_id = b.id
           left join public.business_location l on l.business_id = b.id
           left join public.business_state s on s.business_id = b.id
           where b.id = $1`,
          [businessId],
        );

        const row = rows[0];
        expect(row).toBeDefined();
        expect(row.name).toBe("Juan's Lugawan");
        expect(row.activity_description).toBe(
          "Nagbebenta ako ng lutong ulam sa tapat ng bahay",
        );
        expect(row.category_code).toBe("carinderia_eatery");
        expect(row.category_confirmed_at).not.toBeNull();
        expect(row.city_municipality_code).toBe(cityCode);
        expect(row.location_confirmed_at).not.toBeNull();
        expect(row.barangay_text).toBe("San Isidro");
        expect(row.lifecycle).toBe("operating");
        expect(row.registration).toBe("not_registered");
        expect(row.version).toBe(2);
        expect(row.onboarding_completed_at).not.toBeNull();

        await reopened.query("rollback"); // read-only; nothing to commit
      } finally {
        await reopened.end();
      }
    } finally {
      if (businessId || owner) {
        await purgeTestData(setup, {
          businessIds: businessId ? [businessId] : [],
          userIds: owner ? [owner] : [],
        });
      }
      await setup.end();
    }
  });

  it("a second user reopening the app never sees the first user's business", async () => {
    const setup = newClient();
    await setup.connect();
    let owner = "";
    let stranger = "";
    let businessId = "";

    try {
      await setup.query("begin");
      await asAdmin(setup);
      owner = await createUser(setup, `owner-${uuid()}@test.invalid`);
      stranger = await createUser(setup, `stranger-${uuid()}@test.invalid`);

      await asUser(setup, owner);
      const { rows } = await setup.query<{ id: string }>(
        "select * from public.create_business($1, $2)",
        ["Juan's Lugawan", uuid()],
      );
      businessId = rows[0]?.id ?? "";
      if (!businessId) throw new Error("business was not created");

      // Committed for real: the business genuinely exists now, visible to
      // any connection with the authority to see it. This is what makes the
      // assertion below mean something -- an uncommitted business would be
      // invisible to the stranger for the wrong reason (isolation, not RLS).
      await setup.query("commit");

      const reopened = newClient();
      await reopened.connect();

      try {
        await reopened.query("begin");
        await asUser(reopened, stranger);
        const { rows: visible } = await reopened.query(
          "select id from public.businesses where id = $1",
          [businessId],
        );
        expect(visible).toHaveLength(0);
        await reopened.query("rollback");
      } finally {
        await reopened.end();
      }
    } finally {
      if (businessId || owner || stranger) {
        await purgeTestData(setup, {
          businessIds: businessId ? [businessId] : [],
          userIds: [owner, stranger].filter(Boolean),
        });
      }
      await setup.end();
    }
  });
});
