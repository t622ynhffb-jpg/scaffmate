/**
 * Owner t68 (2 Dec 2026): put all six old-app scaffold types back. Only Independent is calculated.
 * Other types must not fall back to an independent gear list.
 * OWNER RULE CHANGE 2 Dec 2026 (t90): Tower removed from the list; saved tower jobs load as Other.
 */
import { describe, expect, it } from 'vitest';
import { calculate } from '../src/engine';
import {
  DESIGN_NEEDED_NOTE, NOT_CALCULATED_NOTE, SCAFFOLD_TYPES, blankForm, normalizeForm, normalizeScaffoldType, scaffoldTypeLabel,
  toJobInput, typeIsCalculated, type FormState,
} from '../src/ui/form';
import { jobShareText } from '../src/ui/share';

const filled = (over: Partial<FormState> = {}): FormState =>
  normalizeForm({
    ...blankForm(), jobName: 'Test', duty: 'general', lengthMm: '7924.8', outsideBoards: '4', insideBoards: '2', lifts: '3',
    kickerMm: '200', liftHeightM: '2', boardedLifts: [1, 2, 3], ladder: 'front-left', ...over,
  });

describe('scaffold types; only Independent is calculated', () => {
  it('lists the remaining types, and only Independent is calculated', () => {
    // OWNER RULE CHANGE 2 Dec 2026 (t90): Tower removed from the type list.
    expect(SCAFFOLD_TYPES.map((t) => t.value)).toEqual(['independent', 'staircase', 'birdcage', 'cantilever', 'loading-bay', 'other']);
    // OWNER t93 (3 Dec 2026): Birdcage is now calculated (public TG20 rules). OWNER t101: Cantilever and Loading bay too.
    expect(SCAFFOLD_TYPES.filter((t) => t.calculated).map((t) => t.value)).toEqual(['independent', 'birdcage', 'cantilever', 'loading-bay']);
    expect(typeIsCalculated('staircase')).toBe(false);
    expect(typeIsCalculated('independent')).toBe(true);
  });

  it('marks uncalculated types in the dropdown label, including Staircase', () => {
    expect(scaffoldTypeLabel('independent', true)).toBe('Independent · tube & fitting');
    expect(scaffoldTypeLabel('staircase', true)).toBe('Staircase · design needed: worked out from the drawing');
    expect(scaffoldTypeLabel('staircase')).toBe('Staircase · design needed: worked out from the drawing');
    expect(scaffoldTypeLabel('birdcage', true)).toBe('Birdcage · tube & fitting');
    expect(scaffoldTypeLabel('tower', true)).toBe('Other / design-specific · not calculated yet');
    expect(scaffoldTypeLabel('cantilever', true)).toBe('Cantilever · tube & fitting');
    expect(scaffoldTypeLabel('loading-bay', true)).toBe('Loading bay · tube & fitting');
    expect(scaffoldTypeLabel('other', true)).toBe('Other / design-specific · not calculated yet');
    expect(NOT_CALCULATED_NOTE).toBe('Not calculated yet: rules needed');
  });

  it('does not return an Independent job input for a fully filled non-calculated type', () => {
    for (const type of ['staircase', 'other'] as const) {
      const { input, missing, notCalculated } = toJobInput(filled({ scaffoldType: type }));
      expect(notCalculated).toBe(true);
      expect(missing).toEqual([]);
      expect(input).toBeUndefined();
    }
  });

  it('still calculates Independent when the job is filled in', () => {
    const { input, missing, notCalculated } = toJobInput(filled());
    expect(notCalculated).toBeFalsy();
    expect(missing).toEqual([]);
    const r = calculate(input!);
    expect(r.ok).toBe(true);
    expect(r.gearList!.length).toBeGreaterThan(0);
  });

  it('loads an old saved job as Independent, and never turns an unknown type into Independent', () => {
    expect(normalizeForm({ duty: 'general', length: '26', lengthUnit: 'ft' }).scaffoldType).toBe('independent');
    expect(normalizeScaffoldType('independent')).toBe('independent');
    expect(normalizeScaffoldType('birdcage')).toBe('birdcage');
    expect(normalizeScaffoldType('cantilever')).toBe('cantilever');
    expect(normalizeScaffoldType('unknown-new-system')).toBe('other');
    expect(normalizeForm({ scaffoldType: 'unknown-new-system' }).scaffoldType).toBe('other');
    const { input, notCalculated } = toJobInput(filled({ scaffoldType: normalizeScaffoldType('unknown-new-system') }));
    expect(notCalculated).toBe(true);
    expect(input).toBeUndefined();
  });

  it('WhatsApp text for a non-calculated type has the type and the note, and no gear quantities', () => {
    const f = filled({ scaffoldType: 'other', address: '10 Example Road' });
    const independent = calculate(toJobInput(filled()).input!);
    const text = jobShareText(f, independent, false); // even if a leftover result is passed, it must not be used
    expect(text).toContain('Type: Other / design-specific');
    expect(text).toContain(NOT_CALCULATED_NOTE);
    expect(text).not.toContain('Gear list');
    expect(text).not.toMatch(/\d+ ×/);
    for (const l of independent.gearList!) expect(text).not.toContain(l.item);
  });

  it('WhatsApp text for a staircase says design needed and counts no gear', () => {
    const f = filled({ scaffoldType: 'staircase' });
    const text = jobShareText(f, calculate(toJobInput(filled()).input!), false);
    expect(text).toContain('Type: Staircase · design needed: worked out from the drawing');
    expect(text).toContain(DESIGN_NEEDED_NOTE);
    expect(text).not.toContain('Gear list');
    expect(text).not.toMatch(/\d+ ×/);
  });

  it('Independent share text still includes the type and the gear list', () => {
    const f = filled();
    const r = calculate(toJobInput(f).input!);
    const text = jobShareText(f, r, false);
    expect(text).toContain('Type: Independent · tube & fitting');
    expect(text).not.toContain(NOT_CALCULATED_NOTE);
    expect(text).toContain(r.gearList![0].item);
  });
});
