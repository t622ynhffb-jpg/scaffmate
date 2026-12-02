// iPhone 14: 3-lift job, ladders alternating ends. Usage: node scripts/t67-shots.mjs <url>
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
  await page.getByLabel('Job name').fill('26ft three-lift alternating');
  await page.getByRole('button', { name: /Continue to scaffold/i }).click();
  await page.getByLabel('Duty').selectOption('general');
  await page.getByLabel('Length', { exact: true }).fill('26');
  await page.getByLabel('Outside boards', { exact: true }).fill('4');
  await page.getByLabel('Inside boards', { exact: true }).fill('2');
  await page.getByLabel('Number of lifts', { exact: true }).fill('3');
  await page.getByLabel('Kicker height', { exact: true }).fill('0.66');
  await page.getByLabel('Ladder position', { exact: true }).selectOption('front-left');
  r.lift2 = await page.getByLabel('Lift 2 ladder position').inputValue();
  r.lift3 = await page.getByLabel('Lift 3 ladder position').inputValue();
  r.gates = await page.locator('.gear-row', { hasText: 'Ladder gates' }).locator('.qty').innerText();
  r.hatches = await page.locator('.gear-row', { hasText: 'Ladder hatch openings' }).locator('.qty').innerText();
  await page.getByRole('button', { name: 'View sketches' }).click();
  await page.locator('#job-sketches [data-sketch="elevation"]').waitFor();
  await page.evaluate(() => {
    for (const sel of ['.masthead', '.workflow', '.disclaimer']) { const n = document.querySelector(sel); if (n) n.style.display = 'none'; }
    document.querySelectorAll('.sketch-frame').forEach((n) => { n.style.overflow = 'visible'; n.style.maxHeight = 'none'; });
  });
  await page.locator('#job-sketches').scrollIntoViewIfNeeded();
  await page.locator('#job-sketches').screenshot({ path: `${OUT}/t67-alternating-ladders-iphone.png` });
  await page.locator('#job-sketches [data-sketch="elevation"]').screenshot({ path: `${OUT}/t67-alternating-ladders-elevation-iphone.png` });
} finally {
  r.errors = errors;
  console.log(JSON.stringify(r, null, 2));
  await browser.close();
}
