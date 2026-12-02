/**
 * Owner t69 (2 Dec 2026): gap from structure is shown in mm when the job is in metres, and in inches
 * when the job is in feet. The stored value stays in mm. The 225mm inside-rail threshold must not
 * flip because of display rounding. Sheeted is left as it is.
 */
import { describe, expect, it } from 'vitest';
import {
  INSIDE_GAP_LIMIT_HELP, INSIDE_GAP_LIMIT_MM, blankForm, fromGapMm, gapOverLimit, gapUnit, mmString,
  normalizeForm, switchUnit, toGapMm, toJobInput, type FormState,
} from '../src/ui/form';

const job = (over: Partial<FormState> = {}): FormState =>
  normalizeForm({ ...blankForm(), jobName: 'Gap', duty: 'general', lengthMm: '7924.8', outsideBoards: '4', insideBoards: '2', lifts: '1', ...over });

describe('gap units: mm when the job is in m, inches when it is in ft', () => {
  it('follows the job ft/m toggle', () => {
    expect(gapUnit('ft')).toBe('in');
    expect(gapUnit('m')).toBe('mm');
  });

  it('shows 225mm as 225 in millimetres and 8.858 in inches', () => {
    expect(fromGapMm(225, 'mm')).toBe('225');
    expect(fromGapMm('225', 'mm')).toBe('225');
    expect(fromGapMm(225, 'in')).toBe('8.858');
    expect(fromGapMm(300, 'in')).toBe('11.811');
    expect(fromGapMm('', 'in')).toBe('');
    expect(INSIDE_GAP_LIMIT_MM).toBe(225);
    expect(INSIDE_GAP_LIMIT_HELP).toBe('225mm / 8 7/8in');
  });

  it('parses millimetres and decimal or fractional inches into mm', () => {
    expect(toGapMm('225', 'mm')).toBe(225);
    expect(toGapMm('225mm', 'mm')).toBe(225);
    expect(toGapMm('300 mm', 'mm')).toBe(300);
    expect(toGapMm('', 'mm')).toBeNaN();
    expect(mmString(toGapMm('8.858', 'in'))).toBe('225');
    expect(toGapMm('8 7/8', 'in')).toBeCloseTo(8.875 * 25.4, 10);
    expect(toGapMm('8-7/8', 'in')).toBeCloseTo(8.875 * 25.4, 10);
    expect(toGapMm('8 7/8in', 'in')).toBeCloseTo(8.875 * 25.4, 10);
    expect(toGapMm('8 7/8"', 'in')).toBeCloseTo(8.875 * 25.4, 10);
    expect(toGapMm('7/8', 'in')).toBeCloseTo(0.875 * 25.4, 10);
    expect(toGapMm('abc', 'in')).toBeNaN();
  });

  it('switching ft and m does not change the stored gap', () => {
    let f = job({ insideGapMm: '225', lengthUnit: 'ft' });
    expect(fromGapMm(f.insideGapMm, gapUnit(f.lengthUnit))).toBe('8.858');
    f = switchUnit(f, 'm');
    expect(f.insideGapMm).toBe('225');
    expect(fromGapMm(f.insideGapMm, gapUnit(f.lengthUnit))).toBe('225');
    f = switchUnit(f, 'ft');
    expect(f.insideGapMm).toBe('225');
    expect(fromGapMm(f.insideGapMm, gapUnit(f.lengthUnit))).toBe('8.858');
    for (let i = 0; i < 50; i++) f = switchUnit(f, i % 2 ? 'm' : 'ft');
    expect(f.insideGapMm).toBe('225');
  });

  it('inch display of any 0.1mm gap from 0 to 500mm round-trips with no drift', () => {
    for (let k = 0; k <= 5000; k++) {
      const mm = k / 10;
      const shown = fromGapMm(mm, 'in');
      const back = mmString(toGapMm(shown, 'in'));
      expect(back).toBe(mmString(mm));
    }
  });
});

describe('inside-rail threshold stays on stored mm, not the rounded inch display', () => {
  it('225mm does not bring up the rail; 225.1mm does, in both units', () => {
    expect(gapOverLimit('225')).toBe(false);
    expect(gapOverLimit(225)).toBe(false);
    expect(gapOverLimit('')).toBe(false);
    expect(gapOverLimit(undefined)).toBe(false);
    expect(gapOverLimit('225.1')).toBe(true);
    expect(gapOverLimit('300')).toBe(true);
    const at = job({ insideGapMm: '225' });
    const over = job({ insideGapMm: '225.1' });
    for (const unit of ['ft', 'm'] as const) {
      expect(gapOverLimit(switchUnit(at, unit).insideGapMm)).toBe(false);
      expect(gapOverLimit(switchUnit(over, unit).insideGapMm)).toBe(true);
    }
  });

  it('re-parsing the inch display of 225mm and 225.1mm does not flip the rail', () => {
    for (const mm of [224.9, 225, 225.1, 226]) {
      const shown = fromGapMm(mm, 'in');
      const stored = mmString(toGapMm(shown, 'in'));
      expect(gapOverLimit(stored)).toBe(mm > 225);
    }
  });

  it('every 0.1mm step keeps the same side of 225mm after an inch round-trip', () => {
    for (let k = 0; k <= 5000; k++) {
      const mm = k / 10;
      const stored = mmString(toGapMm(fromGapMm(mm, 'in'), 'in'));
      expect(gapOverLimit(stored)).toBe(mm > 225);
    }
  });

  it('8 7/8in is a little over 225mm, so the rail comes up (the fraction is help text only)', () => {
    const stored = mmString(toGapMm('8 7/8', 'in'));
    expect(Number(stored)).toBeGreaterThan(225);
    expect(gapOverLimit(stored)).toBe(true);
  });

  it('toJobInput keeps the canonical millimetre gap', () => {
    const filled = {
      ...job({ insideGapMm: '225', lengthUnit: 'ft' }),
      kickerMm: '200', liftHeightM: '2', boardedLifts: [1], ladder: 'front-left' as const,
    };
    const { input, missing } = toJobInput(filled);
    expect(missing).toEqual([]);
    expect(input!.insideGapMm).toBe(225);
    const over = toJobInput({ ...filled, insideGapMm: '300' });
    expect(over.input!.insideGapMm).toBe(300);
  });
});
