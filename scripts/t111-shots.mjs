// iPhone 14: drawing reader. Google is MOCKED (page.route); the key used is a fake test string. Usage: node scripts/t111-shots.mjs <url>
import { resolve } from 'node:path';
import { chromium, devices } from 'playwright';

const URL_ = process.argv[2];
const OUT = resolve(process.cwd(), '../screenshots');
const FAKE = 'AIzaSy-FAKE-TEST-KEY-0000000000';
const READING = {
  scaffold_type: 'independent', duty: 'general', drawing_unit: 'ft', length: { value: 40, unit: 'ft' }, lifts: 3,
  kicker_height: { value: 8, unit: 'in' }, lift_height: { value: 2, unit: 'm' }, outside_boards: 4, inside_boards: 2,
  ground_ladder: 'front-left', ties: null, cladding: null, gap_from_structure: null, boarded_lifts: null,
  other_details: ['Scale 1:50', 'Sample test drawing'], unreadable: [],
};
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 14'] });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const r = { requests: [] };
let mode = 'ok';
await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
  const req = route.request();
  r.requests.push({ url: req.url(), hasKeyHeader: req.headers()['x-goog-api-key'] === FAKE, keyInBody: (req.postData() ?? '').includes(FAKE), keyInUrl: req.url().includes(FAKE) });
  if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
  const cors = { 'access-control-allow-origin': '*' };
  if (mode === 'quota') return route.fulfill({ status: 429, headers: cors, contentType: 'application/json', body: JSON.stringify({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded' } }) });
  await new Promise((s) => setTimeout(s, 600));
  return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(READING) }] } }] }) });
});
const hide = () => page.evaluate(() => { for (const s of ['.masthead', '.disclaimer']) { const n = document.querySelector(s); if (n) n.style.display = 'none'; } });
try {
  await page.goto(URL_);
  await hide();
  await page.getByLabel('Job name').fill('Mill Lane');
  // No key yet: upload shows the hint, no request is made
  await page.getByLabel('Upload drawing').setInputFiles(`${OUT}/t111-sample-drawing.png`);
  await page.getByTestId('no-key-note').waitFor();
  r.noKeyNote = await page.getByTestId('no-key-note').innerText();
  r.requestsBeforeKey = r.requests.length;
  await page.getByRole('button', { name: 'Remove' }).click();

  // Settings
  const settings = page.getByTestId('settings');
  await settings.locator('summary').click();
  await page.getByLabel('Google Gemini key').fill(FAKE);
  await settings.scrollIntoViewIfNeeded();
  await settings.screenshot({ path: `${OUT}/t111-settings-key-field-iphone.png` });
  await page.getByRole('button', { name: 'Save key' }).click();
  r.keyStatus = await page.getByTestId('key-status').innerText();
  await settings.screenshot({ path: `${OUT}/t111-settings-key-saved-iphone.png` });
  r.storedKeyOk = await page.evaluate((k) => localStorage.getItem('scaffmate.geminiKey.v1') === k, FAKE);

  // Upload with key: reads automatically
  mode = 'ok';
  await page.getByLabel('Upload drawing').setInputFiles(`${OUT}/t111-sample-drawing.png`);
  await page.getByTestId('reading-status').waitFor();
  await page.locator('.dropzone').screenshot({ path: `${OUT}/t111-upload-reading-iphone.png` });
  await page.getByTestId('reading-page1').waitFor();
  r.sentNote = await page.getByTestId('sent-to-google').innerText();
  const dz = page.locator('.dropzone');
  await dz.scrollIntoViewIfNeeded();
  await dz.screenshot({ path: `${OUT}/t111-upload-result-iphone.png` });
  r.page1Summary = await page.getByTestId('reading-page1').innerText();

  // Page 2: markers
  await page.getByRole('button', { name: /Continue to scaffold/i }).click();
  await hide();
  r.page2Tags = { drawing: await page.getByTestId('src-drawing').count(), missing: await page.getByTestId('src-missing').count() };
  r.length = await page.getByRole('textbox', { name: 'Length' }).inputValue();
  r.lifts = await page.getByRole('textbox', { name: 'Number of lifts' }).inputValue();
  r.liftHeight = await page.getByRole('textbox', { name: 'Lift height' }).first().inputValue();
  r.ties = await page.getByRole('textbox', { name: 'Number of ties' }).inputValue().catch(() => 'n/a');
  const p2 = page.getByTestId('page-2');
  await p2.locator('section').nth(0).screenshot({ path: `${OUT}/t111-page2-reading-iphone.png` });
  await page.getByRole('textbox', { name: 'Length' }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/t111-page2-fields-iphone.png` });
  // Editing clears the marker
  const before = await page.getByTestId('src-drawing').count();
  await page.getByRole('textbox', { name: 'Length' }).fill('42');
  r.markersBeforeAfterEdit = [before, await page.getByTestId('src-drawing').count()];
  // Saved job holds no key
  await page.getByRole('button', { name: 'Save job' }).first().click();
  r.jobsHoldKey = await page.evaluate((k) => (localStorage.getItem('scaffmate.jobs.v1') ?? '').includes(k), FAKE);

  // Quota error
  mode = 'quota';
  await page.getByRole('tab', { name: /Job setup/ }).click();
  await hide();
  await page.getByTestId('read-drawing').click();
  await page.getByTestId('reader-error').waitFor();
  r.quotaError = await page.getByTestId('reader-error').innerText();
  await page.locator('.dropzone').scrollIntoViewIfNeeded();
  await page.locator('.dropzone').screenshot({ path: `${OUT}/t111-quota-error-iphone.png` });
  r.errors = errors;
} catch (e) { r.fail = String(e); r.errors = errors; await page.screenshot({ path: `${OUT}/t111-fail.png`, fullPage: true }); }
await browser.close();
console.log(JSON.stringify(r, null, 1));
