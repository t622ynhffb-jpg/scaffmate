/**
 * Owner t63 (2 Dec 2026): two-page input flow. Unit switching must not drift, brace choices change the fittings,
 * each boarded lift chooses its own ladder, ties yes/no, bays changeable by hand. Old saved jobs still load.
 */
import { describe, expect, it } from 'vitest';
import { calculate, type CalcResult, type JobInput } from '../src/engine';
import {
  blankForm, defaultHatchEnd, fromMm, liftLadderOf, mapLinks, mmString, normalizeForm, switchUnit, toJobInput, toMm, whatsappUrl,
  type FormState,
} from '../src/ui/form';
import { jobShareText } from '../src/ui/share';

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
const ruleQty = (r: CalcResult, item: RegExp, ruleId: string) =>
  r.gearList!.filter((l) => item.test(l.item)).flatMap((l) => l.contributions).filter((c) => c.ruleId === ruleId).reduce((s, c) => s + c.qty, 0);
const lineQty = (r: CalcResult, item: RegExp) => r.gearList!.filter((l) => item.test(l.item)).reduce((s, l) => s + l.qty, 0);
const count = (r: CalcResult, role: string) => r.components!.filter((c) => c.role === role).length;

describe('units: one stored value, ft/m only change the display', () => {
  it('fromMm / toMm round-trip ft and m without drift', () => {
    for (const ft of [1, 6.56, 10, 13, 21, 26, 26.5, 50, 99.99, 150.25]) {
      expect(fromMm(toMm(String(ft), 'ft'), 'ft')).toBe(String(ft));
    }
    for (const m of [0.2, 1.5, 2, 2.4, 7.925, 12.345, 30]) {
      expect(fromMm(toMm(String(m), 'm'), 'm')).toBe(String(m));
    }
    expect(fromMm(7924.8, 'ft')).toBe('26');
    expect(fromMm(7924.8, 'm')).toBe('7.925');
    expect(fromMm(2000, 'ft')).toBe('6.56');
    expect(toMm('', 'ft')).toBeNaN();
    expect(toMm('abc', 'm')).toBeNaN();
  });

  it('switching ft → m → ft … 100 times leaves every measurement and the gear list exactly the same', () => {
    let f = job({ insideGapMm: '300', maxBayM: '1.8', rowSpacingMm: '1300', liftHeightsM: '2,1.8,2.1' });
    const before = toJobInput(f).input;
    const gearBefore = calculate(before!).gearList;
    for (let i = 0; i < 100; i++) f = switchUnit(f, i % 2 ? 'ft' : 'm');
    expect(toJobInput(f).input).toEqual(before);
    expect(calculate(toJobInput(f).input!).gearList).toEqual(gearBefore);
    // The display goes back to exactly what it was.
    expect(fromMm(f.lengthMm, 'ft')).toBe('26');
    expect(fromMm(f.lengthMm, 'm')).toBe('7.925');
  });

  it('a length typed in metres and shown in feet then metres again reads the same', () => {
    for (const typed of ['7.925', '10', '12.5', '3.048']) {
      const stored = mmString(toMm(typed, 'm'));
      const inFt = fromMm(stored, 'ft');
      expect(fromMm(stored, 'm')).toBe(String(Number(typed)));
      expect(Math.abs(toMm(inFt, 'ft') - Number(stored))).toBeLessThan(304.8 * 0.005 + 1e-9);
    }
  });

  it('migrates old saved jobs that stored the length as typed in ft or m', () => {
    const oldFt = normalizeForm({ length: '26', lengthUnit: 'ft', duty: 'general' });
    expect(oldFt.lengthMm).toBe('7924.8');
    expect(oldFt.lengthUnit).toBe('ft');
    const oldM = normalizeForm({ length: '7.9', lengthUnit: 'm' });
    expect(oldM.lengthMm).toBe('7900');
    expect(oldM.lengthUnit).toBe('m');
    expect('length' in oldM).toBe(false);
  });

  it('old saved job gives the same engine answer as before (auto ladders, default braces, ties by rule)', () => {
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

  it('new jobs recommend a 2m lift', () => {
    expect(blankForm().liftHeightM).toBe('2');
  });
});

describe('braces: the choice changes the fittings', () => {
  // Lift 2 unboarded so there are braces in boarded and unboarded panels.
  const base = { lifts: '4', boardedLifts: [1, 4] };
  const variants = [
    ['double-swivel', 'double-double'], ['double-swivel', 'swivel-swivel'], ['double-swivel', 'double-swivel'],
    ['swivel-swivel', 'double-double'], ['swivel-swivel', 'swivel-swivel'], ['swivel-swivel', 'double-swivel'],
  ] as const;

  it('every brace still has two fittings whatever is chosen; the brace tubes do not change', () => {
    const totals = variants.map(([b, ub]) => {
      const r = calc(job({ ...base, bracesBoarded: b, bracesUnboarded: ub }));
      return { fittings: ruleQty(r, /Doubles|Swivels/, 'BR2-ledger-brace-fittings'), braces: count(r, 'ledger-brace') };
    });
    for (const t of totals) {
      expect(t).toEqual(totals[0]);
      expect(t.fittings).toBe(t.braces * 2);
    }
  });

  it('double/double vs swivel/swivel vs double/swivel on unboarded lifts', () => {
    const r = (ub: FormState['bracesUnboarded']) => calc(job({ ...base, bracesBoarded: 'swivel-swivel', bracesUnboarded: ub }));
    const dd = r('double-double'); const ss = r('swivel-swivel'); const ds = r('double-swivel');
    const unboardedEnds = ruleQty(dd, /Doubles/, 'BR2-ledger-brace-fittings');
    expect(unboardedEnds).toBeGreaterThan(0);
    expect(unboardedEnds % 2).toBe(0);
    expect(ruleQty(ss, /Doubles/, 'BR2-ledger-brace-fittings')).toBe(0);
    expect(ruleQty(ss, /Swivels/, 'BR2-ledger-brace-fittings')).toBe(ruleQty(dd, /Swivels/, 'BR2-ledger-brace-fittings') + unboardedEnds);
    expect(ruleQty(ds, /Doubles/, 'BR2-ledger-brace-fittings')).toBe(unboardedEnds / 2);
    expect(lineQty(ss, /Doubles/)).toBe(lineQty(dd, /Doubles/) - unboardedEnds);
  });

  it('boarded lifts: double/swivel puts one double and one swivel on each brace', () => {
    const allBoarded = { lifts: '3', boardedLifts: [1, 2, 3] };
    const ss = calc(job({ ...allBoarded, bracesBoarded: 'swivel-swivel' }));
    const ds = calc(job({ ...allBoarded, bracesBoarded: 'double-swivel' }));
    const braces = count(ds, 'ledger-brace');
    expect(ruleQty(ss, /Swivels/, 'BR2-ledger-brace-fittings')).toBe(braces * 2);
    expect(ruleQty(ds, /Doubles/, 'BR2-ledger-brace-fittings')).toBe(braces);
    expect(ruleQty(ds, /Swivels/, 'BR2-ledger-brace-fittings')).toBe(braces);
  });

  it('double/double is refused on a boarded lift', () => {
    const { input } = toJobInput(job());
    const r = calculate({ ...input!, braces: { boarded: 'double-double' as never } });
    expect(r.ok).toBe(false);
    expect(r.errors.join(' ')).toMatch(/boarded lift can only be double\/swivel or swivel\/swivel/);
  });

  it('sway braces are not changed by the choice', () => {
    const a = calc(job({ bracesBoarded: 'double-swivel', bracesUnboarded: 'double-double' }));
    const b = calc(job({ bracesBoarded: 'swivel-swivel', bracesUnboarded: 'swivel-swivel' }));
    expect(ruleQty(a, /Swivels/, 'BR3-sway')).toBe(ruleQty(b, /Swivels/, 'BR3-sway'));
  });
});

describe('ladders: each boarded lift above the landing has its own ladder yes/no and end', () => {
  it('default is a ladder to every boarded lift, ends alternating (same as before)', () => {
    const f = job({ lifts: '4', boardedLifts: [1, 2, 3, 4] });
    expect([2, 3, 4].map((l) => defaultHatchEnd(f, l))).toEqual(['right', 'left', 'right']);
    const r = calc(f);
    expect(count(r, 'ladder')).toBe(4);
    expect(lineQty(r, /Ladder hatch openings/)).toBe(3);
    expect(lineQty(r, /Ladder gates/)).toBe(1);
  });

  it('turning off the ladder to a lift removes its ladder and hatch', () => {
    const f = job({ lifts: '3', liftLadders: { '3': { on: false, end: 'left' } } });
    const r = calc(f);
    expect(count(r, 'ladder')).toBe(2);
    expect(lineQty(r, /Ladder hatch openings/)).toBe(1);
    expect(r.components!.filter((c) => c.role === 'hatch-board').every((c) => c.position?.lift === 2)).toBe(true);
    expect(r.flags.some((x) => /No ladder up to lift 3/.test(x.message))).toBe(true);
  });

  it('the chosen end moves the hatch boards and ladder to that end', () => {
    const r = calc(job({ lifts: '2', boardedLifts: [1, 2], liftLadders: { '2': { on: true, end: 'left' } } }));
    const hatch = r.components!.filter((c) => c.role === 'hatch-board');
    expect(hatch.length).toBeGreaterThan(0);
    expect(hatch.every((c) => c.position?.end === 'left')).toBe(true);
    const right = calc(job({ lifts: '2', boardedLifts: [1, 2], liftLadders: { '2': { on: true, end: 'right' } } }));
    expect(right.components!.filter((c) => c.role === 'hatch-board').every((c) => c.position?.end === 'right')).toBe(true);
  });

  it('ground ladder through the lift gets a hatch at the landing and no gate', () => {
    const r = calc(job({ lifts: '2', boardedLifts: [1, 2], ladder: 'internal' }));
    expect(lineQty(r, /Ladder gates/)).toBe(0);
    expect(lineQty(r, /Ladder hatch openings/)).toBe(2);
  });

  it('a gap in the ladders (lift 3 on, lift 2 off) is flagged to check', () => {
    const r = calc(job({ lifts: '3', liftLadders: { '2': { on: false, end: 'right' } } }));
    expect(count(r, 'ladder')).toBe(2);
    expect(r.flags.some((x) => x.level === 'info' && x.message === 'No ladder to lift 2 from below. Check how access is reached (e.g. from roof).')).toBe(true);
  });

  it('No ladder at the ground means no ladders, gates or hatches', () => {
    const r = calc(job({ ladder: 'none' }));
    expect(count(r, 'ladder')).toBe(0);
    expect(lineQty(r, /Ladder hatch openings|Ladder gates/)).toBe(0);
  });

  it('liftLadderOf falls back to on + default end', () => {
    const f = job();
    expect(liftLadderOf(f, 2)).toEqual({ on: true, end: 'right', access: 'internal' });
    expect(liftLadderOf({ ...f, liftLadders: { '2': { on: false, end: 'left' } } }, 2)).toEqual({ on: false, end: 'left', access: 'internal' });
  });
});

describe('ties yes/no, bays by hand', () => {
  it('ties yes adds them by the tie rule; no adds none', () => {
    const yes = calc(job());
    expect(count(yes, 'tie')).toBeGreaterThan(0);
    const no = calc(job({ tiesWanted: false }));
    expect(count(no, 'tie')).toBe(0);
    expect(count(no, 'tie-tube')).toBe(0);
    expect(no.flags.some((x) => /Ties set to No/.test(x.message))).toBe(true);
  });

  it('bays are automatic unless set by hand', () => {
    const auto = calc(job());
    expect(auto.geometry!.bays.length).toBe(4);
    const hand = calc(job({ bayCount: '5' }));
    expect(hand.geometry!.bays.length).toBe(5);
    const tooFew = calc(job({ bayCount: '2' }));
    expect(tooFew.geometry!.bays.length).toBe(2);
    expect(tooFew.flags.some((x) => x.level === 'warning' && /longer than the/.test(x.message))).toBe(true);
    expect(calculate({ ...toJobInput(job()).input!, bayCount: 0 }).ok).toBe(false);
  });
});

describe('page 1: maps and WhatsApp', () => {
  it('builds free map deep links from the address', () => {
    const l = mapLinks('10 Example Road\nTown\nAB1 2CD');
    expect(l.waze).toBe('https://waze.com/ul?q=10%20Example%20Road%2C%20Town%2C%20AB1%202CD&navigate=yes');
    expect(l.google).toBe('https://www.google.com/maps/search/?api=1&query=10%20Example%20Road%2C%20Town%2C%20AB1%202CD');
    expect(l.apple).toBe('https://maps.apple.com/?q=10%20Example%20Road%2C%20Town%2C%20AB1%202CD');
  });

  it('share text has the job, address and the full gear list', () => {
    const f = job({ address: '10 Example Road\nTown' });
    const r = calc(f);
    const text = jobShareText(f, r, false);
    expect(text).toContain('Scaffmate job: Test');
    expect(text).toContain('Site: 10 Example Road, Town');
    expect(text).toContain('26ft long');
    for (const l of r.gearList!) expect(text).toContain(l.item);
    expect(text).toMatch(/not TG20 or SG4 compliance/);
    expect(jobShareText(f, r, true)).toContain('loading quantities');
    expect(whatsappUrl(text).startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(whatsappUrl(text).slice('https://wa.me/?text='.length))).toBe(text);
  });

  it('keeps an uploaded drawing on the saved job, and drops junk', () => {
    const d = { name: 'plan.jpg', type: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,AAAA' };
    expect(normalizeForm({ ...job(), drawing: d }).drawing).toEqual(d);
    expect(normalizeForm({ ...job(), drawing: 'nope' }).drawing).toBeNull();
    expect(normalizeForm({}).drawing).toBeNull();
  });
});
