/**
 * Owner t90 (2 Dec 2026): remove Tower from the type list.
 * Saved jobs with type 'tower' must load as Other / design-specific, not calculated, no quantities, no crash.
 */
import { describe, expect, it } from 'vitest';
import { calculate } from '../src/engine';
import {
  NOT_CALCULATED_NOTE, SCAFFOLD_TYPES, blankForm, normalizeForm, normalizeScaffoldType, scaffoldTypeLabel,
  toJobInput, type FormState,
} from '../src/ui/form';
import { jobShareText } from '../src/ui/share';

const filled = (over: Partial<FormState> = {}): FormState =>
  normalizeForm({
    ...blankForm(), jobName: 'Old tower job', duty: 'general', lengthMm: '7924.8', outsideBoards: '4', insideBoards: '2', lifts: '3',
    kickerMm: '200', liftHeightM: '2', boardedLifts: [1, 2, 3], ladder: 'front-left', ...over,
  });

describe('Tower removed from the type list (owner t90)', () => {
  it('is not in the type list', () => {
    expect(SCAFFOLD_TYPES.map((t) => t.value)).not.toContain('tower');
  });

  it('loads a saved job with type tower as Other, with no gear list', () => {
    const f = normalizeForm({ ...filled(), scaffoldType: 'tower' as never });
    expect(f.scaffoldType).toBe('other');
    expect(normalizeScaffoldType('tower')).toBe('other');
    expect(scaffoldTypeLabel(f.scaffoldType, true)).toBe('Other / design-specific · not calculated yet');
    const { input, missing, notCalculated } = toJobInput(f);
    expect(notCalculated).toBe(true);
    expect(missing).toEqual([]);
    expect(input).toBeUndefined();
    const independent = calculate(toJobInput(filled({ scaffoldType: 'independent' })).input!);
    expect(independent.ok).toBe(true);
    const text = jobShareText(f, independent, false);
    expect(text).toContain('Type: Other / design-specific');
    expect(text).toContain(NOT_CALCULATED_NOTE);
    expect(text).not.toMatch(/Type: Tower/);
    expect(text).not.toContain('Gear list');
    expect(text).not.toMatch(/\d+ ×/);
  });
});
