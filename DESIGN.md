# Kreyator design direction

Design Read: workflow dashboard and batch creation form for a solo creator producing short vertical video in batches, in a matte dark studio style carried over from CutLine, dial ENERGY 2 / RHYTHM 2 / MOTION 1.

Dial: ENERGY 2 / RHYTHM 2 / MOTION 1

## Why dark

Kreyator is a video tool. The 9:16 previews are the most colorful thing on screen, and a near-black canvas keeps the chrome out of their way during long sessions. This is a product reason, not a trend. A light/dark toggle is not built yet; if added, both themes must be verified (R-34).

## Palette

Neutral base plus one accent. Tokens live in `app/app.css` under `@theme`.

| Token | Value | Use |
|---|---|---|
| `canvas` | `#09090B` | Page background |
| `surface` / `raised` / `hover` | `#121216` / `#18181D` / `#1A1A22` | Panels, cards, hovered rows |
| `line` / `line-strong` | `#27272A` / `#3F3F46` | Borders and dividers |
| `ink` / `ink-soft` / `ink-muted` / `ink-faint` | `#F4F4F5` / `#D4D4D8` / `#A1A1AA` / `#8A8A93` | Text. `ink-faint` is the lowest allowed text color (4.5:1 on `canvas` and `raised`) |
| `accent` | `#FF2E54` | The one accent: current nav item, selection border, focus ring, icons on dark |
| `accent-strong` / `accent-deep` | `#E11D48` / `#BE123C` | Fill and hover of the primary button. White text on `#FF2E54` is only 3.65:1, so the fill is darker |
| `info`, `danger` | `#3B82F6`, `#DC2626` (+ `-ink` text variants) | Status only (storyboard stage, needs attention). Never decoration |
| Stage chips | Tailwind `amber`, `emerald`, `violet` at 10% fill, `-300` text | One hue per pipeline stage in the queue table (voiceover, MP4 rendered, scheduled). They sit inside chips only, so the page stays neutral plus one accent |

The accent marks the key moment: where the user is, what is selected, the one primary action per screen.

## Type

- Display: Outfit, for the wordmark and page titles. Chosen for a compact geometric voice that reads well at small header sizes.
- Body: Plus Jakarta Sans. Open apertures keep dense tables and Indonesian copy readable.
- Mono: JetBrains Mono, only for durations and timecodes, where aligned digits matter.

## Shape and depth

- Radius: `rounded-lg` for controls, `rounded-xl` for cards and panels. Nothing else is fully round except avatars.
- Glow, glass, and shadow are not used. Selection is a border color change, not a halo.
- Motion: hover and focus transitions only. Loading uses a spinner with a text label.

## Focal point per screen

- Dashboard: the production queue table. The funnel row above it is a filter, not a stat block.
- Create: the idea form leading to "Generate ideas", the single primary action.

## Placeholder data

Everything shown before the backend exists is sample data and is labelled as such on screen. Counts in the funnel are derived from the sample rows, never typed in.
