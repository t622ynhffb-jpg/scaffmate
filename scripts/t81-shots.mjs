// iPhone 14: 26ft 3-lift sketch with ledger braces. Usage: node scripts/t81-shots.mjs <url>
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
  await page.getByLabel('Job name').fill('26ft three-lift ledger braces');
  await page.getByRole('button', { name: /Continue to scaffold/i }).click();
  await page.getByLabel('Duty').selectOption('general');
  await page.getByRole('textbox', { name: 'Length' }).fill('26');
  await page.getByRole('textbox', { name: 'Outside boards' }).fill('4');
  await page.getByRole('textbox', { name: 'Inside boards' }).fill('2');
  await page.getByRole('textbox', { name: 'Number of lifts' }).fill('3');
  await page.getByRole('textbox', { name: 'Kicker height' }).fill('0.66');
  await page.getByLabel('Ladder position', { exact: true }).selectOption('front-left');
  r.legend = await page.getByTestId('sketch-legend').innerText().catch(() => '');
  await page.getByRole('button', { name: 'View sketches' }).click();
  await page.locator('#job-sketches [data-sketch="elevation"]').waitFor();
  r.legend = await page.getByTestId('sketch-legend').innerText();
  r.ledgerLines = await page.locator('#job-sketches line[data-role="ledger-brace"]').count();
  r.elevLedger = await page.locator('#job-sketches [data-sketch="elevation"] line[data-role="ledger-brace"]').count();
  r.planLedger = await page.locator('#job-sketches [data-sketch="plan"] line[data-role="ledger-brace"]').count();
  await page.evaluate(() => {
    for (const sel of ['.masthead', '.workflow', '.disclaimer']) { const n = document.querySelector(sel); if (n) n.style.display = 'none'; }
    document.querySelectorAll('.sketch-frame').forEach((n) => { n.style.overflow = 'visible'; n.style.maxHeight = 'none'; });
  });
  await page.locator('#job-sketches').scrollIntoViewIfNeeded();
  await page.locator('#job-sketches').screenshot({ path: `${OUT}/t81-ledger-braces-iphone.png` });
  await page.locator('#job-sketches [data-sketch="elevation"]').screenshot({ path: `${OUT}/t81-ledger-braces-elevation-iphone.png` });
  await page.locator('#job-sketches [data-sketch="plan"]').screenshot({ path: `${OUT}/t81-ledger-braces-plan-iphone.png` });
} finally {
  r.errors = errors;
  console.log(JSON.stringify(r, null, 2));
  await browser.close();
}
