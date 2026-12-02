// iPhone 14: optional kicker in the Lifts section. Usage: node scripts/t80-shots.mjs <url>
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
  await page.getByLabel('Job name').fill('Kicker option check');
  await page.getByRole('button', { name: /Continue to scaffold/i }).click();
  await page.getByLabel('Duty').selectOption('general');
  await page.getByRole('textbox', { name: 'Length' }).fill('26');
  await page.getByRole('textbox', { name: 'Outside boards' }).fill('4');
  await page.getByRole('textbox', { name: 'Inside boards' }).fill('2');
  await page.getByRole('textbox', { name: 'Number of lifts' }).fill('3');
  await page.getByRole('textbox', { name: 'Kicker height' }).fill('0.66');
  await page.evaluate(() => {
    for (const s of ['.masthead', '.workflow', '.disclaimer']) { const n = document.querySelector(s); if (n) n.style.display = 'none'; }
  });
  const opt = page.getByTestId('kicker-option');
  await opt.scrollIntoViewIfNeeded();
  r.checked = await page.getByRole('switch', { name: 'Kicker' }).getAttribute('aria-checked');
  r.heightVisible = await page.getByRole('textbox', { name: 'Kicker height' }).count();
  const lifts = page.locator('section').filter({ has: page.getByTestId('kicker-option') });
  await lifts.screenshot({ path: `${OUT}/t80-kicker-option-iphone.png` });
} finally {
  r.errors = errors;
  console.log(JSON.stringify(r, null, 2));
  await browser.close();
}
