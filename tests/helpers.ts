import { calculate } from '../src/engine';
import type { CalcResult, Component, JobInput } from '../src/engine';

export const ft = (f: number) => f * 304.8;

/** Typical taught configuration: 38in rows, 4 outside + 2 inside boards, front ladder. Test-only convenience. */
export function job(over: Partial<JobInput>): JobInput {
  return {
    lengthMm: ft(26),
    duty: 'general',
    lifts: 1,
    boardedLifts: [1],
    outsideBoards: 4,
    insideBoards: 2,
    ladder: 'front-left',
    ...over,
  };
}

export function run(over: Partial<JobInput>): CalcResult {
  const r = calculate(job(over));
  if (!r.ok) throw new Error(r.errors.join('; '));
  return r;
}

export const comps = (r: CalcResult, pred: (c: Component) => boolean) => r.components.filter(pred);
export const ofRole = (r: CalcResult, role: string, lift?: number) =>
  r.components.filter((c) => c.role === role && (lift === undefined || c.position.lift === lift));

/** {stockFt: count} for a role (optionally at a lift). */
export function sizes(list: Component[]): Record<number, number> {
  const m: Record<number, number> = {};
  for (const c of list) m[c.stockFt!] = (m[c.stockFt!] ?? 0) + 1;
  return m;
}

export const gearQty = (r: CalcResult, key: string) => r.gearList.find((l) => l.key === key)?.qty ?? 0;

/** Groups of pieces forming one longitudinal run (same role, lift, row, label). */
export function runs(r: CalcResult, role: string): Component[][] {
  const g = new Map<string, Component[]>();
  for (const c of r.components.filter((c) => c.role === role)) {
    const k = `${c.position.lift}|${c.position.row}|${c.position.note}`;
    g.set(k, [...(g.get(k) ?? []), c]);
  }
  return [...g.values()];
}

export const runFt = (pieces: Component[]) => pieces.map((p) => p.stockFt!).sort((a, b) => b - a);

/** Standard columns: pieces per (row, pair), bottom to top. */
export function standardColumns(r: CalcResult) {
  const g = new Map<string, Component[]>();
  for (const c of ofRole(r, 'standard')) {
    const k = `${c.position.row}|${c.position.pair}`;
    g.set(k, [...(g.get(k) ?? []), c]);
  }
  for (const v of g.values()) v.sort((a, b) => a.position.zMm! - b.position.zMm!);
  return g;
}
