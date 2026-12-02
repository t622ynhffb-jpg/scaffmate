/**
 * Owner t71 (2 Dec 2026): follow TG20 for which coverings count as "sheeted" for the 2.4m
 * light-duty bay rule. Public TG20:21 Operational Guide §6.2 (Smart Scaffolder summary):
 * "must not be sheeted, but may be debris-netted." Tins are not listed; treated as sheeting
 * until confirmed. No cladding is added to the gear list.
 */
import { describe, expect, it } from 'vitest';
import { calculate, claddingCountsAsSheeted, resolveCladding, type JobInput } from '../src/engine';
import { claddingLabel, normalizeForm, toJobInput, type FormState } from '../src/ui/form';
import { jobShareText } from '../src/ui/share';

const ft = (n: number) => Math.round(n * 304.8 * 10) / 10;
const base: JobInput = {
  lengthMm: ft(26), duty: 'light', lifts: 1, boardedLifts: [1], outsideBoards: 4, insideBoards: 1, ladder: 'front-left',
};
const run = (over: Partial<JobInput> = {}) => calculate({ ...base, ...over });
const job = (over: Partial<FormState> = {}): FormState =>
  normalizeForm({
    ...{ jobName: 'Clad', duty: 'light', lengthMm: String(ft(26)), outsideBoards: '4', insideBoards: '1', lifts: '1',
      kickerMm: '200', liftHeightM: '2', boardedLifts: [1], ladder: 'front-left' },
    ...over,
  });
const gearHas = (r: ReturnType<typeof calculate>, name: string) => !!r.gearList?.some((l) => l.item === name);

describe('cladding: migrate the old sheeted flag and follow TG20 categories', () => {
  it('resolves cladding, with old sheeted:true becoming sheeting', () => {
    expect(resolveCladding({})).toBe('none');
    expect(resolveCladding({ sheeted: false })).toBe('none');
    expect(resolveCladding({ sheeted: true })).toBe('sheeting');
    expect(resolveCladding({ cladding: 'netting', sheeted: true })).toBe('netting');
    expect(claddingCountsAsSheeted('none')).toBe(false);
    expect(claddingCountsAsSheeted('netting')).toBe(false);
    expect(claddingCountsAsSheeted('sheeting')).toBe(true);
    expect(claddingCountsAsSheeted('tins')).toBe(true);
    expect(claddingLabel('sheeting')).toBe('Sheeting (monoflex)');
  });

  it('old saved jobs: sheeted true becomes Sheeting, sheeted false or missing becomes None', () => {
    expect(normalizeForm({ sheeted: true }).cladding).toBe('sheeting');
    expect(normalizeForm({ sheeted: false }).cladding).toBe('none');
    expect(normalizeForm({}).cladding).toBe('none');
    expect(normalizeForm({ sheeted: true, cladding: 'netting' }).cladding).toBe('netting');
    expect('sheeted' in normalizeForm({ sheeted: true })).toBe(false);
    expect(toJobInput(job({ cladding: 'sheeting' })).input!.cladding).toBe('sheeting');
  });
});

describe('2.4m light-duty bay rule by cladding (TG20:21 Operational Guide §6.2)', () => {
  it('none or debris netting keep 2.4m bays; sheeting and tins drop to 2.0m', () => {
    expect(run({ cladding: 'none' }).geometry!.maxBayMm).toBe(2400);
    expect(run({ cladding: 'netting' }).geometry!.maxBayMm).toBe(2400);
    expect(run({ cladding: 'sheeting' }).geometry!.maxBayMm).toBe(2000);
    expect(run({ cladding: 'tins' }).geometry!.maxBayMm).toBe(2000);
    // Old engine input still works: sheeted true means sheeting.
    expect(run({ sheeted: true, insideBoards: 1 }).geometry!.maxBayMm).toBe(2000);
    expect(run({ sheeted: false, insideBoards: 1 }).geometry!.maxBayMm).toBe(2400);
  });

  it('two inside boards still drop to 2.0m even with debris netting', () => {
    expect(run({ cladding: 'netting', insideBoards: 2 }).geometry!.maxBayMm).toBe(2000);
  });

  it('adds no sheeting, netting or tins to the gear list', () => {
    for (const c of ['none', 'netting', 'sheeting', 'tins'] as const) {
      const r = run({ cladding: c });
      expect(r.ok).toBe(true);
      expect(gearHas(r, 'Debris netting')).toBe(false);
      expect(gearHas(r, 'Monoflex')).toBe(false);
      expect(r.gearList!.some((l) => /tin/i.test(l.item) && !/fitting|butt|clip/i.test(l.item))).toBe(false);
    }
  });

  it('flags that debris netting is allowed with 2.4m bays, and that tins are treated as sheeting until confirmed', () => {
    const net = run({ cladding: 'netting' });
    expect(net.flags.some((f) => /debris netting is allowed/i.test(f.message))).toBe(true);
    expect(net.geometry!.maxBayMm).toBe(2400);
    const tins = run({ cladding: 'tins' });
    expect(tins.flags.some((f) => /tins \(treated as sheeting until confirmed\)/.test(f.message))).toBe(true);
    expect(tins.flags.some((f) => /not listed as a TG20 cladding type/i.test(f.message))).toBe(true);
  });

  it('WhatsApp share names the cladding and still includes the no-compliance line', () => {
    const text = jobShareText(job({ cladding: 'netting', jobName: 'Net job' }), run({ cladding: 'netting' }), false);
    expect(text).toMatch(/Cladding: Debris netting/);
    expect(text).toMatch(/not TG20 or SG4 compliance/);
    expect(text).not.toMatch(/Monoflex|Debris netting ×|✓ Debris netting/);
  });
});
