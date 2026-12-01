import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { RULE_BY_ID, SOURCES, calculate } from '../engine';
import type { CalcResult, GearLine, RuleStatus } from '../engine';
import { EXTRA_ITEMS, blankForm, taughtSetup, toJobInput, type FormState } from './form';
import { loadJobs, saveJobs, type SavedJob } from './storage';

const STATUS_LABEL: Record<RuleStatus, string> = {
  confirmed: 'Confirmed rule',
  example: 'Taught example',
  photo: 'Owner photos (to confirm)',
  sg4: 'SG4:22 (owner-supplied)',
  guidance: 'TG20 / guidance (public source)',
  assumption: 'Assumption – check',
};

function Field(props: { label: string; hint?: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <label className={`field${props.wide ? ' wide' : ''}`}>
      <span className="field-label">{props.label}</span>
      {props.children}
      {props.hint && <span className="hint">{props.hint}</span>}
    </label>
  );
}

function GearRow({ line, loading }: { line: GearLine; loading: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <li className={`gear-row${line.hasAssumption ? ' has-assumption' : ''}`}>
      <button className="gear-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="qty">{line.qty}</span>
        <span className="item">{line.item}</span>
        {loading && <span className="loading">load {line.loadingQty}</span>}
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
              {(RULE_BY_ID[c.ruleId]?.sources ?? []).length > 0 && (
                <div className="rule-sources">Source: {(RULE_BY_ID[c.ruleId].sources ?? []).map((k) => {
                  const v = (SOURCES as Record<string, string>)[k];
                  const m = /^(https?:\S+)\s*(.*)$/.exec(v);
                  return m
                    ? <a key={k} href={m[1]} target="_blank" rel="noreferrer">{m[2] ? m[2].replace(/^\(|\)$/g, '') : new URL(m[1]).hostname}</a>
                    : <span key={k}>{v}</span>;
                }).reduce<ReactNode[]>((acc, el, i) => (i ? [...acc, '; ', el] : [el]), [])}</div>
              )}
              <ul className="reasons">
                {c.reasons.slice(0, 6).map((r) => (
                  <li key={r}>{r}</li>
                ))}
                {c.reasons.length > 6 && <li>… and {c.reasons.length - 6} more positions</li>}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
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
        <div><span>{g.bays.length}</span>bays</div>
        <div><span>{g.pairX.length}</span>pairs of standards</div>
        <div><span>{g.levelsMm.length - 1}</span>lifts</div>
        <div><span>{m(g.fullHeightRequiredMm)}</span>full-height standards</div>
      </div>
      <p className="geom">
        Bays {g.bays.map(m).join(' · ')} — rows {g.rowSpacingMm}mm apart — lift levels {g.levelsMm.map(m).join(', ')} — boarded lifts {g.boardedLifts.join(', ')}
      </p>
      {important.length > 0 && (
        <div className="flags">
          <h3>Check before loading</h3>
          <ul>
            {important.map((f) => (
              <li key={f.message} className={f.level}>
                {f.level === 'unsupported' ? 'Not calculated: ' : ''}
                {f.message} {f.questionId && <span className="qref">{f.questionId}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {cats.map((cat) => (
        <div key={cat} className="cat">
          <h3>{cat}</h3>
          <ul className="gear">
            {result.gearList.filter((l) => l.category === cat).map((l) => (
              <GearRow key={l.key} line={l} loading={loading} />
            ))}
          </ul>
        </div>
      ))}
      <details className="notes">
        <summary>Assumptions and notes ({info.length})</summary>
        <ul>
          {info.map((f) => (
            <li key={f.message}>
              {f.message} {f.questionId && <span className="qref">{f.questionId}</span>}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

export function App() {
  const [form, setForm] = useState<FormState>(blankForm);
  const [jobs, setJobs] = useState<SavedJob[]>(loadJobs);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState('');

  useEffect(() => saveJobs(jobs), [jobs]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));
  const lifts = Math.max(0, Math.min(20, Math.floor(Number(form.lifts) || 0)));

  // When the number of lifts changes, keep boarded lifts in range (new lifts default to boarded).
  const setLifts = (v: string) =>
    setForm((f) => {
      const n = Math.max(0, Math.min(20, Math.floor(Number(v) || 0)));
      const prevN = Math.max(0, Math.floor(Number(f.lifts) || 0));
      const kept = f.boardedLifts.filter((l) => l <= n);
      const added = Array.from({ length: Math.max(0, n - prevN) }, (_, i) => prevN + i + 1);
      return { ...f, lifts: v, boardedLifts: [...kept, ...added].sort((a, b) => a - b) };
    });

  const { input, missing } = useMemo(() => toJobInput(form), [form]);
  const result = useMemo(() => (input ? calculate(input) : undefined), [input]);

  const newJob = () => {
    setForm(blankForm());
    setCurrentId(null);
    setSaved('');
  };
  const save = () => {
    const id = currentId ?? `job-${Date.now()}`;
    const entry: SavedJob = { id, savedAt: new Date().toISOString(), form };
    setJobs((js) => [entry, ...js.filter((j) => j.id !== id)]);
    setCurrentId(id);
    setSaved('Saved on this device');
  };
  const open = (id: string) => {
    const j = jobs.find((x) => x.id === id);
    if (j) {
      setForm({ ...blankForm(), ...j.form });
      setCurrentId(id);
      setSaved('');
    }
  };
  const remove = () => {
    if (!currentId) return;
    setJobs((js) => js.filter((j) => j.id !== currentId));
    newJob();
  };

  return (
    <div className="app">
      <header>
        <h1>Scaffmate</h1>
        <span className="sub">Independent scaffold gear list</span>
      </header>

      <div className="disclaimer" role="note">
        Estimate only. This gear list is an estimating aid, not a structural design, and does not show TG20 or SG4 compliance.
        Ties, rakers and anything flagged must be checked by a competent person.
      </div>

      <div className="jobbar">
        <button className="btn" onClick={newJob}>New job</button>
        <select aria-label="Saved jobs" value={currentId ?? ''} onChange={(e) => e.target.value && open(e.target.value)}>
          <option value="">{jobs.length ? `Saved jobs (${jobs.length})` : 'No saved jobs'}</option>
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>
              {j.form.jobName || 'Untitled job'} — {new Date(j.savedAt).toLocaleDateString('en-GB')}
            </option>
          ))}
        </select>
        <button className="btn primary" onClick={save}>Save job</button>
        {currentId && <button className="btn ghost" onClick={remove}>Delete</button>}
        {saved && <span className="saved">{saved}</span>}
      </div>

      <main>
        <section className="form" aria-label="Job details">
          <h2>Job</h2>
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
                <option value="very-light">Very light duty (2.4m bays)</option>
                <option value="light">Light duty (2.4m bays)</option>
                <option value="general">General purpose (2.0m bays)</option>
                <option value="heavy">Heavy duty (1.8m bays)</option>
              </select>
            </Field>
          </div>

          <h2>Size</h2>
          <div className="grid">
            <Field label="Length" hint="Overall run, end to end of boards">
              <div className="unit">
                <input inputMode="decimal" aria-label="Length" value={form.length} onChange={(e) => set('length', e.target.value)} />
                <div className="toggle" role="group" aria-label="Length unit">
                  {(['ft', 'm'] as const).map((u) => (
                    <button key={u} className={form.lengthUnit === u ? 'on' : ''} onClick={() => set('lengthUnit', u)}>{u}</button>
                  ))}
                </div>
              </div>
            </Field>
            <Field label="Outside boards" hint="Between the standards (4 = 38in)">
              <input inputMode="numeric" value={form.outsideBoards} onChange={(e) => set('outsideBoards', e.target.value)} />
            </Field>
            <Field label="Inside boards" hint="Towards the building">
              <input inputMode="numeric" value={form.insideBoards} onChange={(e) => set('insideBoards', e.target.value)} />
            </Field>
            <Field label="Number of lifts">
              <input inputMode="numeric" value={form.lifts} onChange={(e) => setLifts(e.target.value)} />
            </Field>
            <Field label="Kicker height (mm)">
              <input inputMode="numeric" value={form.kickerMm} onChange={(e) => set('kickerMm', e.target.value)} />
            </Field>
            <Field label="Lift height (m)">
              <input inputMode="decimal" value={form.liftHeightM} onChange={(e) => set('liftHeightM', e.target.value)} />
            </Field>
            <Field label="Different lift heights (m)" hint="Optional, e.g. 2.2, 2, 2" wide>
              <input value={form.liftHeightsM} onChange={(e) => set('liftHeightsM', e.target.value)} />
            </Field>
          </div>
          {lifts > 0 && (
            <div className="boarded">
              <span className="field-label">Boarded lifts</span>
              <div className="chips">
                {Array.from({ length: lifts }, (_, i) => i + 1).map((l) => {
                  const on = form.boardedLifts.includes(l);
                  return (
                    <button key={l} className={`chip${on ? ' on' : ''}`} aria-pressed={on}
                      onClick={() => set('boardedLifts', on ? form.boardedLifts.filter((x) => x !== l) : [...form.boardedLifts, l].sort((a, b) => a - b))}>
                      Lift {l}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <h2>Access and extras</h2>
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
            <Field label="Gap to building (mm)" hint="Optional; over 225mm needs inside guardrails">
              <input inputMode="numeric" value={form.insideGapMm ?? ''} onChange={(e) => set('insideGapMm', e.target.value)} />
            </Field>
            <Field label="Ties" hint="Optional; blank = estimated positions">
              <input inputMode="numeric" value={form.ties} onChange={(e) => set('ties', e.target.value)} />
            </Field>
            <Field label="Width between rows (mm)" hint="Optional override">
              <input inputMode="numeric" value={form.rowSpacingMm} onChange={(e) => set('rowSpacingMm', e.target.value)} />
            </Field>
            <Field label="Max bay (m)" hint="Optional override of the duty bay">
              <input inputMode="decimal" value={form.maxBayM} onChange={(e) => set('maxBayM', e.target.value)} />
            </Field>
          </div>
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
          <Field label="Notes" wide>
            <textarea rows={2} value={form.notes} onChange={(e) => set('notes', e.target.value)} />
          </Field>
          <div className="actions">
            <button className="btn" onClick={() => setForm(taughtSetup)}>Fill taught set-up</button>
            <span className="hint">Fills any blank: general purpose, 4 + 2 boards, 200mm kicker, 2m lifts, front ladder.</span>
          </div>
        </section>

        <section className="out">
          <div className="out-head">
            <h2>Gear list</h2>
            <label className="switch">
              <input type="checkbox" checked={loading} onChange={(e) => setLoading(e.target.checked)} />
              <span>Loading quantities (round up to 5)</span>
            </label>
          </div>
          {!input && <p className="empty">Fill in: {missing.join(', ')}.</p>}
          {result && !result.ok && (
            <ul className="errors">
              {result.errors.map((e) => <li key={e}>{e}</li>)}
            </ul>
          )}
          {result?.ok && <Results result={result} loading={loading} />}
        </section>
      </main>
      <footer>Scaffmate gives an estimate, not a structural design. It does not confirm TG20 or SG4 compliance.</footer>
    </div>
  );
}
