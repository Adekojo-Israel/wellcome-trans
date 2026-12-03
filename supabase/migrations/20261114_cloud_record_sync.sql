-- WELLCOME cloud record sync compatibility fields.
-- Safe to run more than once; preserves all existing rows.
alter table public.orders
  add column if not exists transaction_date date;

update public.orders
set transaction_date = coalesce(transaction_date, created_at::date, current_date)
where transaction_date is null;

alter table public.orders
  alter column transaction_date set default current_date;

alter table public.payments
  add column if not exists transaction_date date;

update public.payments
set transaction_date = coalesce(transaction_date, paid_at::date, created_at::date, current_date)
where transaction_date is null;

alter table public.payments
  alter column transaction_date set default current_date;

alter table public.expenses
  add column if not exists description text;

create index if not exists idx_orders_business_transaction_date
  on public.orders(business_id, transaction_date desc);
create index if not exists idx_payments_business_transaction_date
  on public.payments(business_id, transaction_date desc);
