-- WELLCOME Phase 6: automatic, append-only audit events for business records.
-- Apply after 20261114_transaction_dates_and_audit_events.sql.
-- Uses database triggers so audit writes happen in the same transaction as the record change.
-- Captures a minimal allow-list of business fields; deliberately excludes customer contact details.

create or replace function public.capture_wellcome_business_record_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  old_row jsonb;
  new_row jsonb;
  before_data jsonb := '{}'::jsonb;
  after_data jsonb := '{}'::jsonb;
  target_business_id uuid;
  target_record_id text;
  target_actor_id uuid := auth.uid();
  target_event_type text;
begin
  if tg_op = 'INSERT' then
    new_row := to_jsonb(new);
    target_business_id := (new_row ->> 'business_id')::uuid;
    target_record_id := new_row ->> 'id';
    target_event_type := 'created';
  elsif tg_op = 'UPDATE' then
    old_row := to_jsonb(old);
    new_row := to_jsonb(new);

    if (old_row ->> 'business_id') is distinct from (new_row ->> 'business_id') then
      raise exception 'A WELLCOME record cannot be moved between business workspaces.';
    end if;
    if (old_row ->> 'id') is distinct from (new_row ->> 'id') then
      raise exception 'A WELLCOME record ID cannot be changed.';
    end if;

    -- Ignore timestamp-only/no-op updates to avoid audit noise during cloud hydration.
    if (old_row - 'updated_at') is not distinct from (new_row - 'updated_at') then
      return new;
    end if;

    target_business_id := (new_row ->> 'business_id')::uuid;
    target_record_id := new_row ->> 'id';
    target_event_type := 'updated';
  else
    old_row := to_jsonb(old);
    target_business_id := (old_row ->> 'business_id')::uuid;
    target_record_id := old_row ->> 'id';
    target_event_type := 'deleted';
  end if;

  -- Keep the audit payload useful while excluding personal contact details and internal columns.
  if tg_table_name = 'customers' then
    if old_row is not null then
      before_data := jsonb_build_object('name', old_row -> 'name');
    end if;
    if new_row is not null then
      after_data := jsonb_build_object('name', new_row -> 'name');
    end if;
  elsif tg_table_name = 'orders' then
    if old_row is not null then
      before_data := jsonb_build_object(
        'customer_id', old_row -> 'customer_id', 'customer_name', old_row -> 'customer_name',
        'description', old_row -> 'description', 'amount', old_row -> 'amount',
        'status', old_row -> 'status', 'transaction_date', old_row -> 'transaction_date'
      );
    end if;
    if new_row is not null then
      after_data := jsonb_build_object(
        'customer_id', new_row -> 'customer_id', 'customer_name', new_row -> 'customer_name',
        'description', new_row -> 'description', 'amount', new_row -> 'amount',
        'status', new_row -> 'status', 'transaction_date', new_row -> 'transaction_date'
      );
    end if;
  elsif tg_table_name = 'payments' then
    if old_row is not null then
      before_data := jsonb_build_object(
        'order_id', old_row -> 'order_id', 'customer_id', old_row -> 'customer_id',
        'customer_name', old_row -> 'customer_name', 'amount', old_row -> 'amount',
        'method', old_row -> 'method', 'reference', old_row -> 'reference',
        'status', old_row -> 'status', 'transaction_date', old_row -> 'transaction_date'
      );
    end if;
    if new_row is not null then
      after_data := jsonb_build_object(
        'order_id', new_row -> 'order_id', 'customer_id', new_row -> 'customer_id',
        'customer_name', new_row -> 'customer_name', 'amount', new_row -> 'amount',
        'method', new_row -> 'method', 'reference', new_row -> 'reference',
        'status', new_row -> 'status', 'transaction_date', new_row -> 'transaction_date'
      );
    end if;
  elsif tg_table_name = 'expenses' then
    if old_row is not null then
      before_data := jsonb_build_object(
        'title', old_row -> 'title', 'category', old_row -> 'category',
        'amount', old_row -> 'amount', 'expense_date', old_row -> 'expense_date',
        'description', old_row -> 'description'
      );
    end if;
    if new_row is not null then
      after_data := jsonb_build_object(
        'title', new_row -> 'title', 'category', new_row -> 'category',
        'amount', new_row -> 'amount', 'expense_date', new_row -> 'expense_date',
        'description', new_row -> 'description'
      );
    end if;
  else
    raise exception 'Unsupported WELLCOME audit source table: %', tg_table_name;
  end if;

  insert into public.audit_events (
    business_id, actor_id, record_type, record_id, event_type,
    event_payload, source, occurred_at
  ) values (
    target_business_id,
    target_actor_id,
    case tg_table_name
      when 'customers' then 'customer'
      when 'orders' then 'order'
      when 'payments' then 'payment'
      when 'expenses' then 'expense'
    end,
    target_record_id,
    target_event_type,
    jsonb_build_object('before', before_data, 'after', after_data),
    'database_trigger',
    now()
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;

revoke all on function public.capture_wellcome_business_record_audit() from public, anon, authenticated;

-- Re-runnable trigger installation.
drop trigger if exists trg_wellcome_audit_customers on public.customers;
create trigger trg_wellcome_audit_customers
  after insert or update or delete on public.customers
  for each row execute function public.capture_wellcome_business_record_audit();

drop trigger if exists trg_wellcome_audit_orders on public.orders;
create trigger trg_wellcome_audit_orders
  after insert or update or delete on public.orders
  for each row execute function public.capture_wellcome_business_record_audit();

drop trigger if exists trg_wellcome_audit_payments on public.payments;
create trigger trg_wellcome_audit_payments
  after insert or update or delete on public.payments
  for each row execute function public.capture_wellcome_business_record_audit();

drop trigger if exists trg_wellcome_audit_expenses on public.expenses;
create trigger trg_wellcome_audit_expenses
  after insert or update or delete on public.expenses
  for each row execute function public.capture_wellcome_business_record_audit();

comment on function public.capture_wellcome_business_record_audit() is
  'Writes minimal append-only audit events for WELLCOME customer, order, payment and expense changes.';
