import type { Duty, JobInput, LadderPosition } from '../engine';

/** Everything the job form holds, as typed (strings so new jobs can be truly blank). */
export interface FormState {
  jobName: string;
  customer: string;
  reference: string;
  address: string;
  scaffoldType: 'independent';
  duty: Duty | '';
  length: string;
  lengthUnit: 'ft' | 'm';
  outsideBoards: string;
  insideBoards: string;
  rowSpacingMm: string;
  maxBayM: string;
  lifts: string;
  kickerMm: string;
  liftHeightM: string;
  /** Optional per-lift heights in metres, comma separated. */
  liftHeightsM: string;
  boardedLifts: number[];
  ladder: LadderPosition | '';
  ties: string;
  insideGapMm: string;
  insideRailMethod: 'stop-ends' | 'base-out' | 'none';
  sheeted: boolean;
  scaffSteps: boolean;
  /** Ticked additional equipment. Old saved jobs may still hold quantity strings; use extraTicked / normalizeForm. */
  extras: Record<string, boolean>;
  notes: string;
}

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

/** Load a form from localStorage, including jobs saved with quantity inputs for extras. */
export function normalizeForm(raw: unknown): FormState {
  const base = blankForm();
  if (!raw || typeof raw !== 'object') return base;
  const f = raw as Partial<FormState> & { extras?: Record<string, unknown> };
  const extras: Record<string, boolean> = {};
  for (const [name, v] of Object.entries(f.extras ?? {})) {
    if (name === 'Scaff steps') continue;
    extras[name] = extraTicked(v);
  }
  const method = f.insideRailMethod;
  return {
    ...base,
    ...f,
    extras,
    scaffSteps: f.scaffSteps !== false,
    insideRailMethod: method === 'base-out' || method === 'none' ? method : 'stop-ends',
  };
}

export const EXTRA_ITEMS = [
  'Brick guards', 'Debris netting', 'Monoflex', 'Sign boards', 'Protective foam', 'Cable ties', 'Toggles',
  'Rope and wheel', 'Crates', 'Sacks', 'Buckets', 'SDS drills', 'Reciprocating saws',
];

export const blankForm = (): FormState => ({
  jobName: '', customer: '', reference: '', address: '', scaffoldType: 'independent', duty: '', length: '', lengthUnit: 'ft',
  outsideBoards: '', insideBoards: '', rowSpacingMm: '', maxBayM: '', lifts: '', kickerMm: '', liftHeightM: '', liftHeightsM: '',
  boardedLifts: [], ladder: '', ties: '', insideGapMm: '', insideRailMethod: 'stop-ends', sheeted: false, scaffSteps: true, extras: {}, notes: '',
});

/** The taught everyday set-up, filled only when the user presses the button. */
export const taughtSetup = (f: FormState): FormState => ({
  ...f, duty: f.duty || 'general', outsideBoards: f.outsideBoards || '4', insideBoards: f.insideBoards || '2',
  kickerMm: f.kickerMm || '200', liftHeightM: f.liftHeightM || '2', ladder: f.ladder || 'front-left',
});

const num = (s: string) => (s.trim() === '' ? NaN : Number(s));

export function toJobInput(f: FormState): { input?: JobInput; missing: string[] } {
  const missing: string[] = [];
  const need = (v: string, name: string) => {
    if (v.trim() === '' || !Number.isFinite(num(v))) missing.push(name);
  };
  if (!f.duty) missing.push('duty');
  need(f.length, 'length');
  need(f.outsideBoards, 'outside boards');
  need(f.insideBoards, 'inside boards');
  need(f.lifts, 'number of lifts');
  need(f.kickerMm, 'kicker height');
  need(f.liftHeightM, 'lift height');
  if (!f.ladder) missing.push('ladder position');
  if (f.boardedLifts.length === 0) missing.push('boarded lifts');
  if (missing.length) return { missing };
  const lifts = num(f.lifts);
  const perLift = f.liftHeightsM.split(',').map((s) => s.trim()).filter(Boolean).map(Number);
  const liftHeightsMm = Array.from({ length: lifts }, (_, i) => Math.round(((perLift[i] ?? num(f.liftHeightM)) as number) * 1000));
  const input: JobInput = {
    lengthMm: f.lengthUnit === 'ft' ? num(f.length) * 304.8 : num(f.length) * 1000,
    duty: f.duty as Duty,
    lifts,
    liftHeightsMm,
    kickerHeightMm: num(f.kickerMm),
    boardedLifts: f.boardedLifts.filter((l) => l <= lifts),
    outsideBoards: num(f.outsideBoards),
    insideBoards: num(f.insideBoards),
    ladder: f.ladder as LadderPosition,
    rowSpacingMm: f.rowSpacingMm.trim() ? num(f.rowSpacingMm) : undefined,
    maxBayMm: f.maxBayM.trim() ? Math.round(num(f.maxBayM) * 1000) : undefined,
    ties: f.ties.trim() ? num(f.ties) : undefined,
    insideGapMm: f.insideGapMm?.trim() ? num(f.insideGapMm) : undefined,
    insideRailMethod: f.insideRailMethod ?? 'stop-ends',
    sheeted: !!f.sheeted,
    scaffSteps: f.scaffSteps !== false,
    extras: EXTRA_ITEMS.filter((name) => extraTicked(f.extras[name])).map((name) => ({ name, qty: 1 })),
  };
  return { input, missing };
}
