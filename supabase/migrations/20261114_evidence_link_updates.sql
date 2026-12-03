-- WELLCOME v0.26: allow business members to connect existing evidence to a record.
-- Run once in Supabase SQL Editor. This does not change or delete stored files.
grant update (link_type, link_id) on public.evidence_documents to authenticated;
drop policy if exists "business members can link evidence documents" on public.evidence_documents;
create policy "business members can link evidence documents"
on public.evidence_documents for update to authenticated
using (public.is_business_member(business_id))
with check (
  public.is_business_member(business_id)
  and (
    (link_type is null and link_id is null)
    or (link_type = 'order' and exists (select 1 from public.orders o where o.id = link_id and o.business_id = evidence_documents.business_id))
    or (link_type = 'payment' and exists (select 1 from public.payments p where p.id = link_id and p.business_id = evidence_documents.business_id))
    or (link_type = 'expense' and exists (select 1 from public.expenses e where e.id = link_id and e.business_id = evidence_documents.business_id))
  )
);
