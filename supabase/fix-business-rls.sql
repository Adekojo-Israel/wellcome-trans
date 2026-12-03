-- WELLCOME: one-time repair for business workspace creation blocked by RLS.
-- Run this in Supabase Dashboard -> SQL Editor -> New query -> Run.
-- This does not delete tables, users, businesses, or other records.

create or replace function public.create_business_for_current_user(
  business_name text,
  business_currency text default 'NGN'
)
returns public.businesses
language plpgsql
security definer
set search_path = ''
as $function$
declare
  current_user_id uuid := auth.uid();
  created_business public.businesses;
  normalized_name text := trim(coalesce(business_name, ''));
  normalized_currency text := upper(trim(coalesce(nullif(business_currency, ''), 'NGN')));
begin
  if current_user_id is null then
    raise exception 'You must be signed in to create a business workspace.';
  end if;

  if length(normalized_name) < 1 or length(normalized_name) > 120 then
    raise exception 'Business name must be between 1 and 120 characters.';
  end if;

  if normalized_currency !~ '^[A-Z]{3}$' then
    raise exception 'Currency must be a three-letter code, such as NGN.';
  end if;

  insert into public.businesses (name, owner_id, currency)
  values (normalized_name, current_user_id, normalized_currency)
  returning * into created_business;

  -- The schema's trigger normally creates this owner membership.
  -- This additional insert is idempotent and protects against a missing trigger.
  insert into public.business_memberships (business_id, user_id, role)
  values (created_business.id, current_user_id, 'owner')
  on conflict (business_id, user_id) do nothing;

  return created_business;
end;
$function$;

revoke all on function public.create_business_for_current_user(text, text) from public, anon;
grant execute on function public.create_business_for_current_user(text, text) to authenticated;
