import type { CalcResult } from '../engine';
import { claddingLabel, fromMm, mapLinks, NOT_CALCULATED_NOTE, scaffoldTypeLabel, typeIsCalculated, type FormState } from './form';

const DUTY: Record<string, string> = { 'very-light': 'Very light duty', light: 'Light duty', general: 'General purpose', heavy: 'Heavy duty' };

/** Plain-text job summary and gear list for sharing (WhatsApp). Gear quantities use the loading round-up when it is on. */
export function jobShareText(form: FormState, result: CalcResult | undefined, loading: boolean): string {
  const u = form.lengthUnit;
  const out: string[] = [`*Scaffmate job: ${form.jobName || 'Untitled job'}*`];
  out.push(`Type: ${scaffoldTypeLabel(form.scaffoldType)}`);
  if (form.address.trim()) {
    out.push(`Site: ${form.address.replace(/\s*\n\s*/g, ', ').trim()}`);
    out.push(`Map: ${mapLinks(form.address).google}`);
  }
  if (!typeIsCalculated(form.scaffoldType)) {
    out.push('', NOT_CALCULATED_NOTE);
    out.push('', 'Estimate only. Not a design and not TG20 or SG4 compliance.');
    return out.join('\n');
  }
  const bits: string[] = [];
  if (form.duty) bits.push(DUTY[form.duty]);
  if (form.cladding && form.cladding !== 'none') bits.push(`Cladding: ${claddingLabel(form.cladding)}`);
  if (form.lengthMm) bits.push(`${fromMm(form.lengthMm, u)}${u} long`);
  if (form.lifts) bits.push(`${form.lifts} lift${form.lifts === '1' ? '' : 's'}`);
  if (form.outsideBoards || form.insideBoards) bits.push(`${form.outsideBoards || '?'} + ${form.insideBoards || '?'} boards`);
  if (result?.ok && result.geometry) bits.push(`${result.geometry.bays.length} bays`);
  if (bits.length) out.push(bits.join(' · '));
  if (result?.ok) {
    out.push('', loading ? '*Gear list (loading quantities)*' : '*Gear list*');
    let cat = '';
    for (const l of result.gearList) {
      if (l.category !== cat) { cat = l.category; out.push(`_${cat}_`); }
      out.push(`${l.tick ? '✓' : `${loading ? l.loadingQty : l.qty} ×`} ${l.item}`);
    }
  } else out.push('', 'Gear list not worked out yet (page 2 not filled in).');
  out.push('', 'Estimate only. Not a design and not TG20 or SG4 compliance.');
  return out.join('\n');
}
