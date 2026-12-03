/**
 * Owner t117 (3 Dec 2026): gear-list corrections on a real job, plus the gap mm/m fix (t116).
 * 1. Braces use the actual diagonal, rounded up to stock, never undersized — 8ft where that is the size that reaches.
 * 2. Tie tubes are sized from the (millimetre) gap plus scaffold width, plus a 100mm wall fitting allowance, never undersized.
 *    A foot (~300mm) gap: 6ft off the ledgers, 7ft off the uprights (owner t120).
 * 3. Ladder-gap (hatch) boards are short boards, never 10ft (13ft − 3ft opening → 5ft + 5ft).
 * 4. Toe-board fixings are wraps, not toe-board clips (2 per toe board).
 */
import { describe, expect, it } from 'vitest';
import { DEFAULTS, calculate, fmtGap, shortBoardRun, shortestStock, ftToMm } from '../src/engine';
import { ofRole, run, sizes, ft } from './helpers';
import { applyReading } from '../src/ui/reader';
import { blankForm, toJobInput } from '../src/ui/form';

const b9Wraps = (r: ReturnType<typeof run>, lift?: number) =>
  r.components.filter((c) => c.role === 'wrap' && c.ruleId === 'B9-toe-board-clips' && (lift === undefined || c.position.lift === lift));

describe('braces: actual diagonal, rounded up, never undersized; 8ft when that is the size that reaches', () => {
  it('ledger braces on a 2m lift, 4-board width, are 8ft (the diagonal plus 100mm each end reaches 8ft, not 10ft)', () => {
    const r = run({ lengthMm: ft(26), lifts: 3, boardedLifts: [1, 2, 3], insideGapMm: 300 });
    const braces = ofRole(r, 'ledger-brace');
    expect(braces.length).toBeGreaterThan(0);
    expect(new Set(braces.map((b) => b.stockFt))).toEqual(new Set([8]));
    for (const b of braces) {
      expect(b.requiredMm!).toBeLessThanOrEqual(ftToMm(8) + 0.5);
      expect(b.stockFt!).toBe(shortestStock(b.requiredMm!, DEFAULTS.tubeStockFt));
      expect(ftToMm(b.stockFt!)).toBeGreaterThanOrEqual(b.requiredMm! - 0.5);
    }
  });
  it('sway braces on a ~2m bay and 2m lift need 10ft: 8ft would be short', () => {
    const r = run({ lengthMm: ft(26), lifts: 3, boardedLifts: [1, 2, 3] });
    const sway = ofRole(r, 'sway-brace');
    expect(sway.length).toBeGreaterThan(0);
    for (const b of sway) {
      expect(ftToMm(8)).toBeLessThan(b.requiredMm! - 0.5);
      expect(b.stockFt!).toBe(10);
      expect(ftToMm(b.stockFt!)).toBeGreaterThanOrEqual(b.requiredMm! - 0.5);
    }
  });
});

describe('tie tubes: gap in millimetres plus scaffold width (owner t120: 6ft off ledgers at a foot gap)', () => {
  const width = (outside = 4, inside = 2) =>
    DEFAULTS.transomProjectionMm + (outside * DEFAULTS.boardWidthMm + DEFAULTS.rowSpacingClearanceMm) + inside * DEFAULTS.boardWidthMm;

  it('a 300mm (1ft) gap produces 6ft tie tubes off the ledgers, and uses 300mm not 300m', () => {
    const r = run({ lengthMm: ft(26), lifts: 6, boardedLifts: [1, 2, 3, 4, 5, 6], insideGapMm: 300, ties: 12 });
    const ties = ofRole(r, 'tie-tube');
    expect(ties).toHaveLength(12);
    expect(sizes(ties)).toEqual({ 6: 12 });
    for (const t of ties) {
      expect(t.requiredMm).toBeCloseTo(width() + 300, 5);
      expect(t.requiredMm).toBeLessThanOrEqual(ftToMm(6) + 0.5);
      expect(t.stockFt).toBe(6);
      expect(t.reason).toMatch(/300mm to the wall/);
      expect(t.reason).toMatch(/off the ledgers/);
      expect(t.reason).not.toMatch(/300m to the wall(?! )/ );
      expect(t.reason).not.toMatch(/0\.3m to the wall/);
    }
    expect(fmtGap(300, 'm')).toBe('300mm');
  });
  it('the assumed gap (when none is entered) still uses millimetres and is rounded up to stock', () => {
    const r = run({ lengthMm: ft(26), lifts: 3, boardedLifts: [1, 2, 3] });
    const t = ofRole(r, 'tie-tube')[0];
    expect(t.requiredMm).toBeCloseTo(width() + DEFAULTS.assumedWallGapMm, 5);
    expect(ftToMm(t.stockFt!)).toBeGreaterThanOrEqual(t.requiredMm! - 0.5);
  });
  it('a gap the drawing reader stored as 300mm (not metres) feeds the tie length', () => {
    const { form } = applyReading(blankForm(), {
      scaffold_type: 'independent', duty: 'general', drawing_unit: 'm',
      length: { value: 8, unit: 'm' }, lifts: 3, kicker_height: { value: 200, unit: 'mm' }, lift_height: { value: 2, unit: 'm' },
      boarded_lifts: [1, 2, 3], outside_boards: 4, inside_boards: 2, ground_ladder: 'front-left',
      gap_from_structure: { value: 300, unit: 'mm' },
    });
    expect(form.insideGapMm).toBe('300');
    const j = toJobInput(form);
    expect(j.input!.insideGapMm).toBe(300);
    const r = calculate(j.input!);
    expect(r.ok).toBe(true);
    const t = ofRole(r as ReturnType<typeof run>, 'tie-tube')[0];
    expect(t.stockFt).toBe(6);
    expect(t.requiredMm).toBeCloseTo(width() + 300, 5);
  });
});

describe('ladder-gap boards are short boards, never 10ft', () => {
  it('shortBoardRun covers 10ft with 5+5, never a 10ft board', () => {
    expect(shortBoardRun(ftToMm(10), DEFAULTS.boardStockFt, DEFAULTS.maxTubeOverrunMm)).toEqual([5, 5]);
    expect(shortBoardRun(ftToMm(5), DEFAULTS.boardStockFt, DEFAULTS.maxTubeOverrunMm)).toEqual([5]);
  });
  it('a 13ft end board at a hatch becomes two 5ft short boards, not a 10ft board', () => {
    const r = run({ lengthMm: ft(26), lifts: 3, boardedLifts: [1, 2, 3], ladder: 'front-left' });
    // landing is lift 1 (front gate, no hatch); lifts 2 and 3 have hatches
    for (const lift of [2, 3]) {
      const hs = ofRole(r, 'hatch-board', lift);
      expect(hs.every((h) => h.stockFt! < 10)).toBe(true);
      expect(sizes(hs)).toEqual({ 5: 4 }); // two positions × 5+5
      expect(r.components.filter((c) => c.role === 'hatch-board' && c.position.lift === lift && c.stockFt === 10)).toHaveLength(0);
      const need = ftToMm(13) - ftToMm(3);
      for (const pos of new Set(hs.map((h) => h.position.boardPos))) {
        const got = hs.filter((h) => h.position.boardPos === pos).reduce((s, b) => s + b.lengthMm!, 0);
        expect(got).toBeGreaterThanOrEqual(need - 0.5);
      }
    }
    expect(ofRole(r, 'hatch-board', 1)).toHaveLength(0);
  });
  it('an 8ft end board still becomes a 5ft short board', () => {
    const r = run({ lengthMm: ft(8), lifts: 2, boardedLifts: [1, 2], ladder: 'front-left' });
    expect(sizes(ofRole(r, 'hatch-board', 2))).toEqual({ 5: 2 });
  });
});

describe('toe-board fixings are wraps, not clips (owner t117)', () => {
  it('2 wraps per toe board, and no toe-board clips on the list', () => {
    const r = run({ lengthMm: ft(26), lifts: 1, boardedLifts: [1], ladder: 'front-left', insideGapMm: 300 });
    const toes = [...ofRole(r, 'toe-board'), ...ofRole(r, 'stop-end-toe-board'), ...ofRole(r, 'ladder-sole-board')];
    expect(toes.length).toBeGreaterThan(0);
    expect(b9Wraps(r)).toHaveLength(toes.length * 2);
    expect(ofRole(r, 'toe-board-clip')).toHaveLength(0);
    expect(r.gearList.some((l) => /Toe-board clip/i.test(l.item))).toBe(false);
    expect(r.gearList.some((l) => /Wraps/i.test(l.item))).toBe(true);
  });
});
