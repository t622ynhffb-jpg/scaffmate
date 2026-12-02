// iPhone 14 check of the two-page flow. Usage: node scripts/t63-shots.mjs <url>
// Saves page 1, page 2 top and page 2 bottom to ../screenshots and prints checks as JSON.
import { resolve } from 'node:path';
import { chromium, devices } from 'playwright';

const URL_ = process.argv[2];
const OUT = resolve(process.cwd(), '../screenshots');
const DRAWING = resolve(OUT, 'user-site-photo.jpg');
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 14'] });
const page = await ctx.newPage();
page.setDefaultTimeout(15000);
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const r = {};
try {
  await page.goto(URL_);
  await page.getByLabel('Job name').fill('Mill Lane front');
  await page.getByLabel('Address', { exact: true }).fill('10 Example Road\nTown\nAB1 2CD');
  r.mapLinks = await page.locator('.map-links a').evaluateAll((as) => as.map((a) => ({ name: a.textContent.trim(), href: a.getAttribute('href'), target: a.getAttribute('target'), rel: a.getAttribute('rel') })));
  r.page1HasOurSketch = await page.locator('.drawing-preview').count();
  r.uploadPromptVisible = await page.getByRole('button', { name: /Upload drawing/ }).isVisible().catch(() => false)
    || await page.getByText(/Upload drawing/).isVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${OUT}/t63-page-1-iphone.png`, fullPage: true });
  // User's own photo only — never our generated sketch.
  await page.getByLabel('Upload drawing').setInputFiles(DRAWING);
  await page.locator('.drawing-preview').waitFor();
  r.drawingAlt = await page.locator('.drawing-preview').getAttribute('alt');
  r.drawingStoredBytes = await page.locator('.drawing-preview').evaluate((i) => i.src.length);
  r.drawingIsOurSketch = await page.locator('.drawing-preview').evaluate((i) => /PLAN|ELEVATION|Bay 1/i.test(i.alt || '') || /26ft-one-lift-plan/.test(i.src));

  await page.getByRole('button', { name: /Continue to scaffold/i }).click();
  await page.getByLabel('Duty').selectOption('general');
  await page.getByLabel('Length', { exact: true }).fill('26');
  await page.getByLabel('Outside boards', { exact: true }).fill('4');
  await page.getByLabel('Inside boards', { exact: true }).fill('2');
  await page.getByRole('radio', { name: 'Metres (m)' }).click();
  r.lengthInM = await page.getByLabel('Length', { exact: true }).inputValue();
  await page.getByLabel('Gap from structure', { exact: true }).fill('0.3');
  r.handrailShownAt300mm = await page.getByRole('radiogroup', { name: 'Inside guardrail' }).isVisible();
  await page.getByRole('radio', { name: 'Feet (ft)' }).click();
  r.lengthBackInFt = await page.getByLabel('Length', { exact: true }).inputValue();
  r.gapInFt = await page.getByLabel('Gap from structure', { exact: true }).inputValue();
  for (let i = 0; i < 10; i++) await page.getByRole('radio', { name: i % 2 ? 'Feet (ft)' : 'Metres (m)' }).click();
  r.lengthAfter10Switches = await page.getByLabel('Length', { exact: true }).inputValue();
  await page.getByLabel('Gap from structure', { exact: true }).fill('0.5');
  r.handrailShownAt152mm = await page.getByRole('radiogroup', { name: 'Inside guardrail' }).isVisible();
  await page.getByLabel('Gap from structure', { exact: true }).fill('1');
  await page.getByLabel('Number of lifts', { exact: true }).fill('3');
  await page.getByLabel('Kicker height', { exact: true }).fill('0.66');
  await page.getByLabel('Ladder position', { exact: true }).selectOption('front-left');
  r.liftHeightShown = await page.getByLabel('Lift height', { exact: true }).inputValue();
  r.bays = await page.locator('.baybar > div').count();
  await page.getByRole('switch', { name: 'Ladder up to lift 3' }).click();
  r.hatches = await page.locator('.gear-row', { hasText: 'Ladder hatch openings' }).locator('.qty').innerText().catch(() => '0');
  r.gates = await page.locator('.gear-row', { hasText: 'Ladder gates' }).locator('.qty').innerText().catch(() => '0');
  const swivels = async () => page.locator('.gear-row', { hasText: 'Swivels' }).locator('.qty').innerText();
  r.swivelsSwivelSwivel = await swivels();
  await page.getByRole('radio', { name: 'Double / swivel' }).last().click();
  r.swivelsDoubleSwivel = await swivels();
  await page.getByRole('radio', { name: 'No', exact: true }).click();
  r.tiesLineWhenNo = await page.locator('.gear-row', { hasText: 'Anchor ties' }).count();
  await page.getByRole('radio', { name: 'Yes', exact: true }).click();
  r.tiesLineWhenYes = await page.locator('.gear-row', { hasText: 'Anchor ties' }).count();
  // Owner t64: front ladder up to lift 2 is a gate. (lift 3 was turned off earlier)
  await page.getByLabel('Lift 2 ladder position').selectOption('front-left');
  r.upperGates = await page.locator('.gear-row', { hasText: 'Ladder gates' }).locator('.qty').innerText();
  r.upperHatches = await page.locator('.gear-row', { hasText: 'Ladder hatch openings' }).locator('.qty').innerText().catch(() => '0');
  await page.getByRole('button', { name: 'View sketches' }).click();
  await page.locator('#job-sketches [data-sketch="elevation"]').waitFor();

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${OUT}/t63-page-2-top-iphone.png` });
  await page.locator('#ladders').scrollIntoViewIfNeeded();
  await page.evaluate(() => document.querySelector('#ladders')?.scrollIntoView({ block: 'start' }));
  await page.screenshot({ path: `${OUT}/t63-page-2-middle-iphone.png` });
  await page.evaluate(() => document.querySelector('#additional-equipment')?.scrollIntoView({ block: 'end' }));
  await page.screenshot({ path: `${OUT}/t63-page-2-bottom-iphone.png` });
  await page.screenshot({ path: `${OUT}/t63-page-2-full-iphone.png`, fullPage: true });
  await page.evaluate(() => {
    for (const sel of ['.masthead', '.workflow', '.disclaimer']) { const n = document.querySelector(sel); if (n) n.style.display = 'none'; }
    document.querySelectorAll('.sketch-frame').forEach((n) => { n.style.overflow = 'visible'; n.style.maxHeight = 'none'; });
  });
  await page.locator('#job-sketches [data-sketch="elevation"]').scrollIntoViewIfNeeded();
  await page.locator('#job-sketches [data-sketch="elevation"]').screenshot({ path: `${OUT}/t64-upper-front-gate-elevation-iphone.png` });
  await page.locator('#job-sketches').screenshot({ path: `${OUT}/t64-page-2-sketches-iphone.png` });
  await page.evaluate(() => { for (const sel of ['.masthead', '.workflow', '.disclaimer']) { const n = document.querySelector(sel); if (n) n.style.display = ''; } });

  await page.getByRole('tab', { name: /Job setup/i }).click();
  const wa = await page.getByRole('link', { name: /Share on WhatsApp/ }).getAttribute('href');
  r.whatsappHasGearList = decodeURIComponent(wa).includes('Ladder hatch openings');
  r.whatsappStart = decodeURIComponent(wa).slice(0, 120);
  await page.getByTestId('page-1').getByRole('button', { name: 'Save job' }).click();
  await page.reload();
  const v = await page.getByLabel('Saved jobs').locator('option').nth(1).getAttribute('value');
  await page.getByLabel('Saved jobs').selectOption(v);
  r.reloadedDrawing = await page.locator('.drawing-preview').isVisible();
  await page.getByRole('tab', { name: /Scaffold/i }).click();
  r.reloadedLengthFt = await page.getByLabel('Length', { exact: true }).inputValue();
  r.reloadedSwivels = await swivels();
} finally {
  r.errors = errors;
  console.log(JSON.stringify(r, null, 2));
  await browser.close();
}
