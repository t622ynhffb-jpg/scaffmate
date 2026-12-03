/**
 * Scaffmate calculation engine: loading bay (tube and fitting tower).
 *
 * Built from PUBLIC TG20:21 material only (rules-research/loading-bay.md). Not a TG20 compliance
 * claim. Owner t101: with or without beams, 8 or 10 boards wide. What the public material does
 * not give (beams, ties, façade and plan bracing, supplementary couplers, access, the gate,
 * maximum height) is flagged as not calculated and nothing is counted for it. No number is invented.
 */
import { buildGearList } from './gearlist';
import { DEFAULTS, RULE_BY_ID, type Params } from './rulebook';
import { EPS_MM, ftToMm, selectRun, shortestStock, totalMm } from './stock';
import type {
  CalcResult, Component, ComponentRole, Flag, LoadingBayGeometry, LoadingBayInput, Position,
} from './types';

const fmtM = (mm: number) => `${(mm / 1000).toFixed(2)}m`;
const fmtFt = (ft: number) => `${ft}ft`;
const fmtRun = (pieces: number[]) => pieces.map(fmtFt).join(' + ');

/** Rows and bays across the width, and bays along the length, for a loading bay. */
export function loadingBayPlan(
  input: { lengthMm?: number; boardsWide: 8 | 10; beams: 'with' | 'without'; bays?: number },
  P: Params = DEFAULTS,
) {
  const boardsAcross = P.loadingBayBoardsAcross[input.boardsWide] ?? [];
  const baysAlong = input.beams === 'without' ? P.loadingBayBaysWithoutBeams : (input.bays ?? 0);
  const spanX = (input.lengthMm ?? 0) - 2 * P.standardSetInMm;
  const eachXMm = baysAlong > 0 && spanX > 0 ? spanX / baysAlong : 0;
  const baysY = boardsAcross.map((n) => n * P.boardWidthMm + P.rowSpacingClearanceMm);
  const widthMm = baysY.reduce((a, c) => a + c, 0) + 2 * P.standardSetInMm;
  return { boardsAcross, baysAlong, eachXMm, baysY, widthMm };
}

export function validateLoadingBay(input: LoadingBayInput, P: Params = DEFAULTS): string[] {
  const e: string[] = [];
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  if (!num(input.lengthMm) || input.lengthMm < 1000) e.push('Length must be at least 1m.');
  if (num(input.lengthMm) && input.lengthMm > 200000) e.push('Length over 200m is not supported.');
  if (input.boardsWide !== 8 && input.boardsWide !== 10) e.push('Choose 8 or 10 boards wide.');
  if (input.beams !== 'with' && input.beams !== 'without') e.push('Choose with beams or without beams.');
  if (input.beams === 'with' && (!Number.isInteger(input.bays) || (input.bays as number) < 1 || (input.bays as number) > 60))
    e.push('With beams: enter the number of bays along the length (a whole number, 1 to 60).');
  if (input.beams === 'without' && num(input.lengthMm)) {
    const each = (input.lengthMm - 2 * P.standardSetInMm) / P.loadingBayBaysWithoutBeams;
    if (each > P.loadingBayMaxBayWithoutBeamsMm + EPS_MM)
      e.push(`Without beams the tower is ${P.loadingBayBaysWithoutBeams} bays of at most ${fmtM(P.loadingBayMaxBayWithoutBeamsMm)}: the length can be at most ${fmtM(P.loadingBayBaysWithoutBeams * P.loadingBayMaxBayWithoutBeamsMm + 2 * P.standardSetInMm)}. Use with beams for a longer bay.`);
  }
  if (!Number.isInteger(input.lifts) || input.lifts < 1) e.push('Number of lifts must be a whole number, 1 or more.');
  if (Number.isInteger(input.lifts) && input.lifts > 20) e.push('More than 20 lifts is not supported.');
  if (input.platformLift !== undefined && (!Number.isInteger(input.platformLift) || input.platformLift < 1 || (Number.isInteger(input.lifts) && input.platformLift > input.lifts)))
    e.push('The loading platform must be on a lift that exists.');
  if (input.liftHeightsMm?.some((h) => h !== undefined && h !== null && (!num(h) || h < 500 || h > 4000)))
    e.push('Each lift height must be between 0.5m and 4m.');
  if (input.kickerHeightMm !== undefined && (!num(input.kickerHeightMm) || input.kickerHeightMm < 0 || input.kickerHeightMm > 1000))
    e.push('Foot lift height must be between 0 and 1m.');
  return e;
}

interface RunPiece { id: string; ft: number; start: number; end: number }

export function calculateLoadingBay(input: LoadingBayInput, overrides: Partial<Params> = {}): CalcResult {
  const P: Params = { ...DEFAULTS, ...overrides };
  const errors = validateLoadingBay(input, P);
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
  const plan = loadingBayPlan(input, P);
  const nx = plan.baysAlong;
  const ny = plan.baysY.length;
  const W = plan.widthMm;
  const xs: number[] = [P.standardSetInMm];
  for (let i = 0; i < nx; i++) xs.push(xs[i] + plan.eachXMm);
  const ys: number[] = [P.standardSetInMm];
  for (let j = 0; j < ny; j++) ys.push(ys[j] + plan.baysY[j]);
  const baysX = Array.from({ length: nx }, () => plan.eachXMm);
  const baysY = plan.baysY;

  // ---- Lift levels: the foot lift is always counted (LB4) --------------------------
  const kicker = input.kickerHeightMm ?? P.kickerHeightMm;
  const liftHeights = Array.from({ length: input.lifts }, (_, i) => input.liftHeightsMm?.[i] || P.liftHeightMm);
  const levels = [kicker];
  for (const h of liftHeights) levels.push(levels[levels.length - 1] + h);
  const top = input.lifts;
  const platformLift = input.platformLift ?? top;
  const perimeterReq = Math.max(levels[platformLift] + P.handrailAllowanceMm, levels[top] + P.topLiftConnectionMm);
  const interiorReq = levels[top] + P.topLiftConnectionMm;
  const boardRows = input.boardsWide;
  const boardedLifts = [platformLift];

  const geometry: LoadingBayGeometry = {
    lengthMm: L, widthMm: W, boardsWide: input.boardsWide, beams: input.beams, baysX, baysY, boardsAcross: plan.boardsAcross,
    xs, ys, standards: (nx + 1) * (ny + 1), levelsMm: levels, liftHeightsMm: liftHeights, kickerHeightMm: kicker,
    platformLift, boardRows, topRailMm: perimeterReq,
  };

  // ---- Flags: rules that always apply ---------------------------------------------
  flag({ level: 'info', ruleId: 'LB1-width-bays',
    message: `${input.boardsWide} boards wide: ${ny} bays across the width of ${plan.boardsAcross.join(' + ')} boards (${baysY.map(fmtM).join(' + ')} between standards, ${fmtM(W)} overall). Maximum load ${P.loadingBayMaxLoadKnM2} kN/m².` });
  flag({ level: 'info', ruleId: 'LB1-width-bays',
    message: `The distance between standards is boards × ${P.boardWidthMm}mm + ${P.rowSpacingClearanceMm}mm clearance (the same clearance as an Independent): an assumption, TG20 does not give the row spacing. Check it.` });
  if (input.beams === 'without') {
    flag({ level: 'info', ruleId: 'LB3-without-beams',
      message: `Without beams: ${nx} bays of ${fmtM(plan.eachXMm)} along the length (TG20: four bays of at most ${fmtM(P.loadingBayMaxBayWithoutBeamsMm)}). Standards staggered, class B couplers tight against each other, maximum load signs displayed.` });
    flag({ level: 'unsupported', ruleId: 'LB3-without-beams',
      message: 'Supplementary couplers (above the puncheon, below the standard at each connection): TG20 does not say how many, so none are counted.' });
  } else {
    flag({ level: 'info', ruleId: 'LB2-with-beams',
      message: `With beams: ${nx} bay${nx === 1 ? '' : 's'} of ${fmtM(plan.eachXMm)} along the length, as entered. The bay length is not checked: it comes from the TG20 compliance check.` });
    flag({ level: 'unsupported', ruleId: 'LB2-with-beams',
      message: 'Beams: the beam type, length and fittings, and any double standards, come from the compliance check or the beam maker, not the public material. None are counted.' });
  }
  flag({ level: 'info', ruleId: 'LB4-foot-lift', message: `Foot lift of ${fmtM(kicker)} always counted; double sole boards under every base plate.` });
  flag({ level: 'info', ruleId: 'LB5-transoms',
    message: `Structural transoms at every intersection, every lift. Board-bearing transoms at most ${P.loadingBayBoardTransomMaxMm}mm apart on the loading platform (lift ${platformLift}).` });
  flag({ level: 'info', ruleId: 'LB8-platform',
    message: `Loading platform: lift ${platformLift}, ${boardRows} boards wide. Other lifts have ledgers, structural transoms and ledger braces only. The tower itself is not clad.` });
  flag({ level: 'info', ruleId: 'LB6-bracing',
    message: `Ledger bracing at every frame (${nx + 1} frames), every bay across the width, every lift above the foot lift.` });
  flag({ level: 'unsupported', ruleId: 'LB7-not-calculated',
    message: 'Façade bracing and plan bracing directly below the loading platform: TG20 says they are needed but the public material does not give where the diagonals go, so none are counted.' });
  flag({ level: 'unsupported', ruleId: 'LB7-not-calculated',
    message: 'Ties: the tower is tied through the main scaffold at the end standards, at alternate lifts as a minimum (more depending on height). The public material does not settle the count, so no ties are counted.' });
  flag({ level: 'unsupported', ruleId: 'LB7-not-calculated',
    message: 'Access, the loading gate and the maximum safe height are not in the public material and are not calculated. A complex loading bay needs a design.' });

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
          ruleId: 'LB1-width-bays',
          reason: fts.length === 1
            ? `${label} at grid ${i + 1},${j + 1}: needs ${fmtM(req)} (${perimeter ? `loading platform lift ${platformLift} at ${fmtM(levels[platformLift])} + ${fmtM(P.handrailAllowanceMm)} for guardrails, or the top lift + ${P.topLiftConnectionMm}mm, whichever is higher` : `top lift at ${fmtM(levels[top])} + ${P.topLiftConnectionMm}mm connection`}); shortest stock tube that reaches is ${fmtFt(ft)}.`
            : `${label} at grid ${i + 1},${j + 1}: needs ${fmtM(req)}, more than one tube, so joints are staggered: ${k === 0 ? 'starter' : `extension ${k}`} ${fmtFt(ft)} (${fmtRun(fts)} = ${fmtM(totalMm(fts))}).` });
        pieces.push({ id, z0: z, z1: z + ftToMm(ft) });
        z += ftToMm(ft);
      });
      for (let k = 1; k < pieces.length; k++)
        fit(P.standardJoint, [pieces[k - 1].id, pieces[k].id], 'S6-standard-joint',
          `Joint in ${label.toLowerCase()} at grid ${i + 1},${j + 1}, ${fmtM(pieces[k].z0)} above base.`, { xMm: xs[i], yMm: ys[j], zMm: pieces[k].z0 });
      standardPieces[i][j] = pieces;
      add({ kind: 'equipment', role: 'base-plate', position: { xMm: xs[i], yMm: ys[j] }, ruleId: 'K1-base', reason: `Under the standard at grid ${i + 1},${j + 1}.` });
      for (let sb = 1; sb <= P.loadingBaySoleBoardsPerPlate; sb++)
        add({ kind: 'equipment', role: 'sole-board', position: { xMm: xs[i], yMm: ys[j] }, ruleId: 'LB4-foot-lift', reason: `Double sole boards under the base plate at grid ${i + 1},${j + 1} (${sb} of ${P.loadingBaySoleBoardsPerPlate}).` });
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

  // ---- Ledgers and structural transoms, every lift including the foot lift -----------
  const ledgers: Record<number, RunPiece[][]> = {};
  const transoms: Record<number, RunPiece[][]> = {};
  for (let lift = 0; lift <= input.lifts; lift++) {
    const z = levels[lift];
    ledgers[lift] = [];
    transoms[lift] = [];
    for (let j = 0; j <= ny; j++) {
      const pieces = layRun({ role: 'ledger', ruleId: 'LB5-transoms', lift, need: L, reverse: (lift + j) % 2 === 1, z,
        label: `${liftName(lift)} ledger on grid line ${j + 1} (along the length)`, pos: (x) => ({ lift, xMm: x, yMm: ys[j], zMm: z }) });
      ledgers[lift][j] = pieces;
      for (let i = 0; i <= nx; i++)
        fit('double', [pieceAt(pieces, xs[i]), standardAt(i, j, z)], 'LB5-transoms',
          `${liftName(lift)} ledger (grid line ${j + 1}) to standard at grid ${i + 1},${j + 1}.`, { lift, xMm: xs[i], yMm: ys[j], zMm: z });
    }
    for (let i = 0; i <= nx; i++) {
      const pieces = layRun({ role: 'structural-transom', ruleId: 'LB5-transoms', lift, need: W, reverse: (lift + i) % 2 === 1, z,
        label: `${liftName(lift)} structural transom on grid line ${i + 1} (across the width)`, pos: (y) => ({ lift, xMm: xs[i], yMm: y, zMm: z }) });
      transoms[lift][i] = pieces;
      for (let j = 0; j <= ny; j++)
        fit('double', [pieceAt(pieces, ys[j]), standardAt(i, j, z)], 'LB5-transoms',
          `${liftName(lift)} structural transom (grid line ${i + 1}) to standard at grid ${i + 1},${j + 1}.`, { lift, xMm: xs[i], yMm: ys[j], zMm: z });
    }
  }

  // ---- Ledger bracing: every frame, every bay across, every lift above the foot lift ---
  const boardedBrace = P.boardedBraceFittings;
  const unboardedBrace = P.unboardedBraceFittings;
  for (let lift = 1; lift <= input.lifts; lift++) {
    const h = levels[lift] - levels[lift - 1];
    const touchesPlatform = lift === platformLift || lift - 1 === platformLift;
    const fittings = touchesPlatform ? boardedBrace : unboardedBrace;
    for (let i = 0; i <= nx; i++) {
      for (let j = 0; j < ny; j++) {
        const req = Math.hypot(baysY[j], h) + 2 * P.braceEndAllowanceMm;
        const ft = shortestStock(req, tubeStock);
        if (ft === undefined) {
          flag({ level: 'warning', ruleId: 'LB6-bracing', message: `Lift ${lift} ledger brace needs ${fmtM(req)}, longer than any stock tube. Not counted.` });
          continue;
        }
        const id = add({ kind: 'tube', role: 'ledger-brace', stockFt: ft, lengthMm: ftToMm(ft), requiredMm: req,
          position: { lift, pair: i + 1, xMm: xs[i], yMm: ys[j], zMm: levels[lift - 1] }, ruleId: 'LB6-bracing',
          reason: `Ledger brace at frame ${i + 1}, bay ${j + 1} across (${plan.boardsAcross[j]} boards), lift ${lift}: diagonal ${fmtM(Math.hypot(baysY[j], h))} + ${P.braceEndAllowanceMm}mm each end → ${fmtFt(ft)}.` });
        const ends = [
          { f: fittings.lower, z: levels[lift - 1], row: j, lvl: lift - 1, which: 'lower' },
          { f: fittings.upper, z: levels[lift], row: j + 1, lvl: lift, which: 'upper' },
        ];
        for (const e of ends) {
          const target = e.f === 'double' ? pieceAt(transoms[e.lvl][i], ys[e.row]) : standardAt(i, e.row, e.z);
          fit(e.f, [id, target], 'BR2-ledger-brace-fittings',
            `Ledger brace at frame ${i + 1}, bay ${j + 1}, lift ${lift}: ${e.f} at the ${e.which} end${e.f === 'double' ? ', to the structural transom' : ', to the standard'}.`,
            { lift, pair: i + 1, yMm: ys[e.row], zMm: e.z });
        }
      }
    }
  }

  // ---- Loading platform: board-bearing transoms (<= 300mm) and platform boards -------
  const boardSel = selectRun(L, boardStock, { maxOverrunMm: P.maxTubeOverrunMm, preference: 'even' });
  if (!boardSel.withinLimit)
    flag({ level: 'warning', ruleId: 'B3-board-selection',
      message: `Boards: no stock combination fits ${fmtM(L)} within ${P.maxTubeOverrunMm}mm; ${fmtRun(boardSel.pieces)} overruns by ${Math.round(boardSel.overrunMm)}mm.` });
  const segments: { ft: number; start: number; end: number }[] = [];
  { let x = 0; for (const ft of boardSel.pieces) { segments.push({ ft, start: x, end: x + ftToMm(ft) }); x += ftToMm(ft); } }
  const supportsFor = (ft: number) => {
    const clear = ftToMm(ft) - 2 * P.boardOverhangMm;
    return Math.max(1, Math.ceil((clear - EPS_MM) / P.loadingBayBoardTransomMaxMm)) + 1;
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
      const pieces = layRun({ role: 'board-transom', ruleId: 'LB5-transoms', lift, need: W, reverse: idx % 2 === 1, z,
        label: `Lift ${lift} board-bearing transom ${idx + 1}`, pos: (y) => ({ lift, xMm: x, yMm: y, zMm: z }) });
      for (let jj = 0; jj <= ny; jj++)
        fit('wrap', [pieceAt(pieces, ys[jj]), pieceAt(ledgers[lift][jj], x)], 'LB5-transoms',
          `Lift ${lift} board-bearing transom ${idx + 1} to the ledger on grid line ${jj + 1} (${fmtFt(seg.ft)} board: ${supportsFor(seg.ft)} supports at most ${P.loadingBayBoardTransomMaxMm}mm apart${atJoint ? ', second support at the butt joint' : ''}).`,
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
    flag({ level: 'info', ruleId: 'B2-butt-joints', message: `Boards ${fmtRun(boardSel.pieces)}: each board end at a butt joint has its own board-bearing transom.` });

  // ---- Guardrails and toe boards round the perimeter of every guarded lift --------------
  type Side = { name: string; length: number; axis: 'x' | 'y'; at: number; stds: { off: number; i: number; j: number }[] };
  const sides: Side[] = [
    { name: 'front', length: L, axis: 'x', at: 0, stds: xs.map((x, i) => ({ off: x, i, j: 0 })) },
    { name: 'back', length: L, axis: 'x', at: ny, stds: xs.map((x, i) => ({ off: x, i, j: ny })) },
    { name: 'left end', length: W, axis: 'y', at: 0, stds: ys.map((y, j) => ({ off: y, i: 0, j })) },
    { name: 'right end', length: W, axis: 'y', at: nx, stds: ys.map((y, j) => ({ off: y, i: nx, j })) },
  ];
  for (const lift of [platformLift]) {
    const z = levels[lift];
    const zRail = z + P.handrailAllowanceMm / 2;
    sides.forEach((side, s) => {
      const longSide = side.axis === 'x';
      const rails: Partial<Record<'main' | 'intermediate', RunPiece[]>> = {};
      for (const kind of ['main', 'intermediate'] as const) {
        const role: ComponentRole = longSide ? (kind === 'main' ? 'handrail' : 'intermediate-handrail') : (kind === 'main' ? 'stop-end-handrail' : 'stop-end-intermediate-handrail');
        const pieces = layRun({ role, ruleId: 'LB8-platform', lift, need: side.length, reverse: (lift + s) % 2 === 1, z,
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
          position: { lift, ...(longSide ? { xMm: x, yMm: ys[side.at] } : { xMm: xs[side.at], yMm: x }) }, ruleId: 'LB8-platform',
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
  flag({ level: 'info', ruleId: 'LB8-platform',
    message: `Guardrails (main and intermediate) and toe boards on all four sides of the loading platform (lift ${platformLift}), a double at each standard; droppers where toe boards butt away from a standard. The loading gate is not counted: the front guardrail is a full run.` });

  // ---- Extras ----------------------------------------------------------------------------
  for (const x of input.extras ?? [])
    if (x.qty > 0) add({ kind: 'equipment', role: 'extra', name: x.name, qty: 1, position: {}, ruleId: 'X1-extras', reason: `${x.name}: ticked by the user.` });

  const rulesUsed = [...new Set(components.map((c) => c.ruleId).concat(flags.map((f) => f.ruleId).filter(Boolean) as string[]))];
  for (const id of rulesUsed) if (!RULE_BY_ID[id]) throw new Error(`Unknown rule id ${id}`);
  const gearList = buildGearList(components);
  return { ok: true, errors: [], loadingBay: geometry, components, gearList, flags, rulesUsed };
}
