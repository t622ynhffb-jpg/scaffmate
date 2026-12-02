/** Indicative 2D sketches, rendered as SVG from buildSketches (engine output only). */
import { useState } from 'react';
import type { CalcResult } from '../engine';
import { buildSketches, type SketchEl, type SketchOpts, type SketchView } from '../engine';

function elShape(e: SketchEl, i: number) {
  const cls = `sk sk-${e.role}`;
  const key = `${e.role}-${e.kind}-${i}`;
  switch (e.kind) {
    case 'line':
      return <line key={key} className={cls} data-role={e.role} x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} />;
    case 'polyline':
      return <polyline key={key} className={cls} data-role={e.role} fill="none" points={e.points.map((p) => p.join(',')).join(' ')} />;
    case 'polygon':
      return <polygon key={key} className={cls} data-role={e.role} points={e.points.map((p) => p.join(',')).join(' ')} />;
    case 'rect':
      return <rect key={key} className={cls} data-role={e.role} x={e.x} y={e.y} width={e.w} height={e.h} />;
    case 'circle':
      return <circle key={key} className={cls} data-role={e.role} cx={e.cx} cy={e.cy} r={e.r} />;
    case 'label':
      return <text key={key} className={cls} data-role={e.role} x={e.x} y={e.y} textAnchor={e.anchor ?? 'start'}>{e.text}</text>;
  }
}

function Sheet({ view, zoom }: { view: SketchView; zoom: number }) {
  const { x, y, w, h } = view.viewBox;
  return (
    <figure className="sketch-sheet" data-sketch={view.id}>
      <div className="sketch-view-head">
        <p className="sketch-view-title">{view.title}</p>
      </div>
      <div className="sketch-frame" tabIndex={0} aria-label={`${view.title}. Indicative sketch, swipe sideways to see the full run, or use plus and minus to zoom.`}>
        <svg
          className="sketch-svg"
          viewBox={`${x} ${y} ${w} ${h}`}
          width={Math.round(w * zoom)}
          height={Math.round(h * zoom)}
          role="img"
          aria-label={view.title}
          preserveAspectRatio="xMinYMid meet"
        >
          <rect className="sk-bg" x={x} y={y} width={w} height={h} />
          {view.elements.map(elShape)}
        </svg>
      </div>
      {view.summaries.length > 0 && (
        <div className="sketch-lift-summary" data-testid="sketch-lift-summary">
          {view.summaries.map((text) => (
            <p key={text} className="sketch-summary-item">{text}</p>
          ))}
        </div>
      )}
    </figure>
  );
}

const LEGEND: { cls: string; label: string }[] = [
  { cls: 'lg-standard', label: 'Standards + base plates' },
  { cls: 'lg-ledger', label: 'Ledgers / lift levels' },
  { cls: 'lg-deck', label: 'Boarded deck planks' },
  { cls: 'lg-transom', label: 'Transom ends · schematic' },
  { cls: 'lg-brace', label: 'Sway-brace diagonal' },
  { cls: 'lg-ledger-brace', label: 'Ledger brace' },
  { cls: 'lg-ladder', label: 'Ladder · gate · hatch' },
];

export function Sketches({ result, opts }: { result: CalcResult; opts?: SketchOpts }) {
  const [zoom, setZoom] = useState(1);
  if (!result.ok || !result.geometry) return null;
  const sketches = buildSketches(result, opts);
  const changeZoom = (amount: number) =>
    setZoom((value) => Math.max(0.75, Math.min(1.75, Math.round((value + amount) * 100) / 100)));
  return (
    <div className="sketches" aria-label="Indicative 2D sketches">
      <div className="hazard sketch-hazard" />
      <div className="sketch-toolbar">
        <span className="sketch-badge">Illustrative sketch — not a design</span>
        <div className="sketch-zoom" role="group" aria-label="Sketch zoom">
          <button type="button" className="sketch-zoom-btn" aria-label="Zoom sketch out" onClick={() => changeZoom(-0.25)} disabled={zoom <= 0.75}>−</button>
          <span className="sketch-zoom-value">{Math.round(zoom * 100)}%</span>
          <button type="button" className="sketch-zoom-btn" aria-label="Zoom sketch in" onClick={() => changeZoom(0.25)} disabled={zoom >= 1.75}>+</button>
          <button type="button" className="sketch-zoom-reset" onClick={() => setZoom(1)}>Reset</button>
        </div>
      </div>
      <p className="sketch-lead">Indicative sketches from the same calculation as the gear list. They are not a design drawing.</p>
      <p className="sketch-pan-hint">Swipe sideways inside the drawing to see the full run; use + and − to zoom.</p>
      <div className="sketch-legend" data-testid="sketch-legend">
        {LEGEND.map((item) => (
          <span key={item.cls} className="sketch-legend-item"><i className={item.cls} /> {item.label}</span>
        ))}
      </div>
      <Sheet view={sketches.elevation} zoom={zoom} />
      <Sheet view={sketches.plan} zoom={zoom} />
    </div>
  );
}
