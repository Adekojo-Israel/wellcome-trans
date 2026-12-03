-- WELLCOME Document Intelligence: stores reviewed AI extraction results per evidence document.
-- Run once in Supabase SQL Editor before deploying the new Edge Function.
create table if not exists public.evidence_extractions (
  evidence_document_id uuid primary key references public.evidence_documents(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  extracted_data jsonb not null,
  model text not null,
  created_by uuid references auth.users(id) on delete set null,
  processed_at timestamptz not null default now()
);

create index if not exists idx_evidence_extractions_business_processed
  on public.evidence_extractions(business_id, processed_at desc);

alter table public.evidence_extractions enable row level security;
revoke all on public.evidence_extractions from anon;
grant select, insert, update on public.evidence_extractions to authenticated;

drop policy if exists "business members can read evidence extractions" on public.evidence_extractions;
create policy "business members can read evidence extractions"
on public.evidence_extractions for select to authenticated
using (public.is_business_member(business_id));

drop policy if exists "business members can create evidence extractions" on public.evidence_extractions;
create policy "business members can create evidence extractions"
on public.evidence_extractions for insert to authenticated
with check (public.is_business_member(business_id) and created_by = (select auth.uid()) and exists (
  select 1 from public.evidence_documents d
  where d.id = evidence_document_id and d.business_id = evidence_extractions.business_id
));

drop policy if exists "business members can update evidence extractions" on public.evidence_extractions;
create policy "business members can update evidence extractions"
on public.evidence_extractions for update to authenticated
using (public.is_business_member(business_id))
with check (public.is_business_member(business_id) and created_by = (select auth.uid()) and exists (
  select 1 from public.evidence_documents d
  where d.id = evidence_document_id and d.business_id = evidence_extractions.business_id
));
