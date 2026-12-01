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

describe('3-lift standards: owner rule 16/10 with the opposite on top (confirmed 1 Dec 2026)', () => {
  /*
   * OWNER RULE CHANGE, not a loosened test. The spec's 3-lift examples used 16+16 / 10+21 and the old
   * tests pinned that (under a 9.3m hypothesis). The owner has since answered: "3 lifts 16 10 16 /
   * 10 16 10 with the opposite on top", i.e. outside starters 16,10,16..., inside 10,16,10..., a 10ft
   * on every 16ft starter and a 16ft on every 10ft. Every standard is 26ft (7.925m) against 7.3m
   * required, joints 6ft (1.83m) apart. The old 16+16 / 10+21 combination is now what the GENERAL
   * rule produces at 4 lifts (9.3m), tested below and flagged as needing the owner's confirmation.
   */
  it('8ft light-duty 3-lift job: every column is 16+10 or 10+16 in a checkerboard', () => {
    const r = run({ lengthMm: ft(8), duty: 'light', lifts: 3, boardedLifts: [1, 2, 3] });
    expect(r.geometry!.fullHeightRequiredMm).toBe(7300);
    const cols = standardColumns(r);
    expect(cols.get('outside|1')!.map((p) => p.stockFt)).toEqual([16, 10]);
    expect(cols.get('inside|1')!.map((p) => p.stockFt)).toEqual([10, 16]);
    expect(cols.get('outside|2')!.map((p) => p.stockFt)).toEqual([10, 16]);
    expect(cols.get('inside|2')!.map((p) => p.stockFt)).toEqual([16, 10]);
    for (const col of cols.values()) expect(col[0].ruleId).toBe('S5-three-lift-pattern');
  });
  it('13ft 3-lift job: all six columns (intermediate inside included) are 26ft, alternating along and across', () => {
    const r = run({ lengthMm: ft(13), lifts: 3, boardedLifts: [1, 2, 3] });
    const cols = standardColumns(r);
    expect(cols.size).toBe(6);
    expect(cols.get('outside|1')!.map((p) => p.stockFt)).toEqual([16, 10]);
    expect(cols.get('outside|2')!.map((p) => p.stockFt)).toEqual([10, 16]);
    expect(cols.get('outside|3')!.map((p) => p.stockFt)).toEqual([16, 10]);
    expect(cols.get('inside|1')!.map((p) => p.stockFt)).toEqual([10, 16]);
    expect(cols.get('inside|2')!.map((p) => p.stockFt)).toEqual([16, 10]);
    expect(cols.get('inside|3')!.map((p) => p.stockFt)).toEqual([10, 16]);
  });
  it('3-lift lifts too tall for 26ft fall back to the general rule with a flag', () => {
    const r = run({ lengthMm: ft(8), duty: 'light', lifts: 3, boardedLifts: [1, 2, 3], liftHeightsMm: [2667, 2667, 2666] });
    expect(r.geometry!.fullHeightRequiredMm).toBe(9300);
    expect(r.flags.some((f) => f.ruleId === 'S5-three-lift-pattern' && f.level === 'warning')).toBe(true);
  });
  it('4 lifts at 2m (9.3m): general rule gives 16+16 / 10+21 (the spec\'s old pattern), flagged for confirmation', () => {
    const r = run({ lengthMm: ft(8), duty: 'light', lifts: 4, boardedLifts: [1, 2, 3, 4] });
    expect(r.geometry!.fullHeightRequiredMm).toBe(9300);
    const cols = [...standardColumns(r).values()].map((c) => c.map((p) => p.stockFt));
    expect(cols.sort()).toEqual([[10, 21], [10, 21], [16, 16], [16, 16]].sort());
    expect(r.flags.some((f) => f.ruleId === 'S5b-stagger-general' && f.questionId === 'Q1')).toBe(true);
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
    // Since the guidance update, unboarded lifts carry a single guardrail (rule H1b, TG20 compliance sheet:
    // "Single guard rails at unboarded lifts"). The spec only forbids an unnecessary GATE here.
    expect(new Set(lift1.map((c) => c.role))).toEqual(new Set(['ledger', 'structural-transom', 'ledger-brace', 'sway-brace', 'handrail', 'stop-end-handrail']));
    expect(lift1.filter((c) => c.role.includes('handrail')).every((c) => c.ruleId === 'H1b-single-guardrail')).toBe(true);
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
  it('braces touching a boarded lift are swivel + swivel (TG20 guidance, within the owner\'s allowed options)', () => {
    for (const b of braces) expect(fittingsOf(b.id).map((x) => x.role).sort()).toEqual(['swivel', 'swivel']);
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

describe('Researched guidance rules', () => {
  it('heavy duty: board-support transoms no more than 0.9m apart', () => {
    const r = run({ lengthMm: ft(26), duty: 'heavy', lifts: 1, boardedLifts: [1] });
    const xs = ofRole(r, 'board-transom', 1).map((c) => c.position.xMm!).sort((a, b) => a - b);
    for (let k = 1; k < xs.length; k++) expect(xs[k] - xs[k - 1]).toBeLessThanOrEqual(900 + 1);
    const g = run({ lengthMm: ft(26), duty: 'general', lifts: 1, boardedLifts: [1] });
    expect(ofRole(r, 'board-transom', 1).length).toBeGreaterThan(ofRole(g, 'board-transom', 1).length);
  });
  it('light duty 8ft with 2 inside boards: keeps the owner\'s 2.4m bay but flags the TG20 conflict', () => {
    const r = run({ lengthMm: ft(8), duty: 'light', lifts: 3, boardedLifts: [1, 2, 3], insideBoards: 2 });
    expect(r.geometry!.bays.length).toBe(1);
    expect(r.flags.some((f) => f.ruleId === 'G2b-light-bay-conditions' && f.level === 'warning')).toBe(true);
  });
  it('estimates tie positions at alternate lifts × ledger-braced pairs when no count is entered', () => {
    const r = run({ lengthMm: ft(26), lifts: 3, boardedLifts: [1, 2, 3] });
    const pairs = new Set(ofRole(r, 'ledger-brace').map((b) => b.position.pair)).size;
    expect(r.gearList.find((l) => l.key === 'equip-tie')?.qty).toBe(2 * pairs); // lifts 1 and 3
  });
  it('flags lifts taller than the compliance-sheet limits', () => {
    const r = run({ lifts: 2, boardedLifts: [1, 2], liftHeightsMm: [2000, 2500] });
    expect(r.flags.some((f) => f.ruleId === 'G7-lift-height-limits')).toBe(true);
  });
  it('flags an inside gap over 225mm (SG4:22 p15)', () => {
    const r = run({ insideGapMm: 300 });
    expect(r.flags.some((f) => f.ruleId === 'H5-access-handrails' && f.level === 'warning' && /225mm/.test(f.message))).toBe(true);
  });
});
