import type { Client } from "pg";

/**
 * Helpers for the database security tests.
 *
 * ---------------------------------------------------------------------------
 * WHY THESE RUN INSIDE A ROLLED-BACK TRANSACTION
 * ---------------------------------------------------------------------------
 * There is no local Postgres on this machine (Docker is not installed), so
 * these tests run against the real Supabase project. That is acceptable ONLY
 * because every test opens a transaction and rolls it back: no user, no
 * business, and no audit row survives the run.
 *
 * Nothing here may be changed to COMMIT.
 */

/** Impersonates an authenticated user the way PostgREST does. */
export async function asUser(client: Client, userId: string): Promise<void> {
  // The claims GUC must be set BEFORE switching role: `authenticated` may not
  // have permission to set it afterwards. Supabase's auth.uid() reads 'sub'
  // out of this exact setting.
  await client.query("reset role");
  await client.query("select set_config('request.jwt.claims', $1, true)", [
    JSON.stringify({ sub: userId, role: "authenticated" }),
  ]);
  await client.query("set local role authenticated");
}

/** Drops back to the owning role for setup and assertions. */
export async function asAdmin(client: Client): Promise<void> {
  await client.query("reset role");
  await client.query("select set_config('request.jwt.claims', '', true)");
}

/** Anonymous, unauthenticated caller. */
export async function asAnon(client: Client): Promise<void> {
  await client.query("reset role");
  await client.query("select set_config('request.jwt.claims', '', true)");
  await client.query("set local role anon");
}

/**
 * Creates a confirmed auth user. The on_auth_user_created trigger fires, so
 * this also exercises profile and subscription bootstrap.
 */
export async function createUser(client: Client, email: string): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `insert into auth.users (
       instance_id, id, aud, role, email, encrypted_password,
       email_confirmed_at, created_at, updated_at,
       raw_app_meta_data, raw_user_meta_data, is_sso_user, is_anonymous
     ) values (
       '00000000-0000-0000-0000-000000000000', gen_random_uuid(),
       'authenticated', 'authenticated', $1, crypt('test-password', gen_salt('bf')),
       now(), now(), now(),
       '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, false, false
     )
     returning id`,
    [email],
  );

  const id = rows[0]?.id;
  if (!id) throw new Error(`Failed to create auth user ${email}`);
  return id;
}

let savepointCounter = 0;

/**
 * Asserts a statement fails with the expected domain token.
 *
 * "It threw" is not evidence that authorisation worked -- a typo throws too --
 * so the token is matched, not merely the failure.
 *
 * The SAVEPOINT is essential rather than decorative. In PostgreSQL a single
 * failed statement poisons the entire transaction: every statement after it
 * returns "current transaction is aborted" until rollback. Without a
 * savepoint, only the FIRST negative assertion in a test would be real and
 * every later one would pass or fail on the poisoned-transaction error
 * instead of on the security behaviour it claims to check.
 *
 * Rolling back to the savepoint restores a usable transaction, so a test can
 * make many independent negative assertions and mean all of them.
 */
export async function expectError(
  client: Client,
  statement: () => Promise<unknown>,
  expectedToken: string,
): Promise<void> {
  const name = `sp_${(savepointCounter += 1)}`;
  await client.query(`savepoint ${name}`);

  let message: string | null = null;
  try {
    await statement();
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  }

  if (message === null) {
    await client.query(`release savepoint ${name}`);
    throw new Error(`Expected "${expectedToken}" but the statement SUCCEEDED.`);
  }

  await client.query(`rollback to savepoint ${name}`);

  if (!message.includes(expectedToken)) {
    throw new Error(`Expected "${expectedToken}" but got: ${message}`);
  }
}

/** A fresh uuid for idempotency keys in tests. */
export function uuid(): string {
  return crypto.randomUUID();
}

/**
 * Hard-deletes everything a cross-connection test created.
 *
 * Used only by tests that need a REAL commit (see persistence.test.ts):
 * proving "a fresh connection reads back what was written" requires the
 * write to actually be visible outside its own transaction, which an
 * uncommitted transaction never is. Those tests trade the rollback safety
 * net for this explicit cleanup instead.
 *
 * Deleting the business first (cascades to memberships, activity,
 * classification, location, state, audit_events) and the users second
 * (cascades to profiles, subscriptions, any remaining memberships) leaves
 * nothing behind. Runs as the admin/postgres role, which bypasses RLS.
 */
export async function purgeTestData(
  client: Client,
  ids: { businessIds?: string[]; userIds?: string[] },
): Promise<void> {
  await asAdmin(client);
  if (ids.businessIds?.length) {
    await client.query("delete from public.businesses where id = any($1::uuid[])", [
      ids.businessIds,
    ]);
  }
  if (ids.userIds?.length) {
    await client.query("delete from auth.users where id = any($1::uuid[])", [ids.userIds]);
  }
}
