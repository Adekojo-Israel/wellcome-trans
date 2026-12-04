-- WELLCOME TRANS inventory catalogue and stock ledger.
-- Additive and re-runnable. Existing business records are not modified.
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  sku text,
  category text,
  description text,
  selling_price numeric(14,2) not null default 0 check (selling_price >= 0),
  cost_price numeric(14,2) check (cost_price is null or cost_price >= 0),
  current_stock integer not null default 0 check (current_stock >= 0),
  low_stock_threshold integer not null default 0 check (low_stock_threshold >= 0),
  supplier text,
  date_added date not null default current_date,
  first_stocked_at timestamptz,
  first_sold_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, sku)
);
create index if not exists idx_products_business_name on public.products(business_id, name);
create index if not exists idx_products_business_stock on public.products(business_id, current_stock);

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  movement_type text not null check (movement_type in ('opening','restock','sale','stock_out','return','adjustment')),
  quantity_delta integer not null check (quantity_delta <> 0),
  stock_after integer not null check (stock_after >= 0),
  unit_cost numeric(14,2) check (unit_cost is null or unit_cost >= 0),
  notes text,
  source text not null default 'manual',
  created_by uuid references auth.users(id) on delete set null,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists idx_stock_movements_business_date on public.stock_movements(business_id, occurred_at desc);
create index if not exists idx_stock_movements_product_date on public.stock_movements(product_id, occurred_at desc);

alter table public.products enable row level security;
alter table public.stock_movements enable row level security;

drop policy if exists "business members manage products" on public.products;
create policy "business members manage products"
on public.products for all to authenticated
using (public.is_business_member(business_id))
with check (public.is_business_member(business_id) and (created_by is null or created_by = (select auth.uid())));

drop policy if exists "business members read stock movements" on public.stock_movements;
create policy "business members read stock movements"
on public.stock_movements for select to authenticated
using (public.is_business_member(business_id));

-- Stock ledger is append-only for authenticated clients. All writes go through this locked RPC.
drop policy if exists "business members insert stock movements" on public.stock_movements;
drop policy if exists "business members manage stock movements" on public.stock_movements;

create or replace function public.adjust_product_stock(
  p_product_id uuid,
  p_quantity_delta integer,
  p_movement_type text,
  p_unit_cost numeric default null,
  p_notes text default null,
  p_occurred_at timestamptz default now()
) returns public.products
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.products;
  next_stock integer;
begin
  if p_quantity_delta = 0 then raise exception 'Stock movement quantity cannot be zero.'; end if;
  if p_movement_type not in ('opening','restock','sale','stock_out','return','adjustment') then
    raise exception 'Unsupported stock movement type.';
  end if;
  select * into target
  from public.products
  where id = p_product_id
  for update;
  if not found then raise exception 'Product not found in this workspace.'; end if;
  if not public.is_business_member(target.business_id) then raise exception 'Not authorised for this business.'; end if;
  if (p_movement_type in ('sale','stock_out') and p_quantity_delta >= 0)
     or (p_movement_type in ('opening','restock','return') and p_quantity_delta <= 0) then
    raise exception 'Quantity sign does not match movement type.';
  end if;
  next_stock := target.current_stock + p_quantity_delta;
  if next_stock < 0 then raise exception 'Insufficient stock. Movement rejected.'; end if;
  update public.products
  set current_stock = next_stock,
      first_stocked_at = case when p_quantity_delta > 0 then coalesce(first_stocked_at,p_occurred_at) else first_stocked_at end,
      first_sold_at = case when p_movement_type in ('sale','stock_out') then coalesce(first_sold_at,p_occurred_at) else first_sold_at end,
      updated_at = now()
  where id = p_product_id
  returning * into target;
  insert into public.stock_movements(
    business_id,product_id,movement_type,quantity_delta,stock_after,unit_cost,notes,source,created_by,occurred_at
  ) values (
    target.business_id,target.id,p_movement_type,p_quantity_delta,next_stock,p_unit_cost,p_notes,'manual',(select auth.uid()),p_occurred_at
  );
  return target;
end;
$$;
revoke all on function public.adjust_product_stock(uuid,integer,text,numeric,text,timestamptz) from public, anon;
grant execute on function public.adjust_product_stock(uuid,integer,text,numeric,text,timestamptz) to authenticated;


-- Explicit PostgREST table privileges; RLS above still scopes access by business.
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.products TO authenticated;
GRANT SELECT ON TABLE public.stock_movements TO authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_product_stock(uuid, integer, text, numeric, text, timestamptz) TO authenticated;
