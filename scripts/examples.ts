// Prints plain-text gear lists for a few jobs: `npm run examples`
import { calculate, gearListText } from '../src/engine';
import type { JobInput } from '../src/engine';

const ft = (f: number) => f * 304.8;
const base = { duty: 'general', outsideBoards: 4, insideBoards: 2, ladder: 'front-left' } as const;
const jobs: [string, JobInput][] = [
  ['26ft, one boarded lift, GP, 4+2 boards, front ladder left', { ...base, lengthMm: ft(26), lifts: 1, boardedLifts: [1] }],
  ['13ft, three boarded lifts, GP, 4+2 boards, front ladder left', { ...base, lengthMm: ft(13), lifts: 3, boardedLifts: [1, 2, 3] }],
  ['26ft, three boarded lifts, GP, 4+2 boards, front ladder left', { ...base, lengthMm: ft(26), lifts: 3, boardedLifts: [1, 2, 3] }],
];
for (const [name, input] of jobs) {
  const r = calculate(input);
  console.log(`\n=== ${name}`);
  if (!r.ok) {
    console.log(r.errors.join('\n'));
    continue;
  }
  console.log(`Bays: ${r.geometry!.bays.map((b) => (b / 1000).toFixed(2)).join(', ')} m; pairs of standards: ${r.geometry!.pairX.length}`);
  console.log(gearListText(r.gearList));
  console.log('Flags:');
  for (const f of r.flags) console.log(`  [${f.level}${f.questionId ? ' ' + f.questionId : ''}] ${f.message}`);
}
