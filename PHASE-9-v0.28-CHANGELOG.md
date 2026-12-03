# WELLCOME v0.28 — Analytics Layout & Evidence Actions

## Changes
- Reworked the monthly overview hierarchy: amount collected, expenses, net cash movement and outstanding balance are the headline indicators.
- Added a compact top-right analytics panel for active orders, order collection rate, active order value and current-month order/payment counts.
- Collection rate is calculated from recorded payments linked to active orders divided by active order value; it is not presented as bank-verified collection.
- Clarified the six-month chart legend and labels to show amount collected versus expenses.
- Improved Business Evidence Map layout, legend, connected-record cards, missing-evidence treatment and mobile stacking.
- Replaced the row of document action buttons with a three-dot overflow menu containing Download PDF, Download original, Share and Open with another app.
- PDF download now validates the PDF file signature before saving, uses a dedicated PDF MIME type and a browser download anchor. Download original preserves the source file format.

## Verification
- JavaScript syntax checks passed for app.js, document-intelligence.js, cloud-sync.js and auth.js.
- ZIP integrity check passed after packaging.
- Android device/browser download and native share-sheet behavior still require live-device verification; browser support varies.
