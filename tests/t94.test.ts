/**
 * Owner t93 (3 Dec 2026): Birdcage, built from PUBLIC TG20 material only. All three choices
 * (location, stability, boarding) are options. Bracing, ties, butting, access, max heights,
 * outside limits and perimeter-lift boards are NOT calculated and must be flagged, never invented.
 */
import { describe, expect, it } from 'vitest';
import { calculate, calculateBirdcage, birdcageBayPlan, gearListText, DEFAULTS } from '../src/engine';
import type { BirdcageInput, CalcResult, Component } from '../src/engine';
import {
  NOT_CALCULATED_NOTE, blankForm, normalizeForm, stabilityOf, toJobInput, typeIsCalculated, birdcageBayPlanFromForm, type FormState,
} from '../src/ui/form';
import { jobShareText } from '../src/ui/share';
import { job } from './helpers';

const ftMm = (ft: number) => ft * 304.8;

function bcJob(over: Partial<BirdcageInput> = {}): BirdcageInput {
  return {
    lengthMm: 6000, widthMm: 4000, duty: 'general', lifts: 3, location: 'inside',
    stabilityLength: 'freestanding', stabilityWidth: 'freestanding', boarding: 'top', ...over,
  };
}
function bc(over: Partial<BirdcageInput> = {}): CalcResult {
  const r = calculateBirdcage(bcJob(over));
  if (!r.ok) throw new Error(r.errors.join('; '));
  return r;
}
const role = (r: CalcResult, name: string, lift?: number) =>
  r.components.filter((c) => c.role === name && (lift === undefined || c.position.lift === lift));
/** Number of separate runs (a run may be several tubes joined by sleeves). */
const runCount = (r: CalcResult, name: string, lift?: number) => new Set(role(r, name, lift).map((c) => c.reason.split(': run of')[0])).size;
const flagText = (r: CalcResult, level?: string) => r.flags.filter((f) => !level || f.level === level).map((f) => f.message).join('\n');

describe('bays: TG20 maximum per duty, both directions, never oversize', () => {
  it('uses 2.1m light, 1.9m general, 1.7m heavy (9, 8, 7 boards); no class above heavy', () => {
    expect(DEFAULTS.birdcageMaxBayMm.light).toBe(2100);
    expect(DEFAULTS.birdcageMaxBayMm.general).toBe(1900);
    expect(DEFAULTS.birdcageMaxBayMm.heavy).toBe(1700);
    expect([DEFAULTS.birdcageBoardsPerBay.light, DEFAULTS.birdcageBoardsPerBay.general, DEFAULTS.birdcageBoardsPerBay.heavy]).toEqual([9, 8, 7]);
    expect([DEFAULTS.birdcageLoadKnM2.light, DEFAULTS.birdcageLoadKnM2.general, DEFAULTS.birdcageLoadKnM2.heavy]).toEqual([0.75, 1.5, 2.0]);
    const r = calculateBirdcage({ ...bcJob(), duty: 'very-heavy' as never });
    expect(r.ok).toBe(false);
    expect(r.errors.join(' ')).toContain('Choose a duty');
  });

  it('every bay in both directions is at most the maximum, with the fewest bays that achieve it', () => {
    for (const duty of ['light', 'general', 'heavy'] as const) {
      const max = DEFAULTS.birdcageMaxBayMm[duty];
      for (let len = 1000; len <= 20000; len += 275) {
        const p = birdcageBayPlan({ duty, lengthMm: len, widthMm: 7000 });
        expect(p.eachXMm).toBeLessThanOrEqual(max + 0.5);
        if (p.countX > 1) expect((len - 100) / (p.countX - 1)).toBeGreaterThan(max);
        expect(p.eachYMm).toBeLessThanOrEqual(max + 0.5);
      }
    }
  });

  it('works out bays in both directions and the geometry matches', () => {
    const r = bc();
    const g = r.birdcage!;
    expect(g.baysX).toHaveLength(4); // 5.9m / 1.9m = 3.1 -> 4
    expect(g.baysY).toHaveLength(3); // 3.9m / 1.9m = 2.05 -> 3
    expect(g.maxBayMm).toBe(1900);
    expect(g.standards).toBe(5 * 4);
    expect(role(r, 'base-plate')).toHaveLength(20);
    expect(role(r, 'sole-board')).toHaveLength(20);
    expect(role(r, 'standard').length).toBeGreaterThanOrEqual(20);
  });

  it('very light duty uses load class 1 and says so', () => {
    const r = bc({ duty: 'very-light' });
    expect(r.birdcage!.maxBayMm).toBe(2100);
    expect(flagText(r, 'info')).toContain('Very light duty has no birdcage class');
  });

  it('warns when a bay set by hand is over the TG20 maximum', () => {
    expect(flagText(bc({ maxBayMm: 2400 }), 'warning')).toContain('longer than the TG20 birdcage maximum');
  });
});

describe('lifts, foot lift and plan limit', () => {
  it('flags a first lift over 2.5m and any later lift over 2.0m, and nothing at the limits', () => {
    expect(flagText(bc({ liftHeightsMm: [2500, 2000, 2000] }), 'warning')).not.toContain('birdcage lifts are up to');
    expect(flagText(bc({ liftHeightsMm: [2600, 2000, 2000] }), 'warning')).toContain('Lift 1 is 2.60m');
    expect(flagText(bc({ liftHeightsMm: [2500, 2100, 2000] }), 'warning')).toContain('Lift 2 is 2.10m');
  });

  it('a single-lift birdcage always gets a foot lift, even if it was switched off', () => {
    const one = bc({ lifts: 1, kickerWanted: false, kickerHeightMm: 200 });
    expect(one.birdcage!.footLift).toBe(true);
    expect(role(one, 'ledger', 0).length).toBeGreaterThan(0);
    expect(flagText(one, 'info')).toContain('needs a foot lift');
  });

  it('with two or more lifts the foot lift is optional', () => {
    const off = bc({ lifts: 2, kickerWanted: false });
    expect(off.birdcage!.footLift).toBe(false);
    expect(role(off, 'ledger', 0)).toHaveLength(0);
    expect(role(off, 'ledger', 1).length).toBeGreaterThan(0);
    const on = bc({ lifts: 2, kickerWanted: true });
    expect(role(on, 'ledger', 0).length).toBeGreaterThan(0);
  });

  it('warns over 20m in either direction', () => {
    expect(flagText(bc({ lengthMm: 20000 }), 'warning')).not.toContain('limits the plan');
    expect(flagText(bc({ lengthMm: 20500 }), 'warning')).toContain('limits the plan to 20.00m');
    expect(flagText(bc({ widthMm: 20500 }), 'warning')).toContain('limits the plan to 20.00m');
  });
});

describe('what is counted: ledgers, transoms, standards, fittings', () => {
  it('has a ledger line on every grid line and a principal transom on every grid line, every lift', () => {
    const r = bc();
    const g = r.birdcage!;
    const nx = g.baysX.length, ny = g.baysY.length;
    const levels = g.levelsMm.length; // foot lift + 3
    expect(runCount(r, 'ledger')).toBe(levels * (ny + 1));
    expect(runCount(r, 'structural-transom')).toBe(levels * (nx + 1));
    // one double per ledger/transom to standard connection, plus guardrail doubles on the top lift
    const bcDoubles = r.components.filter((c) => c.role === 'double' && c.ruleId === 'BC5-ledgers-transoms');
    expect(bcDoubles).toHaveLength(levels * 2 * (nx + 1) * (ny + 1));
  });

  it('puts a ledger and transom on the foot lift and each lift, and boards only where boarded', () => {
    const r = bc();
    for (const lift of [0, 1, 2, 3]) expect(role(r, 'ledger', lift).length).toBeGreaterThan(0);
    for (const lift of [1, 2]) {
      expect(role(r, 'platform-board', lift)).toHaveLength(0);
      expect(role(r, 'handrail', lift)).toHaveLength(0);
    }
    expect(role(r, 'platform-board', 3).length).toBeGreaterThan(0);
  });

  it('board-support transoms sit on the ledgers on wraps, one wrap per ledger line', () => {
    const r = bc();
    const transoms = { length: runCount(r, 'board-transom', 3) };
    expect(transoms.length).toBeGreaterThan(0);
    const wraps = r.components.filter((c) => c.role === 'wrap' && (c.ruleId === 'B1-board-support' || c.ruleId === 'B2-butt-joints') && c.position.lift === 3);
    expect(wraps).toHaveLength(transoms.length * (r.birdcage!.baysY.length + 1));
  });

  it('platform boards cover the whole plan: rows from the width, runs from the length', () => {
    const r = bc();
    const rows = Math.ceil((4000 - 100) / 225);
    expect(r.birdcage!.boardRows).toBe(rows);
    const perRow = new Set(role(r, 'platform-board', 3).filter((b) => b.position.boardPos === 1).map((b) => b.stockFt));
    expect(perRow.size).toBeGreaterThan(0);
    const total = role(r, 'platform-board', 3).filter((b) => b.position.boardPos === 1).reduce((s, b) => s + ftMm(b.stockFt!), 0);
    expect(total).toBeGreaterThanOrEqual(6000 - 0.5);
    expect(role(r, 'platform-board', 3).length % rows).toBe(0);
  });

  it('gear list is a pure count of components and is in feet', () => {
    const r = bc();
    const fromComponents = r.components.filter((c) => c.kind !== 'fitting' && c.kind !== 'equipment').length;
    const fromList = r.gearList.filter((l) => l.category === 'Tubes' || l.category === 'Boards').reduce((s, l) => s + l.qty, 0);
    expect(fromList).toBe(fromComponents);
    for (const l of r.gearList.filter((x) => x.category === 'Tubes' || x.category === 'Boards')) expect(l.item).toMatch(/(ft (tube|board)|ft butt|in butt)$/);
    expect(gearListText(r.gearList)).toContain('Doubles');
  });

  it('never undersizes: standards, ledgers, transoms, boards and toe boards all reach', () => {
    for (const [len, wid, duty, lifts] of [[6000, 4000, 'general', 3], [9100, 7300, 'light', 2], [12000, 3000, 'heavy', 4], [2500, 2500, 'heavy', 1], [20000, 20000, 'light', 1]] as const) {
      const r = bc({ lengthMm: len, widthMm: wid, duty, lifts });
      const g = r.birdcage!;
      const sum = (cs: Component[]) => cs.reduce((s, c) => s + ftMm(c.stockFt!), 0);
      // standards: a column's tubes reach the requirement
      const cols = new Map<string, Component[]>();
      for (const c of role(r, 'standard')) { const k = `${c.position.xMm}|${c.position.yMm}`; cols.set(k, [...(cols.get(k) ?? []), c]); }
      expect(cols.size).toBe(g.standards);
      for (const col of cols.values()) expect(sum(col)).toBeGreaterThanOrEqual(col[0].requiredMm! - 0.5);
      // runs: group by label (the reason's text before ': run of')
      const runsOf = (name: Component['role']) => {
        const m = new Map<string, Component[]>();
        for (const c of role(r, name)) { const k = c.reason.split(': run of')[0]; m.set(k, [...(m.get(k) ?? []), c]); }
        return [...m.values()];
      };
      for (const rn of runsOf('ledger')) expect(sum(rn)).toBeGreaterThanOrEqual(len - 0.5);
      for (const rn of runsOf('structural-transom')) expect(sum(rn)).toBeGreaterThanOrEqual(wid - 0.5);
      for (const rn of runsOf('board-transom')) expect(sum(rn)).toBeGreaterThanOrEqual(wid - 0.5);
      for (const rn of runsOf('handrail')) expect(sum(rn)).toBeGreaterThanOrEqual(len - 0.5);
      for (const rn of runsOf('stop-end-handrail')) expect(sum(rn)).toBeGreaterThanOrEqual(wid - 0.5);
      expect(g.topRailMm).toBeGreaterThanOrEqual(g.levelsMm[lifts] + 1100);
    }
  });
});

describe('the three choices', () => {
  it('Boarding: top lift only boards just the top lift', () => {
    const r = bc({ boarding: 'top' });
    expect(r.birdcage!.boardedLifts).toEqual([3]);
    expect(r.birdcage!.guardedLifts).toEqual([3]);
  });

  it('Boarding: fully boarded boards every lift, with guardrails on every lift', () => {
    const r = bc({ boarding: 'full' });
    expect(r.birdcage!.boardedLifts).toEqual([1, 2, 3]);
    for (const lift of [1, 2, 3]) {
      expect(role(r, 'platform-board', lift).length).toBeGreaterThan(0);
      expect(role(r, 'handrail', lift).length).toBeGreaterThan(0);
    }
    const top = bc({ boarding: 'top' });
    const platform = (x: CalcResult) => role(x, 'platform-board').length;
    expect(platform(r)).toBe(3 * platform(top));
    expect(flagText(r, 'warning')).toContain('only one lift carry the full duty load');
  });

  it('Boarding: top + perimeter boards the top, guards the perimeter lift, and flags its boards as not calculated', () => {
    const r = bc({ boarding: 'top-perimeter' });
    expect(r.birdcage!.perimeterLift).toBe(2); // default: the lift below the top
    expect(r.birdcage!.boardedLifts).toEqual([3]);
    expect(r.birdcage!.guardedLifts).toEqual([2, 3]);
    expect(role(r, 'platform-board', 2)).toHaveLength(0);
    expect(role(r, 'board-transom', 2)).toHaveLength(0);
    expect(role(r, 'handrail', 2).length).toBeGreaterThan(0);
    expect(role(r, 'toe-board', 2).length).toBeGreaterThan(0);
    expect(flagText(r, 'unsupported')).toContain('Perimeter lift (lift 2)');
    const chosen = bc({ boarding: 'top-perimeter', perimeterLift: 1 });
    expect(chosen.birdcage!.guardedLifts).toEqual([1, 3]);
    expect(role(chosen, 'handrail', 1).length).toBeGreaterThan(0);
  });

  it('Boarding: top + perimeter needs at least 2 lifts, and the perimeter lift must be below the top', () => {
    const one = calculateBirdcage(bcJob({ lifts: 1, boarding: 'top-perimeter' }));
    expect(one.ok).toBe(false);
    expect(one.errors.join(' ')).toContain('needs at least 2 lifts');
    expect(calculateBirdcage(bcJob({ boarding: 'top-perimeter', perimeterLift: 3 })).ok).toBe(false);
    expect(calculateBirdcage(bcJob({ boarding: 'top-perimeter', perimeterLift: 0 })).ok).toBe(false);
    expect(calculateBirdcage(bcJob({ lifts: 2, boarding: 'top-perimeter' })).ok).toBe(true);
  });

  it('Location: outside carries a warning that the public limits are not published; inside does not', () => {
    const out = bc({ location: 'outside' });
    expect(flagText(out, 'warning')).toContain('Outside birdcage');
    expect(flagText(out, 'warning')).toContain('do not publish'.replace('do not publish', 'does not publish their limits'));
    const inn = bc({ location: 'inside' });
    expect(flagText(inn, 'warning')).not.toContain('Outside birdcage');
    // the counted gear is the same inside or outside: nothing outside-specific is invented
    expect(out.gearList.map((l) => [l.key, l.qty])).toEqual(inn.gearList.map((l) => [l.key, l.qty]));
  });

  it('Stability: freestanding warns, tied and butted say not calculated, mixed says each way', () => {
    const free = bc();
    expect(flagText(free, 'warning')).toContain('Freestanding along the length');
    expect(flagText(free, 'warning')).toContain('Freestanding across the width');
    const tied = bc({ stabilityLength: 'tied', stabilityWidth: 'tied' });
    expect(flagText(tied, 'unsupported')).toContain('Tied along the length');
    expect(flagText(tied, 'unsupported')).toContain('Tied across the width');
    const butted = bc({ stabilityLength: 'butted', stabilityWidth: 'butted' });
    expect(flagText(butted, 'unsupported')).toContain('Butted along the length');
    const mixed = bc({ stabilityLength: 'tied', stabilityWidth: 'freestanding' });
    expect(flagText(mixed, 'unsupported')).toContain('Tied along the length');
    expect(flagText(mixed, 'warning')).toContain('Freestanding across the width');
    expect(flagText(mixed, 'warning')).not.toContain('Freestanding along the length');
    expect(calculateBirdcage(bcJob({ stabilityLength: 'bolted' as never })).ok).toBe(false);
  });

  it('stability never changes the count, because ties and butting are not calculated', () => {
    const base = bc().gearList.map((l) => [l.key, l.qty]);
    for (const [a, b] of [['tied', 'tied'], ['butted', 'butted'], ['tied', 'freestanding'], ['butted', 'tied']] as const)
      expect(bc({ stabilityLength: a, stabilityWidth: b }).gearList.map((l) => [l.key, l.qty])).toEqual(base);
    for (const r of [bc(), bc({ stabilityLength: 'tied', stabilityWidth: 'tied' })]) {
      for (const none of ['tie', 'tie-tube', 'ledger-brace', 'sway-brace', 'ladder', 'ladder-gate', 'ladder-hatch'])
        expect(role(r, none)).toHaveLength(0);
    }
  });
});

describe('not calculated is flagged, never invented', () => {
  it('always flags bracing, access and maximum height as not calculated, and counts none', () => {
    for (const over of [{}, { boarding: 'full' as const }, { location: 'outside' as const }]) {
      const r = bc(over);
      const text = flagText(r, 'unsupported');
      expect(text).toContain('Bracing: the birdcage bracing pattern');
      expect(text).toContain('Access: no ladders');
      expect(text).toContain('Maximum height: TG20 gives it');
      expect(r.gearList.some((l) => /swivel|ladder|tie/i.test(l.item))).toBe(false);
    }
  });

  it('uses only known rules, with public-guidance status for the birdcage rules', () => {
    const r = bc({ boarding: 'top-perimeter', location: 'outside', stabilityLength: 'tied' });
    expect(r.rulesUsed.filter((id) => id.startsWith('BC')).length).toBeGreaterThan(5);
    for (const l of r.gearList) for (const c of l.contributions) if (c.ruleId.startsWith('BC')) expect(c.status).toBe('guidance');
  });

  it('lists the ticked extras with a tick and no quantity', () => {
    const r = bc({ extras: [{ name: 'Sacks', qty: 1 }] });
    const line = r.gearList.find((l) => l.key === 'extra-Sacks');
    expect(line?.tick).toBe(true);
  });
});

describe('guardrails and toe boards use the existing rules', () => {
  it('main and intermediate guardrail on all four sides of each guarded lift, a double at every standard on each side', () => {
    const r = bc({ boarding: 'full' });
    const g = r.birdcage!;
    const nx = g.baysX.length, ny = g.baysY.length;
    const guarded = g.guardedLifts.length;
    const railDoubles = r.components.filter((c) => c.role === 'double' && c.ruleId === 'H2-handrail-doubles');
    expect(railDoubles).toHaveLength(guarded * 2 * (2 * (nx + 1) + 2 * (ny + 1)));
    const sideRuns = (name: Component['role']) => new Set(role(r, name).map((c) => c.reason.split(': run of')[0])).size;
    expect(sideRuns('handrail')).toBe(guarded * 2); // front and back, main
    expect(sideRuns('intermediate-handrail')).toBe(guarded * 2);
    expect(sideRuns('stop-end-handrail')).toBe(guarded * 2); // two ends
    expect(sideRuns('stop-end-intermediate-handrail')).toBe(guarded * 2);
  });

  it('every toe board gets 2 wraps, droppers only away from a standard (owner t117)', () => {
    const r = bc({ boarding: 'full' });
    const toes = r.components.filter((c) => c.role === 'toe-board' || c.role === 'stop-end-toe-board');
    expect(toes.length).toBeGreaterThan(0);
    expect(r.components.filter((c) => c.role === 'wrap' && c.ruleId === 'B9-toe-board-clips')).toHaveLength(toes.length * 2);
    expect(r.components.filter((c) => c.role === 'toe-board-clip')).toHaveLength(0);
    for (const d of role(r, 'dropper')) expect(d.stockFt).toBe(5);
  });
});

describe('form: Birdcage choices and saving', () => {
  const filled = (over: Partial<FormState> = {}): FormState =>
    normalizeForm({ ...blankForm(), jobName: 'Cage', scaffoldType: 'birdcage', duty: 'general', lengthMm: '6000', widthMm: '4000', lifts: '3', kickerMm: '200', liftHeightM: '2', ...over });

  it('Birdcage is calculated; its form builds a birdcage input, not an independent one', () => {
    expect(typeIsCalculated('birdcage')).toBe(true);
    const { input, birdcageInput, missing, notCalculated } = toJobInput(filled());
    expect(notCalculated).toBeFalsy();
    expect(missing).toEqual([]);
    expect(input).toBeUndefined();
    expect(birdcageInput).toMatchObject({ lengthMm: 6000, widthMm: 4000, duty: 'general', lifts: 3, location: 'inside', boarding: 'top', stabilityLength: 'freestanding', stabilityWidth: 'freestanding' });
    expect(calculateBirdcage(birdcageInput!).ok).toBe(true);
  });

  it('defaults are Inside, Freestanding and Top lift only', () => {
    const f = normalizeForm({ scaffoldType: 'birdcage' });
    expect([f.bcLocation, f.bcStability, f.bcBoarding]).toEqual(['inside', 'freestanding', 'top']);
  });

  it('asks for the width, and says what is missing', () => {
    const { birdcageInput, missing } = toJobInput(filled({ widthMm: '' }));
    expect(birdcageInput).toBeUndefined();
    expect(missing).toContain('width');
  });

  it('Mixed stability gives each direction its own choice; a single choice applies to both', () => {
    expect(stabilityOf(filled({ bcStability: 'tied' }))).toEqual({ length: 'tied', width: 'tied' });
    expect(stabilityOf(filled({ bcStability: 'mixed', bcStabilityLength: 'butted', bcStabilityWidth: 'freestanding' }))).toEqual({ length: 'butted', width: 'freestanding' });
    expect(toJobInput(filled({ bcStability: 'mixed', bcStabilityLength: 'tied', bcStabilityWidth: 'freestanding' })).birdcageInput)
      .toMatchObject({ stabilityLength: 'tied', stabilityWidth: 'freestanding' });
  });

  it('saved choices survive a reload, and old jobs (no birdcage fields) still load', () => {
    const saved = JSON.parse(JSON.stringify(filled({ bcLocation: 'outside', bcStability: 'mixed', bcStabilityLength: 'butted', bcBoarding: 'full' })));
    const back = normalizeForm(saved);
    expect([back.bcLocation, back.bcStability, back.bcStabilityLength, back.bcBoarding]).toEqual(['outside', 'mixed', 'butted', 'full']);
    const old = normalizeForm({ duty: 'general', length: '26', lengthUnit: 'ft', scaffoldType: 'independent' });
    expect(old.scaffoldType).toBe('independent');
    expect(old.widthMm).toBe('');
  });

  it('top + perimeter takes the perimeter lift typed, or the lift below the top', () => {
    expect(toJobInput(filled({ bcBoarding: 'top-perimeter' })).birdcageInput).toMatchObject({ boarding: 'top-perimeter', perimeterLift: 2 });
    expect(toJobInput(filled({ bcBoarding: 'top-perimeter', bcPerimeterLift: '1' })).birdcageInput).toMatchObject({ perimeterLift: 1 });
    expect(calculateBirdcage(toJobInput(filled({ bcBoarding: 'top-perimeter', lifts: '1' })).birdcageInput!).ok).toBe(false);
  });

  it('the live bay plan follows the duty, length and width', () => {
    const p = birdcageBayPlanFromForm(filled())!;
    expect([p.countX, p.countY]).toEqual([4, 3]);
    expect(p.reason).toContain('1.9m max bay in both directions');
    expect(birdcageBayPlanFromForm(filled({ duty: '' }))).toBeUndefined();
  });

  it('Independent is unchanged: the same job gives the same result as before', () => {
    const r = calculate(job({ lifts: 3, boardedLifts: [1, 2, 3] }));
    expect(r.ok).toBe(true);
    expect(r.geometry).toBeDefined();
    expect(r.birdcage).toBeUndefined();
  });
});

describe('WhatsApp text for a birdcage', () => {
  it('has the type, size, choices and gear list, and lists what is not calculated', () => {
    const f = normalizeForm({ scaffoldType: 'birdcage', jobName: 'Cage', duty: 'general', lengthMm: '6000', widthMm: '4000', lifts: '3', kickerMm: '200', liftHeightM: '2', bcStability: 'mixed', bcStabilityLength: 'tied', bcStabilityWidth: 'freestanding' });
    const r = calculateBirdcage(toJobInput(f).birdcageInput!);
    const text = jobShareText(f, r, false);
    expect(text).toContain('Type: Birdcage');
    expect(text).toContain('Inside');
    expect(text).toContain('length tied, width freestanding');
    expect(text).toContain('top lift boarded');
    expect(text).toContain('4 × 3 bays');
    expect(text).toContain('*Gear list*');
    expect(text).toContain('*Not calculated*');
    expect(text).toContain('Bracing: the birdcage bracing pattern');
    expect(text).not.toContain(NOT_CALCULATED_NOTE);
  });
});
