/**
 * Scaffmate calculation engine: birdcage (tube and fitting).
 *
 * Built from PUBLIC TG20:21 material only (rules-research/birdcage.md). Not a TG20 compliance
 * claim. What the public material does not give (bracing pattern, tie spacing, butting detail,
 * maximum heights, free-standing ratio, access, outside limits, perimeter-lift boards) is
 * flagged as not calculated and nothing is counted for it. No number is invented.
 *
 * Same method as the Independent engine: every physical item is a Component with its rule,
 * fittings are components that record what they connect, and the gear list is a pure count.
 */
import { buildGearList } from './gearlist';
import { DEFAULTS, RULE_BY_ID, type Params } from './rulebook';
import { EPS_MM, ftToMm, selectRun, shortestStock, totalMm } from './stock';
import type {
  BirdcageGeometry, BirdcageInput, CalcResult, Component, ComponentRole, Duty, Flag, Position,
} from './types';

const fmtM = (mm: number) => `${(mm / 1000).toFixed(2)}m`;
const fmtFt = (ft: number) => `${ft}ft`;
const fmtRun = (pieces: number[]) => pieces.map(fmtFt).join(' + ');
const DUTY_NAME: Record<Duty, string> = { 'very-light': 'very light duty', light: 'light duty', general: 'general purpose', heavy: 'heavy duty' };

export interface BirdcageBayPlan {
  automaticMaxBayMm: number;
  maxBayMm: number;
  boardsPerBay: number;
  loadKnM2: number;
  countX: number;
  countY: number;
  eachXMm: number;
  eachYMm: number;
  reason: string;
}

/** Equal bays in both directions from the TG20 maximum for the duty. Never longer than the maximum (rounded up to a whole number of bays). */
export function birdcageBayPlan(
  input: { duty: Duty; lengthMm?: number; widthMm?: number; maxBayMm?: number },
  P: Params = DEFAULTS,
): BirdcageBayPlan {
  const automatic = P.birdcageMaxBayMm[input.duty];
  const maxBayMm = input.maxBayMm ?? automatic;
  const spanX = (input.lengthMm ?? 0) - 2 * P.standardSetInMm;
  const spanY = (input.widthMm ?? 0) - 2 * P.standardSetInMm;
  const count = (span: number) => (span > 0 ? Math.max(1, Math.ceil((span - EPS_MM) / maxBayMm)) : 0);
  const countX = count(spanX);
  const countY = count(spanY);
  const boards = P.birdcageBoardsPerBay[input.duty];
  const load = P.birdcageLoadKnM2[input.duty];
  const size = `${(automatic / 1000).toFixed(1)}m × ${(automatic / 1000).toFixed(1)}m`;
  return {
    automaticMaxBayMm: automatic,
    maxBayMm,
    boardsPerBay: boards,
    loadKnM2: load,
    countX,
    countY,
    eachXMm: countX ? spanX / countX : 0,
    eachYMm: countY ? spanY / countY : 0,
    reason: input.maxBayMm !== undefined && input.maxBayMm !== automatic
      ? `${(maxBayMm / 1000).toFixed(1)}m max bay: set by hand. TG20 birdcage maximum for ${DUTY_NAME[input.duty]} (${load} kN/m²) is ${size}.`
      : `${(maxBayMm / 1000).toFixed(1)}m max bay in both directions: ${DUTY_NAME[input.duty]} (${load} kN/m², TG20 birdcage maximum ${size}, ${boards} boards).`,
  };
}

export function validateBirdcage(input: BirdcageInput): string[] {
  const e: string[] = [];
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  if (!num(input.lengthMm) || input.lengthMm < 1000) e.push('Length must be at least 1m.');
  if (!num(input.widthMm) || input.widthMm < 1000) e.push('Width must be at least 1m.');
  if (num(input.lengthMm) && input.lengthMm > 200000) e.push('Length over 200m is not supported.');
  if (num(input.widthMm) && input.widthMm > 200000) e.push('Width over 200m is not supported.');
  if (!['very-light', 'light', 'general', 'heavy'].includes(input.duty)) e.push('Choose a duty.');
  if (!Number.isInteger(input.lifts) || input.lifts < 1) e.push('Number of lifts must be a whole number, 1 or more.');
  if (Number.isInteger(input.lifts) && input.lifts > 20) e.push('More than 20 lifts is not supported.');
  if (!['inside', 'outside'].includes(input.location)) e.push('Choose inside or outside.');
  if (!['freestanding', 'tied', 'butted'].includes(input.stabilityLength) || !['freestanding', 'tied', 'butted'].includes(input.stabilityWidth))
    e.push('Choose freestanding, tied or butted.');
  if (!['top', 'top-perimeter', 'full'].includes(input.boarding)) e.push('Choose which lifts are boarded.');
  if (input.boarding === 'top-perimeter') {
    if (Number.isInteger(input.lifts) && input.lifts < 2) e.push('Top lift plus a perimeter lift needs at least 2 lifts.');
    else if (input.perimeterLift !== undefined && (!Number.isInteger(input.perimeterLift) || input.perimeterLift < 1 || input.perimeterLift >= input.lifts))
      e.push('The perimeter lift must be a lift below the top lift.');
  }
  if (input.liftHeightsMm?.some((h) => h !== undefined && h !== null && (!num(h) || h < 500 || h > 4000)))
    e.push('Each lift height must be between 0.5m and 4m.');
  if (input.kickerWanted !== false && input.kickerHeightMm !== undefined && (!num(input.kickerHeightMm) || input.kickerHeightMm < 0 || input.kickerHeightMm > 1000))
    e.push('Foot lift height must be between 0 and 1m.');
  if (input.maxBayMm !== undefined && (!num(input.maxBayMm) || input.maxBayMm < 600 || input.maxBayMm > 3000))
    e.push('Maximum bay must be between 0.6m and 3m.');
  return e;
}

interface RunPiece { id: string; ft: number; start: number; end: number }

export function calculateBirdcage(input: BirdcageInput, overrides: Partial<Params> = {}): CalcResult {
  const P: Params = { ...DEFAULTS, ...overrides };
  const errors = validateBirdcage(input);
  const fail = (msgs: string[]): CalcResult => ({ ok: false, errors: msgs, components: [], gearList: [], flags: [], rulesUsed: [] });
  if (errors.length) return fail(errors);

  const components: Component[] = [];
  const flags: Flag[] = [];
  const counters: Record<string, number> = {};
  const add = (c: Omit<Component, 'id'>): string => {
    counters[c.role] = (counters[c.role] ?? 0) + 1;
    const id = `${c.role}-${counters[c.role]}`;
    components.push({ ...c, id });
    return id;
  };
  const flag = (f: Flag) => { if (!flags.some((x) => x.message === f.message)) flags.push(f); };
  const fit = (role: ComponentRole, connects: string[], ruleId: string, reason: string, position: Position) =>
    add({ kind: 'fitting', role, connects, ruleId, reason, position });
  const tubeStock = P.tubeStockFt;
  const boardStock = P.boardStockFt;

  // ---- Geometry -----------------------------------------------------------------
  const L = input.lengthMm;
  const W = input.widthMm;
  const bay = birdcageBayPlan(input, P);
  const nx = bay.countX;
  const ny = bay.countY;
  const xs: number[] = [P.standardSetInMm];
  for (let i = 0; i < nx; i++) xs.push(xs[i] + bay.eachXMm);
  const ys: number[] = [P.standardSetInMm];
  for (let j = 0; j < ny; j++) ys.push(ys[j] + bay.eachYMm);
  const baysX = Array.from({ length: nx }, () => bay.eachXMm);
  const baysY = Array.from({ length: ny }, () => bay.eachYMm);

  // ---- Lift levels --------------------------------------------------------------
  const footLift = input.lifts === 1 ? true : input.kickerWanted !== false;
  const kicker = footLift ? (input.kickerHeightMm ?? P.kickerHeightMm) : 0;
  const liftHeights = Array.from({ length: input.lifts }, (_, i) => input.liftHeightsMm?.[i] || P.liftHeightMm);
  const levels = [kicker];
  for (const h of liftHeights) levels.push(levels[levels.length - 1] + h);
  const top = input.lifts;

  // ---- Which lifts are boarded / guarded -----------------------------------------
  const perimeterLift = input.boarding === 'top-perimeter' ? (input.perimeterLift ?? input.lifts - 1) : undefined;
  const boardedLifts = input.boarding === 'full' ? Array.from({ length: input.lifts }, (_, i) => i + 1) : [top];
  const guardedLifts = [...new Set([...boardedLifts, ...(perimeterLift ? [perimeterLift] : [])])].sort((a, b) => a - b);

  const perimeterReq = levels[top] + P.handrailAllowanceMm; // the top lift is always boarded and guarded
  const interiorReq = levels[top] + P.topLiftConnectionMm;

  const spanY = W - 2 * P.standardSetInMm;
  const boardRows = Math.max(1, Math.ceil((spanY - EPS_MM) / P.boardWidthMm));

  const geometry: BirdcageGeometry = {
    lengthMm: L, widthMm: W, maxBayMm: bay.maxBayMm, baysX, baysY, xs, ys,
    standards: (nx + 1) * (ny + 1), levelsMm: levels, liftHeightsMm: liftHeights, kickerHeightMm: kicker, footLift,
    boardedLifts, guardedLifts, ...(perimeterLift ? { perimeterLift } : {}), boardRows, topRailMm: perimeterReq,
  };

  // ---- Flags: rules that always apply ---------------------------------------------
  flag({ level: 'info', ruleId: 'BC1-bays',
    message: `${nx} bay${nx === 1 ? '' : 's'} of ${fmtM(bay.eachXMm)} along the length and ${ny} bay${ny === 1 ? '' : 's'} of ${fmtM(bay.eachYMm)} across the width. ${bay.reason}` });
  if (input.duty === 'very-light')
    flag({ level: 'info', ruleId: 'BC1-bays', message: 'Very light duty has no birdcage class of its own: load class 1 (light, 0.75 kN/m²) bays are used.' });
  if (input.maxBayMm !== undefined && input.maxBayMm > bay.automaticMaxBayMm + EPS_MM)
    flag({ level: 'warning', ruleId: 'BC1-bays',
      message: `Maximum bay set by hand to ${fmtM(input.maxBayMm)}, longer than the TG20 birdcage maximum of ${fmtM(bay.automaticMaxBayMm)} for this duty. Check it.` });
  if (L > P.birdcageMaxPlanMm + EPS_MM || W > P.birdcageMaxPlanMm + EPS_MM)
    flag({ level: 'warning', ruleId: 'BC3-plan-limit',
      message: `Plan ${fmtM(L)} × ${fmtM(W)}: the public TG20 birdcage checker limits the plan to ${fmtM(P.birdcageMaxPlanMm)} in each direction. This needs a design.` });
  liftHeights.forEach((h, k) => {
    const limit = k === 0 ? P.birdcageFirstLiftMaxMm : P.birdcageLiftMaxMm;
    if (h > limit + EPS_MM)
      flag({ level: 'warning', ruleId: 'BC2-lifts',
        message: `Lift ${k + 1} is ${fmtM(h)}: TG20 birdcage lifts are up to ${fmtM(P.birdcageFirstLiftMaxMm)} for the first lift and ${fmtM(P.birdcageLiftMaxMm)} above it. This may need a design.` });
  });
  flag({ level: 'info', ruleId: 'BC4-foot-lift',
    message: input.lifts === 1
      ? `A single-lift birdcage needs a foot lift (TG20): a ${fmtM(kicker)} foot lift is included (the app treats the base lift as the foot lift).`
      : footLift ? `Foot lift (base lift) of ${fmtM(kicker)} included.` : 'No foot lift (allowed with two or more lifts).' });
  flag({ level: 'info', ruleId: 'BC5-ledgers-transoms',
    message: 'Ledgers and principal transoms are fixed with right-angle couplers (doubles), transoms below the ledgers. Board-support transoms sit on the ledgers on putlog couplers (wraps).' });

  // Boarding and loading
  if (input.boarding === 'top')
    flag({ level: 'info', ruleId: 'BC9-loading', message: `Top lift (lift ${top}) boarded. Loading: that lift can carry the full duty load; a second lift may carry 50% only if it is boarded too.` });
  else if (input.boarding === 'top-perimeter') {
    flag({ level: 'info', ruleId: 'BC9-loading',
      message: `Top lift (lift ${top}) fully boarded, plus perimeter boarding on lift ${perimeterLift}. Loading: one lift at the full duty load, plus either one perimeter lift or a second full lift at 50%.` });
    flag({ level: 'unsupported', ruleId: 'BC8-not-calculated',
      message: `Perimeter lift (lift ${perimeterLift}): the public TG20 material does not give the width or layout of perimeter boards, so its boards and board transoms are left out. Its ledgers, principal transoms, guardrails and toe boards are counted.` });
  } else
    flag({ level: 'warning', ruleId: 'BC9-loading',
      message: 'Fully boarded: every lift is boarded, but TG20 lets only one lift carry the full duty load, plus a second lift at 50%. Any other lift must carry no load.' });

  // Location and stability
  if (input.location === 'outside')
    flag({ level: 'warning', ruleId: 'BC10-location-stability',
      message: 'Outside birdcage: TG20 covers outside birdcages, but the public material does not publish their limits (wind, maximum height, ties, bracing). None of that is checked here: use the TG20 compliance sheet or a design.' });
  else
    flag({ level: 'info', ruleId: 'BC10-location-stability', message: 'Inside birdcage (not exposed to wind). The public TG20 checker only covers inside birdcages.' });
  const dirs: [string, string][] = [['along the length', input.stabilityLength], ['across the width', input.stabilityWidth]];
  for (const [name, st] of dirs) {
    if (st === 'freestanding')
      flag({ level: 'warning', ruleId: 'BC10-location-stability',
        message: `Freestanding ${name}: the maximum height and height-to-base limit are on the TG20 compliance sheet, not in the public material. Not checked.` });
    if (st === 'tied')
      flag({ level: 'unsupported', ruleId: 'BC10-location-stability',
        message: `Tied ${name}: tie positions and spacing are on the TG20 compliance sheet, not in the public material. No ties or tie tubes are calculated.` });
    if (st === 'butted')
      flag({ level: 'unsupported', ruleId: 'BC10-location-stability',
        message: `Butted ${name}: the butting detail is on the TG20 compliance sheet, not in the public material. Nothing is calculated for it.` });
  }
  flag({ level: 'unsupported', ruleId: 'BC8-not-calculated',
    message: 'Bracing: the birdcage bracing pattern comes from the TG20 compliance sheet or a design, not the public material. No braces, swivels or sway fittings are counted.' });
  flag({ level: 'unsupported', ruleId: 'BC8-not-calculated',
    message: 'Access: no ladders, hatches or landings are counted for a birdcage.' });
  flag({ level: 'unsupported', ruleId: 'BC8-not-calculated',
    message: 'Maximum height: TG20 gives it on the compliance sheet, not in the public material, so it is not checked.' });

  // ---- helpers ----------------------------------------------------------------------
  const liftName = (lift: number) => (lift === 0 ? 'Foot lift' : `Lift ${lift}`);

  const standardPieces: { id: string; z0: number; z1: number }[][][] = [];
  let anyJointed = false;
  // Standards, one at every grid point. Perimeter ones carry the guardrails (1.1m above the top lift).
  for (let i = 0; i <= nx; i++) {
    standardPieces[i] = [];
    for (let j = 0; j <= ny; j++) {
      const perimeter = i === 0 || i === nx || j === 0 || j === ny;
      const req = perimeter ? perimeterReq : interiorReq;
      const label = perimeter ? 'Perimeter standard' : 'Interior standard';
      const checker = (i + j) % 2 === 0;
      const single = shortestStock(req, tubeStock);
      let fts: number[];
      if (single !== undefined) fts = [single];
      else {
        anyJointed = true;
        const maxFt = Math.max(...tubeStock);
        const starter = checker ? P.staggerStarterFt.a : P.staggerStarterFt.b;
        fts = [starter];
        let reached = ftToMm(starter);
        while (req - reached > ftToMm(maxFt) + EPS_MM) { fts.push(maxFt); reached += ftToMm(maxFt); }
        fts.push(shortestStock(req - reached, tubeStock)!);
      }
      const pieces: { id: string; z0: number; z1: number }[] = [];
      let z = 0;
      fts.forEach((ft, k) => {
        const id = add({ kind: 'tube', role: 'standard', stockFt: ft, lengthMm: ftToMm(ft), requiredMm: req,
          position: { xMm: xs[i], yMm: ys[j], zMm: z, note: label },
          ruleId: 'BC1-bays',
          reason: fts.length === 1
            ? `${label} at grid ${i + 1},${j + 1}: needs ${fmtM(req)} (${perimeter ? `top lift at ${fmtM(levels[top])} + ${fmtM(P.handrailAllowanceMm)} for guardrails` : `top lift at ${fmtM(levels[top])} + ${P.topLiftConnectionMm}mm connection`}); shortest stock tube that reaches is ${fmtFt(ft)}.`
            : `${label} at grid ${i + 1},${j + 1}: needs ${fmtM(req)}, more than one tube, so joints are staggered: ${k === 0 ? 'starter' : `extension ${k}`} ${fmtFt(ft)} (${fmtRun(fts)} = ${fmtM(totalMm(fts))}).` });
        pieces.push({ id, z0: z, z1: z + ftToMm(ft) });
        z += ftToMm(ft);
      });
      for (let k = 1; k < pieces.length; k++)
        fit(P.standardJoint, [pieces[k - 1].id, pieces[k].id], 'S6-standard-joint',
          `Joint in ${label.toLowerCase()} at grid ${i + 1},${j + 1}, ${fmtM(pieces[k].z0)} above base.`, { xMm: xs[i], yMm: ys[j], zMm: pieces[k].z0 });
      standardPieces[i][j] = pieces;
      add({ kind: 'equipment', role: 'base-plate', position: { xMm: xs[i], yMm: ys[j] }, ruleId: 'K1-base', reason: `Under the standard at grid ${i + 1},${j + 1}.` });
      add({ kind: 'equipment', role: 'sole-board', position: { xMm: xs[i], yMm: ys[j] }, ruleId: 'K1-base', reason: `Under the base plate at grid ${i + 1},${j + 1}.` });
    }
  }
  if (anyJointed)
    flag({ level: 'info', ruleId: 'S5b-stagger-general',
      message: `Standards need joints (${fmtM(perimeterReq)} required at the perimeter). Starters alternate ${P.staggerStarterFt.a}ft/${P.staggerStarterFt.b}ft across the grid, then 21ft extensions and the shortest top tube.` });
  const standardAt = (i: number, j: number, z: number) => {
    const ps = standardPieces[i][j];
    return (ps.find((p) => z >= p.z0 - EPS_MM && z < p.z1 - EPS_MM) ?? ps[ps.length - 1]).id;
  };

  const layRun = (o: {
    role: ComponentRole; ruleId: string; lift: number; need: number; reverse: boolean; label: string; z: number;
    pos: (start: number) => Position; kind?: 'tube' | 'board';
  }): RunPiece[] => {
    const stock = o.kind === 'board' ? boardStock : tubeStock;
    const sel = selectRun(o.need, stock, { maxOverrunMm: P.maxTubeOverrunMm, preference: o.kind === 'board' ? 'even' : 'longest-first' });
    if (!sel.withinLimit)
      flag({ level: 'warning', ruleId: 'L7-tube-selection',
        message: `${o.label}: no stock combination fits ${fmtM(o.need)} within ${P.maxTubeOverrunMm}mm, so ${fmtRun(sel.pieces)} overruns by ${Math.round(sel.overrunMm)}mm.` });
    const order = o.reverse ? [...sel.pieces].reverse() : sel.pieces;
    const pieces: RunPiece[] = [];
    let x = 0;
    for (const ft of order) {
      const id = add({ kind: o.kind ?? 'tube', role: o.role, stockFt: ft, lengthMm: ftToMm(ft), requiredMm: o.need,
        position: o.pos(x), ruleId: o.ruleId,
        reason: `${o.label}: run of ${fmtM(o.need)} → ${fmtRun(sel.pieces)} (${fmtM(totalMm(sel.pieces))}); this piece ${fmtFt(ft)}.` });
      pieces.push({ id, ft, start: x, end: x + ftToMm(ft) });
      x += ftToMm(ft);
    }
    if ((o.kind ?? 'tube') === 'tube')
      for (let k = 1; k < pieces.length; k++)
        fit('sleeve', [pieces[k - 1].id, pieces[k].id], 'L6-tube-joints', `Joint in ${o.label.toLowerCase()} at ${fmtM(pieces[k].start)}.`, { ...o.pos(pieces[k].start), zMm: o.z });
    return pieces;
  };
  const pieceAt = (pieces: RunPiece[], x: number) =>
    (pieces.find((p) => x >= p.start - EPS_MM && x < p.end - EPS_MM) ?? pieces[pieces.length - 1]).id;

  // ---- Ledgers and principal transoms, every lift (and the foot lift) --------------
  const ledgers: Record<number, RunPiece[][]> = {};
  const startLift = footLift ? 0 : 1;
  for (let lift = startLift; lift <= input.lifts; lift++) {
    const z = levels[lift];
    ledgers[lift] = [];
    for (let j = 0; j <= ny; j++) {
      const pieces = layRun({ role: 'ledger', ruleId: 'BC5-ledgers-transoms', lift, need: L, reverse: (lift + j) % 2 === 1, z,
        label: `${liftName(lift)} ledger on grid line ${j + 1} (along the length)`, pos: (x) => ({ lift, xMm: x, yMm: ys[j], zMm: z }) });
      ledgers[lift][j] = pieces;
      for (let i = 0; i <= nx; i++)
        fit('double', [pieceAt(pieces, xs[i]), standardAt(i, j, z)], 'BC5-ledgers-transoms',
          `${liftName(lift)} ledger (grid line ${j + 1}) to standard at grid ${i + 1},${j + 1}.`, { lift, xMm: xs[i], yMm: ys[j], zMm: z });
    }
    for (let i = 0; i <= nx; i++) {
      const pieces = layRun({ role: 'structural-transom', ruleId: 'BC5-ledgers-transoms', lift, need: W, reverse: (lift + i) % 2 === 1, z,
        label: `${liftName(lift)} principal transom on grid line ${i + 1} (across the width)`, pos: (y) => ({ lift, xMm: xs[i], yMm: y, zMm: z }) });
      for (let j = 0; j <= ny; j++)
        fit('double', [pieceAt(pieces, ys[j]), standardAt(i, j, z)], 'BC5-ledgers-transoms',
          `${liftName(lift)} principal transom (grid line ${i + 1}) to standard at grid ${i + 1},${j + 1}.`, { lift, xMm: xs[i], yMm: ys[j], zMm: z });
    }
  }

  // ---- Boarded lifts: board-support transoms and platform boards ---------------------
  const boardSel = selectRun(L, boardStock, { maxOverrunMm: P.maxTubeOverrunMm, preference: 'even' });
  if (!boardSel.withinLimit)
    flag({ level: 'warning', ruleId: 'B3-board-selection',
      message: `Boards: no stock combination fits ${fmtM(L)} within ${P.maxTubeOverrunMm}mm; ${fmtRun(boardSel.pieces)} overruns by ${Math.round(boardSel.overrunMm)}mm.` });
  const segments: { ft: number; start: number; end: number }[] = [];
  { let x = 0; for (const ft of boardSel.pieces) { segments.push({ ft, start: x, end: x + ftToMm(ft) }); x += ftToMm(ft); } }
  const supportTarget = Math.min(P.boardSupportTargetMm[input.duty], P.boardSupportMaxMm[input.duty]);
  const supportsFor = (ft: number) => {
    const clear = ftToMm(ft) - 2 * P.boardOverhangMm;
    return Math.max(1, Math.ceil((clear - EPS_MM) / supportTarget)) + 1;
  };

  for (const lift of boardedLifts) {
    const z = levels[lift];
    const supports: { x: number; seg: number; j: number }[] = [];
    segments.forEach((seg, k) => {
      const n = supportsFor(seg.ft);
      const a = seg.start + P.boardOverhangMm;
      const b = seg.end - P.boardOverhangMm;
      for (let j = 0; j < n; j++) supports.push({ x: a + ((b - a) * j) / (n - 1), seg: k, j });
    });
    supports.forEach(({ x, seg: k, j }, idx) => {
      const seg = segments[k];
      const atJoint = k > 0 && j === 0;
      const pieces = layRun({ role: 'board-transom', ruleId: atJoint ? 'B2-butt-joints' : 'B1-board-support', lift, need: W, reverse: idx % 2 === 1, z,
        label: `Lift ${lift} board-support transom ${idx + 1}`, pos: (y) => ({ lift, xMm: x, yMm: y, zMm: z }) });
      for (let jj = 0; jj <= ny; jj++)
        fit('wrap', [pieceAt(pieces, ys[jj]), pieceAt(ledgers[lift][jj], x)], atJoint ? 'B2-butt-joints' : 'B1-board-support',
          `Lift ${lift} board-support transom ${idx + 1} to the ledger on grid line ${jj + 1} (${atJoint ? 'second support at the butt joint' : `${fmtFt(seg.ft)} board length needs ${supportsFor(seg.ft)} supports`}).`,
          { lift, xMm: x, yMm: ys[jj], zMm: z });
    });
    const shortDeck: { id: string; ft: number }[] = [];
    for (let row = 1; row <= boardRows; row++)
      segments.forEach((seg) => {
        const id = add({ kind: 'board', role: 'platform-board', stockFt: seg.ft, lengthMm: ftToMm(seg.ft), requiredMm: L,
          position: { lift, boardPos: row, xMm: seg.start }, ruleId: 'B4-platform-boards',
          reason: `Lift ${lift} board row ${row} of ${boardRows}: run of ${fmtM(L)} → ${fmtRun(boardSel.pieces)}.` });
        if (seg.ft < P.brcBoardsBelowFt) shortDeck.push({ id, ft: seg.ft });
      });
    for (let k = 0; k < shortDeck.length; k += P.boardsPerBrc) {
      const grp = shortDeck.slice(k, k + P.boardsPerBrc);
      fit('brc', grp.map((b) => b.id), 'B8-brc',
        `Lift ${lift}: one BRC per ${P.boardsPerBrc} boards shorter than ${P.brcBoardsBelowFt}ft (${shortDeck.length} on this lift).`, { lift });
    }
  }
  if (segments.length > 1)
    flag({ level: 'info', ruleId: 'B2-butt-joints',
      message: `Boards ${fmtRun(boardSel.pieces)}: each board end at a butt joint has its own support transom.` });
  flag({ level: 'info', ruleId: 'BC6-boarded-lifts',
    message: `Platform: ${boardRows} board row${boardRows === 1 ? '' : 's'} (${fmtM(spanY)} between the outer standards ÷ ${P.boardWidthMm}mm, rounded up) on ${boardedLifts.length === 1 ? `lift ${boardedLifts[0]}` : `lifts ${boardedLifts.join(', ')}`}. Lifts that are not boarded have ledgers and principal transoms only.` });

  // ---- Guardrails and toe boards round the perimeter of every guarded lift --------------
  type Side = { name: string; length: number; axis: 'x' | 'y'; at: number; stds: { off: number; i: number; j: number }[] };
  const sides: Side[] = [
    { name: 'front', length: L, axis: 'x', at: 0, stds: xs.map((x, i) => ({ off: x, i, j: 0 })) },
    { name: 'back', length: L, axis: 'x', at: ny, stds: xs.map((x, i) => ({ off: x, i, j: ny })) },
    { name: 'left end', length: W, axis: 'y', at: 0, stds: ys.map((y, j) => ({ off: y, i: 0, j })) },
    { name: 'right end', length: W, axis: 'y', at: nx, stds: ys.map((y, j) => ({ off: y, i: nx, j })) },
  ];
  for (const lift of guardedLifts) {
    const z = levels[lift];
    const zRail = z + P.handrailAllowanceMm / 2;
    sides.forEach((side, s) => {
      const longSide = side.axis === 'x';
      const rails: Partial<Record<'main' | 'intermediate', RunPiece[]>> = {};
      for (const kind of ['main', 'intermediate'] as const) {
        const role: ComponentRole = longSide ? (kind === 'main' ? 'handrail' : 'intermediate-handrail') : (kind === 'main' ? 'stop-end-handrail' : 'stop-end-intermediate-handrail');
        const pieces = layRun({ role, ruleId: 'BC7-perimeter-guardrails', lift, need: side.length, reverse: (lift + s) % 2 === 1, z,
          label: `Lift ${lift} ${side.name} ${kind} guardrail`,
          pos: (o) => ({ lift, ...(longSide ? { xMm: o, yMm: ys[side.at] } : { xMm: xs[side.at], yMm: o }), zMm: z }) });
        rails[kind] = pieces;
        for (const st of side.stds)
          fit('double', [pieceAt(pieces, st.off), standardAt(st.i, st.j, zRail)], 'H2-handrail-doubles',
            `Lift ${lift} ${side.name} ${kind} guardrail to the standard at grid ${st.i + 1},${st.j + 1}.`, { lift, xMm: xs[st.i], yMm: ys[st.j], zMm: zRail });
      }
      // toe board along the side, clips on every toe board, droppers where a board end is not at a standard
      const toeSel = selectRun(side.length, boardStock, { maxOverrunMm: P.maxTubeOverrunMm, preference: 'even' });
      if (!toeSel.withinLimit)
        flag({ level: 'warning', ruleId: 'B3-board-selection',
          message: `Lift ${lift} ${side.name} toe board: no stock combination fits ${fmtM(side.length)} within ${P.maxTubeOverrunMm}mm; ${fmtRun(toeSel.pieces)} overruns by ${Math.round(toeSel.overrunMm)}mm.` });
      const toeIds: { id: string; start: number; end: number }[] = [];
      let x = 0;
      for (const ft of toeSel.pieces) {
        const id = add({ kind: 'board', role: longSide ? 'toe-board' : 'stop-end-toe-board', stockFt: ft, lengthMm: ftToMm(ft), requiredMm: side.length,
          position: { lift, ...(longSide ? { xMm: x, yMm: ys[side.at] } : { xMm: xs[side.at], yMm: x }) }, ruleId: 'BC7-perimeter-guardrails',
          reason: `Lift ${lift} ${side.name} toe board: ${fmtM(side.length)} → ${fmtRun(toeSel.pieces)}.` });
        toeIds.push({ id, start: x, end: x + ftToMm(ft) });
        x += ftToMm(ft);
        for (let c = 0; c < P.clipsPerToeBoard; c++)
          fit('toe-board-clip', [id], 'B9-toe-board-clips', `Lift ${lift} ${side.name} toe board clip ${c + 1} of ${P.clipsPerToeBoard}.`, { lift });
      }
      for (let k = 1; k < toeIds.length; k++) {
        const jointAt = toeIds[k].start;
        if (side.stds.some((st) => Math.abs(st.off - jointAt) <= P.toeBoardEndAtStandardMm)) continue;
        const d = add({ kind: 'tube', role: 'dropper', stockFt: P.dropperTubeFt, lengthMm: ftToMm(P.dropperTubeFt), requiredMm: ftToMm(P.dropperTubeFt),
          position: { lift, ...(longSide ? { xMm: jointAt, yMm: ys[side.at] } : { xMm: xs[side.at], yMm: jointAt }) }, ruleId: 'H4-droppers',
          reason: `Lift ${lift} ${side.name}: dropper where two toe boards butt at ${fmtM(jointAt)} (not at a standard).` });
        fit('double', [d, pieceAt(rails.main!, jointAt)], 'H4-droppers', `Lift ${lift} ${side.name} dropper to the main guardrail.`, { lift });
        fit('double', [d, pieceAt(rails.intermediate!, jointAt)], 'H4-droppers', `Lift ${lift} ${side.name} dropper to the intermediate guardrail.`, { lift });
        fit('wrap', [d, toeIds[k - 1].id, toeIds[k].id], 'H4-droppers', `Lift ${lift} ${side.name} dropper to the toe boards.`, { lift });
      }
    });
  }
  flag({ level: 'info', ruleId: 'BC7-perimeter-guardrails',
    message: `Guardrails (main and intermediate) and toe boards on all four sides of ${guardedLifts.length === 1 ? `lift ${guardedLifts[0]}` : `lifts ${guardedLifts.join(', ')}`}, a double at each standard; droppers where toe boards butt away from a standard. Unboarded lifts get no guardrail.` });

  // ---- Extras ----------------------------------------------------------------------------
  for (const x of input.extras ?? [])
    if (x.qty > 0) add({ kind: 'equipment', role: 'extra', name: x.name, qty: 1, position: {}, ruleId: 'X1-extras', reason: `${x.name}: ticked by the user.` });

  const rulesUsed = [...new Set(components.map((c) => c.ruleId).concat(flags.map((f) => f.ruleId).filter(Boolean) as string[]))];
  for (const id of rulesUsed) if (!RULE_BY_ID[id]) throw new Error(`Unknown rule id ${id}`);
  const gearList = buildGearList(components);
  return { ok: true, errors: [], birdcage: geometry, components, gearList, flags, rulesUsed };
}
