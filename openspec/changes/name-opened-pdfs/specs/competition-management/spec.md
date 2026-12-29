# Spec Delta

## ADDED Requirements

### Requirement: Opened PDFs have meaningful filenames
Every PDF the server returns SHALL carry a `Content-Disposition: inline` header naming the file after its contents, in the form `<competition> - <event> - <phase> results.pdf` for a phase, `<competition> - <heat> startlist.pdf` for one heat's draw, `<competition> - <n> heats startlist.pdf` for several heats' draw, and `<competition> - <heat> results.pdf` for a heat's results. Characters that are control characters, invalid in common filenames, or header delimiters SHALL be replaced or removed, and the header SHALL include an RFC 5987 `filename*` so non-ASCII names survive. The webapp SHALL open the PDF in a new browser tab, which uses that name as its title and as the default Save As name.

#### Scenario: Opening a phase results PDF
- **WHEN** an operator opens the results PDF for phase "Final" of event "Open" in competition "Nationals"
- **THEN** a new tab opens the PDF with filename `Nationals - Open - Final results.pdf`

#### Scenario: Competition name with unsafe characters
- **WHEN** a competition name contains `/` or a non-ASCII letter
- **THEN** the header contains no path separator, and `filename*` holds the percent-encoded UTF-8 name
