import type { CalcResult } from '../engine';
import { CANTILEVER_KINDS } from '../engine';
import { claddingLabel, fromMm, formIsCalculated, isBirdcage, isCantilever, isLoadingBay, mapLinks, notCalculatedNote, perimeterLiftOf, scaffoldTypeLabel, stabilityOf, type FormState } from './form';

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
  if (isCantilever(form.scaffoldType)) out.push(`Cantilever kind: ${CANTILEVER_KINDS.find((k) => k.value === form.cantileverKind)?.label ?? form.cantileverKind}`);
  if (!formIsCalculated(form)) {
    out.push('', notCalculatedNote(form));
    out.push('', 'Estimate only. Not a design and not TG20 or SG4 compliance.');
    return out.join('\n');
  }
  const bits: string[] = [];
  if (form.duty && !isLoadingBay(form.scaffoldType)) bits.push(DUTY[form.duty]);
  const bc = isBirdcage(form.scaffoldType);
  const lb = isLoadingBay(form.scaffoldType);
  if (lb) {
    if (form.lengthMm) bits.push(`${fromMm(form.lengthMm, u)}${u} long`);
    bits.push(`${form.lbWidth} boards wide`, form.lbBeams === 'with' ? 'with beams' : 'without beams');
    if (form.lifts) bits.push(`${form.lifts} lift${form.lifts === '1' ? '' : 's'}`);
    if (result?.ok && result.loadingBay) bits.push(`${result.loadingBay.baysX.length} bays along`);
    out.push(bits.join(' · '));
    return finish(out, result, loading, true);
  }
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
  if (form.hopUps.length) out.push(`Hop-ups: ${form.hopUps.filter((v) => v.trim() !== '').map((v) => `${fromMm(v, u)}${u}`).join(', ')}`);
  return finish(out, result, loading, bc || isCantilever(form.scaffoldType));
}

function finish(out: string[], result: CalcResult | undefined, loading: boolean, listOpen: boolean): string {
  if (result?.ok) {
    out.push('', loading ? '*Gear list (loading quantities)*' : '*Gear list*');
    let cat = '';
    for (const l of result.gearList) {
      if (l.category !== cat) { cat = l.category; out.push(`_${cat}_`); }
      out.push(`${l.tick ? '✓' : `${loading ? l.loadingQty : l.qty} ×`} ${l.item}`);
    }
    if (listOpen) {
      const open = result.flags.filter((f) => f.level === 'unsupported');
      if (open.length) out.push('', '*Not calculated*', ...open.map((f) => `- ${f.message}`));
    }
  } else out.push('', 'Gear list not worked out yet (page 2 not filled in).');
  out.push('', 'Estimate only. Not a design and not TG20 or SG4 compliance.');
  return out.join('\n');
}
