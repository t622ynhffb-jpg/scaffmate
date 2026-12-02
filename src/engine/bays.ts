/**
 * Maximum bay length from the existing confirmed rules (G2, G2b, G3, and heavy-duty
 * board-transom spacing in B1). No new rules: light/very-light 2.4m only with at most
 * one inside board, top lift no higher than 10m, and not sheeted (debris netting is
 * allowed; tins are treated as sheeting). Otherwise the duty default (2.0m general,
 * 1.8m heavy, 2.0m fallback for light). A typed maximum still overrides.
 */
import { DEFAULTS } from './rulebook';
import { EPS_MM } from './stock';
import { claddingCountsAsSheeted, resolveCladding, type Cladding, type Duty } from './types';

export interface BayRuleInput {
  duty: Duty;
  insideBoards: number;
  cladding?: Cladding;
  sheeted?: boolean;
  lifts: number;
  liftHeightsMm?: number[];
  kickerHeightMm?: number;
  /** Manual override of the maximum bay, mm. */
  maxBayMm?: number;
}

export interface BayPlan {
  /** Automatic maximum from the rules, ignoring a typed override. */
  automaticMaxBayMm: number;
  /** Maximum actually used (the override if one was typed). */
  maxBayMm: number;
  /** Plain reason for the automatic maximum, without the size prefix. */
  reasonClause: string;
  /** Why a light/very-light 2.4m bay dropped to 2.0m (empty if it did not). */
  dropReasons: string[];
  topLiftMm: number;
}

export function topLiftMm(input: Pick<BayRuleInput, 'lifts' | 'liftHeightsMm' | 'kickerHeightMm'>): number {
  const kicker = input.kickerHeightMm ?? DEFAULTS.kickerHeightMm;
  const lifts = Math.max(0, input.lifts);
  return kicker + Array.from({ length: lifts }, (_, i) => input.liftHeightsMm?.[i] || DEFAULTS.liftHeightMm).reduce((a, b) => a + b, 0);
}

export function planMaxBay(input: BayRuleInput): BayPlan {
  const P = DEFAULTS;
  const cladding = resolveCladding(input);
  const top = topLiftMm(input);
  const dropReasons: string[] = [];
  if (input.duty === 'light' || input.duty === 'very-light') {
    const g = P.lightBayGuidance;
    if (input.insideBoards > g.maxInsideBoards) dropReasons.push(`${input.insideBoards} inside boards`);
    if (top > g.maxTopLiftMm + EPS_MM) dropReasons.push('top lift over 10m');
    if (claddingCountsAsSheeted(cladding)) dropReasons.push(cladding === 'tins' ? 'tins' : 'sheeting');
  }
  const automaticMaxBayMm = dropReasons.length
    ? Math.min(P.maxBayMm[input.duty], P.lightBayGuidance.fallbackMm)
    : P.maxBayMm[input.duty];
  const maxBayMm = input.maxBayMm ?? automaticMaxBayMm;
  const dutyName = input.duty === 'very-light' ? 'very light duty'
    : input.duty === 'light' ? 'light duty'
    : input.duty === 'heavy' ? 'heavy duty'
    : 'general purpose';
  let reasonClause = dropReasons.length ? `${dutyName} but ${joinAnd(dropReasons)}` : dutyName;
  if (input.duty === 'heavy') reasonClause += '. Board transoms no more than 0.9m apart';
  return { automaticMaxBayMm, maxBayMm, reasonClause, dropReasons, topLiftMm: top };
}

function joinAnd(parts: string[]): string {
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** Equal bays from the run length and a maximum (G1 set-in, G3 equal bays). */
export function equalBays(lengthMm: number, maxBayMm: number, bayCount?: number): { count: number; eachMm: number; spanMm: number } {
  const spanMm = lengthMm - 2 * DEFAULTS.standardSetInMm;
  const count = bayCount ?? Math.max(1, Math.ceil((spanMm - EPS_MM) / maxBayMm));
  return { count, eachMm: spanMm / count, spanMm };
}
