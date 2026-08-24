import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { newClient } from "./connection";
import { asAdmin, asAnon, asUser, createUser, expectError, uuid } from "./helpers";

/**
 * M4 stock items: RLS/tenancy, the optimistic lock on save_stock_item, and
 * per-item upsert-by-name behavior.
 *
 * Single connection, rolled back per test -- same pattern as
 * tests/database/bmbe.test.ts.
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
    ["Juan's Sari-Sari Store", uuid()],
  );
  const businessId = rows[0]?.id;
  if (!businessId) throw new Error("business was not created");

  return { owner, businessId };
}

describe("business_stock_items — defaults", () => {
  it("a business with no stock items yet reads back as an empty set, not a default row", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    const { rows } = await client.query(
      "select 1 from public.business_stock_items where business_id = $1",
      [businessId],
    );
    expect(rows).toHaveLength(0);
  });
});

describe("save_stock_item — first save and optimistic locking", () => {
  it("creates the row on first save", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    const { rows } = await client.query<{ item_name: string; current_quantity: string; version: number }>(
      `select * from public.save_stock_item($1, $2, 1, 20, 5, null, null)`,
      [businessId, "Rice (25kg sack)"],
    );
    expect(rows[0]?.item_name).toBe("Rice (25kg sack)");
    expect(Number(rows[0]?.current_quantity)).toBe(20);
    expect(rows[0]?.version).toBe(1);
  });

  it("advances the version on a subsequent save of the same item", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await client.query(`select public.save_stock_item($1, $2, 1, 20, 5, null, null)`, [
      businessId,
      "Rice (25kg sack)",
    ]);

    const { rows } = await client.query<{ version: number; current_quantity: string }>(
      `select * from public.save_stock_item($1, $2, 1, 12, 5, null, null)`,
      [businessId, "Rice (25kg sack)"],
    );
    expect(rows[0]?.version).toBe(2);
    expect(Number(rows[0]?.current_quantity)).toBe(12);
  });

  it("two different item names on the same business are independent rows", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await client.query(`select public.save_stock_item($1, $2, 1, 20, 5, null, null)`, [
      businessId,
      "Rice (25kg sack)",
    ]);
    await client.query(`select public.save_stock_item($1, $2, 1, 3, 10, null, null)`, [
      businessId,
      "Cooking oil (1L)",
    ]);

    const { rows } = await client.query(
      "select item_name from public.business_stock_items where business_id = $1 order by item_name",
      [businessId],
    );
    expect(rows.map((r) => r.item_name)).toEqual(["Cooking oil (1L)", "Rice (25kg sack)"]);
  });

  it("rejects a stale version, same as save_bmbe_facts", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await client.query(`select public.save_stock_item($1, $2, 1, 20, 5, null, null)`, [
      businessId,
      "Rice (25kg sack)",
    ]);
    await client.query(`select public.save_stock_item($1, $2, 1, 12, 5, null, null)`, [
      businessId,
      "Rice (25kg sack)",
    ]);

    await expectError(
      client,
      () =>
        client.query(`select public.save_stock_item($1, $2, 1, 8, 5, null, null)`, [
          businessId,
          "Rice (25kg sack)",
        ]),
      "stale_state",
    );
  });

  it("rejects a negative current quantity", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await expectError(
      client,
      () =>
        client.query(`select public.save_stock_item($1, $2, 1, -1, 5, null, null)`, [
          businessId,
          "Rice (25kg sack)",
        ]),
      "invalid_stock_item",
    );
  });

  it("rejects a negative minimum quantity", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await expectError(
      client,
      () =>
        client.query(`select public.save_stock_item($1, $2, 1, 10, -5, null, null)`, [
          businessId,
          "Rice (25kg sack)",
        ]),
      "invalid_stock_item",
    );
  });

  it("rejects a negative supplier lead time", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await expectError(
      client,
      () =>
        client.query(`select public.save_stock_item($1, $2, 1, 10, 5, 'Acme', -3)`, [
          businessId,
          "Rice (25kg sack)",
        ]),
      "invalid_stock_item",
    );
  });

  it("rejects a blank item name", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await expectError(
      client,
      () => client.query(`select public.save_stock_item($1, $2, 1, 10, 5, null, null)`, [businessId, "   "]),
      "invalid_stock_item",
    );
  });

  it("accepts null current/minimum quantities -- missing facts, not an error", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    const { rows } = await client.query<{ current_quantity: string | null; minimum_quantity: string | null }>(
      `select * from public.save_stock_item($1, $2, 1, null, null, null, null)`,
      [businessId, "New item, not counted yet"],
    );
    expect(rows[0]?.current_quantity).toBeNull();
    expect(rows[0]?.minimum_quantity).toBeNull();
  });

  it("records an optional supplier name and lead time", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    const { rows } = await client.query<{ supplier_name: string; supplier_lead_time_days: number }>(
      `select * from public.save_stock_item($1, $2, 1, 20, 5, 'Acme Rice Traders', 7)`,
      [businessId, "Rice (25kg sack)"],
    );
    expect(rows[0]?.supplier_name).toBe("Acme Rice Traders");
    expect(rows[0]?.supplier_lead_time_days).toBe(7);
  });
});

describe("business_stock_items — tenancy", () => {
  it("User B cannot read User A's stock items", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);
    await client.query(`select public.save_stock_item($1, $2, 1, 20, 5, null, null)`, [
      businessId,
      "Rice (25kg sack)",
    ]);

    await asAdmin(client);
    const stranger = await createUser(client, `stranger-${uuid()}@test.invalid`);
    await asUser(client, stranger);

    const { rows } = await client.query(
      "select item_name from public.business_stock_items where business_id = $1",
      [businessId],
    );
    expect(rows).toHaveLength(0);
  });

  it("User B cannot save a stock item on User A's business", async () => {
    const { businessId } = await seedOwnerWithBusiness();

    await asAdmin(client);
    const stranger = await createUser(client, `stranger-${uuid()}@test.invalid`);
    await asUser(client, stranger);

    await expectError(
      client,
      () =>
        client.query(`select public.save_stock_item($1, $2, 1, 20, 5, null, null)`, [
          businessId,
          "Rice (25kg sack)",
        ]),
      "not_authorized",
    );
  });

  it("anon cannot call save_stock_item", async () => {
    const { businessId } = await seedOwnerWithBusiness();
    await asAnon(client);

    await expectError(
      client,
      () =>
        client.query(`select public.save_stock_item($1, $2, 1, 20, 5, null, null)`, [
          businessId,
          "Rice (25kg sack)",
        ]),
      "permission denied",
    );
  });

  it("authenticated holds no direct INSERT/UPDATE grant -- writes go only through the RPC", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await expectError(
      client,
      () =>
        client.query(
          "insert into public.business_stock_items (business_id, item_name) values ($1, 'Rice')",
          [businessId],
        ),
      "permission denied",
    );
  });
});

describe("audit trail", () => {
  it("writes an audit_events row with domain = operations for save_stock_item", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await client.query(`select public.save_stock_item($1, $2, 1, 20, 5, null, null)`, [
      businessId,
      "Rice (25kg sack)",
    ]);

    const { rows } = await client.query<{ action: string; domain: string }>(
      "select action, domain from public.audit_events where business_id = $1 and entity_type = 'business_stock_items' order by id",
      [businessId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.domain).toBe("operations");
    expect(rows[0]?.action).toBe("stock_item.saved");
  });
});
