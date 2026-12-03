import type { CalcResult } from '../engine';
import { claddingLabel, fromMm, isBirdcage, mapLinks, NOT_CALCULATED_NOTE, perimeterLiftOf, scaffoldTypeLabel, stabilityOf, typeIsCalculated, type FormState } from './form';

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
  const bc = isBirdcage(form.scaffoldType);
  if (!bc && form.cladding && form.cladding !== 'none') bits.push(`Cladding: ${claddingLabel(form.cladding)}`);
  if (form.lengthMm) bits.push(`${fromMm(form.lengthMm, u)}${u} long`);
  if (bc && form.widthMm) bits.push(`${fromMm(form.widthMm, u)}${u} wide`);
  if (form.lifts) bits.push(`${form.lifts} lift${form.lifts === '1' ? '' : 's'}`);
  if (!bc && (form.outsideBoards || form.insideBoards)) bits.push(`${form.outsideBoards || '?'} + ${form.insideBoards || '?'} boards`);
  if (result?.ok && result.geometry) bits.push(`${result.geometry.bays.length} bays`);
  if (bc) {
    const st = stabilityOf(form);
    bits.push(form.bcLocation === 'outside' ? 'Outside' : 'Inside');
    bits.push(st.length === st.width ? `${st.length}` : `length ${st.length}, width ${st.width}`);
    bits.push(form.bcBoarding === 'full' ? 'fully boarded' : form.bcBoarding === 'top-perimeter' ? `top + perimeter lift ${perimeterLiftOf(form) ?? '?'}` : 'top lift boarded');
    if (result?.ok && result.birdcage) bits.push(`${result.birdcage.baysX.length} × ${result.birdcage.baysY.length} bays`);
  }
  if (bits.length) out.push(bits.join(' · '));
  if (result?.ok) {
    out.push('', loading ? '*Gear list (loading quantities)*' : '*Gear list*');
    let cat = '';
    for (const l of result.gearList) {
      if (l.category !== cat) { cat = l.category; out.push(`_${cat}_`); }
      out.push(`${l.tick ? '✓' : `${loading ? l.loadingQty : l.qty} ×`} ${l.item}`);
    }
    if (bc) {
      const open = result.flags.filter((f) => f.level === 'unsupported');
      if (open.length) out.push('', '*Not calculated*', ...open.map((f) => `- ${f.message}`));
    }
  } else out.push('', 'Gear list not worked out yet (page 2 not filled in).');
  out.push('', 'Estimate only. Not a design and not TG20 or SG4 compliance.');
  return out.join('\n');
}
