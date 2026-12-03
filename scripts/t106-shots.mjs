// iPhone 14: stop-end ladder on the sketch (elevation + plan). Usage: node scripts/t106-shots.mjs <url>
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
const shoot = async (name) => {
  await page.evaluate(() => document.querySelectorAll('.sketch-frame').forEach((n) => { n.style.overflow = 'visible'; n.style.maxHeight = 'none'; }));
  await page.getByTestId('page-2').locator('[data-sketch="elevation"]').screenshot({ path: `${OUT}/${name}-elevation-iphone.png` });
  await page.getByTestId('page-2').locator('[data-sketch="plan"]').screenshot({ path: `${OUT}/${name}-plan-iphone.png` });
};
try {
  await page.goto(URL_);
  await page.getByLabel('Job name').fill('Stop-end ladder check');
  await page.getByRole('button', { name: /Continue to scaffold/i }).click();
  await page.getByRole('button', { name: 'Fill taught set-up' }).click();
  await page.getByRole('textbox', { name: 'Length' }).fill('26');
  await page.getByRole('textbox', { name: 'Number of lifts' }).fill('2');
  await hide();
  await page.getByRole('button', { name: /View sketches/ }).click();
  r.groundOptions = await page.getByLabel('Ladder position', { exact: true }).locator('option').evaluateAll((os) => os.map((o) => o.textContent.trim()));
  await page.getByLabel('Ladder position', { exact: true }).selectOption('front-left');
  await page.getByLabel('Lift 2 ladder position').selectOption('internal-right');
  await page.getByTestId('page-2').locator('[data-sketch="elevation"]').scrollIntoViewIfNeeded();
  await shoot('t106-front-ladder');
  await page.getByLabel('Ladder position', { exact: true }).selectOption('stop-end-left');
  await page.getByLabel('Lift 2 ladder position').selectOption('stop-end-right');
  r.gearStopEnd = await page.locator('.gear-row').count();
  r.issues = await page.locator('.issues li').allInnerTexts();
  await page.getByTestId('page-2').locator('[data-sketch="elevation"]').scrollIntoViewIfNeeded();
  await shoot('t106-stop-end-ladder');
  r.elevationTags = await page.getByTestId('page-2').locator('[data-sketch="elevation"]').innerText();
  await page.getByLabel('Ladder position', { exact: true }).selectOption('stop-end-right');
  await page.getByLabel('Lift 2 ladder position').selectOption('stop-end-left');
  await shoot('t106-stop-end-right-ladder');
} finally {
  r.errors = errors;
  console.log(JSON.stringify(r, null, 2));
  await browser.close();
}
