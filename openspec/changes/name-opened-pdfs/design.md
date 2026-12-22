# Design

All three endpoints route through `create_pdf_response`, so the header is set in that one
place. The PDF endpoints are plain GETs, so the webapp navigates a new tab straight to the
URL; the browser then reads `Content-Disposition: inline` for the tab title and Save As name.
No CORS exposure is needed because a navigation is not a cross-origin fetch. Behind nginx the
`/api/` proxy passes the header through unchanged.
