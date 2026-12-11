// Usage: node tests/phone-sheet.mjs <site origin> <Helios Web checkout>
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const [origin, webCheckout] = process.argv.slice(2);
if (!origin || !webCheckout) throw new Error('Pass the site origin and the Helios Web checkout.');
const engines = createRequire(resolve(webCheckout, 'package.json'))('playwright');
const engine = process.env.ENGINE ?? 'chromium';
const browser = await engines[engine].launch(
  engine === 'chromium' ? { channel: process.env.CHROME_CHANNEL, args: ['--enable-unsafe-swiftshader'] } : {},
);
const near = (actual, expected, tolerance, message) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} is not within ${tolerance} of ${expected}`);

try {
  const viewport = { width: 390, height: 664 };
  const context = await browser.newContext({ viewport, hasTouch: true, isMobile: engine !== 'firefox' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(new URL('/concepts/workspace/studio/?renderer=webgl', origin).href);
  const nav = page.getByRole('navigation', { name: 'Workspace tools' });
  await nav.getByRole('button', { name: 'Inspect & select', exact: true }).click();
  const panel = page.locator('.module.focus');
  const grip = page.locator('.sheet-grip');
  // The header chooses its tab layout a frame after the panel opens.
  await panel.locator('.module-head[data-tab-layout]').waitFor();

  const state = () => page.evaluate(() => {
    const box = document.querySelector('.module.focus').getBoundingClientRect();
    return {
      sheet: document.body.dataset.sheet || 'half', top: box.top, height: box.height, center: box.left + box.width / 2,
      content: document.querySelector('.module.focus .module-content').getClientRects().length > 0,
    };
  });
  // Chromium receives real touches. Other engines drive the same pointer handlers with a mouse.
  const cdp = engine === 'chromium' ? await context.newCDPSession(page) : null;
  async function press(x, y) {
    if (cdp) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    else { await page.mouse.move(x, y); await page.mouse.down(); }
  }
  async function moveTo(x, from, to) {
    for (let step = 1; step <= 10; step++) {
      const y = from + ((to - from) * step) / 10;
      if (cdp) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
      else await page.mouse.move(x, y);
    }
    // Input is dispatched asynchronously. Let the page handle the last move.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  }
  async function release() {
    if (cdp) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    else await page.mouse.up();
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  }
  async function drag(x, from, to) {
    await press(x, from);
    await moveTo(x, from, to);
    await release();
  }

  // The button draws its own icon. A text arrow becomes a colour emoji on iOS.
  const button = panel.locator('.sheet-size');
  assert.equal(await button.textContent(), '');
  assert.equal(await button.locator('svg path').count(), 1);
  assert.equal(await button.getAttribute('aria-label'), 'Change sheet height · half');

  // The grip is reachable from just above the sheet edge and from the pill inside it.
  const fitted = await state();
  assert.equal(fitted.sheet, 'half');
  const hit = (x, y) => page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.className, [x, y]);
  assert.equal(await hit(fitted.center, fitted.top - 12), 'sheet-grip');
  assert.equal(await hit(fitted.center, fitted.top + 3), 'sheet-grip');
  assert.equal(await grip.getAttribute('role'), 'separator');

  // The sheet follows the pointer before release, and keeps the released height.
  await press(fitted.center, fitted.top - 12);
  await moveTo(fitted.center, fitted.top - 12, fitted.top - 132);
  const during = await state();
  assert.equal(during.sheet, 'custom');
  near(during.height, fitted.height + 120, 2, 'The sheet follows the drag');
  await release();
  const custom = await state();
  assert.equal(custom.sheet, 'custom');
  near(custom.height, fitted.height + 120, 2, 'The released height is kept');
  assert.equal(await button.getAttribute('aria-label'), 'Change sheet height · custom');

  // Dragging to the bottom leaves the title row. A short pull reopens the fitted sheet.
  await drag(custom.center, custom.top - 6, viewport.height - 4);
  const peek = await state();
  assert.equal(peek.sheet, 'peek');
  assert.equal(peek.content, false);
  assert.ok(peek.height < 60, 'The collapsed sheet is one row');
  await drag(peek.center, peek.top - 6, peek.top - 46);
  near((await state()).height, fitted.height, 1, 'A short pull restores the fitted height');
  assert.equal((await state()).sheet, 'half');

  // Tall is a real height, so a panel shorter than the fitted limit grows too.
  const tallest = Math.round(viewport.height * 0.76);
  assert.ok(fitted.height < viewport.height * 0.46 - 20, 'This panel is shorter than the fitted limit');
  const half = await state();
  await drag(half.center, half.top - 6, 20);
  const tall = await state();
  assert.equal(tall.sheet, 'tall');
  near(tall.height, tallest, 2, 'The ceiling is the tall preset');

  // The title row resizes the sheet too, and the header buttons still activate.
  const title = await panel.locator('.panel-identity h1').boundingBox();
  const titleY = title.y + title.height / 2;
  await drag(title.x + title.width / 2, titleY, titleY + 100);
  near((await state()).height, tall.height - 100, 2, 'Dragging the title resizes the sheet');
  for (const [expected, height] of [['peek'], ['half', fitted.height], ['tall', tallest], ['peek']]) {
    await button.click();
    const next = await state();
    assert.equal(next.sheet, expected);
    if (height) near(next.height, height, 2, 'The ' + expected + ' preset has its height');
  }

  // Arrow keys resize in steps for a keyboard on a narrow window.
  await grip.focus();
  await page.keyboard.press('ArrowUp');
  assert.equal((await state()).sheet, 'half');
  await page.keyboard.press('ArrowUp');
  near((await state()).height, fitted.height + 16, 1, 'Arrow up adds a step');
  assert.equal(Number(await grip.getAttribute('aria-valuenow')), Math.round((await state()).height));
  await page.keyboard.press('End');
  assert.equal((await state()).sheet, 'tall');
  await page.keyboard.press('Home');
  assert.equal((await state()).sheet, 'peek');

  // A dragged height gives the data table the added room.
  await nav.getByRole('button', { name: 'Network data', exact: true }).click();
  await panel.getByRole('tab', { name: 'Nodes', exact: true }).click();
  const table = panel.locator('.sheet-viewport');
  const before = (await table.boundingBox()).height;
  const data = await state();
  assert.equal(data.sheet, 'half');
  await drag(data.center, data.top - 6, data.top - 126);
  const grown = await state();
  near(grown.height, data.height + 120, 2, 'The data sheet follows the drag');
  assert.ok((await table.boundingBox()).height > before + 60, 'The table grows with its sheet');
  if (process.env.REVIEW_DIR) await page.screenshot({ path: resolve(process.env.REVIEW_DIR, 'phone-sheet.png') });

  // The side sheet of a shallow landscape phone and the desktop docks have no grip.
  for (const other of [{ width: 750, height: 342 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(other);
    await page.waitForFunction(() => !document.querySelector('.sheet-grip').getClientRects().length);
    assert.equal(await panel.locator('.sheet-size').isVisible(), false);
  }
  assert.deepEqual(errors, []);
  console.log(engine + ': the phone sheet follows its grip, keeps a dragged height and cycles its presets.');
} finally {
  await browser.close();
}
