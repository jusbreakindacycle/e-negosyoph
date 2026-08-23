-- M3 — BMBE screening.
--
-- A self-contained workflow, not a reuse of M2's requirements graph (see
-- docs/plan reasoning: BMBE's screening facts and its richer state machine
-- don't fit the generic requirement_progress shape, and Phase C.1's
-- identifier/date fields on requirement_status are scheduled to land AFTER
-- this slice, not before).
--
-- The one governing rule this schema exists to enforce, from the master
-- specification section 24: NEVER EQUATE POTENTIAL ELIGIBILITY WITH
-- CERTIFICATION. eligibility_status is derived by the pure domain layer
-- from self-reported facts and can reach 'potentially_eligible' on its own;
-- it can only reach 'application_in_progress'/'verified' through an
-- explicit owner action recorded via record_bmbe_progress(), never as a
-- side effect of screening.


alter type public.audit_domain add value 'bmbe';


-- ---------------------------------------------------------------------------
-- Vocabulary
-- ---------------------------------------------------------------------------

create type public.bmbe_legal_form as enum (
  'sole_proprietor',
  'corporation',
  'partnership',
  'cooperative'
);

create type public.bmbe_eligibility_status as enum (
  'unknown',
  'potentially_eligible',
  'not_eligible_based_on_known_facts',
  'application_in_progress',
  'verified',
  'expired_needs_review'
);

-- Mirrors src/domain/requirements/types.ts's provenance discipline: M3 may
-- only ever write 'user_entered'. The other values exist so the column
-- never has to be widened later if a real verification integration
-- eventually exists -- only the CHECK constraint below moves, not the type.
create type public.evidence_source as enum (
  'user_entered',
  'document_provided',
  'authority_verified',
  'integration_verified'
);


-- ---------------------------------------------------------------------------
-- business_bmbe_status
-- ---------------------------------------------------------------------------
-- One row per business, created lazily on first save (unlike business_state,
-- which create_business always inserts -- BMBE screening is opt-in and most
-- businesses will never touch it, so there is no reason to pre-create a row
-- for every business).

create table public.business_bmbe_status (
  business_id uuid primary key references public.businesses (id) on delete cascade,

  -- --- screening inputs: owner-reported, never verified by this app -----
  legal_form public.bmbe_legal_form,
  -- Excludes land, per RA 9178's own asset test. Numeric rather than
  -- integer: an owner's estimate is not always a round peso figure.
  estimated_total_assets_php numeric(14, 2)
    constraint business_bmbe_status_assets_non_negative
    check (estimated_total_assets_php is null or estimated_total_assets_php >= 0),
  is_branch_or_subsidiary_of_large_enterprise public.fact_answer not null default 'unknown',

  -- --- derived screening result ------------------------------------------
  -- Computed by src/domain/bmbe/screening.ts and passed in by the RPC, not
  -- computed in SQL: the eligibility rule is product logic that belongs in
  -- one place, and duplicating it in PL/pgSQL would let the two drift.
  eligibility_status public.bmbe_eligibility_status not null default 'unknown',

  -- --- owner's own recorded progress, once they act beyond screening -----
  certificate_number text
    constraint business_bmbe_status_certificate_number_length
    check (certificate_number is null or char_length(certificate_number) <= 100),
  issued_at date,
  -- expires_at is deliberately NOT a column: it is derived on read as
  -- issued_at + 2 years (the well-corroborated Certificate of Authority
  -- validity period). Storing it would let a corrected issued_at leave a
  -- stale expiry behind -- the same "derive, don't duplicate" rule M1's
  -- readiness dimensions already follow.

  evidence_source public.evidence_source not null default 'user_entered'
    constraint business_bmbe_status_evidence_source_m3_scope
    check (evidence_source = 'user_entered'),

  version integer not null default 1
    constraint business_bmbe_status_version_positive check (version >= 1),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- A recorded certificate number/date without having at least reached
  -- potentially_eligible would be a contradiction: the app must not let a
  -- client assert "verified" progress on a business that failed screening.
  constraint business_bmbe_status_progress_requires_eligibility
    check (
      (certificate_number is null and issued_at is null)
      or eligibility_status in ('potentially_eligible', 'application_in_progress', 'verified', 'expired_needs_review')
    )
);

comment on table public.business_bmbe_status is
  'BMBE screening facts and owner-recorded progress. eligibility_status never reaches verified except through an explicit owner action -- see record_bmbe_progress().';

comment on column public.business_bmbe_status.estimated_total_assets_php is
  'Owner''s own estimate, excluding land, per the RA 9178 asset test. Never independently verified by this app.';

create trigger business_bmbe_status_set_updated_at
  before update on public.business_bmbe_status
  for each row execute function private.set_updated_at();

revoke all on table public.business_bmbe_status from anon, authenticated;
grant select on table public.business_bmbe_status to authenticated;
alter table public.business_bmbe_status enable row level security;

create policy business_bmbe_status_select_member
  on public.business_bmbe_status for select to authenticated
  using (private.is_business_member(business_bmbe_status.business_id, (select auth.uid())));


-- ---------------------------------------------------------------------------
-- save_bmbe_facts
-- ---------------------------------------------------------------------------
-- Answering/updating the screening questions. Frequent, low-stakes, no
-- special authority beyond membership -- the same tier as
-- save_business_activity, not confirm_business_category.
--
-- p_eligibility_status is computed by the CALLER (the pure domain function)
-- and passed in, then re-validated here only for internal consistency
-- (the progress-requires-eligibility CHECK above); the RPC does not
-- recompute the screening rule itself, so there is exactly one place that
-- rule lives.

create or replace function public.save_bmbe_facts(
  p_business_id uuid,
  p_expected_version integer,
  p_legal_form public.bmbe_legal_form,
  p_estimated_total_assets_php numeric,
  p_is_branch_or_subsidiary_of_large_enterprise public.fact_answer,
  p_eligibility_status public.bmbe_eligibility_status
)
returns public.business_bmbe_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_member(p_business_id);
  v_current integer;
  v_row public.business_bmbe_status;
begin
  if p_estimated_total_assets_php is not null and p_estimated_total_assets_php < 0 then
    raise exception 'invalid_bmbe_facts' using errcode = '22023';
  end if;

  -- A client may only ever move screening TO unknown/potentially_eligible/
  -- not_eligible via this function -- the progress states are asserted only
  -- by record_bmbe_progress(), never here.
  if p_eligibility_status not in ('unknown', 'potentially_eligible', 'not_eligible_based_on_known_facts') then
    raise exception 'invalid_eligibility_transition' using errcode = '22023';
  end if;

  select s.version into v_current
  from public.business_bmbe_status s
  where s.business_id = p_business_id
  for update;

  if not found then
    -- No row to be stale against yet: p_expected_version is meaningless
    -- before a first save. A genuine concurrent double-first-save is
    -- prevented by the primary key itself, not by a version check -- the
    -- loser gets a duplicate-key error and retries, at which point the
    -- row exists and the version-checked branch below applies normally.
    insert into public.business_bmbe_status (
      business_id, legal_form, estimated_total_assets_php,
      is_branch_or_subsidiary_of_large_enterprise, eligibility_status
    )
    values (
      p_business_id, p_legal_form, p_estimated_total_assets_php,
      p_is_branch_or_subsidiary_of_large_enterprise, p_eligibility_status
    )
    returning * into v_row;
  else
    if v_current <> p_expected_version then
      raise exception 'stale_state' using errcode = '40001';
    end if;

    update public.business_bmbe_status s
       set legal_form = p_legal_form,
           estimated_total_assets_php = p_estimated_total_assets_php,
           is_branch_or_subsidiary_of_large_enterprise = p_is_branch_or_subsidiary_of_large_enterprise,
           eligibility_status = p_eligibility_status,
           version = s.version + 1
     where s.business_id = p_business_id
    returning * into v_row;
  end if;

  insert into public.audit_events (
    business_id, actor_user_id, domain, action, entity_type, entity_id, metadata
  )
  values (
    p_business_id, v_user_id, 'bmbe', 'bmbe_facts.saved', 'business_bmbe_status',
    p_business_id, jsonb_build_object('eligibility_status', p_eligibility_status)
  );

  return v_row;
end;
$$;

comment on function public.save_bmbe_facts(uuid, integer, public.bmbe_legal_form, numeric, public.fact_answer, public.bmbe_eligibility_status) is
  'Saves BMBE screening inputs and their derived (not re-computed here) eligibility status. Cannot assert application_in_progress/verified -- see record_bmbe_progress().';

revoke execute on function public.save_bmbe_facts(uuid, integer, public.bmbe_legal_form, numeric, public.fact_answer, public.bmbe_eligibility_status) from public, anon;
grant execute on function public.save_bmbe_facts(uuid, integer, public.bmbe_legal_form, numeric, public.fact_answer, public.bmbe_eligibility_status) to authenticated;


-- ---------------------------------------------------------------------------
-- record_bmbe_progress
-- ---------------------------------------------------------------------------
-- The one place eligibility_status may move to application_in_progress or
-- verified -- a materially different, audit-worthy claim from answering
-- screening questions, kept in its own function for the same reason
-- confirm_business_category is separate from save_business_activity.
--
-- Requires the business to have already reached at least
-- potentially_eligible (enforced by the table's own CHECK constraint,
-- re-stated here for a clean error token rather than a raw constraint
-- violation).

create or replace function public.record_bmbe_progress(
  p_business_id uuid,
  p_expected_version integer,
  p_eligibility_status public.bmbe_eligibility_status,
  p_certificate_number text,
  p_issued_at date
)
returns public.business_bmbe_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_member(p_business_id);
  v_current public.business_bmbe_status;
  v_row public.business_bmbe_status;
begin
  if p_eligibility_status not in ('application_in_progress', 'verified') then
    raise exception 'invalid_eligibility_transition' using errcode = '22023';
  end if;

  select * into v_current
  from public.business_bmbe_status
  where business_id = p_business_id
  for update;

  if not found then
    raise exception 'bmbe_screening_not_started' using errcode = 'P0001';
  end if;

  if v_current.version <> p_expected_version then
    raise exception 'stale_state' using errcode = '40001';
  end if;

  if v_current.eligibility_status not in ('potentially_eligible', 'application_in_progress', 'verified', 'expired_needs_review') then
    raise exception 'not_eligible_for_progress' using errcode = 'P0001';
  end if;

  update public.business_bmbe_status s
     set eligibility_status = p_eligibility_status,
         certificate_number = nullif(btrim(coalesce(p_certificate_number, '')), ''),
         issued_at = p_issued_at,
         version = s.version + 1
   where s.business_id = p_business_id
  returning * into v_row;

  insert into public.audit_events (
    business_id, actor_user_id, domain, action, entity_type, entity_id, metadata
  )
  values (
    p_business_id, v_user_id, 'bmbe', 'bmbe_progress.recorded', 'business_bmbe_status',
    p_business_id, jsonb_build_object('eligibility_status', p_eligibility_status)
  );

  return v_row;
end;
$$;

comment on function public.record_bmbe_progress(uuid, integer, public.bmbe_eligibility_status, text, date) is
  'The owner''s own assertion of application progress or an issued Certificate of Authority. Never invoked by screening logic itself.';

revoke execute on function public.record_bmbe_progress(uuid, integer, public.bmbe_eligibility_status, text, date) from public, anon;
grant execute on function public.record_bmbe_progress(uuid, integer, public.bmbe_eligibility_status, text, date) to authenticated;
