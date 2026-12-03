# WELLCOME v0.19 — Dark Mode Contrast and Clean Copy

- Fixed legacy theme color aliases so text and surfaces resolve to readable light- and dark-mode tokens.
- Updated activity timeline text to use the current theme tokens rather than dark hard-coded fallback colors.
- Added a Copy response action to WELLCOME AI assistant messages.
- Clipboard output removes Markdown decoration, decorative symbols and emoji while preserving readable text and paragraph structure.
- Added a fallback copy method for browsers without the Clipboard API.

Validation: JavaScript syntax and ZIP integrity checks passed. Runtime clipboard permission and visual contrast still require browser testing.
