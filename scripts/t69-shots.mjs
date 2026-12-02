// iPhone 14: gap from structure in inches. Usage: node scripts/t69-shots.mjs <url>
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
  await page.getByLabel('Job name').fill('Gap inches check');
  await page.getByRole('button', { name: /Continue to scaffold/i }).click();
  // Job unit is feet by default, so the gap must show in inches.
  r.unit = await page.getByRole('radiogroup', { name: 'Length unit' }).locator('[aria-checked="true"]').innerText();
  const gap = page.getByRole('textbox', { name: 'Gap from structure' });
  await gap.fill('11.811');
  await gap.blur();
  r.gapValue = await gap.inputValue();
  r.gapUnit = await page.locator('[data-testid="gap-field"] .num-unit').innerText();
  r.hint = await page.locator('.field-hint').filter({ hasText: /^in$|^mm$/ }).first().innerText();
  r.help = await page.locator('.help').filter({ hasText: /225mm/ }).first().innerText();
  r.mmNote = await page.locator('[data-testid="gap-field"] .dim-mm').innerText();
  r.rail = await page.getByText('Inside handrail', { exact: false }).count();
  await page.evaluate(() => {
    for (const s of ['.masthead', '.workflow', '.disclaimer']) { const n = document.querySelector(s); if (n) n.style.display = 'none'; }
    document.querySelector('[data-testid="gap-field"]')?.scrollIntoView({ block: 'center' });
  });
  const field = page.locator('.field').filter({ has: page.getByTestId('gap-field') });
  // Include the inside-handrail choice that appears once the gap is over the limit.
  const rail = page.locator('.field').filter({ has: page.getByRole('radiogroup', { name: 'Inside guardrail' }) });
  const box1 = await field.boundingBox();
  const box2 = await rail.boundingBox();
  const clip = box1 && box2
    ? { x: Math.min(box1.x, box2.x), y: box1.y, width: Math.max(box1.x + box1.width, box2.x + box2.width) - Math.min(box1.x, box2.x), height: box2.y + box2.height - box1.y }
    : undefined;
  await page.screenshot({ path: `${OUT}/t69-gap-inches-iphone.png`, clip, animations: 'disabled' });
} finally {
  r.errors = errors;
  console.log(JSON.stringify(r, null, 2));
  await browser.close();
}
