# WELLCOME v0.25 — Document analysis usability and sharing

## Changes
- Added a cancellable analysis overlay. Cancelling terminates active OCR workers and PDF loading tasks where supported.
- Reuses the Tesseract worker between successful analyses to reduce repeat OCR startup time. First-time OCR and scanned multi-page documents can still take longer than 2–3 seconds, depending on device and network.
- Reconstructed selectable PDF text into reading lines using PDF item positions rather than flattening all text into one line.
- Reformatted extracted text as the primary result; moved document metadata and review warnings into compact expandable sections.
- Added copy-extracted-text action.
- Added Share evidence using the Android/browser native file-sharing sheet when supported, with download fallback.

## Verification
- JavaScript syntax and ZIP integrity checks performed.
- Runtime OCR speed, cancellation on-device, native Android share sheet and extraction accuracy require user testing.
