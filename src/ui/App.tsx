/**
 * Scaffmate UI. Look and layout follow the owner's previous Scaffmate app (dark header with hazard
 * stripe, 1 · Job Setup / 2 · Scaffold & Loadout workflow, numbered section heads, bordered
 * −/+ steppers, lift cards with a Boarded switch). All quantities come from src/engine.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { RULE_BY_ID, SOURCES, calculate } from '../engine';
import type { CalcResult, GearLine, RuleStatus } from '../engine';
import { EXTRA_ITEMS, blankForm, normalizeForm, taughtSetup, toJobInput, type FormState } from './form';
import { loadJobs, saveJobs, type SavedJob } from './storage';
import { Sketches } from './Sketches';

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

function Field(props: { label: string; hint?: string; help?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <label className={cx('field', props.wide && 'wide')}>
      <span className="field-label">{props.label}{props.hint && <span className="field-hint">{props.hint}</span>}</span>
      {props.children}
      {props.help && <span className="help">{props.help}</span>}
    </label>
  );
}

/** Bordered number box with − / + (old app NumField). */
function NumField(props: { label: string; value: string; onChange: (v: string) => void; step?: number; min?: number; max?: number; unit?: string; placeholder?: string }) {
  const step = props.step ?? 1;
  const bump = (d: number) => {
    const base = props.value.trim() === '' ? Number(props.placeholder) || 0 : Number(props.value) || 0;
    let v = Math.round((base + d) * 1000) / 1000;
    if (props.min !== undefined) v = Math.max(props.min, v);
    if (props.max !== undefined) v = Math.min(props.max, v);
    props.onChange(String(v));
  };
  const invalid = props.value.trim() !== '' && !Number.isFinite(Number(props.value));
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

function toCsv(form: FormState, result: CalcResult, loading: boolean) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const rows: (string | number)[][] = [
    ['Scaffmate gear list'], ['Job', form.jobName], ['Reference', form.reference ?? ''], ['Customer', form.customer], ['Address', form.address],
    [DISCLAIMER], [],
    ['Category', 'Item', 'Quantity', ...(loading ? ['Loading quantity'] : [])],
    ...result.gearList.map((l) => [l.category, l.item, l.tick ? 'Yes' : l.qty, ...(loading ? [l.tick ? 'Yes' : l.loadingQty] : [])]),
    [], ['Check before loading'],
    ...result.flags.filter((f) => f.level !== 'info').map((f) => [f.level, f.message]),
  ];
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

  useEffect(() => saveJobs(jobs), [jobs]);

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

  const { input, missing } = useMemo(() => toJobInput(form), [form]);
  const result = useMemo(() => (input ? calculate(input) : undefined), [input]);

  const show = (s: Screen) => { setScreen(s); window.scrollTo({ top: 0 }); };
  const newJob = () => { setForm(blankForm()); setCurrentId(null); setSavedAt(''); show('setup'); };
  const save = () => {
    const id = currentId ?? `job-${Date.now()}`;
    const now = new Date();
    setJobs((js) => [{ id, savedAt: now.toISOString(), form }, ...js.filter((j) => j.id !== id)]);
    setCurrentId(id);
    setSavedAt(now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
  };
  const open = (id: string) => {
    const j = jobs.find((x) => x.id === id);
    if (j) { setForm(normalizeForm(j.form)); setCurrentId(id); setSavedAt(new Date(j.savedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })); }
  };
  const remove = () => {
    if (!currentId) return;
    setJobs((js) => js.filter((j) => j.id !== currentId));
    newJob();
  };
  const exportCsv = () => {
    if (!result?.ok) return;
    const blob = new Blob([toCsv(form, result, loading)], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(form.jobName || 'scaffmate-job').replace(/[^\w-]+/g, '-')}-gear-list.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const g = result?.ok ? result.geometry! : undefined;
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
            <button className="hbtn" onClick={exportCsv} disabled={!result?.ok}>{I.download}CSV</button>
            <button className="hbtn primary" onClick={() => { setScreen('estimate'); setOutTab('loadout'); setTimeout(() => window.print(), 50); }} disabled={!result?.ok}>{I.print}Print / PDF</button>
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

      {screen === 'setup' && (
        <main className="setup">
          <section className="setup-start" data-testid="setup-start">
          <SectionHead index="00" title="Start" />
          <div className="stack">
            <Field label="Scaffold type" help="Independent tube & fitting, straight run. Towers, birdcages and loading bays come later.">
              <select aria-label="Scaffold type" value={form.scaffoldType} onChange={() => set('scaffoldType', 'independent')}>
                <option value="independent">Independent · tube &amp; fitting</option>
              </select>
            </Field>
            <Field label="Requested loading duty"
              help={form.duty === 'light' || form.duty === 'very-light' ? '2.4m bays only with no more than one inside board, up to 10m, not sheeted; otherwise 2.0m (your rule).' : form.duty === 'heavy' ? '1.8m bays, board transoms no more than 0.9m apart.' : form.duty === 'general' ? '2.0m bays.' : 'Choose the duty: it sets the maximum bay.'}>
              <select aria-label="Duty" value={form.duty} onChange={(e) => set('duty', e.target.value as FormState['duty'])}>
                <option value="">Choose…</option>
                <option value="very-light">Very light duty</option>
                <option value="light">Light duty</option>
                <option value="general">General purpose</option>
                <option value="heavy">Heavy duty</option>
              </select>
            </Field>
          </div>
          </section>

          <div className="spacer" />
          <SectionHead index="01" title="Job details" />
          <div className="stack">
            <Field label="Customer name"><input aria-label="Customer" placeholder="e.g. Acme Scaffolding" value={form.customer} onChange={(e) => set('customer', e.target.value)} /></Field>
            <Field label="Full site address" help="Include street, town and postcode.">
              <textarea aria-label="Address" rows={3} placeholder={'e.g. 10 Example Road\nTown\nPostcode'} value={form.address} onChange={(e) => set('address', e.target.value)} />
            </Field>
            <div className="grid2">
              <Field label="Job name"><input aria-label="Job name" placeholder="e.g. Mill Lane front elevation" value={form.jobName} onChange={(e) => set('jobName', e.target.value)} /></Field>
              <Field label="Job reference"><input className="mono" aria-label="Job reference" placeholder="e.g. JOB-104" value={form.reference ?? ''} onChange={(e) => set('reference', e.target.value)} /></Field>
            </div>
            <Field label="Notes"><textarea rows={3} value={form.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
          </div>

          <div className="spacer" />
          <SectionHead index="··" title="Drawings & photos" right={<span className="pill">coming later</span>} />
          <div className="dropzone grid-paper" aria-disabled="true">
            <div className="hazard bar" />
            <p className="dz-title">Drawings &amp; photos</p>
            <p className="dz-body">Upload a drawing or site photos to fill the job in for you. Switched off for now: the calculations come first.</p>
          </div>

          <button className="btn primary big" onClick={() => show('estimate')}>Continue to scaffold &amp; loadout {I.arrow}</button>
        </main>
      )}

      {screen === 'estimate' && (
        <main className="estimate">
          <aside className="editor no-print">
            <section>
              <SectionHead index="01" title="Job" />
              <div className="stack">
                <Field label="Measurement units">
                  <Segmented label="Length unit" value={form.lengthUnit} onChange={(u) => set('lengthUnit', u)} options={[{ value: 'ft', label: 'Feet (ft)' }, { value: 'm', label: 'Metres (m)' }]} />
                </Field>
                <Field label="Run length" hint={form.lengthUnit} help="Whole length, end to end of the boards.">
                  <NumField label="Length" value={form.length} onChange={(v) => set('length', v)} min={0} unit={form.lengthUnit} />
                </Field>
                <div className="grid2">
                  <div className="mini-card">
                    <Field label="Outside boards" hint="boards"><NumField label="Outside boards" value={form.outsideBoards} onChange={(v) => set('outsideBoards', v)} min={1} max={8} /></Field>
                    <p className="help">Between the standards. 4 = 38in.</p>
                  </div>
                  <div className="mini-card">
                    <Field label="Inside boards" hint="boards"><NumField label="Inside boards" value={form.insideBoards} onChange={(v) => set('insideBoards', v)} min={0} max={6} /></Field>
                    <p className="help">Towards the building, on the transom ends.</p>
                  </div>
                </div>
                <Field label="Gap to building" hint="mm" help="Over 225mm adds inside guardrails.">
                  <NumField label="Gap to building (mm)" value={form.insideGapMm ?? ''} onChange={(v) => set('insideGapMm', v)} step={25} min={0} unit="mm" />
                </Field>
                <Field label="Inside guardrail (gap over 225mm)" help="Only used when the gap is over 225mm. None means no inside rail.">
                  <Segmented label="Inside guardrail" value={form.insideRailMethod ?? 'stop-ends'} onChange={(v) => set('insideRailMethod', v)}
                    options={[{ value: 'stop-ends', label: 'Off stop ends' }, { value: 'base-out', label: 'Based out' }, { value: 'none', label: 'None' }]} />
                </Field>
                <div className="row-between">
                  <span className="field-label">Sheeted</span>
                  <Switch label="Sheeted" checked={!!form.sheeted} onChange={(b) => set('sheeted', b)} />
                </div>
              </div>
            </section>

            <section>
              <SectionHead index="02" title="Bays" right={g && <span className="mono-note">{g.bays.length} × {m(g.bays[0])}</span>} />
              <div className="mini-card">
                {g ? (
                  <>
                    <div className="baybar">{g.bays.map((b, i) => <div key={i} style={{ flexGrow: b }}>{m(b)}</div>)}</div>
                    <p className="help strong">Automatic · max {m(g.maxBayMm)} · equal bays</p>
                  </>
                ) : <p className="help">Bays appear once the job is filled in.</p>}
                <details className="sub">
                  <summary>Overrides</summary>
                  <div className="grid2">
                    <Field label="Max bay" hint="m"><input inputMode="decimal" aria-label="Max bay (m)" value={form.maxBayM} onChange={(e) => set('maxBayM', e.target.value)} /></Field>
                    <Field label="Width between rows" hint="mm"><input inputMode="numeric" aria-label="Width between rows (mm)" value={form.rowSpacingMm} onChange={(e) => set('rowSpacingMm', e.target.value)} /></Field>
                  </div>
                </details>
              </div>
            </section>

            <section>
              <SectionHead index="03" title="Lifts" right={g && <span className="mono-note">top {m(g.levelsMm[g.levelsMm.length - 1])}</span>} />
              <div className="grid2">
                <Field label="Number of lifts"><NumField label="Number of lifts" value={form.lifts} onChange={setLifts} min={0} max={20} /></Field>
                <Field label="Kicker" hint="mm"><NumField label="Kicker height (mm)" value={form.kickerMm} onChange={(v) => set('kickerMm', v)} step={50} min={0} max={1000} unit="mm" /></Field>
              </div>
              <Field label="Default lift height" hint="m"><NumField label="Lift height (m)" value={form.liftHeightM} onChange={(v) => set('liftHeightM', v)} step={0.1} min={0.5} max={4} unit="m" /></Field>
              <ul className="lifts">
                {Array.from({ length: lifts }, (_, i) => i + 1).map((l) => {
                  const on = form.boardedLifts.includes(l);
                  return (
                    <li key={l} className={cx('lift-card', on && 'on')}>
                      <div className="lift-top">
                        <span className="lift-name">Lift {l}</span>
                        <span className="lift-state">{on ? 'Boarded' : 'Unboarded'}</span>
                        <Switch label={`Lift ${l} boarded`} checked={on}
                          onChange={(b) => set('boardedLifts', b ? [...form.boardedLifts, l].sort((a, c) => a - c) : form.boardedLifts.filter((x) => x !== l))} />
                      </div>
                      <Field label={l === 1 ? 'Height from kicker' : `Height from lift ${l - 1}`} hint="m">
                        <NumField label={`Lift ${l} height (m)`} value={perLift[l - 1] ?? ''} placeholder={form.liftHeightM || '2'} onChange={(v) => setLiftHeight(l - 1, v)} step={0.1} min={0.5} max={4} unit="m" />
                      </Field>
                      {g && <p className="mono-note">Elevation from ground: {m(g.levelsMm[l])}</p>}
                    </li>
                  );
                })}
              </ul>
            </section>

            <section>
              <SectionHead index="04" title="Access & ties" />
              <div className="stack">
                <Field label="First ladder enters from">
                  <select aria-label="Ladder position" value={form.ladder} onChange={(e) => set('ladder', e.target.value as FormState['ladder'])}>
                    <option value="">Choose…</option>
                    <option value="front-left">Front, left end</option>
                    <option value="front-right">Front, right end</option>
                    <option value="stop-end-left">Left stop end</option>
                    <option value="stop-end-right">Right stop end</option>
                    <option value="internal">Through lift (hatch)</option>
                    <option value="none">No ladder</option>
                  </select>
                </Field>
                <p className="help">One gate and a halo at the first ladder; hatches above, alternating ends.</p>
                <Field label="Ties" hint="blank = estimate"><NumField label="Ties" value={form.ties} onChange={(v) => set('ties', v)} min={0} /></Field>
              </div>
            </section>

            <section id="additional-equipment">
              <SectionHead index="05" title="Additional equipment" />
              <p className="help">Tick what you are taking. Ticked items show on the loadout with a tick, no number.</p>
              <ul className="tick-list">
                <li>
                  <label className="tick-row">
                    <input type="checkbox" checked={form.scaffSteps !== false} onChange={(e) => set('scaffSteps', e.target.checked)} />
                    <span>Scaff steps</span>
                  </label>
                </li>
                {EXTRA_ITEMS.map((name) => (
                  <li key={name}>
                    <label className="tick-row">
                      <input type="checkbox" checked={!!form.extras[name]} onChange={(e) => set('extras', { ...form.extras, [name]: e.target.checked })} />
                      <span>{name}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <button className="btn" onClick={() => setForm((f) => taughtSetup(f))}>Fill taught set-up</button>
              <p className="help">Fills any blank: general purpose, 4 + 2 boards, 200mm kicker, 2m lifts, front ladder.</p>
            </section>
          </aside>

          <div className="results" aria-label="Gear list output">
            <div className="job-title">
              <h1>{form.jobName || 'Untitled job'}</h1>
              <p className="mono-note">{[form.reference, form.customer].filter(Boolean).join(' · ') || 'No reference or customer yet'}</p>
              {form.address && <p className="site"><strong>Site:</strong> {form.address}</p>}
            </div>

            {!input && <p className="empty grid-paper"><span className="hazard bar" />Fill in {missing.join(', ')} to see the loadout.</p>}
            {result && !result.ok && <ul className="errors">{result.errors.map((e) => <li key={e}>{e}</li>)}</ul>}

            {result?.ok && g && (
              <>
                <div className="stats">
                  <div><span className="stat-l">Bays</span><span className="stat-v">{g.bays.length}</span></div>
                  <div><span className="stat-l">Standards</span><span className="stat-v">{g.pairX.length * 2}</span></div>
                  <div><span className="stat-l">Lifts</span><span className="stat-v">{g.levelsMm.length - 1}</span></div>
                  <div><span className="stat-l">To top rail</span><span className="stat-v">{m(g.fullHeightRequiredMm)}</span></div>
                </div>
                <p className="mono-note">Rows {g.rowSpacingMm}mm apart · lift levels {g.levelsMm.map(m).join(', ')} · boarded lifts {g.boardedLifts.join(', ') || 'none'}</p>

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
                  <button className={outTab === 'sketches' ? 'on' : ''} onClick={() => setOutTab('sketches')}>Sketches</button>
                  <button className={outTab === 'notes' ? 'on' : ''} onClick={() => setOutTab('notes')}>Notes &amp; rules <span className="count">{notes.length}</span></button>
                </nav>
                {outTab === 'loadout' && <Loadout result={result} loading={loading} setLoading={setLoading} />}
                <div className={outTab === 'sketches' ? 'sketches-panel on-screen' : 'sketches-panel'}>
                  <Sketches result={result} opts={{ unit: form.lengthUnit, insideGapMm: form.insideGapMm.trim() ? Number(form.insideGapMm) : undefined }} />
                </div>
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
