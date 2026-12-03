/**
 * Scaffmate calculation engine: Cantilever (owner t101: all four kinds are a choice).
 *
 *  - hop-ups: the Independent scaffold plus hop-ups (calculate.ts, HU1). Each is counted like a lift of its own length.
 *  - inner:   single-lift inner cantilever platform up to 5 boards wide on a tied independent (TG20 §6.19). The
 *             Independent is counted with that many inside boards; the supporting tubes and rakers are not public.
 *  - fan:     light-duty protection fan (TG20 §10.5). The independent it fits to is counted; the fan is not (no public sizes).
 *  - full:    a full cantilever scaffold needs a design: nothing is counted.
 *
 * Public TG20 material only (rules-research/cantilever.md). Not a TG20 compliance claim.
 */
import { calculate, validate } from './calculate';
import { RULE_BY_ID, type Params } from './rulebook';
import type { CalcResult, CantileverKind, Flag, JobInput } from './types';

export const CANTILEVER_KINDS: { value: CantileverKind; label: string; help: string }[] = [
  { value: 'hop-ups', label: 'Hop-ups', help: 'The scaffold as normal, plus hop-ups: each is counted like a lift of its own length.' },
  { value: 'inner', label: '5-board inner cantilever', help: 'Single-lift inner cantilever platform, up to 5 boards wide, on a tied independent.' },
  { value: 'fan', label: 'Fan', help: 'Light-duty cantilever protection fan on a tied independent. The fan itself is not calculated.' },
  { value: 'full', label: 'Full cantilever scaffold', help: 'Design needed: worked out from the drawing. No gear is counted.' },
];

export const CANTILEVER_INNER_MAX_BOARDS = 5;

export function validateCantilever(input: JobInput, kind: CantileverKind): string[] {
  if (kind === 'full') return [];
  const e = validate(input);
  if (kind === 'inner' && (!Number.isInteger(input.insideBoards) || input.insideBoards < 1 || input.insideBoards > CANTILEVER_INNER_MAX_BOARDS))
    e.push(`An inner cantilever platform is 1 to ${CANTILEVER_INNER_MAX_BOARDS} boards wide.`);
  return e;
}

export function calculateCantilever(input: JobInput, kind: CantileverKind, overrides: Partial<Params> = {}): CalcResult {
  if (!['hop-ups', 'inner', 'fan', 'full'].includes(kind))
    return { ok: false, errors: ['Choose a kind of cantilever.'], components: [], gearList: [], flags: [], rulesUsed: [] };
  if (kind === 'full') {
    const flags: Flag[] = [
      { level: 'unsupported', ruleId: 'CT4-full-cantilever',
        message: 'Full cantilever scaffold: design needed, worked out from the drawing. No gear is counted.' },
    ];
    return { ok: true, errors: [], components: [], gearList: [], flags, rulesUsed: ['CT1-cantilever-kinds', 'CT4-full-cantilever'] };
  }
  const errors = validateCantilever(input, kind);
  if (errors.length) return { ok: false, errors, components: [], gearList: [], flags: [], rulesUsed: [] };
  const r = calculate(input, overrides);
  if (!r.ok) return r;
  const flags: Flag[] = [...r.flags];
  const note = (f: Flag) => { if (!flags.some((x) => x.message === f.message)) flags.push(f); };
  if (kind === 'hop-ups') {
    note({ level: 'info', ruleId: 'CT1-cantilever-kinds', message: 'Cantilever, hop-ups: the scaffold is counted on the Independent rules, plus each hop-up as a lift of its own length.' });
    if (!input.hopUps?.length)
      note({ level: 'warning', ruleId: 'HU1-hop-up', message: 'No hop-up added yet: add a hop-up with its length and it is counted like a lift of that length.' });
  } else if (kind === 'inner') {
    note({ level: 'info', ruleId: 'CT2-inner-cantilever',
      message: `5-board inner cantilever: the scaffold is counted on the Independent rules with ${input.insideBoards} inside board${input.insideBoards === 1 ? '' : 's'} (extended structural transoms).` });
    note({ level: 'unsupported', ruleId: 'CT2-inner-cantilever',
      message: 'Inner cantilever supports: the supporting tubes, rakers and couplers are not in the public TG20 material. Not calculated: needs a design.' });
    if (new Set(input.boardedLifts).size > 1)
      note({ level: 'warning', ruleId: 'CT2-inner-cantilever',
        message: `TG20 allows a single-lift inner cantilever platform. ${new Set(input.boardedLifts).size} lifts are boarded here, and every boarded lift is counted with ${input.insideBoards} inside boards. Untick the other boarded lifts, or get a design.` });
    if (input.tiesWanted === false)
      note({ level: 'warning', ruleId: 'CT2-inner-cantilever', message: 'The inner cantilever platform is on a tied independent (TG20 §6.19): ties are set to No here.' });
  } else {
    note({ level: 'info', ruleId: 'CT3-fan', message: 'Cantilever fan: the independent it is fitted to is counted on the Independent rules.' });
    note({ level: 'unsupported', ruleId: 'CT3-fan',
      message: 'Fan: the public TG20 material gives no fan reach, tubes or fittings. The fan itself is not calculated: nothing is counted for it.' });
    if (input.duty !== 'light' && input.duty !== 'very-light')
      note({ level: 'warning', ruleId: 'CT3-fan', message: 'TG20 covers a light-duty cantilever protection fan. This scaffold is not light duty: check it with a design.' });
    if (input.tiesWanted === false)
      note({ level: 'warning', ruleId: 'CT3-fan', message: 'The fan is fitted to a tied independent (TG20 §10.5): ties are set to No here.' });
  }
  const rulesUsed = [...new Set(r.rulesUsed.concat(['CT1-cantilever-kinds'], flags.map((f) => f.ruleId).filter(Boolean) as string[]))];
  for (const id of rulesUsed) if (!RULE_BY_ID[id]) throw new Error(`Unknown rule id ${id}`);
  return { ...r, flags, rulesUsed };
}
