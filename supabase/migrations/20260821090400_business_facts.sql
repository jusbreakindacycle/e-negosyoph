-- M1 — the business fact tables the onboarding journey writes.
--
-- Design rule carried through every table here:
--
--     The database stores FACTS. It does not store DERIVED OPINIONS.
--
-- Readiness, next actions, and applicability are computed by the
-- deterministic domain layer in src/domain from these facts. Persisting a
-- derived verdict would create a second source of truth that goes stale the
-- moment a rule changes, and would make it impossible to tell "the owner
-- told us this" apart from "we concluded this".
--
-- Second design rule:
--
--     A suggestion is never silently promoted to a confirmed fact.
--
-- Every classification and location column therefore carries its source and
-- its confirmation state alongside its value.


-- ---------------------------------------------------------------------------
-- Shared vocabulary
-- ---------------------------------------------------------------------------

create type public.classification_source as enum (
  'rule_suggested',   -- produced by the deterministic classifier
  'ai_suggested',     -- produced by a model; never authoritative
  'owner_selected'    -- the owner picked or corrected it
);

create type public.psic_status as enum (
  'not_attempted',
  'awaiting_reference_data',      -- no active PSIC dataset covers this level
  'suggested',                    -- a candidate exists, owner has not confirmed
  'owner_confirmed',
  'needs_clarification'           -- the activity text was too vague to classify
);

create type public.location_resolution_status as enum (
  'not_attempted',
  'resolved',                     -- a single reference match at this level
  'ambiguous',                    -- several candidates; owner must choose
  'unresolved',                   -- no match found
  'reference_unavailable',        -- no active dataset covers this level
  'owner_selected'                -- the owner chose from a list explicitly
);

create type public.business_lifecycle as enum (
  'idea',
  'preparing',
  'registering',
  'operating',
  'inactive',
  'closed'
);

create type public.registration_status as enum (
  'unknown',
  'not_registered',
  'in_progress',
  'registered'
);

-- Three-valued, deliberately. A boolean cannot express "the owner has not
-- told us yet", and defaulting an unanswered compliance question to false
-- would let the app assert a fact nobody stated.
create type public.fact_answer as enum ('unknown', 'yes', 'no');


-- ---------------------------------------------------------------------------
-- business_categories — e-NegosyoPH's own controlled vocabulary
-- ---------------------------------------------------------------------------
-- This is NOT PSIC. The master specification (section 13) forbids collapsing
-- business_activity, business_category, and psic_classification into one
-- another.
--
--   activity  = what the owner typed, in their own words
--   category  = our product taxonomy, which drives workflow
--   PSIC      = the PSA's official statistical classification
--
-- The category is ours, so it is always available and always complete. PSIC
-- depends on an external dataset that may not be loaded. Keeping the product
-- workflow on the category means the journey still works when PSIC does not.

create table public.business_categories (
  code text primary key
    constraint business_categories_code_format
    check (code ~ '^[a-z][a-z0-9_]{1,40}$'),
  label_en text not null,
  label_fil text not null,
  description_en text not null,
  -- A POINTER, not an assertion. The PSIC section this category usually maps
  -- to, used to seed the owner's confirmation step. Nullable because some
  -- categories legitimately span sections.
  psic_section_hint text
    constraint business_categories_psic_section_hint_format
    check (psic_section_hint is null or psic_section_hint ~ '^[A-Z]$'),
  sort_order integer not null default 100,
  is_active boolean not null default true
);

comment on table public.business_categories is
  'e-NegosyoPH product taxonomy. Owned by this product, not by any agency. psic_section_hint is a suggestion for the owner to confirm, never a claim about the business.';

revoke all on table public.business_categories from anon, authenticated;
grant select on table public.business_categories to authenticated;
alter table public.business_categories enable row level security;

create policy business_categories_select_all
  on public.business_categories for select to authenticated using (true);


-- ---------------------------------------------------------------------------
-- business_activity — what the owner said, in their own words
-- ---------------------------------------------------------------------------

create table public.business_activity (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  -- Kept verbatim. This is the owner's own sentence -- "Nagbebenta ako ng
  -- lutong ulam" -- and it is the evidence behind every classification
  -- decision downstream. It is never rewritten by the system.
  description text not null
    constraint business_activity_description_length
    check (char_length(btrim(description)) between 3 and 1000),
  -- Best-effort label for how the owner wrote it, used to pick the reply
  -- language. Not a claim about the owner's identity.
  detected_language text not null default 'unknown'
    constraint business_activity_detected_language_allowed
    check (detected_language in ('en', 'fil', 'taglish', 'unknown')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on column public.business_activity.description is
  'The owner''s verbatim description. Never normalised in place -- the classifier reads it, it does not rewrite it.';

create trigger business_activity_set_updated_at
  before update on public.business_activity
  for each row execute function private.set_updated_at();


-- ---------------------------------------------------------------------------
-- business_classification
-- ---------------------------------------------------------------------------

create table public.business_classification (
  business_id uuid primary key references public.businesses (id) on delete cascade,

  -- --- product taxonomy -------------------------------------------------
  category_code text references public.business_categories (code),
  category_source public.classification_source,
  -- 0.00-1.00 from the deterministic classifier. Null when the owner chose
  -- the category themselves: an owner's statement has no "confidence".
  category_confidence numeric(3, 2)
    constraint business_classification_category_confidence_range
    check (category_confidence is null or category_confidence between 0 and 1),
  category_confirmed_at timestamptz,

  -- --- PSA PSIC ---------------------------------------------------------
  psic_status public.psic_status not null default 'not_attempted',
  psic_code text,
  psic_level public.psic_level,
  psic_source public.classification_source,
  -- Which revision this code belongs to. A PSIC code without its dataset is
  -- meaningless, so the two are written together or not at all.
  psic_dataset_id uuid references public.reference_datasets (id),
  psic_confirmed_at timestamptz,

  -- --- provenance -------------------------------------------------------
  -- The version of the deterministic classifier that produced the
  -- suggestion, so a later change in classifier behaviour is explainable.
  classifier_version text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- A confirmed category must have a value and a source. This is the
  -- constraint that makes "silently promoted a suggestion" impossible.
  constraint business_classification_category_confirmed_is_complete
    check (
      category_confirmed_at is null
      or (category_code is not null and category_source is not null)
    ),

  -- A PSIC code may only exist together with its level and its dataset.
  constraint business_classification_psic_code_has_provenance
    check (
      psic_code is null
      or (psic_level is not null and psic_dataset_id is not null and psic_source is not null)
    ),

  -- owner_confirmed requires an actual code to have been confirmed.
  constraint business_classification_psic_confirmed_is_complete
    check (
      psic_status <> 'owner_confirmed'
      or (psic_code is not null and psic_confirmed_at is not null)
    )
);

comment on table public.business_classification is
  'Classification facts for a business. category_* is the product taxonomy; psic_* is the PSA classification. Neither is confirmed until the owner says so.';

create index business_classification_category_idx
  on public.business_classification (category_code);

create trigger business_classification_set_updated_at
  before update on public.business_classification
  for each row execute function private.set_updated_at();


-- ---------------------------------------------------------------------------
-- business_location
-- ---------------------------------------------------------------------------
-- The business's place of operation. The master specification (section 14)
-- keeps this separate from the owner's residential address; that second
-- concept has no MVP workflow and so has no table.

create table public.business_location (
  business_id uuid primary key references public.businesses (id) on delete cascade,

  -- Exactly what the owner typed. Preserved so a failed resolution can be
  -- retried later against better reference data without asking again.
  raw_input text not null
    constraint business_location_raw_input_length
    check (char_length(btrim(raw_input)) between 3 and 500),
  normalized_address text,

  -- --- PSGC resolution --------------------------------------------------
  region_code text,
  province_code text,
  city_municipality_code text,
  barangay_code text,
  -- The owner's barangay as typed, held separately from barangay_code.
  -- The master specification forbids guessing a barangay, so this text may
  -- exist with a null code indefinitely.
  barangay_text text,

  resolution_status public.location_resolution_status not null default 'not_attempted',
  -- Per-level status, because the resolver routinely succeeds at city level
  -- and fails at barangay level, and the owner needs to be told exactly that.
  barangay_resolution_status public.location_resolution_status not null default 'not_attempted',
  resolution_source text,
  resolution_confidence numeric(3, 2)
    constraint business_location_resolution_confidence_range
    check (resolution_confidence is null or resolution_confidence between 0 and 1),
  reference_dataset_id uuid references public.reference_datasets (id),
  resolved_at timestamptz,
  confirmed_at timestamptz,

  -- Deliberately absent: latitude and longitude. No MVP workflow consumes a
  -- coordinate, and a business's precise location is personal data we have
  -- no present reason to hold. The columns arrive with the workflow that
  -- needs them.

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Any resolved code must be attributable to a dataset revision.
  constraint business_location_codes_have_provenance
    check (
      (region_code is null
       and province_code is null
       and city_municipality_code is null
       and barangay_code is null)
      or reference_dataset_id is not null
    ),

  -- A confirmed location must at least identify a city or municipality.
  -- Confirming "somewhere in Region IV-A" is not a usable location fact.
  constraint business_location_confirmed_is_specific
    check (confirmed_at is null or city_municipality_code is not null)
);

comment on table public.business_location is
  'Business place of operation. raw_input is never discarded; PSGC codes are only ever written together with the dataset revision they came from.';

create index business_location_city_idx
  on public.business_location (city_municipality_code);

create trigger business_location_set_updated_at
  before update on public.business_location
  for each row execute function private.set_updated_at();


-- ---------------------------------------------------------------------------
-- business_state — the state vector
-- ---------------------------------------------------------------------------
-- The master specification (section 7) forbids one global business status.
-- These columns are the minimum set of dimensions the MVP workflow actually
-- consumes. Dimensions with no consuming workflow (tax_profile, documents,
-- stock_health, obligations, representatives) are deliberately absent.

create table public.business_state (
  business_id uuid primary key references public.businesses (id) on delete cascade,

  lifecycle public.business_lifecycle not null default 'preparing',
  registration public.registration_status not null default 'unknown',

  -- Minimum journey questions. Each one exists because it changes at least
  -- one downstream action; none is collected "for the profile".
  has_dti_or_sec_registration public.fact_answer not null default 'unknown',
  has_mayors_permit public.fact_answer not null default 'unknown',
  has_bir_registration public.fact_answer not null default 'unknown',
  has_employees public.fact_answer not null default 'unknown',

  -- Optimistic concurrency. Two devices signed into the same account may
  -- both hold an onboarding screen open; the second write must be told it is
  -- stale rather than silently overwriting the first.
  version integer not null default 1
    constraint business_state_version_positive check (version >= 1),

  onboarding_completed_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.business_state is
  'The business state vector. Facts only -- readiness and next actions are derived in src/domain, never stored here.';

comment on column public.business_state.version is
  'Optimistic lock. Every mutating RPC takes an expected version and rejects a mismatch with stale_state.';

create trigger business_state_set_updated_at
  before update on public.business_state
  for each row execute function private.set_updated_at();


-- ---------------------------------------------------------------------------
-- Data API exposure
-- ---------------------------------------------------------------------------
-- SELECT only, gated on membership. Every write goes through a SECURITY
-- DEFINER RPC in the next migration.

revoke all on table public.business_activity from anon, authenticated;
grant select on table public.business_activity to authenticated;
alter table public.business_activity enable row level security;

create policy business_activity_select_member
  on public.business_activity for select to authenticated
  using (private.is_business_member(business_activity.business_id, (select auth.uid())));

revoke all on table public.business_classification from anon, authenticated;
grant select on table public.business_classification to authenticated;
alter table public.business_classification enable row level security;

create policy business_classification_select_member
  on public.business_classification for select to authenticated
  using (private.is_business_member(business_classification.business_id, (select auth.uid())));

revoke all on table public.business_location from anon, authenticated;
grant select on table public.business_location to authenticated;
alter table public.business_location enable row level security;

create policy business_location_select_member
  on public.business_location for select to authenticated
  using (private.is_business_member(business_location.business_id, (select auth.uid())));

revoke all on table public.business_state from anon, authenticated;
grant select on table public.business_state to authenticated;
alter table public.business_state enable row level security;

create policy business_state_select_member
  on public.business_state for select to authenticated
  using (private.is_business_member(business_state.business_id, (select auth.uid())));
