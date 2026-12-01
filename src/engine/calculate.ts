/**
 * Scaffmate calculation engine: independent scaffold, straight run.
 *
 * Pipeline (spec §25):
 *   1 read job  2 geometry  3 bays & standard positions  4 lift levels  5 standards
 *   6 ledgers  7 structural transoms  8 board-support transoms  9 platform boards
 *   10 toe boards  11 handrails  12 bracing  13 access  14 fittings from connections
 *   15 additional equipment  16 aggregate (gearlist.ts)
 *
 * Every physical item is a Component with its own id, stock size, position and the rule
 * that produced it. Fittings are Components that record the ids they connect, so the
 * fitting count is a count of actual connections. The gear list is a pure count of components.
 */
import { DEFAULTS, RULE_BY_ID, type Params } from './rulebook';
import { EPS_MM, ftToMm, selectRun, shortestStock, totalMm } from './stock';
import type { CalcResult, Component, ComponentRole, Flag, Geometry, JobInput, Position } from './types';
import { buildGearList } from './gearlist';

const fmtM = (mm: number) => `${(mm / 1000).toFixed(2)}m`;
const fmtFt = (ft: number) => `${ft}ft`;
const fmtRun = (pieces: number[]) => pieces.map(fmtFt).join(' + ');

type Row = 'inside' | 'outside';

interface RunPiece {
  id: string;
  ft: number;
  start: number;
  end: number;
}

export function validate(input: JobInput): string[] {
  const e: string[] = [];
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  if (!num(input.lengthMm) || input.lengthMm < 1000) e.push('Length must be at least 1m.');
  if (num(input.lengthMm) && input.lengthMm > 200000) e.push('Length over 200m is not supported.');
  if (!['very-light', 'light', 'general', 'heavy'].includes(input.duty)) e.push('Choose a duty.');
  if (!Number.isInteger(input.lifts) || input.lifts < 1) e.push('Number of lifts must be a whole number, 1 or more.');
  if (Number.isInteger(input.lifts) && input.lifts > 20) e.push('More than 20 lifts is not supported.');
  if (!Array.isArray(input.boardedLifts) || input.boardedLifts.length === 0) e.push('Choose at least one boarded lift.');
  else if (input.boardedLifts.some((l) => !Number.isInteger(l) || l < 1 || l > input.lifts))
    e.push('Boarded lifts must be between 1 and the number of lifts.');
  if (!Number.isInteger(input.outsideBoards) || input.outsideBoards < 1 || input.outsideBoards > 8)
    e.push('Outside boards must be a whole number from 1 to 8.');
  if (!Number.isInteger(input.insideBoards) || input.insideBoards < 0 || input.insideBoards > 6)
    e.push('Inside boards must be a whole number from 0 to 6.');
  if (!['front-left', 'front-right', 'stop-end-left', 'stop-end-right', 'internal', 'none'].includes(input.ladder))
    e.push('Choose a ladder position.');
  if (input.liftHeightsMm?.some((h) => h !== undefined && h !== null && (!num(h) || h < 500 || h > 4000)))
    e.push('Each lift height must be between 0.5m and 4m.');
  if (input.kickerHeightMm !== undefined && (!num(input.kickerHeightMm) || input.kickerHeightMm < 0 || input.kickerHeightMm > 1000))
    e.push('Kicker height must be between 0 and 1m.');
  if (input.rowSpacingMm !== undefined && (!num(input.rowSpacingMm) || input.rowSpacingMm < 500 || input.rowSpacingMm > 2500))
    e.push('Width between standard rows must be between 0.5m and 2.5m.');
  if (input.maxBayMm !== undefined && (!num(input.maxBayMm) || input.maxBayMm < 600 || input.maxBayMm > 3000))
    e.push('Maximum bay length must be between 0.6m and 3m.');
  return e;
}

export function calculate(input: JobInput, overrides: Partial<Params> = {}): CalcResult {
  const P: Params = { ...DEFAULTS, ...overrides };
  const errors = validate(input);
  if (errors.length) return { ok: false, errors, components: [], gearList: [], flags: [], rulesUsed: [] };

  const components: Component[] = [];
  const flags: Flag[] = [];
  const counters: Record<string, number> = {};
  const add = (c: Omit<Component, 'id'>): string => {
    counters[c.role] = (counters[c.role] ?? 0) + 1;
    const id = `${c.role}-${counters[c.role]}`;
    components.push({ ...c, id });
    return id;
  };
  const flag = (f: Flag) => {
    if (!flags.some((x) => x.message === f.message)) flags.push(f);
  };
  const fit = (role: ComponentRole, connects: string[], ruleId: string, reason: string, position: Position) =>
    add({ kind: 'fitting', role, connects, ruleId, reason, position });
  const tubeStock = P.tubeStockFt;
  const boardStock = P.boardStockFt;

  // ---- 2. Geometry ---------------------------------------------------------
  const L = input.lengthMm;
  const nPos = input.outsideBoards + input.insideBoards;
  const rowSpacing = input.rowSpacingMm ?? input.outsideBoards * P.boardWidthMm + P.rowSpacingClearanceMm;
  const insideWidth = input.insideBoards * P.boardWidthMm;
  const platformWidth = rowSpacing + insideWidth;
  const transomRequired = P.transomProjectionMm + rowSpacing + insideWidth + P.transomProjectionMm;
  const span = L - 2 * P.standardSetInMm;
  const maxBay = input.maxBayMm ?? P.maxBayMm[input.duty];

  // ---- 3. Bays and standard positions -------------------------------------
  const nBays = Math.max(1, Math.ceil((span - EPS_MM) / maxBay));
  const bays: number[] = [];
  for (let i = 0; i < nBays - 1; i++) bays.push(maxBay);
  bays.push(span - maxBay * (nBays - 1));
  // A remainder bay shorter than 600mm is shared with the bay next to it (positions only; quantities unaffected).
  if (nBays > 1 && bays[nBays - 1] < 600) {
    const both = bays[nBays - 2] + bays[nBays - 1];
    bays[nBays - 2] = both / 2;
    bays[nBays - 1] = both / 2;
  }
  const pairX: number[] = [P.standardSetInMm];
  for (const b of bays) pairX.push(pairX[pairX.length - 1] + b);
  const nPairs = pairX.length;

  // ---- 4. Lift levels -------------------------------------------------------
  const kicker = input.kickerHeightMm ?? P.kickerHeightMm;
  const liftHeights = Array.from({ length: input.lifts }, (_, i) => input.liftHeightsMm?.[i] || P.liftHeightMm);
  const levels = [kicker];
  for (const h of liftHeights) levels.push(levels[levels.length - 1] + h);
  const boarded = [...new Set(input.boardedLifts)].sort((a, b) => a - b);
  const isBoarded = (lift: number) => boarded.includes(lift);
  const topBoarded = boarded[boarded.length - 1];
  const topLevel = levels[input.lifts];
  const fullReq = Math.max(levels[topBoarded] + P.handrailAllowanceMm, topLevel + P.topLiftConnectionMm);
  const intReq = Math.max(levels[topBoarded] + P.intermediateInsideProjectionMm, topLevel + P.topLiftConnectionMm);

  const geometry: Geometry = {
    runLengthMm: L,
    standardsSpanMm: span,
    maxBayMm: maxBay,
    bays,
    pairX,
    rowSpacingMm: rowSpacing,
    transomRequiredMm: transomRequired,
    platformWidthMm: platformWidth,
    kickerHeightMm: kicker,
    liftHeightsMm: liftHeights,
    levelsMm: levels,
    boardedLifts: boarded,
    highestBoardedLift: topBoarded,
    fullHeightRequiredMm: fullReq,
    intermediateInsideRequiredMm: intReq,
  };

  flag({ level: 'info', ruleId: 'G1-run-length', questionId: 'Q1',
    message: `Length ${fmtM(L)} is treated as the overall run (boards and ledgers end to end); end standards are set in ${P.standardSetInMm}mm.` });
  if (input.duty === 'general' && input.maxBayMm === undefined)
    flag({ level: 'info', ruleId: 'G2-bays', questionId: 'Q2',
      message: 'General purpose uses 2.0m maximum bays; earlier examples also used 1.8m. Change the maximum bay if you work to 1.8m.' });
  if (input.duty === 'heavy')
    flag({ level: 'warning', ruleId: 'B1-board-support', questionId: 'Q16',
      message: 'Heavy duty: board-support spacing is kept at about 1m (max 1.2m). Heavy-duty board spans may need to be closer; not yet taught.' });
  if (nBays > 1 && bays[nBays - 1] < maxBay - EPS_MM)
    flag({ level: 'info', ruleId: 'G3-remainder-bay', questionId: 'Q2',
      message: `Bays: ${bays.map(fmtM).join(', ')} (shorter bay placed at the right-hand end).` });

  // ---- 5. Standards ---------------------------------------------------------
  // standardPieces[row][pairIndex] = pieces bottom to top
  const standardPieces: Record<Row, { id: string; z0: number; z1: number; ft: number }[][]> = { inside: [], outside: [] };
  let anyJointed = false;
  for (let i = 0; i < nPairs; i++) {
    for (const row of ['outside', 'inside'] as Row[]) {
      const pair = i + 1;
      const isEnd = i === 0 || i === nPairs - 1;
      const full = row === 'outside' || isEnd;
      const req = full ? fullReq : intReq;
      const ruleId = row === 'outside' ? 'S1-full-height' : isEnd ? 'S2-inside-stop-end' : 'S3-intermediate-inside';
      const label = row === 'outside' ? 'Outside standard' : isEnd ? 'Inside stop-end standard' : 'Intermediate inside standard';
      const why = full
        ? levels[topBoarded] + P.handrailAllowanceMm >= topLevel + P.topLiftConnectionMm
          ? `needs ${fmtM(req)} (top boarded lift at ${fmtM(levels[topBoarded])} + ${fmtM(P.handrailAllowanceMm)} for handrails)`
          : `needs ${fmtM(req)} (top lift at ${fmtM(topLevel)} + ${P.topLiftConnectionMm}mm connection)`
        : levels[topBoarded] + P.intermediateInsideProjectionMm >= topLevel + P.topLiftConnectionMm
          ? `needs ${fmtM(req)} (top boarded lift at ${fmtM(levels[topBoarded])} + ${P.intermediateInsideProjectionMm}mm; no handrail on intermediate inside standards)`
          : `needs ${fmtM(req)} (top lift at ${fmtM(topLevel)} + ${P.topLiftConnectionMm}mm connection)`;
      const single = shortestStock(req, tubeStock);
      const x = pairX[i];
      const pieces: { id: string; z0: number; z1: number; ft: number }[] = [];
      if (single !== undefined) {
        const id = add({ kind: 'tube', role: 'standard', stockFt: single, lengthMm: ftToMm(single), requiredMm: req,
          position: { row, pair, xMm: x, zMm: 0, note: label }, ruleId,
          reason: `${label} at pair ${pair}: ${why}; shortest stock tube that reaches is ${fmtFt(single)} (${fmtM(ftToMm(single))}).` });
        pieces.push({ id, z0: 0, z1: ftToMm(single), ft: single });
      } else {
        anyJointed = true;
        const maxFt = Math.max(...tubeStock);
        const checker = (i + (row === 'inside' ? 1 : 0)) % 2 === 0;
        const starter = checker ? P.staggerStarterFt.a : P.staggerStarterFt.b;
        const fts = [starter];
        let reached = ftToMm(starter);
        while (req - reached > ftToMm(maxFt) + EPS_MM) {
          fts.push(maxFt);
          reached += ftToMm(maxFt);
        }
        const last = shortestStock(req - reached, tubeStock)!;
        fts.push(last);
        let z = 0;
        fts.forEach((ft, k) => {
          const id = add({ kind: 'tube', role: 'standard', stockFt: ft, lengthMm: ftToMm(ft), requiredMm: req,
            position: { row, pair, xMm: x, zMm: z, note: `${label} ${k === 0 ? 'starter' : `extension ${k}`}` },
            ruleId: k === 0 ? 'S5-stagger' : ruleId,
            reason: k === 0
              ? `${label} at pair ${pair}: ${why}, more than one tube, so joints are staggered: ${fmtFt(ft)} starter (alternating ${P.staggerStarterFt.a}ft/${P.staggerStarterFt.b}ft).`
              : `${label} at pair ${pair}: extension ${k} (${fmtFt(ft)}) from ${fmtM(z)}; ${fmtRun(fts)} = ${fmtM(totalMm(fts))} ≥ ${fmtM(req)}.` });
          pieces.push({ id, z0: z, z1: z + ftToMm(ft), ft });
          z += ftToMm(ft);
        });
        for (let k = 1; k < pieces.length; k++) {
          fit(P.standardJoint, [pieces[k - 1].id, pieces[k].id], 'S6-standard-joint',
            `Joint in ${label.toLowerCase()} at pair ${pair}, ${fmtM(pieces[k].z0)} above base.`, { row, pair, xMm: x, zMm: pieces[k].z0 });
        }
      }
      standardPieces[row][i] = pieces;
    }
  }
  if (anyJointed) {
    flag({ level: 'warning', ruleId: 'S5-stagger', questionId: 'Q3',
      message: `Standards need joints (${fmtM(fullReq)} required). Starters alternate ${P.staggerStarterFt.a}ft/${P.staggerStarterFt.b}ft with the shortest extensions that reach. Your 3-lift examples used 16+16 / 10+21: confirm the extension rule.` });
    if (input.lifts < 3)
      flag({ level: 'warning', ruleId: 'S5-stagger', questionId: 'Q3',
        message: 'Standards are jointed on a job under 3 lifts; the staggered-starter rule was only taught for 3 lifts or more.' });
  }
  const standardAt = (row: Row, i: number, z: number) => {
    const ps = standardPieces[row][i];
    return (ps.find((p) => z >= p.z0 - EPS_MM && z < p.z1 - EPS_MM) ?? ps[ps.length - 1]).id;
  };

  // base plates and sole boards: one per standard position
  for (let i = 0; i < nPairs; i++)
    for (const row of ['outside', 'inside'] as Row[]) {
      add({ kind: 'equipment', role: 'base-plate', position: { row, pair: i + 1, xMm: pairX[i] }, ruleId: 'K1-base',
        reason: `Under the ${row} standard at pair ${i + 1}.` });
      add({ kind: 'equipment', role: 'sole-board', position: { row, pair: i + 1, xMm: pairX[i] }, ruleId: 'K1-base',
        reason: `Under the ${row} base plate at pair ${i + 1}.` });
    }

  // ---- helper: a longitudinal run of tubes laid end to end ------------------
  const layRun = (opts: {
    role: ComponentRole; ruleId: string; lift: number; row: Row; fromX: number; toX: number; reverse: boolean;
    maxOverrunMm: number; label: string; z: number;
  }): RunPiece[] => {
    const need = opts.toX - opts.fromX;
    const sel = selectRun(need, tubeStock, { maxOverrunMm: opts.maxOverrunMm, preference: 'longest-first' });
    if (!sel.withinLimit)
      flag({ level: 'warning', ruleId: 'L7-tube-selection', questionId: 'Q6',
        message: `${opts.label}: no stock combination fits ${fmtM(need)} within ${opts.maxOverrunMm}mm, so ${fmtRun(sel.pieces)} overruns by ${Math.round(sel.overrunMm)}mm.` });
    const order = opts.reverse ? [...sel.pieces].reverse() : sel.pieces;
    const pieces: RunPiece[] = [];
    let x = opts.fromX;
    for (const ft of order) {
      const id = add({ kind: 'tube', role: opts.role, stockFt: ft, lengthMm: ftToMm(ft), requiredMm: need,
        position: { lift: opts.lift, row: opts.row, xMm: x, zMm: opts.z, note: opts.label }, ruleId: opts.ruleId,
        reason: `${opts.label}: run of ${fmtM(need)} → ${fmtRun(sel.pieces)} (${fmtM(totalMm(sel.pieces))}); this piece ${fmtFt(ft)}.` });
      pieces.push({ id, ft, start: x, end: x + ftToMm(ft) });
      x += ftToMm(ft);
    }
    for (let k = 1; k < pieces.length; k++)
      fit('sleeve', [pieces[k - 1].id, pieces[k].id], 'L6-tube-joints', `Joint in ${opts.label.toLowerCase()} at ${fmtM(pieces[k].start)}.`,
        { lift: opts.lift, row: opts.row, xMm: pieces[k].start, zMm: opts.z });
    return pieces;
  };
  const pieceAt = (pieces: RunPiece[], x: number) =>
    (pieces.find((p) => x >= p.start - EPS_MM && x < p.end - EPS_MM) ?? pieces[pieces.length - 1]).id;
  const liftName = (lift: number) => (lift === 0 ? 'Kicker' : `Lift ${lift}`);

  const ledgers: Record<number, Record<Row, RunPiece[]>> = {};
  const layLedgers = (lift: number) => {
    ledgers[lift] = { inside: [], outside: [] };
    const ruleId = lift === 0 ? 'K2-kicker-ledgers' : 'L1-ledgers';
    for (const row of ['outside', 'inside'] as Row[]) {
      const reverse = (lift + (row === 'inside' ? 1 : 0)) % 2 === 1;
      const pieces = layRun({ role: 'ledger', ruleId, lift, row, fromX: 0, toX: L, reverse, maxOverrunMm: P.maxTubeOverrunMm,
        label: `${liftName(lift)} ${row} ledger`, z: levels[lift] });
      ledgers[lift][row] = pieces;
      for (let i = 0; i < nPairs; i++)
        fit('double', [pieceAt(pieces, pairX[i]), standardAt(row, i, levels[lift])], 'L2-ledger-doubles',
          `${liftName(lift)} ${row} ledger to ${row} standard at pair ${i + 1}.`, { lift, row, pair: i + 1, xMm: pairX[i], zMm: levels[lift] });
    }
  };
  const transomStock = shortestStock(transomRequired, tubeStock);
  if (transomStock === undefined) return { ok: false, errors: ['Scaffold too wide for any stock transom.'], components: [], gearList: [], flags: [], rulesUsed: [] };
  const layStructuralTransoms = (lift: number) => {
    const ruleId = lift === 0 ? 'K3-kicker-transoms' : 'L3-structural-transoms';
    for (let i = 0; i < nPairs; i++) {
      const id = add({ kind: 'tube', role: 'structural-transom', stockFt: transomStock, lengthMm: ftToMm(transomStock), requiredMm: transomRequired,
        position: { lift, pair: i + 1, xMm: pairX[i], zMm: levels[lift] }, ruleId,
        reason: `${liftName(lift)} structural transom at pair ${i + 1}: spans ${fmtM(transomRequired)} (${P.transomProjectionMm}mm + ${rowSpacing}mm between rows + ${input.insideBoards} inside boards + ${P.transomProjectionMm}mm) → ${fmtFt(transomStock)}.` });
      for (const row of ['inside', 'outside'] as Row[])
        fit('double', [id, standardAt(row, i, levels[lift])], 'L3-structural-transoms',
          `${liftName(lift)} structural transom to ${row} standard at pair ${i + 1}.`, { lift, row, pair: i + 1, xMm: pairX[i], zMm: levels[lift] });
    }
  };

  // ---- Kicker lift ----------------------------------------------------------
  layLedgers(0);
  layStructuralTransoms(0);
  if (P.includeBoxedHandrail) {
    for (const row of ['outside', 'inside'] as Row[]) {
      const pieces = layRun({ role: 'boxed-handrail', ruleId: 'K4-boxed-handrail', lift: 0, row, fromX: 0, toX: L, reverse: row === 'inside',
        maxOverrunMm: P.maxTubeOverrunMm, label: `Kicker ${row} boxed handrail`, z: levels[0] });
      for (let i = 0; i < nPairs; i++)
        fit('double', [pieceAt(pieces, pairX[i]), standardAt(row, i, levels[0])], 'K4-boxed-handrail',
          `Kicker ${row} boxed handrail to ${row} standard at pair ${i + 1}.`, { lift: 0, row, pair: i + 1, xMm: pairX[i] });
    }
    for (const end of ['left', 'right'] as const) {
      const i = end === 'left' ? 0 : nPairs - 1;
      const id = add({ kind: 'tube', role: 'stop-end-boxed-handrail', stockFt: transomStock, lengthMm: ftToMm(transomStock), requiredMm: transomRequired,
        position: { lift: 0, end, pair: i + 1, xMm: pairX[i] }, ruleId: 'K4-boxed-handrail',
        reason: `Kicker boxed handrail across the ${end} stop end (${fmtM(transomRequired)}) → ${fmtFt(transomStock)}.` });
      for (const row of ['inside', 'outside'] as Row[])
        fit('double', [id, standardAt(row, i, levels[0])], 'K4-boxed-handrail', `Kicker ${end} stop-end boxed handrail to ${row} standard.`,
          { lift: 0, row, end, pair: i + 1 });
    }
    flag({ level: 'info', ruleId: 'K4-boxed-handrail', questionId: 'Q7',
      message: 'Kicker boxed handrail follows the taught 13ft example (2 longitudinal + 2 stop-end tubes); doubles at every standard are assumed.' });
  }
  flag({ level: 'info', ruleId: 'H6-kicker-intermediate', questionId: 'Q7', message: 'Intermediate kicker handrails ("where required") are not calculated yet.' });

  // ---- 13 (planned first, used by 9–11). Access plan -------------------------
  const landing = boarded[0];
  const ladder = input.ladder;
  const frontEnd: 'left' | 'right' | undefined = ladder === 'front-left' ? 'left' : ladder === 'front-right' ? 'right' : undefined;
  const stopEndAccess: 'left' | 'right' | undefined = ladder === 'stop-end-left' ? 'left' : ladder === 'stop-end-right' ? 'right' : undefined;
  const openingMm = ftToMm(P.ladderOpeningFt);
  // Hatches: every boarded lift above the landing (and the landing itself for internal access).
  const hatchLifts = ladder === 'none' ? [] : boarded.filter((l) => l > landing || (ladder === 'internal' && l === landing));
  const groundEnd: 'left' | 'right' = frontEnd ?? stopEndAccess ?? 'left';
  const hatchEnd: Record<number, 'left' | 'right'> = {};
  hatchLifts.forEach((l, k) => {
    // Alternate ends lift by lift. The first hatch above a ground ladder is at the far end from it.
    const startFar = ladder === 'internal' ? groundEnd : groundEnd === 'left' ? 'right' : 'left';
    hatchEnd[l] = k % 2 === 0 ? startFar : startFar === 'left' ? 'right' : 'left';
  });

  // ---- Lifts 1..n -----------------------------------------------------------
  const boardSel = selectRun(L, boardStock, { maxOverrunMm: P.maxTubeOverrunMm, preference: 'even' });
  if (!boardSel.withinLimit)
    flag({ level: 'warning', ruleId: 'B3-board-selection', questionId: 'Q6',
      message: `Boards: no stock combination fits ${fmtM(L)} within ${P.maxTubeOverrunMm}mm; ${fmtRun(boardSel.pieces)} overruns by ${Math.round(boardSel.overrunMm)}mm.` });
  const segments: { ft: number; start: number; end: number }[] = [];
  {
    let x = 0;
    for (const ft of boardSel.pieces) {
      segments.push({ ft, start: x, end: x + ftToMm(ft) });
      x += ftToMm(ft);
    }
  }
  const supportsFor = (ft: number) => {
    const clear = ftToMm(ft) - 2 * P.boardOverhangMm;
    const intervals = Math.max(1, Math.ceil((clear - EPS_MM) / P.boardSupportTargetMm), Math.ceil((clear - EPS_MM) / P.boardSupportMaxMm));
    return intervals + 1;
  };
  const stopEndBoardFt = shortestStock(platformWidth, boardStock);
  if (stopEndBoardFt === undefined) return { ok: false, errors: ['Platform too wide for any stock stop-end toe board.'], components: [], gearList: [], flags: [], rulesUsed: [] };
  const endTubeReq = transomRequired;
  const endTubeFt = transomStock;

  for (let lift = 1; lift <= input.lifts; lift++) {
    const z = levels[lift];
    layLedgers(lift);
    layStructuralTransoms(lift);
    if (!isBoarded(lift)) {
      flag({ level: 'info', ruleId: 'L5-unboarded-lift', questionId: 'Q13',
        message: `Lift ${lift} is unboarded: ledgers, structural transoms and bracing only.` });
      continue;
    }
    const isLanding = lift === landing && ladder !== 'none';
    const frontOpening = isLanding && frontEnd !== undefined;
    const stopEndOpen = isLanding ? stopEndAccess : undefined;

    // 8. Board-support transoms from the board layout
    const supports: { x: number; seg: number; j: number }[] = [];
    segments.forEach((seg, k) => {
      const n = supportsFor(seg.ft);
      const a = seg.start + P.boardOverhangMm;
      const b = seg.end - P.boardOverhangMm;
      for (let j = 0; j < n; j++) supports.push({ x: a + ((b - a) * j) / (n - 1), seg: k, j });
    });
    supports.forEach(({ x, seg: k, j }, idx) => {
      const seg = segments[k];
      // The first support of every board length after the first is the extra one at a butt joint.
      const atJoint = k > 0 && j === 0;
      const id = add({ kind: 'tube', role: 'board-transom', stockFt: transomStock, lengthMm: ftToMm(transomStock), requiredMm: transomRequired,
        position: { lift, xMm: x, zMm: z }, ruleId: atJoint ? 'B2-butt-joints' : 'B1-board-support',
        reason: atJoint
          ? `Lift ${lift} board-support transom ${idx + 1}: second support at the butt joint so each board end has its own support.`
          : `Lift ${lift} board-support transom ${idx + 1}: ${fmtFt(seg.ft)} board length needs ${supportsFor(seg.ft)} supports (≤${P.boardSupportTargetMm}mm apart, ${P.boardOverhangMm}mm overhang).` });
      for (const row of ['inside', 'outside'] as Row[])
        fit('wrap', [id, pieceAt(ledgers[lift][row], x)], 'B1-board-support', `Lift ${lift} board-support transom ${idx + 1} to ${row} ledger.`,
          { lift, row, xMm: x, zMm: z });
    });
    if (segments.length > 1)
      flag({ level: 'info', ruleId: 'B2-butt-joints', questionId: 'Q5',
        message: `Boards ${fmtRun(boardSel.pieces)}: each board end at a butt joint has its own support transom (${supports.length} per boarded lift).` });

    // 9. Platform boards, with hatch boards replacing (not adding to) full boards
    const hatchHere = hatchLifts.includes(lift);
    let hEnd = hatchEnd[lift];
    let hatchSegIdx = -1;
    let shortFt: number | undefined;
    const shortened = (segFt: number) => [...boardStock].sort((a, b) => b - a).find((s) => s <= segFt - P.hatchOpeningFt);
    if (hatchHere) {
      const endSeg = (e: 'left' | 'right') => (e === 'left' ? 0 : segments.length - 1);
      const other = hEnd === 'left' ? 'right' : 'left';
      if (shortened(segments[endSeg(hEnd)].ft) !== undefined) hatchSegIdx = endSeg(hEnd);
      else if (shortened(segments[endSeg(other)].ft) !== undefined) {
        flag({ level: 'warning', ruleId: 'B7-hatch',
          message: `Lift ${lift}: the ${segments[endSeg(hEnd)].ft}ft board at the ${hEnd} end is too short for a ${P.hatchOpeningFt}ft hatch, so the hatch is at the ${other} end (hatches no longer alternate).` });
        hEnd = other;
        hatchSegIdx = endSeg(other);
      }
      if (hatchSegIdx >= 0) shortFt = shortened(segments[hatchSegIdx].ft);
      else
        flag({ level: 'unsupported', ruleId: 'B7-hatch', message: `Lift ${lift}: a ${P.hatchOpeningFt}ft hatch does not fit in the end board lengths (${fmtRun(boardSel.pieces)}); hatch boards not calculated.` });
    }
    const hatchPositions = hatchHere
      ? Array.from({ length: Math.min(P.hatchBoardsPerHatch, nPos) }, (_, k) => Math.max(1, input.outsideBoards - k))
      : [];
    const hatchBoardIds: string[] = [];
    for (let pos = 1; pos <= nPos; pos++) {
      const where = pos <= input.outsideBoards ? `outside platform position ${pos}` : `inside board ${pos - input.outsideBoards}`;
      segments.forEach((seg, k) => {
        if (k === hatchSegIdx && hatchPositions.includes(pos) && shortFt !== undefined) {
          const id = add({ kind: 'board', role: 'hatch-board', stockFt: shortFt, lengthMm: ftToMm(shortFt), requiredMm: ftToMm(seg.ft) - ftToMm(P.hatchOpeningFt), replacesFt: seg.ft,
            position: { lift, boardPos: pos, xMm: seg.start, end: hEnd }, ruleId: 'B7-hatch',
            reason: `Lift ${lift} ladder hatch (${hEnd} end): replaces a ${fmtFt(seg.ft)} board at ${where} with ${fmtFt(shortFt)}, leaving a ${P.hatchOpeningFt}ft opening.` });
          hatchBoardIds.push(id);
        } else {
          add({ kind: 'board', role: 'platform-board', stockFt: seg.ft, lengthMm: ftToMm(seg.ft), requiredMm: L,
            position: { lift, boardPos: pos, xMm: seg.start }, ruleId: 'B4-platform-boards',
            reason: `Lift ${lift} ${where}: board run of ${fmtM(L)} → ${fmtRun(boardSel.pieces)}.` });
        }
      });
    }
    for (let k = 0; k + 1 < hatchBoardIds.length; k += 2)
      fit('brc', [hatchBoardIds[k], hatchBoardIds[k + 1]], 'B8-brc', `Lift ${lift}: one BRC for the pair of shortened hatch boards.`, { lift, end: hEnd });
    if (hatchHere && shortFt !== undefined)
      add({ kind: 'equipment', role: 'ladder-hatch', position: { lift, end: hEnd }, ruleId: 'A8-hatch-unit',
        reason: `Lift ${lift}: ladder hatch opening at the ${hEnd} end for the ladder from below.` });

    // 10. Toe boards
    const toeFrom = frontOpening && frontEnd === 'left' ? openingMm : 0;
    const toeTo = frontOpening && frontEnd === 'right' ? L - openingMm : L;
    const toeSel = selectRun(toeTo - toeFrom, boardStock, { maxOverrunMm: frontOpening ? P.maxOpeningIntrusionMm : P.maxTubeOverrunMm, preference: 'even' });
    let toeIds: string[] = [];
    {
      let x = toeFrom;
      for (const ft of toeSel.pieces) {
        toeIds.push(add({ kind: 'board', role: 'toe-board', stockFt: ft, lengthMm: ftToMm(ft), requiredMm: toeTo - toeFrom,
          position: { lift, row: 'outside', xMm: x }, ruleId: 'B5-outside-toe-board',
          reason: `Lift ${lift} outside toe board: ${fmtM(toeTo - toeFrom)}${frontOpening ? ` (run less the ${P.ladderOpeningFt}ft ladder opening)` : ''} → ${fmtRun(toeSel.pieces)}.` }));
        x += ftToMm(ft);
      }
    }
    const stopToe: Partial<Record<'left' | 'right', string>> = {};
    for (const end of ['left', 'right'] as const) {
      if (stopEndOpen === end) continue;
      stopToe[end] = add({ kind: 'board', role: 'stop-end-toe-board', stockFt: stopEndBoardFt, lengthMm: ftToMm(stopEndBoardFt), requiredMm: platformWidth,
        position: { lift, end }, ruleId: 'B6-stop-end-toe-boards',
        reason: `Lift ${lift} ${end} stop-end toe board across the ${fmtM(platformWidth)} platform → ${fmtFt(stopEndBoardFt)}.` });
    }

    // 11. Handrails
    const railFrom = frontOpening && frontEnd === 'left' ? openingMm : 0;
    const railTo = frontOpening && frontEnd === 'right' ? L - openingMm : L;
    const rails: Record<'handrail' | 'intermediate-handrail', RunPiece[]> = { handrail: [], 'intermediate-handrail': [] };
    for (const role of ['handrail', 'intermediate-handrail'] as const) {
      const label = `Lift ${lift} outside ${role === 'handrail' ? 'main handrail' : 'intermediate handrail'}`;
      // lay from the closed end so any overrun is at the opening (limited by maxOpeningIntrusionMm)
      const pieces = layRun({ role, ruleId: 'H1-outside-handrails', lift, row: 'outside', fromX: railFrom, toX: railTo,
        reverse: frontOpening ? frontEnd === 'left' : lift % 2 === 0,
        maxOverrunMm: frontOpening ? P.maxOpeningIntrusionMm : P.maxTubeOverrunMm, label, z });
      rails[role] = pieces;
      for (let i = 0; i < nPairs; i++) {
        if (pairX[i] < railFrom - EPS_MM || pairX[i] > railTo + EPS_MM) continue;
        fit('double', [pieceAt(pieces, pairX[i]), standardAt('outside', i, z + P.handrailAllowanceMm / 2)], 'H2-handrail-doubles',
          `${label} to outside standard at pair ${i + 1}.`, { lift, row: 'outside', pair: i + 1, xMm: pairX[i] });
      }
    }
    const stopRails: Partial<Record<'left' | 'right', string[]>> = {};
    for (const end of ['left', 'right'] as const) {
      if (stopEndOpen === end) continue;
      const i = end === 'left' ? 0 : nPairs - 1;
      stopRails[end] = [];
      for (const role of ['stop-end-handrail', 'stop-end-intermediate-handrail'] as const) {
        const id = add({ kind: 'tube', role, stockFt: endTubeFt, lengthMm: ftToMm(endTubeFt), requiredMm: endTubeReq,
          position: { lift, end, pair: i + 1 }, ruleId: 'H3-stop-end-handrails',
          reason: `Lift ${lift} ${end} stop end ${role === 'stop-end-handrail' ? 'main' : 'intermediate'} handrail across ${fmtM(endTubeReq)} → ${fmtFt(endTubeFt)}.` });
        stopRails[end]!.push(id);
        for (const row of ['outside', 'inside'] as Row[])
          fit('double', [id, standardAt(row, i, z + P.handrailAllowanceMm / 2)], 'H3-stop-end-handrails',
            `Lift ${lift} ${end} stop-end handrail to ${row} stop-end standard.`, { lift, row, end, pair: i + 1 });
      }
    }

    // Droppers (H4): make-up taught; count assumed
    const addDropper = (where: string, railIds: string[], toeId: string | undefined, pos: Position) => {
      const id = add({ kind: 'tube', role: 'dropper', stockFt: P.dropperTubeFt, lengthMm: ftToMm(P.dropperTubeFt), position: pos, ruleId: 'H4-droppers',
        reason: `Lift ${lift} dropper ${where} to retain the toe board (taught make-up: ${P.dropperTubeFt}ft tube, 2 doubles, 1 wrap).` });
      for (const r of railIds) fit('double', [id, r], 'H4-droppers', `Lift ${lift} dropper ${where} to handrail.`, pos);
      fit('wrap', toeId ? [id, toeId] : [id], 'H4-droppers', `Lift ${lift} dropper ${where}: wrap for the toe board.`, pos);
    };
    if (input.insideBoards > 0)
      for (const end of ['left', 'right'] as const)
        if (stopRails[end] && stopToe[end]) addDropper(`at the ${end} stop end (toe board past the inside standard)`, stopRails[end]!, stopToe[end], { lift, end });
    if (frontOpening) {
      const edgeX = frontEnd === 'left' ? railFrom : railTo;
      const railIds = (['handrail', 'intermediate-handrail'] as const).map((r) => pieceAt(rails[r], edgeX));
      addDropper('at the ladder opening edge', railIds, toeIds[frontEnd === 'left' ? 0 : toeIds.length - 1], { lift, xMm: edgeX, row: 'outside' });
    }
    toeIds = [];
  }
  flag({ level: 'info', ruleId: 'H4-droppers', questionId: 'Q8',
    message: 'Droppers: one per stop end per boarded lift (when there are inside boards) and one at the front ladder opening edge are assumed.' });
  flag({ level: 'warning', ruleId: 'H5-access-handrails', questionId: 'Q12',
    message: 'Short handrails around the ladder access and handrails protecting inside boards are not calculated yet.' });

  // ---- 12. Bracing -------------------------------------------------------------
  const bracedPairs: number[] = [];
  for (let i = 0; i < nPairs; i += 2) bracedPairs.push(i);
  if (!bracedPairs.includes(nPairs - 1)) bracedPairs.push(nPairs - 1);
  for (const i of bracedPairs) {
    for (let lift = 1; lift <= input.lifts; lift++) {
      const h = levels[lift] - levels[lift - 1];
      const req = Math.hypot(rowSpacing, h) + 2 * P.braceEndAllowanceMm;
      const ft = shortestStock(req, tubeStock)!;
      const bottomBoarded = lift - 1 >= 1 && isBoarded(lift - 1);
      const fittings = bottomBoarded ? P.boardedBraceFittings : P.unboardedBraceFittings;
      const id = add({ kind: 'tube', role: 'ledger-brace', stockFt: ft, lengthMm: ftToMm(ft), requiredMm: req,
        position: { lift, pair: i + 1, xMm: pairX[i], zMm: levels[lift - 1] }, ruleId: 'BR1-ledger-brace-positions',
        reason: `Ledger brace at pair ${i + 1} (pattern 1, 3, 5 … + final pair), ${liftName(lift - 1).toLowerCase()} to lift ${lift}: diagonal ${fmtM(Math.hypot(rowSpacing, h))} + ${P.braceEndAllowanceMm}mm each end → ${fmtFt(ft)}.` });
      const ends = [
        { f: fittings.lower, z: levels[lift - 1], row: 'outside' as Row, lvl: lift - 1, which: 'lower' },
        { f: fittings.upper, z: levels[lift], row: 'inside' as Row, lvl: lift, which: 'upper' },
      ];
      for (const e of ends) {
        // a double clamps to the ledger; a swivel clamps to the standard
        const target = e.f === 'double' ? pieceAt(ledgers[e.lvl][e.row], pairX[i]) : standardAt(e.row, i, e.z);
        fit(e.f, [id, target], 'BR2-ledger-brace-fittings',
          `Ledger brace at pair ${i + 1}, lift ${lift}: ${e.f} at the ${e.which} end${bottomBoarded && e.which === 'lower' ? ' (lower end on a boarded lift, where the boards obstruct a double)' : ''}.`,
          { lift, pair: i + 1, row: e.row, zMm: e.z });
      }
    }
  }
  const swaySets = Math.ceil(nBays / P.swayEveryBays);
  for (let s = 0; s < swaySets; s++) {
    const first = s * P.swayEveryBays;
    const width = Math.min(P.swayEveryBays, nBays - first);
    for (let lift = 1; lift <= input.lifts; lift++) {
      const b = first + ((lift - 1) % width);
      const h = levels[lift] - levels[lift - 1];
      const req = Math.hypot(bays[b], h) + 2 * P.braceEndAllowanceMm;
      const ft = shortestStock(req, tubeStock);
      if (ft === undefined) {
        flag({ level: 'unsupported', ruleId: 'BR3-sway', message: `Sway brace in bay ${b + 1}, lift ${lift} is longer than any stock tube.` });
        continue;
      }
      const id = add({ kind: 'tube', role: 'sway-brace', stockFt: ft, lengthMm: ftToMm(ft), requiredMm: req,
        position: { lift, row: 'outside', xMm: pairX[b], zMm: levels[lift - 1], note: `bay ${b + 1}` }, ruleId: 'BR3-sway',
        reason: `Sway brace line ${s + 1} (one per ${P.swayEveryBays} bays), lift ${lift}, across bay ${b + 1}: diagonal ${fmtM(Math.hypot(bays[b], h))} + ${P.braceEndAllowanceMm}mm each end → ${fmtFt(ft)}.` });
      const ends = [
        { i: b, z: levels[lift - 1] },
        { i: b + 1, z: levels[lift] },
      ];
      ends.forEach((e, k) =>
        fit(P.swayBraceFittings[k], [id, standardAt('outside', e.i, e.z)], 'BR3-sway', `Sway brace bay ${b + 1}, lift ${lift}: ${P.swayBraceFittings[k]} to outside standard.`,
          { lift, row: 'outside', pair: e.i + 1, zMm: e.z }));
    }
  }
  flag({ level: 'info', ruleId: 'BR3-sway', questionId: 'Q10',
    message: `Sway bracing: ${swaySets} line(s) (one per ${P.swayEveryBays} bays), one brace per lift, swivel each end (fittings assumed).` });
  flag({ level: 'info', ruleId: 'BR2-ledger-brace-fittings', questionId: 'Q9',
    message: `Ledger braces at pairs ${bracedPairs.map((i) => i + 1).join(', ')} in every lift. Lower end on a boarded lift: ${P.boardedBraceFittings.lower} (lower) + ${P.boardedBraceFittings.upper} (upper); otherwise ${P.unboardedBraceFittings.lower} + ${P.unboardedBraceFittings.upper}.` });

  // ---- 13. Access --------------------------------------------------------------
  const ladderStock = (rise: number) => {
    const req = rise / Math.sin((P.ladderAngleDeg * Math.PI) / 180) + P.ladderProjectionMm;
    const m = [...P.ladderStockM].sort((a, b) => a - b).find((s) => s * 1000 >= req - EPS_MM);
    return { req, m };
  };
  if (ladder === 'none') {
    flag({ level: 'warning', ruleId: 'A1-landing', message: 'No ladder access selected: no ladders, gates or hatches calculated.' });
  } else {
    const rise = levels[landing];
    const { req, m } = ladderStock(rise);
    if (m === undefined) flag({ level: 'unsupported', ruleId: 'A6-ladders', message: `Ground ladder to lift ${landing} needs ${fmtM(req)}: longer than stock ladders.` });
    else
      add({ kind: 'equipment', role: 'ladder', stockM: m, position: { lift: landing, end: groundEnd }, ruleId: 'A6-ladders',
        reason: `Ground to lift ${landing} landing (${fmtM(rise)}): ${fmtM(rise)} ÷ sin ${P.ladderAngleDeg}° + ${fmtM(P.ladderProjectionMm)} projection = ${fmtM(req)} → ${m}m ladder.` });
    if (landing > 1)
      flag({ level: 'info', ruleId: 'A1-landing', message: `Ladder goes straight to lift ${landing}; no gate at the bypassed unboarded lift(s) below.` });
    if (ladder !== 'internal') {
      add({ kind: 'equipment', role: 'ladder-gate', position: { lift: landing, end: groundEnd }, ruleId: 'A2-gate',
        reason: `One gate at the ${frontEnd ? 'front' : 'stop-end'} ladder access on lift ${landing}.` });
      const supId = add({ kind: 'tube', role: 'ladder-support-tube', stockFt: P.ladderSupportTubeFt, lengthMm: ftToMm(P.ladderSupportTubeFt),
        position: { lift: landing, end: groundEnd }, ruleId: 'A7-ladder-support',
        reason: `Ladder-support tube at the ground ladder (taught front-entrance arrangement: ${P.ladderSupportTubeFt}ft).` });
      const i = groundEnd === 'left' ? 0 : nPairs - 1;
      const j = groundEnd === 'left' ? Math.min(1, nPairs - 1) : Math.max(nPairs - 2, 0);
      for (const k of [i, j])
        fit('double', [supId, standardAt('outside', k, levels[landing] - 500)], 'A7-ladder-support', 'Ladder-support tube fixing (2 doubles assumed).',
          { lift: landing, end: groundEnd });
      if (stopEndAccess)
        flag({ level: 'warning', ruleId: 'A4-stop-end-access', questionId: 'Q12',
          message: `Stop-end access: on lift ${landing} the gate replaces the ${stopEndAccess} stop-end handrails and toe board; ladder-support tube assumed as for front access.` });
    } else {
      flag({ level: 'warning', ruleId: 'A5-internal-access', questionId: 'Q12', message: 'Internal access: ground ladder through a hatch in the landing lift; no gate or ladder-support tube.' });
    }
    // ladders between boarded lifts (through the hatches)
    for (let k = 1; k < boarded.length; k++) {
      const from = boarded[k - 1];
      const to = boarded[k];
      const r = levels[to] - levels[from];
      const { req: rq, m: mm } = ladderStock(r);
      if (mm === undefined) {
        flag({ level: 'unsupported', ruleId: 'A6-ladders', message: `Ladder from lift ${from} to ${to} needs ${fmtM(rq)}: longer than stock ladders.` });
        continue;
      }
      add({ kind: 'equipment', role: 'ladder', stockM: mm, position: { lift: to, end: hatchEnd[to] }, ruleId: 'A6-ladders',
        reason: `Lift ${from} to lift ${to} through the hatch (${fmtM(r)} rise ÷ sin ${P.ladderAngleDeg}° + ${fmtM(P.ladderProjectionMm)}) = ${fmtM(rq)} → ${mm}m ladder.` });
    }
    flag({ level: 'info', ruleId: 'A6-ladders', questionId: 'Q11', message: 'Ladder lengths use 75° and 1.05m projection; check length, projection, angle and securing separately.' });
  }

  // ---- 15. Ties, rakers, extras -------------------------------------------------
  if (input.ties && input.ties > 0)
    add({ kind: 'equipment', role: 'tie', qty: input.ties, position: {}, ruleId: 'T1-ties',
      reason: `${input.ties} ties as entered. Tie type, tubes and fittings not designed by the engine.` });
  flag({ level: 'warning', ruleId: 'T1-ties', questionId: 'Q14',
    message: 'Ties are not designed: tie positions, tie tubes and tie fittings are not in this list. Tie spacing depends on loading, sheeting, height and exposure.' });
  if (input.insideBoards > P.rakerInsideBoardTrigger)
    flag({ level: 'unsupported', ruleId: 'R1-rakers',
      message: `${input.insideBoards} inside boards (more than ${P.rakerInsideBoardTrigger}): inside rakers and check fittings may be required. Not calculated: needs a design.` });
  for (const x of input.extras ?? [])
    if (x.qty > 0) add({ kind: 'equipment', role: 'extra', name: x.name, qty: x.qty, position: {}, ruleId: 'X1-extras', reason: `${x.name}: quantity entered by user.` });
  flag({ level: 'info', ruleId: 'G4-standard-pairs', message: 'Straight run only: corners and returns are not calculated yet.' });

  // ---- 16. Aggregate ---------------------------------------------------------------
  const rulesUsed = [...new Set(components.map((c) => c.ruleId).concat(flags.map((f) => f.ruleId).filter(Boolean) as string[]))];
  for (const id of rulesUsed) if (!RULE_BY_ID[id]) throw new Error(`Unknown rule id ${id}`);
  const gearList = buildGearList(components, P.loadingMultiple);
  return { ok: true, errors: [], geometry, components, gearList, flags, rulesUsed };
}
