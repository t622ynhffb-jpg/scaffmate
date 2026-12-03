/**
 * Drawing reader (owner t109, t110): sends the uploaded drawing from the browser straight to the Google Gemini API
 * and turns the answer into page 2 values.
 *
 * Rules:
 *  - The key lives in localStorage on this phone only. It is sent only to Google, in a request header. It is never put
 *    in a URL, a saved job, a log line or an error message.
 *  - Nothing is invented. A value the drawing does not show, or that is outside a sensible range, is left BLANK and flagged.
 *  - Lengths come back as number + unit and are converted here in code, never by the model.
 */
import type { CantileverKind, Duty, LadderPosition } from '../engine';
import { fromGapMm, fromMm, gapUnit, mmString, parseLiftAccess, type FormState, type LengthUnit, type LiftLadder, type ScaffoldType } from './form';

/** Current free-tier Flash model (docs, Dec 2026): gemini-2.5-flash was shut down on 1 Dec 2026 and returns 404 for new keys. Official replacement is gemini-3.5-flash-lite, which is on the free tier and accepts images and PDFs. */
export const GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta';
export const GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const generateContentUrl = (model: string): string => `${GEMINI_API}/models/${model}:generateContent`;
export const MODELS_URL = `${GEMINI_API}/models?pageSize=1000`;
export const GEMINI_URL = generateContentUrl(GEMINI_MODEL);
export const KEY_STORAGE = 'scaffmate.geminiKey.v1';
export const SENT_TO_GOOGLE = 'Drawings are sent to Google to be read. Do not upload anything you are not allowed to share.';

/* ---- key (this phone only) ---- */
export const loadKey = (): string => {
  try { return (localStorage.getItem(KEY_STORAGE) ?? '').trim(); } catch { return ''; }
};
export function saveKey(key: string): boolean {
  try {
    const k = key.trim();
    if (k) localStorage.setItem(KEY_STORAGE, k); else localStorage.removeItem(KEY_STORAGE);
    return true;
  } catch { return false; }
}

/* ---- the request ---- */
export const PROMPT = `You are reading a UK tube-and-fitting scaffold drawing (a photo, screenshot or PDF) for a scaffolder.
Copy only what is printed or clearly drawn on it. Do NOT guess, do NOT calculate, do NOT use typical or default values, and do NOT fill a gap from the other values.
If the drawing does not show something, or you cannot read it, use null (and list it in "unreadable" when it is there but illegible).
Reply with ONE JSON object and nothing else, with exactly these keys:

{
  "scaffold_type": "independent" | "staircase" | "birdcage" | "cantilever" | "loading-bay" | "other" | null,
  "cantilever_kind": "hop-ups" | "inner" | "fan" | "full" | null,
  "duty": "very-light" | "light" | "general" | "heavy" | null,
  "drawing_unit": "ft" | "m" | null,
  "length": MEASURE | null,
  "width": MEASURE | null,
  "lifts": integer | null,
  "kicker_height": MEASURE | null,
  "lift_height": MEASURE | null,
  "lift_heights": [MEASURE, ...] | null,
  "boarded_lifts": [integer, ...] | null,
  "outside_boards": integer | null,
  "inside_boards": integer | null,
  "gap_from_structure": MEASURE | null,
  "ground_ladder": "front-left" | "front-right" | "stop-end-left" | "stop-end-right" | "internal" | "none" | null,
  "lift_ladders": [{ "lift": integer, "position": "front-left" | "front-right" | "stop-end-left" | "stop-end-right" | "internal" }, ...] | null,
  "ties": integer | null,
  "cladding": "none" | "netting" | "sheeting" | "tins" | null,
  "hop_ups": [MEASURE, ...] | null,
  "loading_bay_beams": "with" | "without" | null,
  "loading_bay_boards_wide": 8 | 10 | null,
  "loading_bay_bays": integer | null,
  "length_ambiguous": true | false | null,
  "width_ambiguous": true | false | null,
  "unused_dimensions": [DIM, ...] | null,
  "other_details": [string, ...],
  "unreadable": [string, ...]
}

MEASURE is { "value": number, "unit": "mm" | "m" | "ft" | "in" } exactly as written on the drawing.
Feet and inches such as 12'6" must be given in inches only: { "value": 150, "unit": "in" }.
"gap_from_structure" is the small gap between the inside boards and the wall, typically 150-300mm or a few inches. Copy the unit from the drawing. A figure such as 225mm is { "value": 225, "unit": "mm" }, NEVER { "value": 225, "unit": "m" }.

DIM is a MEASURE plus where it was read:
{ "value": number, "unit": "mm" | "m" | "ft" | "in", "label": string | null, "view": string | null, "role": "run-along-face" | "return" | "height" | "platform-width" | "bay" | "other" | null }
"label" is the wording printed next to that dimension, copied exactly (for example "4.00m", "WIDTH", "O/A").
"view" is which drawing it is on, copied from the view title (for example "Front elevation", "Plan", "Side elevation"). If the sheet has no title, describe the view in a few words.
"role": "run-along-face" is the scaffold run along the building face (end to end of the ledgers) — this is LENGTH; "return" is a return or side elevation (a different run, never added to length); "height" is a vertical figure (overall height, lift height) and is NEVER length; "platform-width" is across the boards, between the rows, not the run; "bay" is one bay, not the overall run.

Use DIM for "length", "width" and "unused_dimensions". "length" is the scaffold run along the face, taken from ONE view only. Prefer a dimension labelled length, overall, O/A, along the face, or "wide" on the front elevation (a job written as "4m wide" along the façade is LENGTH, not platform width).
Do NOT add two elevations, two faces, a front and a return, length and width, or any other pair of dimensions. Never write a total. If you see more than one overall run (two elevations of different length, a front and a return), set "length" to null, set "length_ambiguous" to true, and list each unused run in "unused_dimensions".
Do NOT use a height, lift height, or scaffold height as length. Do NOT use platform width as length.
If the only overall figure is written as width but it is clearly the run along the face, put it in "length" with role "run-along-face" and the printed label, and leave "width" null unless a true platform width is also shown.
If you are not sure which figure is the run, set "length" to null and "length_ambiguous" to true.
"width" for a birdcage or loading bay is the plan width across the transoms. For an independent scaffold, "width" is only the platform width across the boards, never the run along the face.
"length_ambiguous" is true when more than one run is possible or the figure is unclear, otherwise false or null.

"lifts" counts the working lifts above the kicker or foot lift, not the kicker. "kicker_height" is the low first lift at the base.
"lift_heights" is each lift's height from the one below, bottom to top, only if every lift is given. "lift_height" is one height for all lifts, only if the drawing says so.
"ground_ladder" is where the ladder from the ground comes in. "boarded_lifts" are the lift numbers that are boarded.
"other_details" is anything else on the drawing a scaffolder should know that the keys above do not cover (loads, notes, ties, rakers, hoists, access, ground conditions, title, scale), each as a short plain sentence copied from the drawing.`;

export class ReaderError extends Error {
  constructor(message: string, readonly kind: 'key' | 'quota' | 'busy' | 'network' | 'reply' | 'file' | 'model' | 'other' = 'other') {
    super(message);
    this.name = 'ReaderError';
  }
}

/** Split a data URL into mime type and base64 (no network, no key). */
export function splitDataUrl(dataUrl: string): { mime: string; data: string } | undefined {
  const m = /^data:([^;,]+)(?:;[^,]*)?;base64,(.+)$/s.exec(dataUrl);
  return m ? { mime: m[1], data: m[2] } : undefined;
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/** Strip a key (ours, or one Google echoed) from an error string so it can be shown on screen. */
export function sanitizeGoogleText(text: string, key = ''): string {
  let s = text.replace(/\s+/g, ' ').trim();
  const found = s.match(/AIza[0-9A-Za-z_-]{10,}/g) ?? [];
  for (const k of [key.trim(), ...found].filter(Boolean)) s = s.split(k).join('[key]');
  if (s.length > 280) s = `${s.slice(0, 277)}…`;
  return s;
}

/** Turn a failed Google reply into a plain message, including Google's own text. Never contains the key. */
export function explainFailure(status: number, body: unknown, key = ''): ReaderError {
  const err = (body as { error?: { status?: string; message?: string } } | undefined)?.error;
  const code = err?.status ?? '';
  const raw = typeof err?.message === 'string' ? err.message : '';
  const msg = raw.toLowerCase();
  const said = raw ? ` Google said: ${sanitizeGoogleText(raw, key)}` : '';
  const end = ' Nothing was filled in.';
  if (status === 429 || code === 'RESOURCE_EXHAUSTED') {
    return new ReaderError(`Google says the free quota is used up (too many drawings in a short time, or the daily limit). Wait a minute and try again, or try tomorrow.${said}${end}`, 'quota');
  }
  if (status === 401 || status === 403 || code === 'PERMISSION_DENIED' || code === 'UNAUTHENTICATED' || msg.includes('api key')) {
    return new ReaderError(`Google did not accept the key. Check it in Settings: paste it again, with no spaces.${said}${end}`, 'key');
  }
  if (status === 404 || code === 'NOT_FOUND') {
    return new ReaderError(`Google could not find that model (${status}).${said}${end}`, 'model');
  }
  if (status === 400) {
    const fileish = /image|pdf|document|file|media|inline|mime|unable to process/i.test(raw);
    return new ReaderError((fileish
      ? `Google could not read that file (try a clearer photo or a screenshot).${said}${end}`
      : `Google could not use that request (${status}).${said}${end}`), 'file');
  }
  if (status === 503 || status === 500 || status === 502 || status === 504 || code === 'UNAVAILABLE') {
    return new ReaderError(`Google is busy right now. Try again in a minute.${said}${end}`, 'busy');
  }
  return new ReaderError(`Google sent back an error (${status}).${said}${end}`, 'other');
}

/**
 * Choose a current free-tier Flash model from models.list.
 * Skips retired 2.5 names (they can still appear in the list but generateContent returns 404 for new keys),
 * and skips live/TTS/image/pro models. Prefers a flash-lite, then gemini-flash-latest, then any flash.
 */
export function pickFreeFlashModel(listed: unknown, avoid: string[] = []): string | undefined {
  const models = (listed && typeof listed === 'object' && Array.isArray((listed as { models?: unknown }).models))
    ? (listed as { models: { name?: unknown; supportedGenerationMethods?: unknown }[] }).models
    : [];
  const skip = new Set(avoid);
  const names: string[] = [];
  for (const m of models) {
    const name = typeof m?.name === 'string' ? m.name.replace(/^models\//, '') : '';
    if (!name || skip.has(name)) continue;
    const methods = m.supportedGenerationMethods;
    if (Array.isArray(methods) && !methods.includes('generateContent')) continue;
    if (!/flash/i.test(name)) continue;
    if (/tts|live|image|embed|robotics|lyria|(^|-)pro($|-)|2\.5|2\.0|1\.5/i.test(name)) continue;
    names.push(name);
  }
  const stableLite = names.filter((n) => /flash-lite/i.test(n) && !/preview|exp/i.test(n));
  if (stableLite.includes(GEMINI_MODEL)) return GEMINI_MODEL;
  if (stableLite.length) return stableLite[0];
  if (names.includes('gemini-flash-latest')) return 'gemini-flash-latest';
  const stable = names.filter((n) => !/preview|exp/i.test(n));
  return stable[0] ?? names[0];
}

/** Pull the JSON object out of a Gemini reply. */
export function parseReply(body: unknown): unknown {
  const b = body as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[]; promptFeedback?: { blockReason?: string } } | undefined;
  const parts = b?.candidates?.[0]?.content?.parts;
  const text = (parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join('').trim();
  if (!text) {
    throw new ReaderError(b?.promptFeedback?.blockReason
      ? 'Google would not read that drawing. Nothing was filled in.'
      : 'Google sent back nothing for that drawing. Try again or a clearer photo. Nothing was filled in.', 'reply');
  }
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    const v = JSON.parse(cleaned);
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object');
    return v;
  } catch {
    throw new ReaderError('Google\'s reply could not be understood. Try again. Nothing was filled in.', 'reply');
  }
}

const fetchJson = async (
  fetchImpl: FetchLike,
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string },
): Promise<{ ok: boolean; status: number; json: unknown }> => {
  let res: Awaited<ReturnType<FetchLike>>;
  try {
    res = await fetchImpl(url, init);
  } catch {
    throw new ReaderError('Could not reach Google. Check the signal and try again. Nothing was filled in.', 'network');
  }
  let json: unknown;
  try { json = await res.json(); } catch { json = undefined; }
  return { ok: res.ok, status: res.status, json };
};

/** Build the generateContent body. PDFs go as application/pdf, photos as image/*, both in inlineData (REST camelCase). */
export function readerRequestBody(file: { mime: string; data: string }): unknown {
  return {
    contents: [{
      role: 'user',
      parts: [
        { text: PROMPT },
        { inlineData: { mimeType: file.mime, data: file.data } },
      ],
    }],
    // No temperature: Gemini 3.x dropped sampling parameters; sending one can 400.
    generationConfig: { responseMimeType: 'application/json' },
  };
}

/** Send the drawing to Gemini and return the raw reading. Throws ReaderError with a plain-English message. */
export async function readDrawingWithGemini(
  key: string,
  drawing: { dataUrl: string; type: string },
  fetchImpl: FetchLike = (url, init) => fetch(url, init) as unknown as ReturnType<FetchLike>,
): Promise<unknown> {
  const k = key.trim();
  if (!k) throw new ReaderError('No Google key set. Add it in Settings on page 1.', 'key');
  const file = splitDataUrl(drawing.dataUrl);
  if (!file || !(file.mime.startsWith('image/') || file.mime === 'application/pdf')) {
    throw new ReaderError('The drawing reader can read photos, screenshots and PDFs only.', 'file');
  }
  const headers = { 'Content-Type': 'application/json', 'x-goog-api-key': k };
  // The key goes in this header only: never in the address.
  const post = (model: string) => fetchJson(fetchImpl, generateContentUrl(model), {
    method: 'POST',
    headers,
    body: JSON.stringify(readerRequestBody(file)),
  });

  let res = await post(GEMINI_MODEL);
  if (!res.ok && (res.status === 404 || (res.json as { error?: { status?: string } } | undefined)?.error?.status === 'NOT_FOUND')) {
    // The named model is gone (as happened with gemini-2.5-flash). Ask which Flash models this key can use, then retry one.
    const listed = await fetchJson(fetchImpl, MODELS_URL, { method: 'GET', headers: { 'x-goog-api-key': k } });
    const fallback = listed.ok ? pickFreeFlashModel(listed.json, [GEMINI_MODEL]) : undefined;
    if (fallback) res = await post(fallback);
  }
  if (!res.ok) throw explainFailure(res.status, res.json, k);
  return parseReply(res.json);
}

/* ---- from the reading to page 2 ---- */
export interface ReadingItem { key: string; label: string; text: string; /** Wording and view copied from the drawing, so the scaffolder can check. */ raw?: string }
export interface ReadingMissing { key: string; label: string; note: string; /** JSON of what the field held when flagged: the flag shows until it changes. */ was: string }
export interface DrawingReading {
  at: string;
  model: string;
  /** Form key -> JSON of the value put there. A marker shows only while the field still holds exactly this. */
  values: Record<string, string>;
  items: ReadingItem[];
  missing: ReadingMissing[];
  details: string[];
  unreadable: string[];
}

const MM_PER_UNIT: Record<string, number> = { mm: 1, m: 1000, ft: 304.8, in: 25.4 };
type Raw = Record<string, unknown>;

/** MEASURE to mm, or undefined if it is not a clean number + known unit. Extra keys (label, view, role) are ignored. */
export function measureMm(v: unknown): number | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const { value, unit } = v as { value?: unknown; unit?: unknown };
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined;
  const per = typeof unit === 'string' ? MM_PER_UNIT[unit.toLowerCase()] : undefined;
  return per === undefined ? undefined : value * per;
}

export const DIM_ROLES = ['run-along-face', 'return', 'height', 'platform-width', 'bay', 'other'] as const;
export type DimRole = (typeof DIM_ROLES)[number];
export interface DimReading {
  mm: number;
  value: number;
  unit: string;
  label?: string;
  view?: string;
  role?: DimRole;
}

/** MEASURE or DIM to a parsed dimension. */
export function parseDim(v: unknown): DimReading | undefined {
  const mm = measureMm(v);
  if (mm === undefined || !v || typeof v !== 'object') return undefined;
  const { value, unit, label, view, role } = v as { value: number; unit: string; label?: unknown; view?: unknown; role?: unknown };
  const d: DimReading = { mm, value, unit };
  if (typeof label === 'string' && label.trim()) d.label = label.trim();
  if (typeof view === 'string' && view.trim()) d.view = view.trim();
  if (typeof role === 'string' && (DIM_ROLES as readonly string[]).includes(role)) d.role = role as DimRole;
  return d;
}

/** Short line a scaffolder can check against the drawing, e.g. 4m, labelled "WIDTH 4.00", on Front elevation. */
export function formatDimRaw(d: DimReading): string {
  const figure = `${d.value}${d.unit}`;
  const bits = [figure];
  const compact = (s: string) => s.replace(/\s+/g, '').toLowerCase();
  if (d.label && compact(d.label) !== compact(figure)) bits.push(`labelled "${d.label}"`);
  if (d.view) bits.push(`on ${d.view}`);
  if (d.role === 'run-along-face') bits.push('run along the face');
  if (d.role === 'return') bits.push('a return');
  if (d.role === 'height') bits.push('a height');
  if (d.role === 'platform-width') bits.push('platform width');
  if (d.role === 'bay') bits.push('a bay');
  return bits.join(', ');
}

const combinedWording = (d?: DimReading): boolean => {
  if (!d) return false;
  const t = `${d.label ?? ''} ${d.view ?? ''}`.toLowerCase();
  return /total|combined|both elevations|sum of|added together|front\s*\+|and the return|plus the return/.test(t);
};

const unusableAsRun = (role?: DimRole): boolean =>
  role === 'height' || role === 'return' || role === 'platform-width' || role === 'bay';

const sameRun = (a: number, b: number) => Math.abs(a - b) <= 50;
const asInt = (v: unknown): number | undefined => (typeof v === 'number' && Number.isInteger(v) ? v : undefined);
const oneOf = <T extends string>(v: unknown, list: readonly T[]): T | undefined => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : undefined);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string' && s.trim() !== '').map((s) => s.trim()) : []);

const TYPES = ['independent', 'staircase', 'birdcage', 'cantilever', 'loading-bay', 'other'] as const;
const KINDS = ['hop-ups', 'inner', 'fan', 'full'] as const;
const DUTIES = ['very-light', 'light', 'general', 'heavy'] as const;
const LADDERS = ['front-left', 'front-right', 'stop-end-left', 'stop-end-right', 'internal', 'none'] as const;
const LIFT_LADDERS = ['front-left', 'front-right', 'stop-end-left', 'stop-end-right', 'internal'] as const;
const CLAD = ['none', 'netting', 'sheeting', 'tins'] as const;
const TYPE_LABEL: Record<string, string> = { independent: 'Independent', staircase: 'Staircase', birdcage: 'Birdcage', cantilever: 'Cantilever', 'loading-bay': 'Loading bay', other: 'Other' };
const POS_LABEL: Record<string, string> = { 'front-left': 'front, left end', 'front-right': 'front, right end', 'stop-end-left': 'left stop end', 'stop-end-right': 'right stop end', internal: 'through the lift (hatch)', none: 'no ladder' };

/** Sensible ranges in mm. A reading outside one is not used (blank + flagged), never clamped. */
const RANGE = {
  length: [500, 500_000], width: [500, 100_000], kicker: [50, 1500], lift: [300, 4000], gap: [0, 1500], hop: [300, 500_000],
} as const;

/**
 * Apply a raw reading to the form. Only values that are clean and in range are set; every other page 2 value that matters is
 * left as it is if the drawing said nothing, or blanked where the app would otherwise have shown a default, and flagged.
 */
export function applyReading(form: FormState, raw: unknown, now: Date = new Date()): { form: FormState; reading: DrawingReading } {
  const r: Raw = raw && typeof raw === 'object' ? (raw as Raw) : {};
  const f: FormState = { ...form };
  const values: Record<string, string> = {};
  const items: ReadingItem[] = [];
  const missing: ReadingMissing[] = [];
  const unitOf = (): LengthUnit => f.lengthUnit;
  const show = (mm: number) => `${fromMm(mm, unitOf())}${unitOf()}`;
  const gapText = (mm: number) => `${fromGapMm(mm, gapUnit(unitOf()))}${gapUnit(unitOf())}`;
  const describeRaw = (raw: unknown, mm: number | undefined, asGap: boolean): string => {
    if (raw && typeof raw === 'object') {
      const { value, unit } = raw as { value?: unknown; unit?: unknown };
      if (typeof value === 'number' && Number.isFinite(value) && typeof unit === 'string' && unit.trim() !== '') return `${value}${unit}`;
    }
    if (mm === undefined) return 'an unreadable value';
    return asGap ? gapText(mm) : show(mm);
  };
  const put = <K extends keyof FormState>(key: K, value: FormState[K], label: string, text: string, raw?: string) => {
    (f as unknown as Record<string, unknown>)[key] = value;
    values[key] = JSON.stringify(value);
    items.push({ key, label, text, ...(raw ? { raw } : {}) });
  };
  const miss = (key: string, label: string, note: string) => missing.push({ key, label, note, was: JSON.stringify((f as unknown as Record<string, unknown>)[key]) });
  const noteOf = (reason: 'absent' | 'range', what?: string) => (reason === 'absent' ? 'Not on the drawing. Left blank: fill it in.' : `Read as ${what}, which is outside the usual range. Left blank: check the drawing.`);

  const unit = oneOf(r.drawing_unit, ['ft', 'm'] as const);
  if (unit) f.lengthUnit = unit;

  // Type
  const type = oneOf(r.scaffold_type, TYPES);
  if (type) put('scaffoldType', type as ScaffoldType, 'Scaffold type', TYPE_LABEL[type]);
  else miss('scaffoldType', 'Scaffold type', 'Not on the drawing. Left as it was: check it.');
  const t = f.scaffoldType;
  const kind = oneOf(r.cantilever_kind, KINDS);
  if (t === 'cantilever') {
    if (kind) put('cantileverKind', kind as CantileverKind, 'Kind of cantilever', kind);
    else miss('cantileverKind', 'Kind of cantilever', 'Not on the drawing. Left as it was: check it.');
  }
  const indep = t === 'independent' || t === 'cantilever' || t === 'staircase' || t === 'other';
  const bc = t === 'birdcage';
  const lb = t === 'loading-bay';

  // Duty (a loading bay has none)
  if (!lb) {
    const duty = oneOf(r.duty, DUTIES);
    if (duty) put('duty', duty as Duty, 'Load duty', ({ 'very-light': 'Very light duty', light: 'Light duty', general: 'General purpose', heavy: 'Heavy duty' } as Record<string, string>)[duty]);
    else { f.duty = ''; miss('duty', 'Load duty', noteOf('absent')); }
  }

  const measure = (rawKey: string, key: 'lengthMm' | 'widthMm' | 'kickerMm' | 'insideGapMm', label: string, range: readonly [number, number], required: boolean) => {
    const present = r[rawKey] !== null && r[rawKey] !== undefined;
    const mm = measureMm(r[rawKey]);
    if (mm !== undefined && mm >= range[0] && mm <= range[1]) {
      const stored = mmString(mm);
      put(key, stored, label, key === 'insideGapMm' ? gapText(mm) : show(mm));
    } else if (required || present) {
      f[key] = '';
      const shown = key === 'insideGapMm' ? describeRaw(r[rawKey], mm, true) : (mm !== undefined ? show(mm) : 'an unreadable value');
      miss(key, label, present ? noteOf('range', shown) : noteOf('absent'));
    }
  };
  // Length is the run along the face, from one view only. Never a height, a return, a platform width, or a total of two elevations (owner t121).
  const detailsNote: string[] = [];
  let usedWidthAsRun = false;
  const lengthDim = parseDim(r.length);
  const widthDim = parseDim(r.width);
  const unused = (Array.isArray(r.unused_dimensions) ? r.unused_dimensions : []).map(parseDim).filter((d): d is DimReading => !!d);
  const otherRuns = unused.filter((d) => d.role === 'run-along-face' || d.role === 'return');
  const lengthAmbiguous = r.length_ambiguous === true;
  const widthAmbiguous = r.width_ambiguous === true;
  const conflict = (chosen: DimReading) => otherRuns.some((d) => !sameRun(d.mm, chosen.mm));
  const rejectLength = (note: string) => {
    f.lengthMm = '';
    miss('lengthMm', 'Length', note);
  };
  if (lengthAmbiguous || (lengthDim && (unusableAsRun(lengthDim.role) || combinedWording(lengthDim))) || (lengthDim && conflict(lengthDim))) {
    const why = lengthAmbiguous
      ? 'More than one overall run was on the drawing, or it was not clear which figure is the length. Left blank: fill in the run along the face.'
      : lengthDim && combinedWording(lengthDim)
        ? `Read as ${formatDimRaw(lengthDim)}, which looks like a total of more than one view. Left blank: fill in the run along the face from one elevation only.`
        : lengthDim && unusableAsRun(lengthDim.role)
          ? `Read as ${formatDimRaw(lengthDim)}, which is not the run along the face. Left blank: fill in the length of the run.`
          : `Read as ${formatDimRaw(lengthDim!)}, but the drawing also has another overall run. Left blank: check which is the length along the face.`;
    rejectLength(why);
  } else if (lengthDim && lengthDim.mm >= RANGE.length[0] && lengthDim.mm <= RANGE.length[1]) {
    put('lengthMm', mmString(lengthDim.mm), 'Length', show(lengthDim.mm), formatDimRaw(lengthDim));
  } else if (!lb && !bc && widthDim && widthDim.role === 'run-along-face' && widthDim.mm >= RANGE.length[0] && widthDim.mm <= RANGE.length[1] && !widthAmbiguous && !combinedWording(widthDim) && !conflict(widthDim)) {
    // Independent (and similar): a figure written as width but tagged as the run along the face.
    put('lengthMm', mmString(widthDim.mm), 'Length', show(widthDim.mm), formatDimRaw(widthDim));
    detailsNote.push(`Length was read from a width label (${formatDimRaw(widthDim)}). Used as the run along the face: check this.`);
    usedWidthAsRun = true;
  } else {
    f.lengthMm = '';
    const shown = lengthDim ? formatDimRaw(lengthDim) : (r.length !== null && r.length !== undefined ? 'an unreadable value' : undefined);
    miss('lengthMm', 'Length', shown ? noteOf('range', shown) : noteOf('absent'));
  }

  const applyWidth = (required: boolean) => {
    if (widthAmbiguous || (widthDim && (widthDim.role === 'run-along-face' || widthDim.role === 'height' || widthDim.role === 'return' || combinedWording(widthDim)))) {
      f.widthMm = '';
      const why = widthAmbiguous
        ? 'Not clear which figure is the width. Left blank: fill it in.'
        : widthDim ? `Read as ${formatDimRaw(widthDim)}, which is not the plan or platform width. Left blank: check the drawing.` : noteOf('absent');
      if (required || r.width !== null && r.width !== undefined) miss('widthMm', 'Width', why);
      return;
    }
    measure('width', 'widthMm', 'Width', RANGE.width, required);
    const it = items.find((i) => i.key === 'widthMm');
    if (it && widthDim) it.raw = formatDimRaw(widthDim);
  };
  if (bc) applyWidth(true);
  else if (r.width !== null && r.width !== undefined && !lb && !usedWidthAsRun) applyWidth(false);
  measure('kicker_height', 'kickerMm', lb || bc ? 'Foot lift height' : 'Kicker height', RANGE.kicker, true);

  // Lifts and heights
  const lifts = asInt(r.lifts);
  if (lifts !== undefined && lifts >= 1 && lifts <= 20) {
    put('lifts', String(lifts), 'Number of lifts', String(lifts));
    const prev = Math.max(0, Math.floor(Number(form.lifts) || 0));
    if (lifts !== prev) f.boardedLifts = Array.from({ length: lifts }, (_, i) => i + 1);
  } else {
    f.lifts = '';
    miss('lifts', 'Number of lifts', lifts !== undefined ? noteOf('range', String(lifts)) : noteOf('absent'));
  }
  const nLifts = Math.max(0, Math.floor(Number(f.lifts) || 0));

  const heights = Array.isArray(r.lift_heights) ? r.lift_heights.map(measureMm) : undefined;
  const heightOk = (mm: number | undefined) => mm !== undefined && mm >= RANGE.lift[0] && mm <= RANGE.lift[1];
  const metres = (mm: number) => String(Math.round(mm) / 1000);
  const uniform = measureMm(r.lift_height);
  f.liftHeightsM = '';
  f.liftHeightM = '';
  let heightsDone = false;
  if (heights && nLifts > 0 && heights.length === nLifts && heights.every(heightOk)) {
    put('liftHeightsM', heights.map((h) => metres(h!)).join(','), 'Lift heights', heights.map((h) => show(h!)).join(', '));
    heightsDone = true;
  } else if (heights && heights.length > 0) {
    miss('liftHeightsM', 'Lift heights', 'The drawing gave lift heights that do not match the number of lifts, or are outside the usual range. Left blank: fill them in.');
  }
  if (heightOk(uniform)) {
    put('liftHeightM', metres(uniform!), 'Lift height', show(uniform!));
  } else if (!heightsDone) {
    miss('liftHeightM', 'Lift height', r.lift_height !== null && r.lift_height !== undefined ? noteOf('range', uniform !== undefined ? show(uniform) : 'an unreadable value') : noteOf('absent'));
  }

  // Boarded lifts
  const boarded = Array.isArray(r.boarded_lifts) ? r.boarded_lifts.map(asInt) : undefined;
  if (!lb && !bc) {
    if (boarded && boarded.length > 0 && nLifts > 0 && boarded.every((l) => l !== undefined && l >= 1 && l <= nLifts)) {
      const list = [...new Set(boarded as number[])].sort((a, b) => a - b);
      put('boardedLifts', list, 'Boarded lifts', list.join(', '));
    } else {
      miss('boardedLifts', 'Boarded lifts', 'Not on the drawing. All lifts are shown as boarded: check which are.');
    }
  }

  // Boards
  if (indep && t !== 'staircase' && t !== 'other') {
    const board = (rawKey: string, key: 'outsideBoards' | 'insideBoards', label: string) => {
      const n = asInt(r[rawKey]);
      if (n !== undefined && n >= (key === 'insideBoards' ? 0 : 1) && n <= 8) put(key, String(n), label, String(n));
      else { f[key] = ''; miss(key, label, n !== undefined ? noteOf('range', String(n)) : noteOf('absent')); }
    };
    board('outside_boards', 'outsideBoards', 'Outside boards');
    board('inside_boards', 'insideBoards', 'Inside boards');
    // The gap is only worth flagging when it is there.
    measure('gap_from_structure', 'insideGapMm', 'Gap from structure', RANGE.gap, false);
    if (r.gap_from_structure === null || r.gap_from_structure === undefined) {
      f.insideGapMm = '';
      miss('insideGapMm', 'Gap from structure', 'Not on the drawing. Left blank: fill it in if there is a gap.');
    }

    // Ladders
    const ground = oneOf(r.ground_ladder, LADDERS);
    if (ground) put('ladder', ground as LadderPosition, 'Ground ladder', POS_LABEL[ground]);
    else { f.ladder = ''; miss('ladder', 'Ground ladder', noteOf('absent')); }
    if (Array.isArray(r.lift_ladders) && nLifts > 0) {
      const ll: Record<string, LiftLadder> = {};
      const parts: string[] = [];
      for (const e of r.lift_ladders as Raw[]) {
        const lift = asInt(e?.lift);
        const pos = oneOf(e?.position, LIFT_LADDERS);
        if (lift === undefined || lift < 2 || lift > nLifts || !pos) continue;
        const a = pos === 'internal' ? { access: 'internal' as const, end: undefined } : parseLiftAccess(pos);
        ll[String(lift)] = pos === 'internal' ? { on: true, end: 'left', access: 'internal', endManual: false } : { on: true, end: a.end!, access: a.access, endManual: true };
        parts.push(`lift ${lift}: ${POS_LABEL[pos]}`);
      }
      if (parts.length) { f.liftLadders = ll; put('liftLadders', ll, 'Ladders above the first', parts.join('; ')); }
    }

    // Hop-ups
    const hops = Array.isArray(r.hop_ups) ? r.hop_ups.map(measureMm) : [];
    const goodHops = hops.filter((h): h is number => h !== undefined && h >= RANGE.hop[0] && h <= RANGE.hop[1]);
    if (goodHops.length > 0 && goodHops.length === hops.length) {
      put('hopUps', goodHops.map(mmString), 'Hop-ups', goodHops.map(show).join(', '));
    } else if (hops.length > 0) {
      miss('hopUps', 'Hop-ups', 'The drawing shows hop-ups but a length could not be read. Left as it was: check them.');
    } else if (t === 'cantilever' && f.cantileverKind === 'hop-ups') {
      miss('hopUps', 'Hop-ups', 'Not on the drawing. Add each hop-up length on page 2.');
    }
  }

  // Ties and cladding
  if (!lb) {
    const ties = asInt(r.ties);
    if (ties !== undefined && ties >= 0 && ties <= 1000) put('ties', String(ties), 'Ties', String(ties));
    else { f.ties = ''; miss('ties', 'Ties', 'Not on the drawing. Left blank: the tie rule is used until you type a number.'); }
    const clad = oneOf(r.cladding, CLAD);
    if (clad) put('cladding', clad, 'Cladding', claddingLabelOf(clad));
    else miss('cladding', 'Cladding', 'Not on the drawing. Left as it was (None unless you changed it): check it.');
  }

  // Loading bay
  if (lb) {
    const beams = oneOf(r.loading_bay_beams, ['with', 'without'] as const);
    if (beams) put('lbBeams', beams, 'Beams', beams);
    else miss('lbBeams', 'Beams', 'Not on the drawing. Left as it was: check it.');
    const w = r.loading_bay_boards_wide;
    if (w === 8 || w === 10) put('lbWidth', String(w) as '8' | '10', 'Boards wide', String(w));
    else miss('lbWidth', 'Boards wide', 'Not on the drawing. Left as it was: check it.');
    if (f.lbBeams === 'with') {
      const bays = asInt(r.loading_bay_bays);
      if (bays !== undefined && bays >= 1 && bays <= 50) put('lbBays', String(bays), 'Number of bays', String(bays));
      else { f.lbBays = ''; miss('lbBays', 'Number of bays', noteOf('absent')); }
    }
  }

  const designNeeded = t === 'staircase' || t === 'other' || (t === 'cantilever' && f.cantileverKind === 'full');
  const flags = designNeeded ? missing.filter((m) => m.key === 'scaffoldType' || m.key === 'cantileverKind') : missing;
  const designNote = designNeeded ? ['Design needed: worked out from the drawing. No gear is counted.'] : [];

  const reading: DrawingReading = {
    at: now.toISOString(),
    model: GEMINI_MODEL,
    values,
    items,
    missing: flags,
    details: [...designNote, ...detailsNote, ...strings(r.other_details)],
    unreadable: strings(r.unreadable),
  };
  f.reading = reading;
  return { form: f, reading };
}

const claddingLabelOf = (c: string) => ({ none: 'None', netting: 'Debris netting', sheeting: 'Sheeting (monoflex)', tins: 'Tins' } as Record<string, string>)[c] ?? c;

/** 'drawing' while the field still holds what the drawing gave; 'missing' while a flagged field is unchanged. Editing clears both. */
export function fieldSource(form: FormState, key: string): 'drawing' | 'missing' | undefined {
  const rd = form.reading;
  if (!rd) return undefined;
  const cur = JSON.stringify((form as unknown as Record<string, unknown>)[key]);
  if (rd.values[key] !== undefined && rd.values[key] === cur) return 'drawing';
  const m = rd.missing.find((x) => x.key === key);
  if (m && m.was === cur) return 'missing';
  return undefined;
}

/** Wording and view copied from the drawing for this field, if the reader stored one. */
export function rawRead(form: FormState, key: string): string | undefined {
  return form.reading?.items.find((i) => i.key === key)?.raw;
}
