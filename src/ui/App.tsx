import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { RULE_BY_ID, SOURCES, calculate } from '../engine';
import type { CalcResult, GearLine, RuleStatus } from '../engine';
import { EXTRA_ITEMS, blankForm, taughtSetup, toJobInput, type FormState } from './form';
import { loadJobs, saveJobs, type SavedJob } from './storage';

const STATUS_LABEL: Record<RuleStatus, string> = {
  confirmed: 'Confirmed rule',
  example: 'Taught example',
  photo: 'From your photos – check',
  sg4: 'SG4:22 (owner-supplied)',
  guidance: 'TG20 / guidance (public source)',
  assumption: 'Assumption – check',
};

function Field(props: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`field${props.wide ? ' wide' : ''}`}>
      <span className="field-label">{props.label}</span>
      {props.children}
      {props.hint && <span className="hint">{props.hint}</span>}
    </label>
  );
}

/** Number box with big − / + buttons. */
function Stepper(props: { label: string; value: string; onChange: (v: string) => void; step?: number; min?: number; max?: number; hint?: string; suffix?: ReactNode; decimal?: boolean; wide?: boolean }) {
  const step = props.step ?? 1;
  const bump = (d: number) => {
    const n = Number(props.value) || 0;
    let v = Math.round((n + d) * 100) / 100;
    if (props.min !== undefined) v = Math.max(props.min, v);
    if (props.max !== undefined) v = Math.min(props.max, v);
    props.onChange(String(v));
  };
  return (
    <div className={`field stepper-field${props.wide ? ' wide' : ''}`}>
      <span className="field-label" id={`lbl-${props.label}`}>{props.label}</span>
      <div className="stepper">
        <button type="button" aria-label={`Less ${props.label}`} onClick={() => bump(-step)}>−</button>
        <input aria-label={props.label} inputMode={props.decimal ? 'decimal' : 'numeric'} value={props.value} onChange={(e) => props.onChange(e.target.value)} />
        <button type="button" aria-label={`More ${props.label}`} onClick={() => bump(step)}>+</button>
        {props.suffix}
      </div>
      {props.hint && <span className="hint">{props.hint}</span>}
    </div>
  );
}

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
    <li className={`gear-row${check ? ' has-assumption' : ''}`}>
      <button className="gear-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="qty">{line.qty}</span>
        <span className="item">{line.item}</span>
        {loading && <span className="loading">load {line.loadingQty}</span>}
        {statuses.includes('photo') && <span className="badge photo">photos</span>}
        {line.hasAssumption && <span className="badge assumption">assumption</span>}
        <span className="chev">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <ul className="why">
          {line.contributions.map((c) => (
            <li key={c.ruleId}>
              <div className="why-head">
                <strong>{c.qty} ×</strong> {c.ruleTitle} <span className={`badge ${c.status}`}>{STATUS_LABEL[c.status]}</span>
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

function toCsv(form: FormState, result: CalcResult, loading: boolean) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const rows: (string | number)[][] = [
    ['Scaffmate gear list'], ['Job', form.jobName], ['Customer', form.customer], ['Address', form.address],
    ['Estimate only: not a structural design; does not show TG20 or SG4 compliance.'], [],
    ['Category', 'Item', 'Quantity', ...(loading ? ['Loading quantity'] : [])],
    ...result.gearList.map((l) => [l.category, l.item, l.qty, ...(loading ? [l.loadingQty] : [])]),
    [], ['Check before loading'],
    ...result.flags.filter((f) => f.level !== 'info').map((f) => [f.level, f.message]),
  ];
  return rows.map((r) => r.map(esc).join(',')).join('\r\n');
}

function Results({ result, loading }: { result: CalcResult; loading: boolean }) {
  const g = result.geometry!;
  const cats = [...new Set(result.gearList.map((l) => l.category))];
  const important = result.flags.filter((f) => f.level !== 'info');
  const info = result.flags.filter((f) => f.level === 'info');
  const m = (mm: number) => `${(mm / 1000).toFixed(2)}m`;
  return (
    <section className="results" aria-label="Gear list">
      <div className="summary">
        <div><span>{g.bays.length}</span>bays of {m(g.bays[0])}</div>
        <div><span>{g.pairX.length * 2}</span>standards</div>
        <div><span>{g.levelsMm.length - 1}</span>lifts</div>
        <div><span>{m(g.fullHeightRequiredMm)}</span>to top handrail</div>
      </div>
      <p className="geom">
        Rows {g.rowSpacingMm}mm apart · lift levels {g.levelsMm.map(m).join(', ')} · boarded lifts {g.boardedLifts.join(', ')}
      </p>
      {important.length > 0 && (
        <div className="flags">
          <h3>Check before loading</h3>
          <ul>
            {important.map((f) => (
              <li key={f.message} className={f.level}>
                {f.level === 'unsupported' ? 'Not calculated: ' : ''}{f.message} {f.questionId && <span className="qref">{f.questionId}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {cats.map((cat) => (
        <div key={cat} className="cat">
          <h3>{cat}</h3>
          <ul className="gear">
            {result.gearList.filter((l) => l.category === cat).map((l) => <GearRow key={l.key} line={l} loading={loading} />)}
          </ul>
        </div>
      ))}
      <details className="notes">
        <summary>Assumptions and notes ({info.length})</summary>
        <ul>
          {info.map((f) => <li key={f.message}>{f.message} {f.questionId && <span className="qref">{f.questionId}</span>}</li>)}
        </ul>
      </details>
    </section>
  );
}

type Tab = 'setup' | 'scaffold';

export function App() {
  const [form, setForm] = useState<FormState>(blankForm);
  const [jobs, setJobs] = useState<SavedJob[]>(loadJobs);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState('');
  const [tab, setTab] = useState<Tab>('setup');

  useEffect(() => saveJobs(jobs), [jobs]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));
  const lifts = Math.max(0, Math.min(20, Math.floor(Number(form.lifts) || 0)));

  // Changing the number of lifts keeps boarded lifts in range (new lifts default to boarded).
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

  const newJob = () => { setForm(blankForm()); setCurrentId(null); setSaved(''); setTab('setup'); };
  const save = () => {
    const id = currentId ?? `job-${Date.now()}`;
    setJobs((js) => [{ id, savedAt: new Date().toISOString(), form }, ...js.filter((j) => j.id !== id)]);
    setCurrentId(id);
    setSaved('Saved on this device');
  };
  const open = (id: string) => {
    const j = jobs.find((x) => x.id === id);
    if (j) { setForm({ ...blankForm(), ...j.form }); setCurrentId(id); setSaved(''); }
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

  return (
    <div className="app">
      <header className="masthead">
        <div className="brand">
          <h1>SCAFFMATE</h1>
          <span className="sub">Independent scaffold gear lists</span>
        </div>
        <div className="head-actions">
          <button className="btn dark" onClick={exportCsv} disabled={!result?.ok}>CSV</button>
          <button className="btn dark" onClick={() => window.print()} disabled={!result?.ok}>Print / PDF</button>
        </div>
      </header>
      <div className="hazard" aria-hidden="true" />
      <div className="disclaimer" role="note">
        Estimate only: an estimating aid, not a structural design. Does not show TG20 or SG4 compliance. Ties, rakers and anything flagged must be checked by a competent person.
      </div>

      <div className="jobbar">
        <button className="btn" onClick={newJob}>New job</button>
        <select aria-label="Saved jobs" value={currentId ?? ''} onChange={(e) => e.target.value && open(e.target.value)}>
          <option value="">{jobs.length ? `Saved jobs (${jobs.length})` : 'No saved jobs'}</option>
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>{j.form.jobName || 'Untitled job'} — {new Date(j.savedAt).toLocaleDateString('en-GB')}</option>
          ))}
        </select>
        <button className="btn primary" onClick={save}>Save job</button>
        {currentId && <button className="btn ghost" onClick={remove}>Delete</button>}
        {saved && <span className="saved">{saved}</span>}
      </div>

      <nav className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'setup'} className={tab === 'setup' ? 'on' : ''} onClick={() => setTab('setup')}>
          <span className="step">1</span> Job Setup
        </button>
        <button role="tab" aria-selected={tab === 'scaffold'} className={tab === 'scaffold' ? 'on' : ''} onClick={() => setTab('scaffold')}>
          <span className="step">2</span> Scaffold &amp; Loadout
        </button>
      </nav>

      <main className={tab}>
        <section className="form" aria-label="Job details">
          {tab === 'setup' && (
            <>
              <h2>Job details</h2>
              <div className="grid">
                <Field label="Job name"><input value={form.jobName} onChange={(e) => set('jobName', e.target.value)} /></Field>
                <Field label="Customer"><input value={form.customer} onChange={(e) => set('customer', e.target.value)} /></Field>
                <Field label="Address" wide><input value={form.address} onChange={(e) => set('address', e.target.value)} /></Field>
                <Field label="Scaffold type">
                  <select value={form.scaffoldType} onChange={() => set('scaffoldType', 'independent')}>
                    <option value="independent">Independent (straight run)</option>
                    <option disabled>Towers, birdcages, loading bays – later</option>
                  </select>
                </Field>
                <Field label="Duty">
                  <select value={form.duty} onChange={(e) => set('duty', e.target.value as FormState['duty'])}>
                    <option value="">Choose…</option>
                    <option value="very-light">Very light duty (2.4m bays*)</option>
                    <option value="light">Light duty (2.4m bays*)</option>
                    <option value="general">General purpose (2.0m bays)</option>
                    <option value="heavy">Heavy duty (1.8m bays)</option>
                  </select>
                </Field>
                <Field label="Notes" wide><textarea rows={3} value={form.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
              </div>
              <p className="hint">* 2.4m bays drop to 2.0m with more than one inside board, over 10m, or sheeted.</p>
              <div className="card disabled" aria-disabled="true">
                <h3>Drawings &amp; Photos</h3>
                <p>Upload a drawing or site photos to fill the job in for you. Coming later: the calculations come first.</p>
                <button className="btn ghost" disabled>Upload</button>
              </div>
              <div className="actions">
                <button className="btn primary big" onClick={() => setTab('scaffold')}>Next: Scaffold &amp; Loadout →</button>
              </div>
            </>
          )}

          {tab === 'scaffold' && (
            <>
              <h2>Scaffold</h2>
              <div className="grid">
                <Stepper wide label="Length" value={form.length} onChange={(v) => set('length', v)} min={0} decimal hint="Whole length, end to end of boards"
                  suffix={
                    <div className="toggle" role="group" aria-label="Length unit">
                      {(['ft', 'm'] as const).map((u) => (
                        <button type="button" key={u} className={form.lengthUnit === u ? 'on' : ''} onClick={() => set('lengthUnit', u)}>{u}</button>
                      ))}
                    </div>
                  } />
                <Stepper label="Number of lifts" value={form.lifts} onChange={setLifts} min={0} max={20} />
                <Stepper label="Outside boards" value={form.outsideBoards} onChange={(v) => set('outsideBoards', v)} min={1} max={8} hint="4 = 38in between standards" />
                <Stepper label="Inside boards" value={form.insideBoards} onChange={(v) => set('insideBoards', v)} min={0} max={6} hint="Towards the building" />
                <Stepper label="Kicker height (mm)" value={form.kickerMm} onChange={(v) => set('kickerMm', v)} step={50} min={0} max={1000} />
                <Stepper label="Lift height (m)" value={form.liftHeightM} onChange={(v) => set('liftHeightM', v)} step={0.1} min={0.5} max={4} decimal />
              </div>

              {lifts > 0 && (
                <div className="lift-cards">
                  {Array.from({ length: lifts }, (_, i) => lifts - i).map((l) => {
                    const on = form.boardedLifts.includes(l);
                    return (
                      <div key={l} className={`lift-card${on ? ' on' : ''}`}>
                        <span className="lift-name">Lift {l}</span>
                        <label className="lift-h">
                          <input aria-label={`Lift ${l} height (m)`} inputMode="decimal" placeholder={form.liftHeightM || '2'}
                            value={perLift[l - 1] ?? ''} onChange={(e) => setLiftHeight(l - 1, e.target.value)} />
                          <span>m</span>
                        </label>
                        <button className={`board-toggle${on ? ' on' : ''}`} aria-pressed={on}
                          onClick={() => set('boardedLifts', on ? form.boardedLifts.filter((x) => x !== l) : [...form.boardedLifts, l].sort((a, b) => a - b))}>
                          {on ? 'Boarded' : 'Unboarded'}
                        </button>
                      </div>
                    );
                  })}
                  <div className="lift-card kicker"><span className="lift-name">Kicker</span><span className="hint">{form.kickerMm || '—'}mm, boxed handrail</span></div>
                </div>
              )}

              <h2>Access &amp; edges</h2>
              <div className="grid">
                <Field label="Ladder position">
                  <select value={form.ladder} onChange={(e) => set('ladder', e.target.value as FormState['ladder'])}>
                    <option value="">Choose…</option>
                    <option value="front-left">Front, left end</option>
                    <option value="front-right">Front, right end</option>
                    <option value="stop-end-left">Left stop end</option>
                    <option value="stop-end-right">Right stop end</option>
                    <option value="internal">Internal (through hatch)</option>
                    <option value="none">No ladder</option>
                  </select>
                </Field>
                <Field label="Gap to building (mm)" hint="Over 225mm adds inside guardrails">
                  <input inputMode="numeric" value={form.insideGapMm ?? ''} onChange={(e) => set('insideGapMm', e.target.value)} />
                </Field>
                <Field label="Inside guardrail" hint="Used when the gap is over 225mm">
                  <select value={form.insideRailMethod ?? 'stop-ends'} onChange={(e) => set('insideRailMethod', e.target.value as FormState['insideRailMethod'])}>
                    <option value="stop-ends">Off each stop end</option>
                    <option value="base-out">Based out, fixed to inside standards</option>
                  </select>
                </Field>
                <Field label="Ties" hint="Blank = estimated anchor ties">
                  <input inputMode="numeric" value={form.ties} onChange={(e) => set('ties', e.target.value)} />
                </Field>
                <label className="switch wide-check">
                  <input type="checkbox" checked={!!form.sheeted} onChange={(e) => set('sheeted', e.target.checked)} />
                  <span>Sheeted</span>
                </label>
              </div>

              <details className="extras">
                <summary>Overrides</summary>
                <div className="grid">
                  <Field label="Width between rows (mm)" hint="Optional"><input inputMode="numeric" value={form.rowSpacingMm} onChange={(e) => set('rowSpacingMm', e.target.value)} /></Field>
                  <Field label="Max bay (m)" hint="Optional"><input inputMode="decimal" value={form.maxBayM} onChange={(e) => set('maxBayM', e.target.value)} /></Field>
                </div>
              </details>

              <details className="extras">
                <summary>Additional equipment</summary>
                <div className="grid">
                  {EXTRA_ITEMS.map((name) => (
                    <Field key={name} label={name}>
                      <input inputMode="numeric" value={form.extras[name] ?? ''} onChange={(e) => set('extras', { ...form.extras, [name]: e.target.value })} />
                    </Field>
                  ))}
                </div>
              </details>

              <div className="actions">
                <button className="btn" onClick={() => setForm((f) => taughtSetup(f))}>Fill taught set-up</button>
                <span className="hint">Fills any blank: general purpose, 4 + 2 boards, 200mm kicker, 2m lifts, front ladder.</span>
              </div>
            </>
          )}
        </section>

        <section className="out" aria-label="Gear list output">
          <div className="out-head">
            <h2>Loadout</h2>
            <label className="switch">
              <input type="checkbox" checked={loading} onChange={(e) => setLoading(e.target.checked)} />
              <span>Loading quantities (round up to 5)</span>
            </label>
          </div>
          {!input && <p className="empty">Fill in {missing.join(', ')} to see the gear list.</p>}
          {result && !result.ok && <ul className="errors">{result.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
          {result?.ok && <Results result={result} loading={loading} />}
        </section>
      </main>

      <footer>Scaffmate gives an estimate, not a structural design. It does not confirm TG20 or SG4 compliance.</footer>
    </div>
  );
}
