-- Preserve incoming-payment split relationships and allocation history across devices.
-- Safe additive migration: existing payment rows retain NULL/zero defaults.
alter table public.payments
  add column if not exists parent_payment_id uuid references public.payments(id) on delete set null,
  add column if not exists allocated_amount numeric(14,2) not null default 0 check (allocated_amount >= 0),
  add column if not exists split_remainder numeric(14,2) not null default 0 check (split_remainder >= 0),
  add column if not exists split_at timestamptz,
  add column if not exists split_history_updated_at timestamptz;

create index if not exists idx_payments_parent_payment_id
  on public.payments(parent_payment_id)
  where parent_payment_id is not null;
