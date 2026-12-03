/**
 * Owner t106 (3 Dec 2026): the ladder position on the sketch did not change when a ladder was set to the stop end.
 * The sketch now takes every ladder's access (front, stop end, through the lift) and end from the engine, the
 * same components the gear list counts. Also checks the stop-end gate and halo maths.
 */
import { describe, expect, it } from 'vitest';
import { buildSketches, DEFAULTS, engineSketchCounts } from '../src/engine';
import type { SketchEl } from '../src/engine';
import { ofRole, run } from './helpers';

const L = 7924.8; // 26ft
const base = { lengthMm: L, lifts: 2, liftHeightsMm: [2000, 2000], kickerHeightMm: 200, boardedLifts: [1, 2] };
const roleEls = (els: SketchEl[], role: string) => els.filter((e) => e.role === role);
const xs = (e: SketchEl): number[] =>
  e.kind === 'line' ? [e.x1, e.x2] : e.kind === 'polyline' || e.kind === 'polygon' ? e.points.map((p) => p[0]) : e.kind === 'rect' ? [e.x, e.x + e.w] : e.kind === 'circle' ? [e.cx] : [e.x];
const ys = (e: SketchEl): number[] => (e.kind === 'line' ? [e.y1, e.y2] : []);

/** Foot of the first (ground) ladder in the elevation: the end of its first stile that is lowest on the page. */
function groundFootX(over: Parameters<typeof run>[0]) {
  const r = run(over);
  const els = buildSketches(r).elevation.elements;
  const first = roleEls(els, 'ladder')[0] as Extract<SketchEl, { kind: 'line' }>;
  const foot = first.y1 > first.y2 ? first.x1 : first.x2;
  const post = els.filter((e) => e.role === 'standard').flatMap(xs);
  return { foot, left: Math.min(...post), right: Math.max(...post), els, r };
}

describe('stop-end ladder maths (gate and halo)', () => {
  const r = run({ ...base, ladder: 'stop-end-left', hatchPlan: [] });

  it('one gate on the landing lift, tagged as a stop-end access', () => {
    const gates = ofRole(r, 'ladder-gate');
    expect(gates).toHaveLength(1);
    expect(gates[0].position).toMatchObject({ lift: 1, end: 'left', access: 'stop-end' });
    expect(ofRole(r, 'ladder')[0].position).toMatchObject({ lift: 1, end: 'left', access: 'stop-end' });
  });

  it('the gate replaces the left stop-end handrails and toe board on that lift, and the right end keeps them', () => {
    const at = (role: string, end: string) => ofRole(r, role, 1).filter((c) => c.position.end === end);
    expect(at('stop-end-handrail', 'left')).toHaveLength(0);
    expect(at('stop-end-intermediate-handrail', 'left')).toHaveLength(0);
    expect(at('stop-end-toe-board', 'left')).toHaveLength(0);
    expect(at('stop-end-handrail', 'right')).toHaveLength(1);
    expect(at('stop-end-toe-board', 'right')).toHaveLength(1);
    // lift 2 has no ladder access of its own here, so both its stop ends are closed
    expect(ofRole(r, 'stop-end-handrail', 2)).toHaveLength(2);
  });

  it('the front guardrails and toe board run the full length (the opening is at the end, not the face)', () => {
    const total = (role: string, lift: number) => ofRole(r, role, lift).reduce((a, c) => a + c.lengthMm!, 0);
    for (const role of ['handrail', 'intermediate-handrail', 'toe-board']) expect(total(role, 1)).toBeGreaterThanOrEqual(L - 1);
  });

  it('the halo is 6 tubes (2 across the stop end reaching both end standards, 4 returns) and 8 doubles', () => {
    const halo = ofRole(r, 'halo-rail', 1);
    expect(halo).toHaveLength(6);
    const fronts = halo.filter((c) => /front/.test(c.position.note ?? ''));
    const returns = halo.filter((c) => /return/.test(c.position.note ?? ''));
    expect(fronts).toHaveLength(2);
    expect(returns).toHaveLength(4);
    // across the stop end: the larger of (3ft opening + 150mm each side) and (row spacing + 50mm each end)
    const opening = DEFAULTS.ladderOpeningFt * 304.8 + 2 * DEFAULTS.haloSideClearanceMm;
    const rows = 4 * DEFAULTS.boardWidthMm + DEFAULTS.rowSpacingClearanceMm + 2 * DEFAULTS.transomProjectionMm;
    for (const f of fronts) {
      expect(f.requiredMm).toBeCloseTo(Math.max(opening, rows), 6);
      expect(f.lengthMm!).toBeGreaterThanOrEqual(f.requiredMm!);
      expect(f.stockFt).toBe(4);
    }
    // returns: 600mm out + 50mm each end = 700mm, a 28in butt (shorter than any stock tube)
    for (const t of returns) {
      expect(t.requiredMm).toBe(DEFAULTS.haloDepthMm + 2 * DEFAULTS.transomProjectionMm);
      expect(t.buttIn).toBe(28);
    }
    const haloDoubles = r.components.filter((c) => c.role === 'double' && c.ruleId === 'A9-halo' && c.position.lift === 1);
    expect(haloDoubles).toHaveLength(8);
  });

  it('behind the ladder: 2 inside handrails, 1 dropper, 1 little sole board (the existing owner rule)', () => {
    const behind = (role: string) => ofRole(r, role, 1).filter((c) => c.ruleId === 'A10-ladder-inside-rail');
    expect(behind('inside-handrail')).toHaveLength(1);
    expect(behind('inside-intermediate-handrail')).toHaveLength(1);
    expect(behind('dropper')).toHaveLength(1);
    expect(behind('ladder-sole-board')).toHaveLength(1);
  });

  it('ladder length uses the same rise rule as any ground ladder (2.2m rise at 75° + 1m)', () => {
    const lad = ofRole(r, 'ladder')[0];
    expect(lad.reason).toContain('Ground to lift 1 landing (2.20m)');
    expect(lad.stockM).toBe(4);
  });
});

describe('the sketch shows each ladder in its chosen position and at its end', () => {
  it('a front ladder: halo drawn on the face, ladder in the end bay (foot inside the run)', () => {
    const { foot, left, els } = groundFootX({ ...base, ladder: 'front-left', hatchPlan: [] });
    expect(roleEls(els, 'halo').length).toBeGreaterThan(0);
    expect(foot).toBeGreaterThan(left);
  });

  it('a left stop-end ladder leans out beyond the LEFT end, with no face halo', () => {
    const { foot, left, els } = groundFootX({ ...base, ladder: 'stop-end-left', hatchPlan: [] });
    expect(foot).toBeLessThan(left);
    expect(roleEls(els, 'halo')).toHaveLength(0);
    expect(els.some((e) => e.role === 'tag' && e.kind === 'label' && /Ladder gate · left stop end/.test(e.text))).toBe(true);
  });

  it('a right stop-end ladder leans out beyond the RIGHT end', () => {
    const { foot, right, els } = groundFootX({ ...base, ladder: 'stop-end-right', hatchPlan: [] });
    expect(foot).toBeGreaterThan(right);
    expect(els.some((e) => e.role === 'tag' && e.kind === 'label' && /Ladder gate · right stop end/.test(e.text))).toBe(true);
  });

  it('left and right stop-end ladders are mirror positions, and differ from the front ladder', () => {
    const l = groundFootX({ ...base, ladder: 'stop-end-left', hatchPlan: [] });
    const rr = groundFootX({ ...base, ladder: 'stop-end-right', hatchPlan: [] });
    const f = groundFootX({ ...base, ladder: 'front-left', hatchPlan: [] });
    expect(l.foot).not.toBeCloseTo(f.foot, 0);
    expect(rr.foot - rr.right).toBeGreaterThan(0);
    expect(l.left - l.foot).toBeGreaterThan(0);
    expect(Math.abs(rr.foot - rr.right - (l.left - l.foot))).toBeLessThan(10);
  });

  it('a through-the-lift ladder has a hatch, no halo and no gate', () => {
    const { els } = groundFootX({ ...base, ladder: 'internal', hatchPlan: [] });
    expect(roleEls(els, 'halo')).toHaveLength(0);
    expect(roleEls(els, 'gate')).toHaveLength(0);
  });

  it('an upper-lift ladder set to a stop end leans out from that end at that lift', () => {
    const r = run({ ...base, ladder: 'front-left', hatchPlan: [{ lift: 2, end: 'right', access: 'stop-end' }] });
    const els = buildSketches(r).elevation.elements;
    const post = els.filter((e) => e.role === 'standard').flatMap(xs);
    const right = Math.max(...post);
    const ladderEls = roleEls(els, 'ladder').filter((e): e is Extract<SketchEl, { kind: 'line' }> => e.kind === 'line');
    // some ladder stile ends beyond the right-hand end of the scaffold
    expect(Math.max(...ladderEls.flatMap(xs))).toBeGreaterThan(right);
    expect(els.some((e) => e.role === 'tag' && e.kind === 'label' && /Ladder gate · right stop end/.test(e.text))).toBe(true);
    void ys;
  });

  it('the plan view shows a stop-end ladder out past the end, and a front ladder on the face', () => {
    const planFor = (ladder: 'front-left' | 'stop-end-left' | 'stop-end-right') => {
      const r = run({ ...base, ladder, hatchPlan: [] });
      return buildSketches(r).plan.elements;
    };
    const stdX = (els: SketchEl[]) => els.filter((e) => e.role === 'standard').flatMap(xs);
    const sl = planFor('stop-end-left');
    const rect = roleEls(sl, 'halo').find((e) => e.kind === 'rect') as Extract<SketchEl, { kind: 'rect' }>;
    expect(rect).toBeDefined();
    expect(rect.x + rect.w).toBeLessThanOrEqual(Math.min(...stdX(sl)) + 3);
    const sr = planFor('stop-end-right');
    const rectR = roleEls(sr, 'halo').find((e) => e.kind === 'rect') as Extract<SketchEl, { kind: 'rect' }>;
    expect(rectR.x).toBeGreaterThanOrEqual(Math.max(...stdX(sr)) - 3);
    const fl = planFor('front-left');
    expect(roleEls(fl, 'halo').some((e) => e.kind === 'polyline')).toBe(true);
    expect(roleEls(fl, 'halo').some((e) => e.kind === 'rect')).toBe(false);
  });

  it('sketch counts still match the engine for stop-end ladders', () => {
    for (const ladder of ['stop-end-left', 'stop-end-right'] as const) {
      const r = run({ ...base, ladder, hatchPlan: [{ lift: 2, end: ladder === 'stop-end-left' ? 'right' : 'left', access: 'stop-end' }] });
      const s = buildSketches(r);
      const e = engineSketchCounts(r);
      expect(s.elevation.counts.ladders).toBe(e.elevation.ladders);
      expect(s.elevation.counts.gates).toBe(e.elevation.gates);
      expect(s.plan.counts.gates).toBe(e.plan.gates);
    }
  });
});
