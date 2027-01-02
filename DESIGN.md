---
name: AEMS
description: How AEMS screens should look and behave, and why. Exact values live in the theme files.
---

# AEMS design guide

## Overview

AEMS runs live freestyle kayaking competitions. People use it under time pressure, often outdoors, and a misread or mis-tapped control can change a result. Choose clarity and speed over decoration.

It has three surfaces, each with its own theme. Decide which one you are working on first.

| Surface | Used by | Priority | Theme |
| --- | --- | --- | --- |
| **App**: judging, chief judge, admin, scoresheets, broadcast controller | Judges on tablets, officials on laptops | Fast, accurate input | [`_app.tsx`](Webapp/src/pages/_app.tsx) |
| **Arena**: venue screen | Spectators at a distance | Large, high-contrast text | [`arenaTheme.tsx`](Webapp/src/components/arena/arenaTheme.tsx) |
| **Overlay**: graphics over live video | Broadcast viewers | Legible over any picture, aligned to the artwork | [`overlayTheme.tsx`](Webapp/src/components/broadcast/overlayTheme.tsx) |

Take values from the theme. This guide does not repeat them, so the two cannot disagree.

## Colors

The overlay uses Paddle Worldwide's brand colours. The app uses its own related palette, in light and dark modes.

In the app, each colour has a job:

| Palette colour | Use for |
| --- | --- |
| `primary` (orange) | The main action, and the first of a pair (L, F) |
| `secondary` (blue) | The selected or held state, and the second of a pair (R, B) |
| `error` (pink) | Errors, destructive actions, and a judge out of step with the chief judge |
| `info` (purple) | PDF downloads |

- Use orange and blue as fills with dark text. In light mode, neither is readable as text on white.
- Never rely on colour alone. Pair it with a label, an icon or a pressed state.
- "On air" has its own red. It is a normal working state, so do not use `error` for it.
- On the overlay, put white text on black panels, and black text on light or orange panels.
- On the arena, use white text on dark grey panels over black.

## Typography

- Inter Tight is for everything except the figures below.
- DM Mono is for scores and times on the arena and overlay, so digits do not shift as they change. Mark them with `dataClassName` from [`fonts.ts`](Webapp/src/fonts.ts).
- Load fonts through `fonts.ts`. They are bundled at build time because venues may have no internet.
- Pick a theme `variant` before setting a font size.

## Layout

- **App:** design for a tablet first. A full scoresheet, such as ICF 2026, should fit without overflowing, so judging screens are deliberately dense.
- **Arena:** fill the screen. Nobody can scroll it.
- **Overlay:** design for a 1920×1080 frame. Positions match licensed background artwork, so do not move or resize anything without checking it against a graphics pack. Check the fallback look too.

## Components

- Use MUI components and adjust them in the theme. Inline `sx` overrides the theme, so keep it for one-off layout.
- Cards shared by the arena and overlay take their differences from the theme, not from props or branches. See [ADR011](docs/decisions/ADR011-separate-overlay-data-logic-from-presentation-wrappers.md).
- **Touch targets:** make new judging controls at least 44px in both directions. Where a dense scoresheet rules that out, go no smaller than 32px and leave a gap between neighbours.
- **Deleting:** guard it against a single stray tap. Use `DoubleClickDeleteButton` for items in a list.
- **Locked runs:** disable the controls and keep the scores visible.
- **Feedback:** use a toast for the result of an action, and an `Alert` for a condition that persists.
- **Keyboard and assistive technology:** keep focus visible, and give icon-only buttons an accessible name.

## Do's and Don'ts

**Do**

- Check app changes in both light and dark mode.
- Turn off non-essential motion when the user prefers reduced motion.
- Show "DNS" for a did-not-start run and "-" for a run with no score yet.

**Don't**

- Restyle one surface by editing a component that another one shares.
- Load fonts, icons or images from the internet.
- Add a new colour when an existing one already has that meaning.
- Add decoration or animation to judging screens.
