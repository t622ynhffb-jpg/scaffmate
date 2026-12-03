import type { DrawingReading } from './reader';
import { birdcageBayPlan, equalBays, loadingBayPlan, planMaxBay, resolveCladding, type BirdcageBoarding, type BirdcageInput, type BirdcageLocation, type BirdcageStability, type BoardedBraceChoice, type CantileverKind, type Cladding, type HopUp, type LoadingBayInput, type Duty, type JobInput, type LadderPosition, type LiftAccess, type TieFixing, type UnboardedBraceChoice } from '../engine';


export type LengthUnit = 'ft' | 'm';

/** Birdcage stability as chosen: one answer for both directions, or mixed (a different one each way). */
export type BirdcageStabilityChoice = BirdcageStability | 'mixed';

export const CLADDING_OPTIONS = [
  { value: 'none', label: 'None' },
  { value: 'netting', label: 'Debris netting' },
  { value: 'sheeting', label: 'Sheeting (monoflex)' },
  { value: 'tins', label: 'Tins' },
] as const;

export const claddingLabel = (c: Cladding | undefined): string =>
  CLADDING_OPTIONS.find((o) => o.value === c)?.label ?? 'None';


/**
 * Types shown in the list. Independent, Birdcage, Cantilever and Loading bay are calculated.
 * Staircase is "design needed: worked out from the drawing" (owner t102, t103): no gear is counted.
 * Tower was removed 2 Dec 2026 (owner: they don't build towers).
 */
export const SCAFFOLD_TYPES = [
  { value: 'independent', label: 'Independent · tube & fitting', calculated: true },
  { value: 'staircase', label: 'Staircase · design needed: worked out from the drawing', calculated: false },
  { value: 'birdcage', label: 'Birdcage · tube & fitting', calculated: true },
  { value: 'cantilever', label: 'Cantilever · tube & fitting', calculated: true },
  { value: 'loading-bay', label: 'Loading bay · tube & fitting', calculated: true },
  { value: 'other', label: 'Other / design-specific', calculated: false },
] as const;
export type ScaffoldType = typeof SCAFFOLD_TYPES[number]['value'];

/** Independent, Birdcage, Cantilever and Loading bay are calculated (a full cantilever is design needed: see formIsCalculated). */
export const typeIsCalculated = (type: string | undefined): type is 'independent' | 'birdcage' | 'cantilever' | 'loading-bay' =>
  type === 'independent' || type === 'birdcage' || type === 'cantilever' || type === 'loading-bay';
export const isBirdcage = (type: string | undefined): type is 'birdcage' => type === 'birdcage';
export const isCantilever = (type: string | undefined): type is 'cantilever' => type === 'cantilever';
export const isLoadingBay = (type: string | undefined): type is 'loading-bay' => type === 'loading-bay';

/** Design needed: worked out from the drawing, nothing counted (staircase, full cantilever scaffold). */
export const designNeededForm = (f: Pick<FormState, 'scaffoldType' | 'cantileverKind'>): boolean =>
  f.scaffoldType === 'staircase' || (f.scaffoldType === 'cantilever' && f.cantileverKind === 'full');
/** True when the app works out a gear list for this job. */
export const formIsCalculated = (f: Pick<FormState, 'scaffoldType' | 'cantileverKind'>): boolean =>
  typeIsCalculated(f.scaffoldType) && !designNeededForm(f);

export const NOT_CALCULATED_NOTE = 'Not calculated yet: rules needed';
export const DESIGN_NEEDED_NOTE = 'Design needed: worked out from the drawing. No gear is counted.';
/** The note to show when no gear list is worked out for this job. */
export const notCalculatedNote = (f: Pick<FormState, 'scaffoldType' | 'cantileverKind'>): string =>
  designNeededForm(f) ? DESIGN_NEEDED_NOTE : NOT_CALCULATED_NOTE;

export function scaffoldTypeLabel(type: string | undefined, forSelect = false): string {
  const t = SCAFFOLD_TYPES.find((o) => o.value === type);
  if (!t) return forSelect ? 'Other / design-specific · not calculated yet' : 'Other / design-specific';
  if (t.calculated || t.value === 'staircase') return t.label;
  return forSelect ? `${t.label} · not calculated yet` : t.label;
}

/** Unknown types become Other, never Independent, so an old or typo type cannot silently get an independent gear list. */
export function normalizeScaffoldType(raw: unknown): ScaffoldType {
  // OWNER RULE CHANGE 2 Dec 2026 (t90): saved 'tower' jobs load as Other, never Independent, and never crash.
  if (raw === 'tower') return 'other';
  if (raw === 'independent' || raw === 'staircase' || raw === 'birdcage' || raw === 'cantilever' || raw === 'loading-bay' || raw === 'other') return raw;
  if (raw === undefined || raw === null || raw === '') return 'independent';
  return 'other';
}

/** One lift's ladder choice above the landing. access is front or stop-end (a gate) or through the lift (a hatch). */
export interface LiftLadder {
  on: boolean;
  end: 'left' | 'right';
  access?: LiftAccess;
  /** True once the user picks an end. Until then the end follows the opposite of the ladder below (owner t67). */
  endManual?: boolean;
}

export function liftAccessValue(ll: LiftLadder): string {
  const a = ll.access ?? 'internal';
  return a === 'internal' ? `internal-${ll.end}` : a === 'front' ? `front-${ll.end}` : `stop-end-${ll.end}`;
}

export function parseLiftAccess(v: string): Pick<LiftLadder, 'access' | 'end'> {
  if (v === 'front-left') return { access: 'front', end: 'left' };
  if (v === 'front-right') return { access: 'front', end: 'right' };
  if (v === 'stop-end-left') return { access: 'stop-end', end: 'left' };
  if (v === 'stop-end-right') return { access: 'stop-end', end: 'right' };
  if (v === 'internal-right') return { access: 'internal', end: 'right' };
  return { access: 'internal', end: 'left' };
}

export interface Drawing {
  name: string;
  type: string;
  /** Image data URL (downscaled before saving so it fits in the browser's storage). */
  dataUrl: string;
}

/**
 * Everything the job form holds, as typed (strings so new jobs can be truly blank).
 * Lengths are held in ONE internal unit so switching ft / m never drifts:
 * lengthMm, kickerMm, insideGapMm, rowSpacingMm in mm; liftHeightM, liftHeightsM, maxBayM in metres.
 * lengthUnit only changes how they are shown and typed. The gap is shown in inches when the job is in feet, and in millimetres when the job is in metres.
 */
export interface FormState {
  jobName: string;
  customer: string;
  reference: string;
  address: string;
  drawing: Drawing | null;
  /** What the drawing reader filled in and what it could not find (owner t109). Null when no drawing was read. */
  reading: DrawingReading | null;
  scaffoldType: ScaffoldType;
  duty: Duty | '';
  lengthMm: string;
  /** Birdcage plan width, mm (Independent has no width: its rows come from the boards). */
  widthMm: string;
  lengthUnit: LengthUnit;
  /** Birdcage choices (owner t93): inside/outside, stability, which lifts are boarded. */
  bcLocation: BirdcageLocation;
  bcStability: BirdcageStabilityChoice;
  bcStabilityLength: BirdcageStability;
  bcStabilityWidth: BirdcageStability;
  bcBoarding: BirdcageBoarding;
  /** Top + perimeter: the lift with perimeter boarding. Blank = the lift below the top. */
  bcPerimeterLift: string;
  /** Cantilever kind (owner t101): hop-ups, 5-board inner cantilever, fan, full cantilever scaffold. */
  cantileverKind: CantileverKind;
  /** Hop-up lengths in mm (owner t101). Counted like a lift of that length. Independent and Cantilever (hop-ups). */
  hopUps: string[];
  /** Loading bay (owner t101): with or without beams, 8 or 10 boards wide, bays along the length (with beams), loading platform lift. */
  lbBeams: 'with' | 'without';
  lbWidth: '8' | '10';
  lbBays: string;
  lbPlatformLift: string;
  outsideBoards: string;
  insideBoards: string;
  rowSpacingMm: string;
  maxBayM: string;
  /** Manual number of bays (blank = automatic from duty and length). */
  bayCount: string;
  lifts: string;
  kickerMm: string;
  /** Kicker lift at the base. Default true so old saved jobs keep a kicker. */
  kickerWanted: boolean;
  liftHeightM: string;
  /** Optional per-lift heights in metres, comma separated. */
  liftHeightsM: string;
  boardedLifts: number[];
  /** Ground ladder (lands on the first boarded lift). */
  ladder: LadderPosition | '';
  /** Ladders above the landing, by lift number. Missing = ladder on, default end (alternating). */
  liftLadders: Record<string, LiftLadder>;
  bracesBoarded: BoardedBraceChoice;
  bracesUnboarded: UnboardedBraceChoice;
  tiesWanted: boolean;
  /** Optional number of ties (blank = by the tie rule). */
  ties: string;
  /** Where the tie transom is fixed (owner t120). */
  tieFixing: TieFixing;
  insideGapMm: string;
  insideRailMethod: 'stop-ends' | 'base-out' | 'none';
  cladding: Cladding;
  scaffSteps: boolean;
  /** Ticked additional equipment. Old saved jobs may still hold quantity strings; use extraTicked / normalizeForm. */
  extras: Record<string, boolean>;
  notes: string;
}

/* ---- units ---- */
const MM_PER: Record<LengthUnit, number> = { ft: 304.8, m: 1000 };
const MM_PER_IN = 25.4;

/** Inside handrail comes up only when the stored gap is over this, in millimetres. Never compare a rounded inch display. */
export const INSIDE_GAP_LIMIT_MM = 225;
/** Help text only. 8 7/8in is 225.425mm, a little over 225mm; the rail still trips only when stored mm > 225. */
export const INSIDE_GAP_LIMIT_HELP = '225mm / 8 7/8in';

/** The gap follows the job ft/m toggle, but is shown in inches or millimetres, not feet or metres. */
export type GapUnit = 'in' | 'mm';
export const gapUnit = (u: LengthUnit): GapUnit => (u === 'ft' ? 'in' : 'mm');

/** Show a length held in mm in the chosen unit (ft to 2 dp, m to 3 dp, no trailing zeros). Display only, never stored. */
export function fromMm(mm: number | string, unit: LengthUnit): string {
  const n = typeof mm === 'string' ? (mm.trim() === '' ? NaN : Number(mm)) : mm;
  if (!Number.isFinite(n)) return '';
  const dp = unit === 'ft' ? 2 : 3;
  const v = Math.round((n / MM_PER[unit]) * 10 ** dp) / 10 ** dp;
  return String(v);
}

/** Turn what the user typed in the chosen unit into mm (NaN if not a number). */
export function toMm(text: string, unit: LengthUnit): number {
  if (text.trim() === '') return NaN;
  const n = Number(text);
  return Number.isFinite(n) ? n * MM_PER[unit] : NaN;
}

/** Show a gap held in mm as inches (3 dp, lossless with 0.1mm storage) or millimetres. Display only, never stored. */
export function fromGapMm(mm: number | string, unit: GapUnit): string {
  const n = typeof mm === 'string' ? (mm.trim() === '' ? NaN : Number(mm)) : mm;
  if (!Number.isFinite(n)) return '';
  if (unit === 'mm') return mmString(n);
  const v = Math.round((n / MM_PER_IN) * 1000) / 1000;
  return String(v);
}

/** Parse inches (decimal or a fraction such as 8 7/8) or millimetres into mm. */
export function toGapMm(text: string, unit: GapUnit): number {
  const t = text.trim().toLowerCase().replace(/["″]/g, '').replace(/\s*(mm|inches|inch|in)\s*$/i, '').trim();
  if (t === '') return NaN;
  if (unit === 'mm') {
    const n = Number(t);
    return Number.isFinite(n) ? n : NaN;
  }
  const inches = parseInches(t);
  return Number.isFinite(inches) ? inches * MM_PER_IN : NaN;
}

function parseInches(t: string): number {
  const mixed = /^(-?\d+(?:\.\d+)?)\s*[-\s]\s*(\d+)\s*\/\s*(\d+)$/.exec(t);
  if (mixed) {
    const whole = Number(mixed[1]), num = Number(mixed[2]), den = Number(mixed[3]);
    if (den === 0) return NaN;
    const sign = whole < 0 ? -1 : 1;
    return sign * (Math.abs(whole) + num / den);
  }
  const frac = /^(-?)(\d+)\s*\/\s*(\d+)$/.exec(t);
  if (frac) {
    const den = Number(frac[3]);
    if (den === 0) return NaN;
    return (frac[1] === '-' ? -1 : 1) * Number(frac[2]) / den;
  }
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

/** True when the stored gap (mm) is over the inside-rail limit. Uses the canonical mm value, never a rounded display. */
export function gapOverLimit(insideGapMm: string | number | undefined): boolean {
  if (insideGapMm === undefined) return false;
  const n = typeof insideGapMm === 'string' ? (insideGapMm.trim() === '' ? NaN : Number(insideGapMm)) : insideGapMm;
  return Number.isFinite(n) && n > INSIDE_GAP_LIMIT_MM;
}

/** Store mm as a string without float noise (0.1mm is plenty). */
export const mmString = (mm: number) => (Number.isFinite(mm) ? String(Math.round(mm * 10) / 10) : '');

/** Switching unit only changes the display unit. All held lengths stay exactly as they are. */
export const switchUnit = (f: FormState, unit: LengthUnit): FormState => ({ ...f, lengthUnit: unit });

/** Describe a duty without stating a bay size (bay size belongs under Bays, from all the earlier options). */
export const DUTY_HELP: Record<Duty | '', string> = {
  '': 'Choose the duty for the work on the scaffold.',
  'very-light': 'Inspection and very light work.',
  light: 'Plastering, painting and similar light work.',
  general: 'Brickwork, blockwork and similar general work.',
  heavy: 'Heavy masonry, concrete or similar heavy work.',
};

/** Show a max bay in both units, leading with the job unit. 2000mm is 2.0m (6ft 7in). */
export function formatMaxBay(mm: number, unit: LengthUnit): string {
  const metres = `${(Math.round(mm) / 1000).toFixed(1)}m`;
  const totalIn = Math.round(mm / 25.4);
  const ft = Math.floor(totalIn / 12);
  const inches = totalIn % 12;
  const imperial = inches === 0 ? `${ft}ft` : `${ft}ft ${inches}in`;
  return unit === 'ft' ? `${imperial} (${metres})` : `${metres} (${imperial})`;
}

export interface FormBayPlan {
  automaticMaxBayMm: number;
  maxBayMm: number;
  reason: string;
  count?: number;
  eachMm?: number;
  overridden: boolean;
}

/**
 * Live bay plan from the fields already filled: duty, inside boards, cladding and lift heights.
 * Length is only needed for the bay count. Ladder and the rest of the gear-list inputs are not required.
 */
export function bayPlanFromForm(f: FormState): FormBayPlan | undefined {
  if (!f.duty) return undefined;
  const numOr = (v: string, fallback: number) => {
    const n = Number(v);
    return v.trim() !== '' && Number.isFinite(n) ? n : fallback;
  };
  const lifts = numOr(f.lifts, 0);
  const per = f.liftHeightsM.split(',').map((s) => s.trim());
  const defaultLiftM = numOr(f.liftHeightM, 2);
  const liftHeightsMm = Array.from({ length: lifts }, (_, i) => {
    const v = per[i] !== undefined && per[i] !== '' ? Number(per[i]) : defaultLiftM;
    return Math.round(v * 1000);
  });
  const overrideMm = f.maxBayM.trim() !== '' && Number.isFinite(Number(f.maxBayM)) ? Math.round(Number(f.maxBayM) * 1000) : undefined;
  const plan = planMaxBay({
    duty: f.duty,
    insideBoards: numOr(f.insideBoards, 0),
    cladding: f.cladding,
    lifts,
    liftHeightsMm,
    kickerHeightMm: f.kickerWanted !== false ? numOr(f.kickerMm, 200) : 0,
    maxBayMm: overrideMm,
  });
  const size = formatMaxBay(plan.maxBayMm, f.lengthUnit);
  const autoSize = formatMaxBay(plan.automaticMaxBayMm, f.lengthUnit);
  const reason = overrideMm !== undefined
    ? `${size} max bay: set by hand. Automatic would be ${autoSize}: ${plan.reasonClause}.`
    : `${size} max bay: ${plan.reasonClause}.`;
  const out: FormBayPlan = { automaticMaxBayMm: plan.automaticMaxBayMm, maxBayMm: plan.maxBayMm, reason, overridden: overrideMm !== undefined };
  if (f.lengthMm.trim() !== '' && Number.isFinite(Number(f.lengthMm))) {
    const hand = f.bayCount.trim() !== '' && Number.isFinite(Number(f.bayCount)) && Number(f.bayCount) >= 1 ? Number(f.bayCount) : undefined;
    const bays = equalBays(Number(f.lengthMm), plan.maxBayMm, hand);
    out.count = bays.count;
    out.eachMm = bays.eachMm;
  }
  return out;
}


/** Live birdcage bay plan (both directions) from duty, length and width. */
export function birdcageBayPlanFromForm(f: FormState) {
  if (!f.duty) return undefined;
  const n = (v: string) => (v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);
  const maxM = n(f.maxBayM);
  return birdcageBayPlan({ duty: f.duty, lengthMm: n(f.lengthMm), widthMm: n(f.widthMm), maxBayMm: maxM !== undefined ? Math.round(maxM * 1000) : undefined });
}

/* ---- extras ---- */
/** True if a saved extra value means "take this" (any number > 0, or an explicit yes/true). */
export function extraTicked(v: unknown): boolean {
  if (v === true || v === 'true' || v === 'yes' || v === 'on') return true;
  if (typeof v === 'number') return v > 0;
  if (typeof v === 'string') {
    const t = v.trim().toLowerCase();
    if (t === 'true' || t === 'yes' || t === 'on') return true;
    if (t === '') return false;
    const n = Number(t);
    if (Number.isFinite(n)) return n > 0;
  }
  return false;
}

export const EXTRA_ITEMS = [
  'Brick guards', 'Debris netting', 'Monoflex', 'Sign boards', 'Protective foam', 'Cable ties', 'Toggles',
  'Rope and wheel', 'Crates', 'Sacks', 'Buckets', 'SDS drills', 'Reciprocating saws',
];

export const RECOMMENDED_LIFT_M = '2';

export const blankForm = (): FormState => ({
  jobName: '', customer: '', reference: '', address: '', drawing: null, reading: null, scaffoldType: 'independent', duty: '', lengthMm: '', widthMm: '', lengthUnit: 'ft',
  bcLocation: 'inside', bcStability: 'freestanding', bcStabilityLength: 'tied', bcStabilityWidth: 'freestanding', bcBoarding: 'top', bcPerimeterLift: '',
  cantileverKind: 'hop-ups', hopUps: [], lbBeams: 'without', lbWidth: '8', lbBays: '', lbPlatformLift: '',
  outsideBoards: '', insideBoards: '', rowSpacingMm: '', maxBayM: '', bayCount: '', lifts: '', kickerMm: '', kickerWanted: true, liftHeightM: RECOMMENDED_LIFT_M, liftHeightsM: '',
  boardedLifts: [], ladder: '', liftLadders: {}, bracesBoarded: 'swivel-swivel', bracesUnboarded: 'double-double', tiesWanted: true, ties: '', tieFixing: 'ledgers',
  insideGapMm: '', insideRailMethod: 'stop-ends', cladding: 'none', scaffSteps: true, extras: {}, notes: '',
});

/** Load a form from localStorage, including jobs saved before the two-page layout (length typed in ft or m, ties as a number, extras as quantities). */
export function normalizeForm(raw: unknown): FormState {
  const base = blankForm();
  if (!raw || typeof raw !== 'object') return base;
  const f = raw as Partial<FormState> & { extras?: Record<string, unknown>; length?: string; sheeted?: unknown };
  const extras: Record<string, boolean> = {};
  for (const [name, v] of Object.entries(f.extras ?? {})) {
    if (name === 'Scaff steps') continue;
    extras[name] = extraTicked(v);
  }
  const method = f.insideRailMethod;
  const unit: LengthUnit = f.lengthUnit === 'm' ? 'm' : 'ft';
  let lengthMm = typeof f.lengthMm === 'string' ? f.lengthMm : '';
  if (!lengthMm && typeof f.length === 'string' && f.length.trim() !== '') lengthMm = mmString(toMm(f.length, unit));
  const { length: _old, sheeted: _oldSheeted, ...rest } = f as typeof f & { sheeted?: unknown };
  void _old;
  void _oldSheeted;
  return {
    ...base,
    ...rest,
    scaffoldType: normalizeScaffoldType(f.scaffoldType),
    lengthMm,
    lengthUnit: unit,
    // Old saved jobs had no lift height default: keep theirs, blank stays blank so nothing changes behind their back.
    liftHeightM: typeof f.liftHeightM === 'string' ? f.liftHeightM : base.liftHeightM,
    drawing: f.drawing && typeof f.drawing === 'object' && typeof f.drawing.dataUrl === 'string' ? f.drawing : null,
    reading: f.reading && typeof f.reading === 'object' && Array.isArray((f.reading as DrawingReading).items) && Array.isArray((f.reading as DrawingReading).missing) && typeof (f.reading as DrawingReading).values === 'object' ? f.reading : null,
    liftLadders: f.liftLadders && typeof f.liftLadders === 'object' ? f.liftLadders : {},
    bracesBoarded: f.bracesBoarded === 'double-swivel' ? 'double-swivel' : 'swivel-swivel',
    bracesUnboarded: f.bracesUnboarded === 'swivel-swivel' || f.bracesUnboarded === 'double-swivel' ? f.bracesUnboarded : 'double-double',
    tiesWanted: f.tiesWanted !== false,
    kickerWanted: f.kickerWanted !== false,
    widthMm: typeof f.widthMm === 'string' ? f.widthMm : '',
    bcLocation: f.bcLocation === 'outside' ? 'outside' : 'inside',
    bcStability: f.bcStability === 'tied' || f.bcStability === 'butted' || f.bcStability === 'mixed' ? f.bcStability : 'freestanding',
    bcStabilityLength: f.bcStabilityLength === 'freestanding' || f.bcStabilityLength === 'butted' ? f.bcStabilityLength : 'tied',
    bcStabilityWidth: f.bcStabilityWidth === 'tied' || f.bcStabilityWidth === 'butted' ? f.bcStabilityWidth : 'freestanding',
    bcBoarding: f.bcBoarding === 'top-perimeter' || f.bcBoarding === 'full' ? f.bcBoarding : 'top',
    bcPerimeterLift: typeof f.bcPerimeterLift === 'string' ? f.bcPerimeterLift : '',
    bayCount: typeof f.bayCount === 'string' ? f.bayCount : '',
    cantileverKind: f.cantileverKind === 'inner' || f.cantileverKind === 'fan' || f.cantileverKind === 'full' ? f.cantileverKind : 'hop-ups',
    hopUps: Array.isArray(f.hopUps) ? f.hopUps.filter((v) => typeof v === 'string') : [],
    lbBeams: f.lbBeams === 'with' ? 'with' : 'without',
    lbWidth: f.lbWidth === '10' ? '10' : '8',
    lbBays: typeof f.lbBays === 'string' ? f.lbBays : '',
    lbPlatformLift: typeof f.lbPlatformLift === 'string' ? f.lbPlatformLift : '',
    extras,
    scaffSteps: f.scaffSteps !== false,
    insideRailMethod: method === 'base-out' || method === 'none' ? method : 'stop-ends',
    cladding: resolveCladding({ cladding: f.cladding, sheeted: f.sheeted === true || f.sheeted === 'true' }),
  };
}

/** The taught everyday set-up, filled only when the user presses the button. */
export const taughtSetup = (f: FormState): FormState => ({
  ...f, duty: f.duty || 'general', outsideBoards: f.outsideBoards || '4', insideBoards: f.insideBoards || '2',
  kickerMm: f.kickerMm || '200', liftHeightM: f.liftHeightM || RECOMMENDED_LIFT_M, ladder: f.ladder || 'front-left',
});

const num = (s: string) => (s.trim() === '' ? NaN : Number(s));

export const groundEndOf = (ladder: FormState['ladder']): 'left' | 'right' =>
  ladder === 'front-right' || ladder === 'stop-end-right' ? 'right' : 'left';

/** The landing is the first boarded lift; the ground ladder goes to it. */
export const landingOf = (f: FormState) => [...f.boardedLifts].sort((a, b) => a - b)[0];

/** Boarded lifts above the landing: each can have its own ladder up to it. */
export function upperLadderLifts(f: FormState): number[] {
  const lifts = Math.max(0, Math.floor(num(f.lifts) || 0));
  const boarded = [...new Set(f.boardedLifts)].filter((l) => l <= lifts).sort((a, b) => a - b);
  return boarded.slice(1);
}

export const oppositeEnd = (end: 'left' | 'right'): 'left' | 'right' => (end === 'left' ? 'right' : 'left');

/** True if this saved choice should keep its end when the ladder below changes. */
export function endIsManual(saved: LiftLadder | undefined): boolean {
  return !!saved && saved.endManual !== false && (saved.end === 'left' || saved.end === 'right');
}

/** End of the nearest ladder below this lift (ground ladder or the next lift down that has a ladder on). */
export function nearestLadderEndBelow(f: FormState, lift: number): 'left' | 'right' | undefined {
  const landing = landingOf(f);
  const cap = Math.max(0, Math.floor(num(f.lifts) || 0));
  const below = [...new Set(f.boardedLifts)].filter((l) => l < lift && l <= cap).sort((a, b) => b - a);
  for (const l of below) {
    if (l === landing) {
      if (f.ladder && f.ladder !== 'none') return groundEndOf(f.ladder);
      continue;
    }
    const saved = f.liftLadders[String(l)];
    if (saved && saved.on === false) continue;
    if (endIsManual(saved)) return saved!.end;
    const ended = defaultHatchEnd(f, l);
    if (ended) return ended;
  }
  if (f.ladder && f.ladder !== 'none') return groundEndOf(f.ladder);
  return undefined;
}

/** Default end: the opposite end from the nearest ladder below (owner t67). */
export function defaultHatchEnd(f: FormState, lift: number): 'left' | 'right' {
  const below = nearestLadderEndBelow(f, lift);
  return below ? oppositeEnd(below) : 'right';
}

export function liftLadderOf(f: FormState, lift: number): LiftLadder {
  const saved = f.liftLadders[String(lift)];
  const access: LiftAccess = saved?.access === 'front' || saved?.access === 'stop-end' ? saved.access : 'internal';
  const on = saved ? saved.on !== false : true;
  const end = endIsManual(saved) ? saved!.end : defaultHatchEnd(f, lift);
  return { on, end, access, ...(saved?.endManual ? { endManual: true } : {}) };
}

/** Stability each way: one choice applies to both directions; mixed uses the two chosen. */
export function stabilityOf(f: FormState): { length: BirdcageStability; width: BirdcageStability } {
  if (f.bcStability === 'mixed') return { length: f.bcStabilityLength, width: f.bcStabilityWidth };
  return { length: f.bcStability, width: f.bcStability };
}

/** The lift that gets the perimeter boarding: the one typed, or the lift below the top. */
export function perimeterLiftOf(f: FormState): number | undefined {
  const lifts = Math.floor(num(f.lifts) || 0);
  if (lifts < 2) return undefined;
  const typed = f.bcPerimeterLift.trim() === '' ? NaN : Number(f.bcPerimeterLift);
  return Number.isInteger(typed) ? typed : lifts - 1;
}

export function toBirdcageInput(f: FormState): { input?: BirdcageInput; missing: string[] } {
  const missing: string[] = [];
  const need = (v: string, name: string) => { if (v.trim() === '' || !Number.isFinite(num(v))) missing.push(name); };
  if (!f.duty) missing.push('duty');
  need(f.lengthMm, 'length');
  need(f.widthMm, 'width');
  need(f.lifts, 'number of lifts');
  if (f.kickerWanted !== false || num(f.lifts) === 1) need(f.kickerMm, 'foot lift height');
  need(f.liftHeightM, 'lift height');
  if (missing.length) return { missing };
  const lifts = num(f.lifts);
  const perLift = f.liftHeightsM.split(',').map((s) => s.trim());
  const liftHeightsMm = Array.from({ length: lifts }, (_, i) => {
    const v = perLift[i] !== undefined && perLift[i] !== '' ? Number(perLift[i]) : num(f.liftHeightM);
    return Math.round(v * 1000);
  });
  const st = stabilityOf(f);
  const input: BirdcageInput = {
    lengthMm: num(f.lengthMm),
    widthMm: num(f.widthMm),
    duty: f.duty as Duty,
    lifts,
    liftHeightsMm,
    kickerHeightMm: f.kickerWanted !== false || lifts === 1 ? num(f.kickerMm) : 0,
    kickerWanted: f.kickerWanted !== false,
    location: f.bcLocation,
    stabilityLength: st.length,
    stabilityWidth: st.width,
    boarding: f.bcBoarding,
    ...(f.bcBoarding === 'top-perimeter' ? { perimeterLift: perimeterLiftOf(f) } : {}),
    maxBayMm: f.maxBayM.trim() ? Math.round(num(f.maxBayM) * 1000) : undefined,
    extras: EXTRA_ITEMS.filter((name) => extraTicked(f.extras[name])).map((name) => ({ name, qty: 1 })),
  };
  return { input, missing };
}

/** Hop-up lengths as typed. Blank rows are ignored when counting but reported as missing so none is dropped silently. */
export function toHopUps(f: FormState): { hopUps: HopUp[]; missing: string[] } {
  const hopUps: HopUp[] = [];
  const missing: string[] = [];
  f.hopUps.forEach((v, k) => {
    if (v.trim() === '' || !Number.isFinite(num(v))) missing.push(`hop-up ${k + 1} length`);
    else hopUps.push({ lengthMm: num(v) });
  });
  return { hopUps, missing };
}

/** Live loading bay plan from the form (bays along, boards across). */
export function loadingBayPlanFromForm(f: FormState) {
  const n = (v: string) => (v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);
  return loadingBayPlan({ lengthMm: n(f.lengthMm), boardsWide: f.lbWidth === '10' ? 10 : 8, beams: f.lbBeams, bays: n(f.lbBays) });
}

export function toLoadingBayInput(f: FormState): { input?: LoadingBayInput; missing: string[] } {
  const missing: string[] = [];
  const need = (v: string, name: string) => { if (v.trim() === '' || !Number.isFinite(num(v))) missing.push(name); };
  need(f.lengthMm, 'length');
  need(f.lifts, 'number of lifts');
  need(f.kickerMm, 'foot lift height');
  need(f.liftHeightM, 'lift height');
  if (f.lbBeams === 'with') need(f.lbBays, 'number of bays');
  if (missing.length) return { missing };
  const lifts = num(f.lifts);
  const perLift = f.liftHeightsM.split(',').map((s) => s.trim());
  const liftHeightsMm = Array.from({ length: lifts }, (_, i) => {
    const v = perLift[i] !== undefined && perLift[i] !== '' ? Number(perLift[i]) : num(f.liftHeightM);
    return Math.round(v * 1000);
  });
  const input: LoadingBayInput = {
    lengthMm: num(f.lengthMm),
    boardsWide: f.lbWidth === '10' ? 10 : 8,
    beams: f.lbBeams,
    ...(f.lbBeams === 'with' ? { bays: num(f.lbBays) } : {}),
    lifts,
    liftHeightsMm,
    kickerHeightMm: num(f.kickerMm),
    ...(f.lbPlatformLift.trim() !== '' && Number.isFinite(num(f.lbPlatformLift)) ? { platformLift: num(f.lbPlatformLift) } : {}),
    extras: EXTRA_ITEMS.filter((name) => extraTicked(f.extras[name])).map((name) => ({ name, qty: 1 })),
  };
  return { input, missing };
}

export function toJobInput(f: FormState): {
  input?: JobInput; birdcageInput?: BirdcageInput; loadingBayInput?: LoadingBayInput; cantileverKind?: CantileverKind;
  missing: string[]; notCalculated?: boolean; designNeeded?: boolean;
} {
  const missing: string[] = [];
  // Never fall back to an Independent takeoff for another type (owner t68).
  if (!typeIsCalculated(f.scaffoldType)) return { missing: [], notCalculated: true, designNeeded: designNeededForm(f) };
  // Staircase and a full cantilever scaffold are by design: nothing is counted (owner t101, t102, t103).
  if (designNeededForm(f)) return { missing: [], notCalculated: true, designNeeded: true };
  if (isBirdcage(f.scaffoldType)) {
    const bc = toBirdcageInput(f);
    return { birdcageInput: bc.input, missing: bc.missing };
  }
  if (isLoadingBay(f.scaffoldType)) {
    const lb = toLoadingBayInput(f);
    return { loadingBayInput: lb.input, missing: lb.missing };
  }
  const need = (v: string, name: string) => {
    if (v.trim() === '' || !Number.isFinite(num(v))) missing.push(name);
  };
  if (!f.duty) missing.push('duty');
  need(f.lengthMm, 'length');
  need(f.outsideBoards, 'outside boards');
  need(f.insideBoards, 'inside boards');
  need(f.lifts, 'number of lifts');
  if (f.kickerWanted !== false) need(f.kickerMm, 'kicker height');
  need(f.liftHeightM, 'lift height');
  if (!f.ladder) missing.push('ladder position');
  if (f.boardedLifts.length === 0) missing.push('boarded lifts');
  const kind: CantileverKind | undefined = isCantilever(f.scaffoldType) ? f.cantileverKind : undefined;
  const hop = kind === undefined || kind === 'hop-ups' ? toHopUps(f) : { hopUps: [], missing: [] };
  missing.push(...hop.missing);
  if (missing.length) return { missing };
  const lifts = num(f.lifts);
  const perLift = f.liftHeightsM.split(',').map((s) => s.trim());
  const liftHeightsMm = Array.from({ length: lifts }, (_, i) => {
    const v = perLift[i] !== undefined && perLift[i] !== '' ? Number(perLift[i]) : num(f.liftHeightM);
    return Math.round(v * 1000);
  });
  const hatchPlan = f.ladder === 'none' ? [] : upperLadderLifts(f)
    .map((lift) => ({ lift, ...liftLadderOf(f, lift) }))
    .filter((l) => l.on)
    .map(({ lift, end, access }) => ({ lift, end, access }));
  const input: JobInput = {
    lengthMm: num(f.lengthMm),
    duty: f.duty as Duty,
    lifts,
    liftHeightsMm,
    kickerHeightMm: f.kickerWanted !== false ? num(f.kickerMm) : 0,
    kickerWanted: f.kickerWanted !== false,
    boardedLifts: f.boardedLifts.filter((l) => l <= lifts),
    outsideBoards: num(f.outsideBoards),
    insideBoards: num(f.insideBoards),
    ladder: f.ladder as LadderPosition,
    rowSpacingMm: f.rowSpacingMm.trim() ? num(f.rowSpacingMm) : undefined,
    maxBayMm: f.maxBayM.trim() ? Math.round(num(f.maxBayM) * 1000) : undefined,
    bayCount: f.bayCount.trim() ? num(f.bayCount) : undefined,
    hatchPlan,
    braces: { boarded: f.bracesBoarded, unboarded: f.bracesUnboarded },
    tiesWanted: f.tiesWanted !== false,
    ties: f.tiesWanted !== false && f.ties.trim() ? num(f.ties) : undefined,
    tieFixing: f.tieFixing === 'uprights' ? 'uprights' : 'ledgers',
    insideGapMm: f.insideGapMm?.trim() ? num(f.insideGapMm) : undefined,
    insideRailMethod: f.insideRailMethod ?? 'stop-ends',
    cladding: f.cladding,
    scaffSteps: f.scaffSteps !== false,
    extras: EXTRA_ITEMS.filter((name) => extraTicked(f.extras[name])).map((name) => ({ name, qty: 1 })),
    ...(hop.hopUps.length ? { hopUps: hop.hopUps } : {}),
  };
  return { input, missing, ...(kind ? { cantileverKind: kind } : {}) };
}

/* ---- sharing / maps ---- */
export function mapLinks(address: string) {
  const q = encodeURIComponent(address.replace(/\s*\n\s*/g, ', ').trim());
  return {
    waze: `https://waze.com/ul?q=${q}&navigate=yes`,
    google: `https://www.google.com/maps/search/?api=1&query=${q}`,
    apple: `https://maps.apple.com/?q=${q}`,
  };
}

export function whatsappUrl(text: string) {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
