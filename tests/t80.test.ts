/**
 * Owner t80 (2 Dec 2026): the kicker lift is optional. Default on, matching current
 * behaviour and old saved jobs. When off, only the kicker lift gear is left out
 * (ledgers, transoms, boxed handrail and their fittings). Temporary kicker boards
 * were already never counted. Base plates, sole boards, lifts, braces and the rest stay.
 */
import { describe, expect, it } from 'vitest';
import { buildSketches, calculate, type Component, type JobInput } from '../src/engine';
import { normalizeForm, toJobInput, type FormState } from '../src/ui/form';
import { ft, ofRole, sizes } from './helpers';

const job26x3 = (over: Partial<JobInput> = {}): JobInput => ({
  lengthMm: ft(26), duty: 'general', lifts: 3, liftHeightsMm: [2000, 2000, 2000], kickerHeightMm: 200,
  boardedLifts: [1, 2, 3], outsideBoards: 4, insideBoards: 2, ladder: 'front-left', ...over,
});
const run = (over: Partial<JobInput> = {}) => {
  const r = calculate(job26x3(over));
  expect(r.ok).toBe(true);
  return r;
};
const form = (over: Partial<FormState> = {}) =>
  normalizeForm({
    jobName: 'Kicker', duty: 'general', lengthMm: String(ft(26)), outsideBoards: '4', insideBoards: '2',
    lifts: '3', kickerMm: '200', liftHeightM: '2', boardedLifts: [1, 2, 3], ladder: 'front-left', ...over,
  });

const KICKER_ROLES = new Set(['ledger', 'structural-transom', 'boxed-handrail', 'stop-end-boxed-handrail']);
const isKickerGear = (c: Component, kickerIds: Set<string>) =>
  (c.position.lift === 0 && KICKER_ROLES.has(c.role))
  || (c.kind === 'fitting' && (c.connects ?? []).some((id) => kickerIds.has(id)));

describe('kicker lift is optional (owner t80)', () => {
  it('defaults to on, and old saved jobs without the field still have a kicker', () => {
    expect(normalizeForm({}).kickerWanted).toBe(true);
    expect(normalizeForm({ kickerMm: '200' }).kickerWanted).toBe(true);
    const on = run();
    const explicit = run({ kickerWanted: true });
    expect(on.gearList).toEqual(explicit.gearList);
    expect(ofRole(on, 'ledger', 0).length).toBeGreaterThan(0);
    expect(ofRole(on, 'boxed-handrail', 0).length).toBeGreaterThan(0);
  });

  it('when off, drops only kicker ledgers, transoms, boxed handrails and their fittings', () => {
    const on = run({ kickerWanted: true });
    const off = run({ kickerWanted: false });
    const kickerIds = new Set(on.components.filter((c) => c.position.lift === 0 && KICKER_ROLES.has(c.role)).map((c) => c.id));
    const dropped = on.components.filter((c) => isKickerGear(c, kickerIds));
    const keptOn = on.components.filter((c) => !isKickerGear(c, kickerIds));
    expect(dropped.length).toBeGreaterThan(0);
    expect(ofRole(off, 'ledger', 0)).toHaveLength(0);
    expect(ofRole(off, 'structural-transom', 0)).toHaveLength(0);
    expect(ofRole(off, 'boxed-handrail', 0)).toHaveLength(0);
    expect(ofRole(off, 'stop-end-boxed-handrail', 0)).toHaveLength(0);
    expect(off.components.some((c) => c.position.lift === 0 && KICKER_ROLES.has(c.role))).toBe(false);
    // Base plates, sole boards, scaff steps and all lift-1+ gear stay.
    expect(ofRole(off, 'base-plate')).toHaveLength(ofRole(on, 'base-plate').length);
    expect(ofRole(off, 'sole-board')).toHaveLength(ofRole(on, 'sole-board').length);
    expect(ofRole(off, 'scaff-steps')).toHaveLength(ofRole(on, 'scaff-steps').length);
    for (const lift of [1, 2, 3]) {
      for (const role of ['ledger', 'structural-transom', 'board-transom', 'platform-board', 'toe-board', 'handrail']) {
        expect(ofRole(off, role, lift).length, role + ' lift ' + lift).toBe(ofRole(on, role, lift).length);
      }
    }
    expect(ofRole(off, 'ledger-brace').length).toBe(ofRole(on, 'ledger-brace').length);
    // Everything that was not kicker gear is still there (same roles and stock).
    const sig = (c: Component) => `${c.role}|${c.position.lift ?? ''}|${c.position.row ?? ''}|${c.position.pair ?? ''}|${c.stockFt ?? ''}|${c.kind}`;
    const keptOff = off.components.filter((c) => c.kind !== 'fitting' || !(c.connects ?? []).some((id) => kickerIds.has(id)));
    const keptOnSig = keptOn.filter((c) => c.kind !== 'fitting').map(sig).sort();
    const keptOffSig = off.components.filter((c) => c.kind !== 'fitting').map(sig).sort();
    expect(keptOffSig).toEqual(keptOnSig);
    void keptOff;
  });

  it('26ft three-lift job: reports the kicker gear that drops out when it is turned off', () => {
    const on = run();
    const off = run({ kickerWanted: false });
    const kickerIds = new Set(on.components.filter((c) => c.position.lift === 0 && KICKER_ROLES.has(c.role)).map((c) => c.id));
    const dropped = on.components.filter((c) => isKickerGear(c, kickerIds));
    const tubes = dropped.filter((c) => c.kind === 'tube');
    const fittings = dropped.filter((c) => c.kind === 'fitting');
    expect(sizes(ofRole(on, 'ledger', 0))).toEqual({ 21: 2, 5: 2 });
    expect(sizes(ofRole(on, 'structural-transom', 0))).toEqual({ 5: 5 });
    expect(sizes(ofRole(on, 'boxed-handrail', 0))).toEqual({ 21: 2, 5: 2 });
    expect(sizes(ofRole(on, 'stop-end-boxed-handrail', 0))).toEqual({ 5: 2 });
    expect(tubes).toHaveLength(2 + 2 + 5 + 2 + 2 + 2); // ledgers 4, transoms 5, long boxed 4, stop-end boxed 2
    expect(fittings.length).toBeGreaterThan(0);
    expect(off.components.some((c) => c.position.lift === 0 && KICKER_ROLES.has(c.role))).toBe(false);
    expect(off.geometry!.kickerHeightMm).toBe(0);
    expect(on.geometry!.kickerHeightMm).toBe(200);
  });

  it('sketch omits the kicker label and kicker ledger line when the kicker is off', () => {
    const on = buildSketches(run({ kickerWanted: true }));
    const off = buildSketches(run({ kickerWanted: false }));
    const texts = (s: typeof on) => s.elevation.elements.filter((e) => 'text' in e).map((e) => (e as { text: string }).text);
    expect(texts(on).some((t) => /^Kicker/.test(t))).toBe(true);
    expect(texts(off).some((t) => /^Kicker/.test(t))).toBe(false);
  });

  it('the form does not require a kicker height when the kicker is off, and the bay plan uses 0mm', () => {
    const off = form({ kickerWanted: false, kickerMm: '' });
    const { input, missing } = toJobInput(off);
    expect(missing).not.toContain('kicker height');
    expect(input!.kickerWanted).toBe(false);
    expect(input!.kickerHeightMm).toBe(0);
  });
});
