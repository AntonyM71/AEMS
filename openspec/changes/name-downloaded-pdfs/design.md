# Design

All three endpoints already route through `create_pdf_response`, and all three webapp
downloads now route through `downloadPdf` in `Webapp/src/utils/pdfDownload.ts`, so the
fix lives in those two places. The helper triggers a download via an anchor's `download`
attribute, taking the name from `filename*` when present, then `filename`. PDFs are saved
rather than opened in a new tab; the browser's PDF viewer can open the saved file.
