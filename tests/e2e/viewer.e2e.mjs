/**
 * End-to-end checks in a real Chrome window: device library, board viewer,
 * importing a file, and board photo maps. Run: npm run test:e2e
 * Uses an installed Chrome (set CHROME_PATH to override).
 */
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { deflateSync } from 'node:zlib';
import assert from 'node:assert/strict';

const root = resolve(import.meta.dirname, '../..');
const server = await createServer({ configFile: resolve(root, 'vite.web.config.mts'), server: { port: 5299, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
let failures = 0;
const check = async (name, fn) => {
  try { await fn(); console.log(`  ✓ ${name}`); } catch (e) { failures++; console.log(`  ✗ ${name}\n    ${e.message.split('\n')[0]}`); }
};
const text = async (page, sel) => (await page.textContent(sel))?.trim() ?? '';

/** A small solid-colour PNG, built in memory so the test needs no image files. */
function png(w, h) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * (w * 3 + 1) + 1 + x * 3; raw[i] = 20; raw[i + 1] = 90; raw[i + 2] = 40; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:5299');

console.log('Device library');
await check('lists built-in devices grouped by brand', async () => {
  await page.waitForSelector('.tree-device');
  const brands = await page.$$eval('.tree-brand', (els) => els.map((e) => e.textContent));
  assert.ok(brands.some((b) => b.includes('Samsung')));
  assert.ok(brands.some((b) => b.includes('ZeroPhone')));
});
await check('search narrows the list', async () => {
  await page.fill('[data-testid=device-search]', 'pixel');
  const names = await page.$$eval('.tree-device .name', (els) => els.map((e) => e.textContent));
  assert.deepEqual(names, ['Pixel 7', 'Pixel 8']);
  await page.fill('[data-testid=device-search]', '');
});
await check('a phone without a board says so honestly', async () => {
  await page.click('.tree-device:has-text("Galaxy A14")');
  await page.waitForSelector('[data-testid=device-page]');
  assert.match(await text(page, '[data-testid=device-page]'), /No board for this device yet/);
});

console.log('Open a device board');
await check('clicking a board opens it in the canvas with device breadcrumb', async () => {
  await page.click('.tree-device:has-text("ZeroPhone")');
  await page.click('.tree-board:has-text("Back board")');
  await page.waitForSelector('[data-testid=board-canvas]');
  assert.match(await text(page, '[data-testid=breadcrumb]'), /ZeroPhone.*Back board/);
  assert.match(await text(page, '.statusbar'), /118 parts · 369 pins/);
});
await check('inspector shows licence and origin of the bundled board', async () => {
  const t = await text(page, '.panel-right');
  assert.match(t, /GPL-3\.0/);
  assert.match(t, /github\.com\/ZeroPhone/);
});
await check('selecting a net from the Nets tab lists its parts', async () => {
  await page.click('.tab:has-text("Nets")');
  await page.fill('input.search', 'GND');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  assert.match(await text(page, '.panel-right'), /Connected on GND \(\d+ pins, \d+ parts\)/);
});
await check('switching boards from the device tree', async () => {
  await page.click('.tab:has-text("Devices")');
  await page.click('.tree-board:has-text("Keypad board")');
  await page.waitForFunction(() => /32 parts/.test(document.querySelector('.statusbar').textContent));
});

console.log('Add device, import a board, add a photo');
await check('add a new device', async () => {
  await page.click('button:has-text("+ Add")');
  await page.fill('form[aria-label="Add device"] input >> nth=0', 'Test Brand');
  await page.fill('form[aria-label="Add device"] input >> nth=1', 'Model X');
  await page.click('button:has-text("Add device")');
  await page.waitForSelector('.page-title:has-text("Test Brand Model X")');
});
await check('duplicate device is refused with a clear message', async () => {
  await page.click('button:has-text("+ Add")');
  await page.fill('form[aria-label="Add device"] input >> nth=0', 'test brand');
  await page.fill('form[aria-label="Add device"] input >> nth=1', 'model x');
  await page.click('button:has-text("Add device")');
  assert.match(await text(page, 'form[aria-label="Add device"] [role=alert]'), /already in the library/);
  await page.click('form[aria-label="Add device"] button:has-text("Cancel")');
});
await check('import a board file to the device and it opens', async () => {
  await page.fill('.add-board input', 'Main board');
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('button.choice:has-text("Import board file")')]);
  await fc.setFiles(resolve(root, 'tests/fixtures/kicad-demos/pic_programmer_kicad10.kicad_pcb'));
  await page.waitForFunction(() => /63 parts/.test(document.querySelector('.statusbar').textContent));
  assert.match(await text(page, '[data-testid=breadcrumb]'), /Model X.*Main board/);
});
await check('a damaged file is refused and not saved', async () => {
  await page.click('.tree-device:has-text("Model X")');
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('button.choice:has-text("Import board file")')]);
  await fc.setFiles({ name: 'bad.kicad_pcb', mimeType: 'text/plain', buffer: Buffer.from('(kicad_pcb (version 20240108)') });
  await page.waitForSelector('.add-board [role=alert]');
  assert.equal(await page.locator('.data-table tbody tr').count(), 1);
});
await check('add a board photo, place a label, name it', async () => {
  await page.fill('.add-board input', 'Charging board');
  await page.setInputFiles('[data-testid=photo-input]', { name: 'board.png', mimeType: 'image/png', buffer: png(400, 300) });
  await page.waitForSelector('[data-testid=photo-map] img');
  await page.waitForTimeout(300);
  await page.click('button:has-text("Add label")');
  const box = await page.locator('[data-testid=photo-map]').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.fill('.panel-right input', 'Charging IC');
  await page.waitForSelector('.pin-marker:has-text("Charging IC")');
});
await check('everything is still there after reloading the app', async () => {
  await page.reload();
  await page.click('.tree-device:has-text("Model X")');
  await page.waitForSelector('.data-table');
  assert.equal(await page.locator('.data-table tbody tr').count(), 2);
  await page.click('.tree-board:has-text("Charging board")');
  await page.waitForSelector('.pin-marker:has-text("Charging IC")');
});
await check('remove the test device', async () => {
  await page.click('.tree-device:has-text("Model X")');
  await page.click('button:has-text("Remove this device")');
  await page.waitForFunction(() => !document.body.textContent.includes('Model X'));
});
await check('no script errors', async () => assert.deepEqual(errors, []));

await browser.close();
await server.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
