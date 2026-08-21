-- M1 — the authorised server-side commands.
--
-- `authenticated` holds no INSERT, UPDATE, or DELETE grant on any business
-- table. Every write in the product goes through one of the functions below.
--
-- Each of them enforces, in this order:
--
--   1. authentication      -- auth.uid() is not null
--   2. authority           -- private.is_business_member(...)
--   3. input validation    -- shape, length, and referential validity
--   4. concurrency         -- expected version, where state is mutable
--   5. the write           -- inside the single implicit RPC transaction
--   6. audit               -- an append-only record of what changed
--
-- Identity is ALWAYS taken from auth.uid(), never from a parameter, so a
-- caller cannot act as another user by editing a request body.
--
-- Error contract. Every failure raises a stable token the client maps to a
-- message, never a raw database string:
--
--   auth_required            42501  no session
--   not_authorized           42501  authenticated, but not a member
--   business_limit_reached   P0001  plan entitlement exhausted
--   invalid_business_name    22023  \
--   invalid_description      22023   |
--   invalid_category         22023   |- input rejected
--   invalid_location         22023   |
--   invalid_psic_code        22023  /
--   reference_unavailable    P0001  no active reference dataset
--   stale_state              40001  optimistic lock conflict


-- ---------------------------------------------------------------------------
-- private.require_member
-- ---------------------------------------------------------------------------
-- The guard every business-scoped command opens with. Returns the caller's
-- user id so the command body has it without a second auth.uid() call.
--
-- Deliberately does NOT distinguish "this business does not exist" from
-- "you are not a member of it": both raise not_authorized. Telling an
-- attacker which business ids are real is an enumeration oracle.

create or replace function private.require_member(p_business_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then
    raise exception 'auth_required' using errcode = '42501';
  end if;

  if p_business_id is null
     or not private.is_business_member(p_business_id, v_user_id) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  return v_user_id;
end;
$$;

revoke execute on function private.require_member(uuid) from public, anon, authenticated;


-- ---------------------------------------------------------------------------
-- create_business
-- ---------------------------------------------------------------------------
-- Creating a business, its owner membership, and its initial state is one
-- indivisible act. A business with no owner membership would be unreachable
-- by everyone, including the person who just created it.
--
-- SECURITY DEFINER is genuinely required: `authenticated` holds no INSERT on
-- any of the four tables written here, by design. The Supabase guidance to
-- keep SECURITY DEFINER functions out of exposed schemas cannot be followed
-- -- PostgREST can only call an RPC in an exposed schema -- so the
-- compensating controls carry the weight: the session check, identity from
-- auth.uid() only, an empty search_path with every reference schema-
-- qualified, and EXECUTE revoked from anon.
--
-- Atomicity: PostgREST runs one RPC call in one transaction, and a PL/pgSQL
-- body with no EXCEPTION block aborts that transaction on any error. All
-- writes therefore commit together or not at all. An EXCEPTION handler would
-- break exactly that property, so there is none.

create or replace function public.create_business(
  p_name text,
  p_idempotency_key uuid
)
returns public.businesses
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_name text := btrim(p_name);
  v_limit integer;
  v_active_count integer;
  v_business public.businesses;
  v_claim record;
begin
  if v_user_id is null then
    raise exception 'auth_required' using errcode = '42501';
  end if;

  if p_idempotency_key is null then
    raise exception 'invalid_idempotency_key' using errcode = '22023';
  end if;

  if v_name is null or char_length(v_name) < 2 or char_length(v_name) > 160 then
    raise exception 'invalid_business_name' using errcode = '22023';
  end if;

  -- Defensive: the auth.users trigger normally created these already.
  insert into public.profiles (id) values (v_user_id) on conflict (id) do nothing;
  insert into public.user_subscriptions (user_id, plan_code)
    values (v_user_id, 'free') on conflict (user_id) do nothing;

  -- Duplicate-submission guard. A double tap on a slow connection replays
  -- the same key and gets the first business back instead of a second one.
  select * into v_claim
  from private.claim_command(v_user_id, 'create_business', p_idempotency_key);

  if v_claim.is_replay then
    select * into v_business
    from public.businesses
    where id = v_claim.result_entity_id;

    if found then
      return v_business;
    end if;

    -- The ledger row exists but the business does not: the original attempt
    -- was rolled back after claiming. Fall through and create it properly.
  end if;

  -- Entitlement, enforced server-side against plan data. The count is taken
  -- inside this transaction; the partial unique index cannot express "at
  -- most N", so two concurrent creations are serialised by locking the
  -- subscription row first.
  perform 1 from public.user_subscriptions where user_id = v_user_id for update;

  v_limit := private.active_business_limit(v_user_id);

  if v_limit is not null then
    select count(*) into v_active_count
    from public.businesses b
    join public.business_memberships m on m.business_id = b.id
    where m.user_id = v_user_id
      and m.role = 'owner'
      and b.is_active;

    if v_active_count >= v_limit then
      raise exception 'business_limit_reached' using errcode = 'P0001';
    end if;
  end if;

  insert into public.businesses (name, created_by)
  values (v_name, v_user_id)
  returning * into v_business;

  insert into public.business_memberships (business_id, user_id, role)
  values (v_business.id, v_user_id, 'owner');

  -- Every business starts with a state row so no read path has to cope with
  -- a missing state vector. Defaults are the honest ones: preparing, and
  -- everything else unknown.
  insert into public.business_state (business_id)
  values (v_business.id);

  perform private.record_command_result(
    v_user_id, 'create_business', p_idempotency_key, v_business.id
  );

  insert into public.audit_events (
    business_id, actor_user_id, domain, action, entity_type, entity_id
  )
  values (
    v_business.id, v_user_id, 'shared', 'business.created', 'business', v_business.id
  );

  return v_business;
end;
$$;

comment on function public.create_business(text, uuid) is
  'Creates a business, its owner membership, and its initial state in one transaction. Identity comes from auth.uid() only. Idempotent per (user, key).';

revoke execute on function public.create_business(text, uuid) from public, anon;
grant execute on function public.create_business(text, uuid) to authenticated;


-- ---------------------------------------------------------------------------
-- save_business_activity
-- ---------------------------------------------------------------------------
-- Stores the owner's verbatim description of what the business does.
--
-- It stores ONLY that. The classification suggestion derived from this text
-- is not written here, because an unconfirmed suggestion is not a fact about
-- the business. The classifier is deterministic and versioned, so the same
-- suggestion is reproduced from this row whenever the screen needs it --
-- which means an interrupted onboarding resumes with the identical
-- suggestion, without ever having persisted an unconfirmed guess.

create or replace function public.save_business_activity(
  p_business_id uuid,
  p_description text,
  p_detected_language text
)
returns public.business_activity
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_member(p_business_id);
  v_description text := btrim(p_description);
  v_language text := coalesce(nullif(btrim(p_detected_language), ''), 'unknown');
  v_row public.business_activity;
begin
  if v_description is null
     or char_length(v_description) < 3
     or char_length(v_description) > 1000 then
    raise exception 'invalid_description' using errcode = '22023';
  end if;

  if v_language not in ('en', 'fil', 'taglish', 'unknown') then
    raise exception 'invalid_language' using errcode = '22023';
  end if;

  insert into public.business_activity (business_id, description, detected_language)
  values (p_business_id, v_description, v_language)
  on conflict (business_id) do update
    set description = excluded.description,
        detected_language = excluded.detected_language
  returning * into v_row;

  -- The description itself is the owner's own words and may name their
  -- household or their street. It is not copied into the audit metadata;
  -- only its length is, which is enough to explain a later change.
  insert into public.audit_events (
    business_id, actor_user_id, domain, action, entity_type, entity_id, metadata
  )
  values (
    p_business_id, v_user_id, 'onboarding', 'activity.saved', 'business_activity',
    p_business_id, jsonb_build_object('length', char_length(v_description))
  );

  return v_row;
end;
$$;

revoke execute on function public.save_business_activity(uuid, text, text) from public, anon;
grant execute on function public.save_business_activity(uuid, text, text) to authenticated;


-- ---------------------------------------------------------------------------
-- confirm_business_category
-- ---------------------------------------------------------------------------
-- The moment a suggestion becomes a fact. Only the owner's action reaches
-- this function, and the value is re-validated against the vocabulary table
-- rather than trusted from the request.

create or replace function public.confirm_business_category(
  p_business_id uuid,
  p_category_code text,
  p_source public.classification_source,
  p_confidence numeric,
  p_classifier_version text
)
returns public.business_classification
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_member(p_business_id);
  v_row public.business_classification;
  v_confidence numeric(3, 2);
begin
  if p_source is null then
    raise exception 'invalid_category' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.business_categories c
    where c.code = p_category_code and c.is_active
  ) then
    raise exception 'invalid_category' using errcode = '22023';
  end if;

  -- An owner's own choice carries no confidence score. Recording one would
  -- imply the system had an opinion about a statement of fact.
  v_confidence := case
    when p_source = 'owner_selected' then null
    when p_confidence is null then null
    when p_confidence < 0 or p_confidence > 1 then
      null
    else round(p_confidence, 2)
  end;

  insert into public.business_classification (
    business_id, category_code, category_source, category_confidence,
    category_confirmed_at, classifier_version
  )
  values (
    p_business_id, p_category_code, p_source, v_confidence,
    now(), nullif(btrim(coalesce(p_classifier_version, '')), '')
  )
  on conflict (business_id) do update
    set category_code = excluded.category_code,
        category_source = excluded.category_source,
        category_confidence = excluded.category_confidence,
        category_confirmed_at = excluded.category_confirmed_at,
        classifier_version = excluded.classifier_version
  returning * into v_row;

  insert into public.audit_events (
    business_id, actor_user_id, domain, action, entity_type, entity_id, metadata
  )
  values (
    p_business_id, v_user_id, 'classification', 'category.confirmed',
    'business_classification', p_business_id,
    jsonb_build_object('category_code', p_category_code, 'source', p_source)
  );

  return v_row;
end;
$$;

revoke execute on function public.confirm_business_category(uuid, text, public.classification_source, numeric, text) from public, anon;
grant execute on function public.confirm_business_category(uuid, text, public.classification_source, numeric, text) to authenticated;


-- ---------------------------------------------------------------------------
-- confirm_business_psic
-- ---------------------------------------------------------------------------
-- Separate from the category on purpose. The category is ours and always
-- available; PSIC depends on an external dataset that may not be loaded, and
-- the two must be able to fail independently.
--
-- A PSIC code is only accepted if it exists in the ACTIVE dataset. The client
-- cannot introduce a code the reference data does not contain.

create or replace function public.confirm_business_psic(
  p_business_id uuid,
  p_psic_code text,
  p_source public.classification_source
)
returns public.business_classification
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_member(p_business_id);
  v_dataset_id uuid := private.active_dataset_id('psic');
  v_level public.psic_level;
  v_row public.business_classification;
begin
  if v_dataset_id is null then
    raise exception 'reference_unavailable' using errcode = 'P0001';
  end if;

  if p_source is null then
    raise exception 'invalid_psic_code' using errcode = '22023';
  end if;

  select e.level into v_level
  from public.psic_entries e
  where e.dataset_id = v_dataset_id
    and e.code = btrim(p_psic_code);

  if v_level is null then
    raise exception 'invalid_psic_code' using errcode = '22023';
  end if;

  insert into public.business_classification (
    business_id, psic_status, psic_code, psic_level, psic_source,
    psic_dataset_id, psic_confirmed_at
  )
  values (
    p_business_id, 'owner_confirmed', btrim(p_psic_code), v_level, p_source,
    v_dataset_id, now()
  )
  on conflict (business_id) do update
    set psic_status = excluded.psic_status,
        psic_code = excluded.psic_code,
        psic_level = excluded.psic_level,
        psic_source = excluded.psic_source,
        psic_dataset_id = excluded.psic_dataset_id,
        psic_confirmed_at = excluded.psic_confirmed_at
  returning * into v_row;

  insert into public.audit_events (
    business_id, actor_user_id, domain, action, entity_type, entity_id, metadata
  )
  values (
    p_business_id, v_user_id, 'classification', 'psic.confirmed',
    'business_classification', p_business_id,
    jsonb_build_object(
      'psic_code', btrim(p_psic_code),
      'level', v_level,
      'dataset_id', v_dataset_id,
      'source', p_source
    )
  );

  return v_row;
end;
$$;

revoke execute on function public.confirm_business_psic(uuid, text, public.classification_source) from public, anon;
grant execute on function public.confirm_business_psic(uuid, text, public.classification_source) to authenticated;


-- ---------------------------------------------------------------------------
-- save_business_location
-- ---------------------------------------------------------------------------
-- Accepts the raw address plus whatever the resolver managed to match, and
-- re-validates every PSGC code against the active dataset AND against the
-- parent chain. A client cannot claim a barangay in a city it does not
-- belong to, and cannot claim any code at all without an active dataset.
--
-- p_confirm distinguishes "here is what we resolved" from "the owner has
-- looked at this and says it is right". Only the second sets confirmed_at.

create or replace function public.save_business_location(
  p_business_id uuid,
  p_raw_input text,
  p_normalized_address text,
  p_region_code text,
  p_province_code text,
  p_city_municipality_code text,
  p_barangay_text text,
  p_resolution_status public.location_resolution_status,
  p_resolution_source text,
  p_confidence numeric,
  p_confirm boolean
)
returns public.business_location
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_member(p_business_id);
  v_dataset_id uuid := private.active_dataset_id('psgc');
  v_raw text := btrim(p_raw_input);
  v_row public.business_location;
  v_any_code boolean := coalesce(
    p_region_code is not null
    or p_province_code is not null
    or p_city_municipality_code is not null, false
  );
  v_parent text;
begin
  if v_raw is null or char_length(v_raw) < 3 or char_length(v_raw) > 500 then
    raise exception 'invalid_location' using errcode = '22023';
  end if;

  if p_resolution_status is null then
    raise exception 'invalid_location' using errcode = '22023';
  end if;

  if v_any_code and v_dataset_id is null then
    raise exception 'reference_unavailable' using errcode = 'P0001';
  end if;

  -- Each supplied code must exist at the right level in the active dataset.
  if p_region_code is not null and not exists (
    select 1 from public.psgc_entries e
    where e.dataset_id = v_dataset_id and e.code = p_region_code and e.level = 'region'
  ) then
    raise exception 'invalid_location' using errcode = '22023';
  end if;

  if p_province_code is not null then
    select e.parent_code into v_parent
    from public.psgc_entries e
    where e.dataset_id = v_dataset_id
      and e.code = p_province_code
      and e.level = 'province';

    if not found then
      raise exception 'invalid_location' using errcode = '22023';
    end if;

    -- Hierarchy consistency, not just existence.
    if p_region_code is not null and v_parent is distinct from p_region_code then
      raise exception 'invalid_location' using errcode = '22023';
    end if;
  end if;

  if p_city_municipality_code is not null then
    select e.parent_code into v_parent
    from public.psgc_entries e
    where e.dataset_id = v_dataset_id
      and e.code = p_city_municipality_code
      and e.level in ('city', 'municipality', 'sub_municipality');

    if not found then
      raise exception 'invalid_location' using errcode = '22023';
    end if;

    -- A highly urbanised city's parent is a region, not a province, so the
    -- parent is checked against whichever code the caller supplied.
    if p_province_code is not null and v_parent is distinct from p_province_code
       and (p_region_code is null or v_parent is distinct from p_region_code) then
      raise exception 'invalid_location' using errcode = '22023';
    end if;
  end if;

  -- Confirmation requires a city or municipality. "Somewhere in Region IV-A"
  -- is not a location any requirement workflow can act on.
  if coalesce(p_confirm, false) and p_city_municipality_code is null then
    raise exception 'invalid_location' using errcode = '22023';
  end if;

  insert into public.business_location (
    business_id, raw_input, normalized_address,
    region_code, province_code, city_municipality_code,
    barangay_code, barangay_text,
    resolution_status, barangay_resolution_status,
    resolution_source, resolution_confidence, reference_dataset_id,
    resolved_at, confirmed_at
  )
  values (
    p_business_id, v_raw, nullif(btrim(coalesce(p_normalized_address, '')), ''),
    p_region_code, p_province_code, p_city_municipality_code,
    -- Barangay codes are never accepted from the client in this slice: the
    -- active dataset does not carry barangay level, and the master
    -- specification forbids guessing one. The owner's typed barangay is
    -- preserved as text so nothing they told us is lost.
    null, nullif(btrim(coalesce(p_barangay_text, '')), ''),
    p_resolution_status, 'reference_unavailable',
    nullif(btrim(coalesce(p_resolution_source, '')), ''),
    case when p_confidence between 0 and 1 then round(p_confidence, 2) else null end,
    case when v_any_code then v_dataset_id else null end,
    case when v_any_code then now() else null end,
    case when coalesce(p_confirm, false) then now() else null end
  )
  on conflict (business_id) do update
    set raw_input = excluded.raw_input,
        normalized_address = excluded.normalized_address,
        region_code = excluded.region_code,
        province_code = excluded.province_code,
        city_municipality_code = excluded.city_municipality_code,
        barangay_code = excluded.barangay_code,
        barangay_text = excluded.barangay_text,
        resolution_status = excluded.resolution_status,
        barangay_resolution_status = excluded.barangay_resolution_status,
        resolution_source = excluded.resolution_source,
        resolution_confidence = excluded.resolution_confidence,
        reference_dataset_id = excluded.reference_dataset_id,
        resolved_at = excluded.resolved_at,
        confirmed_at = excluded.confirmed_at
  returning * into v_row;

  -- The raw address is personal data and never enters the audit metadata.
  insert into public.audit_events (
    business_id, actor_user_id, domain, action, entity_type, entity_id, metadata
  )
  values (
    p_business_id, v_user_id, 'location',
    case when coalesce(p_confirm, false) then 'location.confirmed' else 'location.resolved' end,
    'business_location', p_business_id,
    jsonb_build_object(
      'resolution_status', p_resolution_status,
      'city_municipality_code', p_city_municipality_code,
      'dataset_id', case when v_any_code then v_dataset_id else null end
    )
  );

  return v_row;
end;
$$;

revoke execute on function public.save_business_location(uuid, text, text, text, text, text, text, public.location_resolution_status, text, numeric, boolean) from public, anon;
grant execute on function public.save_business_location(uuid, text, text, text, text, text, text, public.location_resolution_status, text, numeric, boolean) to authenticated;


-- ---------------------------------------------------------------------------
-- save_business_state
-- ---------------------------------------------------------------------------
-- The minimum journey answers, written under an optimistic lock.
--
-- p_expected_version is the version the client last read. A mismatch means
-- another device changed the state in between, and the write is rejected
-- with stale_state rather than silently overwriting the other device's
-- answers.

create or replace function public.save_business_state(
  p_business_id uuid,
  p_expected_version integer,
  p_lifecycle public.business_lifecycle,
  p_registration public.registration_status,
  p_has_dti_or_sec_registration public.fact_answer,
  p_has_mayors_permit public.fact_answer,
  p_has_bir_registration public.fact_answer,
  p_has_employees public.fact_answer,
  p_complete_onboarding boolean
)
returns public.business_state
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_member(p_business_id);
  v_row public.business_state;
  v_current integer;
begin
  if p_expected_version is null then
    raise exception 'invalid_version' using errcode = '22023';
  end if;

  -- Lock the row first so two concurrent writers serialise here rather than
  -- both reading the same version and both succeeding.
  select s.version into v_current
  from public.business_state s
  where s.business_id = p_business_id
  for update;

  if not found then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if v_current <> p_expected_version then
    raise exception 'stale_state' using errcode = '40001';
  end if;

  update public.business_state s
     set lifecycle = coalesce(p_lifecycle, s.lifecycle),
         registration = coalesce(p_registration, s.registration),
         has_dti_or_sec_registration =
           coalesce(p_has_dti_or_sec_registration, s.has_dti_or_sec_registration),
         has_mayors_permit = coalesce(p_has_mayors_permit, s.has_mayors_permit),
         has_bir_registration = coalesce(p_has_bir_registration, s.has_bir_registration),
         has_employees = coalesce(p_has_employees, s.has_employees),
         version = s.version + 1,
         onboarding_completed_at = case
           when coalesce(p_complete_onboarding, false) then coalesce(s.onboarding_completed_at, now())
           else s.onboarding_completed_at
         end
   where s.business_id = p_business_id
  returning * into v_row;

  insert into public.audit_events (
    business_id, actor_user_id, domain, action, entity_type, entity_id, metadata
  )
  values (
    p_business_id, v_user_id, 'business_state', 'state.updated',
    'business_state', p_business_id,
    jsonb_build_object(
      'lifecycle', v_row.lifecycle,
      'registration', v_row.registration,
      'version', v_row.version
    )
  );

  return v_row;
end;
$$;

revoke execute on function public.save_business_state(uuid, integer, public.business_lifecycle, public.registration_status, public.fact_answer, public.fact_answer, public.fact_answer, public.fact_answer, boolean) from public, anon;
grant execute on function public.save_business_state(uuid, integer, public.business_lifecycle, public.registration_status, public.fact_answer, public.fact_answer, public.fact_answer, public.fact_answer, boolean) to authenticated;
