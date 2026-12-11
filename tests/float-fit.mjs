// A floating panel stays inside the window. It ends above the bottom edge and scrolls its
// content, and it moves back into view when the window shrinks around it.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const [origin, checkout] = process.argv.slice(2);
const engines = createRequire(resolve(checkout, 'package.json'))('playwright');
const engine = process.env.ENGINE || 'chromium';
const browser = await engines[engine].launch(
  engine === 'chromium' ? { args: ['--enable-unsafe-swiftshader'] } : {},
);
const gap = 8;
const least = 160;
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(new URL('/concepts/workspace/studio/?renderer=webgl', origin).href);
  await page.waitForSelector('body[data-ready]');
  await page
    .getByRole('navigation', { name: 'Workspace tools' })
    .getByRole('button', { name: 'Scene & effects', exact: true })
    .click();
  const box = page.locator('.module[data-key=scene]');
  await box.getByRole('tab', { name: 'Rendering' }).click();
  const read = () =>
    box.evaluate((panel) => {
      const frame = panel.getBoundingClientRect();
      const content = panel.querySelector('.module-content');
      return {
        dock: panel.dataset.dock,
        left: frame.left,
        top: frame.top,
        right: frame.right,
        bottom: frame.bottom,
        height: frame.height,
        range: content.scrollHeight - content.clientHeight,
      };
    });
  const until = async (test, message) => {
    for (let attempt = 0; attempt < 60; attempt++) {
      const now = await read();
      if (test(now)) return now;
      await page.waitForTimeout(40);
    }
    assert.fail(message + ' ' + JSON.stringify(await read()));
  };
  const near = (a, b) => Math.abs(a - b) <= 0.5;
  const grab = async () => {
    const head = await box.locator('.module-head').boundingBox();
    await page.mouse.move(head.x + 48, head.y + 14);
    await page.mouse.down();
    await page.mouse.move(head.x + 56, head.y + 22, { steps: 3 });
  };
  const downHint = box.locator('.scroll-hint:not([hidden])[data-edge=down]');

  // With room below it, the floating panel shows all of its content.
  await grab();
  await page.mouse.move(1100, 140, { steps: 5 });
  await page.mouse.up();
  const whole = await until((now) => now.dock === 'float', 'The panel floats');
  assert.equal(whole.range, 0);
  assert.equal(await downHint.count(), 0);

  // In a shorter window it stays where it is, ends above the bottom edge and scrolls.
  await page.setViewportSize({ width: 1440, height: 360 });
  const short = await until((now) => now.bottom <= 360 - gap + 0.5, 'The panel ends above the bottom edge');
  assert.ok(near(short.top, whole.top) && near(short.left, whole.left));
  assert.ok(short.range > 40, 'Its content scrolls');
  await downHint.waitFor();

  // When too little of it would remain, it moves up instead of disappearing.
  await page.setViewportSize({ width: 1440, height: 240 });
  const low = await until((now) => now.top < whole.top && now.bottom <= 240 - gap + 0.5, 'The panel moves up');
  assert.ok(near(low.height, least));

  // A narrower window moves it left. It returns when the window grows again.
  await page.setViewportSize({ width: 1010, height: 700 });
  const narrow = await until((now) => now.right <= 1010.5, 'The panel moves left');
  assert.ok(narrow.left < whole.left && near(narrow.top, whole.top));
  await page.setViewportSize({ width: 1440, height: 900 });
  await until(
    (now) => near(now.left, whole.left) && near(now.top, whole.top) && near(now.height, whole.height),
    'The panel returns to its place',
  );

  // The corner grip sets the width and height. A shorter panel scrolls its content, a taller
  // one stops above the bottom edge, and pressing the grip twice returns the height to what
  // the content needs.
  const grip = box.locator('.float-resize');
  const close = (a, b) => Math.abs(a - b) <= 1;
  const size = async (dx, dy) => {
    const corner = await grip.boundingBox();
    const from = { x: corner.x + corner.width / 2, y: corner.y + corner.height / 2 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    // The pointer stays inside the window, where every browser reports it.
    await page.mouse.move(from.x + dx, Math.min(899, from.y + dy), { steps: 4 });
    await page.mouse.up();
    return read();
  };
  const smaller = await size(-60, -150);
  assert.ok(close(smaller.height, whole.height - 150), 'The grip sets the height');
  assert.ok(close(smaller.right - smaller.left, whole.right - whole.left - 60), 'The grip sets the width');
  assert.ok(near(smaller.left, whole.left) && near(smaller.top, whole.top));
  assert.ok(smaller.range > 100, 'A shorter panel scrolls its content');
  const tall = await size(60, 900);
  assert.ok(close(tall.bottom, 900 - gap), 'A taller panel stops above the bottom edge');
  assert.ok(close(tall.right - tall.left, whole.right - whole.left));
  assert.equal(tall.range, 0);
  await grip.dblclick();
  await until((now) => close(now.height, whole.height), 'The panel returns to the height of its content');

  // It keeps its size while it is dragged, even past the bottom edge. Dropped with only its
  // header in view, it moves up and scrolls.
  await grab();
  await page.mouse.move(700, 600, { steps: 5 });
  const held = await read();
  assert.ok(near(held.height, whole.height) && held.bottom > 900);
  await page.mouse.move(700, 850, { steps: 5 });
  assert.equal(await page.locator('.drag-hint').textContent(), 'Float panel');
  await page.mouse.up();
  const dropped = await until((now) => now.bottom <= 900 - gap + 0.5, 'The dropped panel is back in view');
  assert.equal(dropped.dock, 'float');
  assert.ok(near(dropped.top, 900 - gap - least) && near(dropped.height, least));
  await downHint.waitFor();

  assert.deepEqual(errors, []);
  console.log(engine + ': a floating panel ends above the bottom edge, scrolls, and moves back into a smaller window.');
} finally {
  await browser.close();
}
