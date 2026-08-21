-- Fixes two defects found by tests/database/tenant-isolation.test.ts.
--
-- ===========================================================================
-- DEFECT 1 (critical) — RLS policies could not evaluate their own predicate
-- ===========================================================================
-- Every business-scoped policy calls private.is_business_member(). The
-- foundation migration revoked EXECUTE on that function from `authenticated`,
-- reasoning that nothing in `private` should be callable by a client.
--
-- That reasoning is wrong for this one function. A row-level security policy
-- is evaluated as the QUERYING role, not as the table owner, so
-- `authenticated` must hold EXECUTE on any function its policies call. With
-- the grant revoked, every authenticated SELECT failed with:
--
--     permission denied for function is_business_member
--
-- This was not a test artefact. It would have broken every read in the
-- application the first time a real user opened the app: the business list,
-- the home screen, the whole onboarding flow.
--
-- The fix is the narrowest grant that makes policies work:
--
--   * USAGE on schema private, and EXECUTE on is_business_member ONLY;
--   * every other private function stays revoked, because they are called
--     from inside SECURITY DEFINER RPCs, which execute as the definer and
--     therefore need no grant to the caller.
--
-- This does not expose the function through the Data API. PostgREST can only
-- reach schemas listed in api.schemas (supabase/config.toml), and `private`
-- is deliberately absent from that list. The grant is reachable only by a
-- direct database connection, which no client of this product has.
--
-- The alternative — inlining `exists (select 1 from business_memberships ...)`
-- into all seven policies — was rejected: it duplicates the tenancy rule
-- seven times, and the whole point of the helper is that the rule has exactly
-- one definition to audit.

grant usage on schema private to authenticated;

grant execute on function private.is_business_member(uuid, uuid) to authenticated;

-- Restated explicitly so the intent survives a future reader who sees the
-- schema-level USAGE grant above and wonders how wide it is. These are
-- reachable only from inside SECURITY DEFINER functions.
revoke execute on function private.require_member(uuid) from authenticated;
revoke execute on function private.claim_command(uuid, text, uuid) from authenticated;
revoke execute on function private.record_command_result(uuid, text, uuid, uuid) from authenticated;
revoke execute on function private.active_business_limit(uuid) from authenticated;
revoke execute on function private.active_dataset_id(text) from authenticated;
revoke execute on function private.set_updated_at() from authenticated;
revoke execute on function private.handle_new_user() from authenticated;

-- Future functions added to `private` must not become callable merely because
-- the schema is now usable. PostgreSQL grants EXECUTE on new functions to
-- PUBLIC by default, so that default is revoked here.
alter default privileges in schema private revoke execute on functions from public;


-- ===========================================================================
-- DEFECT 2 (defence in depth) — command_executions had RLS disabled
-- ===========================================================================
-- The table holds no grant for anon or authenticated, so it was already
-- unreachable through the Data API. But "unreachable because nobody granted
-- access" is one mistake away from reachable, and Supabase's own linter flags
-- any table in an exposed schema without RLS.
--
-- Enabling RLS with NO policy at all is a deny-all: even if someone later
-- adds a SELECT grant by accident, the rows stay invisible. SECURITY DEFINER
-- functions bypass RLS, so private.claim_command keeps working unchanged.

alter table public.command_executions enable row level security;

comment on table public.command_executions is
  'One row per successfully executed state-changing command attempt. RLS is enabled with no policy: this is a deliberate deny-all, since only SECURITY DEFINER functions may touch this table.';
