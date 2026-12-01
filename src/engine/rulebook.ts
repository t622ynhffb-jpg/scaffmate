/**
 * THE RULEBOOK
 * ------------
 * Every construction rule the engine applies, in one place, in plain English.
 * Each rule carries a status tag:
 *   - confirmed  : confirmed by the owner (estimating rule or a direct answer from him)
 *   - example    : configuration-specific example the owner taught (the engine generalises it)
 *   - sg4        : NASC SG4:22 "Preventing Falls in Scaffolding Operations", supplied by the
 *                  owner (page = the document's printed page number)
 *   - guidance   : TG20 / industry guidance from a PUBLIC source (TG20 itself is a paid NASC
 *                  publication; these come from published summaries, compliance sheets, HSE and
 *                  NASC guidance). The source URL is on the rule. NOT a claim of TG20 compliance.
 *   - assumption : unverified assumption: a labelled default keeps the engine running and the
 *                  output flags it (see QUESTIONS.md)
 * Where guidance and an owner-confirmed rule disagree, the owner's rule is kept and the
 * conflict is flagged.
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
  /** Question number in QUESTIONS.md, when the rule still needs the owner's answer. */
  question?: string;
  /** Public guidance / SG4 references backing the rule. */
  sources?: string[];
}

/** Public sources used by the guidance rules. */
export const SOURCES = {
  sg4p15: 'SG4:22 (owner-supplied) §4.2 Working platforms, p15 and Fig 17',
  sg4p16: 'SG4:22 (owner-supplied) §4.2, p16',
  sg4p40: 'SG4:22 (owner-supplied) §6 Methods of access and egress, pp39-41 (Figs 66-68)',
  nascPoster: 'https://d37iyw84027v1q.cloudfront.net/Common/WS01_Scaffold_Inspection_Guide_Poster.pdf (Scafftag inspection guide, NASC material reproduced)',
  smartScaffolder: 'https://smartscaffolder.com/help-centre/smart-compliance/independent-compliance-check-module-2/ (summary of TG20:21 Operational Guide §6.2)',
  complianceSheet: 'https://docs.planning.org.uk/20230824/27/RZH29UBCM0P00/cwfgqzkg4gj6ekgw.pdf (published TG20:21 compliance sheet, tied independent)',
  tg20DesignP27: 'https://fliphtml5.com/jgqdh/zrpr/TG20-13_design_guide/27/ (TG20:13 Design Guide §2.1.6–2.1.7, previous edition)',
  tg20OpSlides: 'https://www.safetyaccess.co.uk/wp-content/uploads/2025/04/TG20-Operational-Guide-Rev-000-29-08-24.pdf (TG20:21 Operational Guide overview)',
  hbf: 'https://www.hbf.co.uk/documents/6160/Scaffold_Specification_Rev_2_Final_Draft_for_approval_3rd_October_2014.pdf (HBF scaffold specification §7)',
  taylorWimpey: 'https://www.taylorwimpey.co.uk/-/twdxmedia/Files/Head-Office/Commercial/ScaffoldingFreeStandingLadders.pdf (§5.1.14 TG20:21 inspection points)',
  hseLadders: 'https://www.hse.gov.uk/work-at-height/ladders/securing-ladders-used-for-access.htm',
  sg25: 'https://www.hbf.co.uk/documents/10412/NASC_SG25-20-Access-and-Egress-from-Scaffolding-FINAL.pdf (NASC SG25:20)',
};

export const RULES: Rule[] = [
  // ---- Geometry -------------------------------------------------------------
  { id: 'G1-run-length', title: 'Run length = whole length', status: 'confirmed', spec: '§5, §8, §14; owner answer',
    text: 'The entered length is the whole length of the scaffold (owner: "the whole length 26ft"): ledgers and boards run end to end. End standards are set in from each end by DEFAULTS.standardSetInMm.' },
  { id: 'G2-bays', title: 'Bays from length and duty', status: 'confirmed', spec: '§5',
    sources: ['nascPoster', 'smartScaffolder'],
    text: 'Bays = standards span ÷ maximum bay length, rounded up. Very light/light 2.4m, general purpose 2.0m, heavy 1.8m (owner\'s estimating defaults). Public TG20 summaries agree: class 3 general purpose 2.0m, class 4 heavy 1.8m.' },
  { id: 'G2b-light-bay-conditions', title: '2.4m bays: guidance conditions', status: 'guidance', spec: '§5', question: 'Q3',
    sources: ['smartScaffolder', 'nascPoster'],
    text: 'Public TG20:21 summary: 2.4m bays (load class 1–2) only up to 10m to the top lift, with at most one inside board, not sheeted (netting allowed), no significant façade openings and site wind factor ≤ 30; otherwise 2.0m. The owner\'s 2.4m default is kept and a conflict is flagged.' },
  { id: 'G3-remainder-bay', title: 'Shorter remainder bay', status: 'assumption', spec: '§5', question: 'Q3',
    text: 'Full-size bays from the left, with one shorter remainder bay at the right-hand end.' },
  { id: 'G4-standard-pairs', title: 'One pair of standards per bay plus one', status: 'confirmed', spec: '§5, §22',
    text: 'On a straight independent run every bay adds a pair of standards (inside + outside): pairs = bays + 1.' },
  { id: 'G5-width', title: 'Width between standard rows', status: 'example', spec: '§9', question: 'Q10',
    text: 'Taught: 38in (965mm) between rows for 4 outside boards. Other board counts: boards × board width + the same 65mm clearance.' },
  { id: 'G6-lift-levels', title: 'Lift levels', status: 'example', spec: '§6',
    text: 'Kicker at 200mm, lifts at 2m by default (each measured from the level below); every lift height is editable.' },
  { id: 'G7-lift-height-limits', title: 'Lift heights in standard configurations', status: 'guidance', spec: '§6',
    sources: ['nascPoster'],
    text: 'TG20 compliance sheets cover lift heights up to 2.0m, with the base lift up to 2.7m. Taller lifts are flagged as possibly needing a design.' },

  // ---- Standards ------------------------------------------------------------
  { id: 'S1-full-height', title: 'Full-height standards', status: 'example', spec: '§6',
    sources: ['sg4p15'],
    text: 'Outside standards and inside stop-end standards reach the highest guarded lift + 1.1m for handrails (one 2m lift with 200mm kicker = 3.3m → 13ft). Shortest stock tube that is physically long enough. 1.1m leaves room above the 950mm minimum guardrail (SG4:22 p15).' },
  { id: 'S2-inside-stop-end', title: 'Inside stop-end standards full height', status: 'confirmed', spec: '§6, §13, §22',
    text: 'Inside standards at both stop ends go full height for stop-end handrails, inside-board handrails and ladder gates, even when the ladder is at that stop end.' },
  { id: 'S3-intermediate-inside', title: 'Intermediate inside standards', status: 'assumption', spec: '§6', question: 'Q2',
    text: 'Intermediate inside standards stop short of handrail height: highest boarded lift + DEFAULTS.intermediateInsideProjectionMm (500mm → 10ft on a one-lift job). Not applied on 3-lift jobs, where the owner\'s 16/10 pattern covers every standard.' },
  { id: 'S4-top-unboarded', title: 'Unboarded top lift', status: 'guidance', spec: '§6', question: 'Q11',
    sources: ['complianceSheet', 'sg4p15'],
    text: 'An unboarded top lift still carries a single guardrail, so outside and stop-end standards reach that lift + 1.1m. Intermediate inside standards reach it + DEFAULTS.topLiftConnectionMm.' },
  { id: 'S5-three-lift-pattern', title: '3-lift standards: 16/10 with the opposite on top', status: 'confirmed', spec: '§6; owner answer',
    text: 'Owner: "3 lifts 16 10 16 / 10 16 10 with the opposite on top". Starters alternate 16ft/10ft along each row and are opposite between the rows (checkerboard). A 10ft goes on each 16ft starter and a 16ft on each 10ft starter: every standard is 26ft and neighbouring joints are 6ft apart. Applies to every standard on a 3-lift job, provided 26ft reaches the required height.' },
  { id: 'S5b-stagger-general', title: 'Jointed standards (not 3 lifts)', status: 'assumption', spec: '§6', question: 'Q1',
    text: 'Other jointed jobs keep the same checkerboard of 16ft/10ft starters, then 21ft extensions until the rest fits one tube, then the shortest tube that reaches. Joints stay 6ft apart. At four 2m lifts this gives 16+16 and 10+21.' },
  { id: 'S6-standard-joint', title: 'Standard joint connection', status: 'guidance', spec: '§6',
    sources: ['taylorWimpey'],
    text: 'Each joint in a standard uses one load-bearing sleeve coupler; joints are staggered between lifts and bays.' },

  // ---- Kicker ---------------------------------------------------------------
  { id: 'K1-base', title: 'Base plate and sole board per standard', status: 'confirmed', spec: '§7, §19, §20',
    text: 'One base plate and one sole board for each standard position.' },
  { id: 'K2-kicker-ledgers', title: 'Kicker ledgers', status: 'confirmed', spec: '§7, §20',
    text: 'Inside and outside kicker ledgers along the full run.' },
  { id: 'K3-kicker-transoms', title: 'Kicker structural transoms', status: 'confirmed', spec: '§7, §20',
    text: 'One structural transom per standard pair at kicker level.' },
  { id: 'K4-boxed-handrail', title: 'Kicker boxed handrail', status: 'example', spec: '§7, §20', question: 'Q4',
    text: 'Taught 13ft example: two longitudinal boxed handrail tubes (full run) and two stop-end handrail tubes. Fixed with a double at every standard they pass (fitting count assumed).' },
  { id: 'K5-no-temp-kicker-boards', title: 'No temporary kicker boards', status: 'confirmed', spec: '§7',
    text: 'Temporary kicker boards are reused on the first boarded lift, so they are never counted, listed or warned about.' },

  // ---- Lifts ----------------------------------------------------------------
  { id: 'L1-ledgers', title: 'Ledgers every lift', status: 'confirmed', spec: '§8, §20',
    text: 'Inside and outside ledgers along the full run at every lift, from stock combinations (26ft → 21ft + 5ft).' },
  { id: 'L2-ledger-doubles', title: 'Double per ledger connection', status: 'confirmed', spec: '§8',
    text: 'Each ledger connection to a standard needs one double (right-angle coupler).' },
  { id: 'L3-structural-transoms', title: 'Structural transoms', status: 'confirmed', spec: '§9, §20',
    sources: ['tg20DesignP27', 'tg20OpSlides'],
    text: 'One structural transom per standard pair per lift, beneath the ledgers, one double at the inside and one at the outside connection. Guidance describes the same layout: structural transoms with right-angle couplers below the ledgers, board transoms on the ledgers with putlog couplers.' },
  { id: 'L4-transom-length', title: 'Transom length', status: 'example', spec: '§9', question: 'Q10',
    text: 'Transoms span outside projection + row spacing + inside boards + inside projection (38in + 2 inside boards → 5ft).' },
  { id: 'L5-unboarded-lift', title: 'Unboarded lift content', status: 'guidance', spec: '§15', question: 'Q11',
    sources: ['complianceSheet', 'sg4p15'],
    text: 'An unboarded lift gets ledgers, structural transoms, bracing and a single guardrail (no boards, board transoms or toe boards). Published TG20:21 compliance sheets: "Double guard rails and toe boards at boarded lifts. Single guard rails at unboarded lifts."' },
  { id: 'L6-tube-joints', title: 'Joints in longitudinal tubes', status: 'guidance', spec: '§8',
    sources: ['taylorWimpey'],
    text: 'Where a ledger or handrail run uses more than one tube, each joint has one sleeve coupler. Tube order alternates lift to lift so ledger joints are staggered between lifts and bays.' },
  { id: 'L7-tube-selection', title: 'Longitudinal tube stock selection', status: 'example', spec: '§8, §12', question: 'Q9',
    text: 'Fewest tubes that physically reach; then least overrun; then longest tube first (26ft → 21+5; 23ft handrail → 13+10, never 21 + an overrun into the ladder opening).' },

  // ---- Boards ---------------------------------------------------------------
  { id: 'B1-board-support', title: 'Board-support transoms', status: 'confirmed', spec: '§10, §20',
    sources: ['sg4p16', 'tg20DesignP27', 'nascPoster'],
    text: 'Separate from structural transoms; two wraps (putlog couplers) each. Owner: about 1m apart (a 13ft board gets 5). Guidance maximum for 38mm boards: 1.2m for load classes 1–3 (SG4:22 p16) and 0.9m for heavy duty (class 4). Board overhang 50–150mm (SG4:22 p16).' },
  { id: 'B2-butt-joints', title: 'Supports at board joints', status: 'sg4', spec: '§10, §14',
    sources: ['sg4p16'],
    text: 'Every board end needs at least 50mm overhang past its own support (SG4:22 p16), so where boards butt end to end each board end gets its own support transom (two at a joint).' },
  { id: 'B3-board-selection', title: 'Board stock selection', status: 'example', spec: '§14', question: 'Q9',
    text: 'Fewest boards that cover the run, then least overrun, then the most even lengths (13ft → 13; 16ft → 8+8 not 13+5; 26ft → 13+13).' },
  { id: 'B4-platform-boards', title: 'Platform boards', status: 'confirmed', spec: '§14, §19, §20',
    sources: ['sg4p16'],
    text: 'Every boarded lift: one board run per longitudinal board position (outside boards + inside boards). The platform is fully boarded without gaps (SG4:22 p16).' },
  { id: 'B5-outside-toe-board', title: 'Outside toe board', status: 'confirmed', spec: '§14, §19, §20',
    sources: ['sg4p15'],
    text: 'One outside toe-board run per boarded lift, shortened by the ladder opening where the front ladder lands (13ft run → 10ft). Toe boards at least 150mm high (SG4:22 Fig 17).' },
  { id: 'B6-stop-end-toe-boards', title: 'Stop-end toe boards', status: 'confirmed', spec: '§13, §19, §20',
    text: 'One stop-end toe board at each end of every boarded lift, long enough for the full platform width (5ft for 38in + 2 inside boards).' },
  { id: 'B7-hatch', title: 'Ladder hatch boards', status: 'confirmed', spec: '§16, §19, §20',
    sources: ['sg4p16', 'sg4p40'],
    text: 'Each boarded lift the ladder passes up through: two full-length boards in the end board length are replaced (not added to) by two boards shortened by the 3ft opening (8ft → 5ft, 13ft → 10ft). Hatches alternate ends. Ladder traps must be protected (SG4:22 p16, Fig 67).' },
  { id: 'B8-brc', title: 'One BRC per pair of hatch boards', status: 'confirmed', spec: '§16',
    text: 'One BRC per pair of shortened hatch boards, not one per board.' },

  // ---- Handrails ------------------------------------------------------------
  { id: 'H1-outside-handrails', title: 'Outside double guardrails', status: 'confirmed', spec: '§12, §20',
    sources: ['sg4p15'],
    text: 'Each boarded lift: main guardrail and intermediate guardrail along the outside, each a full run less any front ladder opening (13ft with 3ft opening → two 10ft). SG4:22 p15: main guardrail at least 950mm above the platform, no gap over 470mm.' },
  { id: 'H1b-single-guardrail', title: 'Single guardrail on unboarded lifts', status: 'guidance', spec: '§12', question: 'Q11',
    sources: ['complianceSheet', 'sg4p15'],
    text: 'Unboarded lifts: one guardrail along the outside and across both stop ends (compliance sheet: single guard rails at unboarded lifts; SG4:22 p15: a single guardrail ≥ 950mm on all faces where a fall could occur).' },
  { id: 'H2-handrail-doubles', title: 'Handrail fittings', status: 'assumption', spec: '§12',
    text: 'Handrails fix to each standard they pass with one double.' },
  { id: 'H3-stop-end-handrails', title: 'Stop-end handrails', status: 'confirmed', spec: '§12, §13',
    sources: ['sg4p16'],
    text: 'Each boarded lift: main and intermediate guardrail across both stop ends (double guardrails including stop-ends, SG4:22 p16), long enough for the full platform width, one double at each standard.' },
  { id: 'H4-droppers', title: 'Toe-board droppers', status: 'assumption', spec: '§13', question: 'Q5',
    text: 'Dropper make-up is taught (one 5ft tube, two doubles, one wrap). Count assumed: one per stop end per boarded lift, plus one at the toe-board end at a front ladder opening.' },
  { id: 'H5-access-handrails', title: 'Short handrails at access / inside edge', status: 'assumption', spec: '§12, §13', question: 'Q6',
    sources: ['sg4p15', 'sg4p16'],
    text: 'Short handrails around ladder access and inside edge protection are NOT yet calculated. SG4:22 p15: inside gaps over 225mm between the platform and the façade need guardrails like the outer face; p16: gaps in guardrails only at a ladder/stair access point.' },
  { id: 'H6-kicker-intermediate', title: 'Intermediate kicker handrails', status: 'assumption', spec: '§7, §12', question: 'Q4',
    text: 'Intermediate kicker handrails "where required" are NOT yet calculated (trigger unknown).' },

  // ---- Bracing --------------------------------------------------------------
  { id: 'BR1-ledger-brace-positions', title: 'Ledger brace positions', status: 'confirmed', spec: '§11',
    sources: ['tg20DesignP27', 'complianceSheet', 'taylorWimpey'],
    text: 'Ledger braces at standard pair 1, 3, 5 … and the final pair, in every lift (kicker to top lift; not up to the top handrail). Guidance: alternate pairs of standards including the end standards, in all lifts.' },
  { id: 'BR2-ledger-brace-fittings', title: 'Ledger brace fittings', status: 'guidance', spec: '§11',
    sources: ['tg20DesignP27'],
    text: 'Owner: never double + double where the platform boards obstruct the lower double; double + swivel or swivel + swivel. Guidance: braces on boarded lifts go to the standards with swivels (away from the toe board). Unboarded lifts: traditionally right-angle couplers ledger to ledger. So: a brace with either end at a boarded lift = swivel + swivel; otherwise double + double.' },
  { id: 'BR3-sway', title: 'Façade (sway) bracing', status: 'guidance', spec: '§11', question: 'Q12',
    sources: ['complianceSheet', 'taylorWimpey', 'hbf', 'tg20DesignP27'],
    text: 'Owner and guidance agree: façade bracing every six bays, every lift, up to the top lift. Swivel to the outside standards within 300mm of the nodes. Engine form: one brace per lift stepping one bay per lift (brace form assumed).' },
  { id: 'BR4-brace-length', title: 'Brace tube length', status: 'assumption', spec: '§11',
    text: 'Brace length = diagonal of the braced panel + 100mm each end for the fittings (fixed within 300mm of the node); shortest stock tube that reaches.' },

  // ---- Access ---------------------------------------------------------------
  { id: 'A1-landing', title: 'Ladder landing', status: 'confirmed', spec: '§15',
    text: 'The ground ladder lands on the lowest boarded lift. A bypassed unboarded lift gets no gate.' },
  { id: 'A2-gate', title: 'Ladder gates', status: 'confirmed', spec: '§15',
    sources: ['sg4p40', 'hseLadders', 'sg25'],
    text: 'One self-closing gate per designated ladder access point (not per bay). Hatch access through a boarded lift has no gate.' },
  { id: 'A3-front-opening', title: 'Front ladder opening', status: 'example', spec: '§12, §15',
    sources: ['sg4p16'],
    text: 'Front access leaves a nominal 3ft opening in the outside handrails and toe board at one end of the run on the landing lift (gaps in guardrails only at an access point, kept as small as practicable).' },
  { id: 'A4-stop-end-access', title: 'Stop-end ladder access', status: 'assumption', spec: '§15', question: 'Q6',
    text: 'Stop-end access: at the landing lift the gate replaces that end\'s stop-end handrails and toe board; full-height inside stop-end standard kept.' },
  { id: 'A5-internal-access', title: 'Internal ladder access', status: 'assumption', spec: '§15', question: 'Q6',
    sources: ['sg4p40'],
    text: 'Internal access: the ground ladder comes up through a protected hatch in the landing lift; no front opening, no gate.' },
  { id: 'A6-ladders', title: 'Ladder lengths', status: 'guidance', spec: '§15', question: 'Q8',
    sources: ['hseLadders', 'sg25'],
    text: 'One ladder from ground to the landing and one between each pair of boarded lifts above. Length = rise ÷ sin 75° (1 in 4) + 1.0m above the landing for a handhold, next stock size up (stock sizes 3–8m assumed).' },
  { id: 'A6b-ladder-limits', title: 'Ladder run limits', status: 'guidance', spec: '§15',
    sources: ['sg25'],
    text: 'NASC SG25: external ladders only to the first and second lift (max 4.7m); internal ladders max three lifts (6m) between rest platforms; access points no more than 30m apart. Exceeding these is flagged.' },
  { id: 'A7-ladder-support', title: 'Ladder-support tube', status: 'example', spec: '§20', question: 'Q8',
    text: 'Taught front-entrance arrangement: one 8ft ladder-support tube at the ground ladder, fixed with two doubles (fittings assumed).' },
  { id: 'A8-hatch-unit', title: 'Ladder hatch openings', status: 'confirmed', spec: '§16',
    text: 'One hatch opening in each boarded lift the ladder passes up through, alternating ends.' },

  // ---- Other ----------------------------------------------------------------
  { id: 'T1-ties', title: 'Ties', status: 'guidance', spec: '§18', question: 'Q7',
    sources: ['hbf', 'complianceSheet'],
    text: 'Estimate of tie POSITIONS only, using public minimums: alternate lifts plus the top lift (no more than 4m apart vertically, first within 3m of the base), at the ledger-braced (alternate) pairs. Tie type, tie tubes and fittings are not calculated. The actual pattern comes from the compliance sheet or a design. A tie count you type replaces the estimate.' },
  { id: 'R1-rakers', title: 'Raker trigger', status: 'example', spec: '§17',
    sources: ['tg20OpSlides'],
    text: 'More than three inside boards: rakers and check fittings may be needed. Flagged for design, not calculated. TG20:21 compliance sheets cover up to 3 inside boards.' },
  { id: 'X1-extras', title: 'User-selected equipment', status: 'confirmed', spec: '§24',
    text: 'Additional equipment the user selects is listed with the user\'s quantity.' },
  { id: 'X2-loading', title: 'Loading quantities', status: 'confirmed', spec: '§24',
    text: 'Loading quantity rounds each line up to the next multiple of 5; it is shown separately and never used as the calculated count.' },
];

export const RULE_BY_ID: Record<string, Rule> = Object.fromEntries(RULES.map((r) => [r.id, r]));

export interface BraceFittings {
  lower: 'double' | 'swivel';
  upper: 'double' | 'swivel';
}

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
  lightBayGuidance: { maxTopLiftMm: 10000, maxInsideBoards: 1, fallbackMm: 2000 }, // G2b
  kickerHeightMm: 200, // G6
  liftHeightMm: 2000, // G6
  maxLiftHeightMm: 2000, // G7
  maxBaseLiftMm: 2700, // G7

  // Standards
  handrailAllowanceMm: 1100, // S1
  intermediateInsideProjectionMm: 500, // S3
  topLiftConnectionMm: 300, // S4
  staggerStarterFt: { a: 16, b: 10 }, // S5 / S5b
  threeLiftPatternFt: { a: [16, 10], b: [10, 16] }, // S5 (owner)
  standardJoint: 'sleeve' as 'sleeve' | 'spigot', // S6
  minJointStaggerMm: 900, // checked by tests

  // Longitudinal tubes
  maxTubeOverrunMm: 300, // L7
  maxOpeningIntrusionMm: 150, // L7
  transomProjectionMm: 50, // L4

  // Boards
  boardOverhangMm: 75, // B1: 50–150mm (SG4:22 p16)
  boardSupportTargetMm: { 'very-light': 1000, light: 1000, general: 1000, heavy: 900 } as Record<Duty, number>, // B1
  boardSupportMaxMm: { 'very-light': 1200, light: 1200, general: 1200, heavy: 900 } as Record<Duty, number>, // B1
  hatchOpeningFt: 3, // B7
  hatchBoardsPerHatch: 2, // B7

  // Access
  ladderOpeningFt: 3, // A3
  ladderAngleDeg: 75, // A6
  ladderProjectionMm: 1000, // A6
  ladderStockM: [3, 4, 5, 6, 7, 8], // A6
  ladderSupportTubeFt: 8, // A7
  externalLadderMaxMm: 4700, // A6b
  internalLadderMaxLifts: 3, // A6b
  accessPointMaxSpacingMm: 30000, // A6b

  // Bracing (BR2/BR3)
  boardedBraceFittings: { lower: 'swivel', upper: 'swivel' } as BraceFittings,
  unboardedBraceFittings: { lower: 'double', upper: 'double' } as BraceFittings,
  braceEndAllowanceMm: 100,
  swayEveryBays: 6,
  swayBraceFittings: ['swivel', 'swivel'] as ('double' | 'swivel')[],

  // Droppers (H4)
  dropperTubeFt: 5,

  // Kicker (K4)
  includeBoxedHandrail: true,

  // Unboarded lifts (H1b)
  singleGuardrailOnUnboarded: true,

  // Ties (T1)
  estimateTies: true,
  tieMaxVerticalMm: 4000,
  tieFirstMaxMm: 3000,

  // Inside edge protection (H5)
  insideGapLimitMm: 225,

  // Rakers (R1)
  rakerInsideBoardTrigger: 3,

  loadingMultiple: 5, // X2
};

export type Params = typeof DEFAULTS;
