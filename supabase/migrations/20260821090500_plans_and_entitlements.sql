-- M1 — entitlement architecture, without billing.
--
-- The master specification (section 21) is explicit: "Free: 1 active
-- business. Paid: unlimited businesses. But this is an entitlement decision,
-- not an MVP database hard-code. Do not implement the old three-business
-- ceiling."
--
-- So the ceiling lives in a `plans` row, not in a constant inside a function.
-- Changing the free tier from 1 to 2 businesses must be an UPDATE, not a
-- migration and a redeploy.
--
-- No billing, no payment provider, no trial clock is implemented here. Only
-- the enforcement point, so that when subscriptions arrive they change data
-- rather than architecture.


create table public.plans (
  code text primary key
    constraint plans_code_format check (code ~ '^[a-z][a-z0-9_]{1,30}$'),
  name text not null,
  -- null means unlimited. The distinction between "unlimited" and "zero"
  -- must be representable, which rules out using 0 as a sentinel.
  max_active_businesses integer
    constraint plans_max_active_businesses_positive
    check (max_active_businesses is null or max_active_businesses >= 1),
  -- Named capabilities this plan grants. Read server-side only. The client
  -- may render from it, but a client-side check is never the enforcement.
  entitlements jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

comment on table public.plans is
  'Commercial packaging as data. Pricing is deliberately absent: it is a founder decision that has not been made, and an unpriced plan is better than an invented price.';

-- The free tier. "STARTING RIGHT IS FREE" (master specification section 25):
-- the entire Navigator journey -- assessment, classification, location,
-- readiness, next actions -- is granted here, not sold.
insert into public.plans (code, name, max_active_businesses, entitlements) values
  ('free', 'Navigator', 1, jsonb_build_object(
     'navigator',            true,
     'business_assessment',  true,
     'classification',       true,
     'location',             true,
     'readiness',            true,
     'next_actions',         true,
     'operations',           false,
     'records',              false,
     'tax_readiness',        false,
     'documents',            false,
     'ai_assistance',        false,
     'representatives',      false
   ));

-- Declared now so the enforcement path has a second case to be tested
-- against. Nothing assigns it yet; there is no purchase flow.
insert into public.plans (code, name, max_active_businesses, entitlements) values
  ('operating', 'Operating', null, jsonb_build_object(
     'navigator',            true,
     'business_assessment',  true,
     'classification',       true,
     'location',             true,
     'readiness',            true,
     'next_actions',         true,
     'operations',           true,
     'records',              true,
     'tax_readiness',        true,
     'documents',            true,
     'ai_assistance',        true,
     'representatives',      true
   ));

revoke all on table public.plans from anon, authenticated;
grant select on table public.plans to authenticated;
alter table public.plans enable row level security;

create policy plans_select_active
  on public.plans for select to authenticated using (is_active);


-- ---------------------------------------------------------------------------
-- user_subscriptions
-- ---------------------------------------------------------------------------
-- One row per user, created alongside the profile. No payment state, no
-- trial dates: those belong to the slice that implements them.

create table public.user_subscriptions (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  plan_code text not null references public.plans (code),
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.user_subscriptions is
  'Which plan a user is on. Server-side authority for entitlement checks; the client is never trusted to report its own plan.';

create trigger user_subscriptions_set_updated_at
  before update on public.user_subscriptions
  for each row execute function private.set_updated_at();

revoke all on table public.user_subscriptions from anon, authenticated;
grant select on table public.user_subscriptions to authenticated;
alter table public.user_subscriptions enable row level security;

create policy user_subscriptions_select_own
  on public.user_subscriptions for select to authenticated
  using ((select auth.uid()) = user_id);


-- ---------------------------------------------------------------------------
-- Bootstrap on profile creation
-- ---------------------------------------------------------------------------
-- Replaces the trigger function from the foundation migration so a new user
-- gets both a profile and a free subscription in the same transaction as
-- their auth.users row. Still one idempotent path with nothing in it that
-- can plausibly fail, because an error here surfaces as a failed sign-up.

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id)
  values (new.id)
  on conflict (id) do nothing;

  insert into public.user_subscriptions (user_id, plan_code)
  values (new.id, 'free')
  on conflict (user_id) do nothing;

  return new;
end;
$$;

revoke execute on function private.handle_new_user() from public, anon, authenticated;


-- ---------------------------------------------------------------------------
-- private.active_business_limit
-- ---------------------------------------------------------------------------
-- Returns null for unlimited. Defaults to the free plan when a user somehow
-- has no subscription row, which is the restrictive direction to fail in.

create or replace function private.active_business_limit(p_user_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select p.max_active_businesses
  from public.plans p
  where p.code = coalesce(
    (select s.plan_code from public.user_subscriptions s where s.user_id = p_user_id),
    'free'
  );
$$;

revoke execute on function private.active_business_limit(uuid) from public, anon, authenticated;
