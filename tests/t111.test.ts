/**
 * Owner t109/t110 (3 Dec 2026): the drawing reader. The drawing goes from the browser straight to the Google Gemini API;
 * the key is only ever in localStorage on the phone and one request header. Nothing is invented: what the drawing does not
 * show is left blank and flagged. All Google replies here are mocked.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculate } from '../src/engine';
import { blankForm, normalizeForm, toJobInput, type FormState } from '../src/ui/form';
import {
  GEMINI_API, GEMINI_MODEL, GEMINI_URL, KEY_STORAGE, MODELS_URL, PROMPT, ReaderError, SENT_TO_GOOGLE, applyReading, explainFailure, fieldSource,
  generateContentUrl, loadKey, measureMm, parseReply, pickFreeFlashModel, readDrawingWithGemini, sanitizeGoogleText, saveKey, splitDataUrl,
} from '../src/ui/reader';

const KEY = 'AIzaSy-TEST-KEY-not-a-real-one-1234567890';
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const drawing = { dataUrl: PNG, type: 'image/png' };

const reply = (obj: unknown) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] });
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const fail = (status: number, body: unknown = {}) => ({ ok: false, status, json: async () => body });

/** A full independent drawing, in feet and inches, as the model would return it. */
const FULL = {
  scaffold_type: 'independent', cantilever_kind: null, duty: 'general', drawing_unit: 'ft',
  length: { value: 40, unit: 'ft' }, width: null, lifts: 3,
  kicker_height: { value: 8, unit: 'in' }, lift_height: { value: 2, unit: 'm' }, lift_heights: null, boarded_lifts: [1, 2, 3],
  outside_boards: 4, inside_boards: 2, gap_from_structure: { value: 6, unit: 'in' },
  ground_ladder: 'front-left', lift_ladders: [{ lift: 2, position: 'front-right' }, { lift: 3, position: 'stop-end-left' }],
  ties: 6, cladding: 'netting', hop_ups: null, loading_bay_beams: null, loading_bay_boards_wide: null, loading_bay_bays: null,
  other_details: ['Scale 1:50', 'Brick guards on lift 3'], unreadable: [],
};

describe('measures are converted in code', () => {
  it.each([
    [{ value: 40, unit: 'ft' }, 12192],
    [{ value: 150, unit: 'in' }, 3810],
    [{ value: 2, unit: 'm' }, 2000],
    [{ value: 1800, unit: 'mm' }, 1800],
  ])('%j -> %d mm', (m, mm) => { expect(measureMm(m)).toBeCloseTo(mm, 6); });
  it.each([null, undefined, 5, 'x', {}, { value: 0, unit: 'm' }, { value: -3, unit: 'm' }, { value: 3, unit: 'yd' }, { value: '3', unit: 'm' }, { value: NaN, unit: 'm' }])('%j is not a measure', (m) => {
    expect(measureMm(m)).toBeUndefined();
  });
});

describe('the request to Google', () => {
  it('posts the image and prompt to the current free-tier Flash model with the key in a header, never in the address', async () => {
    const f = vi.fn().mockResolvedValue(ok(reply(FULL)));
    await readDrawingWithGemini(KEY, drawing, f);
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe(GEMINI_URL);
    expect(GEMINI_API).toBe('https://generativelanguage.googleapis.com/v1beta');
    expect(GEMINI_URL).toBe(`${GEMINI_API}/models/${GEMINI_MODEL}:generateContent`);
    expect(GEMINI_URL).toContain('v1beta/models/');
    expect(GEMINI_URL).toContain(':generateContent');
    expect(GEMINI_MODEL).toBe('gemini-3.5-flash-lite');
    expect(url).not.toContain(KEY);
    expect(url).not.toContain('key=');
    expect(init.method).toBe('POST');
    expect(init.headers['x-goog-api-key']).toBe(KEY);
    const body = JSON.parse(init.body);
    expect(body.contents[0].parts[0].text).toBe(PROMPT);
    expect(body.contents[0].parts[1].inlineData).toEqual({ mimeType: 'image/png', data: 'iVBORw0KGgo=' });
    expect(body.contents[0].parts[1].inline_data).toBeUndefined();
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.generationConfig.temperature).toBeUndefined();
    expect(init.body).not.toContain(KEY);
  });
  it('sends a PDF as inlineData with mimeType application/pdf', async () => {
    const f = vi.fn().mockResolvedValue(ok(reply({})));
    await readDrawingWithGemini(KEY, { dataUrl: 'data:application/pdf;base64,JVBERi0=', type: 'application/pdf' }, f);
    const part = JSON.parse(f.mock.calls[0][1].body).contents[0].parts[1];
    expect(part.inlineData).toEqual({ mimeType: 'application/pdf', data: 'JVBERi0=' });
    expect(part.inline_data).toBeUndefined();
  });
  it('the prompt tells the model not to guess, and names the keys page 2 uses', () => {
    expect(PROMPT).toMatch(/Do NOT guess/);
    expect(PROMPT).toMatch(/use null/);
    for (const k of ['scaffold_type', 'duty', 'length', 'lifts', 'lift_heights', 'outside_boards', 'inside_boards', 'ground_ladder', 'lift_ladders', 'ties', 'hop_ups', 'loading_bay_beams', 'other_details']) expect(PROMPT).toContain(`"${k}"`);
  });
  it('no key means no request', async () => {
    const f = vi.fn();
    await expect(readDrawingWithGemini('  ', drawing, f)).rejects.toMatchObject({ kind: 'key' });
    expect(f).not.toHaveBeenCalled();
  });
  it('a file that is not an image or PDF is refused before anything is sent', async () => {
    const f = vi.fn();
    await expect(readDrawingWithGemini(KEY, { dataUrl: 'data:application/zip;base64,AAAA', type: 'application/zip' }, f)).rejects.toMatchObject({ kind: 'file' });
    await expect(readDrawingWithGemini(KEY, { dataUrl: 'not a data url', type: 'image/png' }, f)).rejects.toMatchObject({ kind: 'file' });
    expect(f).not.toHaveBeenCalled();
  });
  it('splits a data URL', () => {
    expect(splitDataUrl(PNG)).toEqual({ mime: 'image/png', data: 'iVBORw0KGgo=' });
    expect(splitDataUrl('hello')).toBeUndefined();
  });
});


describe('retired models and 404 fallback', () => {
  const listed = {
    models: [
      { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-3.8-flash-tts', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-3.8-pro', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-flash-latest', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
    ],
  };
  it('picks a current free flash-lite and never a retired 2.5 or a pro/tts model', () => {
    expect(pickFreeFlashModel(listed)).toBe('gemini-3.5-flash-lite');
    expect(pickFreeFlashModel(listed, ['gemini-3.5-flash-lite'])).toBe('gemini-flash-latest');
    expect(pickFreeFlashModel({ models: listed.models.filter((m) => !m.name.includes('lite') && !m.name.includes('latest')) })).toBe('gemini-3.8-flash');
    expect(pickFreeFlashModel({ models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }] })).toBeUndefined();
    expect(pickFreeFlashModel({})).toBeUndefined();
  });
  it('on 404, lists models with the key in a header and retries a current free flash model', async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(fail(404, { error: { status: 'NOT_FOUND', message: 'models/gemini-3.5-flash-lite is not found for API version v1beta' } }))
      .mockResolvedValueOnce(ok({
        models: [
          { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] },
        ],
      }))
      .mockResolvedValueOnce(ok(reply(FULL)));
    const raw = await readDrawingWithGemini(KEY, drawing, f);
    expect(raw).toEqual(FULL);
    expect(f).toHaveBeenCalledTimes(3);
    expect(f.mock.calls[0][0]).toBe(GEMINI_URL);
    expect(f.mock.calls[1][0]).toBe(MODELS_URL);
    expect(f.mock.calls[1][0]).toBe(`${GEMINI_API}/models?pageSize=1000`);
    expect(f.mock.calls[1][1].method).toBe('GET');
    expect(f.mock.calls[1][1].headers['x-goog-api-key']).toBe(KEY);
    expect(f.mock.calls[1][0]).not.toContain(KEY);
    expect(f.mock.calls[1][0]).not.toContain('key=');
    expect(f.mock.calls[2][0]).toBe(generateContentUrl('gemini-3.8-flash'));
    expect(f.mock.calls[2][1].headers['x-goog-api-key']).toBe(KEY);
    expect(JSON.parse(f.mock.calls[2][1].body).contents[0].parts[1].inlineData.mimeType).toBe('image/png');
  });
  it('a PDF 404 also retries and still sends application/pdf', async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(fail(404, { error: { status: 'NOT_FOUND', message: 'not found' } }))
      .mockResolvedValueOnce(ok({ models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }] }))
      .mockResolvedValueOnce(ok(reply({})));
    await readDrawingWithGemini(KEY, { dataUrl: 'data:application/pdf;base64,JVBERi0=', type: 'application/pdf' }, f);
    expect(JSON.parse(f.mock.calls[2][1].body).contents[0].parts[1].inlineData.mimeType).toBe('application/pdf');
  });
  it('if the list also fails, the 404 is shown with Google\'s text and not the key', async () => {
    const f = vi.fn().mockResolvedValue(fail(404, { error: { status: 'NOT_FOUND', message: `models/gemini-3.5-flash-lite is not found (${KEY})` } }));
    const e = (await readDrawingWithGemini(KEY, drawing, f).catch((x) => x)) as ReaderError;
    expect(e.kind).toBe('model');
    expect(e.message).toMatch(/could not find that model/);
    expect(e.message).toMatch(/Google said:/);
    expect(e.message).toMatch(/is not found/);
    expect(e.message).not.toContain(KEY);
    expect(e.message).toMatch(/Nothing was filled in/);
    expect(f).toHaveBeenCalledTimes(2); // generateContent, then models.list
  });
  it('sanitizeGoogleText redacts keys', () => {
    expect(sanitizeGoogleText(`bad ${KEY} and also AIzaSyOtherKeyXXXXXXXXXXXX`, KEY)).toBe('bad [key] and also [key]');
  });
});

describe('clear errors', () => {
  const cases: [string, number, unknown, string, RegExp][] = [
    ['quota 429', 429, { error: { status: 'RESOURCE_EXHAUSTED', message: 'quota' } }, 'quota', /free quota is used up/],
    ['quota by status text', 200 + 229, { error: { status: 'RESOURCE_EXHAUSTED' } }, 'quota', /Wait a minute/],
    ['bad key 400 API_KEY_INVALID', 400, { error: { status: 'INVALID_ARGUMENT', message: 'API key not valid. Please pass a valid API key.' } }, 'key', /did not accept the key/],
    ['403', 403, { error: { status: 'PERMISSION_DENIED' } }, 'key', /did not accept the key/],
    ['401', 401, {}, 'key', /did not accept the key/],
    ['bad file 400', 400, { error: { status: 'INVALID_ARGUMENT', message: 'Unable to process input image' } }, 'file', /could not read that file/],
    ['busy 503', 503, { error: { status: 'UNAVAILABLE' } }, 'busy', /busy/],
    ['other 418', 418, {}, 'other', /\(418\)/],
  ];
  it.each(cases)('%s', async (_n, status, body, kind, re) => {
    const f = vi.fn().mockResolvedValue(fail(status, body));
    const e = (await readDrawingWithGemini(KEY, drawing, f).catch((x) => x)) as ReaderError;
    expect(e).toBeInstanceOf(ReaderError);
    expect(e.kind).toBe(kind);
    expect(e.message).toMatch(re);
    expect(e.message).toMatch(/Nothing was filled in/);
    expect(e.message).not.toContain(KEY);
  });
  it('offline', async () => {
    const f = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    const e = (await readDrawingWithGemini(KEY, drawing, f).catch((x) => x)) as ReaderError;
    expect(e.kind).toBe('network');
    expect(e.message).toMatch(/Could not reach Google/);
  });
  it('an error body that is not JSON still gives a clear message', async () => {
    const f = vi.fn().mockResolvedValue({ ok: false, status: 429, json: async () => { throw new Error('not json'); } });
    await expect(readDrawingWithGemini(KEY, drawing, f)).rejects.toMatchObject({ kind: 'quota' });
  });
  it('an empty reply, a blocked reply and rubbish are errors, not a blank fill', async () => {
    expect(() => parseReply({ candidates: [] })).toThrow(/nothing/);
    expect(() => parseReply({ promptFeedback: { blockReason: 'SAFETY' } })).toThrow(/would not read/);
    expect(() => parseReply({ candidates: [{ content: { parts: [{ text: 'sorry, I cannot' }] } }] })).toThrow(/could not be understood/);
    expect(() => parseReply({ candidates: [{ content: { parts: [{ text: '[1,2]' }] } }] })).toThrow(/could not be understood/);
  });
  it('a reply wrapped in a code fence is still read', () => {
    const text = '```json\n' + JSON.stringify({ lifts: 3 }) + '\n```';
    expect(parseReply({ candidates: [{ content: { parts: [{ text }] } }] })).toEqual({ lifts: 3 });
  });
  it('explainFailure shows Google\'s text but never the key', () => {
    const e = explainFailure(400, { error: { message: `Unable to process input image for ${KEY}` } }, KEY);
    expect(e.message).toMatch(/Unable to process input image/);
    expect(e.message).toMatch(/Google said:/);
    expect(e.message).not.toContain(KEY);
    expect(e.message).toContain('[key]');
    expect(e.message).toMatch(/Nothing was filled in/);
  });
  it('a 404 includes Google\'s own model-not-found text', () => {
    const e = explainFailure(404, { error: { status: 'NOT_FOUND', message: `models/gemini-2.5-flash is not found for API version v1beta, key ${KEY}` } }, KEY);
    expect(e.kind).toBe('model');
    expect(e.message).toMatch(/could not find that model/);
    expect(e.message).toMatch(/models\/gemini-2\.5-flash is not found/);
    expect(e.message).not.toContain(KEY);
  });
  it('skips thought parts in a reply', () => {
    const body = { candidates: [{ content: { parts: [{ thought: true, text: 'hmm' }, { text: JSON.stringify({ lifts: 2 }) }] } }] };
    expect(parseReply(body)).toEqual({ lifts: 2 });
  });
});

describe('the key stays on the phone', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());
  it('saves, loads (trimmed) and removes', () => {
    expect(loadKey()).toBe('');
    expect(saveKey(`  ${KEY}  `)).toBe(true);
    expect(store.get(KEY_STORAGE)).toBe(KEY);
    expect(loadKey()).toBe(KEY);
    saveKey('');
    expect(loadKey()).toBe('');
    expect(store.has(KEY_STORAGE)).toBe(false);
  });
  it('is not part of a job: a form and its reading never hold the key', () => {
    saveKey(KEY);
    const { form } = applyReading(blankForm(), FULL);
    expect(JSON.stringify(form)).not.toContain(KEY);
    expect(JSON.stringify(normalizeForm(JSON.parse(JSON.stringify(form))))).not.toContain(KEY);
  });
});

describe('applying a reading to page 2', () => {
  const a = (raw: unknown, base: FormState = blankForm()) => applyReading(base, raw);

  it('fills every field the drawing gives, converting units in code', () => {
    const { form, reading } = a(FULL);
    expect(form.scaffoldType).toBe('independent');
    expect(form.duty).toBe('general');
    expect(form.lengthUnit).toBe('ft');
    expect(Number(form.lengthMm)).toBeCloseTo(12192, 3);
    expect(form.lifts).toBe('3');
    expect(Number(form.kickerMm)).toBeCloseTo(203.2, 3);
    expect(form.liftHeightM).toBe('2');
    expect(form.boardedLifts).toEqual([1, 2, 3]);
    expect(form.outsideBoards).toBe('4');
    expect(form.insideBoards).toBe('2');
    expect(Number(form.insideGapMm)).toBeCloseTo(152.4, 3);
    expect(form.ladder).toBe('front-left');
    expect(form.liftLadders['2']).toEqual({ on: true, end: 'right', access: 'front', endManual: true });
    expect(form.liftLadders['3']).toEqual({ on: true, end: 'left', access: 'stop-end', endManual: true });
    expect(form.ties).toBe('6');
    expect(form.cladding).toBe('netting');
    expect(reading.details).toEqual(['Scale 1:50', 'Brick guards on lift 3']);
    expect(reading.missing).toEqual([]); // everything page 2 needs was on the drawing
  });
  it('a complete reading gives a job the engine can calculate', () => {
    const { form } = a(FULL);
    const j = toJobInput(form);
    expect(j.missing).toEqual([]);
    const r = calculate(j.input!);
    expect(r.ok).toBe(true);
  });
  it('NOTHING IS INVENTED: an empty reading leaves every number blank and flags it', () => {
    const base = { ...blankForm(), lifts: '4', ties: '9', insideBoards: '2' };
    const { form, reading } = a({}, base);
    for (const k of ['lengthMm', 'kickerMm', 'lifts', 'liftHeightM', 'liftHeightsM', 'outsideBoards', 'insideBoards', 'insideGapMm', 'ladder', 'ties', 'duty'] as const) {
      expect(form[k], k).toBe('');
    }
    expect(reading.items).toEqual([]);
    const flagged = reading.missing.map((m) => m.key);
    for (const k of ['scaffoldType', 'duty', 'lengthMm', 'kickerMm', 'lifts', 'liftHeightM', 'outsideBoards', 'insideBoards', 'ladder', 'boardedLifts', 'ties']) expect(flagged, k).toContain(k);
    expect(toJobInput(form).input).toBeUndefined();
    expect(toJobInput(form).missing.length).toBeGreaterThan(5);
  });
  it('the app default lift height of 2m is NOT carried over when the drawing gives none', () => {
    expect(blankForm().liftHeightM).toBe('2');
    const { form, reading } = a({ ...FULL, lift_height: null, lift_heights: null });
    expect(form.liftHeightM).toBe('');
    expect(reading.missing.map((m) => m.key)).toContain('liftHeightM');
    expect(toJobInput(form).missing).toContain('lift height');
  });
  it('per-lift heights are used only when there is one for every lift', () => {
    const per = [{ value: 2, unit: 'm' }, { value: 1.8, unit: 'm' }, { value: 1.5, unit: 'm' }];
    const good = a({ ...FULL, lift_height: null, lift_heights: per }).form;
    expect(good.liftHeightsM).toBe('2,1.8,1.5');
    const short = a({ ...FULL, lift_height: null, lift_heights: per.slice(0, 2) });
    expect(short.form.liftHeightsM).toBe('');
    expect(short.reading.missing.map((m) => m.key)).toContain('liftHeightsM');
  });
  it('values outside the usual range are left blank and flagged, never clamped', () => {
    const { form, reading } = a({ ...FULL, length: { value: 4, unit: 'mm' }, lifts: 99, outside_boards: 40, kicker_height: { value: 5, unit: 'm' }, lift_height: { value: 20, unit: 'm' } });
    expect(form.lengthMm).toBe('');
    expect(form.lifts).toBe('');
    expect(form.outsideBoards).toBe('');
    expect(form.kickerMm).toBe('');
    expect(form.liftHeightM).toBe('');
    const m = reading.missing.map((x) => x.key);
    for (const k of ['lengthMm', 'lifts', 'outsideBoards', 'kickerMm', 'liftHeightM']) expect(m).toContain(k);
    expect(reading.missing.find((x) => x.key === 'lengthMm')!.note).toMatch(/outside the usual range/);
  });
  it('unknown words and wrong types are ignored, not guessed', () => {
    const { form, reading } = a({ ...FULL, scaffold_type: 'scaffold tower', duty: 'medium', ground_ladder: 'middle', cladding: 'brick', lifts: '3', outside_boards: 2.5, ties: -1 });
    expect(form.duty).toBe('');
    expect(form.ladder).toBe('');
    expect(form.lifts).toBe('');
    expect(form.outsideBoards).toBe('');
    expect(form.ties).toBe('');
    expect(form.cladding).toBe('none');
    expect(reading.missing.map((m) => m.key)).toEqual(expect.arrayContaining(['scaffoldType', 'duty', 'ladder', 'lifts', 'outsideBoards', 'ties', 'cladding']));
  });
  it('garbage that is not an object changes nothing but flags everything', () => {
    for (const raw of [null, undefined, 'text', 12, []]) {
      const { form, reading } = a(raw);
      expect(form.lengthMm).toBe('');
      expect(reading.missing.length).toBeGreaterThan(5);
    }
  });
  it('lift ladders on lifts that do not exist, or with unknown positions, are dropped', () => {
    const { form } = a({ ...FULL, lift_ladders: [{ lift: 9, position: 'front-left' }, { lift: 2, position: 'sideways' }, { lift: 1, position: 'front-left' }] });
    expect(form.liftLadders).toEqual({});
  });
  it('a through-the-lift ladder keeps its end automatic: the drawing did not say an end', () => {
    const { form } = a({ ...FULL, lift_ladders: [{ lift: 2, position: 'internal' }] });
    expect(form.liftLadders['2']).toMatchObject({ access: 'internal', endManual: false });
  });
  it('the unit on the drawing sets the job unit; none given leaves it', () => {
    expect(a({ ...FULL, drawing_unit: 'm' }).form.lengthUnit).toBe('m');
    expect(a({ ...FULL, drawing_unit: null }, { ...blankForm(), lengthUnit: 'm' }).form.lengthUnit).toBe('m');
  });
  it('a birdcage needs and flags its width; a loading bay has no duty', () => {
    const bc = a({ ...FULL, scaffold_type: 'birdcage', width: null, outside_boards: null, inside_boards: null, ground_ladder: null });
    expect(bc.form.scaffoldType).toBe('birdcage');
    expect(bc.reading.missing.map((m) => m.key)).toContain('widthMm');
    expect(bc.reading.missing.map((m) => m.key)).not.toContain('outsideBoards');
    const bcw = a({ ...FULL, scaffold_type: 'birdcage', width: { value: 12, unit: 'ft' } });
    expect(Number(bcw.form.widthMm)).toBeCloseTo(3657.6, 3);
    const lb = a({ ...FULL, scaffold_type: 'loading-bay', duty: null, loading_bay_beams: 'with', loading_bay_boards_wide: 10, loading_bay_bays: 5 });
    expect(lb.form.lbBeams).toBe('with');
    expect(lb.form.lbWidth).toBe('10');
    expect(lb.form.lbBays).toBe('5');
    expect(lb.reading.missing.map((m) => m.key)).not.toContain('duty');
    const lb2 = a({ ...FULL, scaffold_type: 'loading-bay', loading_bay_beams: 'with', loading_bay_boards_wide: 9, loading_bay_bays: null });
    expect(lb2.form.lbBays).toBe('');
    expect(lb2.reading.missing.map((m) => m.key)).toEqual(expect.arrayContaining(['lbWidth', 'lbBays']));
  });
  it('cantilever hop-ups are read as lengths, and flagged if absent', () => {
    const c = a({ ...FULL, scaffold_type: 'cantilever', cantilever_kind: 'hop-ups', hop_ups: [{ value: 10, unit: 'ft' }, { value: 6, unit: 'ft' }] });
    expect(c.form.cantileverKind).toBe('hop-ups');
    expect(c.form.hopUps.map(Number)).toEqual([3048, 1828.8]);
    const none = a({ ...FULL, scaffold_type: 'cantilever', cantilever_kind: 'hop-ups', hop_ups: null });
    expect(none.reading.missing.map((m) => m.key)).toContain('hopUps');
    const bad = a({ ...FULL, scaffold_type: 'cantilever', cantilever_kind: 'hop-ups', hop_ups: [{ value: 10, unit: 'ft' }, { value: 'six', unit: 'ft' }] });
    expect(bad.form.hopUps).toEqual([]);
    expect(bad.reading.missing.map((m) => m.key)).toContain('hopUps');
  });
  it('staircase and full cantilever stay "design needed": geometry is not flagged as missing and no gear is counted', () => {
    const s = a({ scaffold_type: 'staircase' });
    expect(s.form.scaffoldType).toBe('staircase');
    expect(s.reading.missing).toEqual([]);
    expect(s.reading.details[0]).toMatch(/Design needed/);
    const full = a({ scaffold_type: 'cantilever', cantilever_kind: 'full' });
    expect(full.reading.missing).toEqual([]);
    expect(toJobInput(full.form).designNeeded).toBe(true);
  });
  it('markers: "from drawing" shows until you change the value; a flag shows until you fill it in', () => {
    const { form } = a({ ...FULL, length: { value: 40, unit: 'ft' }, ties: null });
    expect(fieldSource(form, 'lengthMm')).toBe('drawing');
    expect(fieldSource(form, 'lifts')).toBe('drawing');
    expect(fieldSource(form, 'ties')).toBe('missing');
    expect(fieldSource({ ...form, lengthMm: '9000' }, 'lengthMm')).toBeUndefined();
    expect(fieldSource({ ...form, ties: '4' }, 'ties')).toBeUndefined();
    expect(fieldSource({ ...form, lifts: '5' }, 'lifts')).toBeUndefined();
    expect(fieldSource(blankForm(), 'lengthMm')).toBeUndefined();
  });
  it('the flag on a default (boarded lifts, cladding) stays until it is changed', () => {
    const { form } = a({ ...FULL, boarded_lifts: null, cladding: null });
    expect(fieldSource(form, 'boardedLifts')).toBe('missing');
    expect(fieldSource(form, 'cladding')).toBe('missing');
    expect(fieldSource({ ...form, boardedLifts: [2, 3] }, 'boardedLifts')).toBeUndefined();
    expect(fieldSource({ ...form, cladding: 'tins' }, 'cladding')).toBeUndefined();
  });
  it('the reading is kept with a saved job and survives a reload', () => {
    const { form } = a(FULL);
    const back = normalizeForm(JSON.parse(JSON.stringify(form)));
    expect(back.reading?.items.length).toBe(form.reading?.items.length);
    expect(fieldSource(back, 'lengthMm')).toBe('drawing');
    expect(normalizeForm({ jobName: 'old' }).reading).toBeNull();
    expect(normalizeForm({ reading: { junk: true } }).reading).toBeNull();
  });
  it('says plainly that drawings go to Google', () => {
    expect(SENT_TO_GOOGLE).toMatch(/sent to Google/);
  });
});
