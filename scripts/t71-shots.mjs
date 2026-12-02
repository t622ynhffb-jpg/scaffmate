// iPhone 14: cladding choice. Usage: node scripts/t71-shots.mjs <url>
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
  await page.getByLabel('Job name').fill('Cladding check');
  await page.getByRole('button', { name: /Continue to scaffold/i }).click();
  await page.getByLabel('Scaffold type').selectOption('independent');
  await page.getByLabel('Duty').selectOption('light');
  const sel = page.getByLabel('Cladding', { exact: true });
  r.options = await sel.locator('option').evaluateAll((os) => os.map((o) => ({ value: o.value, label: o.textContent.trim() })));
  await page.evaluate(() => {
    for (const s of ['.masthead', '.workflow', '.disclaimer']) { const n = document.querySelector(s); if (n) n.style.display = 'none'; }
    const el = document.querySelector('[aria-label="Cladding"]');
    if (el) { el.setAttribute('size', String(el.options.length)); el.style.height = 'auto'; }
    document.querySelector('[data-testid="cladding-field"]')?.scrollIntoView({ block: 'center' });
  });
  const field = page.locator('.field').filter({ has: page.getByTestId('cladding-field') });
  await field.screenshot({ path: `${OUT}/t71-cladding-dropdown-iphone.png` });
  await page.evaluate(() => {
    const el = document.querySelector('[aria-label="Cladding"]');
    if (el) { el.removeAttribute('size'); el.style.height = ''; }
  });
  await sel.selectOption('netting');
  r.selected = await sel.inputValue();
  r.help = await field.locator('.help').innerText();
} finally {
  r.errors = errors;
  console.log(JSON.stringify(r, null, 2));
  await browser.close();
}
