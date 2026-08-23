import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Client } from "pg";

import { newClient } from "./connection";
import { asAdmin, asAnon, asUser, createUser, expectError, uuid } from "./helpers";

/**
 * The requirement graph: RLS, tenancy, and the one invariant a client must
 * never be able to bypass -- completing a requirement whose dependency is
 * not itself completed.
 *
 * Single connection, rolled back per test -- no cross-connection durability
 * property is being tested here, so the lighter-weight pattern from
 * tenant-isolation.test.ts applies, not persistence.test.ts's commit model.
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

describe("requirements / requirement_dependencies — public reference data", () => {
  it("Pasig's four seeded requirements and their dependency edges are present", async () => {
    // Scoped to the pasig_/dti_ prefixes specifically: the M2 extension adds
    // Makati, Mandaluyong, and Quezon City rows to this same table, so an
    // unscoped count would break every time the catalogue legitimately
    // grows. See "multi-LGU catalogue" below for the assertions over the
    // full table.
    const { owner } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    const { rows } = await client.query<{ code: string }>(
      "select code from public.requirements where code ~ '^(dti|pasig)_' order by code",
    );
    expect(rows.map((r) => r.code)).toEqual([
      "dti_business_name_registration",
      "pasig_barangay_clearance",
      "pasig_mayors_business_permit",
      "pasig_sanitary_health_permit",
    ]);

    const { rows: deps } = await client.query(
      "select requirement_code, depends_on_code from public.requirement_dependencies where requirement_code ~ '^pasig_' order by requirement_code",
    );
    expect(deps).toHaveLength(3);
  });

  it("is readable by any authenticated user, like PSIC/PSGC", async () => {
    const { owner } = await seedOwnerWithBusiness();
    await asUser(client, owner);
    const { rows } = await client.query("select code from public.requirements limit 1");
    expect(rows.length).toBeGreaterThan(0);
  });

  it("is denied to anonymous callers", async () => {
    await asAnon(client);
    await expectError(
      client,
      () => client.query("select code from public.requirements limit 1"),
      "permission denied",
    );
    await expectError(
      client,
      () => client.query("select requirement_code from public.requirement_dependencies limit 1"),
      "permission denied",
    );
  });

  it("rejects a dangling dependency at the foreign-key layer", async () => {
    await asAdmin(client);
    await expectError(
      client,
      () =>
        client.query(
          "insert into public.requirement_dependencies (requirement_code, depends_on_code) values ('dti_business_name_registration', 'does_not_exist')",
        ),
      "violates foreign key constraint",
    );
  });

  it("rejects a self-referencing dependency", async () => {
    await asAdmin(client);
    await expectError(
      client,
      () =>
        client.query(
          "insert into public.requirement_dependencies (requirement_code, depends_on_code) values ('dti_business_name_registration', 'dti_business_name_registration')",
        ),
      "requirement_dependencies_no_self_reference",
    );
  });
});

describe("requirement_status — tenancy", () => {
  it("User B cannot read User A's requirement progress", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);
    await client.query(
      "select public.update_requirement_status($1, $2, 'in_progress', null)",
      [businessId, "dti_business_name_registration"],
    );

    await asAdmin(client);
    const stranger = await createUser(client, `stranger-${uuid()}@test.invalid`);
    await asUser(client, stranger);

    const { rows } = await client.query(
      "select requirement_code from public.requirement_status where business_id = $1",
      [businessId],
    );
    expect(rows).toHaveLength(0);
  });

  it("User B cannot update User A's requirement progress through the RPC", async () => {
    const { businessId } = await seedOwnerWithBusiness();

    await asAdmin(client);
    const stranger = await createUser(client, `stranger-${uuid()}@test.invalid`);
    await asUser(client, stranger);

    await expectError(
      client,
      () =>
        client.query("select public.update_requirement_status($1, $2, 'in_progress', null)", [
          businessId,
          "dti_business_name_registration",
        ]),
      "not_authorized",
    );
  });

  it("anon cannot call update_requirement_status at all", async () => {
    const { businessId } = await seedOwnerWithBusiness();
    await asAnon(client);

    await expectError(
      client,
      () =>
        client.query("select public.update_requirement_status($1, $2, 'in_progress', null)", [
          businessId,
          "dti_business_name_registration",
        ]),
      "permission denied",
    );
  });
});

describe("update_requirement_status — dependency ordering is enforced server-side", () => {
  it("REJECTS marking a requirement completed while its dependency is not_started", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    // pasig_barangay_clearance depends on dti_business_name_registration,
    // which has not been touched at all yet.
    await expectError(
      client,
      () =>
        client.query("select public.update_requirement_status($1, $2, 'completed', null)", [
          businessId,
          "pasig_barangay_clearance",
        ]),
      "dependency_incomplete",
    );

    // The rejected write must not have partially applied.
    const { rows } = await client.query(
      "select status from public.requirement_status where business_id = $1 and requirement_code = $2",
      [businessId, "pasig_barangay_clearance"],
    );
    expect(rows).toHaveLength(0);
  });

  it("REJECTS completion when the dependency is merely in_progress, not completed", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await client.query("select public.update_requirement_status($1, $2, 'in_progress', null)", [
      businessId,
      "dti_business_name_registration",
    ]);

    await expectError(
      client,
      () =>
        client.query("select public.update_requirement_status($1, $2, 'completed', null)", [
          businessId,
          "pasig_barangay_clearance",
        ]),
      "dependency_incomplete",
    );
  });

  it("SUCCEEDS once the dependency is genuinely completed", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await client.query("select public.update_requirement_status($1, $2, 'completed', null)", [
      businessId,
      "dti_business_name_registration",
    ]);

    const { rows } = await client.query<{ status: string }>(
      "select * from public.update_requirement_status($1, $2, 'completed', null)",
      [businessId, "pasig_barangay_clearance"],
    );
    expect(rows[0]?.status).toBe("completed");
  });

  it("rejects an unknown requirement code", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await expectError(
      client,
      () =>
        client.query("select public.update_requirement_status($1, $2, 'in_progress', null)", [
          businessId,
          "not_a_real_requirement",
        ]),
      "invalid_requirement_code",
    );
  });
});

describe("update_requirement_status — idempotent re-submission", () => {
  it("marking the same status twice is a safe no-op, not a duplicate row or an error", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await client.query("select public.update_requirement_status($1, $2, 'in_progress', null)", [
      businessId,
      "dti_business_name_registration",
    ]);
    await client.query("select public.update_requirement_status($1, $2, 'in_progress', null)", [
      businessId,
      "dti_business_name_registration",
    ]);

    const { rows } = await client.query(
      "select status from public.requirement_status where business_id = $1 and requirement_code = $2",
      [businessId, "dti_business_name_registration"],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe("in_progress");
  });
});

describe("update_requirement_status — audit trail", () => {
  it("writes an audit_events row with domain = requirements for every status change", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await client.query("select public.update_requirement_status($1, $2, 'in_progress', null)", [
      businessId,
      "dti_business_name_registration",
    ]);

    const { rows } = await client.query<{ action: string; domain: string }>(
      "select action, domain from public.audit_events where business_id = $1 and entity_type = 'requirement_status'",
      [businessId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.domain).toBe("requirements");
    expect(rows[0]?.action).toBe("requirement_status.updated");
  });
});

describe("no direct table writes on requirement_status", () => {
  it("authenticated holds no INSERT/UPDATE grant -- writes go only through the RPC", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await expectError(
      client,
      () =>
        client.query(
          "insert into public.requirement_status (business_id, requirement_code, status) values ($1, $2, 'completed')",
          [businessId, "dti_business_name_registration"],
        ),
      "permission denied",
    );
  });
});

// ---------------------------------------------------------------------------
// M2 extension: multi-LGU data integrity
// ---------------------------------------------------------------------------
// Everything below tests the SAME schema and the SAME RPC used for Pasig --
// no migration in this extension touched requirements, requirement_dependencies,
// requirement_status, or update_requirement_status. These tests exist to
// prove that claim rather than assume it: real Makati/Mandaluyong/QC rows
// exercising the identical code path Pasig's rows do.

describe("multi-LGU catalogue — data integrity", () => {
  it("every seeded requirement has a non-null source_url", async () => {
    const { owner } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    const { rows } = await client.query<{ code: string }>(
      "select code from public.requirements where source_url is null or btrim(source_url) = ''",
    );
    expect(rows).toEqual([]);
  });

  it("seeded all four LGUs' requirements (Pasig, Makati, Mandaluyong, Quezon City)", async () => {
    const { owner } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    const { rows } = await client.query<{ prefix: string; n: string }>(
      `select
         (regexp_match(code, '^(pasig|makati|mandaluyong|qc)_'))[1] as prefix,
         count(*) as n
       from public.requirements
       where code ~ '^(pasig|makati|mandaluyong|qc)_'
       group by 1
       order by 1`,
    );
    expect(rows).toEqual([
      { prefix: "makati", n: "3" },
      { prefix: "mandaluyong", n: "3" },
      { prefix: "pasig", n: "3" },
      { prefix: "qc", n: "3" },
    ]);
  });

  it("no dependency edge crosses between two different LGUs' chains", async () => {
    const { owner } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    const { rows } = await client.query(
      `select d.requirement_code, d.depends_on_code
       from public.requirement_dependencies d
       where
         (regexp_match(d.requirement_code, '^(pasig|makati|mandaluyong|qc)_'))[1]
         is distinct from
         (regexp_match(d.depends_on_code, '^(pasig|makati|mandaluyong|qc)_'))[1]
         and d.depends_on_code !~ '^dti_'`,
    );
    // The only legitimate cross-prefix edge is "-> dti_...", filtered out
    // above; anything left over would be a genuine cross-LGU data bug.
    expect(rows).toEqual([]);
  });

  it("every LGU-specific requirement is scoped to exactly one municipality code", async () => {
    const { owner } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    const { rows } = await client.query(
      `select code from public.requirements
       where code ~ '^(pasig|makati|mandaluyong|qc)_'
         and array_length(applies_municipality_codes, 1) is distinct from 1`,
    );
    expect(rows).toEqual([]);
  });
});

describe("multi-LGU — tenancy and dependency enforcement re-confirmed for Makati", () => {
  it("User B cannot read User A's Makati requirement progress", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);
    await client.query("select public.update_requirement_status($1, $2, 'in_progress', null)", [
      businessId,
      "makati_barangay_clearance",
    ]);

    await asAdmin(client);
    const stranger = await createUser(client, `stranger-${uuid()}@test.invalid`);
    await asUser(client, stranger);

    const { rows } = await client.query(
      "select requirement_code from public.requirement_status where business_id = $1",
      [businessId],
    );
    expect(rows).toHaveLength(0);
  });

  it("REJECTS completing Makati's Mayor's Permit while its barangay clearance is not_started", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await expectError(
      client,
      () =>
        client.query("select public.update_requirement_status($1, $2, 'completed', null)", [
          businessId,
          "makati_mayors_business_permit",
        ]),
      "dependency_incomplete",
    );
  });

  it("SUCCEEDS completing Makati's chain once each dependency is genuinely completed, in order", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await client.query("select public.update_requirement_status($1, $2, 'completed', null)", [
      businessId,
      "dti_business_name_registration",
    ]);
    await client.query("select public.update_requirement_status($1, $2, 'completed', null)", [
      businessId,
      "makati_barangay_clearance",
    ]);

    const { rows } = await client.query<{ status: string }>(
      "select * from public.update_requirement_status($1, $2, 'completed', null)",
      [businessId, "makati_mayors_business_permit"],
    );
    expect(rows[0]?.status).toBe("completed");
  });
});

// ---------------------------------------------------------------------------
// Phase C.1 (M2 closure follow-up): identifiers and lifecycle dates
// ---------------------------------------------------------------------------

describe("record_requirement_evidence", () => {
  it("REJECTS recording evidence before the requirement has ever been touched", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await expectError(
      client,
      () =>
        client.query(
          `select public.record_requirement_evidence($1, $2, 'DTI-001', '2026-01-01', null)`,
          [businessId, "dti_business_name_registration"],
        ),
      "requirement_status_not_found",
    );
  });

  it("SUCCEEDS recording an identifier and issue date once a status row exists", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await client.query("select public.update_requirement_status($1, $2, 'in_progress', null)", [
      businessId,
      "dti_business_name_registration",
    ]);

    const { rows } = await client.query<{
      identifier_number: string;
      issued_date: string;
      expiration_date: string | null;
      evidence_source: string;
    }>(
      `select * from public.record_requirement_evidence($1, $2, 'DTI-2026-00123', '2026-01-15', '2031-01-15')`,
      [businessId, "dti_business_name_registration"],
    );
    expect(rows[0]?.identifier_number).toBe("DTI-2026-00123");
    expect(rows[0]?.evidence_source).toBe("user_entered");
  });

  it("allows every field to be optional -- omitting all of them is not an error", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await client.query("select public.update_requirement_status($1, $2, 'in_progress', null)", [
      businessId,
      "dti_business_name_registration",
    ]);

    const { rows } = await client.query<{ identifier_number: string | null }>(
      `select * from public.record_requirement_evidence($1, $2, null, null, null)`,
      [businessId, "dti_business_name_registration"],
    );
    expect(rows[0]?.identifier_number).toBeNull();
  });

  it("rejects an expiration date before the issued date", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);

    await client.query("select public.update_requirement_status($1, $2, 'in_progress', null)", [
      businessId,
      "dti_business_name_registration",
    ]);

    await expectError(
      client,
      () =>
        client.query(
          `select public.record_requirement_evidence($1, $2, 'DTI-001', '2026-06-01', '2026-01-01')`,
          [businessId, "dti_business_name_registration"],
        ),
      "invalid_evidence_dates",
    );
  });

  it("User B cannot record evidence on User A's requirement", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);
    await client.query("select public.update_requirement_status($1, $2, 'in_progress', null)", [
      businessId,
      "dti_business_name_registration",
    ]);

    await asAdmin(client);
    const stranger = await createUser(client, `stranger-${uuid()}@test.invalid`);
    await asUser(client, stranger);

    await expectError(
      client,
      () =>
        client.query(
          `select public.record_requirement_evidence($1, $2, 'DTI-001', '2026-01-01', null)`,
          [businessId, "dti_business_name_registration"],
        ),
      "not_authorized",
    );
  });

  it("anon cannot call it at all", async () => {
    const { businessId } = await seedOwnerWithBusiness();
    await asAnon(client);

    await expectError(
      client,
      () =>
        client.query(
          `select public.record_requirement_evidence($1, $2, 'DTI-001', '2026-01-01', null)`,
          [businessId, "dti_business_name_registration"],
        ),
      "permission denied",
    );
  });

  it("writes an audit_events row with domain = requirements", async () => {
    const { owner, businessId } = await seedOwnerWithBusiness();
    await asUser(client, owner);
    await client.query("select public.update_requirement_status($1, $2, 'in_progress', null)", [
      businessId,
      "dti_business_name_registration",
    ]);
    await client.query(
      `select public.record_requirement_evidence($1, $2, 'DTI-001', '2026-01-01', null)`,
      [businessId, "dti_business_name_registration"],
    );

    const { rows } = await client.query<{ action: string; domain: string }>(
      "select action, domain from public.audit_events where business_id = $1 and action = 'requirement_evidence.recorded'",
      [businessId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.domain).toBe("requirements");
  });
});
