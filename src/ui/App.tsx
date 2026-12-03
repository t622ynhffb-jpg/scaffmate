/**
 * Scaffmate UI. Look and layout follow the owner's previous Scaffmate app (dark header with hazard
 * stripe, 1 · Job Setup / 2 · Scaffold & Loadout workflow, numbered section heads, bordered
 * −/+ steppers, lift cards with a Boarded switch). All quantities come from src/engine.
 */
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { CANTILEVER_KINDS, RULE_BY_ID, SOURCES, calculate, calculateBirdcage, calculateCantilever, calculateLoadingBay } from '../engine';
import type { CalcResult, GearLine, RuleStatus } from '../engine';
import {
  CLADDING_OPTIONS, DUTY_HELP, EXTRA_ITEMS, INSIDE_GAP_LIMIT_HELP, RECOMMENDED_LIFT_M, SCAFFOLD_TYPES, bayPlanFromForm, birdcageBayPlanFromForm, blankForm, claddingLabel, designNeededForm, formIsCalculated, fromGapMm, fromMm, gapOverLimit, gapUnit, isBirdcage, isCantilever, isLoadingBay, landingOf, loadingBayPlanFromForm, notCalculatedNote, perimeterLiftOf, liftAccessValue, liftLadderOf, mapLinks, mmString, normalizeForm, parseLiftAccess, scaffoldTypeLabel, switchUnit, taughtSetup,
  toGapMm, toJobInput, toMm, whatsappUrl, type Drawing, type BirdcageStabilityChoice, type FormState, type GapUnit, type LengthUnit, type ScaffoldType,
} from './form';
import { jobShareText } from './share';
import { loadJobs, saveJobs, type SavedJob } from './storage';
import { Sketches } from './Sketches';
import { SENT_TO_GOOGLE, applyReading, fieldSource, loadKey, rawRead, readDrawingWithGemini, saveKey, ReaderError } from './reader';

const DISCLAIMER = 'Estimator only — not a structural design and not TG20 or SG4 compliance. Ties, rakers and anything flagged must be checked by a competent person.';

const STATUS_LABEL: Record<RuleStatus, string> = {
  confirmed: 'Confirmed rule',
  example: 'Taught example',
  photo: 'From your photos – check',
  sg4: 'SG4:22 (owner-supplied)',
  guidance: 'TG20 / guidance (public source)',
  assumption: 'Assumption – check',
};

const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(' ');

/* ---- small icons (inline, no icon library) ---- */
const Svg = ({ d }: { d: string }) => (
  <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const I = {
  reset: <Svg d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" />,
  download: <Svg d="M12 3v12m0 0-4-4m4 4 4-4M4 21h16" />,
  print: <Svg d="M6 9V3h12v6M6 18H4v-7h16v7h-2M8 14h8v7H8z" />,
  shield: <Svg d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3zM12 8v4m0 4h.01" />,
  save: <Svg d="M5 3h11l3 3v15H5zM8 3v6h8M8 21v-7h8v7" />,
  arrow: <Svg d="M5 12h14m-6-6 6 6-6 6" />,
  pin: <Svg d="M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" />,
  share: <Svg d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13" />,
  upload: <Svg d="M12 15V3m0 0-4 4m4-4 4 4M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />,
};

/* ---- field primitives (patterns from the old app's fields.tsx) ---- */
function SectionHead({ index, title, right }: { index: string; title: string; right?: ReactNode }) {
  return (
    <div className="section-head">
      <span className="sec-index">{index}</span>
      <h3>{title}</h3>
      <div className="sec-right">{right}</div>
    </div>
  );
}

function SrcTag({ src }: { src?: 'drawing' | 'missing' }) {
  if (!src) return null;
  return src === 'drawing'
    ? <span className="src src-drawing" data-testid="src-drawing">from drawing</span>
    : <span className="src src-missing" data-testid="src-missing">not on drawing</span>;
}

function Field(props: { label: string; hint?: string; help?: ReactNode; children: ReactNode; wide?: boolean; src?: 'drawing' | 'missing'; asRead?: string }) {
  return (
    // A div, not a <label>: a label would pass taps on its text to the first button inside (the − of a stepper,
    // or the first option of a toggle). Every control carries its own aria-label.
    <div className={cx('field', props.wide && 'wide')}>
      <span className="field-label"><span>{props.label} <SrcTag src={props.src} /></span>{props.hint && <span className="field-hint">{props.hint}</span>}</span>
      {props.children}
      {props.asRead && <span className="as-read" data-testid={`as-read-${props.label}`}>Drawing said: {props.asRead}</span>}
      {props.help && <span className="help">{props.help}</span>}
    </div>
  );
}

/** Bordered number box with − / + (old app NumField). */
function NumField(props: { label: string; value: string; onChange: (v: string) => void; step?: number; min?: number; max?: number; unit?: string; placeholder?: string; parse?: (v: string) => number }) {
  const step = props.step ?? 1;
  const parse = props.parse ?? ((v: string) => Number(v));
  const bump = (d: number) => {
    const raw = props.value.trim() === '' ? (props.placeholder ?? '') : props.value;
    const parsed = parse(raw);
    const base = Number.isFinite(parsed) ? parsed : 0;
    let v = Math.round((base + d) * 1000) / 1000;
    if (props.min !== undefined) v = Math.max(props.min, v);
    if (props.max !== undefined) v = Math.min(props.max, v);
    props.onChange(String(v));
  };
  const invalid = props.value.trim() !== '' && !Number.isFinite(parse(props.value));
  return (
    <div className={cx('num', invalid && 'invalid')}>
      <button type="button" aria-label={`Decrease ${props.label}`} onClick={() => bump(-step)}>−</button>
      <input aria-label={props.label} inputMode="decimal" value={props.value} placeholder={props.placeholder} onChange={(e) => props.onChange(e.target.value)} />
      {props.unit && <span className="num-unit">{props.unit}</span>}
      <button type="button" aria-label={`Increase ${props.label}`} onClick={() => bump(step)}>+</button>
    </div>
  );
}

function Segmented<T extends string>({ value, options, onChange, label }: { value: T | ''; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (b: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className={cx('switch', checked && 'on')} onClick={() => onChange(!checked)}>
      <span />
    </button>
  );
}

/**
 * A length field that shows the job's unit (ft or m) but stores ONE internal unit (mm or m), so switching units back and
 * forth never changes the stored value. scale = how many mm one stored unit is (1 for mm, 1000 for metres).
 */
function DimField(props: { label: string; value: string; scale: 1 | 1000; unit: LengthUnit; onChange: (stored: string) => void; placeholder?: string; min?: number; max?: number; stepFt?: number; stepM?: number }) {
  const shown = (stored: string) => (stored.trim() === '' ? '' : fromMm(Number(stored) * props.scale, props.unit));
  // The typed text is kept while typing (so "26." is not wiped). If the stored value or unit changes from outside
  // (unit switch, job opened, a button), the box shows the stored value in the current unit straight away.
  const [st, setSt] = useState(() => ({ text: shown(props.value), value: props.value, unit: props.unit }));
  let text = st.text;
  if (st.value !== props.value || st.unit !== props.unit) {
    text = shown(props.value);
    setSt({ text, value: props.value, unit: props.unit });
  }
  const change = (v: string) => {
    const mm = toMm(v, props.unit);
    const stored = v.trim() === '' ? '' : Number.isFinite(mm) ? (props.scale === 1 ? mmString(mm) : String(Math.round((mm / 1000) * 1e6) / 1e6)) : v;
    setSt({ text: v, value: stored, unit: props.unit });
    props.onChange(stored);
  };
  const toUnit = (stored?: string) => (stored && stored.trim() !== '' ? fromMm(Number(stored) * props.scale, props.unit) : undefined);
  const mmHint = props.value.trim() !== '' && Number.isFinite(Number(props.value)) ? `= ${Math.round(Number(props.value) * props.scale)}mm` : '';
  return (
    <>
      <NumField label={props.label} value={text} onChange={change} unit={props.unit} placeholder={toUnit(props.placeholder)}
        step={props.unit === 'ft' ? props.stepFt ?? 0.5 : props.stepM ?? 0.1} min={props.min} max={props.max === undefined ? undefined : Number(toUnit(String(props.max)))} />
      {mmHint && <span className="mono-note dim-mm">{mmHint}</span>}
    </>
  );
}

/**
 * Gap from structure: shown in inches when the job is in feet, and in millimetres when the job is in metres.
 * The stored value stays in mm, so switching units and the 225mm rail threshold never drift.
 */
function GapField(props: { value: string; unit: GapUnit; onChange: (storedMm: string) => void }) {
  const shown = (stored: string) => (stored.trim() === '' ? '' : fromGapMm(stored, props.unit));
  const [st, setSt] = useState(() => ({ text: shown(props.value), value: props.value, unit: props.unit }));
  let text = st.text;
  if (st.value !== props.value || st.unit !== props.unit) {
    text = shown(props.value);
    setSt({ text, value: props.value, unit: props.unit });
  }
  const change = (v: string) => {
    const mm = toGapMm(v, props.unit);
    const stored = v.trim() === '' ? '' : Number.isFinite(mm) ? mmString(mm) : v;
    setSt({ text: v, value: stored, unit: props.unit });
    props.onChange(stored);
  };
  const mmHint = props.unit === 'in' && props.value.trim() !== '' && Number.isFinite(Number(props.value)) ? `= ${mmString(Number(props.value))}mm` : '';
  return (
    <>
      <NumField label="Gap from structure" value={text} onChange={change} unit={props.unit} min={0}
        step={props.unit === 'in' ? 0.125 : 5}
        parse={(v) => { const mm = toGapMm(v, props.unit); return Number.isFinite(mm) ? Number(fromGapMm(mm, props.unit)) : NaN; }} />
      {mmHint && <span className="mono-note dim-mm">{mmHint}</span>}
    </>
  );
}

/** Shrink a photo of a drawing so it fits in browser storage (about 1600px, JPEG). */
async function readDrawing(file: File): Promise<Drawing> {
  const asDataUrl = () => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(file); });
  if (!file.type.startsWith('image/')) {
    if (file.size > 1_500_000) throw new Error('That file is too big to keep in the browser (over 1.5MB). Take a photo or screenshot of the drawing and upload that instead.');
    return { name: file.name, type: file.type || 'application/octet-stream', dataUrl: await asDataUrl() };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not read that image.')); i.src = url; });
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return { name: file.name, type: 'image/jpeg', dataUrl: c.toDataURL('image/jpeg', 0.8) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* ---- output ---- */
function Sources({ ruleId }: { ruleId: string }) {
  const keys = RULE_BY_ID[ruleId]?.sources ?? [];
  if (!keys.length) return null;
  return (
    <div className="rule-sources">Source: {keys.map((k) => {
      const v = (SOURCES as Record<string, string>)[k];
      const m = /^(https?:\S+)\s*(.*)$/.exec(v);
      return m
        ? <a key={k} href={m[1]} target="_blank" rel="noreferrer">{m[2] ? m[2].replace(/^\(|\)$/g, '') : new URL(m[1]).hostname}</a>
        : <span key={k}>{v}</span>;
    }).reduce<ReactNode[]>((acc, el, i) => (i ? [...acc, '; ', el] : [el]), [])}</div>
  );
}

function GearRow({ line, loading }: { line: GearLine; loading: boolean }) {
  const [open, setOpen] = useState(false);
  const statuses = [...new Set(line.contributions.map((c) => c.status))];
  const check = statuses.includes('assumption') || statuses.includes('photo');
  return (
    <li className={cx('gear-row', check && 'has-assumption')}>
      <button className="gear-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="item">{line.item}</span>
        {statuses.includes('photo') && <span className="badge photo">photos</span>}
        {line.hasAssumption && <span className="badge assumption">assumption</span>}
        {loading && !line.tick && <span className="calc">{line.qty}</span>}
        <span className="qty">{line.tick ? '✓' : loading ? line.loadingQty : line.qty}</span>
        <span className="chev">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <ul className="why">
          {line.contributions.map((c) => (
            <li key={c.ruleId}>
              <div className="why-head">
                <strong>{line.tick ? '✓' : `${c.qty} ×`}</strong> {c.ruleTitle} <span className={`badge ${c.status}`}>{STATUS_LABEL[c.status]}</span>
                {RULE_BY_ID[c.ruleId]?.question && <span className="qref">{RULE_BY_ID[c.ruleId].question}</span>}
              </div>
              <div className="rule-text">{RULE_BY_ID[c.ruleId]?.text}</div>
              <Sources ruleId={c.ruleId} />
              <ul className="reasons">
                {c.reasons.slice(0, 6).map((r) => <li key={r}>{r}</li>)}
                {c.reasons.length > 6 && <li>… and {c.reasons.length - 6} more positions</li>}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** Tube counts by stock length with a bar (old app tube-stock grid). */
function TubeGrid({ result, loading }: { result: CalcResult; loading: boolean }) {
  const tubes = result.gearList.filter((l) => l.category === 'Tubes');
  const q = (l: GearLine) => (loading ? l.loadingQty : l.qty);
  const max = Math.max(1, ...tubes.map(q));
  return (
    <div className="tube-grid" aria-label="Tubes by length">
      {tubes.map((l) => (
        <div key={l.key} className="tube-cell">
          <div className="tube-ft">{l.item.replace(' tube', '')}</div>
          <div className="tube-q">{q(l)}</div>
          <div className="tube-bar" style={{ transform: `scaleX(${q(l) / max})` }} />
        </div>
      ))}
    </div>
  );
}

function toCsv(form: FormState, result: CalcResult | undefined, loading: boolean) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const rows: (string | number)[][] = [
    ['Scaffmate gear list'], ['Job', form.jobName], ['Scaffold type', scaffoldTypeLabel(form.scaffoldType)], ...(isBirdcage(form.scaffoldType) || isLoadingBay(form.scaffoldType) ? [] : [['Cladding', claddingLabel(form.cladding)]]),
    ['Reference', form.reference ?? ''], ['Customer', form.customer], ['Address', form.address],
    [DISCLAIMER],
  ];
  if (!formIsCalculated(form)) {
    rows.push([], [notCalculatedNote(form)]);
    return rows.map((r) => r.map(esc).join(',')).join('\r\n');
  }
  if (result?.ok) {
    rows.push([], ['Category', 'Item', 'Quantity', ...(loading ? ['Loading quantity'] : [])],
      ...result.gearList.map((l) => [l.category, l.item, l.tick ? 'Yes' : l.qty, ...(loading ? [l.tick ? 'Yes' : l.loadingQty] : [])]),
      [], ['Check before loading'],
      ...result.flags.filter((f) => f.level !== 'info').map((f) => [f.level, f.message]));
  }
  return rows.map((r) => r.map(esc).join(',')).join('\r\n');
}

function Loadout({ result, loading, setLoading }: { result: CalcResult; loading: boolean; setLoading: (b: boolean) => void }) {
  const cats = [...new Set(result.gearList.map((l) => l.category))];
  return (
    <div className="loadout">
      <TubeGrid result={result} loading={loading} />
      <label className="check">
        <input type="checkbox" checked={loading} onChange={(e) => setLoading(e.target.checked)} />
        <span>Loading quantities (round up)</span>
      </label>
      {cats.map((cat) => (
        <div key={cat} className="cat">
          <div className="cat-head"><span>{cat}</span><span>{loading ? 'Calc · Load' : 'Qty'}</span></div>
          <ul className="gear">
            {result.gearList.filter((l) => l.category === cat).map((l) => <GearRow key={l.key} line={l} loading={loading} />)}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** Birdcage: what a lift is. Boarded lifts come from the Boarding choice, not a switch. */
function bcLiftState(f: FormState, lift: number, lifts: number): 'Boarded' | 'Perimeter boards' | 'Unboarded' {
  if (f.bcBoarding === 'full' || lift === lifts) return 'Boarded';
  if (f.bcBoarding === 'top-perimeter' && lift === perimeterLiftOf(f)) return 'Perimeter boards';
  return 'Unboarded';
}

/** What the drawing reader found and what it could not (owner t109): shown on page 1 and at the top of page 2. */
function ReadingSummary({ form, compact }: { form: FormState; compact?: boolean }) {
  const rd = form.reading;
  if (!rd) return null;
  return (
    <div className="reading" data-testid={compact ? 'reading-page2' : 'reading-page1'}>
      <p className="reading-head"><b>Read from the drawing</b> · check every value and change anything wrong.</p>
      {rd.items.length > 0 && (
        <ul className="reading-list" aria-label="Read from the drawing">
          {rd.items.map((i) => (
            <li key={i.key}>
              <span className="reading-key">{i.label}</span>
              <b>{i.text}</b>
              {i.raw && <span className="as-read" data-testid={`as-read-${i.key}`}>Drawing said: {i.raw}</span>}
            </li>
          ))}
        </ul>
      )}
      {rd.missing.length > 0 && (
        <div className="reading-missing" role="status">
          <p className="reading-sub">Not on the drawing, or not clear: left blank, fill in on page 2</p>
          <ul aria-label="Not on the drawing">
            {rd.missing.map((m) => <li key={m.key}><b>{m.label}</b> <span>{m.note}</span></li>)}
          </ul>
        </div>
      )}
      {rd.unreadable.length > 0 && <p className="help">Could not read: {rd.unreadable.join('; ')}</p>}
      {!compact && rd.details.length > 0 && (
        <details className="sub"><summary>Other details on the drawing ({rd.details.length})</summary><ul>{rd.details.map((d, k) => <li key={k}>{d}</li>)}</ul></details>
      )}
    </div>
  );
}

type Screen = 'setup' | 'estimate';
type OutTab = 'loadout' | 'sketches' | 'notes';

export function App() {
  const [form, setForm] = useState<FormState>(blankForm);
  const [jobs, setJobs] = useState<SavedJob[]>(loadJobs);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [savedAt, setSavedAt] = useState<string>('');
  const [screen, setScreen] = useState<Screen>('setup');
  const [outTab, setOutTab] = useState<OutTab>('loadout');
  const [showSketches, setShowSketches] = useState(false);

  const [storeMsg, setStoreMsg] = useState('');
  const [drawingMsg, setDrawingMsg] = useState('');
  // Drawing reader (owner t109): the Google key lives in this phone's localStorage only, never in a saved job.
  const [apiKey, setApiKey] = useState<string>(loadKey);
  const [keyDraft, setKeyDraft] = useState('');
  const [keyMsg, setKeyMsg] = useState('');
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState('');
  const readSeq = useRef(0);
  const persist = (next: SavedJob[]) => {
    setJobs(next);
    if (saveJobs(next)) { setStoreMsg(''); return true; }
    setStoreMsg('Could not save in this browser: storage is full. Remove the drawing from this job or delete old jobs, then save again.');
    return false;
  };

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => { setForm((f) => ({ ...f, [k]: v })); setSavedAt(''); };
  const lifts = Math.max(0, Math.min(20, Math.floor(Number(form.lifts) || 0)));
  const setLifts = (v: string) =>
    setForm((f) => {
      const n = Math.max(0, Math.min(20, Math.floor(Number(v) || 0)));
      const prevN = Math.max(0, Math.floor(Number(f.lifts) || 0));
      const kept = f.boardedLifts.filter((l) => l <= n);
      const added = Array.from({ length: Math.max(0, n - prevN) }, (_, i) => prevN + i + 1);
      return { ...f, lifts: v, boardedLifts: [...kept, ...added].sort((a, b) => a - b) };
    });
  const perLift = form.liftHeightsM.split(',').map((s) => s.trim());
  const setLiftHeight = (i: number, v: string) => {
    const arr = Array.from({ length: lifts }, (_, k) => perLift[k] ?? '');
    arr[i] = v;
    set('liftHeightsM', arr.every((x) => x === '') ? '' : arr.join(','));
  };

  const { input, birdcageInput, loadingBayInput, cantileverKind, missing } = useMemo(() => toJobInput(form), [form]);
  const result = useMemo(() => (
    input ? (cantileverKind ? calculateCantilever(input, cantileverKind) : calculate(input))
      : birdcageInput ? calculateBirdcage(birdcageInput)
      : loadingBayInput ? calculateLoadingBay(loadingBayInput)
      : undefined
  ), [input, birdcageInput, loadingBayInput, cantileverKind]);
  const bc = isBirdcage(form.scaffoldType);
  const lb = isLoadingBay(form.scaffoldType);
  const cant = isCantilever(form.scaffoldType);
  const calc = formIsCalculated(form);
  const designNeeded = designNeededForm(form);
  const noteText = notCalculatedNote(form);
  /** Independent-style forms: Independent, and Cantilever (hop-ups, inner, fan). */
  const indep = !bc && !lb;
  const hopCapable = indep && (!cant || form.cantileverKind === 'hop-ups');
  const lbPlan = useMemo(() => loadingBayPlanFromForm(form), [form]);
  // What the automatic bay count would be, shown when the bays are set by hand.
  const autoBays = useMemo(() => {
    if (!input || input.bayCount === undefined) return undefined;
    const r = calculate({ ...input, bayCount: undefined });
    return r.ok ? r.geometry!.bays.length : undefined;
  }, [input]);
  const u = form.lengthUnit;
  const gapOver = gapOverLimit(form.insideGapMm);
  const gUnit = gapUnit(u);
  const landing = landingOf(form);
  const setLiftLadder = (lift: number, patch: Partial<{ on: boolean; end: 'left' | 'right'; access: 'front' | 'stop-end' | 'internal' }>) => {
    setForm((f) => {
      const cur = liftLadderOf(f, lift);
      const userSetEnd = patch.end !== undefined;
      const next = {
        on: patch.on ?? cur.on,
        access: patch.access ?? cur.access,
        end: userSetEnd ? patch.end! : cur.end,
        endManual: userSetEnd ? true : f.liftLadders[String(lift)]?.endManual === true,
      };
      return { ...f, liftLadders: { ...f.liftLadders, [String(lift)]: next } };
    });
    setSavedAt('');
  };
  const links = mapLinks(form.address);
  const hasAddress = form.address.trim() !== '';
  /** Send the drawing to Google and prefill page 2. Fills only what is on the drawing; the rest stays blank and is flagged. */
  const runReader = async (d: Drawing, key: string) => {
    const seq = ++readSeq.current;
    setReading(true);
    setReadError('');
    try {
      const raw = await readDrawingWithGemini(key, d);
      if (seq !== readSeq.current) return;
      setForm((f) => applyReading(f, raw).form);
      setSavedAt('');
    } catch (e) {
      if (seq !== readSeq.current) return;
      setReadError(e instanceof ReaderError ? e.message : 'The drawing could not be read. Nothing was filled in.');
    } finally {
      if (seq === readSeq.current) setReading(false);
    }
  };
  const onDrawing = async (file: File | undefined) => {
    if (!file) return;
    setDrawingMsg('');
    setReadError('');
    try {
      const d = await readDrawing(file);
      setForm((f) => ({ ...f, drawing: d, reading: null }));
      setSavedAt('');
      if (apiKey) void runReader(d, apiKey);
    } catch (e) { setDrawingMsg((e as Error).message); }
  };
  const removeDrawing = () => { readSeq.current++; setReading(false); setReadError(''); setForm((f) => ({ ...f, drawing: null, reading: null })); setSavedAt(''); };
  const storeKey = () => {
    const k = keyDraft.trim();
    if (!k) { setKeyMsg('Paste the key first.'); return; }
    if (!saveKey(k)) { setKeyMsg('Could not save the key in this browser.'); return; }
    setApiKey(k); setKeyDraft(''); setKeyMsg('Key saved on this phone.');
  };
  const clearKey = () => { saveKey(''); setApiKey(''); setKeyDraft(''); setKeyMsg('Key removed from this phone.'); };

  const show = (s: Screen) => { setScreen(s); window.scrollTo({ top: 0 }); };
  const newJob = () => { setForm(blankForm()); setCurrentId(null); setSavedAt(''); show('setup'); };
  const save = () => {
    const id = currentId ?? `job-${Date.now()}`;
    const now = new Date();
    if (!persist([{ id, savedAt: now.toISOString(), form }, ...jobs.filter((j) => j.id !== id)])) return;
    setCurrentId(id);
    setSavedAt(now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
  };
  const open = (id: string) => {
    const j = jobs.find((x) => x.id === id);
    if (j) { setForm(normalizeForm(j.form)); setCurrentId(id); setSavedAt(new Date(j.savedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })); }
  };
  const remove = () => {
    if (!currentId) return;
    persist(jobs.filter((j) => j.id !== currentId));
    newJob();
  };
  const canExport = !calc || !!result?.ok;
  const exportCsv = () => {
    if (!canExport) return;
    const blob = new Blob([toCsv(form, result, loading)], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(form.jobName || 'scaffmate-job').replace(/[^\w-]+/g, '-')}-gear-list.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const g = result?.ok ? result.geometry : undefined;
  const bg = result?.ok ? result.birdcage : undefined;
  const lbg = result?.ok ? result.loadingBay : undefined;
  const bayPlan = useMemo(() => bayPlanFromForm(form), [form]);
  const bcBays = useMemo(() => birdcageBayPlanFromForm(form), [form]);
  const m = (mm: number) => (form.lengthUnit === 'ft' ? `${(mm / 304.8).toFixed(1)}ft` : `${(mm / 1000).toFixed(2)}m`);
  const issues = result?.ok ? result.flags.filter((f) => f.level !== 'info') : [];
  const notes = result?.ok ? result.flags.filter((f) => f.level === 'info') : [];

  return (
    <div className="page">
      <header className="masthead no-print">
        <div className="hazard thin" />
        <div className="mast-inner">
          <div className="brand">
            <span className="wordmark">Scaffmate</span>
            <span className="tagline">gear list estimator · UK tube &amp; fitting</span>
          </div>
          <span className="save-status"><span className={cx('dot', savedAt ? 'ok' : 'idle')} />{savedAt ? `Saved in this browser ${savedAt}` : currentId ? 'Unsaved changes' : 'Not saved yet'}</span>
          <div className="mast-actions">
            <button className="hbtn" onClick={newJob} title="New job">{I.reset}<span className="hide-sm">New job</span></button>
            <button className="hbtn" onClick={exportCsv} disabled={!canExport}>{I.download}CSV</button>
            <button className="hbtn primary" onClick={() => { setScreen('estimate'); setOutTab('loadout'); setTimeout(() => window.print(), 50); }} disabled={!canExport}>{I.print}Print / PDF</button>
          </div>
        </div>
      </header>
      <div className="disclaimer no-print" role="note">{I.shield}<span>{DISCLAIMER}</span></div>

      <nav className="workflow no-print" aria-label="Job workflow" role="tablist">
        <button role="tab" aria-selected={screen === 'setup'} className={screen === 'setup' ? 'on' : ''} onClick={() => show('setup')}>1 · Job setup</button>
        <button role="tab" aria-selected={screen === 'estimate'} className={screen === 'estimate' ? 'on' : ''} onClick={() => show('estimate')}>2 · Scaffold &amp; loadout</button>
        <div className="jobs">
          <select aria-label="Saved jobs" value={currentId ?? ''} onChange={(e) => e.target.value && open(e.target.value)}>
            <option value="">{jobs.length ? `Saved jobs (${jobs.length})` : 'No saved jobs'}</option>
            {jobs.map((j) => <option key={j.id} value={j.id}>{j.form.jobName || 'Untitled job'} — {new Date(j.savedAt).toLocaleDateString('en-GB')}</option>)}
          </select>
          <button className="btn dark" onClick={save}>{I.save}Save job</button>
          {currentId && <button className="btn ghost" onClick={remove}>Delete</button>}
        </div>
      </nav>

      {storeMsg && <p className="store-error no-print" role="alert">{storeMsg}</p>}

      {screen === 'setup' && (
        <main className="setup" data-testid="page-1">
          <SectionHead index="01" title="Job" />
          <div className="stack">
            <Field label="Job title"><input aria-label="Job name" placeholder="e.g. Mill Lane front elevation" value={form.jobName} onChange={(e) => set('jobName', e.target.value)} /></Field>
            <Field label="Site address" help="Street, town and postcode.">
              <textarea aria-label="Address" rows={3} placeholder={'e.g. 10 Example Road\nTown\nPostcode'} value={form.address} onChange={(e) => set('address', e.target.value)} />
            </Field>
            <div className="map-links" aria-label="Map links">
              {([['Waze', links.waze], ['Google Maps', links.google], ['Apple Maps', links.apple]] as const).map(([name, href]) => (
                <a key={name} className={cx('btn', !hasAddress && 'disabled')} href={hasAddress ? href : undefined} aria-disabled={!hasAddress} target="_blank" rel="noreferrer">{I.pin}{name}</a>
              ))}
            </div>
            {!hasAddress && <p className="help">Type the address to open it in Waze, Google Maps or Apple Maps.</p>}
          </div>

          <div className="spacer" />
          <SectionHead index="02" title="Drawing" />
          <div className="dropzone grid-paper">
            <div className="hazard bar" />
            {form.drawing ? (
              <>
                {form.drawing.type.startsWith('image/')
                  ? <img className="drawing-preview" src={form.drawing.dataUrl} alt={`Drawing: ${form.drawing.name}`} />
                  : <a className="dz-title" href={form.drawing.dataUrl} download={form.drawing.name}>{form.drawing.name}</a>}
                <div className="row-between">
                  <span className="mono-note">{form.drawing.name}</span>
                  <button className="btn ghost" onClick={removeDrawing}>Remove</button>
                </div>
              </>
            ) : (
              <label className="upload">
                <input type="file" accept="image/*,application/pdf" aria-label="Upload drawing" onChange={(e) => { void onDrawing(e.target.files?.[0]); e.target.value = ''; }} />
                <span className="btn dark">{I.upload}Upload drawing</span>
                <span className="dz-body">Photo, screenshot or PDF. Kept with the job when you save it.</span>
              </label>
            )}
            {drawingMsg && <p className="errors-inline" role="alert">{drawingMsg}</p>}
            {form.drawing && apiKey && (
              <div className="reader-row">
                <button className="btn dark" onClick={() => void runReader(form.drawing!, apiKey)} disabled={reading} data-testid="read-drawing">{reading ? 'Reading the drawing…' : form.reading ? 'Read the drawing again' : 'Read the drawing'}</button>
              </div>
            )}
            {reading && <p className="help" role="status" data-testid="reading-status">Reading the drawing with Google. This can take up to a minute.</p>}
            {readError && <p className="errors-inline" role="alert" data-testid="reader-error">{readError}</p>}
            {form.drawing && !apiKey && <p className="help" data-testid="no-key-note">To fill page 2 from this drawing, add your Google key under Settings below.</p>}
            <p className="pill-note" data-testid="sent-to-google">{SENT_TO_GOOGLE}</p>
            <ReadingSummary form={form} />
          </div>

          <div className="spacer" />
          <SectionHead index="03" title="Save & share" />
          <div className="share-row">
            <button className="btn dark" onClick={save}>{I.save}Save job</button>
            <a className="btn whatsapp" href={whatsappUrl(jobShareText(form, result, loading))} target="_blank" rel="noreferrer">{I.share}Share on WhatsApp</a>
          </div>
          <p className="help">{savedAt ? `Saved in this browser at ${savedAt}.` : 'Saves in this browser on this phone.'} WhatsApp sends the job, the address and {calc ? (result?.ok ? 'the gear list as text' : 'the gear list as text (once page 2 is filled in)') : designNeeded ? 'the type, with a note that it needs a design' : 'the type, with a note that it is not calculated yet'}.</p>

          <details className="sub more-details" data-testid="settings">
            <summary>Settings · drawing reader</summary>
            <div className="stack">
              <Field label="Google Gemini key" help="Free key from Google AI Studio. Saved on this phone only, in this browser. It is sent only to Google when a drawing is read, and never saved in a job, shared or printed.">
                <input aria-label="Google Gemini key" type="password" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false}
                  placeholder={apiKey ? 'Key saved on this phone: paste a new one to replace it' : 'Paste your key here'} value={keyDraft}
                  onChange={(e) => { setKeyDraft(e.target.value); setKeyMsg(''); }} />
              </Field>
              <div className="share-row">
                <button className="btn dark" onClick={storeKey}>Save key</button>
                {apiKey && <button className="btn ghost" onClick={clearKey}>Remove key</button>}
              </div>
              <p className="help" role="status" data-testid="key-status">{keyMsg || (apiKey ? 'A key is saved on this phone. New drawings are read when you upload them.' : 'No key yet. Drawings are not read until you add one.')}</p>
              <p className="help">{SENT_TO_GOOGLE}</p>
            </div>
          </details>

          <details className="sub more-details">
            <summary>More job details</summary>
            <div className="stack">
              <Field label="Customer name"><input aria-label="Customer" placeholder="e.g. Acme Scaffolding" value={form.customer} onChange={(e) => set('customer', e.target.value)} /></Field>
              <Field label="Job reference"><input className="mono" aria-label="Job reference" placeholder="e.g. JOB-104" value={form.reference ?? ''} onChange={(e) => set('reference', e.target.value)} /></Field>
              <Field label="Notes"><textarea aria-label="Notes" rows={3} value={form.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
            </div>
          </details>

          <button className="btn primary big" onClick={() => show('estimate')}>Continue to scaffold &amp; loadout {I.arrow}</button>
        </main>
      )}

      {screen === 'estimate' && (
        <main className="estimate">
          <aside className="editor no-print" data-testid="page-2">
            {form.reading && <section><ReadingSummary form={form} compact /></section>}
            <section>
              <SectionHead index="01" title="Type & duty" />
              <div className="stack">
                <Field label="Scaffolding type" src={fieldSource(form, 'scaffoldType')} help={bc ? 'Birdcage, tube & fitting. Public TG20 rules only; see what is not calculated below.' : lb ? 'Loading bay tower, tube & fitting. Public TG20 rules only; see what is not calculated below.' : cant ? 'Cantilever, tube & fitting. Choose the kind below.' : form.scaffoldType === 'independent' ? 'Independent tube & fitting, straight run.' : undefined}>
                  <select aria-label="Scaffold type" value={form.scaffoldType} onChange={(e) => set('scaffoldType', e.target.value as ScaffoldType)}>
                    {SCAFFOLD_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>{scaffoldTypeLabel(t.value, true)}</option>
                    ))}
                  </select>
                </Field>
                {cant && (
                  <Field label="Kind of cantilever" src={fieldSource(form, 'cantileverKind')} help={CANTILEVER_KINDS.find((k) => k.value === form.cantileverKind)?.help}>
                    <div data-testid="cantilever-kind">
                      <select aria-label="Cantilever kind" value={form.cantileverKind}
                        onChange={(e) => {
                          const v = e.target.value as FormState['cantileverKind'];
                          setForm((f) => ({ ...f, cantileverKind: v, ...(v === 'inner' ? { insideBoards: '5' } : {}) }));
                          setSavedAt('');
                        }}>
                        {CANTILEVER_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                      </select>
                    </div>
                  </Field>
                )}
                {!calc && (
                  <p className="not-calculated" role="status" data-testid="not-calculated">{noteText}</p>
                )}
                {!lb && (
                <Field label="Load duty" src={fieldSource(form, 'duty')}
                  help={DUTY_HELP[form.duty] ?? DUTY_HELP['']}>
                  <select aria-label="Duty" value={form.duty} onChange={(e) => set('duty', e.target.value as FormState['duty'])}>
                    <option value="">Choose…</option>
                    {(!bc || form.duty === 'very-light') && <option value="very-light">Very light duty</option>}
                    <option value="light">Light duty</option>
                    <option value="general">General purpose</option>
                    <option value="heavy">Heavy duty</option>
                  </select>
                </Field>
                )}
                {lb && <p className="help" data-testid="lb-no-duty">A loading bay is not set by duty: TG20 gives a maximum load of 10 kN/m² for the tower.</p>}
              </div>
            </section>

            {bc ? (
            <section data-testid="birdcage-plan">
              <SectionHead index="02" title="Plan, location & boarding" />
              <div className="stack">
                <Field label="Units" help="Changes every measurement on the job. Switch back and forth freely: nothing drifts.">
                  <Segmented label="Length unit" value={u} onChange={(v) => setForm((f) => switchUnit(f, v))} options={[{ value: 'ft', label: 'Feet (ft)' }, { value: 'm', label: 'Metres (m)' }]} />
                </Field>
                <div className="grid2">
                  <Field label="Length" src={fieldSource(form, 'lengthMm')} asRead={rawRead(form, 'lengthMm')} hint={u} help="Overall, end to end of the ledgers.">
                    <DimField label="Length" value={form.lengthMm} scale={1} unit={u} onChange={(v) => set('lengthMm', v)} min={0} />
                  </Field>
                  <Field label="Width" src={fieldSource(form, 'widthMm')} asRead={rawRead(form, 'widthMm')} hint={u} help="Overall, end to end of the transoms.">
                    <DimField label="Width" value={form.widthMm} scale={1} unit={u} onChange={(v) => set('widthMm', v)} min={0} />
                  </Field>
                </div>
                <Field label="Location" help={form.bcLocation === 'outside' ? 'TG20 covers outside birdcages, but the public limits are not published. Nothing outside-specific is checked.' : 'Inside, not exposed to wind. The public TG20 checker covers this.'}>
                  <div data-testid="bc-location">
                    <Segmented label="Birdcage location" value={form.bcLocation} onChange={(v) => set('bcLocation', v)} options={[{ value: 'inside', label: 'Inside' }, { value: 'outside', label: 'Outside' }]} />
                  </div>
                </Field>
                <Field label="Stability" help="Freestanding, tied or butted. Mixed lets one direction differ from the other. Ties and butting are not counted: the public TG20 material does not give them.">
                  <div data-testid="bc-stability">
                    <select aria-label="Stability" value={form.bcStability} onChange={(e) => set('bcStability', e.target.value as BirdcageStabilityChoice)}>
                      <option value="freestanding">Freestanding</option>
                      <option value="tied">Tied</option>
                      <option value="butted">Butted</option>
                      <option value="mixed">Mixed (different each way)</option>
                    </select>
                  </div>
                </Field>
                {form.bcStability === 'mixed' && (
                  <div className="grid2" data-testid="bc-stability-mixed">
                    <Field label="Along the length">
                      <select aria-label="Stability along the length" value={form.bcStabilityLength} onChange={(e) => set('bcStabilityLength', e.target.value as FormState['bcStabilityLength'])}>
                        <option value="freestanding">Freestanding</option>
                        <option value="tied">Tied</option>
                        <option value="butted">Butted</option>
                      </select>
                    </Field>
                    <Field label="Across the width">
                      <select aria-label="Stability across the width" value={form.bcStabilityWidth} onChange={(e) => set('bcStabilityWidth', e.target.value as FormState['bcStabilityWidth'])}>
                        <option value="freestanding">Freestanding</option>
                        <option value="tied">Tied</option>
                        <option value="butted">Butted</option>
                      </select>
                    </Field>
                  </div>
                )}
                <Field label="Boarding" help={
                  form.bcBoarding === 'top' ? 'Only the top lift is boarded. One lift can carry the full load.'
                  : form.bcBoarding === 'top-perimeter' ? 'Top lift fully boarded plus one perimeter lift. Needs at least 2 lifts. The perimeter lift is flagged: its board layout is not in the public TG20 material.'
                  : 'Every lift boarded. TG20 lets only one lift carry the full load, plus a second at half load.'
                }>
                  <div data-testid="bc-boarding">
                    <select aria-label="Boarding" value={form.bcBoarding} onChange={(e) => set('bcBoarding', e.target.value as FormState['bcBoarding'])}>
                      <option value="top">Top lift only</option>
                      <option value="top-perimeter">Top + perimeter lift</option>
                      <option value="full">Fully boarded</option>
                    </select>
                  </div>
                </Field>
                {form.bcBoarding === 'top-perimeter' && (
                  lifts < 2
                    ? <p className="not-calculated" role="status" data-testid="bc-perimeter-needs-2">Top + perimeter needs at least 2 lifts. Add a lift.</p>
                    : (
                      <Field label="Perimeter lift" hint="lift number" help={`Blank = lift ${lifts - 1} (the lift below the top).`}>
                        <NumField label="Perimeter lift" value={form.bcPerimeterLift} onChange={(v) => set('bcPerimeterLift', v)} min={1} max={lifts - 1} placeholder={String(perimeterLiftOf(form) ?? lifts - 1)} />
                      </Field>
                    )
                )}
              </div>
            </section>
            ) : lb ? (
            <section data-testid="loading-bay-plan">
              <SectionHead index="02" title="Loading bay" />
              <div className="stack">
                <Field label="Units" help="Changes every measurement on the job. Switch back and forth freely: nothing drifts.">
                  <Segmented label="Length unit" value={u} onChange={(v) => setForm((f) => switchUnit(f, v))} options={[{ value: 'ft', label: 'Feet (ft)' }, { value: 'm', label: 'Metres (m)' }]} />
                </Field>
                <Field label="Length" src={fieldSource(form, 'lengthMm')} asRead={rawRead(form, 'lengthMm')} hint={u} help={form.lbBeams === 'without' ? 'Overall, along the façade. Without beams: four bays of 0.9m at most, so up to 3.7m.' : 'Overall, along the façade.'}>
                  <DimField label="Length" value={form.lengthMm} scale={1} unit={u} onChange={(v) => set('lengthMm', v)} min={0} />
                </Field>
                <Field label="Beams" src={fieldSource(form, 'lbBeams')} help={form.lbBeams === 'without' ? 'Without beams: four bays of 0.9m at most, staggered standards.' : 'With beams: the beams and double standards are not calculated (not in the public TG20 material). You enter the number of bays.'}>
                  <div data-testid="lb-beams">
                    <Segmented label="Beams" value={form.lbBeams} onChange={(v) => set('lbBeams', v)} options={[{ value: 'without', label: 'Without beams' }, { value: 'with', label: 'With beams' }]} />
                  </div>
                </Field>
                {form.lbBeams === 'with' && (
                  <Field label="Number of bays" src={fieldSource(form, 'lbBays')} hint="along the length" help="Not in the public TG20 material: from the compliance check or the beam maker.">
                    <NumField label="Number of bays" value={form.lbBays} onChange={(v) => set('lbBays', v)} min={1} max={60} />
                  </Field>
                )}
                <Field label="Width" src={fieldSource(form, 'lbWidth')} help={form.lbWidth === '8' ? '8 boards wide: two bays across, 6 + 2 boards.' : '10 boards wide: three bays across, 3 + 4 + 3 boards.'}>
                  <div data-testid="lb-width">
                    <Segmented label="Boards wide" value={form.lbWidth} onChange={(v) => set('lbWidth', v)} options={[{ value: '8', label: '8 boards' }, { value: '10', label: '10 boards' }]} />
                  </div>
                </Field>
                <Field label="Loading platform lift" hint="lift number" help={`Boarded across the full ${form.lbWidth} boards with guardrails and toe boards. Blank = the top lift${lifts ? ` (lift ${lifts})` : ''}.`}>
                  <NumField label="Loading platform lift" value={form.lbPlatformLift} onChange={(v) => set('lbPlatformLift', v)} min={1} max={Math.max(1, lifts)} placeholder={lifts ? String(lifts) : undefined} />
                </Field>
              </div>
            </section>
            ) : (
            <section>
              <SectionHead index="02" title="Length & boards" />
              <div className="stack">
                <Field label="Units" help="Changes every measurement on the job. Switch back and forth freely: nothing drifts.">
                  <Segmented label="Length unit" value={u} onChange={(v) => setForm((f) => switchUnit(f, v))} options={[{ value: 'ft', label: 'Feet (ft)' }, { value: 'm', label: 'Metres (m)' }]} />
                </Field>
                <Field label="Length" src={fieldSource(form, 'lengthMm')} asRead={rawRead(form, 'lengthMm')} hint={u} help="Whole length, end to end of the boards.">
                  <DimField label="Length" value={form.lengthMm} scale={1} unit={u} onChange={(v) => set('lengthMm', v)} min={0} />
                </Field>
                <div className="grid2">
                  <div className="mini-card">
                    <Field label="Outside boards" src={fieldSource(form, 'outsideBoards')} hint="boards"><NumField label="Outside boards" value={form.outsideBoards} onChange={(v) => set('outsideBoards', v)} min={1} max={8} /></Field>
                    <p className="help">Between the standards. 4 = 38in.</p>
                  </div>
                  <div className="mini-card">
                    <Field label={cant && form.cantileverKind === 'inner' ? 'Inner cantilever boards' : 'Inside boards'} src={fieldSource(form, 'insideBoards')} hint="boards"><NumField label="Inside boards" value={form.insideBoards} onChange={(v) => set('insideBoards', v)} min={cant && form.cantileverKind === 'inner' ? 1 : 0} max={cant && form.cantileverKind === 'inner' ? 5 : 6} /></Field>
                    <p className="help">{cant && form.cantileverKind === 'inner' ? 'Single-lift inner cantilever platform, up to 5 boards wide. Untick the other boarded lifts.' : 'Towards the building, on the transom ends.'}</p>
                  </div>
                </div>
                <Field label="Gap from structure" src={fieldSource(form, 'insideGapMm')} hint={gUnit} help={`Over ${INSIDE_GAP_LIMIT_HELP} brings up the inside handrail choice.`} >
                  <div data-testid="gap-field">
                    <GapField value={form.insideGapMm ?? ''} unit={gUnit} onChange={(v) => set('insideGapMm', v)} />
                  </div>
                </Field>
                {gapOver && (
                  <Field label={`Inside handrail (gap over ${INSIDE_GAP_LIMIT_HELP})`} help="None means no inside rail.">
                    <Segmented label="Inside guardrail" value={form.insideRailMethod ?? 'stop-ends'} onChange={(v) => set('insideRailMethod', v)}
                      options={[{ value: 'stop-ends', label: 'Off stop ends' }, { value: 'base-out', label: 'Based out' }, { value: 'none', label: 'None' }]} />
                  </Field>
                )}
                <Field label="Cladding" src={fieldSource(form, 'cladding')} help={
                  form.cladding === 'netting' ? 'Debris netting is allowed with 2.4m bays if the other conditions are met. No netting is added to the gear list.'
                  : form.cladding === 'sheeting' ? 'Sheeting (monoflex, or low-permeability netting) drops light and very light duty bays to 2.0m. No sheeting is added to the gear list.'
                  : form.cladding === 'tins' ? 'Tin or corrugated sheets are not listed in the public TG20 cladding types for this bay rule. Bays drop to 2.0m, the same as sheeting, until confirmed. No tins are added to the gear list.'
                  : 'Light and very light duty: 2.4m bays only with no more than one inside board, top lift up to 10m, and no sheeting or tins. Debris netting is allowed. Otherwise 2.0m.'
                }>
                  <div data-testid="cladding-field">
                    <select aria-label="Cladding" value={form.cladding} onChange={(e) => set('cladding', e.target.value as typeof CLADDING_OPTIONS[number]['value'])}>
                      {CLADDING_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </div>
                </Field>
              </div>
            </section>
            )}

            <section>
              <SectionHead index="03" title="Lifts" right={(g || bg || lbg) && <span className="mono-note">top {m((g ?? bg ?? lbg)!.levelsMm[(g ?? bg ?? lbg)!.levelsMm.length - 1])}</span>} />
              {lb ? (
                <p className="help" data-testid="foot-lift-always">A loading bay always has a foot lift (TG20 §12.1). It is counted.</p>
              ) : bc && lifts === 1 ? (
                <p className="help" data-testid="foot-lift-required">A single-lift birdcage always has a foot lift (TG20). The base lift is used as the foot lift.</p>
              ) : (
                <div className="row-between" data-testid="kicker-option">
                  <span className="field-label">{bc ? 'Foot lift' : 'Kicker'}</span>
                  <Switch label={bc ? 'Foot lift' : 'Kicker'} checked={form.kickerWanted !== false} onChange={(b) => set('kickerWanted', b)} />
                </div>
              )}
              <div className="grid2">
                <Field label="Number of lifts" src={fieldSource(form, 'lifts')}><NumField label="Number of lifts" value={form.lifts} onChange={setLifts} min={0} max={20} /></Field>
                {(lb || form.kickerWanted !== false || (bc && lifts === 1)) && (
                  <Field label={bc || lb ? 'Foot lift height' : 'Kicker height'} src={fieldSource(form, 'kickerMm')} hint={u} help="A low lift at the base, 200mm by default.">
                    <DimField label={bc || lb ? 'Foot lift height' : 'Kicker height'} value={form.kickerMm} scale={1} unit={u} onChange={(v) => set('kickerMm', v)} min={0} stepFt={0.25} stepM={0.05} />
                  </Field>
                )}
              </div>
              <Field label="Lift height" src={fieldSource(form, 'liftHeightM')} hint={u} help={bc ? `TG20 birdcage: first lift up to 2.5m (${fromMm(2500, 'ft')}ft), then 2m (${fromMm(2000, 'ft')}ft) at most. Change any lift below.` : `Recommended 2m (${fromMm(2000, 'ft')}ft). Change any lift below.`}>
                <DimField label="Lift height" value={form.liftHeightM} scale={1000} unit={u} onChange={(v) => set('liftHeightM', v)} placeholder={RECOMMENDED_LIFT_M} />
              </Field>
              <ul className="lifts">
                {Array.from({ length: lifts }, (_, i) => i + 1).map((l) => {
                  const lbPlatform = lb ? (Number(form.lbPlatformLift) >= 1 && Number(form.lbPlatformLift) <= lifts ? Number(form.lbPlatformLift) : lifts) : 0;
                  const on = bc ? bcLiftState(form, l, lifts) !== 'Unboarded' : lb ? l === lbPlatform : form.boardedLifts.includes(l);
                  return (
                    <li key={l} className={cx('lift-card', on && 'on')}>
                      <div className="lift-top">
                        <span className="lift-name">Lift {l}</span>
                        {l === 1 && <SrcTag src={fieldSource(form, 'boardedLifts')} />}
                        {bc ? (
                          <span className="lift-state" data-testid={`bc-lift-state-${l}`}>{bcLiftState(form, l, lifts)}</span>
                        ) : lb ? (
                          <span className="lift-state" data-testid={`lb-lift-state-${l}`}>{on ? 'Loading platform' : 'Unboarded'}</span>
                        ) : (
                          <>
                            <span className="lift-state">{on ? 'Boarded' : 'Unboarded'}</span>
                            <Switch label={`Lift ${l} boarded`} checked={on}
                              onChange={(b) => set('boardedLifts', b ? [...form.boardedLifts, l].sort((a, c) => a - c) : form.boardedLifts.filter((x) => x !== l))} />
                          </>
                        )}
                      </div>
                      <Field label={l === 1 ? (lb || form.kickerWanted !== false || (bc && lifts === 1) ? (bc || lb ? 'Height from foot lift' : 'Height from kicker') : 'Height from the base') : `Height from lift ${l - 1}`} src={fieldSource(form, 'liftHeightsM')} hint={u}>
                        <DimField label={`Lift ${l} height`} value={perLift[l - 1] ?? ''} scale={1000} unit={u} placeholder={form.liftHeightM || RECOMMENDED_LIFT_M} onChange={(v) => setLiftHeight(l - 1, v)} />
                      </Field>
                      {(g || bg || lbg) && <p className="mono-note">From ground: {m((g ?? bg ?? lbg)!.levelsMm[l])}</p>}
                    </li>
                  );
                })}
              </ul>
              {hopCapable && (
                <div className="mini-card" data-testid="hop-ups">
                  <div className="row-between">
                    <span className="field-label">Hop-ups</span>
                    <button type="button" className="btn ghost" data-testid="add-hop-up" onClick={() => { set('hopUps', [...form.hopUps, '']); }}>Add hop-up</button>
                  </div>
                  <p className="help">A hop-up is counted like a lift, just shorter than the run. Where it sits above the top lift does not matter, only its length.</p>
                  {form.hopUps.map((v, k) => (
                    <div key={k} className="hop-row" data-testid={`hop-up-${k + 1}`}>
                      <Field label={`Hop-up ${k + 1} length`} src={fieldSource(form, 'hopUps')} hint={u}>
                        <DimField label={`Hop-up ${k + 1} length`} value={v} scale={1} unit={u} onChange={(nv) => set('hopUps', form.hopUps.map((x, i) => (i === k ? nv : x)))} min={0} />
                      </Field>
                      <button type="button" className="btn ghost" aria-label={`Remove hop-up ${k + 1}`} onClick={() => set('hopUps', form.hopUps.filter((_, i) => i !== k))}>Remove</button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section>
              {lb ? (
              <>
              <SectionHead index="04" title="Bays" right={lbPlan.baysAlong > 0 && lbPlan.eachXMm > 0 ? <span className="mono-note">{lbPlan.baysAlong} × {m(lbPlan.eachXMm)} by {lbPlan.boardsAcross.join(' + ')} boards</span> : undefined} />
              <div className="mini-card" data-testid="bays-section">
                <p className="help strong" data-testid="lb-bay-counts">
                  {form.lbBeams === 'without'
                    ? `Without beams: ${lbPlan.baysAlong} bays along the length${lbPlan.eachXMm > 0 ? ` of ${m(lbPlan.eachXMm)} (TG20 maximum ${m(900)})` : ''}, standards staggered.`
                    : lbPlan.baysAlong > 0 ? `With beams: ${lbPlan.baysAlong} bay${lbPlan.baysAlong === 1 ? '' : 's'} along the length${lbPlan.eachXMm > 0 ? ` of ${m(lbPlan.eachXMm)}` : ''}, as entered.` : 'With beams: enter the number of bays above.'}
                  {' '}Across the width: {lbPlan.boardsAcross.join(' + ')} boards ({lbPlan.baysY.map(m).join(' + ')} between standards).
                </p>
                <p className="help">Row spacing is boards × 225mm + 65mm, the same clearance as an Independent: an assumption, TG20 does not give it.</p>
              </div>
              </>
              ) : bc ? (
              <>
              <SectionHead index="04" title="Bays" right={bcBays && bcBays.countX > 0 && bcBays.countY > 0 ? <span className="mono-note">{bcBays.countX} × {m(bcBays.eachXMm)} by {bcBays.countY} × {m(bcBays.eachYMm)}</span> : undefined} />
              <div className="mini-card" data-testid="bays-section">
                {bcBays ? (
                  <>
                    {bcBays.countX > 0 && bcBays.countY > 0 && (
                      <p className="help" data-testid="bc-bay-counts">{bcBays.countX} bay{bcBays.countX === 1 ? '' : 's'} of {m(bcBays.eachXMm)} along the length, {bcBays.countY} bay{bcBays.countY === 1 ? '' : 's'} of {m(bcBays.eachYMm)} across the width.</p>
                    )}
                    <p className="help strong" data-testid="bay-reason">{bcBays.reason}</p>
                  </>
                ) : <p className="help">Choose the duty, then the max bay is worked out from the TG20 birdcage table.</p>}
                <details className="sub">
                  <summary>Overrides</summary>
                  <Field label="Longest bay" hint={u}><DimField label="Max bay" value={form.maxBayM} scale={1000} unit={u} onChange={(v) => set('maxBayM', v)} /></Field>
                </details>
              </div>
              </>
              ) : (
              <>
              <SectionHead index="04" title="Bays" right={bayPlan?.count != null && bayPlan.eachMm != null ? <span className="mono-note">{bayPlan.count} × {m(bayPlan.eachMm)}</span> : undefined} />
              <div className="mini-card" data-testid="bays-section">
                {bayPlan ? (
                  <>
                    {bayPlan.count != null && bayPlan.eachMm != null && (
                      <div className="baybar">{Array.from({ length: bayPlan.count }, (_, i) => <div key={i} style={{ flexGrow: bayPlan.eachMm }}>{m(bayPlan.eachMm!)}</div>)}</div>
                    )}
                    <p className="help strong" data-testid="bay-reason">{bayPlan.reason}</p>
                    {form.bayCount.trim() && autoBays != null && <p className="help">Set by hand · automatic would be {autoBays} bays</p>}
                  </>
                ) : <p className="help">Choose the duty, then the max bay is worked out from duty, boards, cladding and lift height.</p>}
                <Field label="Number of bays" hint="blank = automatic">
                  <NumField label="Number of bays" value={form.bayCount} onChange={(v) => set('bayCount', v)} min={1} max={60} placeholder={bayPlan?.count != null && !form.bayCount.trim() ? String(bayPlan.count) : undefined} />
                </Field>
                {form.bayCount.trim() && <button className="btn ghost" onClick={() => set('bayCount', '')}>Back to automatic</button>}
                <details className="sub">
                  <summary>Overrides</summary>
                  <div className="grid2">
                    <Field label="Longest bay" hint={u}><DimField label="Max bay" value={form.maxBayM} scale={1000} unit={u} onChange={(v) => set('maxBayM', v)} /></Field>
                    <Field label="Width between rows" hint={u}><DimField label="Width between rows" value={form.rowSpacingMm} scale={1} unit={u} onChange={(v) => set('rowSpacingMm', v)} stepFt={0.25} stepM={0.05} /></Field>
                  </div>
                </details>
              </div>
              </>
              )}
            </section>

            {lb ? (
            <section id="lb-not-calculated" data-testid="lb-not-calculated">
              <SectionHead index="05" title="Not calculated for a loading bay" />
              <ul className="help-list">
                <li>Ties: end standards at alternate lifts as a minimum, more depending on height.</li>
                <li>Façade bracing and plan bracing under the loading platform.</li>
                <li>Beams and double standards (with beams).</li>
                <li>Supplementary couplers (without beams).</li>
                <li>Access and the loading gate.</li>
                <li>Maximum safe height.</li>
              </ul>
              <p className="help">Ledger braces at every frame are counted. The rest is not in the public TG20 material, so nothing is counted for it. Each one is flagged under Check before loading.</p>
            </section>
            ) : bc ? (
            <section id="bc-not-calculated" data-testid="bc-not-calculated">
              <SectionHead index="05" title="Not calculated for a birdcage" />
              <ul className="help-list">
                <li>Bracing: the pattern is on the TG20 compliance sheet.</li>
                <li>Ties and butting: positions and detail are on the TG20 compliance sheet.</li>
                <li>Access: no ladders, hatches or landings.</li>
                <li>Maximum height and the freestanding limit.</li>
                <li>Outside limits (wind, height, ties).</li>
                <li>Boards on a perimeter lift.</li>
              </ul>
              <p className="help">These are not in the public TG20 material, so nothing is counted for them. The gear list shows what is counted. Each one is flagged under Check before loading.</p>
            </section>
            ) : (
            <>
            <section id="ladders">
              <SectionHead index="05" title="Ladders" />
              {lifts === 0 || landing === undefined ? <p className="help">Add lifts and board at least one to plan the ladders.</p> : (
                <ul className="ladder-list">
                  {Array.from({ length: lifts }, (_, i) => i + 1).map((l) => {
                    if (!form.boardedLifts.includes(l)) return <li key={l} className="ladder-row off"><span className="lift-name">Lift {l}</span><span className="help">Unboarded: no ladder</span></li>;
                    if (l === landing) return (
                      <li key={l} className="ladder-row">
                        <span className="lift-name">Lift {l}</span>
                        <Field label="Ladder from the ground comes in at" src={fieldSource(form, 'ladder')}>
                          <select aria-label="Ladder position" value={form.ladder} onChange={(e) => set('ladder', e.target.value as FormState['ladder'])}>
                            <option value="">Choose…</option>
                            <option value="front-left">Front, left end</option>
                            <option value="front-right">Front, right end</option>
                            <option value="stop-end-left">Left stop end</option>
                            <option value="stop-end-right">Right stop end</option>
                            <option value="internal">Through the lift (hatch)</option>
                            <option value="none">No ladder</option>
                          </select>
                        </Field>
                        <span className="pill">{!form.ladder ? 'choose' : form.ladder === 'none' ? 'no ladder' : form.ladder === 'internal' ? 'hatch' : 'gate + halo'}</span>
                      </li>
                    );
                    const ll = liftLadderOf(form, l);
                    const off = form.ladder === 'none';
                    return (
                      <li key={l} className="ladder-row">
                        <span className="lift-name">Lift {l}</span>
                        <div className="row-between">
                          <span className="field-label">Ladder up to lift {l}</span>
                          <Switch label={`Ladder up to lift ${l}`} checked={!off && ll.on} onChange={(b) => setLiftLadder(l, { on: b })} />
                        </div>
                        {!off && ll.on && (
                          <Field label="Comes up at" src={fieldSource(form, 'liftLadders')}>
                            <select aria-label={`Lift ${l} ladder position`} value={liftAccessValue(ll)} onChange={(e) => setLiftLadder(l, parseLiftAccess(e.target.value))}>
                              <option value="front-left">Front, left end (gate)</option>
                              <option value="front-right">Front, right end (gate)</option>
                              <option value="stop-end-left">Left stop end (gate)</option>
                              <option value="stop-end-right">Right stop end (gate)</option>
                              <option value="internal-left">Through the lift, left end (hatch)</option>
                              <option value="internal-right">Through the lift, right end (hatch)</option>
                            </select>
                          </Field>
                        )}
                        <span className="pill">{off || !ll.on ? 'no ladder' : (ll.access ?? 'internal') === 'internal' ? 'hatch' : 'gate + halo'}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="help">The ground ladder lands on the first boarded lift. From the front or a stop end you get a gate and halo; through the lift you get a hatch. A ladder higher up starts at the opposite end from the one below; you can change it. Gates and hatches are counted for you. Only the ground ladder gets a support tube.</p>
            </section>

            <section id="braces">
              <SectionHead index="06" title="Braces" />
              <div className="stack">
                <Field label="Unboarded lifts" help="Fittings at each end of a ledger brace.">
                  <Segmented label="Unboarded lift braces" value={form.bracesUnboarded} onChange={(v) => set('bracesUnboarded', v)}
                    options={[{ value: 'double-double', label: 'Double / double' }, { value: 'swivel-swivel', label: 'Swivel / swivel' }, { value: 'double-swivel', label: 'Double / swivel' }]} />
                </Field>
                <Field label="Boarded lifts" help="Only double/swivel or swivel/swivel on a boarded lift.">
                  <Segmented label="Boarded lift braces" value={form.bracesBoarded} onChange={(v) => set('bracesBoarded', v)}
                    options={[{ value: 'double-swivel', label: 'Double / swivel' }, { value: 'swivel-swivel', label: 'Swivel / swivel' }]} />
                </Field>
                <p className="help">On a double/swivel brace, the top end is a double on the ledger and the bottom end is a swivel on the upright, close to the boards. Sway braces stay swivel/swivel. This changes which fittings go where; the count of each is the same either way round on a double/swivel brace.</p>
              </div>
            </section>

            <section id="ties">
              <SectionHead index="07" title="Ties" />
              <div className="stack">
                <Field label="Ties" src={fieldSource(form, 'ties')}>
                  <Segmented label="Ties" value={form.tiesWanted ? 'yes' : 'no'} onChange={(v) => set('tiesWanted', v === 'yes')} options={[{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]} />
                </Field>
                {form.tiesWanted ? (
                  <>
                    <p className="help">Added for you by the tie rule{g ? '' : ' once the job is filled in'}.</p>
                    <Field label="Ties fix to" help="Same two doubles either way. Off the ledgers the tube is shorter; off the uprights it needs a tail past the standard. At a foot (~300mm) gap on 4+2 that is 6ft off the ledgers and 7ft off the uprights (owner). 7ft is for tie tubes only.">
                      <Segmented label="Ties fix to" value={form.tieFixing} onChange={(v) => set('tieFixing', v)}
                        options={[{ value: 'ledgers', label: 'Ledgers' }, { value: 'uprights', label: 'Uprights' }]} />
                    </Field>
                    <details className="sub">
                      <summary>Set the number by hand</summary>
                      <Field label="Number of ties" hint="blank = by the rule"><NumField label="Number of ties" value={form.ties} onChange={(v) => set('ties', v)} min={0} /></Field>
                    </details>
                  </>
                ) : <p className="help">No ties on the gear list.</p>}
              </div>
            </section>

            </>
            )}

            <section id="additional-equipment">
              <SectionHead index="08" title="Additional equipment" />
              <p className="help">Tick what you are taking. Ticked items show on the loadout with a tick, no number.</p>
              <ul className="tick-list">
                {indep && (
                <li>
                  <label className="tick-row">
                    <input type="checkbox" checked={form.scaffSteps !== false} onChange={(e) => set('scaffSteps', e.target.checked)} />
                    <span>Scaff steps</span>
                  </label>
                </li>
                )}
                {EXTRA_ITEMS.map((name) => (
                  <li key={name}>
                    <label className="tick-row">
                      <input type="checkbox" checked={!!form.extras[name]} onChange={(e) => set('extras', { ...form.extras, [name]: e.target.checked })} />
                      <span>{name}</span>
                    </label>
                  </li>
                ))}
              </ul>
              {indep && <button className="btn" onClick={() => setForm((f) => taughtSetup(f))}>Fill taught set-up</button>}
              {indep && <p className="help">Fills any blank: general purpose, 4 + 2 boards, 200mm kicker, 2m lifts, front ladder.</p>}
            </section>

            <section id="job-sketches">
              <SectionHead index="09" title="Scaffold sketches" right={
                <button type="button" className="btn ghost" aria-expanded={showSketches} onClick={() => setShowSketches((v) => !v)}>
                  {showSketches ? 'Hide sketches' : 'View sketches'}
                </button>
              } />
              {bc || lb ? (
                <p className="help" data-testid="bc-no-sketch">{bc ? 'Birdcage' : 'Loading bay'} sketches are not drawn yet. The gear list is counted from the grid of bays.</p>
              ) : calc ? (
                <>
                  {!input && <p className="help">Fill in the job to see the elevation and plan.</p>}
                  {input?.hopUps?.length ? <p className="help" data-testid="hop-up-no-sketch">Hop-ups are counted in the gear list but not drawn in the sketches.</p> : null}
                  {showSketches && result?.ok && (
                    <Sketches result={result} opts={{ unit: form.lengthUnit, insideGapMm: form.insideGapMm.trim() ? Number(form.insideGapMm) : undefined }} />
                  )}
                  {showSketches && result && !result.ok && <p className="help">Fix the items flagged above to see the sketches.</p>}
                </>
              ) : (
                <p className="not-calculated" role="status">{noteText}</p>
              )}
            </section>
          </aside>

          <div className="results" aria-label="Gear list output">
            <div className="job-title">
              <h1>{form.jobName || 'Untitled job'}</h1>
              <p className="mono-note">{[scaffoldTypeLabel(form.scaffoldType), form.reference, form.customer].filter(Boolean).join(' · ')}</p>
              {form.address && <p className="site"><strong>Site:</strong> {form.address}</p>}
            </div>

            {!calc && (
              <p className="empty grid-paper not-calculated" role="status" data-testid="not-calculated-results"><span className="hazard bar" />{noteText}</p>
            )}
            {calc && !input && !birdcageInput && !loadingBayInput && <p className="empty grid-paper"><span className="hazard bar" />Fill in {missing.join(', ')} to see the loadout.</p>}
            {result && !result.ok && <ul className="errors">{result.errors.map((e) => <li key={e}>{e}</li>)}</ul>}

            {calc && result?.ok && (g || bg || lbg) && (
              <>
                {g ? (
                  <>
                    <div className="stats">
                      <div><span className="stat-l">Bays</span><span className="stat-v">{g.bays.length}</span></div>
                      <div><span className="stat-l">Standards</span><span className="stat-v">{g.pairX.length * 2}</span></div>
                      <div><span className="stat-l">Lifts</span><span className="stat-v">{g.levelsMm.length - 1}</span></div>
                      <div><span className="stat-l">To top rail</span><span className="stat-v">{m(g.fullHeightRequiredMm)}</span></div>
                    </div>
                    <p className="mono-note">Rows {g.rowSpacingMm}mm apart · lift levels {g.levelsMm.map(m).join(', ')} · boarded lifts {g.boardedLifts.join(', ') || 'none'}</p>
                  </>
                ) : lbg ? (
                  <>
                    <div className="stats" data-testid="lb-stats">
                      <div><span className="stat-l">Bays</span><span className="stat-v">{lbg.baysX.length} × {lbg.baysY.length}</span></div>
                      <div><span className="stat-l">Standards</span><span className="stat-v">{lbg.standards}</span></div>
                      <div><span className="stat-l">Lifts</span><span className="stat-v">{lbg.levelsMm.length - 1}</span></div>
                      <div><span className="stat-l">To top rail</span><span className="stat-v">{m(lbg.topRailMm)}</span></div>
                    </div>
                    <p className="mono-note">{lbg.beams === 'with' ? 'With beams' : 'Without beams'} · {lbg.boardsWide} boards wide ({lbg.boardsAcross.join(' + ')}) · bays {m(lbg.baysX[0])} · lift levels {lbg.levelsMm.map(m).join(', ')} · loading platform lift {lbg.platformLift}</p>
                  </>
                ) : bg && (
                  <>
                    <div className="stats" data-testid="bc-stats">
                      <div><span className="stat-l">Bays</span><span className="stat-v">{bg.baysX.length} × {bg.baysY.length}</span></div>
                      <div><span className="stat-l">Standards</span><span className="stat-v">{bg.standards}</span></div>
                      <div><span className="stat-l">Lifts</span><span className="stat-v">{bg.levelsMm.length - 1}</span></div>
                      <div><span className="stat-l">To top rail</span><span className="stat-v">{m(bg.topRailMm)}</span></div>
                    </div>
                    <p className="mono-note">Bays {m(bg.baysX[0])} × {m(bg.baysY[0])} · lift levels {bg.levelsMm.map(m).join(', ')} · boarded lifts {bg.boardedLifts.join(', ')}{bg.perimeterLift ? ` · perimeter lift ${bg.perimeterLift}` : ''}</p>
                  </>
                )}

                {issues.length > 0 && (
                  <details className="issues" open>
                    <summary><strong>Check before loading</strong> <span className="mono-note">({issues.length})</span></summary>
                    <ul>
                      {issues.map((f) => (
                        <li key={f.message} className={f.level}>{f.level === 'unsupported' ? 'Not calculated: ' : ''}{f.message} {f.questionId && <span className="qref">{f.questionId}</span>}</li>
                      ))}
                    </ul>
                  </details>
                )}

                <nav className="out-tabs no-print">
                  <button className={outTab === 'loadout' ? 'on' : ''} onClick={() => setOutTab('loadout')}>Loadout</button>
                  {indep && <button className={outTab === 'sketches' || showSketches ? 'on' : ''} onClick={() => { setOutTab('sketches'); setShowSketches(true); document.getElementById('job-sketches')?.scrollIntoView({ block: 'start' }); }}>Sketches</button>}
                  <button className={outTab === 'notes' ? 'on' : ''} onClick={() => setOutTab('notes')}>Notes &amp; rules <span className="count">{notes.length}</span></button>
                </nav>
                {outTab === 'loadout' && <Loadout result={result} loading={loading} setLoading={setLoading} />}
                {/* Printed with the job. On screen they sit in the Scaffold sketches section on page 2, with View / Hide. */}
                {indep && <div className="sketches-panel print-only">
                  <Sketches result={result} opts={{ unit: form.lengthUnit, insideGapMm: form.insideGapMm.trim() ? Number(form.insideGapMm) : undefined }} />
                </div>}
                {outTab === 'notes' && (
                  <ul className="notes-list">
                    {notes.map((f) => <li key={f.message}>{f.message} {f.questionId && <span className="qref">{f.questionId}</span>}</li>)}
                  </ul>
                )}
              </>
            )}
            <footer>{DISCLAIMER} Job data stays in this browser only.</footer>
          </div>
        </main>
      )}
    </div>
  );
}
