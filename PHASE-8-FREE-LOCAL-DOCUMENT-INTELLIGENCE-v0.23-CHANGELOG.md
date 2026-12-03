# WELLCOME v0.23 — Free local document intelligence

## Changes
- Removed the paid OpenAI API call from the document analysis path.
- Removed the unused paid `wellcome-document-intelligence` Edge Function source from this build.
- Added browser-side PDF text extraction with the existing PDF.js dependency.
- Added browser-side OCR for images and scanned PDF pages using open-source Tesseract.js.
- Added heuristic extraction for document type, document number, dates, currency, subtotal, tax, total, amount paid and balance due.
- Saves extraction output to the existing business-scoped `evidence_extractions` table using the signed-in user's Supabase session.
- Marks extraction as local OCR/rules and explicitly warns that results require human review.

## Cost and limitations
- No OpenAI API key, paid model, subscription or per-document AI charge is used.
- OCR runs in the browser. Tesseract.js and its English language data are fetched from public CDNs on first use; this requires internet access but has no API usage charge.
- Supabase free-tier storage/database quotas still apply.
- Local extraction currently supports PDF and common image formats; DOC/DOCX/XLS/XLSX are not yet supported by the analyser.
- Extraction is heuristic, not a generative AI model. It can miss or misread fields and does not verify authenticity or payment.

## Verification
- JavaScript syntax and ZIP integrity are checked locally.
- Live Supabase RLS save, OCR accuracy, CDN availability and browser rendering still require testing in the user's project.
