// iPhone 14: gear list for a similar job to the owner's t117 test
// (6 boarded lifts, 12 ties, 300mm / 1ft gap, ladder through the lifts), plus the gap field in metres.
// Usage: node scripts/t117-shots.mjs <url>
import { resolve } from 'node:path';
import { chromium, devices } from 'playwright';

const URL_ = process.argv[2];
const OUT = resolve(process.cwd(), '../screenshots');
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 14'] });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const r = {};
const hide = () => page.evaluate(() => {
  for (const s of ['.masthead', '.workflow', '.disclaimer']) { const n = document.querySelector(s); if (n) n.style.display = 'none'; }
});
try {
  await page.goto(URL_);
  await page.getByLabel('Job name').fill('Oxford tower check');
  await page.getByRole('button', { name: /Continue to scaffold/i }).click();
  await hide();

  // Metres so the gap field shows mm (t116). 8m ≈ 26ft, 6 lifts, 300mm gap, 12 ties, ladder at the front left.
  await page.getByRole('radio', { name: 'Metres (m)' }).click();
  await page.getByLabel('Length', { exact: true }).fill('8');
  await page.getByLabel('Number of lifts', { exact: true }).fill('6');
  await page.getByRole('button', { name: 'Fill taught set-up' }).click();
  const gap = page.getByRole('textbox', { name: 'Gap from structure' });
  await gap.fill('300');
  await gap.blur();
  r.unit = await page.getByRole('radiogroup', { name: 'Length unit' }).locator('[aria-checked="true"]').innerText();
  r.gapValue = await gap.inputValue();
  r.gapUnit = await page.locator('[data-testid="gap-field"] .num-unit').innerText();
  await page.locator('section#ties').scrollIntoViewIfNeeded();
  await page.getByRole('radiogroup', { name: 'Ties' }).getByRole('radio', { name: 'Yes' }).click();
  await page.locator('section#ties').getByText('Set the number by hand').click();
  const ties = page.getByLabel('Number of ties', { exact: true });
  await ties.click();
  await ties.fill('12');
  await page.getByLabel('Ladder position', { exact: true }).selectOption('front-left');
  await gap.scrollIntoViewIfNeeded();
  if (await gap.inputValue() !== '300') throw new Error(`gap became ${await gap.inputValue()}, expected 300`);

  const gapField = page.locator('.field').filter({ has: page.getByTestId('gap-field') });
  await gapField.scrollIntoViewIfNeeded();
  await gapField.screenshot({ path: `${OUT}/t117-gap-300mm-iphone.png` });

  // Sketch plan should say "Gap 300mm", not "Gap 0.3m" / "0.23m"
  await page.getByRole('button', { name: 'View sketches' }).click();
  const plan = page.getByTestId('page-2').locator('[data-sketch="plan"]').first();
  await plan.scrollIntoViewIfNeeded();
  r.planText = await plan.innerText();
  const frame = plan.locator('.sketch-frame');
  await frame.evaluate((e) => { e.scrollLeft = e.scrollWidth; });
  await plan.screenshot({ path: `${OUT}/t117-plan-gap-label-iphone.png` });
  await page.getByRole('button', { name: 'View sketches' }).click().catch(() => {});

  const results = page.locator('.results');
  await results.scrollIntoViewIfNeeded();
  r.gearRows = await page.locator('.gear-row').count();
  r.gear = await page.locator('.gear-row').allInnerTexts();
  r.hasClips = r.gear.some((t) => /Toe-board clip/i.test(t));
  r.hasWraps = r.gear.some((t) => /Wraps/i.test(t));
  r.has8ftTubes = r.gear.some((t) => /8\s*ft/i.test(t) && /[Tt]ube/.test(t));
  r.has10ftHatchHint = r.gear.filter((t) => /10\s*ft/.test(t) && /[Bb]oard/.test(t));
  r.gapAtShot = await gap.inputValue();
  await results.screenshot({ path: `${OUT}/t117-gear-list-iphone.png` });
} finally {
  r.errors = errors;
  console.log(JSON.stringify(r, null, 2));
  await browser.close();
}
