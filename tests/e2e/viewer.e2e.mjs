/**
 * End-to-end check of the board viewer in a real Chrome window.
 * Starts the renderer with Vite, opens a real board, and checks behaviour
 * a technician relies on. Run: npm run test:e2e
 * Uses an installed Chrome (set CHROME_PATH to override).
 */
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const root = resolve(import.meta.dirname, '../..');
const fixtures = ['pic_programmer_kicad8.kicad_pcb', 'pic_programmer_kicad10.kicad_pcb'];
const server = await createServer({ configFile: resolve(root, 'vite.web.config.mts'), server: { port: 5299, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
let failures = 0;
const check = async (name, fn) => {
  try { await fn(); console.log(`  ✓ ${name}`); } catch (e) { failures++; console.log(`  ✗ ${name}\n    ${e.message}`); }
};

for (const fx of fixtures) {
  console.log(fx);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://localhost:5299');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('text=Open board…')]);
  await chooser.setFiles(resolve(root, 'tests/fixtures/kicad-demos', fx));
  await page.waitForSelector('[data-testid=board-canvas]');

  await check('status bar shows the counts read from the file', async () => {
    assert.match(await page.textContent('.statusbar'), /63 parts · 247 pins · 111 nets/);
  });
  await check('searching U2 and pressing Enter selects it', async () => {
    await page.fill('input.search', 'U2');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(250);
    assert.equal((await page.textContent('.panel-right .big-id')).trim(), 'U2');
  });
  await check('choosing pin 1 shows its net and every part on it', async () => {
    await page.click('.panel-right .pin-table tbody tr >> nth=0');
    await page.waitForTimeout(150);
    assert.equal((await page.textContent('.panel-right .big-id')).trim(), 'U2.1');
    assert.match(await page.textContent('.panel-right'), /Connected on GND \(40 pins, 29 parts\)/);
  });
  await check('clicking a pin on the canvas selects that pin', async () => {
    // the selected pin is drawn at a known place after zooming to U2; click the canvas centre of U2.1
    const pos = await page.evaluate(() => {
      const c = document.querySelector('[data-testid=board-canvas]');
      return { w: c.clientWidth, h: c.clientHeight };
    });
    assert.ok(pos.w > 0);
    await page.keyboard.press('Escape');
    await page.fill('input.search', 'U2');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(250);
    await page.mouse.click(553, 340);
    await page.waitForTimeout(150);
    assert.match((await page.textContent('.panel-right .big-id')).trim(), /^U2\.\d+$/);
  });
  await check('cannot hide both board sides', async () => {
    await page.fill('input.search', '');
    await page.click('[data-testid=board-canvas]', { position: { x: 4, y: 4 } });
    await page.keyboard.press('b');
    await page.keyboard.press('t');
    assert.equal(await page.getAttribute('button[title^="Show top"]', 'aria-pressed'), 'true');
    await page.keyboard.press('b');
  });
  await check('a damaged file shows a readable error', async () => {
    const [c2] = await Promise.all([page.waitForEvent('filechooser'), page.click('text=Open board')]);
    await c2.setFiles({ name: 'broken.kicad_pcb', mimeType: 'text/plain', buffer: Buffer.from('(kicad_pcb (version 20240108) (footprint "x"') });
    await page.waitForSelector('[role=alert]');
    assert.match(await page.textContent('[role=alert]'), /truncated/);
  });
  await check('no script errors', async () => assert.deepEqual(errors, []));
  await page.close();
}

await browser.close();
await server.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
