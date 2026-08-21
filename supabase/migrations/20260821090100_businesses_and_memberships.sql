-- M0 / slice 2 — businesses and the membership table that grants access.
--
-- Tenancy rule for the whole application:
--   a person reaches a business through business_memberships and through
--   nothing else. No other column, anywhere, confers access.
--
-- This is security invariant #1 in docs/RISK_REGISTER.md and is asserted by
-- supabase/tests/database/02_rls_isolation.test.sql.


-- ---------------------------------------------------------------------------
-- Roles
-- ---------------------------------------------------------------------------
-- One value now. The master specification lists AUTHORIZED_REPRESENTATIVE,
-- MANAGER, STAFF, and PROFESSIONAL_REVIEWER as eventual roles; each arrives
-- in the slice that actually uses it, via its own `alter type ... add value`.
-- Declaring them early would create authority values nothing enforces.

create type public.business_role as enum ('owner');


-- ---------------------------------------------------------------------------
-- businesses
-- ---------------------------------------------------------------------------
-- `name` is the everyday name the owner uses. The master specification
-- (section 10) requires legal_name / registered_name / trade_name to stay
-- separate concepts; none of them is materialised here because no MVP
-- workflow consumes them yet. Adding them now would invite the app to
-- collect legal identity it has no use for.
--
-- Classification, location, and state each live in their own 1:1 table so
-- that "what the owner told us" never blurs into "what we derived".

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null
    constraint businesses_name_length
    check (char_length(btrim(name)) between 2 and 160),
  -- A historical fact, not an access grant. Nulled rather than cascaded so
  -- deleting an account never destroys the business record.
  created_by uuid references public.profiles (id) on delete set null,
  -- Soft lifecycle flag used by the entitlement ceiling. A closed business
  -- must stop consuming an active-business slot without being destroyed.
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.businesses is
  'A business owned by one or more members. Visibility comes only from business_memberships.';

create index businesses_created_by_active_idx
  on public.businesses (created_by)
  where is_active;

create trigger businesses_set_updated_at
  before update on public.businesses
  for each row execute function private.set_updated_at();


-- ---------------------------------------------------------------------------
-- business_memberships
-- ---------------------------------------------------------------------------

create table public.business_memberships (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.business_role not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint business_memberships_business_id_user_id_key
    unique (business_id, user_id)
);

comment on table public.business_memberships is
  'The single source of authority for which user may access which business.';

-- The unique constraint above indexes (business_id, user_id), which is what
-- the RLS predicate on businesses probes. This second index covers the other
-- direction -- "list the businesses I belong to" -- and the user_id FK.
create index business_memberships_user_id_business_id_idx
  on public.business_memberships (user_id, business_id);

create trigger business_memberships_set_updated_at
  before update on public.business_memberships
  for each row execute function private.set_updated_at();


-- ---------------------------------------------------------------------------
-- Membership predicate
-- ---------------------------------------------------------------------------
-- Every business-scoped RLS policy and every business-scoped RPC calls this
-- one function. Centralising it means the tenancy rule has exactly one
-- definition to audit, and a future role/authority refinement changes one
-- place rather than fifteen policies.
--
-- STABLE, not VOLATILE: the planner may cache it per statement.
-- SECURITY DEFINER so it can read business_memberships without recursing
-- through that table's own RLS policy.

create or replace function private.is_business_member(p_business_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_memberships m
    where m.business_id = p_business_id
      and m.user_id = p_user_id
  );
$$;

revoke execute on function private.is_business_member(uuid, uuid) from public, anon, authenticated;

comment on function private.is_business_member(uuid, uuid) is
  'The single tenancy predicate. A null p_user_id yields false, so an unauthenticated caller never matches.';


-- ---------------------------------------------------------------------------
-- Data API exposure
-- ---------------------------------------------------------------------------
-- SELECT only, on both tables. `authenticated` holds no INSERT, UPDATE, or
-- DELETE anywhere in this schema: every write goes through a SECURITY
-- DEFINER RPC. Grants and policies therefore fail independently, so a
-- mistake in one does not open the other.

revoke all on table public.businesses from anon, authenticated;
grant select on table public.businesses to authenticated;

revoke all on table public.business_memberships from anon, authenticated;
grant select on table public.business_memberships to authenticated;


-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
-- auth.uid() is wrapped in a scalar subquery throughout so the planner
-- evaluates it once per query rather than once per row.
--
-- auth.role() is never used: it is deprecated and it returns 'authenticated'
-- for anonymous sign-ins too. The TO clause is the correct way to target a
-- role, always paired with an ownership predicate.

alter table public.businesses enable row level security;

create policy businesses_select_member
  on public.businesses
  for select
  to authenticated
  using (private.is_business_member(businesses.id, (select auth.uid())));

alter table public.business_memberships enable row level security;

-- You see your own memberships only. The MVP has no invitations, so nothing
-- needs a view of co-members; the representatives slice will widen this with
-- its own policy and its own tests.
create policy business_memberships_select_own
  on public.business_memberships
  for select
  to authenticated
  using ((select auth.uid()) = user_id);
