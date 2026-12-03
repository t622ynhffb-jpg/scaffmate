/**
 * Core types for the Scaffmate calculation engine.
 * All internal dimensions are millimetres (real physical sizes).
 * Stock sizes (tubes and boards) are described in feet only for output.
 */

export type Duty = 'very-light' | 'light' | 'general' | 'heavy';
export type TieFixing = 'ledgers' | 'uprights';

/** Facade cladding for the 2.4m light-duty bay rule. */
export type Cladding = 'none' | 'netting' | 'sheeting' | 'tins';

/** Resolve cladding, migrating the old sheeted flag (true → sheeting). */
export function resolveCladding(input: { cladding?: Cladding; sheeted?: boolean }): Cladding {
  const c = input.cladding;
  if (c === 'none' || c === 'netting' || c === 'sheeting' || c === 'tins') return c;
  return input.sheeted ? 'sheeting' : 'none';
}

/** True when cladding counts as "sheeted" for the 2.4m bay rule. Debris netting does not. */
export function claddingCountsAsSheeted(c: Cladding): boolean {
  return c === 'sheeting' || c === 'tins';
}


export type LadderPosition =
  | 'front-left'
  | 'front-right'
  | 'stop-end-left'
  | 'stop-end-right'
  | 'internal'
  | 'none';

/** How a rule is known, matching the labels used in the owner's handover spec. */
export type RuleStatus = 'confirmed' | 'example' | 'photo' | 'sg4' | 'guidance' | 'assumption';

export interface JobInput {
  /** Overall run length, end to end of the boards/ledgers (see Q1), mm. */
  lengthMm: number;
  duty: Duty;
  /** Number of lifts above the kicker. */
  lifts: number;
  /** Height of each lift in mm (lift 1 measured from the kicker, or from the base when there is no kicker). Missing entries use the default lift height. */
  liftHeightsMm?: number[];
  kickerHeightMm?: number;
  /** Kicker lift at the base (ledgers, transoms and boxed handrail). Default true; saved jobs without the field keep a kicker. */
  kickerWanted?: boolean;
  /** 1-based lift numbers that are fully boarded working lifts. */
  boardedLifts: number[];
  outsideBoards: number;
  insideBoards: number;
  ladder: LadderPosition;
  /** Optional override: centre-to-centre distance between inside and outside standard rows, mm. */
  rowSpacingMm?: number;
  /** Optional override of the maximum bay length, mm. */
  maxBayMm?: number;
  /** Gap between the inside edge of the platform and the building, mm (SG4:22 p15: over 225mm needs inside edge protection). */
  insideGapMm?: number;
  /** Inside guardrail method when the gap is over 225mm: off each stop end (default), based out on the inside standards, or none. */
  insideRailMethod?: 'stop-ends' | 'base-out' | 'none';
  /**
   * Facade cladding. Public TG20:21 summaries use unclad, high-permeability debris netting,
   * and sheeting (or low-permeability netting). Tins are not listed; they are treated as sheeting
   * for the 2.4m bay rule until confirmed.
   */
  cladding?: Cladding;
  /** @deprecated Old jobs and tests: true means sheeting. Ignored when cladding is set. */
  sheeted?: boolean;
  /** Take scaff steps for fitting the advance guardrail (owner: a tick box, no number). Default true. */
  scaffSteps?: boolean;
  /** Number of ties entered by the user (engine does not design ties). */
  ties?: number;
  /** User-ticked additional equipment (qty is 1 when ticked; listed with a tick, no quantity). */
  extras?: { name: string; qty: number }[];
  /** Manual number of equal bays (owner: bays auto from duty and length, but changeable). Overrides the max-bay count. */
  bayCount?: number;
  /**
   * Per-lift ladder plan for the lifts above the ground ladder (owner t63: each lift has ladder yes/no and where it goes).
   * When given, only these boarded lifts get a ladder. access is front or stop-end (a gate, owner t64) or internal
   * (a hatch). When access is omitted it is a hatch, so old saved jobs stay the same. When the plan itself is omitted,
   * every boarded lift above the landing gets a hatch, alternating ends (previous behaviour).
   */
  hatchPlan?: { lift: number; end: 'left' | 'right'; access?: LiftAccess }[];
  /** Ledger-brace end fittings chosen by the user (owner t63). Boarded: double/swivel or swivel/swivel; unboarded adds double/double. */
  braces?: { boarded?: BoardedBraceChoice; unboarded?: UnboardedBraceChoice };
  /** Ties yes/no (owner t63). Default true. When false no ties are added. */
  tiesWanted?: boolean;
  /** Where the tie's own structural transom is fixed (owner t120). Default ledgers. */
  tieFixing?: TieFixing;
  /**
   * Hop-ups (owner t101): each is counted like one extra lift of its own length, shorter than the run.
   * Where it sits above the top lift does not matter, only its length. liftHeightMm defaults to the top lift height.
   */
  hopUps?: HopUp[];
}

export interface HopUp {
  lengthMm: number;
  liftHeightMm?: number;
}

/** Cantilever kinds (owner t101: all four are a choice). */
export type CantileverKind = 'hop-ups' | 'inner' | 'fan' | 'full';

export type BoardedBraceChoice = 'double-swivel' | 'swivel-swivel';
export type UnboardedBraceChoice = 'double-double' | 'swivel-swivel' | 'double-swivel';
export type LiftAccess = 'front' | 'stop-end' | 'internal';

export type ComponentKind = 'tube' | 'board' | 'fitting' | 'equipment';

export type ComponentRole =
  // tubes
  | 'standard'
  | 'ledger'
  | 'structural-transom'
  | 'board-transom'
  | 'boxed-handrail'
  | 'stop-end-boxed-handrail'
  | 'handrail'
  | 'intermediate-handrail'
  | 'stop-end-handrail'
  | 'stop-end-intermediate-handrail'
  | 'ledger-brace'
  | 'sway-brace'
  | 'dropper'
  | 'ladder-support-tube'
  | 'halo-rail'
  | 'inside-handrail'
  | 'inside-intermediate-handrail'
  | 'tie-tube'
  // boards
  | 'platform-board'
  | 'hatch-board'
  | 'toe-board'
  | 'stop-end-toe-board'
  // fittings
  | 'double'
  | 'swivel'
  | 'wrap'
  | 'sleeve'
  | 'spigot'
  | 'brc'
  | 'toe-board-clip'
  // equipment
  | 'base-plate'
  | 'sole-board' | 'ladder-sole-board'
  | 'ladder'
  | 'ladder-gate'
  | 'ladder-hatch'
  | 'tie'
  | 'extra'
  | 'scaff-steps';

export interface Position {
  /** 0 = kicker, 1..n = lifts; undefined for whole-height items. */
  lift?: number;
  /** Distance along the run from the left end, mm. */
  xMm?: number;
  /** Birdcage / loading bay only: distance across the width from the front, mm. */
  yMm?: number;
  /** Ladder access at a lift: front gate + halo, stop-end gate + halo, or through the lift (hatch). Set on ladders, gates, halos and hatches so the sketch matches the gear list. */
  access?: 'front' | 'stop-end' | 'internal';
  /** Hop-up number (1-based) when the item belongs to a hop-up; hop-ups are counted, not drawn. */
  hopUp?: number;
  /** Row: inside (building side) or outside. */
  row?: 'inside' | 'outside';
  /** Standard pair index, 1-based from the left. */
  pair?: number;
  /** Height of the bottom of the piece (standards) or level of the item, mm above base. */
  zMm?: number;
  /** End of the run the item is at, where relevant. */
  end?: 'left' | 'right';
  /** Longitudinal board position, 1 = outermost. */
  boardPos?: number;
  note?: string;
}

export interface Component {
  id: string;
  kind: ComponentKind;
  role: ComponentRole;
  /** Stock length in feet for tubes and boards. */
  stockFt?: number;
  /** Physical stock length in mm. */
  lengthMm?: number;
  /** Physical length actually required for this piece (or this run, for run pieces), mm. */
  requiredMm?: number;
  /** For ladders: stock length in metres. */
  stockM?: number;
  /** For hatch boards: the stock length of the full board it replaces. */
  replacesFt?: number;
  /** Butt (short tube cut to size): length in inches. stockFt/lengthMm hold the cut length. */
  buttIn?: number;
  /** Equipment name for extras. */
  name?: string;
  qty?: number;
  position: Position;
  ruleId: string;
  reason: string;
  /** For fittings: the ids of the components it connects. */
  connects?: string[];
}

export interface Flag {
  level: 'info' | 'warning' | 'unsupported';
  ruleId?: string;
  questionId?: string;
  message: string;
}

export interface Geometry {
  runLengthMm: number;
  standardsSpanMm: number;
  maxBayMm: number;
  bays: number[];
  /** x position of each standard pair, mm from the left end of the run. */
  pairX: number[];
  rowSpacingMm: number;
  transomRequiredMm: number;
  platformWidthMm: number;
  kickerHeightMm: number;
  liftHeightsMm: number[];
  /** Level of each lift (index 0 = kicker), mm above base. */
  levelsMm: number[];
  boardedLifts: number[];
  highestBoardedLift: number;
  fullHeightRequiredMm: number;
  intermediateInsideRequiredMm: number;
}

export interface GearContribution {
  ruleId: string;
  ruleTitle: string;
  status: RuleStatus;
  qty: number;
  reasons: string[];
}

export interface GearLine {
  key: string;
  category: 'Tubes' | 'Boards' | 'Fittings' | 'Base plates & sole boards' | 'Access' | 'Additional equipment';
  item: string;
  sizeFt?: number;
  sizeM?: number;
  qty: number;
  loadingQty: number;
  contributions: GearContribution[];
  /** True if any contributing rule is an unverified assumption. */
  hasAssumption: boolean;
  /** Tick-box item: show as taken (✓), no quantity. */
  tick?: boolean;
}

/** Birdcage inputs. Plan is length × width (overall, like the Independent run length). */
export type BirdcageLocation = 'inside' | 'outside';
export type BirdcageStability = 'freestanding' | 'tied' | 'butted';
export type BirdcageBoarding = 'top' | 'top-perimeter' | 'full';

export interface BirdcageInput {
  lengthMm: number;
  widthMm: number;
  duty: Duty;
  /** Number of lifts above the foot lift (kicker). */
  lifts: number;
  liftHeightsMm?: number[];
  kickerHeightMm?: number;
  /** Foot lift (kicker) at the base. A single-lift birdcage always gets one. */
  kickerWanted?: boolean;
  location: BirdcageLocation;
  /** Stability along the length direction and across the width direction (mixed = they differ). */
  stabilityLength: BirdcageStability;
  stabilityWidth: BirdcageStability;
  boarding: BirdcageBoarding;
  /** Top + perimeter: the lift that gets the perimeter boarding. Default: the lift below the top. */
  perimeterLift?: number;
  /** Optional override of the maximum bay, mm (both directions). */
  maxBayMm?: number;
  extras?: { name: string; qty: number }[];
}

export interface BirdcageGeometry {
  lengthMm: number;
  widthMm: number;
  maxBayMm: number;
  baysX: number[];
  baysY: number[];
  xs: number[];
  ys: number[];
  standards: number;
  levelsMm: number[];
  liftHeightsMm: number[];
  kickerHeightMm: number;
  footLift: boolean;
  boardedLifts: number[];
  guardedLifts: number[];
  perimeterLift?: number;
  boardRows: number;
  topRailMm: number;
}

/** Loading bay inputs (tube and fitting loading bay tower). */
export type LoadingBayBeams = 'with' | 'without';
export interface LoadingBayInput {
  /** Overall tower length along the façade, mm. */
  lengthMm: number;
  /** Platform width in boards: 8 (two bays, 6 + 2 boards) or 10 (three bays, 3 + 4 + 3 boards). */
  boardsWide: 8 | 10;
  beams: LoadingBayBeams;
  /** With beams: number of bays along the length (not in the public material: entered by the user). Without beams it is always 4. */
  bays?: number;
  /** Lifts above the foot lift. */
  lifts: number;
  liftHeightsMm?: number[];
  /** Foot lift height (a foot lift is always counted). */
  kickerHeightMm?: number;
  /** The boarded loading platform lift. Default: the top lift. */
  platformLift?: number;
  extras?: { name: string; qty: number }[];
}

export interface LoadingBayGeometry {
  lengthMm: number;
  widthMm: number;
  boardsWide: 8 | 10;
  beams: LoadingBayBeams;
  baysX: number[];
  baysY: number[];
  /** Boards in each bay across the width (6 + 2 or 3 + 4 + 3). */
  boardsAcross: number[];
  xs: number[];
  ys: number[];
  standards: number;
  levelsMm: number[];
  liftHeightsMm: number[];
  kickerHeightMm: number;
  platformLift: number;
  boardRows: number;
  topRailMm: number;
}

export interface CalcResult {
  ok: boolean;
  errors: string[];
  geometry?: Geometry;
  birdcage?: BirdcageGeometry;
  loadingBay?: LoadingBayGeometry;
  components: Component[];
  gearList: GearLine[];
  flags: Flag[];
  /** Ids of rules used in this calculation. */
  rulesUsed: string[];
}
