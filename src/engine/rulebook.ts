/**
 * THE RULEBOOK
 * ------------
 * Every construction rule the engine applies, in one place, in plain English.
 * Each rule is tagged the way the owner's handover spec labels it:
 *   - confirmed  : confirmed estimating rule (stated as a rule by the owner)
 *   - example    : configuration-specific example (taught for a particular arrangement;
 *                  the engine generalises it, so check before relying on it)
 *   - assumption : unverified assumption (spec is silent/ambiguous; a labelled default
 *                  keeps the engine running and the output flags it; see QUESTIONS.md)
 *
 * All tunable numbers live in DEFAULTS below. Change a number there and the whole
 * arrangement recalculates; nothing is hardcoded per scaffold size.
 */
import type { Duty, RuleStatus } from './types';

export interface Rule {
  id: string;
  title: string;
  status: RuleStatus;
  /** Section of the handover spec the rule comes from. */
  spec: string;
  text: string;
  /** Question number in QUESTIONS.md, when the rule needs the owner's confirmation. */
  question?: string;
}

export const RULES: Rule[] = [
  // ---- Geometry -------------------------------------------------------------
  { id: 'G1-run-length', title: 'Run length definition', status: 'assumption', spec: '§5, §8, §14', question: 'Q1',
    text: 'The entered length is the overall run (end to end of ledgers and boards). End standards are set in from each end by DEFAULTS.standardSetInMm.' },
  { id: 'G2-bays', title: 'Bays from length and duty', status: 'confirmed', spec: '§5',
    text: 'Bays = standards span ÷ maximum bay length for the duty, rounded up. Very light/light 2.4m, general purpose 2.0m, heavy 1.8m (provisional estimating defaults).' },
  { id: 'G3-remainder-bay', title: 'Shorter remainder bay', status: 'assumption', spec: '§5', question: 'Q2',
    text: 'Full-size bays from the left, with one shorter remainder bay at the right-hand end.' },
  { id: 'G4-standard-pairs', title: 'One pair of standards per bay plus one', status: 'confirmed', spec: '§5, §22',
    text: 'On a straight independent run every bay adds a pair of standards (inside + outside): pairs = bays + 1.' },
  { id: 'G5-width', title: 'Width between standard rows', status: 'example', spec: '§9', question: 'Q15',
    text: 'Taught: 38in (965mm) between rows for 4 outside boards. Other board counts: boards × board width + the same 65mm clearance.' },
  { id: 'G6-lift-levels', title: 'Lift levels', status: 'example', spec: '§6',
    text: 'Kicker at 200mm, lifts at 2m by default (each measured from the level below); every lift height is editable.' },

  // ---- Standards ------------------------------------------------------------
  { id: 'S1-full-height', title: 'Full-height standards', status: 'example', spec: '§6',
    text: 'Outside standards and inside stop-end standards reach the highest boarded lift + 1.1m for handrails (one 2m lift with 200mm kicker = 3.3m → 13ft). Shortest stock tube that is physically long enough.' },
  { id: 'S2-inside-stop-end', title: 'Inside stop-end standards full height', status: 'confirmed', spec: '§6, §13, §22',
    text: 'Inside standards at both stop ends go full height for stop-end handrails, inside-board handrails and ladder gates, even when the ladder is at that stop end.' },
  { id: 'S3-intermediate-inside', title: 'Intermediate inside standards', status: 'assumption', spec: '§6', question: 'Q4',
    text: 'Intermediate inside standards stop short of handrail height: highest boarded lift + DEFAULTS.intermediateInsideProjectionMm (500mm → 10ft on a one-lift job).' },
  { id: 'S4-top-unboarded', title: 'Unboarded top lift connection', status: 'assumption', spec: '§6', question: 'Q13',
    text: 'If the top lift is not boarded, standards still reach the top lift + DEFAULTS.topLiftConnectionMm for the ledger connection.' },
  { id: 'S5-stagger', title: 'Staggered standard joints', status: 'example', spec: '§6, §19, §20', question: 'Q3',
    text: 'When standards must be jointed (3+ lifts), alternate 16ft and 10ft starters in a checkerboard so adjacent joints are at different heights. Extensions: 21ft tubes until the remainder fits one stock tube, then the shortest tube that reaches.' },
  { id: 'S6-standard-joint', title: 'Standard joint connection', status: 'assumption', spec: '§6',
    text: 'Each joint in a standard uses one sleeve coupler (change DEFAULTS.standardJoint to "spigot" for joint pins).' },

  // ---- Kicker ---------------------------------------------------------------
  { id: 'K1-base', title: 'Base plate and sole board per standard', status: 'confirmed', spec: '§7, §19, §20',
    text: 'One base plate and one sole board for each standard position.' },
  { id: 'K2-kicker-ledgers', title: 'Kicker ledgers', status: 'confirmed', spec: '§7, §20',
    text: 'Inside and outside kicker ledgers along the full run.' },
  { id: 'K3-kicker-transoms', title: 'Kicker structural transoms', status: 'confirmed', spec: '§7, §20',
    text: 'One structural transom per standard pair at kicker level.' },
  { id: 'K4-boxed-handrail', title: 'Kicker boxed handrail', status: 'example', spec: '§7, §20', question: 'Q7',
    text: 'Taught 13ft example: two longitudinal boxed handrail tubes (full run) and two stop-end handrail tubes. Fixed with a double at every standard they pass (fitting count assumed).' },
  { id: 'K5-no-temp-kicker-boards', title: 'No temporary kicker boards', status: 'confirmed', spec: '§7',
    text: 'Temporary kicker boards are reused on the first boarded lift, so they are never counted, listed or warned about.' },

  // ---- Lifts ----------------------------------------------------------------
  { id: 'L1-ledgers', title: 'Ledgers every lift', status: 'confirmed', spec: '§8, §20',
    text: 'Inside and outside ledgers along the full run at every lift, from stock combinations (26ft → 21ft + 5ft).' },
  { id: 'L2-ledger-doubles', title: 'Double per ledger connection', status: 'confirmed', spec: '§8',
    text: 'Each ledger connection to a standard needs one double fitting.' },
  { id: 'L3-structural-transoms', title: 'Structural transoms', status: 'confirmed', spec: '§9, §20',
    text: 'One structural transom per standard pair per lift, beneath the ledgers, one double at the inside and one at the outside connection.' },
  { id: 'L4-transom-length', title: 'Transom length', status: 'example', spec: '§9', question: 'Q15',
    text: 'Transoms span outside projection + row spacing + inside boards + inside projection (38in + 2 inside boards → 5ft).' },
  { id: 'L5-unboarded-lift', title: 'Unboarded lift content', status: 'assumption', spec: '§15', question: 'Q13',
    text: 'An unboarded lift gets ledgers, structural transoms and bracing only: no boards, board transoms, toe boards or handrails.' },
  { id: 'L6-tube-joints', title: 'Joints in longitudinal tubes', status: 'assumption', spec: '§8',
    text: 'Where a ledger/handrail run uses more than one tube, each joint uses one sleeve coupler. Tube order alternates lift to lift so joints are not all in one bay.' },
  { id: 'L7-tube-selection', title: 'Longitudinal tube stock selection', status: 'example', spec: '§8, §12', question: 'Q6',
    text: 'Fewest tubes that physically reach; then least overrun; then longest tube first (26ft → 21+5; 23ft handrail → 13+10, never 21 + an overrun into the ladder opening).' },

  // ---- Boards ---------------------------------------------------------------
  { id: 'B1-board-support', title: 'Board-support transoms', status: 'confirmed', spec: '§10, §20',
    text: 'Separate from structural transoms. Each board length needs supports about every 1m (max 1.2m) between its end supports: a 13ft board gets 5. Two wraps each.' },
  { id: 'B2-butt-joints', title: 'Supports at board joints', status: 'assumption', spec: '§10, §14', question: 'Q5',
    text: 'Where boards butt end to end, each board end has its own support transom (two transoms at a joint).' },
  { id: 'B3-board-selection', title: 'Board stock selection', status: 'example', spec: '§14', question: 'Q6',
    text: 'Fewest boards that cover the run, then least overrun, then the most even lengths (13ft → 13; 16ft → 8+8 not 13+5; 26ft → 13+13).' },
  { id: 'B4-platform-boards', title: 'Platform boards', status: 'confirmed', spec: '§14, §19, §20',
    text: 'Every boarded lift: one board run per longitudinal board position (outside boards + inside boards).' },
  { id: 'B5-outside-toe-board', title: 'Outside toe board', status: 'confirmed', spec: '§14, §19, §20',
    text: 'One outside toe-board run per boarded lift, shortened by the ladder opening where the front ladder lands (13ft run → 10ft).' },
  { id: 'B6-stop-end-toe-boards', title: 'Stop-end toe boards', status: 'confirmed', spec: '§13, §19, §20',
    text: 'One stop-end toe board at each end of every boarded lift, long enough for the full platform width (5ft for 38in + 2 inside boards).' },
  { id: 'B7-hatch', title: 'Ladder hatch boards', status: 'confirmed', spec: '§16, §19, §20',
    text: 'Each boarded lift the ladder passes up through: two full-length boards in the end board length are replaced (not added to) by two boards shortened by the 3ft opening (8ft → 5ft, 13ft → 10ft). Hatches alternate ends.' },
  { id: 'B8-brc', title: 'One BRC per pair of hatch boards', status: 'confirmed', spec: '§16',
    text: 'One BRC per pair of shortened hatch boards, not one per board.' },

  // ---- Handrails ------------------------------------------------------------
  { id: 'H1-outside-handrails', title: 'Outside handrails', status: 'confirmed', spec: '§12, §20',
    text: 'Each boarded lift: main handrail and intermediate handrail along the outside, each a full run less any front ladder opening (13ft with 3ft opening → two 10ft).' },
  { id: 'H2-handrail-doubles', title: 'Handrail fittings', status: 'assumption', spec: '§12',
    text: 'Handrails fix to each outside standard they pass with one double.' },
  { id: 'H3-stop-end-handrails', title: 'Stop-end handrails', status: 'confirmed', spec: '§12, §13',
    text: 'Each boarded lift: main and intermediate handrail across both stop ends (tube long enough for full platform width), one double at each standard.' },
  { id: 'H4-droppers', title: 'Toe-board droppers', status: 'assumption', spec: '§13', question: 'Q8',
    text: 'Dropper make-up is taught (one 5ft tube, two doubles, one wrap). Count assumed: one per stop end per boarded lift, plus one at the toe-board end at a front ladder opening.' },
  { id: 'H5-access-handrails', title: 'Short handrails at access / inside boards', status: 'assumption', spec: '§12, §13', question: 'Q12',
    text: 'Short handrails around ladder access and handrails protecting inside boards are NOT yet calculated (rule unknown).' },
  { id: 'H6-kicker-intermediate', title: 'Intermediate kicker handrails', status: 'assumption', spec: '§7, §12', question: 'Q7',
    text: 'Intermediate kicker handrails "where required" are NOT yet calculated (trigger unknown).' },

  // ---- Bracing --------------------------------------------------------------
  { id: 'BR1-ledger-brace-positions', title: 'Ledger (internal) brace positions', status: 'confirmed', spec: '§11',
    text: 'Ledger braces at standard pair 1, 3, 5 … and the final pair, in every lift (kicker to top lift; not up to the top handrail).' },
  { id: 'BR2-ledger-brace-fittings', title: 'Ledger brace fittings', status: 'confirmed', spec: '§11', question: 'Q9',
    text: 'A brace whose lower end is at a fully boarded lift cannot use a double there (boards obstruct it): double + swivel. Other ledger braces: double + double (assumed default).' },
  { id: 'BR3-sway', title: 'Sway (façade) bracing', status: 'example', spec: '§11', question: 'Q10',
    text: 'One sway-brace line per 6 bays (or part), one brace per lift from kicker to top lift, swivel at each end (fittings assumed).' },
  { id: 'BR4-brace-length', title: 'Brace tube length', status: 'assumption', spec: '§11', question: 'Q9',
    text: 'Brace length = diagonal of the braced panel + 100mm each end for the fittings; shortest stock tube that reaches.' },

  // ---- Access ---------------------------------------------------------------
  { id: 'A1-landing', title: 'Ladder landing', status: 'confirmed', spec: '§15',
    text: 'The ground ladder lands on the lowest boarded lift. A bypassed unboarded lift gets no gate.' },
  { id: 'A2-gate', title: 'Ladder gates', status: 'confirmed', spec: '§15',
    text: 'One gate per designated ladder access point (not per bay). Hatch access through a boarded lift has no gate.' },
  { id: 'A3-front-opening', title: 'Front ladder opening', status: 'example', spec: '§12, §15',
    text: 'Front access leaves a nominal 3ft opening in the outside handrails and toe board at one end of the run on the landing lift.' },
  { id: 'A4-stop-end-access', title: 'Stop-end ladder access', status: 'assumption', spec: '§15', question: 'Q12',
    text: 'Stop-end access: at the landing lift the gate replaces that end\'s stop-end handrails and toe board; full-height inside stop-end standard kept.' },
  { id: 'A5-internal-access', title: 'Internal ladder access', status: 'assumption', spec: '§15', question: 'Q12',
    text: 'Internal access: the ground ladder comes up through a hatch in the landing lift; no front opening, no gate.' },
  { id: 'A6-ladders', title: 'Ladder lengths', status: 'assumption', spec: '§15', question: 'Q11',
    text: 'One ladder from ground to the landing and one between each pair of boarded lifts above. Length = rise ÷ sin 75° + 1.05m projection, next stock size up (3–8m).' },
  { id: 'A7-ladder-support', title: 'Ladder-support tube', status: 'example', spec: '§20', question: 'Q11',
    text: 'Taught front-entrance arrangement: one 8ft ladder-support tube at the ground ladder, fixed with two doubles (fittings assumed).' },
  { id: 'A8-hatch-unit', title: 'Ladder hatch openings', status: 'confirmed', spec: '§16',
    text: 'One hatch opening in each boarded lift the ladder passes up through, alternating ends.' },

  // ---- Other ----------------------------------------------------------------
  { id: 'T1-ties', title: 'Ties', status: 'assumption', spec: '§18', question: 'Q14',
    text: 'Tie arrangement is NOT designed by the engine. A user-entered tie count is listed; tie tubes and fittings are not added.' },
  { id: 'R1-rakers', title: 'Raker trigger', status: 'example', spec: '§17',
    text: 'More than three inside boards → rakers and check fittings may be needed. Flagged for design, not calculated.' },
  { id: 'X1-extras', title: 'User-selected equipment', status: 'confirmed', spec: '§24',
    text: 'Additional equipment the user selects is listed with the user\'s quantity.' },
  { id: 'X2-loading', title: 'Loading quantities', status: 'confirmed', spec: '§24',
    text: 'Loading quantity rounds each line up to the next multiple of 5; it is shown separately and never used as the calculated count.' },
];

export interface BraceFittings {
  lower: 'double' | 'swivel';
  upper: 'double' | 'swivel';
}

export const RULE_BY_ID: Record<string, Rule> = Object.fromEntries(RULES.map((r) => [r.id, r]));

/** Tunable numbers. Each is linked to the rule that uses it. */
export const DEFAULTS = {
  // Stock (feet). Physical length = feet × 304.8mm.
  tubeStockFt: [3, 5, 6, 8, 10, 13, 16, 21],
  boardStockFt: [3, 5, 6, 8, 10, 13],

  // Geometry
  boardWidthMm: 225, // standard UK scaffold board width
  rowSpacingClearanceMm: 65, // 4 × 225 + 65 = 965mm = 38in (G5)
  standardSetInMm: 50, // G1
  maxBayMm: { 'very-light': 2400, light: 2400, general: 2000, heavy: 1800 } as Record<Duty, number>, // G2
  kickerHeightMm: 200, // G6
  liftHeightMm: 2000, // G6

  // Standards
  handrailAllowanceMm: 1100, // S1
  intermediateInsideProjectionMm: 500, // S3
  topLiftConnectionMm: 300, // S4
  staggerStarterFt: { a: 16, b: 10 }, // S5
  standardJoint: 'sleeve' as 'sleeve' | 'spigot', // S6

  // Longitudinal tubes
  maxTubeOverrunMm: 300, // L7: how far a run of tubes may overrun its required length
  maxOpeningIntrusionMm: 150, // L7: handrail overrun allowed into a ladder opening
  transomProjectionMm: 50, // L4: each end

  // Boards
  boardOverhangMm: 75, // B1: board end past its end support (50–150mm range)
  boardSupportTargetMm: 1000, // B1: preferred spacing
  boardSupportMaxMm: 1200, // B1: maximum spacing
  hatchOpeningFt: 3, // B7 (13ft → 10ft, 8ft → 5ft)
  hatchBoardsPerHatch: 2, // B7

  // Access
  ladderOpeningFt: 3, // A3
  ladderAngleDeg: 75, // A6
  ladderProjectionMm: 1050, // A6
  ladderStockM: [3, 4, 5, 6, 7, 8], // A6
  ladderSupportTubeFt: 8, // A7

  // Bracing
  braceEndAllowanceMm: 100, // BR4
  swayEveryBays: 6, // BR3
  // BR2: lower end on a fully boarded lift must not be a double (spec allows double+swivel or swivel+swivel)
  boardedBraceFittings: { lower: 'swivel', upper: 'double' } as BraceFittings,
  unboardedBraceFittings: { lower: 'double', upper: 'double' } as BraceFittings,
  swayBraceFittings: ['swivel', 'swivel'] as ('double' | 'swivel')[], // BR3

  // Droppers (H4)
  dropperTubeFt: 5,

  // Kicker (K4)
  includeBoxedHandrail: true,

  // Rakers (R1)
  rakerInsideBoardTrigger: 3, // more than this many inside boards

  loadingMultiple: 5, // X2
};

export type Params = typeof DEFAULTS;
