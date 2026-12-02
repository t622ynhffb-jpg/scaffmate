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
  | 'inside-rail' | 'platform' | 'stop-end' | 'dimension' | 'label' | 'title' | 'disclaimer'
  | 'transom' | 'span' | 'tag' | 'lift-label';

export type SketchEl =
  | { kind: 'line'; role: SketchRole; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'polyline'; role: SketchRole; points: [number, number][] }
  | { kind: 'polygon'; role: SketchRole; points: [number, number][] }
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
  summaries: string[];
}

export interface Sketches {
  elevation: SketchView;
  plan: SketchView;
}

const P = DEFAULTS;
const ofRole = (comps: Component[], role: string) => comps.filter((c) => c.role === role);

export function fmtLen(mm: number, unit: SketchUnit): string {
  if (unit === 'ft') return `${(mm / 304.8).toFixed(1)}ft`;
  return `${(mm / 1000).toFixed(2)}m`;
}

export function liftSummaries(g: Geometry, unit: SketchUnit): string[] {
  return g.liftHeightsMm.map((rise, i) => {
    const lift = i + 1;
    const boarded = g.boardedLifts.includes(lift);
    return `Lift ${lift}: +${fmtLen(rise, unit)} → ${fmtLen(g.levelsMm[lift], unit)} overall · ${boarded ? 'boarded' : 'unboarded'}`;
  });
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

const LADDER_RAD = (P.ladderAngleDeg * Math.PI) / 180; // 75° ≈ 1 out : 4 up

/** Horizontal run (same units as the rise) for a vertical rise at the rulebook ladder angle. */
function runForRise(rise: number) {
  return rise / Math.tan(LADDER_RAD);
}

function pastLanding(footX: number, footZ: number, landX: number, landZ: number, along: number) {
  const dx = landX - footX, dz = landZ - footZ;
  const len = Math.hypot(dx, dz) || 1;
  return { x: landX + (dx / len) * along, z: landZ + (dz / len) * along };
}

/** Two stiles and rungs on a slope. x,z are already in SVG units; Y flips z-up to y-down if needed. */
function drawAngledLadder(els: SketchEl[], Y: (z: number) => number, footX: number, footZ: number, topX: number, topZ: number, width = 7) {
  const dx = topX - footX, dz = topZ - footZ;
  const len = Math.hypot(dx, dz) || 1;
  const nx = (-dz / len) * (width / 2);
  const nz = (dx / len) * (width / 2);
  els.push({ kind: 'line', role: 'ladder', x1: footX + nx, y1: Y(footZ + nz), x2: topX + nx, y2: Y(topZ + nz) });
  els.push({ kind: 'line', role: 'ladder', x1: footX - nx, y1: Y(footZ - nz), x2: topX - nx, y2: Y(topZ - nz) });
  for (let d = 10; d < len - 6; d += 10) {
    const x = footX + (dx / len) * d;
    const z = footZ + (dz / len) * d;
    els.push({ kind: 'line', role: 'ladder', x1: x + nx, y1: Y(z + nz), x2: x - nx, y2: Y(z - nz) });
  }
}

function drawLadderSole(els: SketchEl[], Y: (z: number) => number, footX: number, footZ: number) {
  els.push({ kind: 'rect', role: 'sole-board', x: footX - 10, y: Y(footZ), w: 20, h: 4 });
  els.push({ kind: 'label', role: 'label', x: footX, y: Y(footZ) + 14, text: 'Sole board', anchor: 'middle' });
}

function accessEnd(c: Component): 'left' | 'right' {
  return (c.position.end ?? 'left') as 'left' | 'right';
}

function buildElevation(r: CalcResult, unit: SketchUnit): SketchView {
  const g = r.geometry as Geometry;
  const comps = r.components;
  const highMm = g.fullHeightRequiredMm + (comps.some((c) => c.role === 'halo-rail') ? 180 : 50);
  const highM = highMm / 1000;
  const runM = g.runLengthMm / 1000;
  // Uniform scale so a 1-in-4 ladder looks like 1 in 4, height around 260px, width swipeable.
  const scale = Math.max(24, Math.min(40, 260 / Math.max(highM, 1)));
  const sx = scale / 1000; // SVG units per mm (uniform)
  const padL = 72, padTag = 168, padT = 30, padB = 90;
  const baseY = padT + highM * scale;
  const els: SketchEl[] = [];

  const X = (mm: number) => padL + mm * sx;
  const Z = (mm: number) => mm * sx; // z-up in SVG units (same scale)
  const Y = (z: number) => baseY - z; // z already in SVG units
  const left = X(0);
  const right = X(g.runLengthMm);
  const pairX = g.pairX.map((x) => X(x));
  const levels = g.levelsMm.map((mm) => Z(mm));
  const Lsvg = right - left;
  const Hsvg = Z(highMm);

  els.push({ kind: 'line', role: 'ground', x1: left - 10, y1: Y(0), x2: right + 10, y2: Y(0) });
  els.push({ kind: 'label', role: 'label', x: left - 8, y: Y(0) + 9, text: 'Ground', anchor: 'end' });

  for (let i = 0; i < pairX.length; i++) {
    const x = pairX[i];
    els.push({ kind: 'line', role: 'standard', x1: x, y1: Y(0), x2: x, y2: Y(Hsvg) });
    // trapezoid base plate, old-app style
    els.push({
      kind: 'polygon',
      role: 'base-plate',
      points: [[x - 6, Y(0) + 2], [x + 6, Y(0) + 2], [x + 4, Y(0) + 6], [x - 4, Y(0) + 6]],
    });
  }

  // ledgers (kicker and each lift) along the outside
  for (let lift = 0; lift <= g.levelsMm.length - 1; lift++) {
    if (!comps.some((c) => (c.role === 'ledger' || c.role === 'boxed-handrail') && c.position.lift === lift && c.position.row === 'outside')) continue;
    const role: SketchRole = lift === 0 && comps.some((c) => c.role === 'boxed-handrail') ? 'boxed-handrail' : 'ledger';
    els.push({ kind: 'line', role, x1: left, y1: Y(levels[lift]), x2: right, y2: Y(levels[lift]) });
  }
  if (g.kickerHeightMm > 0 && levels[0] > 0) {
    const kickerX = pairX[1] ?? (left + right) / 2;
    els.push({ kind: 'label', role: 'label', x: kickerX + 6, y: Y(levels[0]) - 5, text: `Kicker · ${fmtLen(g.kickerHeightMm, unit)}`, anchor: 'start' });
  }

  const opening = Z(P.ladderOpeningFt * 304.8);
  const hasFrontOpening = comps.some((c) => c.role === 'ladder-gate') && comps.some((c) => c.role === 'halo-rail' && /front/.test(c.position.note ?? ''));
  const landingLift = comps.find((c) => c.role === 'ladder-gate' || (c.role === 'ladder' && c.position.lift))?.position.lift ?? g.boardedLifts[0];
  const groundEnd = (comps.find((c) => c.role === 'ladder')?.position.end ?? 'left') as 'left' | 'right';

  const railH = Z(P.handrailAllowanceMm);
  const mainOff = railH;
  const midOff = railH / 2;
  const toeH = Z(150);

  const gapX0 = (end: 'left' | 'right') => (end === 'left' ? left + opening : left);
  const gapX1 = (end: 'left' | 'right') => (end === 'left' ? right : right - opening);

  for (const lift of g.boardedLifts) {
    const z = levels[lift];
    const isLanding = lift === landingLift && hasFrontOpening;
    const x0 = isLanding ? gapX0(groundEnd) : left;
    const x1 = isLanding ? gapX1(groundEnd) : right;
    // yellow boarded deck planks (full run — the opening is in the guardrail, not the boards)
    for (const off of [5, 1, -3]) {
      els.push({ kind: 'line', role: 'platform', x1: left, y1: Y(z) - off, x2: right, y2: Y(z) - off });
    }
    for (const x of pairX) {
      els.push({ kind: 'circle', role: 'transom', cx: x, cy: Y(z), r: 2.5 });
    }
    const leftBusy = (isLanding && groundEnd === 'left')
      || comps.some((c) => (c.role === 'ladder' || c.role === 'ladder-hatch' || c.role === 'ladder-gate') && c.position.lift === lift && (c.position.end ?? 'left') === 'left');
    els.push({ kind: 'label', role: 'lift-label', x: leftBusy ? left + opening + 10 : left + 5, y: Y(z) - 9, text: `Lift ${lift}`, anchor: 'start' });
    if (comps.some((c) => c.role === 'handrail' && c.position.lift === lift))
      els.push({ kind: 'line', role: 'handrail', x1: x0, y1: Y(z + mainOff), x2: x1, y2: Y(z + mainOff) });
    if (comps.some((c) => c.role === 'intermediate-handrail' && c.position.lift === lift))
      els.push({ kind: 'line', role: 'intermediate-handrail', x1: x0, y1: Y(z + midOff), x2: x1, y2: Y(z + midOff) });
    if (comps.some((c) => c.role === 'toe-board' && c.position.lift === lift))
      els.push({ kind: 'line', role: 'toe-board', x1: x0, y1: Y(z + toeH), x2: x1, y2: Y(z + toeH) });
  }
  // unboarded lifts: single outside guardrail, full run (no gate on an unboarded lift)
  for (let lift = 1; lift <= g.levelsMm.length - 1; lift++) {
    if (g.boardedLifts.includes(lift)) continue;
    els.push({ kind: 'label', role: 'lift-label', x: left + 5, y: Y(levels[lift]) - 9, text: `Lift ${lift}`, anchor: 'start' });
    if (!comps.some((c) => c.role === 'handrail' && c.position.lift === lift && c.ruleId === 'H1b-single-guardrail')) continue;
    const z = levels[lift];
    els.push({ kind: 'line', role: 'handrail', x1: left, y1: Y(z + midOff), x2: right, y2: Y(z + midOff) });
  }

  // façade (sway) braces from engine components — drawn dashed yellow via CSS
  for (const b of ofRole(comps, 'sway-brace')) {
    const lift = b.position.lift!;
    const bayI = g.pairX.findIndex((x) => Math.abs(x - (b.position.xMm ?? 0)) < 1);
    const i0 = bayI >= 0 ? bayI : 0;
    const rising = lift % 2 === 1;
    const xa = X(g.pairX[rising ? i0 : i0 + 1] ?? 0);
    const xb = X(g.pairX[rising ? i0 + 1 : i0] ?? g.runLengthMm);
    els.push({ kind: 'line', role: 'sway-brace', x1: xa, y1: Y(levels[lift - 1]), x2: xb, y2: Y(levels[lift]) });
  }

  const ladders = ofRole(comps, 'ladder');
  const isInternal = ladders.length > 0 && !comps.some((c) => c.role === 'halo-rail') && !comps.some((c) => c.role === 'ladder-gate');
  const stopEndLadder = comps.some((c) => c.role === 'halo-rail' && /across the stop end|stop end/.test(c.reason ?? ''))
    || (comps.some((c) => c.role === 'halo-rail') && !hasFrontOpening);
  const groundLadders = ladders.filter((c) => /Ground to/.test(c.reason));
  const upperLadders = ladders.filter((c) => /through the hatch/.test(c.reason));
  const haloD = Z(P.haloDepthMm);
  const along = Z(P.ladderProjectionMm);

  // Opening, halo and gate on the FACE of the front elevation.
  if (ofRole(comps, 'halo-rail').length && hasFrontOpening) {
    const end = ofRole(comps, 'halo-rail')[0].position.end ?? groundEnd;
    const z = levels[ofRole(comps, 'halo-rail')[0].position.lift ?? landingLift];
    const x0 = end === 'left' ? left : right - opening;
    const x1 = end === 'left' ? left + opening : right;
    els.push({ kind: 'polyline', role: 'halo', points: [[x0, Y(z + midOff)], [x0, Y(z + mainOff + 6)], [x1, Y(z + mainOff + 6)], [x1, Y(z + midOff)]] });
    els.push({ kind: 'label', role: 'label', x: (x0 + x1) / 2, y: Y(z + mainOff + 14), text: 'Halo', anchor: 'middle' });
  }
  if (ofRole(comps, 'ladder-gate').length && hasFrontOpening) {
    const end = ofRole(comps, 'ladder-gate')[0].position.end ?? groundEnd;
    const z = levels[ofRole(comps, 'ladder-gate')[0].position.lift ?? landingLift];
    const x = end === 'left' ? left + opening : right - opening;
    const swing = end === 'left' ? 10 : -10;
    els.push({ kind: 'line', role: 'gate', x1: x, y1: Y(z), x2: x, y2: Y(z + mainOff) });
    els.push({ kind: 'line', role: 'gate', x1: x, y1: Y(z + midOff), x2: x + swing, y2: Y(z + midOff - 6) });
    els.push({ kind: 'label', role: 'label', x: x + swing * 0.7, y: Y(z + midOff + 11), text: 'Gate', anchor: 'middle' });
  }

  // Ladders ON the job, at the access bay, angled at 1 in 4.
  // Stop-end ground ladders lean out from the end in this plane.
  // Front / internal ground ladders sit in the end bay, foot on a sole board, leaning toward the opening.
  const drawGroundOnJob = (lad: Component, outFromEnd: boolean) => {
    const end = accessEnd(lad);
    const landZ = levels[lad.position.lift ?? landingLift];
    const run = runForRise(landZ);
    const landX = end === 'left' ? left + 8 : right - 8;
    const footX = outFromEnd
      ? (end === 'left' ? landX - run : landX + run)
      : (end === 'left' ? landX + run : landX - run);
    const top = pastLanding(footX, 0, landX, landZ, along);
    drawLadderSole(els, Y, footX, 0);
    drawAngledLadder(els, Y, footX, 0, top.x, top.z);
  };
  const drawUpperOnJob = (lad: Component, outFromEnd: boolean) => {
    const end = accessEnd(lad);
    const to = lad.position.lift ?? 2;
    const footZ = levels[to - 1] + midOff;
    const landZ = levels[to];
    const run = runForRise(landZ - footZ);
    const landX = end === 'left' ? left + 8 : right - 8;
    const footX = outFromEnd
      ? (end === 'left' ? landX - run : landX + run)
      : (end === 'left' ? landX + run : landX - run);
    const top = pastLanding(footX, footZ, landX, landZ, along);
    drawAngledLadder(els, Y, footX, footZ, top.x, top.z, 6);
  };

  if (stopEndLadder && !hasFrontOpening) {
    for (const lad of groundLadders) drawGroundOnJob(lad, true);
    for (const lad of upperLadders) drawUpperOnJob(lad, true);
  } else if (hasFrontOpening || isInternal || ladders.length) {
    for (const lad of groundLadders) drawGroundOnJob(lad, false);
    for (const lad of upperLadders) drawUpperOnJob(lad, false);
  }

  // Hatches on the platform at their real end / lift
  for (const h of ofRole(comps, 'ladder-hatch')) {
    const end = h.position.end ?? 'left';
    const z = levels[h.position.lift ?? 1];
    const x = end === 'left' ? left + 4 : right - opening - 4;
    els.push({ kind: 'rect', role: 'hatch', x, y: Y(z + Z(80)), w: opening - 2, h: 8 });
    els.push({ kind: 'label', role: 'label', x: x + (opening - 2) / 2, y: Y(z + Z(80)) - 3, text: 'Hatch', anchor: 'middle' });
  }

  // Side tags [G] / [H] next to the relevant lift
  const tagX = right + 16;
  const tagBox = (yMid: number, letter: string, caption: string) => {
    els.push({ kind: 'rect', role: 'tag', x: tagX, y: yMid - 9, w: 16, h: 16 });
    els.push({ kind: 'label', role: 'tag', x: tagX + 8, y: yMid + 3, text: letter, anchor: 'middle' });
    els.push({ kind: 'label', role: 'tag', x: tagX + 20, y: yMid + 3, text: caption, anchor: 'start' });
  };
  if (ofRole(comps, 'ladder-gate').length) {
    const g0 = ofRole(comps, 'ladder-gate')[0];
    const end = g0.position.end ?? groundEnd;
    const z = levels[g0.position.lift ?? landingLift];
    const where = hasFrontOpening ? 'front' : end;
    tagBox(Y(z + midOff), 'G', `Ladder gate · ${where}`);
  }
  for (const h of ofRole(comps, 'ladder-hatch')) {
    const z = levels[h.position.lift ?? 1];
    tagBox(Y(z + midOff), 'H', 'Ladder hatch · through lift');
  }

  // Side-view inset: front ladder leans OUT from the face, which this elevation cannot show to scale.
  let insetRight = right + padTag;
  if ((hasFrontOpening || isInternal) && ladders.length) {
    const alongU = along;
    let inboard = 12;
    let outboard = 24;
    for (const lad of groundLadders) {
      const landZ = levels[lad.position.lift ?? landingLift];
      const run = runForRise(landZ);
      const top = pastLanding(run, 0, 0, landZ, alongU);
      inboard = Math.max(inboard, Math.max(0, -top.x) + 8);
      outboard = Math.max(outboard, run + 36);
    }
    for (const lad of upperLadders) {
      const to = lad.position.lift ?? 2;
      const footZ = levels[to - 1] + midOff;
      const landZ = levels[to];
      const run = runForRise(landZ - footZ);
      const top = pastLanding(0, footZ, -run, landZ, alongU);
      inboard = Math.max(inboard, Math.max(0, -top.x) + 8);
    }
    const faceX = right + padTag + 20 + inboard;
    const insetLeft = faceX - inboard;
    els.push({ kind: 'line', role: 'dimension', x1: right + padTag, y1: Y(Hsvg), x2: right + padTag, y2: Y(0) });
    els.push({ kind: 'label', role: 'title', x: insetLeft, y: 14, text: 'Ladder, side view', anchor: 'start' });
    els.push({ kind: 'label', role: 'disclaimer', x: insetLeft, y: 26, text: '1 in 4 (75°)', anchor: 'start' });
    els.push({ kind: 'line', role: 'ground', x1: insetLeft, y1: Y(0), x2: faceX + outboard, y2: Y(0) });
    els.push({ kind: 'line', role: 'standard', x1: faceX, y1: Y(0), x2: faceX, y2: Y(Hsvg) });
    for (let lift = 0; lift < levels.length; lift++)
      els.push({ kind: 'line', role: 'ledger', x1: faceX - 10, y1: Y(levels[lift]), x2: faceX + 10, y2: Y(levels[lift]) });

    for (const lad of groundLadders) {
      const landZ = levels[lad.position.lift ?? landingLift];
      const run = runForRise(landZ);
      const footX = faceX + run;
      const top = pastLanding(footX, 0, faceX, landZ, alongU);
      drawLadderSole(els, Y, footX, 0);
      drawAngledLadder(els, Y, footX, 0, top.x, top.z);
      els.push({ kind: 'rect', role: 'halo', x: faceX, y: Y(landZ + mainOff + 6), w: Math.max(haloD, 8), h: mainOff - midOff + 12 });
      els.push({ kind: 'label', role: 'label', x: faceX + haloD / 2, y: Y(landZ + mainOff + 14), text: 'Halo', anchor: 'middle' });
      if (ofRole(comps, 'ladder-gate').length) {
        els.push({ kind: 'line', role: 'gate', x1: faceX, y1: Y(landZ), x2: faceX + 8, y2: Y(landZ + midOff) });
        els.push({ kind: 'label', role: 'label', x: faceX + 14, y: Y(landZ + midOff / 2), text: 'Gate', anchor: 'start' });
      }
    }
    for (const lad of upperLadders) {
      const to = lad.position.lift ?? 2;
      const footZ = levels[to - 1] + midOff;
      const landZ = levels[to];
      const run = runForRise(landZ - footZ);
      const top = pastLanding(faceX, footZ, faceX - run, landZ, alongU);
      drawAngledLadder(els, Y, faceX, footZ, top.x, top.z, 6);
    }
    insetRight = faceX + outboard + 16;
  }

  for (const t of ofRole(comps, 'tie')) {
    const x = X(t.position.xMm ?? 0);
    const z = Z(t.position.zMm ?? g.levelsMm[t.position.lift ?? 1]);
    els.push({ kind: 'circle', role: 'tie', cx: x, cy: Y(z), r: 4 });
    els.push({ kind: 'line', role: 'tie', x1: x, y1: Y(z), x2: x, y2: Y(z) - 10 });
  }

  // Height ticks up the left: cumulative elevation at kicker and each lift
  if (levels[0] > 0) {
    els.push({ kind: 'line', role: 'dimension', x1: left - 16, y1: Y(levels[0]), x2: left, y2: Y(levels[0]) });
    els.push({ kind: 'label', role: 'dimension', x: left - 18, y: Y(levels[0]) + 3, text: fmtLen(g.kickerHeightMm, unit), anchor: 'end' });
  }
  for (let lift = 1; lift < levels.length; lift++) {
    els.push({ kind: 'line', role: 'dimension', x1: left - 16, y1: Y(levels[lift]), x2: left, y2: Y(levels[lift]) });
    els.push({ kind: 'label', role: 'dimension', x: left - 18, y: Y(levels[lift]) + 3, text: fmtLen(g.levelsMm[lift], unit), anchor: 'end' });
  }

  // Bay lengths + Bay N, then a yellow overall-span line
  let xRun = 0;
  for (let i = 0; i < g.bays.length; i++) {
    const a = X(xRun), b = X(xRun + g.bays[i]);
    const y = Y(0) + 18;
    els.push({ kind: 'line', role: 'dimension', x1: a, y1: y, x2: b, y2: y });
    els.push({ kind: 'line', role: 'dimension', x1: a, y1: y - 5, x2: a, y2: y + 5 });
    els.push({ kind: 'line', role: 'dimension', x1: b, y1: y - 5, x2: b, y2: y + 5 });
    els.push({ kind: 'label', role: 'dimension', x: (a + b) / 2, y: y + 16, text: fmtLen(g.bays[i], unit), anchor: 'middle' });
    els.push({ kind: 'label', role: 'dimension', x: (a + b) / 2, y: y + 28, text: `Bay ${i + 1}`, anchor: 'middle' });
    xRun += g.bays[i];
  }
  const spanY = Y(0) + 54;
  els.push({ kind: 'line', role: 'span', x1: left, y1: spanY, x2: right, y2: spanY });
  els.push({
    kind: 'label',
    role: 'lift-label',
    x: (left + right) / 2,
    y: spanY + 14,
    text: `${fmtLen(g.runLengthMm, unit)} · width ${fmtLen(g.platformWidthMm, unit)}`,
    anchor: 'middle',
  });

  const counts: SketchCounts = {
    standardPosts: els.filter((e) => e.role === 'standard' && e.kind === 'line' && e.x1 >= left - 0.5 && e.x1 <= right + 0.5).length,
    lifts: g.levelsMm.length - 1,
    bays: g.bays.length,
    ladders: ladders.length,
    gates: ofRole(comps, 'ladder-gate').length,
    hatches: ofRole(comps, 'ladder-hatch').length,
    ties: ofRole(comps, 'tie').length,
    swayBraces: els.filter((e) => e.role === 'sway-brace').length,
    ledgerBraces: ofRole(comps, 'ledger-brace').length,
  };

  void Lsvg;
  return {
    id: 'elevation',
    title: 'Front elevation (outside face)',
    viewBox: { x: 0, y: 0, w: Math.max(padL + runM * scale + 16, insetRight + 16), h: baseY + padB },
    elements: els,
    counts,
    summaries: liftSummaries(g, unit),
  };
}

function buildPlan(r: CalcResult, unit: SketchUnit, insideGapMm?: number): SketchView {
  const g = r.geometry as Geometry;
  const comps = r.components;
  const scale = 36; // px per metre, uniform
  const sx = scale / 1000;
  const L = g.runLengthMm * sx;
  const outsideW = (g.rowSpacingMm - P.rowSpacingClearanceMm) * sx;
  const insideW = (g.platformWidthMm - g.rowSpacingMm) * sx;
  const row = g.rowSpacingMm * sx;
  const gap = insideGapMm !== undefined ? insideGapMm * sx : 0;
  const showGap = insideGapMm !== undefined;
  const opening = P.ladderOpeningFt * 304.8 * sx;
  const haloD = P.haloDepthMm * sx;
  const padL = 50, padR = 96, padT = 40, padB = 80;

  const hasFrontHalo = comps.some((c) => c.role === 'halo-rail' && /front/.test(c.position.note ?? ''));
  const landingZForPad = g.levelsMm[(ofRole(comps, 'ladder').find((c) => /Ground to/.test(c.reason))?.position.lift) ?? g.boardedLifts[0] ?? 1] ?? g.levelsMm[1] ?? 0;
  const frontExtra = hasFrontHalo ? Math.max(haloD, runForRise(landingZForPad * sx)) + 28 : 16;
  const depth = (showGap ? gap : 10) + insideW + row + frontExtra;
  const els: SketchEl[] = [];
  const X = (mm: number) => padL + mm * sx;
  const yWall = padT;
  const yInsideBoard = yWall + (showGap ? gap : 8);
  const yInsideStd = yInsideBoard + insideW;
  const yOutsideStd = yInsideStd + row;
  const yFront = yOutsideStd + frontExtra;
  const left = X(0);
  const right = X(g.runLengthMm);
  const pairX = g.pairX.map((x) => X(x));

  if (showGap) {
    els.push({ kind: 'line', role: 'building', x1: left - 10, y1: yWall, x2: right + 10, y2: yWall });
    els.push({ kind: 'label', role: 'label', x: right + 8, y: yWall + 3, text: 'Building', anchor: 'start' });
    if (gap > 0) dim(els, right + 8, yWall, right + 8, yInsideBoard, `Gap ${fmtLen(insideGapMm!, unit)}`, 14, 'v');
  }

  if (insideW > 0) {
    els.push({ kind: 'rect', role: 'platform', x: left, y: yInsideBoard, w: L, h: insideW });
    els.push({ kind: 'label', role: 'label', x: X(g.runLengthMm / 2), y: yInsideBoard + insideW / 2 + 3, text: `Inside ${fmtLen(insideW / sx, unit)}`, anchor: 'middle' });
  }
  els.push({ kind: 'rect', role: 'platform', x: left, y: yInsideStd, w: L, h: row });
  els.push({ kind: 'label', role: 'label', x: X(g.runLengthMm / 2), y: yInsideStd + row / 2 + 3, text: `Outside ${fmtLen(outsideW / sx, unit)}  ·  ${fmtLen(g.rowSpacingMm, unit)} centres`, anchor: 'middle' });

  els.push({ kind: 'line', role: 'stop-end', x1: left, y1: yInsideBoard, x2: left, y2: yOutsideStd });
  els.push({ kind: 'line', role: 'stop-end', x1: right, y1: yInsideBoard, x2: right, y2: yOutsideStd });
  els.push({ kind: 'label', role: 'label', x: left, y: yInsideBoard - 4, text: 'Left', anchor: 'middle' });
  els.push({ kind: 'label', role: 'label', x: right, y: yInsideBoard - 4, text: 'Right', anchor: 'middle' });

  if (comps.some((c) => c.ruleId === 'H5-inside-guardrail' && (c.role === 'inside-handrail' || c.role === 'inside-intermediate-handrail'))) {
    const yRail = insideW > 0 ? yInsideBoard + 3 : yInsideStd - 3;
    els.push({ kind: 'line', role: 'inside-rail', x1: left, y1: yRail, x2: right, y2: yRail });
  }

  for (let i = 0; i < pairX.length; i++) {
    const x = pairX[i];
    els.push({ kind: 'circle', role: 'base-plate', cx: x, cy: yInsideStd, r: 5 });
    els.push({ kind: 'circle', role: 'standard', cx: x, cy: yInsideStd, r: 3 });
    els.push({ kind: 'circle', role: 'base-plate', cx: x, cy: yOutsideStd, r: 5 });
    els.push({ kind: 'circle', role: 'standard', cx: x, cy: yOutsideStd, r: 3 });
  }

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

  const groundLad = ofRole(comps, 'ladder').find((c) => /Ground to/.test(c.reason));
  const landingZ = g.levelsMm[groundLad?.position.lift ?? g.boardedLifts[0] ?? 1] ?? g.levelsMm[1];
  const groundRun = runForRise(landingZ * sx);
  if (hasFrontOpening) {
    const x0 = groundEnd === 'left' ? left : right - opening;
    const x1 = x0 + opening;
    const mid = (x0 + x1) / 2;
    const stile = 6;
    els.push({ kind: 'polyline', role: 'halo', points: [[x0 - 2, yOutsideStd], [x0 - 2, yOutsideStd + haloD], [x1 + 2, yOutsideStd + haloD], [x1 + 2, yOutsideStd]] });
    const footY = yOutsideStd + groundRun;
    els.push({ kind: 'line', role: 'ladder', x1: mid - stile, y1: yOutsideStd, x2: mid - stile, y2: footY });
    els.push({ kind: 'line', role: 'ladder', x1: mid + stile, y1: yOutsideStd, x2: mid + stile, y2: footY });
    for (let y = yOutsideStd + 8; y < footY - 4; y += 8)
      els.push({ kind: 'line', role: 'ladder', x1: mid - stile, y1: y, x2: mid + stile, y2: y });
    els.push({ kind: 'rect', role: 'sole-board', x: mid - 12, y: footY, w: 24, h: 5 });
    els.push({ kind: 'label', role: 'label', x: mid, y: footY + 14, text: 'Sole board', anchor: 'middle' });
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

  if (isInternal && ofRole(comps, 'ladder-hatch').length === 0) {
    const end = ofRole(comps, 'ladder')[0]?.position.end ?? 'left';
    const x = end === 'left' ? left + 4 : right - opening - 4;
    els.push({ kind: 'rect', role: 'hatch', x, y: yOutsideStd - row * 0.65, w: opening, h: row * 0.45 });
  }

  let xRun = 0;
  for (let i = 0; i < g.bays.length; i++) {
    const a = X(xRun), b = X(xRun + g.bays[i]);
    const yOff = hasFrontHalo ? frontExtra - 8 : 18;
    dim(els, a, yOutsideStd, b, yOutsideStd, fmtLen(g.bays[i], unit), yOff, 'h');
    els.push({ kind: 'label', role: 'dimension', x: (a + b) / 2, y: yOutsideStd + yOff + 24, text: `Bay ${i + 1}`, anchor: 'middle' });
    xRun += g.bays[i];
  }
  const spanY = yOutsideStd + (hasFrontHalo ? frontExtra + 28 : 48);
  els.push({ kind: 'line', role: 'span', x1: left, y1: spanY, x2: right, y2: spanY });
  els.push({ kind: 'label', role: 'lift-label', x: (left + right) / 2, y: spanY + 14, text: fmtLen(g.runLengthMm, unit), anchor: 'middle' });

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
  const planBottom = Math.max(spanY + 24, yOutsideStd + padB);
  return {
    id: 'plan',
    title: 'Plan (looking down)',
    viewBox: { x: 0, y: 0, w: padL + L + padR, h: Math.max(padT + depth + padB, planBottom) },
    elements: els,
    counts,
    summaries: [],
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
