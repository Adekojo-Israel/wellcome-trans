# WELLCOME v0.24 — Document analysis feedback and evidence file actions

## Fixes
- Added a persistent, accessible analysis progress panel so analysis no longer appears to do nothing after the short toast expires.
- Added explicit PDF.js worker configuration for browser PDF text extraction and scanned-page rendering.
- Kept local PDF text extraction and Tesseract OCR on-device; no paid AI API is called.
- Changed Download original to download the actual file instead of opening a PDF in a browser tab.
- Added Open with another app using the browser's native file-sharing chooser where supported, with a browser-tab fallback.
- Preserved private Supabase Storage retrieval and existing evidence records.

## Limitations
- Open with depends on browser and operating-system support for file sharing. On Android, a compatible browser can show the system share sheet and available apps.
- Download behaviour can vary by browser and Android file permissions.
- Extraction remains heuristic OCR/text parsing, not generative AI; extracted fields require human review.
- PDF/image extraction only; Word and Excel extraction are not included yet.
- Supabase Free Plan quotas and inactivity pausing still apply.

## Verification
- JavaScript syntax checked for all project scripts.
- ZIP archive integrity checked.
- Actual browser OCR, PDF worker CDN loading, Android file chooser and Supabase runtime behaviour still require user testing.
