/**
 * Owner t121 (3 Dec 2026): the drawing reader must not put the wrong figure into Length
 * (width vs the run along the face, a height, or a total of two elevations). If it is not
 * clear, Length is left blank and the wording read from the drawing is shown so it can be checked.
 * All replies here are mocked: the real drawing is not used.
 */
import { describe, expect, it } from 'vitest';
import { blankForm } from '../src/ui/form';
import { applyReading, fieldSource, formatDimRaw, parseDim, rawRead, PROMPT } from '../src/ui/reader';

const face4 = {
  value: 4, unit: 'm', label: 'WIDTH 4.00', view: 'Front elevation', role: 'run-along-face' as const,
};

describe('prompt: run along the face, never a total of two views', () => {
  it('asks for label, view and role on each overall dimension, and forbids adding elevations', () => {
    expect(PROMPT).toMatch(/run-along-face/);
    expect(PROMPT).toMatch(/"label"/);
    expect(PROMPT).toMatch(/"view"/);
    expect(PROMPT).toMatch(/length_ambiguous/);
    expect(PROMPT).toMatch(/unused_dimensions/);
    expect(PROMPT).toMatch(/Do NOT add two elevations/);
    expect(PROMPT).toMatch(/NEVER length/);
    expect(PROMPT).toMatch(/4m wide/);
  });
});

describe('parseDim / formatDimRaw', () => {
  it('keeps a plain measure working and formats the printed wording', () => {
    expect(parseDim({ value: 4, unit: 'm' })).toEqual({ mm: 4000, value: 4, unit: 'm' });
    expect(formatDimRaw(face4 as never)).toBe('4m, labelled "WIDTH 4.00", on Front elevation, run along the face');
  });
});

describe('applyReading: length is the run along the face, or left blank', () => {
  it('a clear 4m run along the face fills Length and shows the raw wording', () => {
    const { form, reading } = applyReading(blankForm(), {
      scaffold_type: 'independent', duty: 'general', drawing_unit: 'm',
      length: face4, width: null, lifts: 6,
    });
    expect(Number(form.lengthMm)).toBe(4000);
    expect(form.lengthUnit).toBe('m');
    expect(reading.items.find((i) => i.key === 'lengthMm')?.text).toBe('4m');
    expect(reading.items.find((i) => i.key === 'lengthMm')?.raw).toBe('4m, labelled "WIDTH 4.00", on Front elevation, run along the face');
    expect(rawRead(form, 'lengthMm')).toMatch(/WIDTH 4\.00/);
    expect(rawRead(form, 'lengthMm')).toMatch(/Front elevation/);
    expect(fieldSource(form, 'lengthMm')).toBe('drawing');
  });

  it('a 4m figure written as width but tagged as the run along the face is used as Length, with a check note', () => {
    const { form, reading } = applyReading(blankForm(), {
      scaffold_type: 'independent', drawing_unit: 'm',
      length: null, width: face4, lifts: 3,
    });
    expect(Number(form.lengthMm)).toBe(4000);
    expect(rawRead(form, 'lengthMm')).toMatch(/WIDTH 4\.00/);
    expect(reading.details.some((d) => /width label/.test(d) && /run along the face/.test(d))).toBe(true);
    expect(form.widthMm).toBe('');
  });

  it('does not use a platform-width figure as the run', () => {
    const { form, reading } = applyReading(blankForm(), {
      scaffold_type: 'independent', drawing_unit: 'm',
      length: { value: 1.4, unit: 'm', label: '1.40m', view: 'Plan', role: 'platform-width' },
      width: null, lifts: 3,
    });
    expect(form.lengthMm).toBe('');
    expect(fieldSource(form, 'lengthMm')).toBe('missing');
    expect(reading.missing.find((m) => m.key === 'lengthMm')?.note).toMatch(/not the run along the face/);
  });

  it('does not use a height as Length', () => {
    const { form, reading } = applyReading(blankForm(), {
      scaffold_type: 'independent', drawing_unit: 'm',
      length: { value: 13.3, unit: 'm', label: '13.30m', view: 'Front elevation', role: 'height' },
      lifts: 6,
    });
    expect(form.lengthMm).toBe('');
    expect(reading.missing.find((m) => m.key === 'lengthMm')?.note).toMatch(/height/);
  });

  it('leaves Length blank when the model says the length is a total of two elevations', () => {
    const { form, reading } = applyReading(blankForm(), {
      scaffold_type: 'independent', drawing_unit: 'm',
      length: { value: 8, unit: 'm', label: 'total of both elevations', view: 'Front and side', role: 'run-along-face' },
      lifts: 6,
    });
    expect(form.lengthMm).toBe('');
    expect(reading.missing.find((m) => m.key === 'lengthMm')?.note).toMatch(/total of more than one view/);
  });

  it('leaves Length blank when length_ambiguous is true, even if a number was given', () => {
    const { form, reading } = applyReading(blankForm(), {
      scaffold_type: 'independent', drawing_unit: 'm',
      length: { value: 4, unit: 'm', view: 'Front elevation', role: 'run-along-face' },
      length_ambiguous: true,
      unused_dimensions: [{ value: 6, unit: 'm', view: 'Side elevation', role: 'return' }],
      lifts: 3,
    });
    expect(form.lengthMm).toBe('');
    expect(reading.missing.find((m) => m.key === 'lengthMm')?.note).toMatch(/More than one overall run|not clear/i);
  });

  it('leaves Length blank when a second overall run of a different size is listed', () => {
    const { form, reading } = applyReading(blankForm(), {
      scaffold_type: 'independent', drawing_unit: 'm',
      length: { value: 4, unit: 'm', view: 'Front elevation', role: 'run-along-face' },
      unused_dimensions: [{ value: 6, unit: 'm', view: 'Side elevation', role: 'return' }],
      lifts: 3,
    });
    expect(form.lengthMm).toBe('');
    expect(reading.missing.find((m) => m.key === 'lengthMm')?.note).toMatch(/another overall run/);
  });

  it('keeps a 4m run when a second view shows the same 4m (not a different run)', () => {
    const { form } = applyReading(blankForm(), {
      scaffold_type: 'independent', drawing_unit: 'm',
      length: { value: 4, unit: 'm', view: 'Front elevation', role: 'run-along-face' },
      unused_dimensions: [{ value: 4, unit: 'm', view: 'Plan', role: 'run-along-face' }],
      lifts: 3,
    });
    expect(Number(form.lengthMm)).toBe(4000);
  });

  it('does not treat a plain platform width (no run-along-face role) as Length', () => {
    const { form, reading } = applyReading(blankForm(), {
      scaffold_type: 'independent', drawing_unit: 'm',
      length: null, width: { value: 4, unit: 'm', label: '4m wide' },
      lifts: 3,
    });
    expect(form.lengthMm).toBe('');
    expect(reading.missing.find((m) => m.key === 'lengthMm')?.note).toMatch(/Not on the drawing|Left blank/);
  });

  it('a simple 4m measure with no label still fills Length and shows 4m as the raw text', () => {
    const { form } = applyReading(blankForm(), {
      scaffold_type: 'independent', drawing_unit: 'm',
      length: { value: 4, unit: 'm' }, lifts: 3,
    });
    expect(Number(form.lengthMm)).toBe(4000);
    expect(rawRead(form, 'lengthMm')).toBe('4m');
  });
});
