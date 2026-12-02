// Builds nothing: run `npm run build` first. Serves dist/ with `vite preview`, drives the UI in
// headless Chromium and saves PNGs to ../screenshots. Also checks that a saved job survives a reload.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const OUT = resolve(process.cwd(), '../screenshots');
mkdirSync(OUT, { recursive: true });
const PORT = 4173;
const server = spawn(resolve('node_modules/.bin/vite'), ['preview', '--port', String(PORT), '--strictPort'], { stdio: 'pipe' });
await new Promise((res, rej) => {
  server.stdout.on('data', (d) => d.toString().includes(String(PORT)) && res());
  server.on('exit', (c) => rej(new Error(`preview exited ${c}`)));
  setTimeout(() => rej(new Error('preview timeout')), 20000);
});

async function top(page) {
  await page.evaluate(() => { window.scrollTo(0, 0); document.querySelector('.editor')?.scrollTo(0, 0); });
}

async function fillJob(page, j) {
  console.error('filling', j.name);
  await page.getByRole('button', { name: 'New job' }).click();
  await page.getByRole('tab', { name: /Job setup/i }).click();
  await page.getByLabel('Job name').fill(j.name);
  await page.locator('.more-details summary').click();
  await page.getByLabel('Customer').fill(j.customer);
  await page.getByLabel('Address').fill(j.address);
  await page.getByRole('button', { name: /Continue to scaffold/i }).click();
  await page.getByLabel('Length', { exact: true }).fill(String(j.lengthFt));
  await page.getByLabel('Number of lifts', { exact: true }).fill(String(j.lifts));
  await page.getByRole('button', { name: 'Fill taught set-up' }).click();
  await page.locator('.editor').evaluate((e) => { e.scrollTop = 0; window.scrollTo(0, 0); });
}

const browser = await chromium.launch();
const results = {};
try {
  for (const vp of [{ name: 'desktop', width: 1280, height: 900 }, { name: 'mobile', width: 390, height: 844 }]) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.name === 'mobile' ? 2 : 1 });
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`http://localhost:${PORT}/`);

    // new job opens blank on the Job Setup tab
    results[`${vp.name}-blank-jobname`] = await page.getByLabel('Job name').inputValue();
    await top(page);
    await page.screenshot({ path: `${OUT}/job-setup-tab-${vp.name}.png`, fullPage: true });
    if (vp.name === 'mobile') {
      await page.evaluate(() => {
        for (const sel of ['.masthead', '.workflow', '.disclaimer']) {
          const n = document.querySelector(sel);
          if (n) n.style.display = 'none';
        }
      });
      await page.locator('[data-testid="page-1"]').screenshot({ path: `${OUT}/job-page-1-mobile.png` });
      await page.evaluate(() => {
        for (const sel of ['.masthead', '.workflow', '.disclaimer']) {
          const n = document.querySelector(sel);
          if (n) n.style.display = '';
        }
      });
    }

    await fillJob(page, { name: '26ft one-lift (spec example)', customer: 'Example', address: 'Test street', lengthFt: 26, lifts: 1 });
    await page.getByRole('button', { name: /13ft tube/ }).click();
    if (vp.name === 'desktop') {
      await top(page); await page.screenshot({ path: `${OUT}/26ft-one-lift-desktop.png`, fullPage: true });
    } else {
      await page.locator('.results').screenshot({ path: `${OUT}/26ft-one-lift-mobile.png` });
      await top(page); await page.screenshot({ path: `${OUT}/26ft-one-lift-full-mobile.png`, fullPage: true });
      await page.getByRole('button', { name: 'Sketches' }).click();
      await page.locator('[data-sketch="elevation"]').scrollIntoViewIfNeeded();
      await page.evaluate(() => {
        for (const sel of ['.masthead', '.workflow', '.disclaimer']) { const n = document.querySelector(sel); if (n) n.style.display = 'none'; }
        document.querySelectorAll('.sketch-frame').forEach((n) => { n.style.overflow = 'visible'; n.style.maxHeight = 'none'; });
      });
      await page.locator('.sketches').screenshot({ path: `${OUT}/26ft-one-lift-sketches-mobile.png` });
      await page.locator('[data-sketch="elevation"]').screenshot({ path: `${OUT}/26ft-one-lift-elevation-mobile.png` });
      await page.locator('[data-sketch="plan"]').screenshot({ path: `${OUT}/26ft-one-lift-plan-mobile.png` });
      await page.evaluate(() => { for (const sel of ['.masthead', '.workflow', '.disclaimer']) { const n = document.querySelector(sel); if (n) n.style.display = ''; } });

      await fillJob(page, { name: '26ft three-lift', customer: 'Example', address: 'Test street', lengthFt: 26, lifts: 3 });
      await page.getByRole('button', { name: 'Sketches' }).click();
      await page.locator('[data-sketch="elevation"]').scrollIntoViewIfNeeded();
      await page.evaluate(() => {
        for (const sel of ['.masthead', '.workflow', '.disclaimer']) { const n = document.querySelector(sel); if (n) n.style.display = 'none'; }
        document.querySelectorAll('.sketch-frame').forEach((n) => { n.style.overflow = 'visible'; n.style.maxHeight = 'none'; });
      });
      await page.locator('[data-sketch="elevation"]').screenshot({ path: `${OUT}/26ft-three-lift-elevation-mobile.png` });
      await page.locator('[data-sketch="plan"]').screenshot({ path: `${OUT}/26ft-three-lift-plan-mobile.png` });
      await page.evaluate(() => { for (const sel of ['.masthead', '.workflow', '.disclaimer']) { const n = document.querySelector(sel); if (n) n.style.display = ''; } });
      // new additional-equipment tick list: hide the sticky header so the section head is in the shot
      await page.evaluate(() => {
        for (const sel of ['.masthead', '.workflow', '.disclaimer']) {
          const n = document.querySelector(sel);
          if (n) n.style.display = 'none';
        }
        document.querySelector('#additional-equipment')?.scrollIntoView({ block: 'start' });
      });
      await page.locator('#additional-equipment').screenshot({ path: `${OUT}/additional-equipment-mobile.png` });
      await page.evaluate(() => {
        for (const sel of ['.masthead', '.workflow', '.disclaimer']) {
          const n = document.querySelector(sel);
          if (n) n.style.display = '';
        }
      });
    }
    results[`${vp.name}-26ft-lines`] = await page.locator('.gear-row .gear-head').allInnerTexts();

    if (vp.name === 'desktop') {
      await page.getByRole('button', { name: 'Save job' }).click();
      await fillJob(page, { name: '60ft four-lift', customer: 'Example', address: 'High street', lengthFt: 60, lifts: 4 });
      await page.getByRole('button', { name: /Doubles/ }).click();
      await top(page); await page.screenshot({ path: `${OUT}/60ft-four-lift-desktop.png`, fullPage: true });
      results['60ft-lines'] = await page.locator('.gear-row .gear-head').allInnerTexts();
      await page.getByRole('button', { name: 'Save job' }).click();

      await fillJob(page, { name: '13ft three-lift (spec example)', customer: 'Example', address: 'Mill lane', lengthFt: 13, lifts: 3 });
      await page.getByLabel('Loading quantities (round up)').check();
      await top(page); await page.screenshot({ path: `${OUT}/13ft-three-lift-loading-desktop.png`, fullPage: true });
      // expanded lines: 3-lift standard pattern (owner-confirmed) and swivels (guidance, with sources)
      await page.getByLabel('Loading quantities (round up)').uncheck();
      await page.getByRole('button', { name: /16ft tube/ }).click();
      await page.getByRole('button', { name: /Swivels/ }).click();
      await top(page); await page.screenshot({ path: `${OUT}/13ft-three-lift-rules-expanded-desktop.png`, fullPage: true });
      await page.getByRole('button', { name: /16ft tube/ }).click();
      await page.getByRole('button', { name: /Swivels/ }).click();
      await page.getByRole('button', { name: /28in butt/ }).click();
      await page.getByRole('button', { name: /Anchor ties/ }).click();
      await top(page); await page.screenshot({ path: `${OUT}/13ft-three-lift-halo-ties-expanded-desktop.png`, fullPage: true });

      // reload and reopen the first saved job: it must come back with the same gear list
      await page.reload();
      const opts = await page.getByLabel('Saved jobs').locator('option').allInnerTexts();
      results['saved-options'] = opts;
      const firstValue = await page.getByLabel('Saved jobs').locator('option').nth(2).getAttribute('value');
      await page.getByLabel('Saved jobs').selectOption(firstValue);
      await page.getByRole('tab', { name: /Job setup/i }).click();
      results['reopened-name'] = await page.getByLabel('Job name').inputValue();
      await page.getByRole('tab', { name: /Scaffold/i }).click();
      results['reopened-lines'] = await page.locator('.gear-row .gear-head').allInnerTexts();
    }
    results[`${vp.name}-page-errors`] = errors;
    await ctx.close();
  }
} finally {
  await browser.close();
  server.kill();
}
console.log(JSON.stringify(results, null, 2));
