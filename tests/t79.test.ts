/**
 * Owner t79 (2 Dec 2026): bay size is worked out from duty, inside boards, cladding and
 * lift height (the earlier options), not stated from duty alone. The chosen max bay and a
 * one-line reason belong under Bays. Existing confirmed rules only; no new rules.
 */
import { describe, expect, it } from 'vitest';
import { calculate, planMaxBay } from '../src/engine';
import { DUTY_HELP, bayPlanFromForm, formatMaxBay, normalizeForm, type FormState } from '../src/ui/form';

const ft = (n: number) => Math.round(n * 304.8 * 10) / 10;
const job = (over: Partial<FormState> = {}): FormState =>
  normalizeForm({
    jobName: 'Bays', duty: 'light', lengthMm: String(ft(26)), lengthUnit: 'ft',
    outsideBoards: '4', insideBoards: '1', lifts: '1', kickerMm: '200', liftHeightM: '2',
    boardedLifts: [1], ladder: 'front-left', ...over,
  });

describe('max bay from all the earlier options, not duty alone', () => {
  it('shows 2000mm as 2.0m (6ft 7in) and 6ft 7in (2.0m)', () => {
    expect(formatMaxBay(2000, 'm')).toBe('2.0m (6ft 7in)');
    expect(formatMaxBay(2000, 'ft')).toBe('6ft 7in (2.0m)');
    expect(formatMaxBay(2400, 'm')).toBe('2.4m (7ft 10in)');
    expect(formatMaxBay(1800, 'ft')).toBe('5ft 11in (1.8m)');
  });

  it('duty help describes the work, and does not state a bay size', () => {
    expect(DUTY_HELP.general).toMatch(/brickwork/i);
    expect(DUTY_HELP.light).toMatch(/plastering/i);
    expect(DUTY_HELP.heavy).toMatch(/heavy/i);
    for (const text of Object.values(DUTY_HELP)) {
      expect(text).not.toMatch(/2\.0m bays|2\.4m bays|1\.8m bays|longest bay/i);
    }
  });

  it('general purpose is 2.0m because of the duty; inside boards do not change it', () => {
    const p = bayPlanFromForm(job({ duty: 'general', insideBoards: '2', lengthUnit: 'm' }))!;
    expect(p.maxBayMm).toBe(2000);
    expect(p.reason).toBe('2.0m (6ft 7in) max bay: general purpose.');
  });

  it('light duty keeps 2.4m with one inside board, low lifts and no sheeting', () => {
    const p = bayPlanFromForm(job({ duty: 'light', insideBoards: '1', cladding: 'none', lifts: '3', lengthUnit: 'm' }))!;
    expect(p.maxBayMm).toBe(2400);
    expect(p.reason).toBe('2.4m (7ft 10in) max bay: light duty.');
  });

  it('light duty drops to 2.0m with 2 inside boards, sheeting, tins, or a top lift over 10m', () => {
    expect(bayPlanFromForm(job({ insideBoards: '2', lengthUnit: 'm' }))!.reason)
      .toBe('2.0m (6ft 7in) max bay: light duty but 2 inside boards.');
    expect(bayPlanFromForm(job({ cladding: 'sheeting', lengthUnit: 'm' }))!.reason)
      .toBe('2.0m (6ft 7in) max bay: light duty but sheeting.');
    expect(bayPlanFromForm(job({ cladding: 'tins', lengthUnit: 'm' }))!.reason)
      .toBe('2.0m (6ft 7in) max bay: light duty but tins.');
    expect(bayPlanFromForm(job({ cladding: 'netting', insideBoards: '1', lengthUnit: 'm' }))!.maxBayMm).toBe(2400);
    const tall = bayPlanFromForm(job({ lifts: '6', liftHeightM: '2', kickerMm: '200', lengthUnit: 'm' }))!;
    expect(tall.maxBayMm).toBe(2000);
    expect(tall.reason).toBe('2.0m (6ft 7in) max bay: light duty but top lift over 10m.');
    const both = bayPlanFromForm(job({ insideBoards: '2', cladding: 'sheeting', lengthUnit: 'm' }))!;
    expect(both.reason).toBe('2.0m (6ft 7in) max bay: light duty but 2 inside boards and sheeting.');
  });

  it('heavy duty is 1.8m and mentions board transom spacing', () => {
    const p = bayPlanFromForm(job({ duty: 'heavy', lengthUnit: 'm' }))!;
    expect(p.maxBayMm).toBe(1800);
    expect(p.reason).toBe('1.8m (5ft 11in) max bay: heavy duty. Board transoms no more than 0.9m apart.');
  });

  it('updates live when boards, cladding or lift height change, and a typed max overrides', () => {
    let f = job({ duty: 'light', insideBoards: '1', cladding: 'none', lifts: '1', lengthUnit: 'ft' });
    expect(bayPlanFromForm(f)!.maxBayMm).toBe(2400);
    expect(bayPlanFromForm(f)!.reason).toBe('7ft 10in (2.4m) max bay: light duty.');
    f = { ...f, insideBoards: '2' };
    expect(bayPlanFromForm(f)!.reason).toBe('6ft 7in (2.0m) max bay: light duty but 2 inside boards.');
    f = { ...f, insideBoards: '1', cladding: 'sheeting' };
    expect(bayPlanFromForm(f)!.maxBayMm).toBe(2000);
    f = { ...f, cladding: 'none', lifts: '6' };
    expect(bayPlanFromForm(f)!.maxBayMm).toBe(2000);
    f = { ...f, lifts: '1', maxBayM: '2.1' };
    const over = bayPlanFromForm(f)!;
    expect(over.maxBayMm).toBe(2100);
    expect(over.reason).toMatch(/^6ft 11in \(2\.1m\) max bay: set by hand\. Automatic would be 7ft 10in \(2\.4m\): light duty\.$/);
  });

  it('engine max bay matches the form plan, and bay count follows the max', () => {
    const f = job({ duty: 'light', insideBoards: '2', lengthMm: String(ft(26)), lengthUnit: 'ft' });
    const plan = bayPlanFromForm(f)!;
    const r = calculate({
      lengthMm: Number(f.lengthMm), duty: 'light', lifts: 1, liftHeightsMm: [2000], kickerHeightMm: 200,
      boardedLifts: [1], outsideBoards: 4, insideBoards: 2, ladder: 'front-left',
    });
    expect(r.geometry!.maxBayMm).toBe(plan.maxBayMm);
    expect(r.geometry!.maxBayMm).toBe(2000);
    expect(plan.count).toBe(r.geometry!.bays.length);
    expect(plan.eachMm).toBeCloseTo(r.geometry!.bays[0], 6);
    expect(planMaxBay({ duty: 'light', insideBoards: 2, lifts: 1, liftHeightsMm: [2000], kickerHeightMm: 200 }).automaticMaxBayMm).toBe(2000);
  });

  it('works out the max bay before the ladder is filled in', () => {
    const f = job({ ladder: '', boardedLifts: [] });
    const p = bayPlanFromForm(f);
    expect(p).toBeDefined();
    expect(p!.maxBayMm).toBe(2400);
    expect(p!.count).toBeGreaterThan(0);
  });
});
