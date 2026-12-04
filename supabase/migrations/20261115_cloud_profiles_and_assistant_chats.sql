-- HISTORICAL MIGRATION — DO NOT RUN AS PART OF THE CURRENT TRANS RELEASE.
-- This older file names the plural `wellcome-profile-images` bucket. The owner
-- has verified the existing shared project uses `wellcome-profile-image`
-- (singular), which the current client code now uses. No bucket/schema/RLS
-- changes are required for the final source deployment.

-- WELLCOME cross-device profile and AI conversation sync.
-- Run once in Supabase SQL Editor while signed in as project owner.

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
values ('wellcome-profile-images', 'wellcome-profile-images', false, 2097152, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 2097152, allowed_mime_types = array['image/png','image/jpeg','image/webp'];

drop policy if exists "users manage their own WELLCOME profile images" on storage.objects;
create policy "users manage their own WELLCOME profile images"
on storage.objects for all to authenticated
using (
  bucket_id = 'wellcome-profile-images'
  and (storage.foldername(name))[1] in (
    select bm.business_id::text from public.business_memberships bm where bm.user_id = (select auth.uid())
  )
  and (storage.foldername(name))[2] = (select auth.uid())::text
)
with check (
  bucket_id = 'wellcome-profile-images'
  and (storage.foldername(name))[1] in (
    select bm.business_id::text from public.business_memberships bm where bm.user_id = (select auth.uid())
  )
  and (storage.foldername(name))[2] = (select auth.uid())::text
);
