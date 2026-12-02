/**
 * Indicative 2D sketches built only from a calculation result (and the job's unit /
 * gap). Every post, rail, brace, ladder, hatch and tie is placed from engine
 * geometry and components — never from a separate hand-drawn model.
 */
import { DEFAULTS } from './rulebook';
import type { CalcResult, Component, Geometry } from './types';

export type SketchUnit = 'ft' | 'm';

export interface SketchOpts {
  unit?: SketchUnit;
  /** Gap to the building, mm. Omitted when the user did not enter one. */
  insideGapMm?: number;
}

export type SketchRole =
  | 'ground' | 'building' | 'sole-board' | 'base-plate' | 'standard'
  | 'ledger' | 'boxed-handrail' | 'handrail' | 'intermediate-handrail' | 'toe-board'
  | 'sway-brace' | 'ledger-brace' | 'ladder' | 'halo' | 'gate' | 'hatch' | 'tie'
  | 'inside-rail' | 'platform' | 'stop-end' | 'dimension' | 'label' | 'title' | 'disclaimer';

export type SketchEl =
  | { kind: 'line'; role: SketchRole; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'polyline'; role: SketchRole; points: [number, number][] }
  | { kind: 'rect'; role: SketchRole; x: number; y: number; w: number; h: number }
  | { kind: 'circle'; role: SketchRole; cx: number; cy: number; r: number }
  | { kind: 'label'; role: SketchRole; x: number; y: number; text: string; anchor?: 'start' | 'middle' | 'end' };

export interface SketchCounts {
  standardPosts: number;
  lifts: number;
  bays: number;
  ladders: number;
  gates: number;
  hatches: number;
  ties: number;
  swayBraces: number;
  ledgerBraces: number;
}

export interface SketchView {
  id: 'elevation' | 'plan';
  title: string;
  viewBox: { x: number; y: number; w: number; h: number };
  elements: SketchEl[];
  counts: SketchCounts;
}

export interface Sketches {
  elevation: SketchView;
  plan: SketchView;
}

const P = DEFAULTS;
const U = 10; // 1 SVG unit = 10 mm
const DISCLAIMER = 'Indicative sketch only — not a design drawing and not TG20 or SG4 compliance.';

const ofRole = (comps: Component[], role: string) => comps.filter((c) => c.role === role);

export function fmtLen(mm: number, unit: SketchUnit): string {
  if (unit === 'ft') return `${(mm / 304.8).toFixed(1)}ft`;
  return `${(mm / 1000).toFixed(2)}m`;
}

function uniqueColumns(comps: Component[], row?: 'inside' | 'outside'): number {
  const keys = new Set<string>();
  for (const c of ofRole(comps, 'standard')) {
    if (row && c.position.row !== row) continue;
    keys.add(`${c.position.row}|${c.position.pair}`);
  }
  return keys.size;
}

function dim(els: SketchEl[], x1: number, y1: number, x2: number, y2: number, text: string, offset: number, along: 'h' | 'v') {
  if (along === 'h') {
    const y = y1 + offset;
    els.push({ kind: 'line', role: 'dimension', x1, y1: y, x2, y2: y });
    els.push({ kind: 'line', role: 'dimension', x1, y1: y - 4, x2: x1, y2: y + 4 });
    els.push({ kind: 'line', role: 'dimension', x1: x2, y1: y - 4, x2, y2: y + 4 });
    els.push({ kind: 'label', role: 'dimension', x: (x1 + x2) / 2, y: y + (offset >= 0 ? 12 : -4), text, anchor: 'middle' });
  } else {
    const x = x1 + offset;
    els.push({ kind: 'line', role: 'dimension', x1: x, y1, x2: x, y2 });
    els.push({ kind: 'line', role: 'dimension', x1: x - 4, y1, x2: x + 4, y2: y1 });
    els.push({ kind: 'line', role: 'dimension', x1: x - 4, y1: y2, x2: x + 4, y2 });
    els.push({ kind: 'label', role: 'dimension', x: x + (offset >= 0 ? 6 : -6), y: (y1 + y2) / 2 + 3, text, anchor: offset >= 0 ? 'start' : 'end' });
  }
}

function buildElevation(r: CalcResult, unit: SketchUnit): SketchView {
  const g = r.geometry as Geometry;
  const comps = r.components;
  const L = g.runLengthMm / U;
  const H = g.fullHeightRequiredMm / U + (comps.some((c) => c.role === 'halo-rail') ? 18 : 0);
  const pairX = g.pairX.map((x) => x / U);
  const levels = g.levelsMm.map((z) => z / U);
  const padL = 130, padR = 40, padT = 54, padB = 74;
  const els: SketchEl[] = [];

  const X = (xmm: number) => padL + xmm;
  const Y = (z: number) => padT + H - z;
  const left = X(0);
  const right = X(L);

  els.push({ kind: 'label', role: 'title', x: left, y: 18, text: 'Front elevation (outside face)', anchor: 'start' });
  els.push({ kind: 'label', role: 'disclaimer', x: left, y: 30, text: DISCLAIMER, anchor: 'start' });

  // ground + sole boards + base plates + outside standards
  els.push({ kind: 'line', role: 'ground', x1: left - 16, y1: Y(0), x2: right + 16, y2: Y(0) });
  for (let i = 0; i < pairX.length; i++) {
    const x = X(pairX[i]);
    els.push({ kind: 'rect', role: 'sole-board', x: x - 7, y: Y(0), w: 14, h: 5 });
    els.push({ kind: 'rect', role: 'base-plate', x: x - 3.5, y: Y(0) - 2, w: 7, h: 2 });
    els.push({ kind: 'line', role: 'standard', x1: x, y1: Y(0), x2: x, y2: Y(H) });
  }

  // ledgers (kicker and each lift) and kicker boxed handrail along the outside
  for (let lift = 0; lift <= g.levelsMm.length - 1; lift++) {
    if (!comps.some((c) => (c.role === 'ledger' || c.role === 'boxed-handrail') && c.position.lift === lift && c.position.row === 'outside')) continue;
    const role: SketchRole = lift === 0 && comps.some((c) => c.role === 'boxed-handrail') ? 'boxed-handrail' : 'ledger';
    els.push({ kind: 'line', role, x1: left, y1: Y(levels[lift]), x2: right, y2: Y(levels[lift]) });
  }

  const opening = (P.ladderOpeningFt * 304.8) / U;
  const hasFrontOpening = comps.some((c) => c.role === 'ladder-gate') && comps.some((c) => c.role === 'halo-rail' && /front/.test(c.position.note ?? ''));
  const landingLift = comps.find((c) => c.role === 'ladder-gate' || (c.role === 'ladder' && c.position.lift))?.position.lift ?? g.boardedLifts[0];
  const groundEnd = (comps.find((c) => c.role === 'ladder')?.position.end ?? 'left') as 'left' | 'right';

  const railH = P.handrailAllowanceMm / U;
  const mainOff = railH;
  const midOff = railH / 2;
  const toeH = 15; // 150mm toe board

  for (const lift of g.boardedLifts) {
    const z = levels[lift];
    const isLanding = lift === landingLift && hasFrontOpening;
    const gapLeft = isLanding && groundEnd === 'left';
    const gapRight = isLanding && groundEnd === 'right';
    const x0 = gapLeft ? X(opening) : left;
    const x1 = gapRight ? X(L - opening) : right;
    if (comps.some((c) => c.role === 'handrail' && c.position.lift === lift))
      els.push({ kind: 'line', role: 'handrail', x1: x0, y1: Y(z + mainOff), x2: x1, y2: Y(z + mainOff) });
    if (comps.some((c) => c.role === 'intermediate-handrail' && c.position.lift === lift))
      els.push({ kind: 'line', role: 'intermediate-handrail', x1: x0, y1: Y(z + midOff), x2: x1, y2: Y(z + midOff) });
    if (comps.some((c) => c.role === 'toe-board' && c.position.lift === lift))
      els.push({ kind: 'line', role: 'toe-board', x1: x0, y1: Y(z + toeH), x2: x1, y2: Y(z + toeH) });
  }
  // unboarded lifts: single outside guardrail
  for (let lift = 1; lift <= g.levelsMm.length - 1; lift++) {
    if (g.boardedLifts.includes(lift)) continue;
    if (!comps.some((c) => c.role === 'handrail' && c.position.lift === lift && c.ruleId === 'H1b-single-guardrail')) continue;
    const z = levels[lift];
    els.push({ kind: 'line', role: 'handrail', x1: left, y1: Y(z + midOff), x2: right, y2: Y(z + midOff) });
  }

  // façade (sway) braces from engine components
  for (const b of ofRole(comps, 'sway-brace')) {
    const lift = b.position.lift!;
    const startX = (b.position.xMm ?? 0) / U;
    const bayI = g.pairX.findIndex((x) => Math.abs(x - (b.position.xMm ?? 0)) < 1);
    const i0 = bayI >= 0 ? bayI : 0;
    const rising = lift % 2 === 1;
    const xa = X(g.pairX[rising ? i0 : i0 + 1] / U);
    const xb = X(g.pairX[rising ? i0 + 1 : i0] / U);
    els.push({ kind: 'line', role: 'sway-brace', x1: xa, y1: Y(levels[lift - 1]), x2: xb, y2: Y(levels[lift]) });
    void startX;
  }

  // ladders, halo, gate, hatches, ties
  const ladders = ofRole(comps, 'ladder');
  const isInternal = ladders.length > 0 && !comps.some((c) => c.role === 'halo-rail') && !comps.some((c) => c.role === 'ladder-gate');
  const stopEndLadder = comps.some((c) => c.role === 'halo-rail' && /across the stop end|stop end/.test(c.reason ?? ''))
    || (comps.some((c) => c.role === 'halo-rail') && !hasFrontOpening);

  for (const lad of ladders.filter((c) => c.position.lift === landingLift || ladders.indexOf(c) === 0)) {
    const end = lad.position.end ?? 'left';
    const zTop = levels[lad.position.lift ?? landingLift];
    if (isInternal) {
      const hx = end === 'left' ? X(opening / 2) : X(L - opening / 2);
      els.push({ kind: 'line', role: 'ladder', x1: hx - 4, y1: Y(0), x2: hx - 4, y2: Y(zTop) });
      els.push({ kind: 'line', role: 'ladder', x1: hx + 4, y1: Y(0), x2: hx + 4, y2: Y(zTop) });
      for (let z = 20; z < zTop; z += 20)
        els.push({ kind: 'line', role: 'ladder', x1: hx - 4, y1: Y(z), x2: hx + 4, y2: Y(z) });
    } else if (stopEndLadder && !hasFrontOpening) {
      const x = end === 'left' ? left - 14 : right + 14;
      const x2 = end === 'left' ? left - 6 : right + 6;
      els.push({ kind: 'line', role: 'ladder', x1: x, y1: Y(0), x2: x, y2: Y(zTop + 20) });
      els.push({ kind: 'line', role: 'ladder', x1: x2, y1: Y(0), x2: x2, y2: Y(zTop + 20) });
      for (let z = 20; z < zTop + 10; z += 20)
        els.push({ kind: 'line', role: 'ladder', x1: x, y1: Y(z), x2: x2, y2: Y(z) });
    } else {
      const x0 = end === 'left' ? left + 4 : right - opening + 4;
      const x1 = x0 + opening - 8;
      els.push({ kind: 'line', role: 'ladder', x1: x0, y1: Y(0), x2: x0, y2: Y(zTop + 20) });
      els.push({ kind: 'line', role: 'ladder', x1: x1, y1: Y(0), x2: x1, y2: Y(zTop + 20) });
      for (let z = 20; z < zTop + 10; z += 20)
        els.push({ kind: 'line', role: 'ladder', x1: x0, y1: Y(z), x2: x1, y2: Y(z) });
    }
  }

  if (ofRole(comps, 'halo-rail').length) {
    const end = ofRole(comps, 'halo-rail')[0].position.end ?? groundEnd;
    const z = levels[ofRole(comps, 'halo-rail')[0].position.lift ?? landingLift];
    const depth = P.haloDepthMm / U;
    if (hasFrontOpening) {
      const x0 = end === 'left' ? left - 4 : right - opening - 4;
      const x1 = end === 'left' ? left + opening + 4 : right + 4;
      els.push({ kind: 'polyline', role: 'halo', points: [[x0, Y(z + midOff)], [x0, Y(z + mainOff + 8)], [x1, Y(z + mainOff + 8)], [x1, Y(z + midOff)]] });
      els.push({ kind: 'polyline', role: 'halo', points: [[x0, Y(z + midOff - 6)], [x0 - 2, Y(z + midOff - 6)], [x0 - 2, Y(z + mainOff + 14)], [x1 + 2, Y(z + mainOff + 14)], [x1 + 2, Y(z + midOff - 6)], [x1, Y(z + midOff - 6)]] });
      void depth;
    } else {
      const x = end === 'left' ? left - 20 : right + 6;
      els.push({ kind: 'rect', role: 'halo', x, y: Y(z + mainOff + 10), w: 14, h: mainOff - midOff + 16 });
    }
  }

  if (ofRole(comps, 'ladder-gate').length && hasFrontOpening) {
    const end = ofRole(comps, 'ladder-gate')[0].position.end ?? groundEnd;
    const z = levels[ofRole(comps, 'ladder-gate')[0].position.lift ?? landingLift];
    const x = end === 'left' ? X(opening) : X(L - opening);
    const swing = end === 'left' ? 14 : -14;
    els.push({ kind: 'line', role: 'gate', x1: x, y1: Y(z), x2: x, y2: Y(z + mainOff) });
    els.push({ kind: 'line', role: 'gate', x1: x, y1: Y(z + mainOff), x2: x + swing, y2: Y(z + mainOff - 8) });
  }

  for (const h of ofRole(comps, 'ladder-hatch')) {
    const end = h.position.end ?? 'left';
    const z = levels[h.position.lift ?? 1];
    const x = end === 'left' ? left + 6 : right - opening - 6;
    els.push({ kind: 'rect', role: 'hatch', x, y: Y(z + 8), w: opening - 4, h: 8 });
    els.push({ kind: 'label', role: 'label', x: x + (opening - 4) / 2, y: Y(z + 18), text: 'Hatch', anchor: 'middle' });
  }

  for (const t of ofRole(comps, 'tie')) {
    const x = X((t.position.xMm ?? 0) / U);
    const z = (t.position.zMm ?? g.levelsMm[t.position.lift ?? 1]) / U;
    els.push({ kind: 'circle', role: 'tie', cx: x, cy: Y(z), r: 4 });
    els.push({ kind: 'line', role: 'tie', x1: x, y1: Y(z), x2: x, y2: Y(z) - 10 });
  }

  // height labels (kicker and each lift)
  dim(els, left - 8, Y(0), left - 8, Y(levels[0] || 0), `Kicker ${fmtLen(g.kickerHeightMm, unit)}`, -22, 'v');
  for (let lift = 1; lift < levels.length; lift++) {
    dim(els, left - 8, Y(levels[lift - 1]), left - 8, Y(levels[lift]), `Lift ${lift}  ${fmtLen(g.liftHeightsMm[lift - 1], unit)}`, -36, 'v');
  }

  // bay lengths
  let xRun = 0;
  for (let i = 0; i < g.bays.length; i++) {
    const a = X(xRun), b = X(xRun + g.bays[i] / U);
    dim(els, a, Y(0), b, Y(0), fmtLen(g.bays[i], unit), 22, 'h');
    xRun += g.bays[i] / U;
  }
  dim(els, left, Y(0), right, Y(0), `Overall ${fmtLen(g.runLengthMm, unit)}`, 44, 'h');

  const counts: SketchCounts = {
    standardPosts: els.filter((e) => e.role === 'standard' && e.kind === 'line').length,
    lifts: g.levelsMm.length - 1,
    bays: g.bays.length,
    ladders: ladders.length,
    gates: ofRole(comps, 'ladder-gate').length,
    hatches: ofRole(comps, 'ladder-hatch').length,
    ties: ofRole(comps, 'tie').length,
    swayBraces: els.filter((e) => e.role === 'sway-brace').length,
    ledgerBraces: ofRole(comps, 'ledger-brace').length,
  };

  return {
    id: 'elevation',
    title: 'Front elevation (outside face)',
    viewBox: { x: 0, y: 0, w: padL + L + padR, h: padT + H + padB },
    elements: els,
    counts,
  };
}

function buildPlan(r: CalcResult, unit: SketchUnit, insideGapMm?: number): SketchView {
  const g = r.geometry as Geometry;
  const comps = r.components;
  const L = g.runLengthMm / U;
  const outsideW = (g.rowSpacingMm - P.rowSpacingClearanceMm) / U;
  const insideW = (g.platformWidthMm - g.rowSpacingMm) / U;
  const row = g.rowSpacingMm / U;
  const gap = insideGapMm !== undefined ? insideGapMm / U : 0;
  const showGap = insideGapMm !== undefined;
  const opening = (P.ladderOpeningFt * 304.8) / U;
  const haloD = P.haloDepthMm / U;
  const padL = 50, padR = 96, padT = 44, padB = 80;

  // y: building at the top, then gap, inside boards, inside standards, outside boards, outside standards, maybe halo in front
  const hasFrontHalo = comps.some((c) => c.role === 'halo-rail' && /front/.test(c.position.note ?? ''));
  const frontExtra = hasFrontHalo ? haloD + 16 : 16;
  const depth = (showGap ? gap : 10) + insideW + row + frontExtra;
  const els: SketchEl[] = [];
  const X = (xmm: number) => padL + xmm;
  // y grows downward from the building
  const yWall = padT;
  const yInsideBoard = yWall + (showGap ? gap : 8);
  const yInsideStd = yInsideBoard + insideW;
  const yOutsideStd = yInsideStd + row;
  const yFront = yOutsideStd + frontExtra;
  const left = X(0);
  const right = X(L);
  const pairX = g.pairX.map((x) => X(x / U));

  els.push({ kind: 'label', role: 'title', x: left, y: 16, text: 'Plan (looking down)', anchor: 'start' });
  els.push({ kind: 'label', role: 'disclaimer', x: left, y: 28, text: DISCLAIMER, anchor: 'start' });

  if (showGap) {
    els.push({ kind: 'line', role: 'building', x1: left - 10, y1: yWall, x2: right + 10, y2: yWall });
    els.push({ kind: 'label', role: 'label', x: right + 8, y: yWall + 3, text: 'Building', anchor: 'start' });
    if (gap > 0) dim(els, right + 8, yWall, right + 8, yInsideBoard, `Gap ${fmtLen(insideGapMm!, unit)}`, 14, 'v');
  }

  if (insideW > 0) {
    els.push({ kind: 'rect', role: 'platform', x: left, y: yInsideBoard, w: L, h: insideW });
    els.push({ kind: 'label', role: 'label', x: X(L / 2), y: yInsideBoard + insideW / 2 + 3, text: `Inside ${fmtLen(insideW * U, unit)}`, anchor: 'middle' });
  }
  els.push({ kind: 'rect', role: 'platform', x: left, y: yInsideStd, w: L, h: row });
  els.push({ kind: 'label', role: 'label', x: X(L / 2), y: yInsideStd + row / 2 + 3, text: `Outside ${fmtLen(outsideW * U, unit)}  ·  ${fmtLen(g.rowSpacingMm, unit)} centres`, anchor: 'middle' });

  // stop ends
  els.push({ kind: 'line', role: 'stop-end', x1: left, y1: yInsideBoard, x2: left, y2: yOutsideStd });
  els.push({ kind: 'line', role: 'stop-end', x1: right, y1: yInsideBoard, x2: right, y2: yOutsideStd });
  els.push({ kind: 'label', role: 'label', x: left, y: yInsideBoard - 4, text: 'Left', anchor: 'middle' });
  els.push({ kind: 'label', role: 'label', x: right, y: yInsideBoard - 4, text: 'Right', anchor: 'middle' });

  // inside guardrail if the engine added one
  if (comps.some((c) => c.ruleId === 'H5-inside-guardrail' && (c.role === 'inside-handrail' || c.role === 'inside-intermediate-handrail'))) {
    const yRail = insideW > 0 ? yInsideBoard + 3 : yInsideStd - 3;
    els.push({ kind: 'line', role: 'inside-rail', x1: left, y1: yRail, x2: right, y2: yRail });
  }

  // standards (both rows) and base plates
  for (let i = 0; i < pairX.length; i++) {
    const x = pairX[i];
    els.push({ kind: 'circle', role: 'base-plate', cx: x, cy: yInsideStd, r: 5 });
    els.push({ kind: 'circle', role: 'standard', cx: x, cy: yInsideStd, r: 3 });
    els.push({ kind: 'circle', role: 'base-plate', cx: x, cy: yOutsideStd, r: 5 });
    els.push({ kind: 'circle', role: 'standard', cx: x, cy: yOutsideStd, r: 3 });
  }

  // ledger braces at braced pairs (typical lift, between the two rows)
  const bracePairs = new Set(ofRole(comps, 'ledger-brace').map((c) => c.position.pair));
  for (const pair of bracePairs) {
    if (!pair) continue;
    const x = pairX[pair - 1];
    if (x === undefined) continue;
    els.push({ kind: 'line', role: 'ledger-brace', x1: x, y1: yOutsideStd, x2: x, y2: yInsideStd });
  }

  const hasFrontOpening = comps.some((c) => c.role === 'ladder-gate') && comps.some((c) => c.role === 'halo-rail' && /front/.test(c.position.note ?? ''));
  const groundEnd = (comps.find((c) => c.role === 'ladder')?.position.end ?? 'left') as 'left' | 'right';
  const stopEndLadder = comps.some((c) => c.role === 'halo-rail') && !hasFrontOpening;
  const isInternal = ofRole(comps, 'ladder').length > 0 && !comps.some((c) => c.role === 'halo-rail') && !comps.some((c) => c.role === 'ladder-gate');

  // ladders / halo / gate in plan
  if (hasFrontOpening) {
    const x0 = groundEnd === 'left' ? left : right - opening;
    const x1 = x0 + opening;
    els.push({ kind: 'rect', role: 'halo', x: x0 - 4, y: yOutsideStd, w: opening + 8, h: haloD });
    els.push({ kind: 'line', role: 'ladder', x1: x0 + 6, y1: yOutsideStd, x2: x0 + 6, y2: yOutsideStd + haloD + 10 });
    els.push({ kind: 'line', role: 'ladder', x1: x1 - 6, y1: yOutsideStd, x2: x1 - 6, y2: yOutsideStd + haloD + 10 });
    for (let y = yOutsideStd + 8; y < yOutsideStd + haloD + 8; y += 8)
      els.push({ kind: 'line', role: 'ladder', x1: x0 + 6, y1: y, x2: x1 - 6, y2: y });
    if (ofRole(comps, 'ladder-gate').length) {
      const gx = groundEnd === 'left' ? x1 : x0;
      els.push({ kind: 'line', role: 'gate', x1: gx, y1: yOutsideStd, x2: gx + (groundEnd === 'left' ? 10 : -10), y2: yOutsideStd + 10 });
    }
  } else if (stopEndLadder) {
    const x = groundEnd === 'left' ? left - haloD : right;
    els.push({ kind: 'rect', role: 'halo', x, y: yInsideStd - 4, w: haloD, h: row + 8 });
    const lx = groundEnd === 'left' ? left - haloD + 4 : right + 4;
    els.push({ kind: 'line', role: 'ladder', x1: lx, y1: yInsideStd, x2: lx + haloD - 8, y2: yInsideStd });
    els.push({ kind: 'line', role: 'ladder', x1: lx, y1: yOutsideStd, x2: lx + haloD - 8, y2: yOutsideStd });
  } else if (isInternal || ofRole(comps, 'ladder').length) {
    // through-lift: ladder comes up through a hatch — drawn with the hatches
  }

  for (const h of ofRole(comps, 'ladder-hatch')) {
    const end = h.position.end ?? 'left';
    const x = end === 'left' ? left + 4 : right - opening - 4;
    const y = yOutsideStd - row * 0.65;
    els.push({ kind: 'rect', role: 'hatch', x, y, w: opening, h: row * 0.45 });
    els.push({ kind: 'label', role: 'label', x: x + opening / 2, y: y + row * 0.28, text: `Hatch L${h.position.lift ?? ''}`, anchor: 'middle' });
  }

  // if internal with no hatch drawn yet, still mark the ground ladder
  if (isInternal && ofRole(comps, 'ladder-hatch').length === 0) {
    const end = ofRole(comps, 'ladder')[0]?.position.end ?? 'left';
    const x = end === 'left' ? left + 4 : right - opening - 4;
    els.push({ kind: 'rect', role: 'hatch', x, y: yOutsideStd - row * 0.65, w: opening, h: row * 0.45 });
  }

  // bay lengths along the outside
  let xRun = 0;
  for (let i = 0; i < g.bays.length; i++) {
    const a = X(xRun), b = X(xRun + g.bays[i] / U);
    dim(els, a, yOutsideStd, b, yOutsideStd, fmtLen(g.bays[i], unit), hasFrontHalo ? haloD + 16 : 18, 'h');
    xRun += g.bays[i] / U;
  }

  // overall width of the scaffold (rows + inside boards)
  dim(els, right, yInsideBoard, right, yOutsideStd, fmtLen(g.platformWidthMm, unit), 18, 'v');

  const counts: SketchCounts = {
    standardPosts: els.filter((e) => e.role === 'standard' && e.kind === 'circle').length,
    lifts: g.levelsMm.length - 1,
    bays: g.bays.length,
    ladders: ofRole(comps, 'ladder').length,
    gates: ofRole(comps, 'ladder-gate').length,
    hatches: ofRole(comps, 'ladder-hatch').length,
    ties: ofRole(comps, 'tie').length,
    swayBraces: ofRole(comps, 'sway-brace').length,
    ledgerBraces: bracePairs.size,
  };

  void yFront;
  return {
    id: 'plan',
    title: 'Plan (looking down)',
    viewBox: { x: 0, y: 0, w: padL + L + padR, h: Math.max(padT + depth + padB, yOutsideStd + padB + 8) },
    elements: els,
    counts,
  };
}

export function buildSketches(result: CalcResult, opts: SketchOpts = {}): Sketches {
  if (!result.ok || !result.geometry) throw new Error('Cannot sketch a failed calculation');
  const unit = opts.unit ?? 'ft';
  return {
    elevation: buildElevation(result, unit),
    plan: buildPlan(result, unit, opts.insideGapMm),
  };
}

/** Engine counts the sketches are expected to match. */
export function engineSketchCounts(result: CalcResult): { elevation: SketchCounts; plan: SketchCounts } {
  const g = result.geometry as Geometry;
  const comps = result.components;
  const outside = uniqueColumns(comps, 'outside');
  const all = uniqueColumns(comps);
  const bracePairs = new Set(ofRole(comps, 'ledger-brace').map((c) => c.position.pair)).size;
  const common = {
    lifts: g.levelsMm.length - 1,
    bays: g.bays.length,
    ladders: ofRole(comps, 'ladder').length,
    gates: ofRole(comps, 'ladder-gate').length,
    hatches: ofRole(comps, 'ladder-hatch').length,
    ties: ofRole(comps, 'tie').length,
    swayBraces: ofRole(comps, 'sway-brace').length,
    ledgerBraces: ofRole(comps, 'ledger-brace').length,
  };
  return {
    elevation: { ...common, standardPosts: outside, ledgerBraces: ofRole(comps, 'ledger-brace').length },
    plan: { ...common, standardPosts: all, ledgerBraces: bracePairs },
  };
}
