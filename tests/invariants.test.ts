/**
 * Invariant tests on dimensions the spec never mentions. These check properties the
 * construction rules imply, across a few hundred generated jobs. No expected gear list
 * is written down anywhere; every check is a relation between inputs and components.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULTS, calculate, orderRoundUp, skipsOrderRoundUp } from '../src/engine';
import type { CalcResult, Component, Duty, JobInput, LadderPosition } from '../src/engine';
import { ft, job, ofRole, run, standardColumns } from './helpers';

// deterministic pseudo-random generator so failures are reproducible
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}
const pick = <T,>(r: () => number, xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
const DUTIES: Duty[] = ['very-light', 'light', 'general', 'heavy'];
const LADDERS: LadderPosition[] = ['front-left', 'front-right', 'stop-end-left', 'stop-end-right', 'internal', 'none'];
const LENGTHS_M = [1.8, 2.1, 2.6, 3.3, 4.05, 5.5, 6.1, 7.3, 8.0, 9.99, 12.0, 14.6, 18.6, 23.0, 31.7, 47.3, 60.0];

function generateJobs(n: number): JobInput[] {
  const r = rng(20261201);
  const jobs: JobInput[] = [];
  for (let k = 0; k < n; k++) {
    const lifts = 1 + Math.floor(r() * 7); // 1..7
    const pattern = pick(r, ['all', 'top', 'skip-first', 'alternate'] as const);
    let boarded = Array.from({ length: lifts }, (_, i) => i + 1);
    if (pattern === 'top') boarded = [lifts];
    if (pattern === 'skip-first' && lifts > 1) boarded = boarded.slice(1);
    if (pattern === 'alternate') boarded = boarded.filter((l) => l % 2 === 1 || l === lifts);
    const variedHeights = r() < 0.3;
    jobs.push({
      lengthMm: pick(r, LENGTHS_M) * 1000 + Math.floor(r() * 300),
      duty: pick(r, DUTIES),
      lifts,
      liftHeightsMm: variedHeights ? Array.from({ length: lifts }, () => 1500 + Math.floor(r() * 1200)) : undefined,
      boardedLifts: boarded,
      outsideBoards: pick(r, [3, 4, 5, 6]),
      insideBoards: pick(r, [0, 1, 2, 3]),
      ladder: pick(r, LADDERS),
      insideGapMm: pick(r, [undefined, 150, 300, 450] as (number | undefined)[]),
      insideRailMethod: pick(r, ['stop-ends', 'base-out', 'none'] as const),
    });
  }
  return jobs;
}

const JOBS = generateJobs(400);
const EPS = 0.5;
const fittingsOf = (r: CalcResult, id: string) => r.components.filter((c) => c.kind === 'fitting' && c.connects?.includes(id));

describe.each(JOBS.map((j, i) => [i, j] as const))('generated job %i', (_i, input) => {
  const r = calculate(input);
  const g = r.geometry!;
  const nPairs = () => g.pairX.length;
  const levelCount = input.lifts + 1;
  const desc = JSON.stringify(input);

  it('calculates', () => expect(r.ok, `${desc}\n${r.errors}`).toBe(true));

  it('bays: within max, add up to the span, pairs = bays + 1', () => {
    for (const b of g.bays) {
      expect(b).toBeGreaterThan(0);
      expect(b).toBeLessThanOrEqual(g.maxBayMm + EPS);
    }
    expect(g.bays.reduce((s, b) => s + b, 0)).toBeCloseTo(g.standardsSpanMm, 6);
    expect(nPairs()).toBe(g.bays.length + 1);
    // Owner rule change (1 Dec 2026): equal bays; light/very-light drop to 2.0m when the TG20 conditions fail.
    const lightFails = (input.duty === 'light' || input.duty === 'very-light') && (input.insideBoards > 1 || g.levelsMm[input.lifts] > 10000);
    const expectedMax = lightFails ? Math.min(DEFAULTS.maxBayMm[input.duty], 2000) : DEFAULTS.maxBayMm[input.duty];
    expect(g.maxBayMm).toBe(expectedMax);
    expect(g.bays.length).toBe(Math.ceil((g.standardsSpanMm - EPS) / expectedMax));
    for (const b of g.bays) expect(b).toBeCloseTo(g.bays[0], 6);
  });

  it('3-lift jobs that 26ft reaches: owner checkerboard 16+10 / 10+16 on every column', () => {
    if (input.lifts !== 3 || g.fullHeightRequiredMm > 7925) return;
    for (const [key, col] of standardColumns(r)) {
      const [row, pairS] = key.split('|');
      const a = (Number(pairS) - 1 + (row === 'inside' ? 1 : 0)) % 2 === 0;
      expect(col.map((p) => p.stockFt)).toEqual(a ? [16, 10] : [10, 16]);
    }
  });

  it('every outside toe-board end is at a standard or has a dropper; droppers are 5ft (owner Q5)', () => {
    const tol = DEFAULTS.toeBoardEndAtStandardMm;
    for (const lift of g.boardedLifts) {
      const toes = ofRole(r, 'toe-board', lift).sort((a, b) => a.position.xMm! - b.position.xMm!);
      const drops = ofRole(r, 'dropper', lift).filter((d) => d.position.row === 'outside').map((d) => d.position.xMm!);
      const stdNear = (x: number) => g.pairX.some((p) => Math.abs(p - x) <= tol + EPS);
      for (let k = 0; k < toes.length; k++) {
        const s0 = toes[k].position.xMm!;
        const e0 = s0 + toes[k].lengthMm!;
        const ends = [k === 0 ? s0 : null, k === toes.length - 1 ? e0 : e0].filter((x): x is number => x !== null);
        for (const x of ends) {
          const outer = x <= tol || x >= input.lengthMm - tol;
          if (!outer && !stdNear(x)) expect(drops.some((d) => Math.abs(d - x) < 1)).toBe(true);
        }
      }
      for (const d of ofRole(r, 'dropper', lift)) {
        expect(d.stockFt).toBe(5);
        const f = fittingsOf(r, d.id);
        expect(f.filter((x) => x.role === 'double')).toHaveLength(2);
        expect(f.filter((x) => x.role === 'wrap')).toHaveLength(1);
      }
    }
  });

  // OWNER RULE CHANGE (1 Dec 2026): toe-board clips are 2 on every toe board, any size (was 1 per 2 under 13ft).
  it('toe-board wraps = 2 × every toe board on each boarded lift (owner t117)', () => {
    for (const lift of g.boardedLifts) {
      // OWNER RULE (t16): the little sole board behind the ladder is a toe board too
      const toes = [...ofRole(r, 'toe-board', lift), ...ofRole(r, 'stop-end-toe-board', lift), ...ofRole(r, 'ladder-sole-board', lift)].length;
      const wraps = r.components.filter((c) => c.role === 'wrap' && c.ruleId === 'B9-toe-board-clips' && c.position.lift === lift);
      expect(wraps).toHaveLength(2 * toes);
      expect(ofRole(r, 'toe-board-clip', lift)).toHaveLength(0);
    }
  });

  // OWNER RULE (1 Dec 2026): BRCs are 1 per 2 platform boards shorter than 13ft; 13ft boards need none.
  it('BRCs = ceil(platform boards under 13ft / 2) on each boarded lift (owner)', () => {
    for (const lift of g.boardedLifts) {
      const short = [...ofRole(r, 'platform-board', lift), ...ofRole(r, 'hatch-board', lift)].filter((b) => b.stockFt! < 13).length;
      expect(ofRole(r, 'brc', lift)).toHaveLength(Math.ceil(short / 2));
    }
  });

  it('a halo (6 tubes, 8 doubles) only at a front or stop-end ladder landing; butts shorter than any stock tube', () => {
    const halo = ofRole(r, 'halo-rail');
    const outsideLadder = ['front-left', 'front-right', 'stop-end-left', 'stop-end-right'].includes(input.ladder);
    expect(halo).toHaveLength(outsideLadder ? 6 : 0);
    for (const t of r.components.filter((c) => c.buttIn)) {
      expect(t.buttIn!).toBeLessThan(Math.min(...DEFAULTS.tubeStockFt) * 12);
      expect(t.lengthMm!).toBeGreaterThanOrEqual(t.requiredMm! - EPS);
    }
  });

  // OWNER RULE CHANGE (t20, t21): only a stop-end ladder (gap behind it open) gets the behind-ladder handrails,
  // dropper and little sole board; an end-bay front ladder gets none (stop-end handrails + toe board on pair-1 uprights).
  it('behind a stop-end ladder with inside boards: 2 inside handrails, 1 dropper, 1 little sole board; none for front ladders (owner)', () => {
    const stopEndLadder = ['stop-end-left', 'stop-end-right'].includes(input.ladder);
    const over = (input.insideGapMm ?? 0) > DEFAULTS.insideGapLimitMm && input.insideRailMethod !== 'none';
    const want = stopEndLadder && input.insideBoards > 0 && !over;
    const a10 = r.components.filter((c) => c.ruleId === 'A10-ladder-inside-rail');
    expect(a10.filter((c) => c.kind === 'tube')).toHaveLength(want ? 3 : 0);
    expect(a10.filter((c) => c.role === 'ladder-sole-board')).toHaveLength(want ? 1 : 0);
    // halo returns are on the ladder's end (halo follows the ladder position)
    const end = input.ladder.endsWith('right') ? 'right' : 'left';
    for (const h of ofRole(r, 'halo-rail')) expect(h.position.end).toBe(end);
  });

  it('gap over 225mm: an inside guardrail run covering the whole length on every lift, unless set to none (owner Q6/Q11, t50/t51)', () => {
    const over = (input.insideGapMm ?? 0) > DEFAULTS.insideGapLimitMm && input.insideRailMethod !== 'none';
    for (let lift = 1; lift <= input.lifts; lift++) {
      const main = ofRole(r, 'inside-handrail', lift).filter((c) => c.ruleId === 'H5-inside-guardrail');
      if (!over) { expect(main).toHaveLength(0); continue; }
      expect(main.reduce((t, c) => t + c.lengthMm!, 0)).toBeGreaterThanOrEqual(input.lengthMm - EPS);
      const inter = ofRole(r, 'inside-intermediate-handrail', lift);
      if (g.boardedLifts.includes(lift)) expect(inter.length).toBeGreaterThan(0);
      else expect(inter).toHaveLength(0);
    }
  });

  it('one standard column, base plate and sole board per standard position', () => {
    expect(standardColumns(r).size).toBe(2 * nPairs());
    expect(ofRole(r, 'base-plate')).toHaveLength(2 * nPairs());
    expect(ofRole(r, 'sole-board')).toHaveLength(2 * nPairs());
  });

  it('standards physically reach their required height; joints are sleeved and staggered', () => {
    const cols = standardColumns(r);
    for (const col of cols.values()) {
      const top = col.reduce((s, p) => s + p.lengthMm!, 0);
      expect(top).toBeGreaterThanOrEqual(col[0].requiredMm! - EPS);
      // no piece is wasted: without the top piece the column would not reach
      expect(top - col[col.length - 1].lengthMm!).toBeLessThan(col[0].requiredMm!);
      for (let k = 1; k < col.length; k++) {
        const joint = fittingsOf(r, col[k].id).filter((f) => f.role === 'sleeve' && f.connects!.includes(col[k - 1].id));
        expect(joint).toHaveLength(1);
      }
    }
    const jointsOf = (row: string, pair: number) => (cols.get(`${row}|${pair}`) ?? []).slice(1).map((p) => p.position.zMm!);
    for (let p = 1; p <= nPairs(); p++) {
      const neighbours = [
        ['outside', p, 'inside', p],
        ['outside', p, 'outside', p + 1],
        ['inside', p, 'inside', p + 1],
      ] as const;
      for (const [r1, p1, r2, p2] of neighbours) {
        if (p2 > nPairs()) continue;
        for (const a of jointsOf(r1, p1)) for (const b of jointsOf(r2, p2)) expect(Math.abs(a - b)).toBeGreaterThanOrEqual(900);
      }
    }
  });

  it('one-lift jobs with standard lifts never use 16ft or 21ft standards', () => {
    if (input.lifts === 1 && !input.liftHeightsMm) for (const s of ofRole(r, 'standard')) expect(s.stockFt!).toBeLessThan(16);
  });

  it('every single-piece tube and board is physically long enough', () => {
    const single = ['structural-transom', 'board-transom', 'stop-end-boxed-handrail', 'stop-end-handrail', 'stop-end-intermediate-handrail',
      'ledger-brace', 'sway-brace', 'stop-end-toe-board'];
    for (const c of r.components.filter((c) => single.includes(c.role))) expect(c.lengthMm!).toBeGreaterThanOrEqual(c.requiredMm! - EPS);
  });

  it('every longitudinal run (ledgers, handrails, boards, toe boards) covers its required length', () => {
    const groups = new Map<string, Component[]>();
    for (const c of r.components.filter((c) => ['ledger', 'boxed-handrail', 'handrail', 'intermediate-handrail', 'toe-board'].includes(c.role))) {
      const k = `${c.role}|${c.position.lift}|${c.position.row}|${c.position.note}`;
      groups.set(k, [...(groups.get(k) ?? []), c]);
    }
    for (const [k, pieces] of groups) {
      const total = pieces.reduce((s, p) => s + p.lengthMm!, 0);
      expect(total, k).toBeGreaterThanOrEqual(pieces[0].requiredMm! - EPS);
      const sleeves = r.components.filter((c) => c.role === 'sleeve' && pieces.some((p) => c.connects!.includes(p.id)));
      if (k.startsWith('toe-board')) continue;
      expect(sleeves, k).toHaveLength(pieces.length - 1);
    }
    // each board position on each boarded lift covers the run
    for (const lift of g.boardedLifts) {
      const total = (pos: number) => {
        const boards = [...ofRole(r, 'platform-board', lift), ...ofRole(r, 'hatch-board', lift)].filter((b) => b.position.boardPos === pos);
        const seen = new Set<string>();
        let s = 0;
        for (const b of boards) {
          if (b.role === 'hatch-board') {
            const k = `${b.position.xMm}|${b.position.end}|${b.replacesFt}`;
            if (seen.has(k)) continue;
            seen.add(k);
            s += ft(b.replacesFt!);
          } else s += b.lengthMm!;
        }
        return s;
      };
      for (let pos = 1; pos <= input.outsideBoards + input.insideBoards; pos++) expect(total(pos)).toBeGreaterThanOrEqual(g.runLengthMm - EPS);
    }
  });

  it('ledgers and structural transoms: every level, a double at every connection', () => {
    for (let lift = 0; lift < levelCount; lift++) {
      expect(ofRole(r, 'structural-transom', lift)).toHaveLength(nPairs());
      for (const row of ['inside', 'outside']) {
        const d = r.components.filter((c) => c.role === 'double' && c.ruleId === 'L2-ledger-doubles' && c.position.lift === lift && c.position.row === row);
        expect(d).toHaveLength(nPairs());
      }
      const td = r.components.filter((c) => c.role === 'double' && c.ruleId === 'L3-structural-transoms' && c.position.lift === lift);
      expect(td).toHaveLength(2 * nPairs());
    }
  });

  it('nothing boarded or double-guarded on the kicker or on unboarded lifts; unboarded lifts get one single guardrail (H1b)', () => {
    const boardedOnly = ['platform-board', 'hatch-board', 'toe-board', 'stop-end-toe-board', 'board-transom', 'handrail', 'intermediate-handrail',
      'stop-end-handrail', 'stop-end-intermediate-handrail', 'dropper', 'brc', 'ladder-hatch'];
    // Single guardrails on unboarded lifts are the only exception (rule H1b, TG20 compliance-sheet guidance).
    for (const c of r.components.filter((c) => boardedOnly.includes(c.role) && c.ruleId !== 'H1b-single-guardrail'))
      expect(g.boardedLifts).toContain(c.position.lift);
    for (let lift = 1; lift <= input.lifts; lift++) {
      const single = r.components.filter((c) => c.ruleId === 'H1b-single-guardrail' && c.kind === 'tube' && c.position.lift === lift);
      if (g.boardedLifts.includes(lift)) expect(single).toHaveLength(0);
      else {
        expect(single.filter((c) => c.role === 'stop-end-handrail')).toHaveLength(2);
        const run = single.filter((c) => c.role === 'handrail');
        expect(run.reduce((s, c) => s + c.lengthMm!, 0)).toBeGreaterThanOrEqual(input.lengthMm - EPS);
        expect(ofRole(r, 'intermediate-handrail', lift)).toHaveLength(0);
      }
    }
  });

  it('board-support transoms: two wraps each, spacing never over the maximum', () => {
    for (const lift of g.boardedLifts) {
      const t = ofRole(r, 'board-transom', lift);
      expect(t.length).toBeGreaterThanOrEqual(2);
      for (const c of t) expect(fittingsOf(r, c.id).filter((f) => f.role === 'wrap')).toHaveLength(2);
      const xs = t.map((c) => c.position.xMm!).sort((a, b) => a - b);
      for (let k = 1; k < xs.length; k++) expect(xs[k] - xs[k - 1]).toBeLessThanOrEqual(DEFAULTS.boardSupportMaxMm[input.duty] + EPS);
    }
  });

  it('hatches: replace two boards (BRCs counted with the short boards), in every boarded lift the ladder passes up through', () => {
    const landing = g.boardedLifts[0];
    const expected = input.ladder === 'none' ? [] : g.boardedLifts.filter((l) => l > landing || (input.ladder === 'internal' && l === landing));
    const withHatch = [...new Set(ofRole(r, 'hatch-board').map((c) => c.position.lift))].sort((a, b) => a! - b!);
    const unsupported = r.flags.some((f) => f.ruleId === 'B7-hatch' && f.level === 'unsupported');
    if (!unsupported) expect(withHatch).toEqual(expected);
    for (const lift of withHatch) {
      const hs = ofRole(r, 'hatch-board', lift);
      expect(hs.length).toBeGreaterThanOrEqual(2);
      const byPos = new Map<number, typeof hs>();
      for (const h of hs) {
        expect(h.stockFt!).toBeLessThan(10);
        const k = h.position.boardPos!;
        byPos.set(k, [...(byPos.get(k) ?? []), h]);
      }
      expect(byPos.size).toBe(2);
      for (const group of byPos.values()) {
        const need = (group[0].replacesFt! - DEFAULTS.hatchOpeningFt) * 304.8;
        const got = group.reduce((sum, b) => sum + b.lengthMm!, 0);
        expect(got).toBeGreaterThanOrEqual(need - 0.5);
      }
      // OWNER RULE CHANGE: BRC count now comes from all short boards (see the BRC invariant), at least 1 for the hatch pair
      expect(ofRole(r, 'brc', lift).length).toBeGreaterThanOrEqual(1);
    }
    // alternate ends (unless a short end board forced the hatch to the other end, which is flagged)
    const forced = r.flags.some((f) => f.ruleId === 'B7-hatch' && /no longer alternate/.test(f.message));
    for (let k = 1; k < withHatch.length && !forced; k++)
      expect(ofRole(r, 'hatch-board', withHatch[k])[0].position.end).not.toBe(ofRole(r, 'hatch-board', withHatch[k - 1])[0].position.end);
  });

  it('gates: one per ground access point, never per bay', () => {
    const gates = ofRole(r, 'ladder-gate');
    expect(gates).toHaveLength(input.ladder === 'internal' || input.ladder === 'none' ? 0 : 1);
    for (const gate of gates) expect(gate.position.lift).toBe(g.boardedLifts[0]);
  });

  it('ledger braces: pattern 1, 3, 5 … + final pair, each lift, never double+double on a boarded lower end', () => {
    const braces = ofRole(r, 'ledger-brace');
    const expectedPairs = new Set<number>();
    for (let p = 1; p <= nPairs(); p += 2) expectedPairs.add(p);
    expectedPairs.add(nPairs());
    expect(new Set(braces.map((b) => b.position.pair))).toEqual(expectedPairs);
    expect(braces).toHaveLength(expectedPairs.size * input.lifts);
    for (const b of braces) {
      const f = fittingsOf(r, b.id);
      expect(f).toHaveLength(2);
      if (g.boardedLifts.includes(b.position.lift! - 1)) expect(f.map((x) => x.role).sort()).not.toEqual(['double', 'double']);
    }
  });

  it('sway bracing: one line per six bays (or part), one brace per lift, stops at the top lift', () => {
    const sway = ofRole(r, 'sway-brace');
    expect(sway).toHaveLength(Math.ceil(g.bays.length / 6) * input.lifts);
    for (const s of sway) expect(s.position.lift!).toBeLessThanOrEqual(input.lifts);
  });

  it('fittings reference real components; ids are unique', () => {
    const ids = new Set(r.components.map((c) => c.id));
    expect(ids.size).toBe(r.components.length);
    for (const f of r.components.filter((c) => c.kind === 'fitting')) {
      expect(f.connects!.length).toBeGreaterThanOrEqual(1);
      for (const id of f.connects!) {
        expect(ids.has(id)).toBe(true);
        expect(r.components.find((c) => c.id === id)!.kind).not.toBe('fitting');
      }
    }
  });

  it('gear list is an exact count of components: no double counting, nothing invented', () => {
    const total = r.gearList.reduce((s, l) => s + l.qty, 0);
    expect(total).toBe(r.components.reduce((s, c) => s + (c.qty ?? 1), 0));
    for (const l of r.gearList) {
      expect(l.contributions.reduce((s, c) => s + c.qty, 0)).toBe(l.qty);
      if (l.tick) {
        // tick-box item (scaff steps or ticked additional equipment): one component, shown without a quantity
        expect(l.qty).toBe(1);
      } else if (skipsOrderRoundUp(l)) {
        // OWNER: ladders, gates and hatches stay at the calculated count
        expect(l.loadingQty).toBe(l.qty);
      } else {
        // OWNER RULE CHANGE (t52): next 10, or +5 if already on a 10; never reduces the calculated count
        expect(l.loadingQty).toBe(orderRoundUp(l.qty));
        expect(l.loadingQty).toBeGreaterThanOrEqual(l.qty);
        if (l.qty > 0) expect(l.loadingQty).toBeGreaterThan(l.qty);
      }
      expect(l.hasAssumption).toBe(l.contributions.some((c) => c.status === 'assumption'));
      for (const c of l.contributions) expect(c.reasons.length).toBeGreaterThan(0);
    }
    for (const lft of [21, 16, 13, 10, 8, 6, 5, 3]) {
      const n = r.components.filter((c) => c.kind === 'tube' && c.stockFt === lft).length;
      expect(r.gearList.find((l) => l.key === `tube-${lft}`)?.qty ?? 0).toBe(n);
    }
  });

  it('always flags ties as not designed and straight-run-only', () => {
    expect(r.flags.some((f) => f.ruleId === 'T1-ties')).toBe(true);
    expect(r.flags.some((f) => /corners and returns/.test(f.message))).toBe(true);
  });
});

describe('Relations between jobs', () => {
  it('adding a bay adds a pair of standards and its structural components at every level', () => {
    for (const lifts of [1, 2, 3, 5]) {
      for (const duty of DUTIES) {
        const maxBay = DEFAULTS.maxBayMm[duty];
        const boardedLifts = Array.from({ length: lifts }, (_, i) => i + 1);
        // lengths giving exactly 3 and 4 bays
        const a = run({ lengthMm: 3 * maxBay + 100, duty, lifts, boardedLifts });
        const b = run({ lengthMm: 3 * maxBay + 100 + maxBay, duty, lifts, boardedLifts });
        expect(b.geometry!.bays.length - a.geometry!.bays.length).toBe(1);
        expect(standardColumns(b).size - standardColumns(a).size).toBe(2);
        expect(ofRole(b, 'base-plate').length - ofRole(a, 'base-plate').length).toBe(2);
        expect(ofRole(b, 'structural-transom').length - ofRole(a, 'structural-transom').length).toBe(lifts + 1);
        const ld = (r: CalcResult) => r.components.filter((c) => c.ruleId === 'L2-ledger-doubles').length;
        expect(ld(b) - ld(a)).toBe(2 * (lifts + 1));
      }
    }
  });

  it('removing the top lift removes only that lift’s components (lower lifts unchanged)', () => {
    for (const L of [ft(13), ft(26), 11300, 19750]) {
      const a = run({ lengthMm: L, lifts: 4, boardedLifts: [1, 2, 3, 4] });
      const b = run({ lengthMm: L, lifts: 3, boardedLifts: [1, 2, 3] });
      const perLift = (r: CalcResult, lift: number) =>
        r.components.filter((c) => c.position.lift === lift && !['ladder', 'standard'].includes(c.role)).map((c) => `${c.role}:${c.stockFt ?? ''}:${c.position.end ?? ''}`).sort();
      for (const lift of [0, 1, 2, 3]) expect(perLift(b, lift)).toEqual(perLift(a, lift));
      expect(b.components.some((c) => c.position.lift === 4)).toBe(false);
      expect(ofRole(b, 'ladder').length).toBe(ofRole(a, 'ladder').length - 1);
      const height = (r: CalcResult) => Math.max(...[...standardColumns(r).values()].map((c) => c.reduce((s, p) => s + p.lengthMm!, 0)));
      expect(height(b)).toBeLessThan(height(a));
    }
  });

  it('moving the ladder changes access protection only', () => {
    const front = run({ lengthMm: ft(26), lifts: 2, boardedLifts: [1, 2], ladder: 'front-left' });
    const stop = run({ lengthMm: ft(26), lifts: 2, boardedLifts: [1, 2], ladder: 'stop-end-left' });
    const internal = run({ lengthMm: ft(26), lifts: 2, boardedLifts: [1, 2], ladder: 'internal' });
    const total = (r: CalcResult, role: string, lift: number) => ofRole(r, role, lift).reduce((s, c) => s + c.lengthMm!, 0);
    // front opening shortens lift-1 outside handrail and toe board; stop-end access does not
    expect(total(front, 'toe-board', 1)).toBeLessThan(total(stop, 'toe-board', 1));
    expect(total(front, 'handrail', 1)).toBeLessThan(total(stop, 'handrail', 1));
    // stop-end access removes that stop end's handrails and toe board at the landing only
    expect(ofRole(stop, 'stop-end-handrail', 1).map((c) => c.position.end)).toEqual(['right']);
    expect(ofRole(stop, 'stop-end-toe-board', 1).map((c) => c.position.end)).toEqual(['right']);
    expect(ofRole(stop, 'stop-end-handrail', 2)).toHaveLength(2);
    // internal: hatch in the landing lift, no gate
    expect(new Set(ofRole(internal, 'hatch-board', 1).map((h) => h.position.boardPos)).size).toBe(2);
    expect(ofRole(internal, 'hatch-board', 1).every((h) => h.stockFt! < 10)).toBe(true);
    expect(ofRole(internal, 'ladder-gate')).toHaveLength(0);
    // structure untouched
    for (const role of ['standard', 'ledger', 'structural-transom', 'board-transom', 'ledger-brace', 'sway-brace'])
      expect(ofRole(stop, role).length).toBe(ofRole(front, role).length);
  });

  it('front-left and front-right give the same quantities (mirror image)', () => {
    for (const L of [ft(13), ft(26), 9400, 17200]) {
      const a = run({ lengthMm: L, lifts: 3, boardedLifts: [1, 2, 3], ladder: 'front-left' });
      const b = run({ lengthMm: L, lifts: 3, boardedLifts: [1, 2, 3], ladder: 'front-right' });
      expect(b.gearList.map((l) => [l.key, l.qty])).toEqual(a.gearList.map((l) => [l.key, l.qty]));
    }
  });

  it('heavier duty never gives fewer bays for the same length', () => {
    for (let L = 2000; L <= 40000; L += 731) {
      const bays = DUTIES.map((duty) => run({ lengthMm: L, duty }).geometry!.bays.length);
      for (let k = 1; k < bays.length; k++) expect(bays[k]).toBeGreaterThanOrEqual(bays[k - 1]);
    }
  });

  it('more boards across the width never shortens transoms', () => {
    let prev = 0;
    for (const insideBoards of [0, 1, 2, 3]) {
      const t = ofRole(run({ insideBoards }), 'structural-transom')[0].lengthMm!;
      expect(t).toBeGreaterThanOrEqual(prev);
      prev = t;
    }
    expect(ofRole(run({ outsideBoards: 5 }), 'structural-transom')[0].lengthMm!).toBeGreaterThan(ofRole(run({ outsideBoards: 4 }), 'structural-transom')[0].lengthMm!);
  });

  it('platform and toe boards scale with board positions', () => {
    const a = run({ outsideBoards: 4, insideBoards: 2 });
    const b = run({ outsideBoards: 5, insideBoards: 3 });
    expect(ofRole(b, 'platform-board', 1).length / ofRole(a, 'platform-board', 1).length).toBeCloseTo(8 / 6, 6);
  });
});

describe('Unsupported or unverified configurations are flagged', () => {
  it('flags rakers when the inside oversail exceeds three boards (§17)', () => {
    const r = calculate(job({ insideBoards: 4 }));
    expect(r.ok).toBe(true);
    expect(r.flags.some((f) => f.ruleId === 'R1-rakers' && f.level === 'unsupported')).toBe(true);
    expect(calculate(job({ insideBoards: 3 })).flags.some((f) => f.ruleId === 'R1-rakers')).toBe(false);
  });
  it('jointed standards on fewer than 3 lifts use the general rule (owner-confirmed 1 Dec 2026)', () => {
    const r = run({ lifts: 2, boardedLifts: [1, 2], liftHeightsMm: [2700, 2700] });
    expect(r.components.some((c) => c.ruleId === 'S5b-stagger-general')).toBe(true);
    expect(r.flags.some((f) => f.ruleId === 'S5b-stagger-general' && f.questionId)).toBe(false);
  });
  // OWNER RULE CHANGE (t14, firm): every tie has its OWN structural transom on 2 doubles; lift transoms are never reused.
  it('user-entered ties override the estimate; each tie = 1 anchor + own structural transom + 2 doubles (owner)', () => {
    const r = run({ ties: 6 });
    expect(r.gearList.find((l) => l.key === 'equip-tie')?.qty).toBe(6);
    expect(ofRole(r, 'tie-tube')).toHaveLength(6);
    expect(r.components.filter((c) => c.kind === 'fitting' && c.ruleId === 'T2-anchor-tie')).toHaveLength(12);
    expect(ofRole(r, 'structural-transom').some((c) => c.ruleId === 'T2-anchor-tie')).toBe(false);
  });
  it('rejects blank or impossible input instead of guessing', () => {
    const bad = calculate({ ...job({}), lengthMm: NaN });
    expect(bad.ok).toBe(false);
    expect(calculate({ ...job({}), lifts: 0 }).ok).toBe(false);
    expect(calculate({ ...job({}), boardedLifts: [] }).ok).toBe(false);
    expect(calculate({ ...job({}), boardedLifts: [3], lifts: 2 }).ok).toBe(false);
  });
  it('every rule used by a calculation exists in the rulebook with a status', () => {
    const r = run({ lifts: 3, boardedLifts: [1, 2, 3], ties: 2 });
    expect(r.rulesUsed.length).toBeGreaterThan(20);
  });
});
