// iPhone 14: Cantilever (kinds, hop-ups), Loading bay, Staircase design needed. Usage: node scripts/t107-shots.mjs <url>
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
const box = async (loc) => { await loc.scrollIntoViewIfNeeded(); return loc.boundingBox(); };
try {
  await page.goto(URL_);
  await page.getByLabel('Job name').fill('Cantilever check');
  await page.getByRole('button', { name: /Continue to scaffold/i }).click();
  await hide();
  r.typeOptions = await page.getByLabel('Scaffold type').locator('option').evaluateAll((os) => os.map((o) => o.textContent.trim()));

  // Staircase: design needed
  await page.getByLabel('Scaffold type').selectOption('staircase');
  r.staircaseNote = await page.getByTestId('not-calculated').innerText();
  r.staircaseResults = await page.getByTestId('not-calculated-results').innerText();
  await page.getByTestId('page-2').locator('section').nth(0).screenshot({ path: `${OUT}/t107-staircase-design-needed-iphone.png` });

  // Cantilever: hop-ups
  await page.getByLabel('Scaffold type').selectOption('cantilever');
  r.kinds = await page.getByLabel('Cantilever kind').locator('option').evaluateAll((os) => os.map((o) => o.textContent.trim()));
  await page.getByRole('button', { name: 'Fill taught set-up' }).click();
  await page.getByRole('textbox', { name: 'Length' }).fill('26');
  await page.getByRole('textbox', { name: 'Number of lifts' }).fill('2');
  await page.getByTestId('add-hop-up').click();
  await page.getByRole('textbox', { name: 'Hop-up 1 length' }).fill('10');
  r.hopRows = await page.getByTestId('hop-ups').innerText();
  r.hopIssues = await page.locator('.issues li').allInnerTexts();
  await page.locator('section').filter({ has: page.getByTestId('hop-ups') }).screenshot({ path: `${OUT}/t107-cantilever-hop-up-iphone.png` });
  await page.getByTestId('page-2').locator('section').nth(0).screenshot({ path: `${OUT}/t107-cantilever-kind-iphone.png` });
  await page.locator('.results').screenshot({ path: `${OUT}/t107-cantilever-hop-up-gear-list-iphone.png` });
  r.hopGear = await page.locator('.gear-row').count();
  // hop-up in the cantilever kinds
  await page.getByLabel('Cantilever kind').selectOption('inner');
  r.innerBoards = await page.getByRole('textbox', { name: 'Inside boards' }).inputValue();
  r.innerIssues = await page.locator('.issues li').allInnerTexts();
  await page.getByLabel('Cantilever kind').selectOption('fan');
  r.fanIssues = await page.locator('.issues li').allInnerTexts();
  await page.getByLabel('Cantilever kind').selectOption('full');
  r.fullNote = await page.getByTestId('not-calculated-results').innerText();
  await page.getByTestId('cantilever-kind').scrollIntoViewIfNeeded();
  await page.getByTestId('page-2').locator('section').nth(0).screenshot({ path: `${OUT}/t107-cantilever-full-design-needed-iphone.png` });

  // Hop-up also on Independent
  await page.getByLabel('Scaffold type').selectOption('independent');
  r.independentHopUps = await page.getByTestId('hop-ups').count();

  // Loading bay
  await page.getByLabel('Scaffold type').selectOption('loading-bay');
  await page.getByRole('textbox', { name: 'Length' }).fill('11');
  await page.getByRole('textbox', { name: 'Number of lifts' }).fill('3');
  r.dutyHidden = await page.getByLabel('Duty').count();
  await page.getByTestId('lb-width').getByRole('radio', { name: '10 boards' }).click();
  r.lbStats = await page.getByTestId('lb-stats').innerText();
  r.lbBays = await page.getByTestId('lb-bay-counts').innerText();
  const lbPlan = page.getByTestId('loading-bay-plan');
  const a = await box(page.getByTestId('page-2').locator('section').nth(0));
  const b = await box(lbPlan);
  await page.screenshot({ path: `${OUT}/t107-loading-bay-setup-iphone.png`, fullPage: true, clip: { x: 0, y: a.y, width: 390, height: b.y + b.height - a.y + 8 } });
  r.lbIssues = await page.locator('.issues li').allInnerTexts();
  await page.locator('.results').screenshot({ path: `${OUT}/t107-loading-bay-gear-list-iphone.png` });
  r.lbGear = await page.locator('.gear-row').count();
  await page.getByTestId('lb-beams').getByRole('radio', { name: 'With beams' }).click();
  r.lbWithBeamsMissing = await page.locator('.empty').allInnerTexts();
  await page.getByRole('textbox', { name: 'Number of bays', exact: true }).first().fill('4');
  await page.getByTestId('loading-bay-plan').scrollIntoViewIfNeeded();
  r.lbWithBeamsStats = await page.getByTestId('lb-stats').innerText();
  r.lbWithBeamsIssues = await page.locator('.issues li').allInnerTexts();
  await page.getByTestId('lb-not-calculated').screenshot({ path: `${OUT}/t107-loading-bay-not-calculated-iphone.png` });
} finally {
  r.errors = errors;
  console.log(JSON.stringify(r, null, 2));
  await browser.close();
}
