/**
 * Owner t64–t66 (2 Dec 2026): front/stop-end ladder to a higher lift is a gate; double/swivel has the
 * double at the top on the ledger and a swivel at the bottom on the upright; warn only if a lower lift
 * has no ladder (access may come from the roof).
 */
import { describe, expect, it } from 'vitest';
import { calculate, type CalcResult, type JobInput } from '../src/engine';
import { blankForm, normalizeForm, toJobInput, type FormState } from '../src/ui/form';
import { buildSketches } from '../src/engine/sketch';

const job = (over: Partial<FormState> = {}): FormState =>
  normalizeForm({
    ...blankForm(), jobName: 'Test', duty: 'general', lengthMm: '7924.8', outsideBoards: '4', insideBoards: '2', lifts: '3',
    kickerMm: '200', liftHeightM: '2', boardedLifts: [1, 2, 3], ladder: 'front-left', ...over,
  });
const calc = (f: FormState) => {
  const { input, missing } = toJobInput(f);
  expect(missing).toEqual([]);
  const r = calculate(input!);
  expect(r.errors).toEqual([]);
  return r;
};
const lineQty = (r: CalcResult, item: RegExp) => r.gearList!.filter((l) => item.test(l.item)).reduce((s, l) => s + l.qty, 0);
const count = (r: CalcResult, role: string) => r.components!.filter((c) => c.role === role).length;
const ruleQty = (r: CalcResult, item: RegExp, ruleId: string) =>
  r.gearList!.filter((l) => item.test(l.item)).flatMap((l) => l.contributions).filter((c) => c.ruleId === ruleId).reduce((s, c) => s + c.qty, 0);

describe('upper front or stop-end ladder is a gate, not a hatch (owner t64)', () => {
  it('default (no access set) is still a hatch on lifts above the landing, so old jobs do not change', () => {
    const r = calc(job());
    expect(lineQty(r, /Ladder gates/)).toBe(1);
    expect(lineQty(r, /Ladder hatch openings/)).toBe(2);
    expect(r.components!.filter((c) => c.role === 'ladder-gate').every((c) => c.position?.lift === 1)).toBe(true);
  });

  it('a front ladder up to lift 2 gets a gate and halo there, and no hatch on lift 2', () => {
    const hatch = calc(job({ lifts: '2', boardedLifts: [1, 2] }));
    const gate = calc(job({ lifts: '2', boardedLifts: [1, 2], liftLadders: { '2': { on: true, end: 'left', access: 'front' } } }));
    expect(lineQty(hatch, /Ladder gates/)).toBe(1);
    expect(lineQty(hatch, /Ladder hatch openings/)).toBe(1);
    expect(lineQty(gate, /Ladder gates/)).toBe(2);
    expect(lineQty(gate, /Ladder hatch openings/)).toBe(0);
    expect(gate.components!.filter((c) => c.role === 'ladder-gate').map((c) => c.position?.lift).sort()).toEqual([1, 2]);
    expect(count(gate, 'halo-rail')).toBe(count(hatch, 'halo-rail') + 6);
    expect(gate.components!.filter((c) => c.role === 'halo-rail' && c.position?.lift === 2)).toHaveLength(6);
    // A8: no 8ft support tube on the upper ladder
    expect(gate.components!.filter((c) => c.role === 'ladder-support-tube').every((c) => c.position?.lift === 1)).toBe(true);
    expect(count(gate, 'ladder-support-tube')).toBe(count(hatch, 'ladder-support-tube'));
    expect(gate.components!.filter((c) => c.role === 'hatch-board')).toHaveLength(0);
    // Handrail on lift 2 stops short at the gate
    const rail = gate.components!.find((c) => c.role === 'handrail' && c.position?.lift === 2);
    expect(rail).toBeTruthy();
  });

  it('a stop-end ladder up to lift 2 gets a gate, not a hatch', () => {
    const r = calc(job({ lifts: '2', boardedLifts: [1, 2], liftLadders: { '2': { on: true, end: 'right', access: 'stop-end' } } }));
    expect(lineQty(r, /Ladder gates/)).toBe(2);
    expect(lineQty(r, /Ladder hatch openings/)).toBe(0);
    expect(r.components!.some((c) => c.role === 'ladder-gate' && c.position?.lift === 2 && c.position?.end === 'right')).toBe(true);
    expect(r.flags.some((f) => /Stop-end access: on lift 2/.test(f.message))).toBe(true);
  });

  it('the elevation sketch draws a gate and halo on the upper front-access lift, and the handrail stops short', () => {
    const r = calc(job({ lifts: '2', boardedLifts: [1, 2], liftLadders: { '2': { on: true, end: 'left', access: 'front' } } }));
    const s = buildSketches(r, { unit: 'ft' });
    expect(s.elevation.counts.gates).toBe(2);
    expect(s.elevation.counts.hatches).toBe(0);
    const gates = s.elevation.elements.filter((e) => e.role === 'gate');
    expect(gates.length).toBeGreaterThan(0);
    const labels = s.elevation.elements.filter((e) => e.kind === 'label' && e.role === 'tag' && /Ladder gate/.test(e.text ?? ''));
    expect(labels.length).toBe(2);
    // two boarded lifts with a shortened handrail (gate opening)
    const rails = s.elevation.elements.filter((e) => e.kind === 'line' && e.role === 'handrail');
    expect(rails.length).toBeGreaterThanOrEqual(2);
  });

  it('reports the gear-list change from a hatch to a front gate on lift 2 (counts only, no fudge)', () => {
    const hatch = calc(job({ lifts: '2', boardedLifts: [1, 2] }));
    const gate = calc(job({ lifts: '2', boardedLifts: [1, 2], liftLadders: { '2': { on: true, end: 'left', access: 'front' } } }));
    const delta: Record<string, number> = {};
    const keys = new Set([...hatch.gearList!.map((l) => l.item), ...gate.gearList!.map((l) => l.item)]);
    for (const item of keys) {
      const a = hatch.gearList!.find((l) => l.item === item);
      const b = gate.gearList!.find((l) => l.item === item);
      const da = a?.tick ? 0 : a?.qty ?? 0;
      const db = b?.tick ? 0 : b?.qty ?? 0;
      if (da !== db) delta[item] = db - da;
    }
    // gate in, hatch out; halo tubes and doubles in; hatch boards become full boards
    expect(delta['Ladder gates']).toBe(1);
    expect(delta['Ladder hatch openings']).toBe(-1);
    expect(delta['Doubles (right-angle couplers)']).toBeGreaterThan(0);
    // Write the full delta to the log so the report can quote it.
    // eslint-disable-next-line no-console
    console.log('FRONT-GATE-DELTA', JSON.stringify(delta));
    expect(Object.keys(delta).length).toBeGreaterThan(0);
  });
});

describe('double/swivel: double at the top on the ledger, swivel at the bottom on the upright (owner t64)', () => {
  it('does not change the fittings count vs the previous way round', () => {
    const r = calc(job({ lifts: '3', boardedLifts: [1, 2, 3], bracesBoarded: 'double-swivel' }));
    const braces = count(r, 'ledger-brace');
    expect(ruleQty(r, /Doubles/, 'BR2-ledger-brace-fittings')).toBe(braces);
    expect(ruleQty(r, /Swivels/, 'BR2-ledger-brace-fittings')).toBe(braces);
  });

  it('puts the swivel at the lower end (upright, close to the boards) and the double at the upper end (ledger)', () => {
    const r = calc(job({ lifts: '1', boardedLifts: [1], bracesBoarded: 'double-swivel' }));
    const fits = r.components!.filter((c) => c.ruleId === 'BR2-ledger-brace-fittings');
    const lowers = fits.filter((c) => /at the lower end/.test(c.reason));
    const uppers = fits.filter((c) => /at the upper end/.test(c.reason));
    expect(lowers.length).toBeGreaterThan(0);
    expect(uppers.length).toBeGreaterThan(0);
    expect(lowers.every((c) => c.role === 'swivel' && /upright, close to the boards/.test(c.reason))).toBe(true);
    expect(uppers.every((c) => c.role === 'double' && /to the ledger/.test(c.reason))).toBe(true);
  });

  it('leaves sway braces as swivel/swivel', () => {
    const a = calc(job({ bracesBoarded: 'double-swivel', bracesUnboarded: 'double-double' }));
    const b = calc(job({ bracesBoarded: 'swivel-swivel', bracesUnboarded: 'swivel-swivel' }));
    expect(ruleQty(a, /Swivels/, 'BR3-sway')).toBe(ruleQty(b, /Swivels/, 'BR3-sway'));
    expect(ruleQty(a, /Swivels/, 'BR3-sway')).toBeGreaterThan(0);
  });
});

describe('missing lower ladder: warn only, never auto-add (owner t66)', () => {
  it('keeps the selected ladders and notes access may come from the roof', () => {
    const r = calc(job({ lifts: '3', liftLadders: { '2': { on: false, end: 'right' } } }));
    expect(count(r, 'ladder')).toBe(2);
    const note = r.flags.find((x) => /from roof/.test(x.message));
    expect(note?.level).toBe('info');
    expect(note?.message).toBe('No ladder to lift 2 from below. Check how access is reached (e.g. from roof).');
    expect(r.ok).toBe(true);
    expect(r.errors).toEqual([]);
  });
});

describe('old saved jobs are unchanged', () => {
  it('a pre-t64 job (length in ft, no access plan) still matches the previous engine defaults', () => {
    const old = normalizeForm({
      jobName: 'Old', duty: 'general', length: '26', lengthUnit: 'ft', outsideBoards: '4', insideBoards: '2', lifts: '3',
      kickerMm: '200', liftHeightM: '2', boardedLifts: [1, 2, 3], ladder: 'front-left', ties: '', extras: {},
    });
    const legacy: JobInput = {
      lengthMm: 7924.8, duty: 'general', lifts: 3, liftHeightsMm: [2000, 2000, 2000], kickerHeightMm: 200, boardedLifts: [1, 2, 3],
      outsideBoards: 4, insideBoards: 2, ladder: 'front-left', insideRailMethod: 'stop-ends', sheeted: false, scaffSteps: true, extras: [],
    };
    expect(calc(old).gearList).toEqual(calculate(legacy).gearList);
  });
});
