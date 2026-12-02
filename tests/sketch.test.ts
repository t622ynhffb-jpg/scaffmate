import { describe, expect, it } from 'vitest';
import { buildSketches, engineSketchCounts } from '../src/engine';
import { standardColumns, ofRole, run, ft } from './helpers';

function expectCountsMatch(over: Parameters<typeof run>[0], opts?: { insideGapMm?: number }) {
  const r = run(over);
  const expected = engineSketchCounts(r);
  const sketches = buildSketches(r, { unit: 'ft', insideGapMm: opts?.insideGapMm ?? over.insideGapMm });
  expect(sketches.elevation.counts.standardPosts).toBe(expected.elevation.standardPosts);
  expect(sketches.elevation.counts.lifts).toBe(expected.elevation.lifts);
  expect(sketches.elevation.counts.bays).toBe(expected.elevation.bays);
  expect(sketches.elevation.counts.ladders).toBe(expected.elevation.ladders);
  expect(sketches.elevation.counts.gates).toBe(expected.elevation.gates);
  expect(sketches.elevation.counts.hatches).toBe(expected.elevation.hatches);
  expect(sketches.elevation.counts.ties).toBe(expected.elevation.ties);
  expect(sketches.elevation.counts.swayBraces).toBe(expected.elevation.swayBraces);
  expect(sketches.plan.counts.standardPosts).toBe(expected.plan.standardPosts);
  expect(sketches.plan.counts.lifts).toBe(expected.plan.lifts);
  expect(sketches.plan.counts.bays).toBe(expected.plan.bays);
  expect(sketches.plan.counts.ladders).toBe(expected.plan.ladders);
  expect(sketches.plan.counts.gates).toBe(expected.plan.gates);
  expect(sketches.plan.counts.hatches).toBe(expected.plan.hatches);
  expect(sketches.plan.counts.ties).toBe(expected.plan.ties);
  expect(sketches.plan.counts.ledgerBraces).toBe(expected.plan.ledgerBraces);
  // outside posts on the elevation = unique outside standard columns
  const cols = standardColumns(r);
  const outside = [...cols.keys()].filter((k) => k.startsWith('outside')).length;
  expect(sketches.elevation.counts.standardPosts).toBe(outside);
  expect(sketches.plan.counts.standardPosts).toBe(cols.size);
  expect(sketches.elevation.counts.ladders).toBe(ofRole(r, 'ladder').length);
  expect(sketches.elevation.counts.lifts).toBe(r.geometry!.levelsMm.length - 1);
}

describe('2D sketches follow the engine', () => {
  it('26ft one boarded lift, front-left ladder: posts, lifts, bays, ladders, gate, ties match', () => {
    expectCountsMatch({ lengthMm: ft(26), lifts: 1, boardedLifts: [1], ladder: 'front-left' });
    const r = run({ lengthMm: ft(26), lifts: 1, boardedLifts: [1], ladder: 'front-left' });
    const s = buildSketches(r, { unit: 'ft' });
    expect(s.elevation.counts.standardPosts).toBe(5);
    expect(s.plan.counts.standardPosts).toBe(10);
    expect(s.elevation.counts.lifts).toBe(1);
    expect(s.elevation.counts.bays).toBe(4);
    expect(s.elevation.counts.ladders).toBe(1);
    expect(s.elevation.counts.gates).toBe(1);
    expect(s.elevation.counts.hatches).toBe(0);
    expect(s.elevation.title).toMatch(/indicative|elevation/i);
    expect(s.plan.title).toMatch(/plan/i);
    expect(s.elevation.elements.some((e) => e.kind === 'label' && e.role === 'disclaimer' && /not a design drawing/i.test(e.text))).toBe(true);
    // OWNER: ground ladder stands outside the face, leaning (not a vertical ladder in the bay)
    const insetLadders = s.elevation.elements.filter((e) => e.role === 'ladder' && e.kind === 'line');
    expect(insetLadders.some((e) => e.kind === 'line' && e.x1 !== e.x2)).toBe(true);
    expect(s.elevation.elements.some((e) => e.role === 'sole-board')).toBe(true);
    expect(s.elevation.elements.some((e) => e.kind === 'label' && /side view/i.test(e.text))).toBe(true);
    expect(s.plan.elements.some((e) => e.role === 'sole-board')).toBe(true);
  });

  it('26ft three boarded lifts: hatch and ladder counts match the engine', () => {
    expectCountsMatch({ lengthMm: ft(26), lifts: 3, boardedLifts: [1, 2, 3], ladder: 'front-left' });
    const r = run({ lengthMm: ft(26), lifts: 3, boardedLifts: [1, 2, 3], ladder: 'front-left' });
    const s = buildSketches(r, { unit: 'ft' });
    expect(s.elevation.counts.lifts).toBe(3);
    expect(s.elevation.counts.ladders).toBe(ofRole(r, 'ladder').length);
    expect(s.elevation.counts.hatches).toBe(ofRole(r, 'ladder-hatch').length);
    expect(s.elevation.counts.hatches).toBeGreaterThan(0);
    expect(s.plan.elements.filter((e) => e.role === 'hatch' && e.kind === 'rect').length).toBe(s.plan.counts.hatches);
  });

  it('stop-end and internal ladders, and a gap with inside rails, still match engine counts', () => {
    expectCountsMatch({ lengthMm: ft(13), lifts: 1, boardedLifts: [1], ladder: 'stop-end-left' });
    expectCountsMatch({ lengthMm: ft(13), lifts: 3, boardedLifts: [1, 2, 3], ladder: 'internal' });
    expectCountsMatch({ lengthMm: ft(26), lifts: 1, boardedLifts: [1], ladder: 'front-right', insideGapMm: 300 });
    expectCountsMatch({ lengthMm: ft(26), lifts: 2, boardedLifts: [2], ladder: 'none' });
  });
});
