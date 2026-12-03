/**
 * Owner t120 (3 Dec 2026): at a foot (~300mm) gap, tie tubes are 6ft off the ledgers
 * and 7ft off the uprights (6.5 would reach off the uprights; 7ft is the stock). Not 8ft.
 * 7ft is in the tie-tube stock only.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULTS, ftToMm, shortestStock } from '../src/engine';
import { ofRole, run, sizes, ft } from './helpers';

const reach = (gapMm: number, uprights = false, outside = 4, inside = 2) =>
  DEFAULTS.transomProjectionMm
  + (outside * DEFAULTS.boardWidthMm + DEFAULTS.rowSpacingClearanceMm)
  + inside * DEFAULTS.boardWidthMm
  + gapMm
  + (uprights ? DEFAULTS.tieUprightExtraMm : 0);

describe('tie tubes: 6ft off the ledgers, 7ft off the uprights at a foot gap (owner t120)', () => {
  it('7ft is in the tie-tube stock, not the general tube list', () => {
    expect(DEFAULTS.tubeStockFt).not.toContain(7);
    expect(DEFAULTS.tieTubeStockFt).toContain(7);
    expect(shortestStock(ftToMm(6) + 1, DEFAULTS.tubeStockFt)).toBe(8);
    expect(shortestStock(ftToMm(6) + 1, DEFAULTS.tieTubeStockFt)).toBe(7);
  });

  it('a 300mm gap, 4+2, ties off the ledgers: 6ft, not 7 or 8', () => {
    const r = run({ lengthMm: ft(26), lifts: 6, boardedLifts: [1, 2, 3, 4, 5, 6], insideGapMm: 300, ties: 12, tieFixing: 'ledgers' });
    const ties = ofRole(r, 'tie-tube');
    expect(ties).toHaveLength(12);
    expect(sizes(ties)).toEqual({ 6: 12 });
    for (const t of ties) {
      expect(t.requiredMm).toBeCloseTo(reach(300), 5);
      expect(t.requiredMm!).toBeLessThanOrEqual(ftToMm(6) + 0.5);
      expect(t.stockFt).toBe(6);
      expect(t.reason).toMatch(/off the ledgers/);
      expect(t.reason).toMatch(/300mm to the wall/);
    }
    // two doubles per tie, fixed to the ledgers
    const doubles = r.components.filter((c) => c.role === 'double' && c.ruleId === 'T2-anchor-tie');
    expect(doubles).toHaveLength(24);
    expect(doubles.every((d) => /ledger/.test(d.reason!))).toBe(true);
    expect(r.gearList.some((l) => l.item === '7ft tube')).toBe(false);
  });

  it('a 300mm gap, 4+2, ties off the uprights: 7ft, not 6 or 8', () => {
    const r = run({ lengthMm: ft(26), lifts: 6, boardedLifts: [1, 2, 3, 4, 5, 6], insideGapMm: 300, ties: 12, tieFixing: 'uprights' });
    const ties = ofRole(r, 'tie-tube');
    expect(ties).toHaveLength(12);
    expect(sizes(ties)).toEqual({ 7: 12 });
    for (const t of ties) {
      expect(t.requiredMm).toBeCloseTo(reach(300, true), 5);
      expect(t.requiredMm!).toBeGreaterThan(ftToMm(6));
      expect(t.requiredMm!).toBeLessThanOrEqual(ftToMm(7) + 0.5);
      expect(t.stockFt).toBe(7);
      expect(t.reason).toMatch(/off the uprights/);
      expect(t.reason).toMatch(/300mm to the wall/);
    }
    const doubles = r.components.filter((c) => c.role === 'double' && c.ruleId === 'T2-anchor-tie');
    expect(doubles).toHaveLength(24);
    expect(doubles.every((d) => /standard \(off the upright\)/.test(d.reason!))).toBe(true);
    expect(r.gearList.some((l) => l.item === '7ft tube' && l.qty === 12)).toBe(true);
    expect(r.components.filter((c) => c.kind === 'tube' && c.stockFt === 7 && c.role !== 'tie-tube')).toHaveLength(0);
  });

  it('defaults to off the ledgers when tieFixing is omitted', () => {
    const r = run({ lengthMm: ft(26), lifts: 3, boardedLifts: [1, 2, 3], insideGapMm: 300, ties: 4 });
    expect(sizes(ofRole(r, 'tie-tube'))).toEqual({ 6: 4 });
  });

  it('never undersizes: stock reaches the required length', () => {
    for (const fixing of ['ledgers', 'uprights'] as const) {
      const r = run({ lengthMm: ft(26), lifts: 3, boardedLifts: [1, 2, 3], insideGapMm: 300, ties: 4, tieFixing: fixing });
      for (const t of ofRole(r, 'tie-tube')) {
        expect(ftToMm(t.stockFt!)).toBeGreaterThanOrEqual(t.requiredMm! - 0.5);
      }
    }
  });
});
