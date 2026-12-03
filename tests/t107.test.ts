/**
 * Owner t101-t103 (3 Dec 2026): Cantilever (four kinds), Loading bay (beams or not, 8 or 10 boards), hop-ups as a lift of
 * their own length on Independent, and Staircase marked "design needed" with no gear counted. Public TG20 material only:
 * anything it does not give is flagged "not calculated", never counted.
 */
import { describe, expect, it } from 'vitest';
import {
  CANTILEVER_KINDS, DEFAULTS, buildSketches, calculate, calculateCantilever, calculateLoadingBay, engineSketchCounts, loadingBayPlan,
} from '../src/engine';
import type { CalcResult, Component, JobInput, LoadingBayInput } from '../src/engine';
import {
  DESIGN_NEEDED_NOTE, blankForm, designNeededForm, formIsCalculated, normalizeForm, notCalculatedNote, scaffoldTypeLabel, toJobInput, toHopUps, type FormState,
} from '../src/ui/form';
import { jobShareText } from '../src/ui/share';
import { job } from './helpers';

const ok = (r: CalcResult) => { if (!r.ok) throw new Error(r.errors.join('; ')); return r; };
const role = (r: CalcResult, name: string) => r.components.filter((c) => c.role === name);
const count = (r: CalcResult, name: string) => role(r, name).length;
const flagText = (r: CalcResult, level?: string) => r.flags.filter((f) => !level || f.level === level).map((f) => f.message).join('\n');
const gearMap = (r: CalcResult) => Object.fromEntries(r.gearList.map((l) => [l.key, l.qty]));
const filled = (over: Partial<FormState> = {}): FormState =>
  normalizeForm({
    ...blankForm(), jobName: 'Test', duty: 'general', lengthMm: '7924.8', outsideBoards: '4', insideBoards: '2', lifts: '3',
    kickerMm: '200', liftHeightM: '2', boardedLifts: [1, 2, 3], ladder: 'front-left', ...over,
  });

describe('hop-ups: counted like a lift of their own length (owner t101)', () => {
  const main = job({ lifts: 2, liftHeightsMm: [2000, 2000], boardedLifts: [1, 2], kickerHeightMm: 200 });
  const plain = ok(calculate(main));
  const withHop = ok(calculate({ ...main, hopUps: [{ lengthMm: 3000 }] }));

  it('adds a hop-up and keeps everything else the same', () => {
    const hop = withHop.components.filter((c) => c.position.hopUp === 1);
    expect(hop.length).toBeGreaterThan(0);
    // the rest of the scaffold is unchanged
    const rest = withHop.components.filter((c) => !c.position.hopUp);
    expect(rest).toHaveLength(plain.components.length);
  });

  it('counts the same as one boarded lift of that length, without base plates, sole boards, ladder or ties', () => {
    const sub = ok(calculate({
      ...main, lengthMm: 3000, lifts: 1, liftHeightsMm: [2000], kickerWanted: false, kickerHeightMm: 0, boardedLifts: [1], ladder: 'none',
      hatchPlan: [], tiesWanted: false, scaffSteps: false, extras: [],
    }));
    const hop = withHop.components.filter((c) => c.position.hopUp === 1);
    const by = (cs: Component[]) => {
      const m: Record<string, number> = {};
      for (const c of cs) if (c.role !== 'base-plate' && c.role !== 'sole-board') m[`${c.role}:${c.stockFt ?? c.buttIn ?? ''}`] = (m[`${c.role}:${c.stockFt ?? c.buttIn ?? ''}`] ?? 0) + 1;
      return m;
    };
    expect(by(hop)).toEqual(by(sub.components));
    expect(hop.some((c) => c.role === 'base-plate' || c.role === 'sole-board' || c.role === 'ladder' || c.role === 'tie')).toBe(false);
    expect(hop.some((c) => c.role === 'standard')).toBe(true);
    expect(hop.some((c) => c.role === 'platform-board')).toBe(true);
    expect(hop.some((c) => c.role === 'handrail')).toBe(true);
  });

  it('never reduces the gear list, and every line is a whole number', () => {
    const a = gearMap(plain); const b = gearMap(withHop);
    for (const [k, q] of Object.entries(a)) expect(b[k]).toBeGreaterThanOrEqual(q);
    expect(Object.keys(b).length).toBeGreaterThanOrEqual(Object.keys(a).length);
    expect(withHop.gearList.some((l) => (b[l.key] ?? 0) > (a[l.key] ?? 0))).toBe(true);
    for (const l of withHop.gearList) expect(Number.isInteger(l.qty)).toBe(true);
  });

  it('a longer hop-up counts more, and the order of hop-ups does not matter (only their lengths)', () => {
    const short = ok(calculate({ ...main, hopUps: [{ lengthMm: 2000 }] }));
    const long = ok(calculate({ ...main, hopUps: [{ lengthMm: 6000 }] }));
    const total = (r: CalcResult) => r.components.filter((c) => c.position.hopUp).reduce((a, c) => a + (c.lengthMm ?? 0), 0);
    expect(total(long)).toBeGreaterThan(total(short));
    const ab = ok(calculate({ ...main, hopUps: [{ lengthMm: 2000 }, { lengthMm: 4000 }] }));
    const ba = ok(calculate({ ...main, hopUps: [{ lengthMm: 4000 }, { lengthMm: 2000 }] }));
    expect(gearMap(ab)).toEqual(gearMap(ba));
  });

  it('is shorter than the run, at least 1m, and flagged for stability', () => {
    expect(calculate({ ...main, hopUps: [{ lengthMm: main.lengthMm }] }).ok).toBe(false);
    expect(calculate({ ...main, hopUps: [{ lengthMm: 500 }] }).ok).toBe(false);
    expect(flagText(withHop, 'warning')).toMatch(/Hop-ups: stability, ties/);
  });

  it('is counted but not drawn: the sketch counts still match the engine', () => {
    const s = buildSketches(withHop);
    const e = engineSketchCounts(withHop);
    expect(s.elevation.counts.standardPosts).toBe(e.elevation.standardPosts);
    expect(e.elevation.standardPosts).toBe(engineSketchCounts(plain).elevation.standardPosts);
  });

  it('the form turns hop-up lengths into hop-ups, and reports a blank one as missing', () => {
    expect(toJobInput(filled({ hopUps: ['3000'] })).input?.hopUps).toEqual([{ lengthMm: 3000 }]);
    expect(toJobInput(filled()).input?.hopUps).toBeUndefined();
    expect(toHopUps(filled({ hopUps: [''] })).missing).toEqual(['hop-up 1 length']);
    expect(toJobInput(filled({ hopUps: [''] })).missing).toContain('hop-up 1 length');
  });
});

describe('cantilever: all four kinds (owner t101)', () => {
  const base = job({ lifts: 2, liftHeightsMm: [2000, 2000], boardedLifts: [2], kickerHeightMm: 200 });
  it('offers the four kinds', () => {
    expect(CANTILEVER_KINDS.map((k) => k.value)).toEqual(['hop-ups', 'inner', 'fan', 'full']);
  });

  it('hop-ups: Independent plus hop-ups; flags when none added', () => {
    const none = ok(calculateCantilever(base, 'hop-ups'));
    expect(gearMap(none)).toEqual(gearMap(ok(calculate(base))));
    expect(flagText(none, 'warning')).toMatch(/No hop-up added yet/);
    const some = ok(calculateCantilever({ ...base, hopUps: [{ lengthMm: 3000 }] }, 'hop-ups'));
    expect(some.components.some((c) => c.position.hopUp === 1)).toBe(true);
    expect(flagText(some, 'warning')).not.toMatch(/No hop-up added yet/);
  });

  it('5-board inner cantilever: the Independent with 5 inside boards; supports are not calculated', () => {
    const r = ok(calculateCantilever({ ...base, insideBoards: 5 }, 'inner'));
    expect(gearMap(r)).toEqual(gearMap(ok(calculate({ ...base, insideBoards: 5 }))));
    expect(flagText(r, 'unsupported')).toMatch(/supporting tubes, rakers and couplers are not in the public TG20 material/);
    expect(calculateCantilever({ ...base, insideBoards: 6 }, 'inner').ok).toBe(false);
    expect(calculateCantilever({ ...base, insideBoards: 0 }, 'inner').ok).toBe(false);
    // single lift: more than one boarded lift is flagged
    expect(flagText(ok(calculateCantilever({ ...base, insideBoards: 5, boardedLifts: [1, 2] }, 'inner')), 'warning')).toMatch(/single-lift inner cantilever/);
    expect(flagText(r, 'warning')).not.toMatch(/single-lift inner cantilever/);
  });

  it('fan: the Independent it fits to is counted; the fan itself is flagged, not counted', () => {
    const r = ok(calculateCantilever({ ...base, duty: 'light' }, 'fan'));
    expect(gearMap(r)).toEqual(gearMap(ok(calculate({ ...base, duty: 'light' }))));
    expect(flagText(r, 'unsupported')).toMatch(/Fan: the public TG20 material gives no fan reach/);
    expect(flagText(r, 'warning')).not.toMatch(/not light duty/);
    expect(flagText(ok(calculateCantilever(base, 'fan')), 'warning')).toMatch(/not light duty/);
  });

  it('full cantilever scaffold: design needed, no gear counted', () => {
    const r = ok(calculateCantilever(base, 'full'));
    expect(r.gearList).toEqual([]);
    expect(r.components).toEqual([]);
    expect(flagText(r, 'unsupported')).toMatch(/design needed, worked out from the drawing/);
  });

  it('the form: kinds 1-3 are calculated, the full cantilever is design needed with no input', () => {
    for (const kind of ['hop-ups', 'inner', 'fan'] as const) {
      const t = toJobInput(filled({ scaffoldType: 'cantilever', cantileverKind: kind, insideBoards: kind === 'inner' ? '5' : '2' }));
      expect(t.cantileverKind).toBe(kind);
      expect(t.input).toBeDefined();
      expect(calculateCantilever(t.input!, kind).ok).toBe(true);
    }
    const full = toJobInput(filled({ scaffoldType: 'cantilever', cantileverKind: 'full' }));
    expect(full.input).toBeUndefined();
    expect(full.notCalculated).toBe(true);
    expect(full.designNeeded).toBe(true);
    expect(formIsCalculated(filled({ scaffoldType: 'cantilever' }))).toBe(true);
    expect(formIsCalculated(filled({ scaffoldType: 'cantilever', cantileverKind: 'full' }))).toBe(false);
    // hop-ups only go to the hop-ups kind
    expect(toJobInput(filled({ scaffoldType: 'cantilever', cantileverKind: 'fan', hopUps: ['3000'] })).input?.hopUps).toBeUndefined();
    expect(toJobInput(filled({ scaffoldType: 'cantilever', cantileverKind: 'hop-ups', hopUps: ['3000'] })).input?.hopUps).toHaveLength(1);
  });

  it('saved jobs without a cantilever kind load as hop-ups', () => {
    expect(normalizeForm({ scaffoldType: 'cantilever' }).cantileverKind).toBe('hop-ups');
    expect(normalizeForm({ scaffoldType: 'cantilever', cantileverKind: 'nonsense' }).cantileverKind).toBe('hop-ups');
    expect(normalizeForm({ scaffoldType: 'cantilever', cantileverKind: 'full' }).cantileverKind).toBe('full');
  });
});

describe('staircase: design needed, worked out from the drawing (owner t102, t103)', () => {
  it('is in the list with its own label, nothing is counted, and no input is made', () => {
    expect(scaffoldTypeLabel('staircase', true)).toBe('Staircase · design needed: worked out from the drawing');
    const t = toJobInput(filled({ scaffoldType: 'staircase' }));
    expect(t.input).toBeUndefined();
    expect(t.birdcageInput).toBeUndefined();
    expect(t.loadingBayInput).toBeUndefined();
    expect(t.notCalculated).toBe(true);
    expect(t.designNeeded).toBe(true);
    expect(designNeededForm(filled({ scaffoldType: 'staircase' }))).toBe(true);
    expect(notCalculatedNote(filled({ scaffoldType: 'staircase' }))).toBe(DESIGN_NEEDED_NOTE);
    expect(notCalculatedNote(filled({ scaffoldType: 'other' }))).toBe('Not calculated yet: rules needed');
  });
  it('share text says design needed and has no gear', () => {
    const text = jobShareText(filled({ scaffoldType: 'staircase' }), undefined, false);
    expect(text).toContain(DESIGN_NEEDED_NOTE);
    expect(text).not.toContain('Gear list');
  });
});

describe('loading bay (owner t101): with or without beams, 8 or 10 boards wide', () => {
  const lb = (over: Partial<LoadingBayInput> = {}): CalcResult => ok(calculateLoadingBay({ lengthMm: 3600, boardsWide: 8, beams: 'without', lifts: 3, ...over }));
  const P = DEFAULTS;

  it('without beams: four equal bays of at most 0.9m; 8 boards = two bays across, 6 + 2', () => {
    const r = lb();
    const g = r.loadingBay!;
    expect(g.baysX).toHaveLength(4);
    for (const b of g.baysX) expect(b).toBeLessThanOrEqual(900 + 1e-6);
    expect(g.boardsAcross).toEqual([6, 2]);
    expect(g.baysY).toEqual([6 * 225 + 65, 2 * 225 + 65]);
    expect(g.standards).toBe(5 * 3);
    expect(count(r, 'base-plate')).toBe(15);
    expect(count(r, 'sole-board')).toBe(30); // double sole boards under every base plate
  });

  it('10 boards = three bays across, 3 + 4 + 3', () => {
    const r = lb({ boardsWide: 10 });
    expect(r.loadingBay!.boardsAcross).toEqual([3, 4, 3]);
    expect(r.loadingBay!.standards).toBe(5 * 4);
    expect(count(r, 'sole-board')).toBe(40);
  });

  it('without beams, a length over four bays of 0.9m is refused; with beams the bays are entered', () => {
    expect(calculateLoadingBay({ lengthMm: 4000, boardsWide: 8, beams: 'without', lifts: 2 }).ok).toBe(false);
    expect(calculateLoadingBay({ lengthMm: 4000, boardsWide: 8, beams: 'with', lifts: 2 }).ok).toBe(false);
    const w = lb({ beams: 'with', bays: 3, lengthMm: 5000 });
    expect(w.loadingBay!.baysX).toHaveLength(3);
    expect(w.loadingBay!.baysX[0]).toBeCloseTo((5000 - 100) / 3, 6);
    expect(loadingBayPlan({ lengthMm: 3600, boardsWide: 8, beams: 'without' }).baysAlong).toBe(4);
  });

  it('platform is exactly 8 or 10 board rows, on the loading platform lift only', () => {
    for (const w of [8, 10] as const) {
      const r = lb({ boardsWide: w });
      const boards = role(r, 'platform-board');
      const lifts = new Set(boards.map((c) => c.position.lift));
      expect([...lifts]).toEqual([3]);
      const rows = new Set(boards.map((c) => c.position.boardPos));
      expect(rows.size).toBe(w);
    }
    expect([...new Set(role(lb({ platformLift: 2 }), 'platform-board').map((c) => c.position.lift))]).toEqual([2]);
    expect(calculateLoadingBay({ lengthMm: 3600, boardsWide: 8, beams: 'without', lifts: 3, platformLift: 4 }).ok).toBe(false);
  });

  it('board-bearing transoms are at most 300mm apart', () => {
    const r = lb({ lengthMm: 3600 });
    const xsT = [...new Set(role(r, 'board-transom').map((c) => c.position.xMm!))].sort((a, b) => a - b);
    expect(xsT.length).toBeGreaterThan(8);
    for (let i = 1; i < xsT.length; i++) expect(xsT[i] - xsT[i - 1]).toBeLessThanOrEqual(P.loadingBayBoardTransomMaxMm + 1e-6);
  });

  it('always has a foot lift, with ledgers and structural transoms at every standard column on every lift', () => {
    const r = lb();
    const g = r.loadingBay!;
    expect(g.levelsMm[0]).toBe(P.kickerHeightMm);
    const transomRuns = new Set(role(r, 'structural-transom').map((c) => `${c.position.lift}|${c.position.xMm}`));
    expect(transomRuns.size).toBe((g.baysX.length + 1) * (3 + 1)); // lifts 0..3 × 5 columns... per lift 5 columns
  });

  it('ledger braces: one in every bay across, at every frame, in every lift above the foot lift', () => {
    const r = lb();
    expect(count(r, 'ledger-brace')).toBe(5 * 2 * 3);
    const r10 = lb({ boardsWide: 10, lifts: 2 });
    expect(count(r10, 'ledger-brace')).toBe(5 * 3 * 2);
    for (const c of role(r, 'ledger-brace')) expect(c.lengthMm!).toBeGreaterThanOrEqual(c.requiredMm!);
  });

  it('guardrails and toe boards only on the loading platform lift; no sway braces, ties, ladders counted', () => {
    const r = lb();
    for (const name of ['handrail', 'intermediate-handrail', 'toe-board', 'stop-end-handrail']) {
      for (const c of role(r, name)) expect(c.position.lift).toBe(3);
    }
    expect(count(r, 'handrail')).toBeGreaterThan(0);
    for (const name of ['sway-brace', 'tie', 'ladder', 'ladder-gate', 'halo-rail']) expect(count(r, name)).toBe(0);
  });

  it('every tube run is long enough (never undersized) and stock is in feet', () => {
    const r = lb({ lengthMm: 3700 });
    for (const c of r.components.filter((x) => x.kind === 'tube' && x.requiredMm && !x.buttIn)) expect(Number.isInteger(c.stockFt)).toBe(true);
    const ledgers = role(r, 'ledger').filter((c) => c.position.lift === 1 && c.position.yMm === r.loadingBay!.ys[0]);
    expect(ledgers.reduce((a, c) => a + c.lengthMm!, 0)).toBeGreaterThanOrEqual(3700 - 1e-6);
  });

  it('flags what the public material does not give, and counts none of it', () => {
    const text = flagText(lb(), 'unsupported');
    expect(text).toMatch(/Façade bracing and plan bracing/);
    expect(text).toMatch(/Ties:/);
    expect(text).toMatch(/Access, the loading gate and the maximum safe height/);
    expect(text).toMatch(/Supplementary couplers/);
    expect(flagText(lb({ beams: 'with', bays: 4 }), 'unsupported')).toMatch(/Beams: the beam type, length and fittings/);
    expect(flagText(lb({ beams: 'with', bays: 4 }), 'unsupported')).not.toMatch(/Supplementary couplers/);
  });

  it('the gear list traces every line to a rule', () => {
    const r = lb({ beams: 'with', bays: 4, boardsWide: 10 });
    for (const l of r.gearList) expect(l.contributions.length).toBeGreaterThan(0);
    expect(r.rulesUsed.every((id) => id.length > 0)).toBe(true);
  });

  it('the form turns into a loading bay input, asks for the bays when with beams, and has no duty', () => {
    const f = filled({ scaffoldType: 'loading-bay', duty: '', lengthMm: '3600', lifts: '3', lbWidth: '10', lbBeams: 'without', outsideBoards: '', insideBoards: '', ladder: '' });
    const t = toJobInput(f);
    expect(t.missing).toEqual([]);
    expect(t.loadingBayInput).toMatchObject({ boardsWide: 10, beams: 'without', lifts: 3, lengthMm: 3600 });
    expect(t.input).toBeUndefined();
    const w = toJobInput({ ...f, lbBeams: 'with' });
    expect(w.missing).toContain('number of bays');
    expect(toJobInput({ ...f, lbBeams: 'with', lbBays: '4' }).loadingBayInput?.bays).toBe(4);
    expect(toJobInput({ ...f, lbPlatformLift: '2' }).loadingBayInput?.platformLift).toBe(2);
    const r = calculateLoadingBay(t.loadingBayInput!);
    expect(r.ok).toBe(true);
  });

  it('share text has the width, beams and gear list, and lists what is not calculated', () => {
    const f = filled({ scaffoldType: 'loading-bay', duty: '', lengthMm: '3600', lifts: '2', lbWidth: '8' });
    const r = calculateLoadingBay(toJobInput(f).loadingBayInput!);
    const text = jobShareText(f, r, false);
    expect(text).toContain('Type: Loading bay · tube & fitting');
    expect(text).toContain('8 boards wide · without beams');
    expect(text).toContain('*Gear list*');
    expect(text).toContain('*Not calculated*');
  });
});

describe('type list and saved jobs', () => {
  it('loading-bay is a known saved type; unknown types still load as Other', () => {
    expect(normalizeForm({ scaffoldType: 'loading-bay' }).scaffoldType).toBe('loading-bay');
    expect(normalizeForm({ scaffoldType: 'loadingbay' }).scaffoldType).toBe('other');
    const f = normalizeForm({});
    expect(f.hopUps).toEqual([]);
    expect(f.lbBeams).toBe('without');
    expect(f.lbWidth).toBe('8');
  });
  it('unchanged: Independent job input has no hop-ups unless added', () => {
    const t = toJobInput(filled());
    expect(t.input).toBeDefined();
    expect((t.input as JobInput).hopUps).toBeUndefined();
  });
});
