# Proposal

## Why

Issue #408: a saved results or start-list PDF is named after a random UUID, not what it
contains. The server already sends a `Content-Disposition` filename, but the webapp fetches
the PDF as a blob and opens a blob URL in a new window, so the browser never sees that
filename. The server's names were also hard to read (underscores for spaces) and the header
was not valid for non-ASCII competition names.

## What Changes

- The three PDF endpoints name the file `<competition> - <event> - <phase> results.pdf`,
  `<competition> - <heat> startlist.pdf` (or `<competition> - <n> heats startlist.pdf`) and
  `<competition> - <heat> results.pdf`, keeping spaces and sanitising only characters unsafe
  in filenames or headers.
- `Content-Disposition` carries an ASCII `filename` fallback and an RFC 5987 `filename*`, and
  CORS exposes the header so the webapp can read it.
- The webapp's one shared PDF helper saves the file using that name instead of opening a blob
  window.
