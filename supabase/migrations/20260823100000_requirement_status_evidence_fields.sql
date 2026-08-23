-- Phase C.1 (M2 closure follow-up, scheduled immediately after M3) —
-- privacy-first identifiers and lifecycle dates on requirement_status.
--
-- The product principle this migration exists to serve: an owner should be
-- able to record what's printed on a permit/certificate WITHOUT uploading
-- the document itself. Every field here is optional -- a requirement may
-- legitimately have no useful reference number, and forcing one would be
-- exactly the kind of friction the privacy-first design forbids.
--
-- evidence_source reuses the enum type M3's BMBE migration already created
-- (public.evidence_source) rather than duplicating it: the type is
-- generically named and the meaning is identical here -- this app may only
-- ever record 'user_entered' provenance for either domain until a real
-- verification mechanism exists.
--
-- No expiration is auto-calculated here. Unlike BMBE's Certificate of
-- Authority (a single, well-corroborated 2-year rule that lives in its own
-- table), the M2 requirement catalogue spans many different permits with
-- different, mostly research_required validity periods -- section 7's
-- caution against blindly calculating expiration applies with full force.
-- expiration_date is therefore owner-entered only, exactly like issued_date.


alter table public.requirement_status
  add column identifier_number text
    constraint requirement_status_identifier_number_length
    check (identifier_number is null or char_length(identifier_number) <= 100),
  add column issued_date date,
  add column expiration_date date,
  add column evidence_source public.evidence_source not null default 'user_entered'
    constraint requirement_status_evidence_source_scope
    check (evidence_source = 'user_entered');

alter table public.requirement_status
  add constraint requirement_status_expiration_after_issued
  check (expiration_date is null or issued_date is null or expiration_date >= issued_date);

comment on column public.requirement_status.identifier_number is
  'Permit/certificate number as printed, entered by the owner. Never verified against the issuing agency by this app.';
comment on column public.requirement_status.issued_date is
  'Owner-entered. Optional -- many requirements have no single "issued" moment worth recording.';
comment on column public.requirement_status.expiration_date is
  'Owner-entered only. Never auto-calculated: this catalogue spans many requirements with different, mostly unverified validity rules (unlike BMBE''s own well-sourced 2-year rule).';


-- ---------------------------------------------------------------------------
-- record_requirement_evidence
-- ---------------------------------------------------------------------------
-- Kept separate from update_requirement_status, mirroring M3's split between
-- save_bmbe_facts (routine) and record_bmbe_progress (asserting a real
-- government-issued fact): recording an actual permit number and dates is a
-- materially different, more consequential claim than toggling a status.
--
-- Requires a requirement_status row to already exist -- the same "screen
-- before you can assert progress" ordering already established in M3, and
-- for the same reason: recording evidence for a requirement the owner has
-- never even engaged with would be a contradiction.

create or replace function public.record_requirement_evidence(
  p_business_id uuid,
  p_requirement_code text,
  p_identifier_number text,
  p_issued_date date,
  p_expiration_date date
)
returns public.requirement_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_member(p_business_id);
  v_row public.requirement_status;
begin
  if p_expiration_date is not null and p_issued_date is not null and p_expiration_date < p_issued_date then
    raise exception 'invalid_evidence_dates' using errcode = '22023';
  end if;

  update public.requirement_status s
     set identifier_number = nullif(btrim(coalesce(p_identifier_number, '')), ''),
         issued_date = p_issued_date,
         expiration_date = p_expiration_date
   where s.business_id = p_business_id
     and s.requirement_code = p_requirement_code
  returning * into v_row;

  if not found then
    raise exception 'requirement_status_not_found' using errcode = 'P0001';
  end if;

  insert into public.audit_events (
    business_id, actor_user_id, domain, action, entity_type, entity_id, metadata
  )
  values (
    p_business_id, v_user_id, 'requirements', 'requirement_evidence.recorded',
    'requirement_status', p_business_id,
    jsonb_build_object('requirement_code', p_requirement_code)
  );

  return v_row;
end;
$$;

comment on function public.record_requirement_evidence(uuid, text, text, date, date) is
  'Records an owner-entered identifier number and lifecycle dates for a requirement already being tracked. Never verified against the issuing agency.';

revoke execute on function public.record_requirement_evidence(uuid, text, text, date, date) from public, anon;
grant execute on function public.record_requirement_evidence(uuid, text, text, date, date) to authenticated;
