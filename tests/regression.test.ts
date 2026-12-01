/**
 * Regression tests from the owner's confirmed worked examples (handover spec).
 * Each assertion quotes the spec section it comes from. Quantities are the owner's,
 * the engine must reach them from the rules; nothing here is fed back into the engine.
 */
import { describe, expect, it } from 'vitest';
import { ft, ofRole, run, runFt, runs, sizes, standardColumns } from './helpers';

describe('26ft independent, one boarded lift (§6, §8, §12, §14, §22)', () => {
  const r = run({ lengthMm: ft(26), lifts: 1, boardedLifts: [1], ladder: 'front-left' });
  const std = ofRole(r, 'standard');

  it('has 4 bays and 5 pairs of standards, 10 standards altogether', () => {
    expect(r.geometry!.bays).toHaveLength(4);
    expect(r.geometry!.pairX).toHaveLength(5);
    expect(std).toHaveLength(10);
  });
  it('uses five 13ft outside standards', () => {
    expect(sizes(std.filter((c) => c.position.row === 'outside'))).toEqual({ 13: 5 });
  });
  it('uses two 13ft inside stop-end standards and three 10ft intermediate inside standards', () => {
    const inside = std.filter((c) => c.position.row === 'inside');
    const ends = inside.filter((c) => c.position.pair === 1 || c.position.pair === 5);
    const mids = inside.filter((c) => c.position.pair !== 1 && c.position.pair !== 5);
    expect(sizes(ends)).toEqual({ 13: 2 });
    expect(sizes(mids)).toEqual({ 10: 3 });
  });
  it('needs 3.3m for full-height positions and does not use 16ft or 21ft standards on one lift (§6)', () => {
    expect(r.geometry!.fullHeightRequiredMm).toBe(3300);
    expect(std.some((c) => c.stockFt! >= 16)).toBe(false);
  });
  it('keeps the inside stop-end standards full height when the ladder is at a stop end (§6, §13, §22)', () => {
    for (const ladder of ['stop-end-left', 'stop-end-right'] as const) {
      const s = run({ lengthMm: ft(26), ladder });
      const ends = ofRole(s, 'standard').filter((c) => c.position.row === 'inside' && (c.position.pair === 1 || c.position.pair === 5));
      expect(sizes(ends)).toEqual({ 13: 2 });
    }
  });
  it('makes every longitudinal ledger run from a 21ft and a 5ft tube (§8, §22)', () => {
    const ledgerRuns = runs(r, 'ledger');
    expect(ledgerRuns).toHaveLength(4); // inside + outside at kicker and lift 1
    for (const lr of ledgerRuns) expect(runFt(lr)).toEqual([21, 5]);
  });
  it('makes the front handrail with a 3ft ladder opening from 13ft + 10ft, not 21ft + something (§12, §22)', () => {
    for (const role of ['handrail', 'intermediate-handrail']) {
      const rr = runs(r, role);
      expect(rr).toHaveLength(1);
      expect(runFt(rr[0])).toEqual([13, 10]);
    }
  });
  it('uses two 13ft boards per full longitudinal board position (§14 proposed arrangement)', () => {
    const boards = ofRole(r, 'platform-board', 1);
    expect(boards).toHaveLength(12);
    expect(sizes(boards)).toEqual({ 13: 12 });
  });
  it('counts one base plate and one sole board per standard (§7)', () => {
    expect(ofRole(r, 'base-plate')).toHaveLength(10);
    expect(ofRole(r, 'sole-board')).toHaveLength(10);
  });
  it('never counts temporary kicker boards (§7)', () => {
    expect(r.components.some((c) => c.kind === 'board' && c.position.lift === 0)).toBe(false);
    expect(r.flags.some((f) => /kicker board/i.test(f.message))).toBe(false);
  });
  it('uses 5ft structural transoms for 38in rows with two inside boards (§9)', () => {
    expect(sizes(ofRole(r, 'structural-transom'))).toEqual({ 5: 10 });
  });
});

describe('13ft independent, three boarded lifts (§20)', () => {
  const r = run({ lengthMm: ft(13), lifts: 3, boardedLifts: [1, 2, 3], ladder: 'front-left' });
  const starters = ofRole(r, 'standard').filter((c) => c.position.zMm === 0);

  it('has 2 bays and 6 standards, three inside and three outside', () => {
    expect(r.geometry!.bays).toHaveLength(2);
    expect(starters).toHaveLength(6);
    expect(starters.filter((c) => c.position.row === 'inside')).toHaveLength(3);
  });
  it('starts with three 16ft and three 10ft starters (staggered)', () => {
    expect(sizes(starters)).toEqual({ 16: 3, 10: 3 });
  });
  it('kicker: 6 base plates, 6 sole boards, two 13ft kicker ledgers, three 5ft transoms', () => {
    expect(ofRole(r, 'base-plate')).toHaveLength(6);
    expect(ofRole(r, 'sole-board')).toHaveLength(6);
    expect(sizes(ofRole(r, 'ledger', 0))).toEqual({ 13: 2 });
    expect(sizes(ofRole(r, 'structural-transom', 0))).toEqual({ 5: 3 });
  });
  it('kicker: two 13ft longitudinal boxed handrail tubes and two 5ft stop-end handrail tubes', () => {
    expect(sizes(ofRole(r, 'boxed-handrail', 0))).toEqual({ 13: 2 });
    expect(sizes(ofRole(r, 'stop-end-boxed-handrail', 0))).toEqual({ 5: 2 });
  });
  it('each boarded lift: two 13ft ledgers, three 5ft structural transoms, five 5ft board-support transoms', () => {
    for (const lift of [1, 2, 3]) {
      expect(sizes(ofRole(r, 'ledger', lift))).toEqual({ 13: 2 });
      expect(sizes(ofRole(r, 'structural-transom', lift))).toEqual({ 5: 3 });
      expect(sizes(ofRole(r, 'board-transom', lift))).toEqual({ 5: 5 });
    }
  });
  it('first lift with front entrance: six 13ft boards, one 10ft toe board, two 5ft stop-end toe boards', () => {
    expect(sizes(ofRole(r, 'platform-board', 1))).toEqual({ 13: 6 });
    expect(ofRole(r, 'hatch-board', 1)).toHaveLength(0);
    expect(sizes(ofRole(r, 'toe-board', 1))).toEqual({ 10: 1 });
    expect(sizes(ofRole(r, 'stop-end-toe-board', 1))).toEqual({ 5: 2 });
  });
  it('first lift: two 10ft front handrail tubes, ladder gate, 8ft ladder-support tube, stop-end handrails and dropper', () => {
    expect(sizes([...ofRole(r, 'handrail', 1), ...ofRole(r, 'intermediate-handrail', 1)])).toEqual({ 10: 2 });
    expect(ofRole(r, 'ladder-gate')).toHaveLength(1);
    expect(ofRole(r, 'ladder-gate')[0].position.lift).toBe(1);
    expect(sizes(ofRole(r, 'ladder-support-tube'))).toEqual({ 8: 1 });
    expect(ofRole(r, 'stop-end-handrail', 1).length + ofRole(r, 'stop-end-intermediate-handrail', 1).length).toBe(4);
    expect(ofRole(r, 'dropper', 1).length).toBeGreaterThanOrEqual(1);
  });
  it('second and third lifts: four 13ft boards, two 10ft hatch boards, one 13ft toe board, two 5ft stop-end toe boards, one BRC', () => {
    for (const lift of [2, 3]) {
      expect(sizes(ofRole(r, 'platform-board', lift))).toEqual({ 13: 4 });
      expect(sizes(ofRole(r, 'hatch-board', lift))).toEqual({ 10: 2 });
      expect(sizes(ofRole(r, 'toe-board', lift))).toEqual({ 13: 1 });
      expect(sizes(ofRole(r, 'stop-end-toe-board', lift))).toEqual({ 5: 2 });
      expect(ofRole(r, 'brc', lift)).toHaveLength(1);
      expect(ofRole(r, 'dropper', lift).length).toBeGreaterThanOrEqual(1);
    }
  });
  it('alternates hatch positions between ends', () => {
    expect(ofRole(r, 'hatch-board', 2)[0].position.end).not.toBe(ofRole(r, 'hatch-board', 3)[0].position.end);
  });
  it('totals 16 × 13ft, 5 × 10ft and 6 × 5ft permanent boards, no temporary kicker boards', () => {
    const boards = r.components.filter((c) => c.kind === 'board');
    expect(sizes(boards)).toEqual({ 13: 16, 10: 5, 5: 6 });
  });
});

describe('8ft independent, one bay, three boarded lifts (§19)', () => {
  // One bay over 8ft needs a 2.4m maximum bay, so this example is run at light duty (see QUESTIONS.md Q2).
  const r = run({ lengthMm: ft(8), duty: 'light', lifts: 3, boardedLifts: [1, 2, 3], ladder: 'front-left' });
  const starters = ofRole(r, 'standard').filter((c) => c.position.zMm === 0);

  it('has one bay and four standards (two inside, two outside)', () => {
    expect(r.geometry!.bays).toHaveLength(1);
    expect(starters).toHaveLength(4);
    expect(starters.filter((c) => c.position.row === 'inside')).toHaveLength(2);
  });
  it('starts with two 10ft and two 16ft starters', () => {
    expect(sizes(starters)).toEqual({ 10: 2, 16: 2 });
  });
  it('kicker: four base plates, four sole boards, two 8ft kicker ledgers, two 5ft transoms', () => {
    expect(ofRole(r, 'base-plate')).toHaveLength(4);
    expect(ofRole(r, 'sole-board')).toHaveLength(4);
    expect(sizes(ofRole(r, 'ledger', 0))).toEqual({ 8: 2 });
    expect(sizes(ofRole(r, 'structural-transom', 0))).toEqual({ 5: 2 });
  });
  it('first boarded lift: six 8ft boards, one 5ft outside toe board leaving the entrance, two 5ft stop-end toe boards', () => {
    expect(sizes(ofRole(r, 'platform-board', 1))).toEqual({ 8: 6 });
    expect(sizes(ofRole(r, 'toe-board', 1))).toEqual({ 5: 1 });
    expect(sizes(ofRole(r, 'stop-end-toe-board', 1))).toEqual({ 5: 2 });
  });
  it('second and third lifts: four 8ft boards, two 5ft hatch boards, one 8ft toe board, two 5ft stop-end toe boards, one BRC', () => {
    for (const lift of [2, 3]) {
      expect(sizes(ofRole(r, 'platform-board', lift))).toEqual({ 8: 4 });
      expect(sizes(ofRole(r, 'hatch-board', lift))).toEqual({ 5: 2 });
      expect(sizes(ofRole(r, 'toe-board', lift))).toEqual({ 8: 1 });
      expect(sizes(ofRole(r, 'stop-end-toe-board', lift))).toEqual({ 5: 2 });
      expect(ofRole(r, 'brc', lift)).toHaveLength(1);
    }
    expect(ofRole(r, 'hatch-board', 2)[0].position.end).not.toBe(ofRole(r, 'hatch-board', 3)[0].position.end);
  });
});

describe('16ft independent, three boarded lifts (§21, owner says verify before treating as definitive)', () => {
  const r = run({ lengthMm: ft(16), lifts: 3, boardedLifts: [1, 2, 3], ladder: 'front-left' });
  it('has three bays, four pairs, eight standards', () => {
    expect(r.geometry!.bays).toHaveLength(3);
    expect(r.geometry!.pairX).toHaveLength(4);
    expect(ofRole(r, 'standard').filter((c) => c.position.zMm === 0)).toHaveLength(8);
  });
  it('first lift: twelve 8ft boards, one 13ft outside toe board, two 5ft stop-end toe boards', () => {
    expect(sizes(ofRole(r, 'platform-board', 1))).toEqual({ 8: 12 });
    expect(sizes(ofRole(r, 'toe-board', 1))).toEqual({ 13: 1 });
    expect(sizes(ofRole(r, 'stop-end-toe-board', 1))).toEqual({ 5: 2 });
  });
  it('upper lifts: twelve 8ft boards including the toe board, two 5ft hatch boards, two 5ft stop-end toe boards, one BRC', () => {
    for (const lift of [2, 3]) {
      const eights = [...ofRole(r, 'platform-board', lift), ...ofRole(r, 'toe-board', lift)];
      expect(sizes(eights)).toEqual({ 8: 12 });
      expect(sizes(ofRole(r, 'hatch-board', lift))).toEqual({ 5: 2 });
      expect(sizes(ofRole(r, 'stop-end-toe-board', lift))).toEqual({ 5: 2 });
      expect(ofRole(r, 'brc', lift)).toHaveLength(1);
    }
  });
});

describe('Taught 3-lift standard extensions (§6, §19, §20) — open question Q3', () => {
  /*
   * The taught examples use 16ft+16ft and 10ft+21ft standards (31-32ft). With a 200mm kicker,
   * 2m lifts and 1.1m handrail, three lifts need only 7.3m, so the minimum-stock rule gives
   * 16+8 and 10+16. That mismatch is Q3 in QUESTIONS.md. These tests pin down both facts:
   * the rule as implemented, and that the SAME rule reproduces the taught pattern if the top
   * handrail is at about 9.3m (e.g. taller lifts or a fourth lift). No quantity is hardcoded.
   */
  it('with 2m lifts, full-height positions get the shortest extensions that reach 7.3m', () => {
    const r = run({ lengthMm: ft(8), duty: 'light', lifts: 3, boardedLifts: [1, 2, 3] });
    const cols = [...standardColumns(r).values()].map((c) => c.map((p) => p.stockFt));
    expect(cols.sort()).toEqual([[10, 16], [10, 16], [16, 8], [16, 8]].sort());
  });
  it('with the top handrail at 9.3m the rule reproduces 16+16 and 10+21 (8ft example, all positions full height)', () => {
    const r = run({ lengthMm: ft(8), duty: 'light', lifts: 3, boardedLifts: [1, 2, 3], liftHeightsMm: [2667, 2667, 2666] });
    expect(r.geometry!.fullHeightRequiredMm).toBe(9300);
    const cols = [...standardColumns(r).values()].map((c) => c.map((p) => p.stockFt));
    expect(cols.sort()).toEqual([[10, 21], [10, 21], [16, 16], [16, 16]].sort());
  });
  it('13ft example: full-height positions are 16+16 / 10+21 under the same 9.3m hypothesis', () => {
    const r = run({ lengthMm: ft(13), lifts: 3, boardedLifts: [1, 2, 3], liftHeightsMm: [2667, 2667, 2666] });
    for (const [key, col] of standardColumns(r)) {
      if (key === 'inside|2') continue; // intermediate inside: see Q4
      const s = col.map((p) => p.stockFt);
      expect([[16, 16], [10, 21]]).toContainEqual(s);
    }
  });
});

describe('Ladder to an upper lift past an unboarded first lift (§15)', () => {
  const r = run({ lengthMm: ft(13), lifts: 2, boardedLifts: [2], ladder: 'front-left' });
  it('uses a 6m ladder to the second lift at about 4m', () => {
    expect(r.geometry!.levelsMm[2]).toBe(4200);
    const ladders = ofRole(r, 'ladder');
    expect(ladders).toHaveLength(1);
    expect(ladders[0].stockM).toBe(6);
  });
  it('puts the gate at the landing and no gate, boards or handrails on the bypassed first lift', () => {
    expect(ofRole(r, 'ladder-gate').map((g) => g.position.lift)).toEqual([2]);
    const lift1 = r.components.filter((c) => c.position.lift === 1 && c.kind !== 'fitting');
    expect(new Set(lift1.map((c) => c.role))).toEqual(new Set(['ledger', 'structural-transom', 'ledger-brace', 'sway-brace']));
  });
});

describe('Brace fittings on fully boarded lifts (§11)', () => {
  const r = run({ lengthMm: ft(26), lifts: 3, boardedLifts: [1, 2, 3] });
  const braces = ofRole(r, 'ledger-brace');
  const fittingsOf = (id: string) => r.components.filter((c) => c.kind === 'fitting' && c.connects?.includes(id));
  it('never uses double + double where the lower end sits on a boarded lift', () => {
    const fromBoarded = braces.filter((b) => b.position.lift! >= 2);
    expect(fromBoarded.length).toBeGreaterThan(0);
    for (const b of fromBoarded) {
      const f = fittingsOf(b.id).map((x) => x.role).sort();
      expect(f).toHaveLength(2);
      expect(f).not.toEqual(['double', 'double']);
      expect(f).toContain('swivel');
    }
  });
  it('gives every brace exactly two connection fittings', () => {
    for (const b of [...braces, ...ofRole(r, 'sway-brace')]) expect(fittingsOf(b.id)).toHaveLength(2);
  });
  it('braces pairs 1, 3, 5 (the final pair) in every lift and stops at the top lift, not the top handrail', () => {
    expect([...new Set(braces.map((b) => b.position.pair))].sort()).toEqual([1, 3, 5]);
    expect(Math.max(...braces.map((b) => b.position.lift!))).toBe(3);
    expect(braces).toHaveLength(3 * 3);
  });
});

describe('Hatch boards and BRCs (§16)', () => {
  it('replaces full boards rather than adding to them and uses one BRC per pair', () => {
    const r = run({ lengthMm: ft(26), lifts: 4, boardedLifts: [1, 2, 3, 4] });
    for (const lift of [2, 3, 4]) {
      const slots = ofRole(r, 'platform-board', lift).length + ofRole(r, 'hatch-board', lift).length;
      expect(slots).toBe(6 * 2); // 6 board positions × two 13ft lengths
      expect(ofRole(r, 'hatch-board', lift)).toHaveLength(2);
      expect(ofRole(r, 'brc', lift)).toHaveLength(1);
    }
  });
});
