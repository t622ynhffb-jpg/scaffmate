# Scaffmate

A rule-based gear-list calculator for UK tube-and-fitting scaffolds. **Phase 1:** independent
scaffolds, straight runs, with a calculation engine and a simple mobile-friendly web page.

> Estimate only. Scaffmate produces an estimating gear list, not a structural design, and it
> does not show TG20 or SG4 compliance. Ties, rakers and anything flagged must be checked by a
> competent person.

## Run it

Needs Node 20+.

```bash
npm install
npm test              # run the engine tests (Vitest)
npm run dev           # open the app at http://localhost:5173
npm run build         # type-check and build the static app into dist/
npm run preview       # serve the built app at http://localhost:4173
npm run examples      # print plain-text gear lists for sample jobs
npm run screenshots   # (after build) headless-Chromium screenshots into ../screenshots
```

The first time you run `npm run screenshots`, also run `npx playwright install chromium`.

The built app in `dist/` is a set of static files, so any static host can serve it. Jobs are saved
in the browser (localStorage) on the device you use.

## How the rules are organised

```
src/engine/
  rulebook.ts   ← THE RULEBOOK: every rule in plain English with a status tag, the spec
                  section, any open question, its SOURCES, plus DEFAULTS
                  (every tunable number: bay sizes, kicker, 1.1m handrail, stock lengths …)
  calculate.ts  ← the pipeline, in the order of spec §25: geometry → bays and standards →
                  lift levels → standards → kicker → ledgers → transoms → board-support
                  transoms → boards → toe boards → handrails → bracing → access → extras
  stock.ts      ← stock lengths in feet, physical lengths in mm, run selection
  gearlist.ts   ← counts components into the gear list (nothing else)
  types.ts
src/ui/         ← React page: 1 Job Setup / 2 Scaffold & Loadout tabs, steppers, lift cards,
                  saved jobs, CSV and Print/PDF, gear list with "why" for every line.
                  Look and layout copied from the owner's previous Scaffmate app (colours, Barlow
                  Condensed / IBM Plex fonts, header, numbered section heads, steppers, lift cards);
                  none of its calculation code is used. See DESIGN-NOTES.md.
tests/          ← regression tests from the owner's examples and invariant tests
QUESTIONS.md    ← open construction-rule questions for the owner
```

Status tags (shown on every expanded gear line):

| Tag | Meaning |
| --- | --- |
| Confirmed rule | The owner stated it (spec or later answers). |
| Taught example | Taken from one of the owner's worked examples. |
| From your photos | Read from the owner's site photos (ladder halo); awaiting his check. |
| SG4:22 (owner-supplied) | From the NASC SG4:22 PDF the owner supplied, with page reference. |
| TG20 / guidance (public source) | From public TG20 summaries, compliance sheets, NASC/HSE material; the URL is on the line. Not owner-confirmed. |
| Assumption | Labelled default where nothing settles it; asked in `QUESTIONS.md`. |

Where guidance and an owner rule disagree, the owner's rule is used and the job shows a warning.
The app never claims TG20 or SG4 compliance.

How it works:

- **Every physical item is a component.** Each tube, board, fitting and piece of equipment is
  created by a rule, with its own id, stock size, physical length, required length, position
  and a one-line reason.
- **Fittings come from connections.** Every double, swivel, wrap, sleeve and BRC records the
  two components it joins. The fitting count is a count of those connections.
- **The gear list only counts.** Each line can be expanded to show which rules produced it,
  each rule's status, and the reasons.
- **Real sizes inside, feet outside.** The engine works in millimetres. Stock is described in
  feet (21ft = 6.40m, 13ft = 3.96m …) and is only chosen if it is physically long enough. The
  nominal metric names (4m → 13ft) are for display only, so nominal rounding can never pick an
  undersized tube.
- **Nothing is hardcoded per size.** Changing any input recalculates the whole arrangement.
- **Assumptions are visible.** Where the spec is silent, a labelled default in `DEFAULTS` keeps
  the engine running. Gear lines that rely on one are highlighted, the job's notes list it, and
  `QUESTIONS.md` asks about it.

To change a rule, edit the number in `DEFAULTS`, or the rule's step in `calculate.ts`, then run
`npm test`. Never edit an expected quantity in a regression test to make it pass: those numbers
come from the owner.

## What is not covered yet

Corners and returns, staircases (design needed: worked out from the drawing, no gear counted), full cantilever scaffolds (design needed), the cantilever fan itself, loading bay beams, façade and plan bracing, ties and the gate, birdcage bracing, ties, access and maximum heights (the public TG20 material does not give them; they are flagged, not counted), tie design (positions are only estimated), raker design, short access
handrails and inside-board handrails, intermediate kicker handrails, PDF export, a reader for hand-drawn or very faint drawings (the drawing reader needs a clear drawing and your own free Google key),
sign-in, sharing, pricing, and 2D/3D drawings. See `QUESTIONS.md`.

## Drawing reader

Page 1 → Settings: paste a free Google Gemini key (kept in this browser's localStorage on the phone only, sent only to Google in a request header, never saved in a job). Uploading a drawing then sends it from the browser straight to `gemini-3.5-flash-lite` with a JSON prompt. Page 2 is prefilled with what the drawing shows, marked "from drawing"; anything not shown (or outside a sensible range) is left blank and marked "not on drawing". Lengths are converted in code, never by the model. Drawings are sent to Google.
