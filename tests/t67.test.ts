/**
 * Owner t67 (2 Dec 2026): ladders should ideally always go at the opposite end to the one below.
 * Defaults follow the nearest ladder below; a user's own choice is kept; same end is an info note, not an error.
 */
import { describe, expect, it } from 'vitest';
import { calculate } from '../src/engine';
import { buildSketches } from '../src/engine/sketch';
import {
  blankForm, defaultHatchEnd, liftLadderOf, nearestLadderEndBelow, normalizeForm, toJobInput, type FormState,
} from '../src/ui/form';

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
const endsOf = (r: ReturnType<typeof calc>) =>
  r.components!.filter((c) => c.role === 'ladder').map((c) => ({ lift: c.position?.lift, end: c.position?.end }));

describe('default end is the opposite of the nearest ladder below', () => {
  it('on a 3-lift job with a front-left ground ladder, lift 2 is right and lift 3 is left', () => {
    const f = job();
    expect(nearestLadderEndBelow(f, 2)).toBe('left');
    expect(defaultHatchEnd(f, 2)).toBe('right');
    expect(defaultHatchEnd(f, 3)).toBe('left');
    expect([2, 3].map((l) => liftLadderOf(f, l).end)).toEqual(['right', 'left']);
    expect(endsOf(calc(f))).toEqual([
      { lift: 1, end: 'left' },
      { lift: 2, end: 'right' },
      { lift: 3, end: 'left' },
    ]);
  });

  it('skips a lift with no ladder: lift 3 defaults opposite the ground ladder, not a missing lift 2', () => {
    const f = job({ liftLadders: { '2': { on: false, end: 'right', endManual: false } } });
    expect(liftLadderOf(f, 2).on).toBe(false);
    expect(defaultHatchEnd(f, 3)).toBe('right');
    expect(liftLadderOf(f, 3).end).toBe('right');
    const r = calc(f);
    expect(endsOf(r)).toEqual([
      { lift: 1, end: 'left' },
      { lift: 3, end: 'right' },
    ]);
  });

  it('when the ground ladder moves to the right, unset ends above follow (lift 2 left, lift 3 right)', () => {
    const f = job({ ladder: 'front-right' });
    expect([2, 3].map((l) => liftLadderOf(f, l).end)).toEqual(['left', 'right']);
    expect(endsOf(calc(f))).toEqual([
      { lift: 1, end: 'right' },
      { lift: 2, end: 'left' },
      { lift: 3, end: 'right' },
    ]);
  });

  it('a manual end is kept when the ladder below changes', () => {
    const f = job({ ladder: 'front-right', liftLadders: { '2': { on: true, end: 'right', endManual: true, access: 'internal' } } });
    expect(liftLadderOf(f, 2).end).toBe('right');
    expect(liftLadderOf(f, 3).end).toBe('left'); // still follows lift 2's kept end
    const r = calc(f);
    expect(endsOf(r).find((x) => x.lift === 2)).toEqual({ lift: 2, end: 'right' });
    expect(r.flags.some((x) => x.level === 'info' && /Lift 2 ladder is at the same end as the one below/.test(x.message))).toBe(true);
  });
});

describe('same end as the one below: info note, not an error, counts stay correct', () => {
  it('flags an info note when the user puts a ladder on the same end as the one below', () => {
    const f = job({ liftLadders: { '2': { on: true, end: 'left', endManual: true, access: 'internal' } } });
    const r = calc(f);
    expect(r.ok).toBe(true);
    expect(r.errors).toEqual([]);
    expect(r.components!.filter((c) => c.role === 'ladder')).toHaveLength(3);
    const note = r.flags.find((x) => /same end as the one below/.test(x.message));
    expect(note?.level).toBe('info');
    expect(note?.message).toBe('Lift 2 ladder is at the same end as the one below. Ideally use the opposite end.');
    expect(endsOf(r).find((x) => x.lift === 2)?.end).toBe('left');
    // lift 3 still defaults opposite lift 2, so no note there
    expect(r.flags.some((x) => /Lift 3 ladder is at the same end/.test(x.message))).toBe(false);
  });

  it('does not flag when ends alternate', () => {
    const r = calc(job());
    expect(r.flags.some((x) => /same end as the one below/.test(x.message))).toBe(false);
  });
});

describe('sketches show the alternating ends', () => {
  it('3-lift front-left job: hatches at right then left, matching the engine', () => {
    const r = calc(job());
    const s = buildSketches(r, { unit: 'ft' });
    const hatchEnds = r.components!.filter((c) => c.role === 'ladder-hatch').map((c) => ({ lift: c.position?.lift, end: c.position?.end }));
    expect(hatchEnds).toEqual([
      { lift: 2, end: 'right' },
      { lift: 3, end: 'left' },
    ]);
    expect(s.elevation.counts.hatches).toBe(2);
    expect(s.elevation.counts.gates).toBe(1);
    const tags = s.elevation.elements.filter((e) => e.kind === 'label' && e.role === 'tag').map((e) => ('text' in e ? e.text : ''));
    expect(tags.some((t) => /Ladder gate/.test(t ?? ''))).toBe(true);
    expect(tags.filter((t) => /Ladder hatch/.test(t ?? '')).length).toBe(2);
  });
});
