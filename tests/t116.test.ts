/**
 * Owner t116 (3 Dec 2026): "Gap from the wall says mm but translates to m."
 * The gap is stored in mm, shown in mm when the job is in metres and in inches when it is in feet.
 * It must never be formatted with the job's m/ft converter (225mm must not become 0.23m or 0.7ft).
 * The drawing reader, the form, the 225mm rail threshold, the gear list and the sketch all have to agree.
 */
import { describe, expect, it } from 'vitest';
import { buildSketches, calculate, fmtGap, fmtLen } from '../src/engine';
import { run, ft } from './helpers';
import { applyReading } from '../src/ui/reader';
import {
  blankForm, fromGapMm, fromMm, gapOverLimit, toGapMm, toJobInput, type FormState,
} from '../src/ui/form';

const filled = (over: Partial<FormState> = {}): FormState => ({
  ...blankForm(),
  jobName: 'Gap check', duty: 'general', lengthMm: String(ft(40)),
  outsideBoards: '4', insideBoards: '2', lifts: '3', kickerMm: '200', liftHeightM: '2',
  boardedLifts: [1, 2, 3], ladder: 'front-left', insideGapMm: '225',
  ...over,
});

const drawing = (over: Record<string, unknown> = {}) => ({
  scaffold_type: 'independent', duty: 'general', drawing_unit: 'm',
  length: { value: 12, unit: 'm' }, lifts: 3,
  kicker_height: { value: 200, unit: 'mm' }, lift_height: { value: 2, unit: 'm' },
  boarded_lifts: [1, 2, 3], outside_boards: 4, inside_boards: 2,
  gap_from_structure: { value: 225, unit: 'mm' },
  ground_ladder: 'front-left',
  ...over,
});

describe('fmtGap: mm in metre jobs, inches in feet jobs, never m or ft', () => {
  it('keeps 225mm as 225mm, not 0.23m', () => {
    expect(fmtGap(225, 'm')).toBe('225mm');
    expect(fmtLen(225, 'm')).toBe('0.23m'); // the old (wrong) conversion, for contrast
    expect(fmtGap(225, 'm')).not.toContain('0.23m');
    expect(fmtGap(300, 'm')).toBe('300mm');
  });
  it('shows a feet-mode gap in inches, not feet', () => {
    expect(fmtGap(225, 'ft')).toBe('8.858in');
    expect(fmtGap(225, 'ft')).toBe(`${fromGapMm(225, 'in')}in`);
    expect(fmtLen(225, 'ft')).toBe('0.7ft'); // the old (wrong) conversion, for contrast
    expect(fmtGap(225, 'ft')).not.toMatch(/ft/);
  });
  it('agrees with the form converter', () => {
    for (const mm of [150, 200, 225, 225.1, 300, 450]) {
      expect(fmtGap(mm, 'm')).toBe(`${fromGapMm(mm, 'mm')}mm`);
      expect(fmtGap(mm, 'ft')).toBe(`${fromGapMm(mm, 'in')}in`);
    }
  });
});

describe('the plan sketch labels the gap in mm or inches', () => {
  const r = run({ lengthMm: ft(26), lifts: 1, boardedLifts: [1], ladder: 'front-left', insideGapMm: 225 });
  it('metre job: Gap 225mm, never 0.23m', () => {
    const labels = buildSketches(r, { unit: 'm', insideGapMm: 225 }).plan.elements
      .map((e) => ('text' in e ? String(e.text) : '')).join('\n');
    expect(labels).toMatch(/Gap 225mm/);
    expect(labels).not.toMatch(/0\.23m/);
    expect(labels).not.toMatch(/Gap 0\./);
  });
  it('feet job: Gap 8.858in, never 0.7ft', () => {
    const labels = buildSketches(r, { unit: 'ft', insideGapMm: 225 }).plan.elements
      .map((e) => ('text' in e ? String(e.text) : '')).join('\n');
    expect(labels).toMatch(/Gap 8\.858in/);
    expect(labels).not.toMatch(/0\.7ft/);
    expect(labels).not.toMatch(/Gap 0\./);
  });
});

describe('form, threshold and gear list keep the gap in mm', () => {
  it('typing 225 in a mm field stores 225mm, not 225m', () => {
    expect(toGapMm('225', 'mm')).toBe(225);
    expect(toGapMm('225mm', 'mm')).toBe(225);
    const f = filled({ lengthUnit: 'm', insideGapMm: '225' });
    const j = toJobInput(f);
    expect(j.input!.insideGapMm).toBe(225);
    expect(gapOverLimit(f.insideGapMm)).toBe(false);
    expect(gapOverLimit('225.1')).toBe(true);
  });
  it('the engine flags and rail threshold use millimetres', () => {
    const at = calculate(toJobInput(filled({ insideGapMm: '225' })).input!);
    const over = calculate(toJobInput(filled({ insideGapMm: '226' })).input!);
    expect(at.ok && over.ok).toBe(true);
    const atMsg = at.flags.map((x) => x.message).join('\n');
    const overMsg = over.flags.map((x) => x.message).join('\n');
    expect(atMsg).not.toMatch(/inside guardrails/);
    expect(overMsg).toMatch(/Gap 226mm \(over 225mm\)/);
    expect(overMsg).not.toMatch(/0\.226m|226m \(over/);
    expect(over.components.some((c) => c.ruleId === 'H5-inside-guardrail')).toBe(true);
    expect(at.components.some((c) => c.ruleId === 'H5-inside-guardrail')).toBe(false);
  });
});

describe('drawing reader: gap and every other prefilled length keep their unit', () => {
  it('a 225mm gap on a metre drawing is stored as 225mm, shown as 225mm, and does not trip the rail', () => {
    const { form, reading } = applyReading(blankForm(), drawing());
    expect(form.lengthUnit).toBe('m');
    expect(form.insideGapMm).toBe('225');
    expect(reading.items.find((i) => i.key === 'insideGapMm')?.text).toBe('225mm');
    expect(reading.items.find((i) => i.key === 'insideGapMm')?.text).not.toContain('0.23m');
    expect(reading.items.find((i) => i.key === 'insideGapMm')?.text).not.toMatch(/225m(?!m)/);
    const j = toJobInput(form);
    expect(j.input!.insideGapMm).toBe(225);
    expect(gapOverLimit(form.insideGapMm)).toBe(false);
  });
  it('the same gap on a feet drawing is stored as 225mm and shown in inches', () => {
    const { form, reading } = applyReading(blankForm(), drawing({ drawing_unit: 'ft', length: { value: 40, unit: 'ft' } }));
    expect(form.lengthUnit).toBe('ft');
    expect(form.insideGapMm).toBe('225');
    expect(reading.items.find((i) => i.key === 'insideGapMm')?.text).toBe('8.858in');
    expect(toJobInput(form).input!.insideGapMm).toBe(225);
  });
  it('a gap the model wrongly labels as metres is left blank, not converted, and the note keeps the unit it gave', () => {
    const { form, reading } = applyReading(blankForm(), drawing({ gap_from_structure: { value: 225, unit: 'm' } }));
    expect(form.insideGapMm).toBe('');
    const note = reading.missing.find((m) => m.key === 'insideGapMm')!.note;
    expect(note).toMatch(/225m/);
    expect(note).toMatch(/outside the usual range/);
    expect(form.insideGapMm).not.toBe('225'); // never silently treat 225m as 225mm
    expect(toJobInput(form).input).toBeDefined(); // other fields still work
    expect(toJobInput(form).input!.insideGapMm).toBeUndefined();
  });
  it('other prefilled sizes keep their unit: length, kicker, lift height, width, hop-ups', () => {
    const { form, reading } = applyReading(blankForm(), drawing({
      width: { value: 4, unit: 'm' },
      hop_ups: [{ value: 3, unit: 'm' }],
    }));
    expect(Number(form.lengthMm)).toBe(12000);
    expect(reading.items.find((i) => i.key === 'lengthMm')?.text).toBe('12m');
    expect(Number(form.kickerMm)).toBe(200);
    expect(reading.items.find((i) => i.key === 'kickerMm')?.text).toBe('0.2m');
    expect(form.liftHeightM).toBe('2');
    expect(reading.items.find((i) => i.key === 'liftHeightM')?.text).toBe('2m');
    expect(Number(form.widthMm)).toBe(4000);
    expect(reading.items.find((i) => i.key === 'widthMm')?.text).toBe('4m');
    expect(form.hopUps).toEqual(['3000']);
    expect(reading.items.find((i) => i.key === 'hopUps')?.text).toBe('3m');
    // A feet drawing of the same sizes
    const ftJob = applyReading(blankForm(), drawing({
      drawing_unit: 'ft',
      length: { value: 40, unit: 'ft' },
      kicker_height: { value: 8, unit: 'in' },
      lift_height: { value: 2, unit: 'm' },
      hop_ups: [{ value: 10, unit: 'ft' }],
    }));
    expect(Number(ftJob.form.lengthMm)).toBeCloseTo(12192, 3);
    expect(ftJob.reading.items.find((i) => i.key === 'lengthMm')?.text).toBe(`${fromMm(12192, 'ft')}ft`);
    expect(Number(ftJob.form.kickerMm)).toBeCloseTo(203.2, 3);
    expect(ftJob.form.liftHeightM).toBe('2');
    expect(ftJob.reading.items.find((i) => i.key === 'liftHeightM')?.text).toBe(`${fromMm(2000, 'ft')}ft`);
    expect(Number(ftJob.form.hopUps[0])).toBeCloseTo(3048, 3);
  });
  it('a filled metre reading still calculates, with the rail off at 225mm and on above it', () => {
    const { form } = applyReading(blankForm(), drawing());
    const j = toJobInput(form);
    expect(j.missing).toEqual([]);
    const at = calculate(j.input!);
    expect(at.ok).toBe(true);
    expect(at.components.some((c) => c.ruleId === 'H5-inside-guardrail')).toBe(false);
    const over = calculate({ ...j.input!, insideGapMm: 226 });
    expect(over.components.some((c) => c.ruleId === 'H5-inside-guardrail')).toBe(true);
  });
});
