-- IMPORTANT DEPLOYMENT WARNING (3 Dec 2026):
-- DO NOT RUN THIS HISTORICAL SCRIPT for the current TRANS deployment.
-- The owner has verified the required tables and storage buckets in the live
-- shared Supabase project, and has added and verified the five split-payment
-- columns. This older script also uses the plural bucket name
-- 'wellcome-profile-images', while the existing live bucket is
-- 'wellcome-profile-image' (singular), and it drops/recreates policies.
-- Keep this file for historical reference only. No SQL execution is required
-- for the Netlify deployment package prepared on 3 Dec 2026.
--
-- =============================================================================
-- WELLCOME shared-Supabase fix script
-- Run this entire file once in the Supabase SQL Editor (project owner account).
-- Every statement is idempotent — safe to re-run if needed.
-- Does NOT drop tables, delete rows, or change existing data.
-- =============================================================================


-- ---------------------------------------------------------------------------
-- STEP 1 — Issues 2 & 3: wellcome_profiles, assistant_chats, profile-image bucket
-- Source: supabase/migrations/20261115_cloud_profiles_and_assistant_chats.sql
-- ---------------------------------------------------------------------------

create table if not exists public.wellcome_profiles (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  owner_name text not null default '',
  profile_image_path text,
  updated_at timestamptz not null default now(),
  primary key (business_id, user_id)
);

create table if not exists public.assistant_chats (
  id text not null,
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New chat',
  messages jsonb not null default '[]'::jsonb check (jsonb_typeof(messages) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (business_id, user_id, id)
);

alter table public.wellcome_profiles enable row level security;
alter table public.assistant_chats enable row level security;

drop policy if exists "users manage their business profile" on public.wellcome_profiles;
create policy "users manage their business profile"
on public.wellcome_profiles for all to authenticated
using (user_id = (select auth.uid()) and public.is_business_member(business_id))
with check (user_id = (select auth.uid()) and public.is_business_member(business_id));

drop policy if exists "users manage their business AI chats" on public.assistant_chats;
create policy "users manage their business AI chats"
on public.assistant_chats for all to authenticated
using (user_id = (select auth.uid()) and public.is_business_member(business_id))
with check (user_id = (select auth.uid()) and public.is_business_member(business_id));

grant select, insert, update, delete on public.wellcome_profiles to authenticated;
grant select, insert, update, delete on public.assistant_chats to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'wellcome-profile-images',
  'wellcome-profile-images',
  false,
  2097152,
  array['image/png','image/jpeg','image/webp']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 2097152,
  allowed_mime_types = array['image/png','image/jpeg','image/webp'];

drop policy if exists "users manage their own WELLCOME profile images" on storage.objects;
create policy "users manage their own WELLCOME profile images"
on storage.objects for all to authenticated
using (
  bucket_id = 'wellcome-profile-images'
  and (storage.foldername(name))[1] in (
    select bm.business_id::text
    from public.business_memberships bm
    where bm.user_id = (select auth.uid())
  )
  and (storage.foldername(name))[2] = (select auth.uid())::text
)
with check (
  bucket_id = 'wellcome-profile-images'
  and (storage.foldername(name))[1] in (
    select bm.business_id::text
    from public.business_memberships bm
    where bm.user_id = (select auth.uid())
  )
  and (storage.foldername(name))[2] = (select auth.uid())::text
);


-- ---------------------------------------------------------------------------
-- STEP 2 — Issue 4: add split-payment columns to payments table
-- Source: supabase/migrations/20261201_split_payment_cloud_sync.sql
-- Existing payment rows get allocated_amount=0, split_remainder=0, NULLs elsewhere.
-- ---------------------------------------------------------------------------

alter table public.payments
  add column if not exists parent_payment_id       uuid references public.payments(id) on delete set null,
  add column if not exists allocated_amount        numeric(14,2) not null default 0 check (allocated_amount >= 0),
  add column if not exists split_remainder         numeric(14,2) not null default 0 check (split_remainder >= 0),
  add column if not exists split_at               timestamptz,
  add column if not exists split_history_updated_at timestamptz;

create index if not exists idx_payments_parent_payment_id
  on public.payments(parent_payment_id)
  where parent_payment_id is not null;


-- ---------------------------------------------------------------------------
-- STEP 3 — Reload PostgREST schema cache
-- Required after adding columns so PostgREST serves them immediately.
-- ---------------------------------------------------------------------------

notify pgrst, 'reload schema';
