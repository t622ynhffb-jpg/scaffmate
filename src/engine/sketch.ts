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

/** Gap to the building: millimetres when the job is in metres, inches when the job is in feet. Never metres or feet — a 225mm gap must not become "0.23m". */
export function fmtGap(mm: number, unit: SketchUnit): string {
  if (unit === 'ft') return `${Math.round((mm / 25.4) * 1000) / 1000}in`;
  return `${Math.round(mm * 10) / 10}mm`;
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

/** A small X mark, used for a ledger brace (one component = two lines). */
function ledgerBraceX(els: SketchEl[], cx: number, cy: number, sizeX: number, sizeY = sizeX) {
  els.push({ kind: 'line', role: 'ledger-brace', x1: cx - sizeX, y1: cy - sizeY, x2: cx + sizeX, y2: cy + sizeY });
  els.push({ kind: 'line', role: 'ledger-brace', x1: cx + sizeX, y1: cy - sizeY, x2: cx - sizeX, y2: cy + sizeY });
}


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
  const comps = r.components.filter((c) => !c.position.hopUp);
  const highMm = g.fullHeightRequiredMm + (comps.some((c) => c.role === 'halo-rail') ? 180 : 50);
  const highM = highMm / 1000;
  const runM = g.runLengthMm / 1000;
  // Uniform scale so a 1-in-4 ladder looks like 1 in 4, height around 260px, width swipeable.
  const scale = Math.max(24, Math.min(48, 280 / Math.max(highM, 1)));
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
  // The ground label sits on the side away from a stop-end ground ladder (its foot and sole board are out past that end).
  const groundStopEnd = comps.find((c) => c.role === 'ladder' && /Ground to/.test(c.reason) && c.position.access === 'stop-end');
  if (groundStopEnd?.position.end === 'left') els.push({ kind: 'label', role: 'label', x: right + 8, y: Y(0) + 9, text: 'Ground', anchor: 'start' });
  else els.push({ kind: 'label', role: 'label', x: left - 8, y: Y(0) + 9, text: 'Ground', anchor: 'end' });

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
  // Ladder access comes from the engine (position.access), never from the wording of a note.
  const frontGateAt = (lift: number) => comps.some((c) => c.role === 'ladder-gate' && c.position.lift === lift && c.position.access === 'front');
  const stopEndAt = (lift: number) => comps.some((c) => c.role === 'ladder-gate' && c.position.lift === lift && c.position.access === 'stop-end');
  const landingLift = comps.find((c) => c.role === 'ladder' && /Ground to/.test(c.reason))?.position.lift
    ?? comps.find((c) => c.role === 'ladder-gate' || (c.role === 'ladder' && c.position.lift))?.position.lift
    ?? g.boardedLifts[0];
  const gateEnd = (lift: number) =>
    (comps.find((c) => c.role === 'ladder-gate' && c.position.lift === lift)?.position.end
      ?? comps.find((c) => c.role === 'ladder' && c.position.lift === lift)?.position.end
      ?? 'left') as 'left' | 'right';

  const railH = Z(P.handrailAllowanceMm);
  const mainOff = railH;
  const midOff = railH / 2;
  const toeH = Z(150);

  const gapX0 = (end: 'left' | 'right') => (end === 'left' ? left + opening : left);
  const gapX1 = (end: 'left' | 'right') => (end === 'left' ? right : right - opening);

  for (const lift of g.boardedLifts) {
    const z = levels[lift];
    const open = frontGateAt(lift);
    const end = gateEnd(lift);
    const x0 = open ? gapX0(end) : left;
    const x1 = open ? gapX1(end) : right;
    // yellow boarded deck planks (full run — the opening is in the guardrail, not the boards)
    for (const off of [5, 1, -3]) {
      els.push({ kind: 'line', role: 'platform', x1: left, y1: Y(z) - off, x2: right, y2: Y(z) - off });
    }
    for (const x of pairX) {
      els.push({ kind: 'circle', role: 'transom', cx: x, cy: Y(z), r: 2.5 });
    }
    const leftBusy = (open && end === 'left')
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

  // Internal ledger-brace markers, copied from the old Replit side elevation:
  // a thin dotted yellow vertical 5px to the right of each braced standard,
  // spanning the lifts that pair is braced on (kicker/base to the top lift
  // when every lift has a brace). Counts still come from the engine.
  const MARKER_OFF = 5;
  const bracesByPair = new Map<number, Component[]>();
  for (const b of ofRole(comps, 'ledger-brace')) {
    const pair = b.position.pair;
    if (!pair || pair < 1 || pair > pairX.length) continue;
    const list = bracesByPair.get(pair) ?? [];
    list.push(b);
    bracesByPair.set(pair, list);
  }
  for (const [pair, list] of bracesByPair) {
    const x = pairX[pair - 1] + MARKER_OFF;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const b of list) {
      const lift = b.position.lift ?? 1;
      z0 = Math.min(z0, levels[lift - 1] ?? 0);
      z1 = Math.max(z1, levels[lift] ?? 0);
    }
    els.push({ kind: 'line', role: 'ledger-brace', x1: x, y1: Y(z0), x2: x, y2: Y(z1) });
  }

  const ladders = ofRole(comps, 'ladder');
  const groundLadders = ladders.filter((c) => /Ground to/.test(c.reason));
  const upperLadders = ladders.filter((c) => !/Ground to/.test(c.reason));
  const along = Z(P.ladderProjectionMm);

  // Opening, halo and gate on the FACE of the front elevation, at every lift that has a front gate.
  const drawnHalo = new Set<number>();
  for (const h of ofRole(comps, 'halo-rail')) {
    const lift = h.position.lift ?? landingLift;
    if (drawnHalo.has(lift) || !frontGateAt(lift)) continue;
    drawnHalo.add(lift);
    const end = h.position.end ?? gateEnd(lift);
    const z = levels[lift];
    const x0 = end === 'left' ? left : right - opening;
    const x1 = end === 'left' ? left + opening : right;
    els.push({ kind: 'polyline', role: 'halo', points: [[x0, Y(z + midOff)], [x0, Y(z + mainOff + 6)], [x1, Y(z + mainOff + 6)], [x1, Y(z + midOff)]] });
    els.push({ kind: 'label', role: 'label', x: (x0 + x1) / 2, y: Y(z + mainOff + 14), text: 'Halo', anchor: 'middle' });
  }
  for (const g0 of ofRole(comps, 'ladder-gate')) {
    const lift = g0.position.lift ?? landingLift;
    if (!frontGateAt(lift)) continue;
    const end = g0.position.end ?? gateEnd(lift);
    const z = levels[lift];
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

  for (const lad of groundLadders) drawGroundOnJob(lad, stopEndAt(lad.position.lift ?? landingLift));
  for (const lad of upperLadders) drawUpperOnJob(lad, stopEndAt(lad.position.lift ?? 2));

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
  for (const g0 of ofRole(comps, 'ladder-gate')) {
    const lift = g0.position.lift ?? landingLift;
    const end = g0.position.end ?? gateEnd(lift);
    const z = levels[lift];
    const where = frontGateAt(lift) ? `front, ${end} end` : `${end} stop end`;
    tagBox(Y(z + midOff), 'G', `Ladder gate · ${where}`);
  }
  for (const h of ofRole(comps, 'ladder-hatch')) {
    const z = levels[h.position.lift ?? 1];
    tagBox(Y(z + midOff), 'H', 'Ladder hatch · through lift');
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
    viewBox: { x: 0, y: 0, w: padL + runM * scale + padTag + 16, h: baseY + padB },
    elements: els,
    counts,
    summaries: liftSummaries(g, unit),
  };
}

function buildPlan(r: CalcResult, unit: SketchUnit, insideGapMm?: number): SketchView {
  const g = r.geometry as Geometry;
  const comps = r.components.filter((c) => !c.position.hopUp);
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

  const hasFrontHalo = comps.some((c) => c.role === 'ladder-gate' && c.position.access === 'front' && (c.position.lift ?? 1) === (ofRole(comps, 'ladder').find((l) => /Ground to/.test(l.reason))?.position.lift ?? g.boardedLifts[0] ?? 1));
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
    if (gap > 0) dim(els, right + 8, yWall, right + 8, yInsideBoard, `Gap ${fmtGap(insideGapMm!, unit)}`, 14, 'v');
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

  // Ledger braces in plan: an X between the inside and outside standards at each
  // braced pair (all lifts at that pair coincide when looking down). Count still
  // equals the engine total so it matches the gear list.
  const bracePairs = new Set(ofRole(comps, 'ledger-brace').map((c) => c.position.pair));
  for (const pair of bracePairs) {
    if (!pair) continue;
    const x = pairX[pair - 1];
    if (x === undefined) continue;
    const halfY = Math.max(6, Math.abs(yOutsideStd - yInsideStd) / 2);
    ledgerBraceX(els, x, (yOutsideStd + yInsideStd) / 2, 6, halfY);
  }

  // The plan shows the ground ladder, in the access position the engine used for it.
  const groundLad0 = ofRole(comps, 'ladder').find((c) => /Ground to/.test(c.reason)) ?? ofRole(comps, 'ladder')[0];
  const groundAccess = groundLad0?.position.access;
  const hasFrontOpening = groundAccess === 'front';
  const groundEnd = (groundLad0?.position.end ?? 'left') as 'left' | 'right';
  const stopEndLadder = groundAccess === 'stop-end';
  const isInternal = groundAccess === 'internal';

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
    const yMid = (yInsideStd + yOutsideStd) / 2;
    els.push({ kind: 'line', role: 'ladder', x1: lx, y1: yMid - 6, x2: lx + haloD - 8, y2: yMid - 6 });
    els.push({ kind: 'line', role: 'ladder', x1: lx, y1: yMid + 6, x2: lx + haloD - 8, y2: yMid + 6 });
    for (let k = 1; k < 4; k++) els.push({ kind: 'line', role: 'ladder', x1: lx + (k * (haloD - 8)) / 4, y1: yMid - 6, x2: lx + (k * (haloD - 8)) / 4, y2: yMid + 6 });
    // the gate sits on the stop end itself, between the end standards
    const gxEnd = groundEnd === 'left' ? left : right;
    els.push({ kind: 'line', role: 'gate', x1: gxEnd, y1: yInsideStd, x2: gxEnd + (groundEnd === 'left' ? -9 : 9), y2: yInsideStd + 9 });
    els.push({ kind: 'label', role: 'label', x: groundEnd === 'left' ? 4 : right + 4, y: yOutsideStd + 22, text: 'Stop-end ladder', anchor: 'start' });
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
    ledgerBraces: ofRole(comps, 'ledger-brace').length,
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
  const comps = result.components.filter((c) => !c.position.hopUp);
  const outside = uniqueColumns(comps, 'outside');
  const all = uniqueColumns(comps);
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
    elevation: { ...common, standardPosts: outside },
    plan: { ...common, standardPosts: all },
  };
}
