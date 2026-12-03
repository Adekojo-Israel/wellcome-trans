-- WELLCOME Phase 4: transaction dates and append-only audit-event foundation.
-- Apply only after the base supabase/schema.sql has been installed.
-- The browser app is NOT wired to these tables yet; production writes must go
-- through authenticated server-side Edge Functions.

alter table public.orders
  add column if not exists transaction_date date;
update public.orders
set transaction_date = (created_at at time zone 'Africa/Lagos')::date
where transaction_date is null;
alter table public.orders
  alter column transaction_date set default current_date,
  alter column transaction_date set not null;

alter table public.payments
  add column if not exists transaction_date date;
update public.payments
set transaction_date = (paid_at at time zone 'Africa/Lagos')::date
where transaction_date is null;
alter table public.payments
  alter column transaction_date set default current_date,
  alter column transaction_date set not null;

alter table public.expenses
  add column if not exists transaction_date date;
update public.expenses
set transaction_date = coalesce(expense_date, (created_at at time zone 'Africa/Lagos')::date)
where transaction_date is null;
alter table public.expenses
  alter column transaction_date set default current_date,
  alter column transaction_date set not null;

create index if not exists idx_orders_business_transaction_date
  on public.orders (business_id, transaction_date desc);
create index if not exists idx_payments_business_transaction_date
  on public.payments (business_id, transaction_date desc);
create index if not exists idx_expenses_business_transaction_date
  on public.expenses (business_id, transaction_date desc);

create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete restrict,
  actor_id uuid references auth.users(id) on delete set null,
  record_type text not null check (record_type in ('order','payment','expense','evidence','customer')),
  record_id text not null,
  event_type text not null check (length(trim(event_type)) between 1 and 80),
  event_payload jsonb not null default '{}'::jsonb,
  source text not null default 'server',
  occurred_at timestamptz,
  recorded_at timestamptz not null default now(),
  request_id text
);

create index if not exists idx_audit_events_business_record
  on public.audit_events (business_id, record_type, record_id, recorded_at desc);
create index if not exists idx_audit_events_business_time
  on public.audit_events (business_id, recorded_at desc);

alter table public.audit_events enable row level security;

-- Members may inspect the audit trail for their business.
drop policy if exists "business members can read audit events" on public.audit_events;
create policy "business members can read audit events"
  on public.audit_events for select to authenticated
  using (public.is_business_member(business_id));

-- Intentionally no INSERT/UPDATE/DELETE policy for authenticated users.
-- Only trusted server-side code using the service role may append events.
revoke all on public.audit_events from anon, authenticated;
grant select on public.audit_events to authenticated;
grant select, insert on public.audit_events to service_role;

create or replace function public.prevent_audit_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'WELLCOME audit events are append-only; create a correction event instead.';
end;
$$;

drop trigger if exists trg_audit_events_no_update on public.audit_events;
create trigger trg_audit_events_no_update
  before update on public.audit_events
  for each row execute function public.prevent_audit_event_mutation();

drop trigger if exists trg_audit_events_no_delete on public.audit_events;
create trigger trg_audit_events_no_delete
  before delete on public.audit_events
  for each row execute function public.prevent_audit_event_mutation();

revoke all on function public.prevent_audit_event_mutation() from public, anon, authenticated;

comment on table public.audit_events is
  'Append-only server-side business audit events. Insert through trusted Edge Functions only; corrections are new events, not edits.';
comment on column public.audit_events.event_payload is
  'Store minimal event facts and references. Do not store passwords, access tokens, or unnecessary sensitive document contents.';
