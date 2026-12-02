// iPhone 14: six-type dropdown and a non-calculated type. Usage: node scripts/t68-shots.mjs <url>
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
try {
  await page.goto(URL_);
  await page.getByLabel('Job name').fill('Type list check');
  await page.getByRole('button', { name: /Continue to scaffold/i }).click();
  const sel = page.getByLabel('Scaffold type');
  r.options = await sel.locator('option').evaluateAll((os) => os.map((o) => ({ value: o.value, label: o.textContent.trim() })));
  await page.evaluate(() => {
    for (const s of ['.masthead', '.workflow', '.disclaimer']) { const n = document.querySelector(s); if (n) n.style.display = 'none'; }
    const el = document.querySelector('[aria-label="Scaffold type"]');
    if (el) { el.setAttribute('size', String(el.options.length)); el.style.height = 'auto'; }
  });
  await sel.screenshot({ path: `${OUT}/t68-type-dropdown-iphone.png` });
  await page.evaluate(() => {
    const el = document.querySelector('[aria-label="Scaffold type"]');
    if (el) { el.removeAttribute('size'); el.style.height = ''; }
  });
  await sel.selectOption('birdcage');
  r.selected = await sel.inputValue();
  r.note = await page.getByTestId('not-calculated').innerText();
  r.resultsNote = await page.getByTestId('not-calculated-results').innerText();
  r.gearRows = await page.locator('.gear-row').count();
  r.sketches = await page.locator('#job-sketches [data-sketch="elevation"]').count();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('[data-testid="page-2"]').locator('.stack').first().screenshot({ path: `${OUT}/t68-birdcage-selected-iphone.png` });
  await page.locator('.results').screenshot({ path: `${OUT}/t68-birdcage-results-iphone.png` });
} finally {
  r.errors = errors;
  console.log(JSON.stringify(r, null, 2));
  await browser.close();
}
