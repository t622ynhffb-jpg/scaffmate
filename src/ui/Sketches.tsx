/** Indicative 2D sketches, rendered as SVG from buildSketches (engine output only). */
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
    case 'rect':
      return <rect key={key} className={cls} data-role={e.role} x={e.x} y={e.y} width={e.w} height={e.h} />;
    case 'circle':
      return <circle key={key} className={cls} data-role={e.role} cx={e.cx} cy={e.cy} r={e.r} />;
    case 'label':
      return <text key={key} className={cls} data-role={e.role} x={e.x} y={e.y} textAnchor={e.anchor ?? 'start'}>{e.text}</text>;
  }
}

function Sheet({ view }: { view: SketchView }) {
  const { x, y, w, h } = view.viewBox;
  return (
    <figure className="sketch-sheet" data-sketch={view.id}>
      <div className="sketch-frame" tabIndex={0} aria-label={`${view.title}. Indicative sketch, pinch or scroll to look around.`}>
        <svg
          className="sketch-svg"
          viewBox={`${x} ${y} ${w} ${h}`}
          role="img"
          aria-label={view.title}
          preserveAspectRatio="xMidYMid meet"
        >
          <rect className="sk-bg" x={x} y={y} width={w} height={h} />
          {view.elements.map(elShape)}
        </svg>
      </div>
    </figure>
  );
}

export function Sketches({ result, opts }: { result: CalcResult; opts?: SketchOpts }) {
  if (!result.ok || !result.geometry) return null;
  const sketches = buildSketches(result, opts);
  return (
    <div className="sketches" aria-label="Indicative 2D sketches">
      <p className="sketch-lead">Indicative sketches from the same calculation as the gear list. They are not a design drawing.</p>
      <Sheet view={sketches.elevation} />
      <Sheet view={sketches.plan} />
    </div>
  );
}
