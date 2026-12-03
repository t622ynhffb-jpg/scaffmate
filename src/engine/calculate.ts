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
import { planMaxBay } from './bays';
import { type BraceFittings, DEFAULTS, RULE_BY_ID, type Params } from './rulebook';
import { EPS_MM, ftToMm, selectRun, shortBoardRun, shortestStock, totalMm } from './stock';
import { resolveCladding, type CalcResult, type Component, type ComponentRole, type Flag, type Geometry, type JobInput, type Position } from './types';
import { buildGearList } from './gearlist';

const fmtM = (mm: number) => `${(mm / 1000).toFixed(2)}m`;
const fmtFt = (ft: number) => `${ft}ft`;
const fmtRun = (pieces: number[]) => pieces.map(fmtFt).join(' + ');
export const buttLabel = (inches: number) => (inches % 12 === 0 ? `${inches / 12}ft butt` : `${inches}in butt`);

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
  if (input.kickerWanted !== false && input.kickerHeightMm !== undefined && (!num(input.kickerHeightMm) || input.kickerHeightMm < 0 || input.kickerHeightMm > 1000))
    e.push('Kicker height must be between 0 and 1m.');
  if (input.rowSpacingMm !== undefined && (!num(input.rowSpacingMm) || input.rowSpacingMm < 500 || input.rowSpacingMm > 2500))
    e.push('Width between standard rows must be between 0.5m and 2.5m.');
  if (input.maxBayMm !== undefined && (!num(input.maxBayMm) || input.maxBayMm < 600 || input.maxBayMm > 3000))
    e.push('Maximum bay length must be between 0.6m and 3m.');
  if (input.bayCount !== undefined && (!Number.isInteger(input.bayCount) || input.bayCount < 1 || input.bayCount > 60))
    e.push('Number of bays must be a whole number from 1 to 60.');
  if (input.hopUps !== undefined) {
    if (!Array.isArray(input.hopUps) || input.hopUps.length > 10) e.push('At most 10 hop-ups are supported.');
    else input.hopUps.forEach((h, k) => {
      if (!num(h.lengthMm) || h.lengthMm < 1000) e.push(`Hop-up ${k + 1}: length must be at least 1m.`);
      else if (num(input.lengthMm) && h.lengthMm >= input.lengthMm) e.push(`Hop-up ${k + 1}: a hop-up is shorter than the run (${(input.lengthMm / 1000).toFixed(2)}m).`);
      if (h.liftHeightMm !== undefined && (!num(h.liftHeightMm) || h.liftHeightMm < 500 || h.liftHeightMm > 4000)) e.push(`Hop-up ${k + 1}: lift height must be between 0.5m and 4m.`);
    });
  }
  if (input.hatchPlan?.some((h) => !Number.isInteger(h.lift) || h.lift < 1 || h.lift > input.lifts || (h.end !== 'left' && h.end !== 'right') || (h.access !== undefined && h.access !== 'front' && h.access !== 'stop-end' && h.access !== 'internal')))
    e.push('Each lift ladder must be on a lift that exists, at the left or right end, coming in from the front, a stop end, or through the lift.');
  if (input.braces?.boarded && !['double-swivel', 'swivel-swivel'].includes(input.braces.boarded))
    e.push('A brace on a boarded lift can only be double/swivel or swivel/swivel.');
  if (input.braces?.unboarded && !['double-double', 'swivel-swivel', 'double-swivel'].includes(input.braces.unboarded))
    e.push('An unboarded lift brace must be double/double, swivel/swivel or double/swivel.');
  return e;
}

function calculateCore(input: JobInput, overrides: Partial<Params> = {}): CalcResult {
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
  // ---- 3. Bays and standard positions -------------------------------------
  // Light/very-light 2.4m bays only when the TG20 conditions hold (owner-confirmed, G2b).
  // Public TG20:21 Operational Guide §6.2 (Smart Scaffolder summary): must not be sheeted, but may be debris-netted.
  const cladding = resolveCladding(input);
  const kickerWanted = input.kickerWanted !== false;
  const bayPlan = planMaxBay({
    duty: input.duty,
    insideBoards: input.insideBoards,
    cladding,
    lifts: input.lifts,
    liftHeightsMm: input.liftHeightsMm,
    kickerHeightMm: kickerWanted ? input.kickerHeightMm : 0,
    maxBayMm: input.maxBayMm,
  });
  const lightReasons = bayPlan.dropReasons;
  const dutyBay = bayPlan.automaticMaxBayMm;
  const maxBay = bayPlan.maxBayMm;
  // Equal bays (owner: "just equal the bays out", G3).
  const nBays = input.bayCount ?? Math.max(1, Math.ceil((span - EPS_MM) / maxBay));
  const bays: number[] = Array.from({ length: nBays }, () => span / nBays);
  const pairX: number[] = [P.standardSetInMm];
  for (const b of bays) pairX.push(pairX[pairX.length - 1] + b);
  const nPairs = pairX.length;

  // ---- 4. Lift levels -------------------------------------------------------
  const kicker = kickerWanted ? (input.kickerHeightMm ?? P.kickerHeightMm) : 0;
  const liftHeights = Array.from({ length: input.lifts }, (_, i) => input.liftHeightsMm?.[i] || P.liftHeightMm);
  const levels = [kicker];
  for (const h of liftHeights) levels.push(levels[levels.length - 1] + h);
  const boarded = [...new Set(input.boardedLifts)].sort((a, b) => a - b);
  const isBoarded = (lift: number) => boarded.includes(lift);
  const topBoarded = boarded[boarded.length - 1];
  const topLevel = levels[input.lifts];
  // A guarded lift needs the handrail allowance above it: boarded lifts always, unboarded lifts when they carry a single guardrail (H1b).
  const topGuarded = P.singleGuardrailOnUnboarded ? input.lifts : topBoarded;
  const fullReq = Math.max(levels[topGuarded] + P.handrailAllowanceMm, topLevel + P.topLiftConnectionMm);
  const gapWide = input.insideGapMm !== undefined && input.insideGapMm > P.insideGapLimitMm;
  // Owner (t50/t51): "None" means no inside guardrail, even if the gap is over 225mm.
  const gapOver = gapWide && input.insideRailMethod !== 'none';
  // Inside rails fix to the inside standards when based out, with no inside boards, or on an unboarded top lift.
  const railsOnInsideStandards = gapOver && (input.insideRailMethod === 'base-out' || input.insideBoards === 0 || input.lifts > Math.max(...input.boardedLifts));
  const intReq = railsOnInsideStandards ? fullReq : Math.max(levels[topBoarded] + P.intermediateInsideProjectionMm, topLevel + P.topLiftConnectionMm);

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

  if (input.bayCount !== undefined) {
    const each = span / nBays;
    flag({ level: each > maxBay + EPS_MM ? 'warning' : 'info', ruleId: 'G3-equal-bays',
      message: each > maxBay + EPS_MM
        ? `Bays set by hand to ${nBays}: each bay is ${fmtM(each)}, longer than the ${fmtM(maxBay)} maximum for this duty. Check it.`
        : `Bays set by hand to ${nBays} equal bays of ${fmtM(each)} (duty maximum ${fmtM(maxBay)}).` });
  }
  if (input.duty === 'general' && input.maxBayMm === undefined)
    flag({ level: 'info', ruleId: 'G2-bays',
      message: 'General purpose uses 2.0m maximum bays (owner default; public TG20 summaries give 2.0m for load class 3).' });
  if ((input.duty === 'light' || input.duty === 'very-light') && input.maxBayMm === undefined) {
    if (lightReasons.length)
      flag({ level: 'info', ruleId: 'G2b-light-bay-conditions',
        message: `${input.duty === 'light' ? 'Light' : 'Very light'} duty with ${lightReasons.join(' and ')}: bays drop from 2.4m to ${fmtM(dutyBay)} (owner-confirmed TG20 conditions).` });
    else
      flag({ level: 'info', ruleId: 'G2b-light-bay-conditions',
        message: cladding === 'netting'
          ? '2.4m bays: no more than one inside board, top lift up to 10m, not sheeted. Debris netting is allowed.'
          : '2.4m bays: no more than one inside board, top lift up to 10m, not sheeted (debris netting is allowed).' });
  }
  if (cladding === 'tins')
    flag({ level: 'info', ruleId: 'G2b-light-bay-conditions',
      message: 'Tin or corrugated sheets are not listed as a TG20 cladding type for the 2.4m bay rule. Light and very light duty bays drop to 2.0m, the same as sheeting, until confirmed. No tins are added to the gear list.' });
  if (input.duty === 'heavy')
    flag({ level: 'info', ruleId: 'B1-board-support',
      message: 'Heavy duty: board-support transoms at no more than 0.9m (guidance for 38mm boards at load class 4).' });
  liftHeights.forEach((h, k) => {
    const limit = k === 0 ? P.maxBaseLiftMm : P.maxLiftHeightMm;
    if (h > limit + EPS_MM)
      flag({ level: 'warning', ruleId: 'G7-lift-height-limits',
        message: `Lift ${k + 1} is ${fmtM(h)}: TG20 compliance sheets cover lifts up to ${fmtM(P.maxLiftHeightMm)} (base lift up to ${fmtM(P.maxBaseLiftMm)}). This may need a design.` });
  });
  if (nBays > 1)
    flag({ level: 'info', ruleId: 'G3-equal-bays', message: `${nBays} equal bays of ${fmtM(bays[0])}.` });

  // ---- 5. Standards ---------------------------------------------------------
  // standardPieces[row][pairIndex] = pieces bottom to top
  const standardPieces: Record<Row, { id: string; z0: number; z1: number; ft: number }[][]> = { inside: [], outside: [] };
  let anyJointed = false;
  let threeLiftUsed = false;
  for (let i = 0; i < nPairs; i++) {
    for (const row of ['outside', 'inside'] as Row[]) {
      const pair = i + 1;
      const isEnd = i === 0 || i === nPairs - 1;
      const full = row === 'outside' || isEnd || railsOnInsideStandards;
      const req = full ? fullReq : intReq;
      const ruleId = row === 'outside' ? 'S1-full-height' : isEnd ? 'S2-inside-stop-end' : 'S3-intermediate-inside';
      const label = row === 'outside' ? 'Outside standard' : isEnd ? 'Inside stop-end standard' : 'Intermediate inside standard';
      const why = full
        ? `needs ${fmtM(req)}${!isEnd && row === 'inside' ? ' (inside guardrail fixed to the inside standards, so full height)' : ''} (${topGuarded === topBoarded ? 'top boarded lift' : 'top lift (single guardrail)'} at ${fmtM(levels[topGuarded])} + ${fmtM(P.handrailAllowanceMm)} for handrails)`
        : levels[topBoarded] + P.intermediateInsideProjectionMm >= topLevel + P.topLiftConnectionMm
          ? `needs ${fmtM(req)} (top boarded lift at ${fmtM(levels[topBoarded])} + ${P.intermediateInsideProjectionMm}mm; no handrail on intermediate inside standards)`
          : `needs ${fmtM(req)} (top lift at ${fmtM(topLevel)} + ${P.topLiftConnectionMm}mm connection)`;
      const x = pairX[i];
      const pieces: { id: string; z0: number; z1: number; ft: number }[] = [];
      const checker = (i + (row === 'inside' ? 1 : 0)) % 2 === 0; // A at outside pair 1, alternating along and across rows
      const threeLift = P.threeLiftPatternFt[checker ? 'a' : 'b'];
      const useThreeLift = input.lifts === 3 && totalMm(threeLift) >= fullReq - EPS_MM && totalMm(threeLift) >= req - EPS_MM;
      const single = useThreeLift ? undefined : shortestStock(req, tubeStock);
      let fts: number[];
      let mode: 'single' | 'three' | 'general';
      if (useThreeLift) {
        fts = [...threeLift];
        mode = 'three';
        threeLiftUsed = true;
      } else if (single !== undefined) {
        fts = [single];
        mode = 'single';
      } else {
        mode = 'general';
        anyJointed = true;
        const maxFt = Math.max(...tubeStock);
        const starter = checker ? P.staggerStarterFt.a : P.staggerStarterFt.b;
        fts = [starter];
        let reached = ftToMm(starter);
        while (req - reached > ftToMm(maxFt) + EPS_MM) {
          fts.push(maxFt);
          reached += ftToMm(maxFt);
        }
        fts.push(shortestStock(req - reached, tubeStock)!);
      }
      let z = 0;
      fts.forEach((ft, k) => {
        let reason: string;
        let rid = ruleId;
        if (mode === 'single') reason = `${label} at pair ${pair}: ${why}; shortest stock tube that reaches is ${fmtFt(ft)} (${fmtM(ftToMm(ft))}).`;
        else if (mode === 'three') {
          rid = 'S5-three-lift-pattern';
          reason = k === 0
            ? `${label} at pair ${pair}: 3-lift job, owner's pattern 16/10 with the opposite on top: ${fmtFt(ft)} starter (${checker ? '16ft' : '10ft'} position in the checkerboard); ${why}.`
            : `${label} at pair ${pair}: the opposite on top: ${fmtFt(ft)} on the ${fmtFt(fts[0])} starter, ${fmtRun(fts)} = ${fmtM(totalMm(fts))} ≥ ${fmtM(req)}; joint at ${fmtM(z)}.`;
        } else {
          rid = k === 0 ? 'S5b-stagger-general' : ruleId;
          reason = k === 0
            ? `${label} at pair ${pair}: ${why}, more than one tube, so joints are staggered: ${fmtFt(ft)} starter (alternating ${P.staggerStarterFt.a}ft/${P.staggerStarterFt.b}ft).`
            : `${label} at pair ${pair}: extension ${k} (${fmtFt(ft)}) from ${fmtM(z)}; ${fmtRun(fts)} = ${fmtM(totalMm(fts))} ≥ ${fmtM(req)}.`;
        }
        const id = add({ kind: 'tube', role: 'standard', stockFt: ft, lengthMm: ftToMm(ft), requiredMm: req,
          position: { row, pair, xMm: x, zMm: z, note: fts.length === 1 ? label : `${label} ${k === 0 ? 'starter' : `extension ${k}`}` },
          ruleId: rid, reason });
        pieces.push({ id, z0: z, z1: z + ftToMm(ft), ft });
        z += ftToMm(ft);
      });
      for (let k = 1; k < pieces.length; k++) {
        fit(P.standardJoint, [pieces[k - 1].id, pieces[k].id], 'S6-standard-joint',
          `Joint in ${label.toLowerCase()} at pair ${pair}, ${fmtM(pieces[k].z0)} above base.`, { row, pair, xMm: x, zMm: pieces[k].z0 });
      }
      standardPieces[row][i] = pieces;
    }
  }
  if (threeLiftUsed)
    flag({ level: 'info', ruleId: 'S5-three-lift-pattern',
      message: `3-lift standards: your pattern 16+10 / 10+16 (26ft, ${fmtM(totalMm(P.threeLiftPatternFt.a))}) on every standard, joints 6ft apart; required ${fmtM(fullReq)}.` });
  if (input.lifts === 3 && !threeLiftUsed)
    flag({ level: 'warning', ruleId: 'S5-three-lift-pattern',
      message: `3-lift job needs ${fmtM(fullReq)}, more than your 26ft 16/10 pattern reaches (${fmtM(totalMm(P.threeLiftPatternFt.a))}), so the general rule was used. Check the standards.` });
  if (anyJointed) {
    flag({ level: 'info', ruleId: 'S5b-stagger-general',
      message: `Standards need joints (${fmtM(fullReq)} required). Starters alternate ${P.staggerStarterFt.a}ft/${P.staggerStarterFt.b}ft (as in your 3-lift pattern), then 21ft extensions and the shortest top tube. (owner-confirmed).` });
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
      flag({ level: 'warning', ruleId: 'L7-tube-selection',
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
  // Stock tube, or a butt (cut to any length) when the piece is shorter than any stock tube.
  const tubeFor = (req: number): { ft: number; mm: number; buttIn?: number; label: string } => {
    const inches = Math.max(1, Math.ceil((req - EPS_MM) / 25.4));
    if (P.useButts && inches < Math.min(...tubeStock) * 12) {
      return { ft: inches / 12, mm: inches * 25.4, buttIn: inches, label: buttLabel(inches) };
    }
    const ft = shortestStock(req, tubeStock)!;
    return { ft, mm: ftToMm(ft), label: fmtFt(ft) };
  };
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

  // ---- Kicker lift (optional, owner t80). Default on, matching saved jobs. ----
  if (kickerWanted) {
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
    flag({ level: 'info', ruleId: 'K4-boxed-handrail',
      message: 'Kicker boxed handrail = the base-lift guardrail (SG4:22 p35), protecting people on the ground: 2 longitudinal + 2 stop-end tubes, a double at each standard.' });
  }
  flag({ level: 'info', ruleId: 'H6-kicker-intermediate', message: 'No intermediate handrail at the kicker: the boxed handrail blocks you, and lift 1\'s guardrails go in first as the advance guardrail, fitted from scaff steps (owner).' });
  }
  if (input.lifts >= 1 && input.scaffSteps !== false)
    add({ kind: 'equipment', role: 'scaff-steps', position: {}, ruleId: 'H6b-scaff-steps',
      reason: 'Scaff steps ticked: for fitting the advance guardrail from below after the kicker lift (owner). Tick box, no quantity.' });

  // ---- 13 (planned first, used by 9–11). Access plan -------------------------
  const landing = boarded[0];
  const ladder = input.ladder;
  const frontEnd: 'left' | 'right' | undefined = ladder === 'front-left' ? 'left' : ladder === 'front-right' ? 'right' : undefined;
  const stopEndAccess: 'left' | 'right' | undefined = ladder === 'stop-end-left' ? 'left' : ladder === 'stop-end-right' ? 'right' : undefined;
  const openingMm = ftToMm(P.ladderOpeningFt);
  // Access at each boarded lift. Owner t64: a ladder from the front or a stop end gets a gate; only through the lift gets a hatch.
  const groundEnd: 'left' | 'right' = frontEnd ?? stopEndAccess ?? 'left';
  type LiftAccess = 'front' | 'stop-end' | 'internal';
  const accessAt: Record<number, { kind: LiftAccess; end: 'left' | 'right' }> = {};
  if (ladder !== 'none') {
    if (frontEnd) accessAt[landing] = { kind: 'front', end: frontEnd };
    else if (stopEndAccess) accessAt[landing] = { kind: 'stop-end', end: stopEndAccess };
    else if (ladder === 'internal') accessAt[landing] = { kind: 'internal', end: groundEnd };
    if (input.hatchPlan) {
      for (const h of input.hatchPlan.filter((p) => boarded.includes(p.lift) && p.lift > landing))
        accessAt[h.lift] = { kind: h.access ?? 'internal', end: h.end };
    } else {
      // Alternate ends as before: when the landing itself is a hatch, it takes the first slot (same end as the ground entry).
      const upper = boarded.filter((l) => l > landing);
      const startFar = ladder === 'internal' ? groundEnd : groundEnd === 'left' ? 'right' : 'left';
      upper.forEach((l, k) => {
        const i = ladder === 'internal' ? k + 1 : k;
        accessAt[l] = { kind: 'internal', end: i % 2 === 0 ? startFar : startFar === 'left' ? 'right' : 'left' };
      });
    }
  }
  const hatchEnd: Record<number, 'left' | 'right'> = {};
  for (const [l, a] of Object.entries(accessAt)) hatchEnd[Number(l)] = a.end;
  const hatchLifts = Object.keys(accessAt).map(Number).filter((l) => accessAt[l].kind === 'internal').sort((a, b) => a - b);
  const hasAccess = (lift: number) => accessAt[lift] !== undefined;

  // ---- Lifts 1..n -----------------------------------------------------------
  const boardSel = selectRun(L, boardStock, { maxOverrunMm: P.maxTubeOverrunMm, preference: 'even' });
  if (!boardSel.withinLimit)
    flag({ level: 'warning', ruleId: 'B3-board-selection',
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
    const target = Math.min(P.boardSupportTargetMm[input.duty], P.boardSupportMaxMm[input.duty]);
    const intervals = Math.max(1, Math.ceil((clear - EPS_MM) / target));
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
      flag({ level: 'info', ruleId: 'L5-unboarded-lift',
        message: `Lift ${lift} is unboarded: ledgers, structural transoms, bracing${P.singleGuardrailOnUnboarded ? ' and a single guardrail' : ''}.` });
      if (P.singleGuardrailOnUnboarded) {
        const label = `Lift ${lift} outside single guardrail`;
        const pieces = layRun({ role: 'handrail', ruleId: 'H1b-single-guardrail', lift, row: 'outside', fromX: 0, toX: L, reverse: lift % 2 === 0,
          maxOverrunMm: P.maxTubeOverrunMm, label, z });
        for (let i = 0; i < nPairs; i++)
          fit('double', [pieceAt(pieces, pairX[i]), standardAt('outside', i, z + P.handrailAllowanceMm / 2)], 'H1b-single-guardrail',
            `${label} to outside standard at pair ${i + 1}.`, { lift, row: 'outside', pair: i + 1, xMm: pairX[i] });
        for (const end of ['left', 'right'] as const) {
          const i = end === 'left' ? 0 : nPairs - 1;
          const id = add({ kind: 'tube', role: 'stop-end-handrail', stockFt: endTubeFt, lengthMm: ftToMm(endTubeFt), requiredMm: endTubeReq,
            position: { lift, end, pair: i + 1 }, ruleId: 'H1b-single-guardrail',
            reason: `Lift ${lift} (unboarded) ${end} stop-end single guardrail across ${fmtM(endTubeReq)} → ${fmtFt(endTubeFt)}.` });
          for (const row of ['outside', 'inside'] as Row[])
            fit('double', [id, standardAt(row, i, z + P.handrailAllowanceMm / 2)], 'H1b-single-guardrail',
              `Lift ${lift} ${end} stop-end single guardrail to ${row} stop-end standard.`, { lift, row, end, pair: i + 1 });
        }
      }
      if (gapOver) {
        const label = `Lift ${lift} inside single guardrail`;
        const pieces = layRun({ role: 'inside-handrail', ruleId: 'H5-inside-guardrail', lift, row: 'inside', fromX: 0, toX: L, reverse: lift % 2 === 1,
          maxOverrunMm: P.maxTubeOverrunMm, label, z });
        for (let i = 0; i < nPairs; i++)
          fit('double', [pieceAt(pieces, pairX[i]), standardAt('inside', i, z + P.handrailAllowanceMm / 2)], 'H5-inside-guardrail',
            `${label} to inside standard at pair ${i + 1} (unboarded lift: no inside boards).`, { lift, row: 'inside', pair: i + 1, xMm: pairX[i] });
      }
      continue;
    }
    const acc = accessAt[lift];
    const frontOpening = acc?.kind === 'front';
    const stopEndOpen = acc?.kind === 'stop-end' ? acc.end : undefined;
    const accessEnd = acc?.end;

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
          : `Lift ${lift} board-support transom ${idx + 1}: ${fmtFt(seg.ft)} board length needs ${supportsFor(seg.ft)} supports (≤${Math.min(P.boardSupportTargetMm[input.duty], P.boardSupportMaxMm[input.duty])}mm apart, ${P.boardOverhangMm}mm overhang).` });
      for (const row of ['inside', 'outside'] as Row[])
        fit('wrap', [id, pieceAt(ledgers[lift][row], x)], 'B1-board-support', `Lift ${lift} board-support transom ${idx + 1} to ${row} ledger.`,
          { lift, row, xMm: x, zMm: z });
    });
    if (segments.length > 1)
      flag({ level: 'info', ruleId: 'B2-butt-joints',
        message: `Boards ${fmtRun(boardSel.pieces)}: each board end at a butt joint has its own support transom (${supports.length} per boarded lift).` });

    // 9. Platform boards, with hatch boards replacing (not adding to) full boards
    const hatchHere = hatchLifts.includes(lift);
    let hEnd = hatchEnd[lift];
    let hatchSegIdx = -1;
    let shortPieces: number[] | undefined;
    const hatchRemainMm = (segFt: number) => ftToMm(segFt) - ftToMm(P.hatchOpeningFt);
    const shortFor = (segFt: number) => (hatchRemainMm(segFt) > EPS_MM ? shortBoardRun(hatchRemainMm(segFt), boardStock, P.maxTubeOverrunMm) : undefined);
    if (hatchHere) {
      const endSeg = (e: 'left' | 'right') => (e === 'left' ? 0 : segments.length - 1);
      const other = hEnd === 'left' ? 'right' : 'left';
      if (shortFor(segments[endSeg(hEnd)].ft) !== undefined) hatchSegIdx = endSeg(hEnd);
      else if (shortFor(segments[endSeg(other)].ft) !== undefined) {
        flag({ level: 'warning', ruleId: 'B7-hatch',
          message: `Lift ${lift}: the ${segments[endSeg(hEnd)].ft}ft board at the ${hEnd} end is too short for a ${P.hatchOpeningFt}ft hatch, so the hatch is at the ${other} end (hatches no longer alternate).` });
        hEnd = other;
        hatchSegIdx = endSeg(other);
      }
      if (hatchSegIdx >= 0) shortPieces = shortFor(segments[hatchSegIdx].ft);
      else
        flag({ level: 'unsupported', ruleId: 'B7-hatch', message: `Lift ${lift}: a ${P.hatchOpeningFt}ft hatch does not fit in the end board lengths (${fmtRun(boardSel.pieces)}); hatch boards not calculated.` });
    }
    const hatchPositions = hatchHere
      ? Array.from({ length: Math.min(P.hatchBoardsPerHatch, nPos) }, (_, k) => Math.max(1, input.outsideBoards - k))
      : [];
    const hatchBoardIds: string[] = [];
    const shortDeck: { id: string; ft: number }[] = [];
    for (let pos = 1; pos <= nPos; pos++) {
      const where = pos <= input.outsideBoards ? `outside platform position ${pos}` : `inside board ${pos - input.outsideBoards}`;
      segments.forEach((seg, k) => {
        if (k === hatchSegIdx && hatchPositions.includes(pos) && shortPieces !== undefined) {
          const need = hatchRemainMm(seg.ft);
          shortPieces.forEach((ft, i) => {
            const id = add({ kind: 'board', role: 'hatch-board', stockFt: ft, lengthMm: ftToMm(ft), requiredMm: need, replacesFt: seg.ft,
              position: { lift, boardPos: pos, xMm: seg.start, end: hEnd, note: shortPieces!.length > 1 ? `piece ${i + 1} of ${shortPieces!.length}` : undefined }, ruleId: 'B7-hatch',
              reason: `Lift ${lift} ladder hatch (${hEnd} end): replaces a ${fmtFt(seg.ft)} board at ${where} with ${fmtRun(shortPieces!)} short boards, leaving a ${P.hatchOpeningFt}ft opening.` });
            hatchBoardIds.push(id);
          });
        } else {
          const pid = add({ kind: 'board', role: 'platform-board', stockFt: seg.ft, lengthMm: ftToMm(seg.ft), requiredMm: L,
            position: { lift, boardPos: pos, xMm: seg.start }, ruleId: 'B4-platform-boards',
            reason: `Lift ${lift} ${where}: board run of ${fmtM(L)} → ${fmtRun(boardSel.pieces)}.` });
          if (seg.ft < P.brcBoardsBelowFt) shortDeck.push({ id: pid, ft: seg.ft });
        }
      });
    }
    // BRCs (B8, owner): 1 for every 2 platform boards shorter than 13ft; 13ft boards need none.
    // Hatch boards are paired with each other first, then the other short boards.
    const hatchFtById = Object.fromEntries(components.filter((c) => hatchBoardIds.includes(c.id)).map((c) => [c.id, c.stockFt ?? 0]));
    const brcBoards = [...hatchBoardIds.map((id) => ({ id, ft: hatchFtById[id] ?? 0, hatch: true })), ...shortDeck.map((b) => ({ ...b, hatch: false }))]
      .filter((b) => b.ft < P.brcBoardsBelowFt);
    for (let k = 0; k < brcBoards.length; k += P.boardsPerBrc) {
      const grp = brcBoards.slice(k, k + P.boardsPerBrc);
      fit('brc', grp.map((b) => b.id), 'B8-brc',
        `Lift ${lift}: one BRC per ${P.boardsPerBrc} boards shorter than ${P.brcBoardsBelowFt}ft (${brcBoards.length} on this lift: ${brcBoards.map((b) => fmtFt(b.ft) + (b.hatch ? ' hatch' : '')).join(', ')}).`,
        { lift, ...(grp.every((b) => b.hatch) ? { end: hEnd } : {}) });
    }
    if (hatchHere && shortPieces !== undefined)
      add({ kind: 'equipment', role: 'ladder-hatch', position: { lift, end: hEnd, access: 'internal' }, ruleId: 'A8-hatch-unit',
        reason: `Lift ${lift}: ladder hatch opening at the ${hEnd} end for the ladder from below.` });

    // 10. Toe boards
    const toeFrom = frontOpening && accessEnd === 'left' ? openingMm : 0;
    const toeTo = frontOpening && accessEnd === 'right' ? L - openingMm : L;
    const toeSel = selectRun(toeTo - toeFrom, boardStock, { maxOverrunMm: frontOpening ? P.maxOpeningIntrusionMm : P.maxTubeOverrunMm, preference: 'even' });
    // Lay the toe boards in the order that lands the most joints on standards (fewest droppers, H4).
    // With the opening on the right, the run is laid back from the opening edge so any overrun is at the closed end.
    const toeStart = frontOpening && accessEnd === 'right' ? toeTo - totalMm(toeSel.pieces) : toeFrom;
    const toeOrder = (() => {
      const perms = (a: number[]): number[][] => (a.length <= 1 ? [a] : a.flatMap((v, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [v, ...p])));
      const cands = toeSel.pieces.length <= 5 ? perms(toeSel.pieces) : [toeSel.pieces, [...toeSel.pieces].reverse()];
      const near = (x: number) => pairX.some((px) => Math.abs(px - x) <= P.toeBoardEndAtStandardMm + EPS_MM);
      let best = toeSel.pieces;
      let bestScore = Infinity;
      for (const c of cands) {
        let x = toeStart;
        let score = 0;
        for (let k = 0; k < c.length - 1; k++) {
          x += ftToMm(c[k]);
          if (!near(x)) score++;
        }
        if (score < bestScore) {
          bestScore = score;
          best = c;
        }
      }
      return best;
    })();
    const toePieces: RunPiece[] = [];
    {
      let x = toeStart;
      for (const ft of toeOrder) {
        toePieces.push({ start: x, end: x + ftToMm(ft), ft, id: add({ kind: 'board', role: 'toe-board', stockFt: ft, lengthMm: ftToMm(ft), requiredMm: toeTo - toeFrom,
          position: { lift, row: 'outside', xMm: x }, ruleId: 'B5-outside-toe-board',
          reason: `Lift ${lift} outside toe board: ${fmtM(toeTo - toeFrom)}${frontOpening ? ` (run less the ${P.ladderOpeningFt}ft ladder opening)` : ''} → ${fmtRun(toeSel.pieces)}.` }) });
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
    const railFrom = frontOpening && accessEnd === 'left' ? openingMm : 0;
    const railTo = frontOpening && accessEnd === 'right' ? L - openingMm : L;
    const rails: Record<'handrail' | 'intermediate-handrail', RunPiece[]> = { handrail: [], 'intermediate-handrail': [] };
    for (const role of ['handrail', 'intermediate-handrail'] as const) {
      const label = `Lift ${lift} outside ${role === 'handrail' ? 'main handrail' : 'intermediate handrail'}`;
      // lay from the closed end so any overrun is at the opening (limited by maxOpeningIntrusionMm)
      const pieces = layRun({ role, ruleId: 'H1-outside-handrails', lift, row: 'outside', fromX: railFrom, toX: railTo,
        reverse: frontOpening ? accessEnd === 'left' : lift % 2 === 0,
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

    // Droppers (H4, owner-confirmed): every toe-board end that does not land at a standard gets one.
    const addDropper = (where: string, railIds: string[], toeIdsHere: string[], pos: Position) => {
      const id = add({ kind: 'tube', role: 'dropper', stockFt: P.dropperTubeFt, lengthMm: ftToMm(P.dropperTubeFt), position: pos, ruleId: 'H4-droppers',
        reason: `Lift ${lift} dropper ${where} so the toe board is fixed at that end (owner: ${P.dropperTubeFt}ft tube, 2 doubles, 1 wrap).` });
      for (const r of railIds) fit('double', [id, r], 'H4-droppers', `Lift ${lift} dropper ${where} to handrail.`, pos);
      fit('wrap', [id, ...toeIdsHere], 'H4-droppers', `Lift ${lift} dropper ${where}: wrap for the toe board${toeIdsHere.length > 1 ? 's (both butting ends)' : ''}.`, pos);
    };
    const tol = P.toeBoardEndAtStandardMm;
    const standardWithin = (from: number, to: number) => pairX.some((x) => x >= Math.min(from, to) - EPS_MM && x <= Math.max(from, to) + EPS_MM);
    const outsideRailAt = (x: number) => (['handrail', 'intermediate-handrail'] as const).map((r) => pieceAt(rails[r], x));
    toePieces.forEach((tp, k) => {
      // left end: the run's outer end sits at the end standard; otherwise needs a standard within tol inside the board
      const leftOuter = k === 0 && !(frontOpening && accessEnd === 'left');
      const rightOuter = k === toePieces.length - 1 && !(frontOpening && accessEnd === 'right');
      if (k === 0 && !leftOuter && !standardWithin(tp.start, tp.start + tol))
        addDropper(`at the ladder opening edge (${fmtM(tp.start)})`, outsideRailAt(tp.start), [tp.id], { lift, xMm: tp.start, row: 'outside' });
      if (k === toePieces.length - 1 && !rightOuter && !standardWithin(tp.end - tol, tp.end))
        addDropper(`at the ladder opening edge (${fmtM(tp.end)})`, outsideRailAt(Math.min(tp.end, railTo) - 1), [tp.id], { lift, xMm: tp.end, row: 'outside' });
      if (k < toePieces.length - 1) {
        const nx = toePieces[k + 1];
        // a joint within tol of a standard has both board ends fixed at that standard
        if (!standardWithin(tp.end - tol, tp.end + tol))
          addDropper(`at the toe-board joint (${fmtM(tp.end)})`, outsideRailAt(tp.end), [tp.id, nx.id],
            { lift, xMm: tp.end, row: 'outside' });
      }
    });
    for (const end of ['left', 'right'] as const) {
      // stop-end toe board: outside end at the outside standard; inside end past the inside standard by the inside boards
      if (stopRails[end] && stopToe[end] && insideWidth > tol)
        addDropper(`at the ${end} stop end (toe board ${fmtM(insideWidth)} past the inside standard)`, stopRails[end]!, [stopToe[end]!], { lift, end });
    }

    // Toe-board fixings (B9, owner t117): 2 wraps on every toe board, any size. Not toe-board clips.
    const allToes = [...toePieces.map((t) => ({ id: t.id, ft: t.ft })), ...(['left', 'right'] as const).filter((e) => stopToe[e]).map((e) => ({ id: stopToe[e]!, ft: stopEndBoardFt }))];
    for (const t of allToes)
      for (let k = 0; k < P.clipsPerToeBoard; k++)
        fit('wrap', [t.id], 'B9-toe-board-clips',
          `Lift ${lift}: ${P.clipsPerToeBoard} wraps on every toe board, any size (this ${fmtFt(t.ft)} toe board).`, { lift });

    // Inside guardrail (H5) when the gap to the building is over 225mm
    let insideRailsHere = false;
    if (gapOver) {
      insideRailsHere = true;
      for (const role of ['inside-handrail', 'inside-intermediate-handrail'] as const) {
        const label = `Lift ${lift} inside ${role === 'inside-handrail' ? 'main' : 'intermediate'} guardrail`;
        const pieces = layRun({ role, ruleId: 'H5-inside-guardrail', lift, row: 'inside', fromX: 0, toX: L, reverse: lift % 2 === 1, maxOverrunMm: P.maxTubeOverrunMm, label, z });
        if (railsOnInsideStandards) {
          for (let i = 0; i < nPairs; i++)
            fit('double', [pieceAt(pieces, pairX[i]), standardAt('inside', i, z + P.handrailAllowanceMm / 2)], 'H5-inside-guardrail',
              `${label} to inside standard at pair ${i + 1} (based out).`, { lift, row: 'inside', pair: i + 1, xMm: pairX[i] });
        } else {
          for (const end of ['left', 'right'] as const) {
            const stop = stopRails[end];
            const target = stop ? stop[role === 'inside-handrail' ? 0 : 1] : standardAt('inside', end === 'left' ? 0 : nPairs - 1, z + P.handrailAllowanceMm / 2);
            fit('double', [pieceAt(pieces, end === 'left' ? 0 : L - 1), target], 'H5-inside-guardrail',
              `${label} off the ${end} stop end${stop ? ' guardrail' : ' (stop end open for the ladder: to the inside stop-end standard)'}.`, { lift, row: 'inside', end });
          }
        }
      }
    }

    // Ladder top at this landing: halo set out from the ladder position (A9), and behind the ladder
    // 2 inside handrails + a little sole board + a dropper (A10, owner).
    if (frontOpening || stopEndOpen) {
      const end = accessEnd!;
      const endI = end === 'left' ? 0 : nPairs - 1;
      const haloPos = { lift, end, row: 'outside' as Row, access: (frontOpening ? 'front' : 'stop-end') as 'front' | 'stop-end' };
      const where = frontOpening ? `front, ${end} end` : `${end} stop end`;
      // Front ladder: front tube parallel to the face across the ladder. Stop-end ladder: front tube across
      // the stop end, reaching both end standards (returns fix to the outside and inside end standard).
      const frontReq = frontOpening
        ? openingMm + 2 * P.haloSideClearanceMm
        : Math.max(openingMm + 2 * P.haloSideClearanceMm, rowSpacing + 2 * P.transomProjectionMm);
      const retReq = P.haloDepthMm + 2 * P.transomProjectionMm;
      const front = tubeFor(frontReq);
      const ret = tubeFor(retReq);
      const haloIds: Record<string, string> = {};
      for (const h of ['main', 'intermediate'] as const) {
        for (const part of ['return-a', 'front', 'return-b'] as const) {
          const t = part === 'front' ? front : ret;
          const req = part === 'front' ? frontReq : retReq;
          const what = part === 'front'
            ? frontOpening
              ? `front tube parallel to the face, across the ladder (${P.ladderOpeningFt}ft opening + ${P.haloSideClearanceMm}mm each side)`
              : `front tube across the stop end, reaching both end standards (larger of ${P.ladderOpeningFt}ft opening + ${P.haloSideClearanceMm}mm each side and ${rowSpacing}mm row spacing + ${P.transomProjectionMm}mm each end)`
            : `return out round the ladder (${P.haloDepthMm}mm out + ${P.transomProjectionMm}mm each end)`;
          haloIds[`${h}-${part}`] = add({ kind: 'tube', role: 'halo-rail', stockFt: t.ft, lengthMm: t.mm, buttIn: t.buttIn, requiredMm: req, position: { ...haloPos, note: `${h} ${part}` }, ruleId: 'A9-halo',
            reason: `Lift ${lift} ladder halo (ladder at the ${where}), ${h} guardrail height, ${what}: ${fmtM(req)} → ${t.label}${t.buttIn ? ' (butt: shorter than any stock tube, cut to size)' : ''}.` });
        }
        const zh = z + P.handrailAllowanceMm / 2;
        const aTarget = standardAt('outside', endI, zh);
        const bTarget = frontOpening ? outsideRailAt(accessEnd === 'left' ? railFrom : railTo - 1)[h === 'main' ? 0 : 1] : standardAt('inside', endI, zh);
        const conns: [string, string, string][] = [
          [haloIds[`${h}-return-a`], aTarget, 'return to the outside end standard'],
          [haloIds[`${h}-return-a`], haloIds[`${h}-front`], 'front to return (corner)'],
          [haloIds[`${h}-front`], haloIds[`${h}-return-b`], 'front to return (corner)'],
          [haloIds[`${h}-return-b`], bTarget, frontOpening ? 'return to the outside guardrail at the opening edge' : 'return to the inside end standard'],
        ];
        for (const [x, y, what] of conns) fit('double', [x, y], 'A9-halo', `Lift ${lift} halo (${h}, ladder at the ${where}): ${what}.`, haloPos);
      }
      let behind = '';
      if (input.insideBoards > 0 && frontOpening) {
        // Owner (t20, t21): a front ladder in the end bay needs no small handrails, dropper or little sole board behind
        // it: the stop-end handrails close the gap, and the toe board there fixes to both stop-end uprights (pair 1 or the last pair).
        flag({ level: 'info', ruleId: 'A10-ladder-inside-rail',
          message: `Lift ${lift}: front ladder in the end bay: the ${end} stop-end handrails close the gap behind the ladder and the toe board fixes to both stop-end uprights, so no small handrails, dropper or little sole board there (owner).` });
      } else if (input.insideBoards > 0) {
        if (insideRailsHere)
          flag({ level: 'info', ruleId: 'A10-ladder-inside-rail', message: `Lift ${lift}: the full inside guardrail (main + intermediate) already covers the gap behind the ladder, so no separate short inside handrails.` });
        else {
          const req = openingMm + P.ladderInsideRailClearanceMm;
          const t = tubeFor(req);
          const zh = z + P.handrailAllowanceMm / 2;
          const railIds: string[] = [];
          // Owner (side-ladder photo, t18): near end of each handrail to the corner (stop-end) upright on a double,
          // far end to the dropper on a double. The dropper is the short upright: no extra upright, no other fixing.
          (['main', 'intermediate'] as const).forEach((h, k) => {
            const id = add({ kind: 'tube', role: k === 0 ? 'inside-handrail' : 'inside-intermediate-handrail', stockFt: t.ft, lengthMm: t.mm, buttIn: t.buttIn, requiredMm: req,
              position: { lift, end, row: 'inside' }, ruleId: 'A10-ladder-inside-rail',
              reason: `Lift ${lift}: ${h} inside handrail behind the ladder over the ${input.insideBoards} inside board(s) (owner: always 2 handrails), from the corner upright to the dropper: ladder opening + ${P.ladderInsideRailClearanceMm}mm = ${fmtM(req)} → ${t.label}.` });
            railIds.push(id);
            fit('double', [id, standardAt('inside', endI, zh)], 'A10-ladder-inside-rail',
              `Lift ${lift} ${h} inside handrail behind the ladder: near end to the corner (stop-end) upright.`, { lift, end, row: 'inside' });
          });
          const sole = add({ kind: 'equipment', role: 'ladder-sole-board', position: { lift, end, row: 'inside' }, ruleId: 'A10-ladder-inside-rail',
            reason: `Lift ${lift}: little sole board behind the ladder, used as the toe board at the inside edge (owner).` });
          const did = add({ kind: 'tube', role: 'dropper', stockFt: P.dropperTubeFt, lengthMm: ftToMm(P.dropperTubeFt), position: { lift, end, row: 'inside' }, ruleId: 'A10-ladder-inside-rail',
            reason: `Lift ${lift}: dropper behind the ladder: the short upright the two handrails end on, holding the little sole board (owner: ${P.dropperTubeFt}ft tube).` });
          railIds.forEach((r, k) => fit('double', [did, r], 'A10-ladder-inside-rail',
            `Lift ${lift} ${k === 0 ? 'main' : 'intermediate'} inside handrail behind the ladder: far end to the dropper.`, { lift, end, row: 'inside' }));
          fit('wrap', [did, sole], 'A10-ladder-inside-rail', `Lift ${lift} dropper behind the ladder: wrap for the little sole board.`, { lift, end, row: 'inside' });
          for (let k = 0; k < P.clipsPerToeBoard; k++)
            fit('wrap', [sole], 'B9-toe-board-clips', `Lift ${lift}: ${P.clipsPerToeBoard} wraps on the little sole board behind the ladder (owner: it is a toe board; fixings are wraps).`, { lift, end, row: 'inside' });
          behind = `; behind the ladder: 2 × ${t.label} inside handrails (corner upright to dropper, a double each end), 1 little sole board as a toe board (2 wraps), 1 dropper (${P.dropperTubeFt}ft, 1 wrap)`;
        }
      }
      flag({ level: 'warning', ruleId: 'A9-halo', questionId: 'Q1',
        message: `Ladder halo at lift ${lift}, set out for the ladder at the ${where}: 6 tubes (2 × ${front.label} front${frontOpening ? ' parallel to the face' : ' across the stop end'}, 4 × ${ret.label} returns) and 8 doubles${behind}. Please check the halo for this ladder position.` });
    } else if (acc?.kind === 'internal') {
      flag({ level: 'info', ruleId: 'A9-halo', message: `Lift ${lift}: through-lift ladder comes up through a hatch, so no halo (hatch only, no extra handrail).` });
    }
  }

  // ---- 12. Bracing -------------------------------------------------------------
  // Owner t64: double/swivel = a double at the top on the ledger, and a swivel at the bottom on the upright, close to the boards.
  // The count is still one of each. Sway braces stay swivel/swivel (owner t64).
  const toFittings = (c: string | undefined, dflt: BraceFittings): BraceFittings => {
    if (c === 'double-double') return { lower: 'double', upper: 'double' };
    if (c === 'swivel-swivel') return { lower: 'swivel', upper: 'swivel' };
    if (c === 'double-swivel') return { lower: 'swivel', upper: 'double' };
    return dflt;
  };
  const boardedBraceF = toFittings(input.braces?.boarded, P.boardedBraceFittings);
  const unboardedBraceF = toFittings(input.braces?.unboarded, P.unboardedBraceFittings);
  const bracedPairs: number[] = [];
  for (let i = 0; i < nPairs; i += 2) bracedPairs.push(i);
  if (!bracedPairs.includes(nPairs - 1)) bracedPairs.push(nPairs - 1);
  for (const i of bracedPairs) {
    for (let lift = 1; lift <= input.lifts; lift++) {
      const h = levels[lift] - levels[lift - 1];
      const req = Math.hypot(rowSpacing, h) + 2 * P.braceEndAllowanceMm;
      const ft = shortestStock(req, tubeStock)!;
      const bottomBoarded = lift - 1 >= 1 && isBoarded(lift - 1);
      const touchesBoarded = bottomBoarded || isBoarded(lift);
      const fittings = touchesBoarded ? boardedBraceF : unboardedBraceF;
      const id = add({ kind: 'tube', role: 'ledger-brace', stockFt: ft, lengthMm: ftToMm(ft), requiredMm: req,
        position: { lift, pair: i + 1, xMm: pairX[i], zMm: levels[lift - 1] }, ruleId: 'BR1-ledger-brace-positions',
        reason: `Ledger brace at pair ${i + 1} (pattern 1, 3, 5 … + final pair), ${liftName(lift - 1).toLowerCase()} to lift ${lift}: diagonal ${fmtM(Math.hypot(rowSpacing, h))} + ${P.braceEndAllowanceMm}mm each end → ${fmtFt(ft)}.` });
      const ends = [
        { f: fittings.lower, z: levels[lift - 1], row: 'outside' as Row, lvl: lift - 1, which: 'lower' },
        { f: fittings.upper, z: levels[lift], row: 'inside' as Row, lvl: lift, which: 'upper' },
      ];
      for (const e of ends) {
        // a double clamps to the ledger; a swivel clamps to the standard
        const target = e.f === 'double' && ledgers[e.lvl]
          ? pieceAt(ledgers[e.lvl][e.row], pairX[i])
          : standardAt(e.row, i, e.z);
        fit(e.f, [id, target], 'BR2-ledger-brace-fittings',
          `Ledger brace at pair ${i + 1}, lift ${lift} (${touchesBoarded ? 'boarded' : 'unboarded'} lift): ${e.f} at the ${e.which} end${e.which === 'upper' && e.f === 'double' ? ', to the ledger' : e.which === 'lower' && e.f === 'swivel' ? ', to the upright, close to the boards' : e.f === 'swivel' ? ', to the standard' : ', right-angle coupler to the ledger'}.`,
          { lift, pair: i + 1, row: e.row, zMm: e.z });
      }
    }
  }
  const swaySets = Math.ceil(nBays / P.swayEveryBays);
  for (let s = 0; s < swaySets; s++) {
    const first = s * P.swayEveryBays;
    for (let lift = 1; lift <= input.lifts; lift++) {
      const b = first; // zig-zag (owner): same bay, direction alternates lift by lift
      const h = levels[lift] - levels[lift - 1];
      const req = Math.hypot(bays[b], h) + 2 * P.braceEndAllowanceMm;
      const ft = shortestStock(req, tubeStock);
      if (ft === undefined) {
        flag({ level: 'unsupported', ruleId: 'BR3-sway', message: `Sway brace in bay ${b + 1}, lift ${lift} is longer than any stock tube.` });
        continue;
      }
      const id = add({ kind: 'tube', role: 'sway-brace', stockFt: ft, lengthMm: ftToMm(ft), requiredMm: req,
        position: { lift, row: 'outside', xMm: pairX[b], zMm: levels[lift - 1], note: `bay ${b + 1}` }, ruleId: 'BR3-sway',
        reason: `Façade brace line ${s + 1} (zig-zag, one per ${P.swayEveryBays} bays), lift ${lift}, bay ${b + 1} rising ${lift % 2 === 1 ? 'left to right' : 'right to left'}: diagonal ${fmtM(Math.hypot(bays[b], h))} + ${P.braceEndAllowanceMm}mm each end → ${fmtFt(ft)}.` });
      const rising = lift % 2 === 1; // odd lifts rise left→right, even lifts right→left
      const ends = [
        { i: rising ? b : b + 1, z: levels[lift - 1] },
        { i: rising ? b + 1 : b, z: levels[lift] },
      ];
      ends.forEach((e, k) =>
        fit(P.swayBraceFittings[k], [id, standardAt('outside', e.i, e.z)], 'BR3-sway', `Sway brace bay ${b + 1}, lift ${lift}: ${P.swayBraceFittings[k]} to outside standard.`,
          { lift, row: 'outside', pair: e.i + 1, zMm: e.z }));
    }
  }
  flag({ level: 'info', ruleId: 'BR3-sway',
    message: `Façade bracing: ${swaySets} zig-zag line(s) (one per ${P.swayEveryBays} bays), one brace per lift up to the top lift, swivel to the standards.` });
  flag({ level: 'info', ruleId: 'BR2-ledger-brace-fittings',
    message: `Ledger braces at pairs ${bracedPairs.map((i) => i + 1).join(', ')} in every lift. Braces with an end on a boarded lift: ${boardedBraceF.lower} + ${boardedBraceF.upper}; unboarded panels: ${unboardedBraceF.lower} + ${unboardedBraceF.upper}.` });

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
      add({ kind: 'equipment', role: 'ladder', stockM: m, position: { lift: landing, end: groundEnd, ...(accessAt[landing] ? { access: accessAt[landing].kind } : {}) }, ruleId: 'A6-ladders',
        reason: `Ground to lift ${landing} landing (${fmtM(rise)}): ${fmtM(rise)} ÷ sin ${P.ladderAngleDeg}° + ${fmtM(P.ladderProjectionMm)} projection = ${fmtM(req)} → ${m}m ladder.` });
    if (landing > 1)
      flag({ level: 'info', ruleId: 'A1-landing', message: `Ladder goes straight to lift ${landing}; no gate at the bypassed unboarded lift(s) below.` });
    if (accessAt[landing]?.kind !== 'internal') {
      add({ kind: 'equipment', role: 'ladder-gate', position: { lift: landing, end: groundEnd, ...(accessAt[landing] ? { access: accessAt[landing].kind } : {}) }, ruleId: 'A2-gate',
        reason: `One gate at the ${frontEnd ? 'front' : 'stop-end'} ladder access on lift ${landing}.` });
      // A8: only the ground ladder gets an 8ft support tube.
      const supId = add({ kind: 'tube', role: 'ladder-support-tube', stockFt: P.ladderSupportTubeFt, lengthMm: ftToMm(P.ladderSupportTubeFt),
        position: { lift: landing, end: groundEnd }, ruleId: 'A7-ladder-support',
        reason: `Ladder-support tube at the ground ladder (taught front-entrance arrangement: ${P.ladderSupportTubeFt}ft).` });
      const i = groundEnd === 'left' ? 0 : nPairs - 1;
      const j = groundEnd === 'left' ? Math.min(1, nPairs - 1) : Math.max(nPairs - 2, 0);
      for (const k of [i, j])
        fit('double', [supId, standardAt('outside', k, levels[landing] - 500)], 'A7-ladder-support', 'Ladder-support tube fixing (2 doubles assumed).',
          { lift: landing, end: groundEnd });
      if (stopEndAccess)
        flag({ level: 'info', ruleId: 'A4-stop-end-access',
          message: `Stop-end access: on lift ${landing} the gate replaces the ${stopEndAccess} stop-end handrails and toe board; the ladder still gets its halo and the inside handrail behind it.` });
    } else {
      flag({ level: 'info', ruleId: 'A5-internal-access', message: 'Internal access: ground ladder through a hatch in the landing lift; hatches need no extra handrail, no gate or ladder-support tube.' });
    }
    // Ladders between boarded lifts. Owner t64: front or stop-end = a gate; through the lift = a hatch. No 8ft support tube above the ground ladder (A8).
    for (let k = 1; k < boarded.length; k++) {
      const from = boarded[k - 1];
      const to = boarded[k];
      const accTo = accessAt[to];
      if (!accTo) {
        flag({ level: 'info', ruleId: 'A6-ladders', message: `No ladder up to lift ${to} (as selected): no ladder, gate or hatch there.` });
        continue;
      }
      // Owner t66: do not add a ladder automatically. Access may come from the roof onto a higher lift and down, with none from the ground. Warn only, not an error.
      if (input.hatchPlan && from > landing && !hasAccess(from))
        flag({ level: 'info', ruleId: 'A6-ladders', message: `No ladder to lift ${from} from below. Check how access is reached (e.g. from roof).` });
      const r = levels[to] - levels[from];
      const { req: rq, m: mm } = ladderStock(r);
      if (mm === undefined) {
        flag({ level: 'unsupported', ruleId: 'A6-ladders', message: `Ladder from lift ${from} to ${to} needs ${fmtM(rq)}: longer than stock ladders.` });
        continue;
      }
      const how = accTo.kind === 'internal' ? 'through the hatch' : accTo.kind === 'front' ? `to the front gate (${accTo.end} end)` : `to the ${accTo.end} stop-end gate`;
      add({ kind: 'equipment', role: 'ladder', stockM: mm, position: { lift: to, end: accTo.end, access: accTo.kind }, ruleId: 'A6-ladders',
        reason: `Lift ${from} to lift ${to} ${how} (${fmtM(r)} rise ÷ sin ${P.ladderAngleDeg}° + ${fmtM(P.ladderProjectionMm)}) = ${fmtM(rq)} → ${mm}m ladder.` });
      // Owner t67: ladders should ideally go at the opposite end to the one below. Same end is allowed, with an info note, not an error.
      const belowLift = [...Object.keys(accessAt).map(Number), landing].filter((l) => l < to && accessAt[l]).sort((a, b) => b - a)[0];
      const below = belowLift !== undefined ? accessAt[belowLift] : accessAt[landing];
      if (below && below.end === accTo.end)
        flag({ level: 'info', ruleId: 'A6-ladders', message: `Lift ${to} ladder is at the same end as the one below. Ideally use the opposite end.` });
      if (accTo.kind !== 'internal') {
        add({ kind: 'equipment', role: 'ladder-gate', position: { lift: to, end: accTo.end, access: accTo.kind }, ruleId: 'A2-gate',
          reason: `One gate at the ${accTo.kind === 'front' ? 'front' : 'stop-end'} ladder access on lift ${to}.` });
        if (accTo.kind === 'stop-end')
          flag({ level: 'info', ruleId: 'A4-stop-end-access',
            message: `Stop-end access: on lift ${to} the gate replaces the ${accTo.end} stop-end handrails and toe board; the ladder still gets its halo and the inside handrail behind it.` });
      }
    }
    flag({ level: 'info', ruleId: 'A6-ladders', message: `Ladder lengths use 75° (1 in 4) and ${fmtM(P.ladderProjectionMm)} above the landing; ladder stock sizes 3–8m. Tie the ladders.` });
    if (ladder !== 'internal' && levels[landing] > P.externalLadderMaxMm + EPS_MM)
      flag({ level: 'warning', ruleId: 'A6b-ladder-limits',
        message: `External ladder to ${fmtM(levels[landing])}: NASC SG25 recommends external ladders only to the first and second lift (max ${fmtM(P.externalLadderMaxMm)}).` });
    for (let k = 1; k < boarded.length; k++)
      if (boarded[k] - boarded[k - 1] > P.internalLadderMaxLifts)
        flag({ level: 'warning', ruleId: 'A6b-ladder-limits',
          message: `Internal ladder from lift ${boarded[k - 1]} to ${boarded[k]} climbs more than ${P.internalLadderMaxLifts} lifts without a rest platform (NASC SG25).` });
    if (L > P.accessPointMaxSpacingMm)
      flag({ level: 'warning', ruleId: 'A6b-ladder-limits',
        message: `Run of ${fmtM(L)}: NASC SG25 advises access points no more than ${fmtM(P.accessPointMaxSpacingMm)} apart. Only one access point is calculated.` });
  }

  // ---- 15. Ties, rakers, extras -------------------------------------------------
  // Tie positions: estimate from public minimums (T1). Alternate lifts, ≤4m apart, first ≤3m, at ledger-braced pairs.
  const tieLifts: number[] = [];
  {
    // Greedy: tie at a lift when the next lift up would be too far above the last tie (or the base).
    let lastLevel = 0;
    for (let lift = 1; lift <= input.lifts; lift++) {
      const limit = tieLifts.length === 0 ? P.tieFirstMaxMm : P.tieMaxVerticalMm;
      const next = lift < input.lifts ? levels[lift + 1] : undefined;
      if ((next === undefined && tieLifts.length === 0) || (next !== undefined && next - lastLevel > limit + EPS_MM)) {
        tieLifts.push(lift);
        lastLevel = levels[lift];
      }
    }
    // Compliance sheet wording: "tied at alternate lifts ... and at the top lift".
    if (tieLifts[tieLifts.length - 1] !== input.lifts) tieLifts.push(input.lifts);
    if (levels[tieLifts[0]] > P.tieFirstMaxMm + EPS_MM)
      flag({ level: 'warning', ruleId: 'T1-ties', message: `First tie level ${fmtM(levels[tieLifts[0]])} is more than ${fmtM(P.tieFirstMaxMm)} above the base.` });
  }
  const tieEstimate = tieLifts.length * bracedPairs.length;
  const tieSlots: { lift: number; i: number }[] = [];
  for (const lift of tieLifts) for (const i of bracedPairs) tieSlots.push({ lift, i });
  const nTies = input.tiesWanted === false ? 0 : input.ties && input.ties > 0 ? input.ties : P.estimateTies ? tieEstimate : 0;
  const wallGap = input.insideGapMm ?? P.assumedWallGapMm;
  const offUprights = input.tieFixing === 'uprights';
  const tieBase = P.transomProjectionMm + rowSpacing + insideWidth + wallGap;
  const tieReq = tieBase + (offUprights ? P.tieUprightExtraMm : 0);
  const tieTube = shortestStock(tieReq, P.tieTubeStockFt);
  const fixingLabel = offUprights ? 'off the uprights' : 'off the ledgers';
  for (let k = 0; k < nTies; k++) {
    const slot = tieSlots[k % tieSlots.length];
    const pos: Position = { lift: slot.lift, pair: slot.i + 1, xMm: pairX[slot.i], zMm: levels[slot.lift] };
    const where = input.ties ? `tie ${k + 1} of ${nTies} (as entered; placed at the estimated positions in turn)` : `tie at lift ${slot.lift}, pair ${slot.i + 1}`;
    add({ kind: 'equipment', role: 'tie', position: pos, ruleId: 'T2-anchor-tie',
      reason: `Anchor tie (rawl plug/anchor into the wall): ${where}.` });
    if (tieTube === undefined) continue;
    const reach = `${P.transomProjectionMm}mm outside + ${rowSpacing}mm between rows + ${input.insideBoards} inside boards + ${wallGap}mm to the wall${input.insideGapMm === undefined ? ' (gap not entered: assumed)' : ''}${offUprights ? ` + ${P.tieUprightExtraMm}mm past the outside upright` : ''} = ${fmtM(tieReq)}`;
    // Owner t120: 6ft off the ledgers, 7ft off the uprights at a foot gap; never a board transom on wraps.
    const id = add({ kind: 'tube', role: 'tie-tube', stockFt: tieTube, lengthMm: ftToMm(tieTube), requiredMm: tieReq, position: pos, ruleId: 'T2-anchor-tie',
      reason: `Tie structural transom (its own tube, on doubles ${fixingLabel}), ${where}: ${reach} → ${fmtFt(tieTube)}.` });
    for (const row of ['outside', 'inside'] as Row[]) {
      const to = offUprights
        ? standardAt(row, slot.i, levels[slot.lift])
        : pieceAt(ledgers[slot.lift][row], pairX[slot.i]);
      fit('double', [id, to], 'T2-anchor-tie',
        `Tie structural transom to the ${row} ${offUprights ? 'standard (off the upright)' : 'ledger (under the ledger)'} (${where}).`, { ...pos, row });
    }
  }
  if (tieTube === undefined && nTies > 0)
    flag({ level: 'unsupported', ruleId: 'T2-anchor-tie', message: `Tie tube needs ${fmtM(tieReq)}: longer than any stock tube.` });
  if (input.tiesWanted === false)
    flag({ level: 'warning', ruleId: 'T1-ties', message: 'Ties set to No: no ties added. The scaffold must still be tied or otherwise stable (compliance sheet or design).' });
  else flag({ level: 'warning', ruleId: 'T1-ties',
    message: `Ties: ${input.ties ? `${input.ties} as entered` : `${tieEstimate} anchor ties at lifts ${tieLifts.join(', ')} × pairs ${bracedPairs.map((i) => i + 1).join(', ')} (estimated from public minimums)`}. The tie pattern must come from the compliance sheet or a design (sheeting, netting, height and exposure change it).` });
  if (nTies > 0)
    flag({ level: 'info', ruleId: 'T2-anchor-tie',
      message: `Each anchor tie: 1 anchor + its own ${tieTube ?? '?'}ft structural transom ${fixingLabel} + 2 doubles. Not a board transom on wraps (owner t120: at a foot gap, 6ft off the ledgers, 7ft off the uprights).` });
  if (input.insideRailMethod === 'none') {
    flag({ level: 'info', ruleId: 'H5-inside-guardrail',
      message: gapWide
        ? `Inside guardrail set to none: no inside guardrail added, even though the gap (${input.insideGapMm}mm) is over ${P.insideGapLimitMm}mm (owner).`
        : 'Inside guardrail set to none: no inside guardrail added (owner).' });
  } else if (input.insideGapMm === undefined) {
    flag({ level: 'info', ruleId: 'H5-inside-guardrail',
      message: `Gap to the building not entered: no inside guardrail added (needed over ${P.insideGapLimitMm}mm, SG4:22 p15). Tie transoms assume a ${P.assumedWallGapMm}mm gap.` });
  } else if (gapOver) {
    flag({ level: 'info', ruleId: 'H5-inside-guardrail', 
      message: railsOnInsideStandards
        ? `Gap ${input.insideGapMm}mm (over ${P.insideGapLimitMm}mm): inside guardrails fixed to the inside standards at every lift; intermediate inside standards go full height.`
        : `Gap ${input.insideGapMm}mm (over ${P.insideGapLimitMm}mm): inside guardrails along the inside boards, fixed off each stop end; single inside guardrail on unboarded lifts.` });
    if (input.insideRailMethod === 'base-out' && input.insideBoards > 0)
      flag({ level: 'warning', ruleId: 'H5-inside-guardrail', message: 'Based out means no inside boards: set inside boards to 0 if the scaffold is based out.' });
  }
  if (input.insideBoards > P.rakerInsideBoardTrigger)
    flag({ level: 'unsupported', ruleId: 'R1-rakers',
      message: `${input.insideBoards} inside boards (more than ${P.rakerInsideBoardTrigger}, beyond TG20:21 compliance sheets): inside rakers and check fittings may be required. Not calculated: needs a design.` });
  for (const x of input.extras ?? [])
    if (x.qty > 0) add({ kind: 'equipment', role: 'extra', name: x.name, qty: 1, position: {}, ruleId: 'X1-extras', reason: `${x.name}: ticked by the user.` });
  flag({ level: 'info', ruleId: 'G4-standard-pairs', message: 'Straight run only: corners and returns are not calculated yet.' });

  // ---- 16. Aggregate ---------------------------------------------------------------
  const rulesUsed = [...new Set(components.map((c) => c.ruleId).concat(flags.map((f) => f.ruleId).filter(Boolean) as string[]))];
  for (const id of rulesUsed) if (!RULE_BY_ID[id]) throw new Error(`Unknown rule id ${id}`);
  const gearList = buildGearList(components);
  return { ok: true, errors: [], geometry, components, gearList, flags, rulesUsed };
}

/**
 * Independent scaffold, plus hop-ups (owner t101). Each hop-up is counted like one extra boarded lift of its own
 * length: the Independent rules are run on a one-lift scaffold of that length, and everything it needs above the
 * existing scaffold is added (no base plates, sole boards, kicker, ladder or ties of its own).
 */
export function calculate(input: JobInput, overrides: Partial<Params> = {}): CalcResult {
  const main = calculateCore(input, overrides);
  if (!main.ok || !input.hopUps?.length) return main;
  const topHeight = input.liftHeightsMm?.[input.lifts - 1] || (overrides.liftHeightMm ?? DEFAULTS.liftHeightMm);
  const components: Component[] = [...main.components];
  const flags: Flag[] = [...main.flags];
  const fmt = (mm: number) => `${(mm / 1000).toFixed(2)}m`;
  const dropped: ComponentRole[] = ['base-plate', 'sole-board'];
  for (let k = 0; k < input.hopUps.length; k++) {
    const h = input.hopUps[k];
    const sub = calculateCore({
      lengthMm: h.lengthMm, duty: input.duty, lifts: 1, liftHeightsMm: [h.liftHeightMm ?? topHeight],
      kickerWanted: false, kickerHeightMm: 0, boardedLifts: [1],
      outsideBoards: input.outsideBoards, insideBoards: input.insideBoards, ladder: 'none',
      ...(input.rowSpacingMm !== undefined ? { rowSpacingMm: input.rowSpacingMm } : {}),
      ...(input.maxBayMm !== undefined ? { maxBayMm: input.maxBayMm } : {}),
      ...(input.insideGapMm !== undefined ? { insideGapMm: input.insideGapMm } : {}),
      ...(input.insideRailMethod ? { insideRailMethod: input.insideRailMethod } : {}),
      ...(input.cladding ? { cladding: input.cladding } : {}),
      ...(input.braces ? { braces: input.braces } : {}),
      scaffSteps: false, tiesWanted: false, extras: [],
    }, overrides);
    if (!sub.ok) return { ok: false, errors: sub.errors.map((m) => `Hop-up ${k + 1}: ${m}`), components: [], gearList: [], flags: [], rulesUsed: [] };
    const idMap = new Map<string, string>();
    const mine = sub.components.filter((c) => !dropped.includes(c.role));
    for (const c of mine) idMap.set(c.id, `hop${k + 1}-${c.id}`);
    for (const c of mine) {
      components.push({
        ...c,
        id: idMap.get(c.id)!,
        ...(c.connects ? { connects: c.connects.map((x) => idMap.get(x) ?? x) } : {}),
        position: { ...c.position, hopUp: k + 1 },
        reason: `Hop-up ${k + 1} (${fmt(h.lengthMm)}): ${c.reason ?? ''}`,
      });
    }
    for (const f of sub.flags)
      if (f.level === 'warning' && /^(L7|B3)/.test(f.ruleId ?? '')) flags.push({ ...f, message: `Hop-up ${k + 1}: ${f.message}` });
    flags.push({ level: 'info', ruleId: 'HU1-hop-up',
      message: `Hop-up ${k + 1}: ${fmt(h.lengthMm)} long, counted as one extra boarded lift of ${fmt(h.liftHeightMm ?? topHeight)} (standards, ledgers, transoms, boards, guardrails, toe boards, braces for its length; no base plates, ladder or ties of its own).` });
  }
  flags.push({ level: 'warning', ruleId: 'HU1-hop-up',
    message: 'Hop-ups: stability, ties and the extra height above the top lift are not checked. They are counted as a lift of their own length, and are not drawn in the sketches.' });
  const rulesUsed = [...new Set(components.map((c) => c.ruleId).concat(flags.map((f) => f.ruleId).filter(Boolean) as string[]))];
  return { ...main, components, flags, rulesUsed, gearList: buildGearList(components) };
}
