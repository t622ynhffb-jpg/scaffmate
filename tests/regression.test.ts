/**
 * Regression tests from the owner's confirmed worked examples (handover spec).
 * Each assertion quotes the spec section it comes from. Quantities are the owner's,
 * the engine must reach them from the rules; nothing here is fed back into the engine.
 */
import { RULE_BY_ID, orderRoundUp, skipsOrderRoundUp } from '../src/engine';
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
    // OWNER RULE CHANGE (t14): ties have their own structural transom, so the lift transoms all stay 5ft (spec value restored).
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
  it('second and third lifts: four 13ft boards, four 5ft hatch boards (two positions), one 13ft toe board, two 5ft stop-end toe boards, BRCs', () => {
    for (const lift of [2, 3]) {
      expect(sizes(ofRole(r, 'platform-board', lift))).toEqual({ 13: 4 });
      expect(sizes(ofRole(r, 'hatch-board', lift))).toEqual({ 5: 4 }); // 13ft − 3ft opening = 10ft → two 5ft short boards, two positions (owner t117)
      expect(sizes(ofRole(r, 'toe-board', lift))).toEqual({ 13: 1 });
      expect(sizes(ofRole(r, 'stop-end-toe-board', lift))).toEqual({ 5: 2 });
      expect(ofRole(r, 'brc', lift)).toHaveLength(2); // four 5ft hatch boards, 1 BRC per 2 short boards (B8)
      expect(ofRole(r, 'dropper', lift).length).toBeGreaterThanOrEqual(1);
    }
  });
  it('alternates hatch positions between ends', () => {
    expect(ofRole(r, 'hatch-board', 2)[0].position.end).not.toBe(ofRole(r, 'hatch-board', 3)[0].position.end);
  });
  it('totals 16 × 13ft, 1 × 10ft and 14 × 5ft permanent boards, no temporary kicker boards', () => {
    const boards = r.components.filter((c) => c.kind === 'board');
    expect(sizes(boards)).toEqual({ 13: 16, 10: 1, 5: 14 }); // hatch 13→5+5 (t117), remaining 10ft is a toe/other board
  });
});

describe('8ft independent, three boarded lifts (§19) — bays changed by owner rule (1 Dec 2026)', () => {
  /*
   * OWNER RULE CHANGE, not a loosened test. The spec's §19 example has one 2.4m bay and four
   * standards at light duty with TWO inside boards. The owner has since confirmed (Q3) that 2.4m
   * bays drop to 2.0m when the TG20 conditions fail (more than one inside board), so this job now
   * has two equal bays and six standards. Boards, toe boards and hatches are unchanged.
   */
  const r = run({ lengthMm: ft(8), duty: 'light', lifts: 3, boardedLifts: [1, 2, 3], ladder: 'front-left' });
  const starters = ofRole(r, 'standard').filter((c) => c.position.zMm === 0);

  it('two equal 2.0m-max bays and six standards (three inside, three outside)', () => {
    expect(r.geometry!.maxBayMm).toBe(2000);
    expect(r.geometry!.bays).toHaveLength(2);
    expect(r.geometry!.bays[0]).toBeCloseTo(r.geometry!.bays[1], 6);
    expect(starters).toHaveLength(6);
    expect(starters.filter((c) => c.position.row === 'inside')).toHaveLength(3);
  });
  it('starters follow the 16/10 checkerboard: three 16ft and three 10ft', () => {
    expect(sizes(starters)).toEqual({ 10: 3, 16: 3 });
  });
  it('kicker: six base plates, six sole boards, two 8ft kicker ledgers, three 5ft transoms', () => {
    expect(ofRole(r, 'base-plate')).toHaveLength(6);
    expect(ofRole(r, 'sole-board')).toHaveLength(6);
    expect(sizes(ofRole(r, 'ledger', 0))).toEqual({ 8: 2 });
    expect(sizes(ofRole(r, 'structural-transom', 0))).toEqual({ 5: 3 });
  });
  it('with one inside board the 2.4m bay still applies: one bay, four standards (spec layout)', () => {
    const one = run({ lengthMm: ft(8), duty: 'light', lifts: 3, boardedLifts: [1, 2, 3], ladder: 'front-left', insideBoards: 1 });
    expect(one.geometry!.bays).toHaveLength(1);
    expect(ofRole(one, 'standard').filter((c) => c.position.zMm === 0)).toHaveLength(4);
  });
  it('first boarded lift: six 8ft boards, one 5ft outside toe board leaving the entrance, two 5ft stop-end toe boards', () => {
    expect(sizes(ofRole(r, 'platform-board', 1))).toEqual({ 8: 6 });
    expect(sizes(ofRole(r, 'toe-board', 1))).toEqual({ 5: 1 });
    expect(sizes(ofRole(r, 'stop-end-toe-board', 1))).toEqual({ 5: 2 });
  });
  it('second and third lifts: four 8ft boards, two 5ft hatch boards, one 8ft toe board, two 5ft stop-end toe boards, BRCs', () => {
    for (const lift of [2, 3]) {
      expect(sizes(ofRole(r, 'platform-board', lift))).toEqual({ 8: 4 });
      expect(sizes(ofRole(r, 'hatch-board', lift))).toEqual({ 5: 2 });
      expect(sizes(ofRole(r, 'toe-board', lift))).toEqual({ 8: 1 });
      expect(sizes(ofRole(r, 'stop-end-toe-board', lift))).toEqual({ 5: 2 });
      // OWNER RULE CHANGE (1 Dec 2026): 1 BRC per 2 boards shorter than 13ft: 4 × 8ft + 2 × 5ft hatch = 6 → 3
      expect(ofRole(r, 'brc', lift)).toHaveLength(3);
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
  it('upper lifts: twelve 8ft boards including the toe board, two 5ft hatch boards, two 5ft stop-end toe boards, BRCs', () => {
    for (const lift of [2, 3]) {
      const eights = [...ofRole(r, 'platform-board', lift), ...ofRole(r, 'toe-board', lift)];
      expect(sizes(eights)).toEqual({ 8: 12 });
      expect(sizes(ofRole(r, 'hatch-board', lift))).toEqual({ 5: 2 });
      expect(sizes(ofRole(r, 'stop-end-toe-board', lift))).toEqual({ 5: 2 });
      // OWNER RULE CHANGE (1 Dec 2026): 1 BRC per 2 boards shorter than 13ft: 10 × 8ft platform + 2 × 5ft hatch = 12 → 6
      expect(ofRole(r, 'brc', lift)).toHaveLength(6);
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
  it('4 lifts at 2m (9.3m): general rule gives 16+16 / 10+21 in the checkerboard (owner-confirmed 1 Dec 2026)', () => {
    // 8ft light duty with 2 inside boards now has 2 bays (owner Q3 answer), so 6 columns.
    const r = run({ lengthMm: ft(8), duty: 'light', lifts: 4, boardedLifts: [1, 2, 3, 4] });
    expect(r.geometry!.fullHeightRequiredMm).toBe(9300);
    for (const [key, col] of standardColumns(r)) {
      const [row, pairS] = key.split('|');
      const a = (Number(pairS) - 1 + (row === 'inside' ? 1 : 0)) % 2 === 0;
      if (key === 'inside|2') {
        // intermediate inside standard stops 0.5m above the top boarded lift (owner Q2): 8.7m → 16 + 13
        expect(col.map((p) => p.stockFt)).toEqual([16, 13]);
        continue;
      }
      expect(col.map((p) => p.stockFt)).toEqual(a ? [16, 16] : [10, 21]);
      expect(col[0].ruleId).toBe('S5b-stagger-general');
    }
    expect(RULE_BY_ID['S5b-stagger-general'].status).toBe('confirmed');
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
    // Anchor ties (T1/T2, owner) also land at lift 1 on this job, each with its own structural transom (tie-tube, owner t14).
    expect(new Set(lift1.map((c) => c.role))).toEqual(new Set(['ledger', 'structural-transom', 'ledger-brace', 'sway-brace', 'handrail', 'stop-end-handrail', 'tie', 'tie-tube']));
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
      const hatchSegs = new Set(ofRole(r, 'hatch-board', lift).map((h) => `${h.position.boardPos}|${h.position.xMm}`)).size;
      expect(ofRole(r, 'platform-board', lift).length + hatchSegs).toBe(6 * 2); // 6 board positions × two 13ft lengths
      expect(new Set(ofRole(r, 'hatch-board', lift).map((h) => h.position.boardPos)).size).toBe(2);
      expect(ofRole(r, 'hatch-board', lift).every((h) => h.stockFt! < 10)).toBe(true);
      const short = [...ofRole(r, 'platform-board', lift), ...ofRole(r, 'hatch-board', lift)].filter((b) => b.stockFt! < 13).length;
      expect(ofRole(r, 'brc', lift)).toHaveLength(Math.ceil(short / 2));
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
  it('light duty: 2.4m bays drop to 2.0m with 2 inside boards, over 10m, or sheeted (owner-confirmed Q3)', () => {
    const base = { lengthMm: ft(16), duty: 'light' as const, lifts: 3, boardedLifts: [1, 2, 3] };
    expect(run({ ...base, insideBoards: 1 }).geometry!.maxBayMm).toBe(2400);
    expect(run({ ...base, insideBoards: 2 }).geometry!.maxBayMm).toBe(2000);
    expect(run({ ...base, insideBoards: 1, sheeted: true }).geometry!.maxBayMm).toBe(2000);
    expect(run({ ...base, insideBoards: 1, lifts: 5, boardedLifts: [1, 2, 3, 4, 5] }).geometry!.maxBayMm).toBe(2000);
    expect(run({ ...base, insideBoards: 2, maxBayMm: 2400 }).geometry!.maxBayMm).toBe(2400);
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
  it('inside guardrails when the gap is over 225mm: off the stop ends by default (owner Q6/Q11)', () => {
    const r = run({ lengthMm: ft(26), lifts: 1, boardedLifts: [1], insideGapMm: 300 });
    expect(ofRole(r, 'inside-handrail', 1).length).toBeGreaterThan(0);
    expect(ofRole(r, 'inside-intermediate-handrail', 1).length).toBeGreaterThan(0);
    const fixes = r.components.filter((c) => c.kind === 'fitting' && c.ruleId === 'H5-inside-guardrail');
    expect(fixes).toHaveLength(4); // 2 rails × 2 stop ends
    expect(run({ lengthMm: ft(26), lifts: 1, boardedLifts: [1], insideGapMm: 200 }).components.some((c) => c.ruleId === 'H5-inside-guardrail')).toBe(false);
  });
  it('based-out inside guardrails fix to every inside standard, which then go full height', () => {
    const r = run({ lengthMm: ft(26), lifts: 1, boardedLifts: [1], insideBoards: 0, insideGapMm: 300 });
    const fixes = r.components.filter((c) => c.kind === 'fitting' && c.ruleId === 'H5-inside-guardrail');
    expect(fixes).toHaveLength(2 * r.geometry!.pairX.length);
    for (const col of standardColumns(r).values()) expect(col.reduce((t, p) => t + p.lengthMm!, 0)).toBeGreaterThanOrEqual(r.geometry!.fullHeightRequiredMm);
  });
  it('unboarded lifts get a single inside guardrail on the inside standards when the gap is over 225mm', () => {
    const r = run({ lengthMm: ft(13), lifts: 2, boardedLifts: [2], insideGapMm: 300 });
    expect(ofRole(r, 'inside-handrail', 1).length).toBeGreaterThan(0);
    expect(ofRole(r, 'inside-intermediate-handrail', 1)).toHaveLength(0);
  });
  it('ladder halo at the front landing: 6 tubes (2 front, 4 butt returns) and 8 doubles; none at hatches', () => {
    const r = run({ lengthMm: ft(13), lifts: 3, boardedLifts: [1, 2, 3], ladder: 'front-left' });
    const halo = ofRole(r, 'halo-rail');
    expect(halo).toHaveLength(6);
    expect(halo.every((h) => h.position.lift === 1)).toBe(true);
    expect(halo.filter((h) => h.buttIn).length).toBe(4);
    expect(r.components.filter((c) => c.kind === 'fitting' && c.ruleId === 'A9-halo')).toHaveLength(8);
    // OWNER RULE CHANGE (t20, t21): front ladder in the END bay: no small handrails, no dropper, no little sole board
    // behind it. The stop-end handrails close the gap; the toe board fixes to both stop-end uprights.
    expect(r.components.filter((c) => c.ruleId === 'A10-ladder-inside-rail')).toHaveLength(0);
    expect(ofRole(r, 'ladder-sole-board')).toHaveLength(0);
    expect(r.flags.some((f) => f.ruleId === 'A10-ladder-inside-rail' && /end bay/.test(f.message))).toBe(true);
    expect(r.gearList.some((l) => l.key === 'butt-28' && l.item === '28in butt')).toBe(true);
    const internal = run({ lengthMm: ft(13), lifts: 3, boardedLifts: [1, 2, 3], ladder: 'internal' });
    expect(ofRole(internal, 'halo-rail')).toHaveLength(0);
  });
  it('stop-end access gets the halo and, behind the ladder, 2 handrails to a dropper plus the little toe board', () => {
    const r = run({ lengthMm: ft(13), lifts: 1, boardedLifts: [1], ladder: 'stop-end-left' });
    expect(ofRole(r, 'halo-rail')).toHaveLength(6);
    // OWNER RULE CHANGE: behind a stop-end ladder (gap open) = 2 inside handrails + 1 dropper (tubes), 1 little sole board
    expect(r.components.filter((c) => c.ruleId === 'A10-ladder-inside-rail' && c.kind === 'tube').map((c) => c.role).sort())
      .toEqual(['dropper', 'inside-handrail', 'inside-intermediate-handrail']);
    expect(r.components.filter((c) => c.role === 'ladder-sole-board')).toHaveLength(1);
    // OWNER RULE CHANGE (t18, side-ladder photo): each handrail runs corner upright → dropper, a double at each end
    // (4 doubles); the dropper's wrap holds the little sole board, which gets 2 wraps. No extra upright.
    expect(r.components.filter((c) => c.ruleId === 'A10-ladder-inside-rail' && c.kind === 'fitting').map((c) => c.role).sort())
      .toEqual(['double', 'double', 'double', 'double', 'wrap']);
    const dropper = r.components.find((c) => c.ruleId === 'A10-ladder-inside-rail' && c.role === 'dropper')!;
    for (const rail of r.components.filter((c) => c.ruleId === 'A10-ladder-inside-rail' && c.role.startsWith('inside'))) {
      const ds = r.components.filter((c) => c.role === 'double' && c.connects?.includes(rail.id));
      expect(ds).toHaveLength(2);
      expect(ds.some((d) => d.connects!.includes(dropper.id))).toBe(true);
    }
    const sole = ofRole(r, 'ladder-sole-board')[0];
    expect(r.components.filter((c) => c.role === 'wrap' && c.ruleId === 'B9-toe-board-clips' && c.connects?.includes(sole.id))).toHaveLength(2);
    // owner: halo position follows the ladder. At a stop end the front tube spans the stop end, both returns on the end standards.
    const fronts = ofRole(r, 'halo-rail').filter((h) => /front/.test(h.position.note ?? ''));
    for (const f of fronts) expect(f.requiredMm!).toBeGreaterThanOrEqual(r.geometry!.rowSpacingMm + 100 - 1);
    expect(fronts[0].reason).toMatch(/across the stop end/);
    const front = run({ lengthMm: ft(13), lifts: 1, boardedLifts: [1], ladder: 'front-right' });
    expect(ofRole(front, 'halo-rail').filter((h) => /front/.test(h.position.note ?? ''))[0].reason).toMatch(/parallel to the face/);
    expect(ofRole(front, 'halo-rail').every((h) => h.position.end === 'right')).toBe(true);
  });
  it('only the ground ladder gets a ladder-support tube (owner Q8)', () => {
    const r = run({ lengthMm: ft(13), lifts: 3, boardedLifts: [1, 2, 3], ladder: 'front-left' });
    expect(ofRole(r, 'ladder')).toHaveLength(3);
    expect(ofRole(r, 'ladder-support-tube')).toHaveLength(1);
  });
  it('toe boards: a dropper at every toe-board end not at a standard; a joint at a standard needs none (owner Q5)', () => {
    // 26ft front-left: 23ft toe run laid 10 + 13 lands its joint on a standard, so droppers = opening edge + 2 stop ends.
    const r = run({ lengthMm: ft(26), lifts: 1, boardedLifts: [1], ladder: 'front-left' });
    expect(ofRole(r, 'dropper', 1).filter((d) => d.ruleId === 'H4-droppers')).toHaveLength(3);
    // no inside boards: stop-end toe boards end at the inside standard, so only the opening edge
    expect(ofRole(run({ lengthMm: ft(26), lifts: 1, boardedLifts: [1], ladder: 'front-left', insideBoards: 0 }), 'dropper', 1)).toHaveLength(1);
    // (the dropper behind the ladder, A10, is separate and only with inside boards)
    for (const d of ofRole(r, 'dropper')) expect(d.stockFt).toBe(5);
  });
  // OWNER RULE CHANGE (1 Dec 2026): 2 toe-board clips on every toe board, any size (was 1 per 2 under 13ft).
  it('toe-board wraps: 2 per toe board, every toe board (owner t117)', () => {
    const r = run({ lengthMm: ft(26), lifts: 1, boardedLifts: [1], ladder: 'front-left' });
    // 10ft + 13ft outside toe boards + two 5ft stop-end toe boards = 4 → 8 wraps.
    // OWNER RULE CHANGE (t20, t21): an end-bay front ladder has no little sole board behind it, so no extra 2 wraps.
    expect(r.components.filter((c) => c.role === 'wrap' && c.ruleId === 'B9-toe-board-clips')).toHaveLength(8);
    expect(r.components.filter((c) => c.role === 'toe-board-clip')).toHaveLength(0);
  });
  // OWNER RULE (1 Dec 2026): 1 BRC per 2 boards shorter than 13ft; 13ft boards none.
  it('BRCs: 1 per 2 platform boards under 13ft, none for 13ft (owner)', () => {
    const r26 = run({ lengthMm: ft(26), lifts: 1, boardedLifts: [1], ladder: 'front-left' });
    expect(ofRole(r26, 'brc')).toHaveLength(0); // 26ft = 13 + 13 boards
    const r16 = run({ lengthMm: ft(16), lifts: 1, boardedLifts: [1], ladder: 'front-left' });
    expect(ofRole(r16, 'brc')).toHaveLength(6); // 12 × 8ft → 6
  });
  // OWNER RULE CHANGE (t15): scaff steps are a tick box, no number.
  it('kicker: no intermediate handrail; scaff steps as a tick-box item (owner)', () => {
    const r = run({ lengthMm: ft(13), lifts: 1, boardedLifts: [1] });
    const steps = r.gearList.find((l) => l.item === 'Scaff steps')!;
    expect(steps.tick).toBe(true);
    const off = run({ lengthMm: ft(13), lifts: 1, boardedLifts: [1], scaffSteps: false });
    expect(off.gearList.some((l) => l.item === 'Scaff steps')).toBe(false);
  });
  it('façade bracing zig-zags: consecutive lifts in the same bay run opposite ways and share a node (owner Q12)', () => {
    const r = run({ lengthMm: ft(26), lifts: 3, boardedLifts: [1, 2, 3] });
    const sway = ofRole(r, 'sway-brace');
    expect(sway).toHaveLength(3);
    const nodes = sway.map((b) => r.components.filter((c) => c.kind === 'fitting' && c.connects?.includes(b.id)).map((f) => f.position.pair).join('>'));
    expect(nodes).toEqual(['1>2', '2>1', '1>2']);
  });
  // OWNER RULE CHANGE (t14, firm): each tie = 1 anchor + its OWN structural transom (reaching the wall) + 2 doubles.
  // The lengthen-the-lift-transom reading (eb9bca1) is reverted.
  it('anchor ties: 1 anchor, 1 own structural transom reaching the wall and 2 doubles per tie (owner)', () => {
    const r = run({ lengthMm: ft(26), lifts: 3, boardedLifts: [1, 2, 3] });
    const ties = r.gearList.find((l) => l.key === 'equip-tie')!.qty;
    const tt = ofRole(r, 'tie-tube');
    expect(tt).toHaveLength(ties);
    for (const t of tt) expect(t.lengthMm!).toBeGreaterThanOrEqual(t.requiredMm! - 1);
    expect(sizes(tt)).toEqual({ 6: ties }); // 4+2 boards with the assumed 150mm gap → 6ft (same as before eb9bca1)
    expect(r.components.filter((c) => c.kind === 'fitting' && c.ruleId === 'T2-anchor-tie')).toHaveLength(2 * ties);
    expect(ofRole(r, 'structural-transom').every((c) => c.ruleId !== 'T2-anchor-tie' && c.stockFt === 5)).toBe(true);
  });
  // OWNER RULE CHANGE (t50/t51): a third option, None, adds no inside guardrail even when the gap is over 225mm.
  it('inside guardrail None: no inside rail gear when the gap is over 225mm (owner)', () => {
    const r = run({ lengthMm: ft(26), lifts: 1, boardedLifts: [1], insideGapMm: 300, insideRailMethod: 'none' });
    expect(r.components.some((c) => c.ruleId === 'H5-inside-guardrail' && (c.kind === 'tube' || c.kind === 'fitting'))).toBe(false);
    expect(r.flags.some((f) => f.ruleId === 'H5-inside-guardrail' && /set to none/.test(f.message))).toBe(true);
    // existing options are unchanged
    const off = run({ lengthMm: ft(26), lifts: 1, boardedLifts: [1], insideGapMm: 300, insideRailMethod: 'stop-ends' });
    expect(off.components.filter((c) => c.kind === 'fitting' && c.ruleId === 'H5-inside-guardrail')).toHaveLength(4);
  });
  // OWNER: additional equipment is a tick list (no quantities), including scaff steps.
  it('ticked additional equipment appears as a tick, no quantity; unticked is omitted', () => {
    const r = run({ lengthMm: ft(13), lifts: 1, boardedLifts: [1], extras: [{ name: 'Brick guards', qty: 4 }, { name: 'Monoflex', qty: 1 }] });
    const bricks = r.gearList.find((l) => l.item === 'Brick guards')!;
    expect(bricks.tick).toBe(true);
    expect(bricks.qty).toBe(1);
    expect(r.gearList.find((l) => l.item === 'Monoflex')?.tick).toBe(true);
    expect(r.gearList.some((l) => l.item === 'Debris netting')).toBe(false);
    expect(r.gearList.find((l) => l.item === 'Scaff steps')?.tick).toBe(true);
  });

  // OWNER RULE CHANGE (t52): loading / order round-up — next 10, or +5 if already on a 10.
  it('loading quantities: 15 → 20, 10 → 15; 26ft one-lift doubles 92 → 100 (owner)', () => {
    expect(orderRoundUp(0)).toBe(0);
    expect(orderRoundUp(1)).toBe(10);
    expect(orderRoundUp(9)).toBe(10);
    expect(orderRoundUp(10)).toBe(15);
    expect(orderRoundUp(13)).toBe(20);
    expect(orderRoundUp(15)).toBe(20);
    expect(orderRoundUp(20)).toBe(25);
    expect(orderRoundUp(92)).toBe(100);
    const r = run({ lengthMm: ft(26), lifts: 1, boardedLifts: [1], ladder: 'front-left' });
    const doubles = r.gearList.find((l) => l.key === 'fitting-double')!;
    expect(doubles.qty).toBe(92);
    expect(doubles.loadingQty).toBe(100);
    expect(r.gearList.find((l) => l.item === 'Scaff steps')!.tick).toBe(true);
    expect(r.gearList.find((l) => l.item === 'Scaff steps')!.loadingQty).toBe(1);
    // OWNER: ladders, gates and hatches are not rounded; ties and base plates still are
    const ladder = r.gearList.find((l) => l.key.startsWith('ladder-'))!;
    const gate = r.gearList.find((l) => l.key === 'equip-ladder-gate')!;
    expect(ladder.qty).toBe(1);
    expect(ladder.loadingQty).toBe(1);
    expect(gate.qty).toBe(1);
    expect(gate.loadingQty).toBe(1);
    expect(r.gearList.find((l) => l.key === 'equip-tie')!.loadingQty).toBe(10);
    expect(r.gearList.find((l) => l.key === 'equip-base-plate')!.loadingQty).toBe(15);
    for (const l of r.gearList) {
      if (l.tick) continue;
      if (skipsOrderRoundUp(l)) { expect(l.loadingQty).toBe(l.qty); continue; }
      expect(l.loadingQty).toBe(orderRoundUp(l.qty));
      expect(l.loadingQty).toBeGreaterThanOrEqual(l.qty);
    }
  });
  it('loading quantities: hatches stay at the calculated count; tubes still round (owner)', () => {
    const r = run({ lengthMm: ft(13), lifts: 3, boardedLifts: [1, 2, 3], ladder: 'front-left' });
    const hatch = r.gearList.find((l) => l.key === 'equip-ladder-hatch')!;
    expect(hatch.qty).toBeGreaterThan(0);
    expect(hatch.loadingQty).toBe(hatch.qty);
    const ladder = r.gearList.find((l) => l.key.startsWith('ladder-'))!;
    expect(ladder.loadingQty).toBe(ladder.qty);
    expect(r.gearList.find((l) => l.key === 'equip-ladder-gate')!.loadingQty).toBe(
      r.gearList.find((l) => l.key === 'equip-ladder-gate')!.qty,
    );
  });

});
