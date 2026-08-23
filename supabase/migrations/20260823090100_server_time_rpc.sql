-- M3 — a trustworthy clock for expiry calculations.
--
-- Master specification section 113: server time is authoritative for trial
-- dates, expiry, and compliance deadlines -- a mobile device's clock is not
-- trusted. src/domain/bmbe/screening.ts derives 'expired_needs_review' from
-- `issued_at + 2 years` versus "now", and that "now" must come from here,
-- not from `new Date()` on the client. STABLE (not VOLATILE): the value is
-- constant within one statement/transaction, which is the correct semantics
-- for "what time is it right now", not "recompute per row".

create or replace function public.current_server_time()
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select now();
$$;

comment on function public.current_server_time() is
  'The authoritative clock for expiry calculations (e.g. BMBE Certificate of Authority validity). Never substitute a client device clock for this value.';

revoke execute on function public.current_server_time() from public, anon;
grant execute on function public.current_server_time() to authenticated;
