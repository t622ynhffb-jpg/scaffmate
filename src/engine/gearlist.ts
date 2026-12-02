/**
 * Aggregates physical components into the gear list. Pure counting: no quantity is
 * produced here that does not correspond to a component.
 */
import { RULE_BY_ID } from './rulebook';
import type { Component, GearContribution, GearLine } from './types';

const FITTING_NAMES: Record<string, string> = {
  double: 'Doubles (right-angle couplers)',
  swivel: 'Swivels',
  wrap: 'Wraps (single / putlog couplers)',
  sleeve: 'Sleeves',
  spigot: 'Spigots (joint pins)',
  brc: 'BRCs (board retaining clips)',
  'toe-board-clip': 'Toe-board clips',
};
const EQUIPMENT: Record<string, { category: GearLine['category']; item: string }> = {
  'base-plate': { category: 'Base plates & sole boards', item: 'Base plates' },
  'sole-board': { category: 'Base plates & sole boards', item: 'Sole boards' },
  'ladder-sole-board': { category: 'Base plates & sole boards', item: 'Little sole board (toe board behind the ladder)' },
  ladder: { category: 'Access', item: 'Ladder' },
  'ladder-gate': { category: 'Access', item: 'Ladder gates' },
  'ladder-hatch': { category: 'Access', item: 'Ladder hatch openings' },
  tie: { category: 'Additional equipment', item: 'Anchor ties (anchor + rawl plug)' },
  'scaff-steps': { category: 'Additional equipment', item: 'Scaff steps' },
};
const CATEGORY_ORDER: GearLine['category'][] = ['Tubes', 'Boards', 'Fittings', 'Base plates & sole boards', 'Access', 'Additional equipment'];

/**
 * Order / loading round-up (owner t52): not a multiple of 10 goes up to the next 10
 * (15 → 20); already on a 10 (and greater than 0) goes up by 5 (10 → 15). 0 stays 0.
 * Never reduces the calculated count. Tick-box lines are not rounded.
 * Ladders, ladder gates and hatches are also left at the calculated count (owner follow-up).
 */
export function orderRoundUp(n: number): number {
  if (n <= 0) return 0;
  if (n % 10 === 0) return n + 5;
  return Math.ceil(n / 10) * 10;
}

/** Ladders, gates and hatches keep the exact calculated count on the loading list. */
export function skipsOrderRoundUp(line: { key: string }): boolean {
  return line.key.startsWith('ladder-') || line.key === 'equip-ladder-gate' || line.key === 'equip-ladder-hatch';
}

export function lineFor(c: Component): { key: string; category: GearLine['category']; item: string; sizeFt?: number; sizeM?: number } {
  if (c.kind === 'tube' && c.buttIn) return { key: `butt-${c.buttIn}`, category: 'Tubes', item: c.buttIn % 12 === 0 ? `${c.buttIn / 12}ft butt` : `${c.buttIn}in butt`, sizeFt: c.buttIn / 12 };
  if (c.kind === 'tube') return { key: `tube-${c.stockFt}`, category: 'Tubes', item: `${c.stockFt}ft tube`, sizeFt: c.stockFt };
  if (c.kind === 'board') return { key: `board-${c.stockFt}`, category: 'Boards', item: `${c.stockFt}ft board`, sizeFt: c.stockFt };
  if (c.kind === 'fitting') return { key: `fitting-${c.role}`, category: 'Fittings', item: FITTING_NAMES[c.role] ?? c.role };
  if (c.role === 'ladder') return { key: `ladder-${c.stockM}`, category: 'Access', item: `${c.stockM}m ladder`, sizeM: c.stockM };
  if (c.role === 'extra') return { key: `extra-${c.name}`, category: 'Additional equipment', item: c.name ?? 'Extra' };
  const e = EQUIPMENT[c.role];
  return { key: `equip-${c.role}`, category: e.category, item: e.item };
}

export function buildGearList(components: Component[]): GearLine[] {
  const lines = new Map<string, GearLine & { _contrib: Map<string, GearContribution & { _reasons: Map<string, number> }> }>();
  for (const c of components) {
    const l = lineFor(c);
    const qty = c.qty ?? 1;
    let line = lines.get(l.key);
    if (!line) {
      line = { ...l, qty: 0, loadingQty: 0, contributions: [], hasAssumption: false, _contrib: new Map() };
      lines.set(l.key, line);
    }
    line.qty += qty;
    const rule = RULE_BY_ID[c.ruleId];
    let contrib = line._contrib.get(c.ruleId);
    if (!contrib) {
      contrib = { ruleId: c.ruleId, ruleTitle: rule?.title ?? c.ruleId, status: rule?.status ?? 'assumption', qty: 0, reasons: [], _reasons: new Map() };
      line._contrib.set(c.ruleId, contrib);
    }
    contrib.qty += qty;
    contrib._reasons.set(c.reason, (contrib._reasons.get(c.reason) ?? 0) + qty);
  }
  const out: GearLine[] = [];
  for (const line of lines.values()) {
    const contributions = [...line._contrib.values()].map(({ _reasons, ...rest }) => ({
      ...rest,
      reasons: [..._reasons.entries()].map(([r, n]) => (n > 1 ? `${r} (×${n})` : r)),
    }));
    contributions.sort((a, b) => b.qty - a.qty);
    const { _contrib, ...rest } = line;
    void _contrib;
    out.push({
      ...rest,
      contributions,
      loadingQty: skipsOrderRoundUp(rest) ? line.qty : orderRoundUp(line.qty),
      hasAssumption: contributions.some((c) => c.status === 'assumption'),
      ...(rest.key === 'equip-scaff-steps' || rest.key.startsWith('extra-') ? { tick: true, qty: 1, loadingQty: 1 } : {}),
    });
  }
  out.sort((a, b) => {
    const ca = CATEGORY_ORDER.indexOf(a.category);
    const cb = CATEGORY_ORDER.indexOf(b.category);
    if (ca !== cb) return ca - cb;
    if (a.sizeFt !== undefined && b.sizeFt !== undefined) return b.sizeFt - a.sizeFt;
    if (a.sizeM !== undefined && b.sizeM !== undefined) return b.sizeM - a.sizeM;
    return a.item.localeCompare(b.item);
  });
  return out;
}

/** Plain-text gear list for reports. */
export function gearListText(lines: GearLine[]): string {
  const out: string[] = [];
  let cat = '';
  for (const l of lines) {
    if (l.category !== cat) {
      cat = l.category;
      out.push(`${cat}:`);
    }
    out.push(`  ${l.tick ? "✓" : `${l.qty} ×`} ${l.item}${l.hasAssumption ? '  [includes assumption]' : ''}`);
  }
  return out.join('\n');
}
