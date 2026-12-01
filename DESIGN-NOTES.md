# Design notes: what was taken from the old Scaffmate app

Reference: the owner's previous Replit app (`artifacts/scaffold-loadout/src`). We only used how it looks.
None of its calculation code (`lib/*`) is used. Our engine in `src/engine` is still the only source of numbers.

## Reused (look and markup patterns, rewritten as plain CSS with no Tailwind or shadcn)
- **Colours** from `index.css`:
  - ink header hsl(215 28% 14%)
  - hazard yellow hsl(43 96% 52%)
  - page hsl(210 14% 93%)
  - cards hsl(210 20% 98%)
  - borders, muted text and 4px corners
- **Fonts:** Barlow Condensed (headings and big numbers), IBM Plex Sans (body text), IBM Plex Mono (figures and units). These are Google Fonts, loaded the same way as the old app.
- **Header** (`pages/estimator.tsx`):
  - 4px hazard stripe and yellow SCAFFMATE wordmark
  - mono tagline and "Saved in this browser" status dot
  - New job, CSV and yellow Print / PDF buttons
  - pale-yellow disclaimer band with a shield icon
- **Workflow buttons:** "1 · Job setup" and "2 · Scaffold & loadout". The active one is yellow.
- **Job setup page** (`job-setup.tsx`):
  - section head "00 Job setup"
  - customer name, full site address (3 lines), job name and job reference side by side, scaffold type, loading duty
  - same placeholders and help text style
- **Section heads** (`fields.tsx` SectionHead): dark square badge "01/02/03/04" with yellow mono digits and a Barlow uppercase title. Optional note on the right, such as "top 7.2ft".
- **Field labels** (`fields.tsx` Field): 11px uppercase spaced-out label, with a small mono unit hint on the right.
- **Steppers** (`fields.tsx` NumField): bordered box with − and + at each side, the number centred in mono font and the unit inside the box. Yellow ring when selected.
- **Segmented choice** (Feet / Metres; Off stop ends / Based out) and **switch** (dark track with a yellow knob), from `fields.tsx`.
- **Lift cards** (`job-editor.tsx`): "LIFT n" title, a Boarded switch on the right, a height stepper, and the mono line "Elevation from ground: …".
- **Board count cards** with a short description under each, as in the old app.
- **Bay strip** (a bar split into bays), from `job-editor.tsx`.
- **Results area:**
  - big job-name heading with a reference/customer line and a "Site:" box
  - stat tiles in Barlow
  - tube-by-length grid with a yellow bar
  - underlined accent tabs (Loadout / Notes & rules)
  - table-style gear list with grey uppercase column heads (`results.tsx`)
  - empty state on grid paper with a hazard bar

## Not reused
- All of `lib/*`: estimator, loadout, bay-layout, hatch, lifts, stock-segmentation, tube-equipment and the rest.
- shadcn/Tailwind, react-query, wouter and lucide icons. Icons are small inline SVGs instead.

## Features in the old app worth adding later (ideas only, need rules from the owner first)
- Editing bays one by one (add or remove a bay, set its span) with a "regenerate bays" option.
- Per-lift ladder entry (Left / Right / Front / Through lift) and a per-lift inside-handrail switch.
- Hop-ups, staircases and beams (beam-only jobs).
- Board rows per bay, and brace coupler choice (boarded and unboarded lifts).
- Ends marked Exposed or Enclosed, and standard stock options (minimum upright stock).
- Hatch board cut list ("confirm supports before cutting").
- A "Take with you" checklist on the loadout, and an editable list of extra materials.
- A Checks tab: arithmetic self-checks on the current job, shown as a pass count.
- Side and plan scaffold sketch (SVG), a 3D view, and a sketch in the printout.
- Drawings and photos upload, including reading measurements off a drawing (drawing-extract).
- Sole board length setting, and the save status saved automatically in the browser.
