-- WELLCOME database foundation
-- Run in Supabase SQL Editor for a NEW project.
-- Uses Supabase Auth + Row Level Security to isolate each business.

create extension if not exists pgcrypto;

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  owner_id uuid not null references auth.users(id) on delete restrict,
  currency char(3) not null default 'NGN' check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.business_memberships (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'admin', 'staff')),
  created_at timestamptz not null default now(),
  unique (business_id, user_id)
);

-- SECURITY DEFINER avoids recursive RLS checks when policies inspect memberships.
create or replace function public.is_business_member(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_memberships bm
    where bm.business_id = target_business_id
      and bm.user_id = (select auth.uid())
  );
$$;

create or replace function public.is_business_admin(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_memberships bm
    where bm.business_id = target_business_id
      and bm.user_id = (select auth.uid())
      and bm.role in ('owner', 'admin')
  );
$$;

-- Automatically make the creator the owner when a business is created.
create or replace function public.add_business_owner_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.business_memberships (business_id, user_id, role)
  values (new.id, new.owner_id, 'owner')
  on conflict (business_id, user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_add_business_owner_membership on public.businesses;
create trigger trg_add_business_owner_membership
after insert on public.businesses
for each row execute function public.add_business_owner_membership();

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  phone text,
  email text,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text not null check (length(trim(customer_name)) between 1 and 120),
  description text not null check (length(trim(description)) between 1 and 500),
  amount numeric(14,2) not null check (amount > 0),
  status text not null default 'pending' check (status in ('pending', 'partially_paid', 'paid', 'cancelled')),
  due_date date,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text not null check (length(trim(customer_name)) between 1 and 120),
  amount numeric(14,2) not null check (amount > 0),
  method text not null default 'manual',
  reference text,
  status text not null default 'recorded' check (status in ('recorded', 'reversed')),
  paid_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 160),
  category text not null default 'Other',
  amount numeric(14,2) not null check (amount > 0),
  expense_date date not null default current_date,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_memberships_user on public.business_memberships(user_id);
create index if not exists idx_customers_business on public.customers(business_id);
create index if not exists idx_orders_business_created on public.orders(business_id, created_at desc);
create index if not exists idx_orders_customer on public.orders(customer_id);
create index if not exists idx_payments_business_paid on public.payments(business_id, paid_at desc);
create index if not exists idx_payments_order on public.payments(order_id);
create index if not exists idx_expenses_business_date on public.expenses(business_id, expense_date desc);

alter table public.businesses enable row level security;
alter table public.business_memberships enable row level security;
alter table public.customers enable row level security;
alter table public.orders enable row level security;
alter table public.payments enable row level security;
alter table public.expenses enable row level security;

-- Businesses: members can read; only owners/admins can update.
drop policy if exists "business members can read their business" on public.businesses;
create policy "business members can read their business"
on public.businesses for select to authenticated
using (public.is_business_member(id));

drop policy if exists "authenticated users can create their own business" on public.businesses;
create policy "authenticated users can create their own business"
on public.businesses for insert to authenticated
with check (owner_id = (select auth.uid()));

drop policy if exists "business admins can update their business" on public.businesses;
create policy "business admins can update their business"
on public.businesses for update to authenticated
using (public.is_business_admin(id))
with check (public.is_business_admin(id));

-- Membership rows are readable by the user or another member of that business.
-- Membership creation/role changes are intentionally not exposed to ordinary clients.
drop policy if exists "members can view business memberships" on public.business_memberships;
create policy "members can view business memberships"
on public.business_memberships for select to authenticated
using (user_id = (select auth.uid()) or public.is_business_member(business_id));

-- Business-scoped records: only authenticated members of that business may access them.
-- Inserts must identify the current authenticated user as creator.
 do $policies$
declare
  tbl text;
begin
  foreach tbl in array array['customers', 'orders', 'payments', 'expenses'] loop
    execute format('drop policy if exists %I on public.%I', tbl || ' members manage records', tbl);
    execute format(
      'create policy %I on public.%I for all to authenticated using (public.is_business_member(business_id)) with check (public.is_business_member(business_id) and (created_by is null or created_by = (select auth.uid())))',
      tbl || ' members manage records', tbl
    );
  end loop;
end;
$policies$;

-- Restrict helper function execution to signed-in users.
revoke all on function public.is_business_member(uuid) from public, anon;
revoke all on function public.is_business_admin(uuid) from public, anon;
revoke all on function public.add_business_owner_membership() from public, anon, authenticated;
grant execute on function public.is_business_member(uuid) to authenticated;
grant execute on function public.is_business_admin(uuid) to authenticated;

-- Table access is still governed by RLS.
grant select, insert, update, delete on public.businesses to authenticated;
grant select on public.business_memberships to authenticated;
grant select, insert, update, delete on public.customers to authenticated;
grant select, insert, update, delete on public.orders to authenticated;
grant select, insert, update, delete on public.payments to authenticated;
grant select, insert, update, delete on public.expenses to authenticated;
