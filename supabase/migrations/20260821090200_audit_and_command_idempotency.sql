-- M0 / slice 3 — append-only audit trail and command idempotency.


-- ---------------------------------------------------------------------------
-- audit_events
-- ---------------------------------------------------------------------------

create type public.audit_domain as enum (
  'shared',
  'onboarding',
  'classification',
  'location',
  'business_state'
);

create table public.audit_events (
  -- bigint identity rather than a random uuid: this is the fastest-growing
  -- table in the schema and its id never appears in a URL, so index locality
  -- matters more than opacity here.
  id bigint generated always as identity primary key,
  -- Nullable so a future account-level event has somewhere to live. A null
  -- business_id is invisible to the policy below, which is the safe default.
  business_id uuid references public.businesses (id) on delete cascade,
  actor_user_id uuid references public.profiles (id) on delete set null,
  domain public.audit_domain not null default 'shared',
  action text not null
    constraint audit_events_action_length
    check (char_length(action) between 1 and 100),
  entity_type text not null
    constraint audit_events_entity_type_length
    check (char_length(entity_type) between 1 and 60),
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);

comment on table public.audit_events is
  'Append-only history of business actions. Never write a password, token, TIN, full address, or other personal data into metadata.';

comment on column public.audit_events.metadata is
  'Small allow-listed summary only -- codes, statuses, and versions. Free text the owner typed does not belong here.';

-- No updated_at and no UPDATE/DELETE grant: an audit row records what
-- happened, so there is nothing legitimate to change about it afterwards.

create index audit_events_business_id_occurred_at_idx
  on public.audit_events (business_id, occurred_at desc);

revoke all on table public.audit_events from anon, authenticated;
grant select on table public.audit_events to authenticated;

alter table public.audit_events enable row level security;

create policy audit_events_select_business_member
  on public.audit_events
  for select
  to authenticated
  using (
    business_id is not null
    and private.is_business_member(audit_events.business_id, (select auth.uid()))
  );


-- ---------------------------------------------------------------------------
-- command_executions
-- ---------------------------------------------------------------------------
-- Duplicate-submission protection for state-changing commands (master
-- specification section 58).
--
-- The real threat here is mundane and constant on a mobile product: the
-- owner taps "Create business" twice on a slow connection, or the request
-- succeeds server-side but the response is lost and the client retries.
-- Without this table the owner silently ends up with two businesses.
--
-- The client generates a uuid per logical command attempt and reuses it
-- across retries of that same attempt. The unique constraint makes the
-- second execution a no-op that returns the first execution's result.

create table public.command_executions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  command text not null
    constraint command_executions_command_length
    check (char_length(command) between 1 and 80),
  idempotency_key uuid not null,
  -- The id of whatever the command produced, so a replay can return it.
  result_entity_id uuid,
  executed_at timestamptz not null default now(),
  constraint command_executions_unique_attempt
    unique (user_id, command, idempotency_key)
);

comment on table public.command_executions is
  'One row per successfully executed state-changing command attempt. A replay of the same idempotency key returns the original result instead of acting again.';

-- Not exposed at all. Only SECURITY DEFINER RPCs touch this table; the
-- client never needs to read its own idempotency ledger.
revoke all on table public.command_executions from anon, authenticated;


-- ---------------------------------------------------------------------------
-- private.claim_command
-- ---------------------------------------------------------------------------
-- Returns:
--   * the previously recorded result_entity_id when this exact attempt has
--     already run (replay);
--   * null after successfully claiming a fresh attempt.
--
-- Because the whole RPC runs in one transaction, a claim made here is rolled
-- back if the command later fails -- so a failed command may be retried with
-- the same key, which is the behaviour we want.

create or replace function private.claim_command(
  p_user_id uuid,
  p_command text,
  p_idempotency_key uuid
)
returns table (is_replay boolean, result_entity_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing uuid;
  v_found boolean;
begin
  select ce.result_entity_id, true
    into v_existing, v_found
  from public.command_executions ce
  where ce.user_id = p_user_id
    and ce.command = p_command
    and ce.idempotency_key = p_idempotency_key;

  if v_found then
    return query select true, v_existing;
    return;
  end if;

  insert into public.command_executions (user_id, command, idempotency_key)
  values (p_user_id, p_command, p_idempotency_key);

  return query select false, null::uuid;
end;
$$;

revoke execute on function private.claim_command(uuid, text, uuid) from public, anon, authenticated;


create or replace function private.record_command_result(
  p_user_id uuid,
  p_command text,
  p_idempotency_key uuid,
  p_result_entity_id uuid
)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.command_executions
     set result_entity_id = p_result_entity_id
   where user_id = p_user_id
     and command = p_command
     and idempotency_key = p_idempotency_key;
$$;

revoke execute on function private.record_command_result(uuid, text, uuid, uuid) from public, anon, authenticated;
