// iPhone 14: Bays section with the max-bay reason. Usage: node scripts/t79-shots.mjs <url>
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
  await page.getByLabel('Job name').fill('Bay reason check');
  await page.getByRole('button', { name: /Continue to scaffold/i }).click();
  await page.getByLabel('Duty').selectOption('light');
  await page.getByRole('textbox', { name: 'Length' }).fill('26');
  await page.getByRole('textbox', { name: 'Outside boards' }).fill('4');
  await page.getByRole('textbox', { name: 'Inside boards' }).fill('2');
  await page.getByRole('textbox', { name: 'Number of lifts' }).fill('1');
  // Lift height defaults to 2m; kicker defaults to 200mm in the bay plan if left blank.
  await page.evaluate(() => {
    for (const s of ['.masthead', '.workflow', '.disclaimer']) { const n = document.querySelector(s); if (n) n.style.display = 'none'; }
  });
  const section = page.getByTestId('bays-section');
  await section.scrollIntoViewIfNeeded();
  r.reason = await page.getByTestId('bay-reason').innerText();
  r.dutyHelp = await page.locator('.field').filter({ has: page.getByLabel('Duty') }).locator('.help').innerText();
  const field = page.locator('section').filter({ has: page.getByTestId('bays-section') });
  await field.screenshot({ path: `${OUT}/t79-bays-reason-iphone.png` });
} finally {
  r.errors = errors;
  console.log(JSON.stringify(r, null, 2));
  await browser.close();
}
