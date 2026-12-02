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
  expect(sketches.elevation.counts.ledgerBraces).toBe(expected.elevation.ledgerBraces);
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
    // Disclaimer lives in the sketches UI chrome (badge + lead), not in the drawing.
    // OWNER: ground ladder on the job, leaning at 1 in 4, foot on a sole board (no side-view inset)
    const jobLadders = s.elevation.elements.filter((e) => e.role === 'ladder' && e.kind === 'line');
    expect(jobLadders.some((e) => e.kind === 'line' && e.x1 !== e.x2)).toBe(true);
    expect(s.elevation.elements.some((e) => e.role === 'sole-board')).toBe(true);
    expect(s.elevation.elements.some((e) => e.kind === 'label' && /side view/i.test(e.text))).toBe(false);
    expect(s.plan.elements.some((e) => e.role === 'sole-board')).toBe(true);
    expect(s.elevation.elements.some((e) => e.role === 'lift-label' && e.kind === 'label' && e.text === 'Lift 1')).toBe(true);
    expect(s.elevation.elements.some((e) => e.role === 'platform' && e.kind === 'line')).toBe(true);
    expect(s.elevation.elements.some((e) => e.role === 'transom' && e.kind === 'circle')).toBe(true);
    expect(s.elevation.elements.some((e) => e.role === 'span')).toBe(true);
    expect(s.elevation.elements.some((e) => e.kind === 'label' && e.text === 'Bay 1')).toBe(true);
    expect(s.elevation.elements.some((e) => e.role === 'tag' && e.kind === 'label' && e.text === 'G')).toBe(true);
    expect(s.elevation.summaries[0]).toMatch(/Lift 1:.*boarded/);
    // OWNER t60: ladder drawn on the job in the access bay
    const posts = s.elevation.elements.filter((e): e is Extract<typeof e, { kind: 'line' }> => e.role === 'standard' && e.kind === 'line');
    const left = Math.min(...posts.map((e) => e.x1));
    const right = Math.max(...posts.map((e) => e.x1));
    const onJob = s.elevation.elements.filter((e): e is Extract<typeof e, { kind: 'line' }> =>
      e.role === 'ladder' && e.kind === 'line' && e.x1 !== e.x2 && Math.min(e.x1, e.x2) < right && Math.max(e.x1, e.x2) > left);
    expect(onJob.length).toBeGreaterThan(0);
    // handrail stops short at the gate opening (does not span the full run)
    const handrails = s.elevation.elements.filter((e): e is Extract<typeof e, { kind: 'line' }> =>
      e.kind === 'line' && (e.role === 'handrail' || e.role === 'intermediate-handrail'));
    expect(handrails.length).toBeGreaterThan(0);
    expect(handrails.every((e) => Math.abs(e.x2 - e.x1) < right - left - 1)).toBe(true);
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
    expect(s.elevation.elements.filter((e) => e.role === 'hatch' && e.kind === 'rect').length).toBe(s.elevation.counts.hatches);
    expect(s.elevation.elements.some((e) => e.role === 'tag' && e.kind === 'label' && e.text === 'H')).toBe(true);
    expect(s.elevation.elements.some((e) => e.role === 'tag' && e.kind === 'label' && e.text === 'G')).toBe(true);
    expect(s.elevation.summaries).toHaveLength(3);
  });

  it('stop-end and internal ladders, and a gap with inside rails, still match engine counts', () => {
    expectCountsMatch({ lengthMm: ft(13), lifts: 1, boardedLifts: [1], ladder: 'stop-end-left' });
    expectCountsMatch({ lengthMm: ft(13), lifts: 3, boardedLifts: [1, 2, 3], ladder: 'internal' });
    expectCountsMatch({ lengthMm: ft(26), lifts: 1, boardedLifts: [1], ladder: 'front-right', insideGapMm: 300 });
    expectCountsMatch({ lengthMm: ft(26), lifts: 2, boardedLifts: [2], ladder: 'none' });
  });

  it('ledger brace marks on the elevation equal the engine ledger-brace count (26ft 3-lift)', () => {
    const r = run({ lengthMm: ft(26), lifts: 3, boardedLifts: [1, 2, 3], ladder: 'front-left' });
    const s = buildSketches(r, { unit: 'ft' });
    const engine = ofRole(r, 'ledger-brace');
    expect(engine.length).toBeGreaterThan(0);
    expect(s.elevation.counts.ledgerBraces).toBe(engine.length);
    expect(s.plan.counts.ledgerBraces).toBe(engine.length);
    expect(engineSketchCounts(r).elevation.ledgerBraces).toBe(engine.length);
    expect(engineSketchCounts(r).plan.ledgerBraces).toBe(engine.length);

    const uniquePairs = [...new Set(engine.map((c) => c.position.pair))].sort((a, b) => (a ?? 0) - (b ?? 0));
    const elevLines = s.elevation.elements.filter((e): e is Extract<typeof e, { kind: 'line' }> =>
      e.role === 'ledger-brace' && e.kind === 'line');
    // One vertical marker per braced pair, spanning every lift the engine braces there.
    expect(elevLines.length).toBe(uniquePairs.length);
    expect(elevLines.every((e) => Math.abs(e.x1 - e.x2) < 0.01)).toBe(true);

    const posts = s.elevation.elements.filter((e): e is Extract<typeof e, { kind: 'line' }> =>
      e.role === 'standard' && e.kind === 'line');
    const postXs = [...new Set(posts.map((e) => e.x1))].sort((a, b) => a - b);
    expect(postXs.length).toBe(r.geometry!.pairX.length);

    const baseY = Math.max(...posts.map((e) => Math.max(e.y1, e.y2)));
    const g = r.geometry!;
    const sx = (postXs[postXs.length - 1] - postXs[0]) / (g.pairX[g.pairX.length - 1] - g.pairX[0]);
    const MARKER_OFF = 5;

    for (const pair of uniquePairs) {
      const atPair = engine.filter((c) => c.position.pair === pair);
      const z0 = Math.min(...atPair.map((c) => g.levelsMm[(c.position.lift ?? 1) - 1]));
      const z1 = Math.max(...atPair.map((c) => g.levelsMm[c.position.lift ?? 1]));
      const expectX = postXs[(pair ?? 1) - 1] + MARKER_OFF;
      const y0 = baseY - z0 * sx;
      const y1 = baseY - z1 * sx;
      const hit = elevLines.some((e) => {
        const lo = Math.max(e.y1, e.y2);
        const hi = Math.min(e.y1, e.y2);
        return Math.abs(e.x1 - expectX) < 1 && Math.abs(lo - y0) < 2 && Math.abs(hi - y1) < 2;
      });
      expect(hit, `ledger brace marker at pair ${pair}`).toBe(true);
    }

    // Every engine brace is covered by the marker on its pair.
    for (const b of engine) {
      const expectX = postXs[(b.position.pair ?? 1) - 1] + MARKER_OFF;
      const y0 = baseY - g.levelsMm[(b.position.lift ?? 1) - 1] * sx;
      const y1 = baseY - g.levelsMm[b.position.lift ?? 1] * sx;
      const covered = elevLines.some((e) => {
        const lo = Math.max(e.y1, e.y2);
        const hi = Math.min(e.y1, e.y2);
        return Math.abs(e.x1 - expectX) < 1 && lo >= y0 - 2 && hi <= y1 + 2;
      });
      expect(covered, `engine brace at pair ${b.position.pair}, lift ${b.position.lift} is on a marker`).toBe(true);
    }

    const planLines = s.plan.elements.filter((e) => e.role === 'ledger-brace' && e.kind === 'line');
    expect(planLines.length).toBe(uniquePairs.length * 2);
  });
});
