-- M2 — requirement discovery: reference graph + per-business progress.
--
-- Same provenance discipline as reference_data.sql (PSIC/PSGC): a
-- requirement is public reference data with a source, a version, and an
-- honest review status. Progress against it is per-business mutable state,
-- gated by the same tenancy predicate every other business_* table uses.
--
-- Requirements are NOT invented by this application. Every row seeded in
-- the companion migration cites a real source_url; where a fact (usually a
-- fee) could not be verified against a primary source, fee_status is
-- 'research_required' rather than a guessed number.


-- ---------------------------------------------------------------------------
-- audit_events gains a domain
-- ---------------------------------------------------------------------------

alter type public.audit_domain add value 'requirements';


-- ---------------------------------------------------------------------------
-- Vocabulary
-- ---------------------------------------------------------------------------

create type public.requirement_review_status as enum (
  'current',
  'outdated',
  'research_required'
);

-- Distinguishes a fee that is a plain number from one that legitimately
-- depends on a choice the owner makes (DTI's territorial scope) from one
-- that simply has not been verified against a primary source yet. Rendering
-- must treat these three differently: a client that only checks "is feePhp
-- null" cannot tell "free" apart from "we don't know".
create type public.requirement_fee_status as enum (
  'known_fixed',
  'known_by_scope',
  'research_required'
);

create type public.requirement_progress as enum (
  'not_started',
  'in_progress',
  'completed',
  'archived'
);


-- ---------------------------------------------------------------------------
-- requirements
-- ---------------------------------------------------------------------------
-- Deliberately small and flat. This is the concrete workflow the master
-- specification asks for before any generic rules engine is justified
-- (section 15): four rows, not a schema built to anticipate thousands.

create table public.requirements (
  code text primary key
    constraint requirements_code_format
    check (code ~ '^[a-z][a-z0-9_]{1,60}$'),
  title text not null,
  why_matters text not null,

  -- Applicability. NULL means "any" on that dimension -- distinct from an
  -- empty array, which would mean "applies to nothing" and is almost
  -- certainly a data-entry mistake, so it is rejected outright.
  applies_activity_categories text[],
  applies_municipality_codes text[],
  constraint requirements_applies_activity_not_empty
    check (applies_activity_categories is null or array_length(applies_activity_categories, 1) > 0),
  constraint requirements_applies_municipality_not_empty
    check (applies_municipality_codes is null or array_length(applies_municipality_codes, 1) > 0),

  required_documents text[] not null default '{}',
  required_information text[] not null default '{}',

  submitted_to_agency text not null,
  -- Mirrors src/domain/types.ts AuthorizedActor. Kept as a checked text[]
  -- rather than a Postgres enum so the two stay obviously in sync: a value
  -- here that the client doesn't recognise fails loudly in a test rather
  -- than silently rendering as "undefined".
  authorized_actors text[] not null default '{}'
    constraint requirements_authorized_actors_known
    check (
      authorized_actors <@ array[
        'business_owner',
        'business_owner_or_authorized_representative',
        'e_negosyoph'
      ]
    ),

  fee_status public.requirement_fee_status not null,
  fee_php numeric(10, 2),
  fee_notes text,
  constraint requirements_fee_known_has_amount
    check (fee_status = 'research_required' or fee_php is not null or fee_notes is not null),

  validity_days integer
    constraint requirements_validity_days_positive check (validity_days is null or validity_days > 0),

  source_url text not null,
  source_agency text not null,
  effective_from date,
  rule_version text not null,
  last_reviewed date not null,
  review_status public.requirement_review_status not null default 'current',

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.requirements is
  'Requirement reference graph. Every row cites a source_url. A fee that could not be verified against a primary source is fee_status = research_required, never a guessed number.';

comment on column public.requirements.applies_activity_categories is
  'business_categories.code values this requirement applies to, or NULL for any activity.';

comment on column public.requirements.applies_municipality_codes is
  'psgc_entries.code values (city/municipality level) this requirement applies to, or NULL for any location (e.g. a national DTI requirement).';

create trigger requirements_set_updated_at
  before update on public.requirements
  for each row execute function private.set_updated_at();

revoke all on table public.requirements from anon, authenticated;
grant select on table public.requirements to authenticated;
alter table public.requirements enable row level security;

-- Public reference data: readable by any signed-in user, same as PSIC/PSGC.
create policy requirements_select_all
  on public.requirements for select to authenticated using (true);


-- ---------------------------------------------------------------------------
-- requirement_dependencies
-- ---------------------------------------------------------------------------
-- A join table rather than a text[] column so a typo'd dependency is a
-- foreign-key violation at seed time, not a silently dangling edge the
-- domain layer discovers at runtime.

create table public.requirement_dependencies (
  requirement_code text not null references public.requirements (code) on delete cascade,
  depends_on_code text not null references public.requirements (code) on delete cascade,
  primary key (requirement_code, depends_on_code),
  constraint requirement_dependencies_no_self_reference
    check (requirement_code <> depends_on_code)
);

comment on table public.requirement_dependencies is
  'Directed edges of the requirement graph. requirement_code cannot proceed to completed until every depends_on_code is completed for the same business.';

revoke all on table public.requirement_dependencies from anon, authenticated;
grant select on table public.requirement_dependencies to authenticated;
alter table public.requirement_dependencies enable row level security;

create policy requirement_dependencies_select_all
  on public.requirement_dependencies for select to authenticated using (true);


-- ---------------------------------------------------------------------------
-- requirement_status
-- ---------------------------------------------------------------------------
-- Per-business progress. Same tenancy pattern as business_state: gated by
-- private.is_business_member, no direct client write grant, mutated only
-- through the RPC below.

create table public.requirement_status (
  business_id uuid not null references public.businesses (id) on delete cascade,
  requirement_code text not null references public.requirements (code),
  status public.requirement_progress not null default 'not_started',
  completed_at timestamptz,
  owner_notes text
    constraint requirement_status_owner_notes_length
    check (owner_notes is null or char_length(owner_notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (business_id, requirement_code),
  constraint requirement_status_completed_is_complete
    check (status <> 'completed' or completed_at is not null)
);

comment on table public.requirement_status is
  'Per-business progress against a requirement. Written only by update_requirement_status(), which enforces dependency ordering.';

create index requirement_status_business_idx on public.requirement_status (business_id);

create trigger requirement_status_set_updated_at
  before update on public.requirement_status
  for each row execute function private.set_updated_at();

revoke all on table public.requirement_status from anon, authenticated;
grant select on table public.requirement_status to authenticated;
alter table public.requirement_status enable row level security;

create policy requirement_status_select_member
  on public.requirement_status for select to authenticated
  using (private.is_business_member(requirement_status.business_id, (select auth.uid())));


-- ---------------------------------------------------------------------------
-- update_requirement_status
-- ---------------------------------------------------------------------------
-- Enforces the one invariant a client must never be able to bypass:
-- completing a requirement whose dependency is not itself completed. That
-- check happens here, server-side, against requirement_status rows the
-- client does not control directly.
--
-- Idempotent by construction (upsert), not by an idempotency-key ledger:
-- re-submitting the same status is a natural no-op update to an existing
-- row, unlike create_business, which would otherwise create a second
-- business entirely. The two problems are different in kind, not just
-- degree, so they get different solutions.

create or replace function public.update_requirement_status(
  p_business_id uuid,
  p_requirement_code text,
  p_status public.requirement_progress,
  p_owner_notes text
)
returns public.requirement_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_member(p_business_id);
  v_missing_dependency text;
  v_row public.requirement_status;
begin
  if not exists (select 1 from public.requirements r where r.code = p_requirement_code) then
    raise exception 'invalid_requirement_code' using errcode = '22023';
  end if;

  if p_status = 'completed' then
    select d.depends_on_code into v_missing_dependency
    from public.requirement_dependencies d
    where d.requirement_code = p_requirement_code
      and not exists (
        select 1
        from public.requirement_status s
        where s.business_id = p_business_id
          and s.requirement_code = d.depends_on_code
          and s.status = 'completed'
      )
    limit 1;

    if v_missing_dependency is not null then
      raise exception 'dependency_incomplete' using errcode = 'P0001';
    end if;
  end if;

  insert into public.requirement_status (
    business_id, requirement_code, status, completed_at, owner_notes
  )
  values (
    p_business_id, p_requirement_code, p_status,
    case when p_status = 'completed' then now() else null end,
    nullif(btrim(coalesce(p_owner_notes, '')), '')
  )
  on conflict (business_id, requirement_code) do update
    set status = excluded.status,
        completed_at = excluded.completed_at,
        owner_notes = excluded.owner_notes
  returning * into v_row;

  insert into public.audit_events (
    business_id, actor_user_id, domain, action, entity_type, entity_id, metadata
  )
  values (
    p_business_id, v_user_id, 'requirements', 'requirement_status.updated',
    'requirement_status', p_business_id,
    jsonb_build_object('requirement_code', p_requirement_code, 'status', p_status)
  );

  return v_row;
end;
$$;

comment on function public.update_requirement_status(uuid, text, public.requirement_progress, text) is
  'Updates a business''s progress on one requirement. Refuses to mark completed while any dependency is incomplete.';

revoke execute on function public.update_requirement_status(uuid, text, public.requirement_progress, text) from public, anon;
grant execute on function public.update_requirement_status(uuid, text, public.requirement_progress, text) to authenticated;
