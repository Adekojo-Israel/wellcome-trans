# WELLCOME v0.21 — Phase 8 Document Intelligence

## Added
- New Supabase Edge Function: `wellcome-document-intelligence`.
- Evidence-centre action to analyse a cloud-stored document.
- Structured extraction for document type, issuer, recipient, dates, identifiers, totals, paid/balance amounts, line items, summary, confidence estimate and warnings.
- Extraction results stored in business-scoped `evidence_extractions` with RLS.
- The function downloads evidence using the signed-in user's JWT; it does not use a service-role key.
- AI results are explicitly advisory and do not establish authenticity, legal validity or payment settlement.

## Deployment required
1. Run `supabase/migrations/20261114_document_intelligence.sql` in Supabase SQL Editor.
2. Deploy `supabase/functions/wellcome-document-intelligence/index.ts` as an Edge Function named `wellcome-document-intelligence`.
3. Confirm the Supabase project has the `OPENAI_API_KEY` Edge Function secret. Do not paste the key into frontend code or chat.
4. Replace the app files with this build and test Analyse document on a cloud-stored PDF or JPG.

The old `wellcome-assistant` is intentionally retained for now. Remove it only after the new function and Evidence-centre analysis are verified.

## Verification status
Static JavaScript syntax and ZIP integrity can be checked locally. Supabase deployment, OpenAI key configuration, model access, live extraction, RLS and browser rendering still require testing in the user's project.


## v0.22 — Cost-conscious document model
- Updated the Document Intelligence model from `gpt-6-astra` to `gpt-6.1-terra`, a model described by OpenAI for visual reasoning. This reduces the published standard short-context token rates while retaining a visual-reasoning model. Actual extraction quality and account access must be tested.
