/**
 * Stock sizes and stock selection.
 * Physical lengths are always used for checks; feet are only the stock description.
 */

export const MM_PER_FT = 304.8;
/** Tolerance for floating point comparisons, mm. */
export const EPS_MM = 0.5;

export const ftToMm = (ft: number) => ft * MM_PER_FT;
export const mmToFt = (mm: number) => mm / MM_PER_FT;

/**
 * The owner's nominal trade equivalents (spec §4). DISPLAY ONLY: a drawing that says "4m"
 * is called a 13ft tube in the yard. The engine never uses this table to pick a component,
 * because some nominal equivalents are physically shorter than the metric figure
 * (13ft = 3.96m < 4m, 16ft = 4.88m < 5m, 8ft = 2.44m < 2.5m).
 */
export const NOMINAL_METRIC_TO_FT: { metricM: number; ft: number }[] = [
  { metricM: 6, ft: 21 },
  { metricM: 5, ft: 16 },
  { metricM: 4, ft: 13 },
  { metricM: 3, ft: 10 },
  { metricM: 2.5, ft: 8 },
  { metricM: 2, ft: 8 },
  { metricM: 1.5, ft: 5 },
];

export function nominalFtForMetric(metricM: number): number | undefined {
  return NOMINAL_METRIC_TO_FT.find((n) => Math.abs(n.metricM - metricM) < 1e-9)?.ft;
}

/** Shortest single stock length that is physically at least `requiredMm`. Undefined if none reaches. */
export function shortestStock(requiredMm: number, stockFt: number[]): number | undefined {
  const sorted = [...stockFt].sort((a, b) => a - b);
  return sorted.find((ft) => ftToMm(ft) >= requiredMm - EPS_MM);
}

export type RunPreference = 'longest-first' | 'even';

export interface RunOptions {
  maxOverrunMm: number;
  preference: RunPreference;
}

function* multisets(values: number[], k: number, start = 0): Generator<number[]> {
  if (k === 0) {
    yield [];
    return;
  }
  for (let i = start; i < values.length; i++) {
    for (const rest of multisets(values, k - 1, i)) yield [values[i], ...rest];
  }
}

function compareDescLex(a: number[], b: number[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return b[i] - a[i];
  return 0;
}

/**
 * Choose stock pieces laid end to end to cover `requiredMm`.
 * Rule (L7 / B3): fewest pieces that physically reach without overrunning more than
 * maxOverrunMm; then least overrun; then preference ('longest-first' for tubes, 'even' for boards).
 * If no combination of the minimum count fits the overrun limit, up to two extra pieces are tried
 * before accepting the least overrun found (withinLimit=false, flagged by the caller).
 * Pieces are returned longest first.
 */
export interface RunSelection {
  pieces: number[];
  overrunMm: number;
  /** False when no combination met the overrun limit and the least overrun was accepted. */
  withinLimit: boolean;
}

export function selectRun(requiredMm: number, stockFt: number[], opts: RunOptions): RunSelection {
  if (requiredMm <= 0) return { pieces: [], overrunMm: 0, withinLimit: true };
  const desc = [...stockFt].sort((a, b) => b - a);
  const max = desc[0];
  const others = desc.slice(1);
  const kMin = Math.max(1, Math.ceil((requiredMm - EPS_MM) / ftToMm(max)));
  const better = (a: { pieces: number[]; waste: number }, b: { pieces: number[]; waste: number }) => {
    if (Math.abs(a.waste - b.waste) > EPS_MM) return a.waste - b.waste;
    if (opts.preference === 'even') {
      const minA = Math.min(...a.pieces);
      const minB = Math.min(...b.pieces);
      if (minA !== minB) return minB - minA;
    }
    return compareDescLex(a.pieces, b.pieces);
  };
  let fallback: { pieces: number[]; waste: number } | undefined;

  for (let k = kMin; k <= kMin + 2; k++) {
    const candidates: { pieces: number[]; waste: number }[] = [];
    // At most 3 pieces differ from the longest stock length (keeps enumeration small on long runs).
    for (let j = 0; j <= Math.min(k, 3); j++) {
      for (const combo of multisets(others, j)) {
        const pieces = [...Array(k - j).fill(max), ...combo].sort((a, b) => b - a);
        const total = pieces.reduce((s, p) => s + ftToMm(p), 0);
        const waste = total - requiredMm;
        if (waste < -EPS_MM) continue;
        const c = { pieces, waste: Math.max(0, waste) };
        // fallback: least overrun of everything tried (fewer pieces win a tie)
        if (!fallback || c.waste < fallback.waste - EPS_MM) fallback = c;
        if (c.waste <= opts.maxOverrunMm + EPS_MM) candidates.push(c);
      }
    }
    if (candidates.length) {
      candidates.sort(better);
      return { pieces: candidates[0].pieces, overrunMm: candidates[0].waste, withinLimit: true };
    }
  }
  return { pieces: fallback!.pieces, overrunMm: fallback!.waste, withinLimit: false };
}

export const totalMm = (pieces: number[]) => pieces.reduce((s, p) => s + ftToMm(p), 0);

/**
 * Short boards (stock under 10ft) covering a remaining length, never undersized.
 * Used for the ladder-gap (hatch) boards (B7, owner t117: no 10ft boards for the ladder gap).
 * Fewest pieces, then even sizes (same preference as other board runs). Undefined if no stock reaches.
 */
export function shortBoardRun(requiredMm: number, boardStockFt: number[], maxOverrunMm: number): number[] | undefined {
  const short = boardStockFt.filter((ft) => ft < 10);
  if (short.length === 0) return undefined;
  if (requiredMm <= EPS_MM) return [];
  const sel = selectRun(requiredMm, short, { maxOverrunMm, preference: 'even' });
  const total = sel.pieces.reduce((s, p) => s + ftToMm(p), 0);
  if (sel.pieces.length === 0 || total < requiredMm - EPS_MM) return undefined;
  return sel.pieces;
}
