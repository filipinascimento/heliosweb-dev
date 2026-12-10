// Run with ENGINE=chromium|firefox|webkit node tests/mapping-cables.mjs [Helios Web checkout].
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const base = fileURLToPath(new URL('../concepts/workspace/studio/', import.meta.url));
const source = process.argv[2] || fileURLToPath(new URL('../../helios-web/', import.meta.url));
const { chromium, webkit, firefox } = createRequire(resolve(source, 'package.json'))('playwright');
const engine = process.env.ENGINE || 'chromium';
const browser = await { chromium, firefox, webkit }[engine].launch(
  engine === 'chromium' ? { channel: process.env.CHROME_CHANNEL } : {},
);
try {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 900, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const fixture = `<!doctype html>
    <link rel="stylesheet" href="studio.css">
    <link rel="stylesheet" href="mapping-board.css">
    <style>main { position: absolute; left: 80px; top: 60px; width: 360px; }</style>
    <main></main><output></output>
    <script type="module">
      import { mappingBoard } from './mapping-board.js';
      window.map = { color: 'Group', size: 'Score' };
      const fields = ['Group', 'Score', ...Array.from({ length: 40 }, (_, i) => 'Metric' + i)];
      const board = mappingBoard({
        attributes: fields,
        channels: { color: 'Color', size: 'Size', shape: 'Shape', outline: 'Outline width' },
        selected: 'color',
        sourceFor: id => map[id],
        choose(id) {
          document.querySelector('output').textContent = id + ' options';
          board.updateSelection(id);
        },
        chooseAttribute(name) {
          document.querySelector('output').textContent = name + ' options';
          board.updateSelection(null,name);
        },
        canConnect: (id, field) => id !== 'size' || field !== 'Group',
        connect(id, field, original) {
          if (original && original !== id) delete map[original];
          map[id] = field;
          board.updateSelection(id);
        },
      });
      document.querySelector('main').append(board);
    </script>`;
  await page.route('http://patch.test/**', (r) => {
    const name = new URL(r.request().url()).pathname.slice(1);
    if (!name) return r.fulfill({ body: fixture, contentType: 'text/html' });
    return r.fulfill({ path: join(base, name) });
  });
  await page.goto('http://patch.test/');
  await page.waitForSelector('.cable-strand');
  const src = (n) => page.locator('[data-src="' + n + '"]'),
    dst = (n) => page.locator('[data-dst="' + n + '"]');
  async function pt(locator) {
    return locator.evaluate((e) => {
      let r = e.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
  }
  async function drag(a, b) {
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 9 });
    await page.mouse.up();
  }
  async function state(key) {
    return page.evaluate((k) => window.map[k], key);
  }
  const strand = page.locator('g[data-channel=color] .cable-strand');
  const cord = await strand.getAttribute('d');
  assert.ok(cord.includes('Q'));
  await page.getByRole('heading', { name: 'Visuals', exact: true }).waitFor();
  await src('Group').locator('.socket-body').click();
  assert.equal(await page.locator('output').textContent(), 'Group options');
  await dst('size').locator('.socket-body').hover();
  assert.equal(
    await page
      .locator('.available-port,.incompatible-port,.cable-target,g[data-loose=true],.cable-hint')
      .count(),
    0,
  );
  assert.equal(await dst('size').evaluate((el) => getComputedStyle(el).borderStyle), 'solid');
  await dst('size').locator('.socket-body').click();
  assert.equal(await page.locator('output').textContent(), 'size options');
  assert.equal(await state('size'), 'Score');
  await src('Group').locator('.socket-jack').click();
  assert.equal(await dst('size').locator('.socket-jack').isDisabled(), true);
  assert.equal(await dst('size').locator('.socket-body').isEnabled(), true);
  assert.match(await dst('color').getAttribute('class'), /available-port/);
  await page.keyboard.press('Escape');
  await src('Score').locator('.socket-jack').click();
  assert.equal(await src('Score').locator('.socket-jack').getAttribute('aria-pressed'), 'true');
  await dst('shape').locator('.socket-jack').click();
  assert.equal(await state('shape'), 'Score');
  await drag(await pt(dst('shape').locator('i')), await pt(dst('outline')));
  assert.equal(await state('outline'), 'Score');
  assert.equal(await state('shape'), undefined);
  // Drag the source end of an existing cable to another field.
  const cable = page.locator('g[data-channel=outline] .cable-hit');
  const nearSource = await cable.evaluate((e) => {
    let p = e.getPointAtLength(e.getTotalLength() * 0.22).matrixTransform(e.getScreenCTM());
    return { x: p.x, y: p.y };
  });
  await drag(nearSource, await pt(src('Group')));
  assert.equal(await state('outline'), 'Group');
  await dst('outline').locator('i').click();
  assert.equal(await state('outline'), null);
  assert.equal(await src('Group').locator('.socket-jack').getAttribute('aria-pressed'), 'true');
  await page.keyboard.press('Escape');
  await drag(await pt(dst('color').locator('i')), { x: 550, y: 525 });
  assert.equal(await state('color'), null);
  await dst('color').locator('.socket-jack').focus();
  await page.keyboard.press('Enter');
  await src('Score').locator('.socket-jack').focus();
  await page.keyboard.press('Enter');
  assert.equal(await state('color'), 'Score');
  await dst('color').locator('.socket-body').focus();
  await page.keyboard.press('Delete');
  assert.equal(await state('color'), null);
  await page.keyboard.press('Escape');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await drag(await pt(src('Group').locator('i')), await pt(dst('color')));
  assert.equal(await state('color'), 'Group');
  await page.waitForFunction(() =>
    document.querySelector('g[data-channel=color] .cable-strand')?.getAttribute('d'),
  );
  const fixed = await strand.getAttribute('d');
  await page.waitForTimeout(60);
  assert.equal(await strand.getAttribute('d'), fixed);
  const stop = await pt(src('Score'));
  await page.mouse.move(stop.x, stop.y);
  await page.mouse.down();
  await page.mouse.move(stop.x + 40, stop.y + 10, { steps: 4 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.equal(await state('color'), 'Group');
  await page.locator('.map-field-list').evaluate((el) => (el.scrollTop = 500));
  await page.waitForFunction(
    () => document.querySelector('g[data-channel=color]')?.dataset.sourceEdge === 'above',
  );
  await page.getByRole('separator', { name: 'Mapping board height' }).focus();
  await page.keyboard.press('Home');
  assert.equal(await page.getByRole('separator').getAttribute('aria-valuenow'), '72');
  await page.locator('.map-field-list').evaluate((el) => (el.scrollTop = 0));
  await page.locator('.map-channel-list').evaluate((el) => (el.scrollTop = 0));
  await src('Score').locator('.socket-body').tap();
  assert.equal(await page.locator('output').textContent(), 'Score options');
  await src('Score').locator('.socket-jack').tap();
  await dst('color').locator('.socket-jack').tap();
  assert.equal(await state('color'), 'Score');
  if (engine === 'chromium') {
    const session = await context.newCDPSession(page);
    async function touch(a, b) {
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] });
      for (let n = 1; n <= 8; n++) {
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: a.x + ((b.x - a.x) * n) / 8, y: a.y + ((b.y - a.y) * n) / 8 }],
        });
      }
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    await touch(await pt(src('Group').locator('i')), await pt(dst('color')));
    assert.equal(await state('color'), 'Group');
  }
  assert.deepEqual(errors, []);
  console.log(
    engine,
    'gravity, socket & strand rerouting, disconnect (plug, keyboard, blank), keyboard reverse, touch, scrolling tails, resize, reduced motion, cancellation',
  );
} finally {
  await browser.close();
}
