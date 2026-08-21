-- M0 / slice 4 — versioned authoritative reference data (PSIC, PSGC).
--
-- The product rule this schema exists to enforce:
--
--     Reference data has provenance. Regulatory and statistical facts carry
--     an authority, a revision, a retrieval date, and an honest statement of
--     how complete they are.
--
-- Nothing in the application is permitted to present a classification or a
-- geographic code without being able to say where it came from and which
-- revision it belongs to. A dataset that is only partially loaded must say
-- so, so the domain layer can return UNKNOWN instead of a confident answer
-- drawn from a half-populated table.


create type public.reference_coverage as enum (
  'none',       -- schema exists, no rows loaded
  'partial',    -- some levels loaded; see known_gaps
  'complete'    -- the full published dataset is present
);

create type public.reference_verification as enum (
  'unverified',    -- loaded but not checked against the published source
  'spot_checked',  -- a sample was compared against the published source
  'verified'       -- row counts and content reconciled against the source
);


-- ---------------------------------------------------------------------------
-- reference_datasets
-- ---------------------------------------------------------------------------

create table public.reference_datasets (
  id uuid primary key default gen_random_uuid(),
  -- 'psic' | 'psgc'. Free text rather than an enum so adding a dataset
  -- (PSOC, PSCED, HS codes) is a data change, not a schema migration.
  key text not null
    constraint reference_datasets_key_format
    check (key ~ '^[a-z][a-z0-9_]{1,30}$'),
  revision text not null
    constraint reference_datasets_revision_length
    check (char_length(btrim(revision)) between 1 and 60),
  title text not null,
  authority text not null,
  source_url text not null,
  license text,
  effective_from date,
  retrieved_at timestamptz not null,
  coverage public.reference_coverage not null,
  verification public.reference_verification not null,
  -- Plain-language description of what is missing. Rendered to the owner
  -- when the domain layer has to answer UNKNOWN because of a gap.
  known_gaps text,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  constraint reference_datasets_key_revision_key unique (key, revision)
);

comment on table public.reference_datasets is
  'One row per version of an external authoritative dataset. coverage and verification are never allowed to overstate reality.';

-- Exactly one active dataset per key. Enforced by the database rather than
-- by convention, because "which PSIC is live" must never be ambiguous.
create unique index reference_datasets_one_active_per_key_idx
  on public.reference_datasets (key)
  where is_active;


-- ---------------------------------------------------------------------------
-- psic_entries — Philippine Standard Industrial Classification
-- ---------------------------------------------------------------------------

create type public.psic_level as enum (
  'section',    -- one alpha character, e.g. 'I'
  'division',   -- two digits
  'group',      -- three digits
  'class',      -- four digits
  'subclass'    -- five digits
);

create table public.psic_entries (
  dataset_id uuid not null references public.reference_datasets (id) on delete cascade,
  code text not null
    constraint psic_entries_code_length
    check (char_length(btrim(code)) between 1 and 8),
  level public.psic_level not null,
  title text not null
    constraint psic_entries_title_length
    check (char_length(btrim(title)) between 1 and 500),
  parent_code text,
  constraint psic_entries_pkey primary key (dataset_id, code)
);

comment on table public.psic_entries is
  'PSIC hierarchy for one dataset revision. A code is only meaningful together with its dataset_id.';

create index psic_entries_dataset_parent_idx
  on public.psic_entries (dataset_id, parent_code);

create index psic_entries_dataset_level_idx
  on public.psic_entries (dataset_id, level);


-- ---------------------------------------------------------------------------
-- psgc_entries — Philippine Standard Geographic Code
-- ---------------------------------------------------------------------------

create type public.psgc_level as enum (
  'region',
  'province',
  'city',
  'municipality',
  'sub_municipality',
  'barangay'
);

create table public.psgc_entries (
  dataset_id uuid not null references public.reference_datasets (id) on delete cascade,
  -- The current PSA format is a 10-digit code. Stored as text: it is an
  -- identifier with significant leading zeros, not a number.
  code text not null
    constraint psgc_entries_code_format
    check (code ~ '^[0-9]{9,10}$'),
  level public.psgc_level not null,
  name text not null
    constraint psgc_entries_name_length
    check (char_length(btrim(name)) between 1 and 200),
  parent_code text,
  constraint psgc_entries_pkey primary key (dataset_id, code)
);

comment on table public.psgc_entries is
  'PSGC hierarchy for one dataset revision. Administrative units are renamed, created, and merged between releases, so a code is only meaningful together with its dataset_id.';

create index psgc_entries_dataset_parent_idx
  on public.psgc_entries (dataset_id, parent_code);

-- Supports prefix/substring search on a normalised name during address
-- resolution. Plain btree on lower(name) covers the anchored `like 'x%'`
-- lookups the resolver actually issues; a trigram index is a later
-- optimisation to be justified by a query plan, not added speculatively.
create index psgc_entries_dataset_level_name_idx
  on public.psgc_entries (dataset_id, level, lower(name) text_pattern_ops);


-- ---------------------------------------------------------------------------
-- Data API exposure
-- ---------------------------------------------------------------------------
-- Reference data is public knowledge published under CC BY 4.0 and carries
-- no tenant dimension, so every authenticated user may read all of it.
--
-- RLS is still enabled with an explicit permissive policy rather than left
-- off. "Readable by everyone" should be a decision recorded in a policy, not
-- an absence that a future reader has to interpret.

revoke all on table public.reference_datasets from anon, authenticated;
grant select on table public.reference_datasets to authenticated;
alter table public.reference_datasets enable row level security;

create policy reference_datasets_select_all
  on public.reference_datasets for select to authenticated using (true);

revoke all on table public.psic_entries from anon, authenticated;
grant select on table public.psic_entries to authenticated;
alter table public.psic_entries enable row level security;

create policy psic_entries_select_all
  on public.psic_entries for select to authenticated using (true);

revoke all on table public.psgc_entries from anon, authenticated;
grant select on table public.psgc_entries to authenticated;
alter table public.psgc_entries enable row level security;

create policy psgc_entries_select_all
  on public.psgc_entries for select to authenticated using (true);


-- ---------------------------------------------------------------------------
-- private.active_dataset_id
-- ---------------------------------------------------------------------------
-- Every server-side reference lookup resolves the active revision through
-- this function, so switching PSIC revisions is one UPDATE rather than a
-- code deploy.

create or replace function private.active_dataset_id(p_key text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select d.id
  from public.reference_datasets d
  where d.key = p_key
    and d.is_active
  limit 1;
$$;

revoke execute on function private.active_dataset_id(text) from public, anon, authenticated;
