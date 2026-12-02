import { describe, expect, it } from 'vitest';
import { extraTicked, normalizeForm, toJobInput } from '../src/ui/form';

describe('saved-job extras and form', () => {
  it('treats any number greater than 0 as ticked, and 0 / blank as not', () => {
    expect(extraTicked(3)).toBe(true);
    expect(extraTicked('4')).toBe(true);
    expect(extraTicked(0)).toBe(false);
    expect(extraTicked('0')).toBe(false);
    expect(extraTicked('')).toBe(false);
    expect(extraTicked(undefined)).toBe(false);
    expect(extraTicked(true)).toBe(true);
    expect(extraTicked(false)).toBe(false);
  });

  it('loads an old saved job that stored extras as quantities, without crashing', () => {
    const form = normalizeForm({
      jobName: 'Old job',
      duty: 'general',
      length: '26',
      lengthUnit: 'ft',
      outsideBoards: '4',
      insideBoards: '2',
      lifts: '1',
      kickerMm: '200',
      liftHeightM: '2',
      boardedLifts: [1],
      ladder: 'front-left',
      scaffSteps: true,
      extras: { 'Brick guards': '3', 'Debris netting': '0', Monoflex: 2, Toggles: '' },
    });
    expect(form.extras['Brick guards']).toBe(true);
    expect(form.extras['Debris netting']).toBe(false);
    expect(form.extras.Monoflex).toBe(true);
    expect(form.extras.Toggles).toBe(false);
    expect(form.scaffSteps).toBe(true);
    const { input, missing } = toJobInput(form);
    expect(missing).toEqual([]);
    expect(input!.extras).toEqual([{ name: 'Brick guards', qty: 1 }, { name: 'Monoflex', qty: 1 }]);
  });
});
