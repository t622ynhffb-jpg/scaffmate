import { describe, expect, it } from 'vitest';
import { NOMINAL_METRIC_TO_FT, ftToMm, nominalFtForMetric, selectRun, shortestStock, totalMm, DEFAULTS } from '../src/engine';

const T = DEFAULTS.tubeStockFt;
const B = DEFAULTS.boardStockFt;
const tubes = (mm: number, over = 300) => selectRun(mm, T, { maxOverrunMm: over, preference: 'longest-first' }).pieces;
const boards = (mm: number) => selectRun(mm, B, { maxOverrunMm: 300, preference: 'even' }).pieces;

describe('Nominal trade equivalents (§4)', () => {
  it('maps the metric descriptions to the owner’s stock names', () => {
    expect(nominalFtForMetric(6)).toBe(21);
    expect(nominalFtForMetric(5)).toBe(16);
    expect(nominalFtForMetric(4)).toBe(13);
    expect(nominalFtForMetric(3)).toBe(10);
    expect(nominalFtForMetric(2.5)).toBe(8);
    expect(nominalFtForMetric(2)).toBe(8);
    expect(nominalFtForMetric(1.5)).toBe(5);
  });
  it('never lets nominal rounding pick an undersized component: selection uses physical length', () => {
    // these nominal pairs are physically short, so a real requirement of that size must go up a size
    for (const { metricM, ft } of NOMINAL_METRIC_TO_FT) {
      const pick = shortestStock(metricM * 1000, T)!;
      expect(ftToMm(pick)).toBeGreaterThanOrEqual(metricM * 1000 - 0.5);
      if (ftToMm(ft) < metricM * 1000) expect(pick).toBeGreaterThan(ft);
    }
    expect(shortestStock(2500, T)).toBe(10); // not 8ft (2.44m)
    expect(shortestStock(4000, T)).toBe(16); // not 13ft (3.96m)
    expect(shortestStock(3300, T)).toBe(13);
  });
});

describe('Longitudinal tube runs (§8, §12)', () => {
  it('26ft run → 21 + 5', () => expect(tubes(ftToMm(26))).toEqual([21, 5]));
  it('23ft handrail at an opening → 13 + 10, not 21 + an overrun', () => expect(tubes(ftToMm(23), 150)).toEqual([13, 10]));
  it('13ft run → one 13ft', () => expect(tubes(ftToMm(13))).toEqual([13]));
  it('runs always physically reach and stay within the overrun limit where possible', () => {
    for (let mm = 1000; mm <= 80000; mm += 137) {
      const sel = selectRun(mm, T, { maxOverrunMm: 300, preference: 'longest-first' });
      expect(totalMm(sel.pieces)).toBeGreaterThanOrEqual(mm - 0.5);
      if (sel.withinLimit) expect(totalMm(sel.pieces) - mm).toBeLessThanOrEqual(300.5);
    }
  });
});

describe('Board runs (§14)', () => {
  it('13ft → 13', () => expect(boards(ftToMm(13))).toEqual([13]));
  it('16ft → 8 + 8, not 13 + 5', () => expect(boards(ftToMm(16))).toEqual([8, 8]));
  it('26ft → 13 + 13', () => expect(boards(ftToMm(26))).toEqual([13, 13]));
  it('8ft → 8', () => expect(boards(ftToMm(8))).toEqual([8]));
  it('never covers less than the run', () => {
    for (let mm = 900; mm <= 60000; mm += 101) expect(totalMm(boards(mm))).toBeGreaterThanOrEqual(mm - 0.5);
  });
});
