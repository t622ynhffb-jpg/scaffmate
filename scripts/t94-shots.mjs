// iPhone 14: Birdcage page 2 and gear list. Usage: node scripts/t94-shots.mjs <url>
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
  await page.getByLabel('Job name').fill('Birdcage check');
  await page.getByRole('button', { name: /Continue to scaffold/i }).click();
  await page.getByLabel('Scaffold type').selectOption('birdcage');
  await page.getByLabel('Duty').selectOption('general');
  await page.getByRole('textbox', { name: 'Length' }).fill('20');
  await page.getByRole('textbox', { name: 'Width' }).fill('13');
  await page.getByRole('textbox', { name: 'Number of lifts' }).fill('3');
  await page.getByRole('textbox', { name: 'Foot lift height' }).fill('0.66');
  await hide();
  r.typeOptions = await page.getByLabel('Scaffold type').locator('option').evaluateAll((os) => os.map((o) => o.textContent.trim()));
  r.dutyOptions = await page.getByLabel('Duty').locator('option').evaluateAll((os) => os.map((o) => o.textContent.trim()));
  r.defaults = {
    location: await page.getByTestId('bc-location').locator('[aria-pressed="true"], [aria-checked="true"]').allInnerTexts(),
    stability: await page.getByLabel('Stability', { exact: true }).inputValue(),
    boarding: await page.getByLabel('Boarding').inputValue(),
  };
  r.boardingOptions = await page.getByLabel('Boarding').locator('option').evaluateAll((os) => os.map((o) => o.textContent.trim()));
  r.stabilityOptions = await page.getByLabel('Stability', { exact: true }).locator('option').evaluateAll((os) => os.map((o) => o.textContent.trim()));
  r.bayReason = await page.getByTestId('bay-reason').innerText();
  r.bayCounts = await page.getByTestId('bc-bay-counts').innerText();
  r.stats = await page.getByTestId('bc-stats').innerText();
  r.liftStates = [];
  for (const l of [1, 2, 3]) r.liftStates.push(await page.getByTestId(`bc-lift-state-${l}`).innerText());
  r.gearRows = await page.locator('.gear-row').count();
  r.issues = await page.locator('.issues li').allInnerTexts();

  // 1 page 2 top: type, duty, plan, location, stability, boarding
  const editor = page.getByTestId('page-2');
  await editor.locator('section').nth(0).scrollIntoViewIfNeeded();
  const s1 = await editor.locator('section').nth(0).boundingBox();
  const s2 = await page.getByTestId('birdcage-plan').boundingBox();
  await page.screenshot({ path: `${OUT}/t94-birdcage-page2-iphone.png`, fullPage: true, clip: { x: 0, y: s1.y, width: 390, height: s2.y + s2.height - s1.y + 8 } });
  // 2 lifts + bays + not calculated
  const lifts = page.locator('section').filter({ has: page.getByTestId('kicker-option') });
  const notCalc = page.getByTestId('bc-not-calculated');
  const a = await lifts.boundingBox();
  const b = await notCalc.boundingBox();
  await page.screenshot({ path: `${OUT}/t94-birdcage-lifts-bays-iphone.png`, fullPage: true, clip: { x: 0, y: a.y, width: 390, height: b.y + b.height - a.y + 8 } });
  // 3 gear list
  await page.locator('.results').screenshot({ path: `${OUT}/t94-birdcage-gear-list-iphone.png` });

  // variants: mixed stability + top + perimeter + outside
  await page.getByLabel('Stability', { exact: true }).selectOption('mixed');
  await page.getByLabel('Boarding').selectOption('top-perimeter');
  await page.getByRole('radio', { name: 'Outside' }).click();
  r.mixedVisible = await page.getByTestId('bc-stability-mixed').count();
  r.liftStatesPerimeter = [];
  for (const l of [1, 2, 3]) r.liftStatesPerimeter.push(await page.getByTestId(`bc-lift-state-${l}`).innerText());
  r.issuesVariant = await page.locator('.issues li').allInnerTexts();
  await page.getByTestId('birdcage-plan').scrollIntoViewIfNeeded();
  await page.getByTestId('birdcage-plan').screenshot({ path: `${OUT}/t94-birdcage-choices-variant-iphone.png` });
  await page.locator('.issues').screenshot({ path: `${OUT}/t94-birdcage-check-before-loading-iphone.png` });
  // single lift + top-perimeter shows the need-2-lifts note
  await page.getByRole('textbox', { name: 'Number of lifts' }).fill('1');
  r.needs2 = await page.getByTestId('bc-perimeter-needs-2').innerText();
  r.footLiftNote = await page.getByTestId('foot-lift-required').innerText();
  r.errorsShown = await page.locator('.errors li').allInnerTexts();
} finally {
  r.errors = errors;
  console.log(JSON.stringify(r, null, 2));
  await browser.close();
}
