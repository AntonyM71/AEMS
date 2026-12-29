# Proposal

## Why

Issue #408: a PDF opened from the webapp is titled and saved with a random blob UUID instead
of its contents. The server already sends a `Content-Disposition` filename, but the webapp
fetches the PDF as a blob and opens a blob URL, so the browser never sees that filename. The
server's names were also hard to read (underscores for spaces) and the header was not valid
for non-ASCII competition names.

## What Changes

- The three PDF endpoints name the file `<competition> - <event> - <phase> results.pdf`,
  `<competition> - <heat> startlist.pdf` (or `<competition> - <n> heats startlist.pdf`) and
  `<competition> - <heat> results.pdf`, keeping spaces and sanitising only characters unsafe
  in filenames or headers.
- `Content-Disposition` is `inline` with an ASCII `filename` fallback and an RFC 5987
  `filename*`, so the browser uses the name as the tab title and the Save As name.
- The webapp opens the endpoint URL in a new tab with `window.open` instead of fetching a blob.
  A server error now shows in the new tab rather than as a toast.
