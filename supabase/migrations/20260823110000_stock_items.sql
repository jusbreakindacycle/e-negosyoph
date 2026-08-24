-- M4 — smallest useful Stocks & Operations vertical slice.
--
-- One priority item's stock facts, not an inventory system: current
-- quantity, a minimum/expected-need threshold, and an optional supplier/
-- lead-time note. The attention state (ok/low/unknown) is derived by the
-- pure domain layer (src/domain/operations/stock.ts) from current vs.
-- minimum only -- supplier_name and supplier_lead_time_days are recorded
-- for the owner's own reference and are never used to compute a reorder
-- quantity. There is not enough information in this slice (no consumption
-- rate, no lead-time-aware demand model) to calculate one honestly, and
-- inventing one would be exactly the kind of false precision the master
-- specification forbids.
--
-- Kept in its own domain ("operations"), not folded into requirements or
-- BMBE: stock facts are observable operational state, not a compliance
-- rule, and must never be read or written by tax/compliance logic directly
-- (master spec's domain-boundary principle -- see Taxes & Records vs.
-- Stocks & Operations).


alter type public.audit_domain add value 'operations';


-- ---------------------------------------------------------------------------
-- business_stock_items
-- ---------------------------------------------------------------------------
-- Composite primary key (business_id, item_name), the same shape as
-- requirement_status's (business_id, requirement_code): one row per named
-- item per business, no surrogate id needed. Unlike requirement_code,
-- item_name is owner-typed free text, so it must never be written into
-- audit_events.metadata (that column is an allow-listed summary only,
-- per its own comment) -- the RPC below uses business_id as entity_id
-- instead, the same choice save_bmbe_facts already makes for its own
-- business_id-keyed table.

create table public.business_stock_items (
  business_id uuid not null references public.businesses (id) on delete cascade,
  item_name text not null
    constraint business_stock_items_item_name_length
    check (char_length(item_name) between 1 and 200),

  -- Owner's own count, not verified or metered by this app.
  current_quantity numeric(14, 2)
    constraint business_stock_items_current_quantity_non_negative
    check (current_quantity is null or current_quantity >= 0),
  -- The minimum the owner wants on hand, or their estimate of expected
  -- need -- one field, not two: this slice does not distinguish a reorder
  -- point from a forecast, since neither the UI nor the domain layer acts
  -- on them differently yet.
  minimum_quantity numeric(14, 2)
    constraint business_stock_items_minimum_quantity_non_negative
    check (minimum_quantity is null or minimum_quantity >= 0),

  -- Optional context, recorded but never computed with in this slice.
  supplier_name text
    constraint business_stock_items_supplier_name_length
    check (supplier_name is null or char_length(supplier_name) <= 200),
  supplier_lead_time_days integer
    constraint business_stock_items_lead_time_days_non_negative
    check (supplier_lead_time_days is null or supplier_lead_time_days >= 0),

  version integer not null default 1
    constraint business_stock_items_version_positive check (version >= 1),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  primary key (business_id, item_name)
);

comment on table public.business_stock_items is
  'One priority stock item''s owner-recorded facts per business. Attention state (ok/low/unknown) is derived on read by src/domain/operations/stock.ts, never stored.';

comment on column public.business_stock_items.minimum_quantity is
  'The minimum quantity, or expected need, the owner wants on hand. Owner-entered only -- never auto-calculated.';

comment on column public.business_stock_items.supplier_lead_time_days is
  'Owner-entered reference only. Never used to compute a reorder quantity in this slice -- there is not enough information (no consumption rate) to do that honestly.';

create index business_stock_items_business_idx on public.business_stock_items (business_id);

create trigger business_stock_items_set_updated_at
  before update on public.business_stock_items
  for each row execute function private.set_updated_at();

revoke all on table public.business_stock_items from anon, authenticated;
grant select on table public.business_stock_items to authenticated;
alter table public.business_stock_items enable row level security;

create policy business_stock_items_select_member
  on public.business_stock_items for select to authenticated
  using (private.is_business_member(business_stock_items.business_id, (select auth.uid())));


-- ---------------------------------------------------------------------------
-- save_stock_item
-- ---------------------------------------------------------------------------
-- Single upsert-with-optimistic-lock RPC, the same shape as
-- save_bmbe_facts: creates the row on first save (a genuine concurrent
-- double-first-save is caught by the primary key itself, not a version
-- check -- the loser gets a duplicate-key error and retries against the
-- now-existing row), otherwise requires p_expected_version to match.
--
-- This one function covers the whole owner-facing loop for this slice --
-- record current stock, change the minimum, add a supplier note, or
-- record a fresh count after a restock -- exactly like save_bmbe_facts
-- covers all of BMBE's screening inputs in one place.

create or replace function public.save_stock_item(
  p_business_id uuid,
  p_item_name text,
  p_expected_version integer,
  p_current_quantity numeric,
  p_minimum_quantity numeric,
  p_supplier_name text,
  p_supplier_lead_time_days integer
)
returns public.business_stock_items
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.require_member(p_business_id);
  v_item_name text := nullif(btrim(coalesce(p_item_name, '')), '');
  v_current integer;
  v_row public.business_stock_items;
begin
  if v_item_name is null then
    raise exception 'invalid_stock_item' using errcode = '22023';
  end if;

  if p_current_quantity is not null and p_current_quantity < 0 then
    raise exception 'invalid_stock_item' using errcode = '22023';
  end if;

  if p_minimum_quantity is not null and p_minimum_quantity < 0 then
    raise exception 'invalid_stock_item' using errcode = '22023';
  end if;

  if p_supplier_lead_time_days is not null and p_supplier_lead_time_days < 0 then
    raise exception 'invalid_stock_item' using errcode = '22023';
  end if;

  select s.version into v_current
  from public.business_stock_items s
  where s.business_id = p_business_id and s.item_name = v_item_name
  for update;

  if not found then
    insert into public.business_stock_items (
      business_id, item_name, current_quantity, minimum_quantity,
      supplier_name, supplier_lead_time_days
    )
    values (
      p_business_id, v_item_name, p_current_quantity, p_minimum_quantity,
      nullif(btrim(coalesce(p_supplier_name, '')), ''), p_supplier_lead_time_days
    )
    returning * into v_row;
  else
    if v_current <> p_expected_version then
      raise exception 'stale_state' using errcode = '40001';
    end if;

    update public.business_stock_items s
       set current_quantity = p_current_quantity,
           minimum_quantity = p_minimum_quantity,
           supplier_name = nullif(btrim(coalesce(p_supplier_name, '')), ''),
           supplier_lead_time_days = p_supplier_lead_time_days,
           version = s.version + 1
     where s.business_id = p_business_id and s.item_name = v_item_name
    returning * into v_row;
  end if;

  insert into public.audit_events (
    business_id, actor_user_id, domain, action, entity_type, entity_id, metadata
  )
  values (
    p_business_id, v_user_id, 'operations', 'stock_item.saved', 'business_stock_items',
    p_business_id, jsonb_build_object('version', v_row.version)
  );

  return v_row;
end;
$$;

comment on function public.save_stock_item(uuid, text, integer, numeric, numeric, text, integer) is
  'Creates or updates one priority stock item''s owner-recorded facts. Optimistically locked by version, the same as save_bmbe_facts.';

revoke execute on function public.save_stock_item(uuid, text, integer, numeric, numeric, text, integer) from public, anon;
grant execute on function public.save_stock_item(uuid, text, integer, numeric, numeric, text, integer) to authenticated;
