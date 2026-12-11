// A dragged panel docks once it is pushed past where it stops, wherever its header was grabbed.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const [origin, checkout] = process.argv.slice(2);
const engines = createRequire(resolve(checkout, 'package.json'))('playwright');
const engine = process.env.ENGINE || 'chromium';
const browser = await engines[engine].launch(
  engine === 'chromium' ? { args: ['--enable-unsafe-swiftshader'] } : {},
);
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(new URL('/concepts/workspace/studio/?renderer=webgl', origin).href);
  await page.waitForSelector('body[data-ready]');
  await page
    .getByRole('navigation', { name: 'Workspace tools' })
    .getByRole('button', { name: 'Mapping & style', exact: true })
    .click();
  const box = page.locator('.module[data-key=style]');
  await box.waitFor();
  const graph = await page.locator('#canvas-area').boundingBox();
  const guide = () =>
    page.evaluate(() => ({
      hint: document.querySelector('.drag-hint').textContent,
      preview: !document.querySelector('.dock-preview').hidden,
      receiving: [...document.querySelectorAll('.dock.receiving')].map((dock) => dock.id),
    }));
  const floating = { hint: 'Float panel', preview: false, receiving: [] };
  const docking = (side, hint) => ({ hint, preview: true, receiving: [side] });
  const edges = async () => {
    const frame = await box.boundingBox();
    return { left: frame.x, right: frame.x + frame.width, top: frame.y, bottom: frame.y + frame.height };
  };

  // Lift the panel by a header point `along` px from its left edge and carry it over the graph.
  // Returns where the pointer sits inside the floating panel.
  async function lift(along) {
    const head = await box.locator('.module-head').boundingBox();
    await page.mouse.move(head.x + along, head.y + 14);
    await page.mouse.down();
    await page.mouse.move(head.x + along + 8, head.y + 22, { steps: 3 });
    await page.mouse.move(700, 300, { steps: 4 });
    assert.deepEqual(await guide(), floating);
    const frame = await box.boundingBox();
    return { x: 700 - frame.x, y: 300 - frame.y, width: frame.width };
  }

  // Right edge. Held near its left end, the panel meets the frame with the pointer far inside.
  let grip = await lift(48);
  let meets = 1440 - (grip.width - grip.x);
  assert.ok(meets + 16 < 1440 - 250, 'The pointer stays far from the window edge');
  await page.mouse.move(meets + 6, 300, { steps: 4 });
  assert.deepEqual(await guide(), floating);
  assert.equal((await edges()).right, 1440);
  await page.mouse.move(meets + 16, 300, { steps: 2 });
  assert.deepEqual(await guide(), docking('right', 'Dock right'));

  // Easing off releases the dock, so a panel can still float flush with the frame.
  await page.mouse.move(meets + 6, 300, { steps: 2 });
  assert.deepEqual(await guide(), floating);
  await page.mouse.up();
  assert.equal(await box.getAttribute('data-dock'), 'float');
  assert.equal((await edges()).right, 1440);

  // A narrower window caps the width of a docked panel. Lifted, the panel is wider again, so
  // its right edge starts outside the frame. That is not a push until it is pushed further.
  await page.setViewportSize({ width: 1100, height: 900 });
  // The floating panel follows the window in.
  await page.waitForFunction((panel) => panel.getBoundingClientRect().right <= innerWidth, await box.elementHandle());
  assert.equal((await edges()).right, 1100);
  grip = await lift(48);
  await page.mouse.move(1100 - (grip.width - grip.x) + 16, 300, { steps: 4 });
  await page.mouse.up();
  assert.equal(await box.getAttribute('data-dock'), 'right');
  const head = await box.locator('.module-head').boundingBox();
  assert.ok(head.width < grip.width - 24, 'The docked panel is narrower than the floating one');
  await page.mouse.move(head.x + 48, head.y + 14);
  await page.mouse.down();
  await page.mouse.move(head.x + 48, head.y + 60, { steps: 4 });
  assert.deepEqual(await guide(), floating);
  await page.mouse.move(head.x + 64, head.y + 60, { steps: 2 });
  assert.deepEqual(await guide(), docking('right', 'Dock right'));
  await page.mouse.up();
  assert.equal(await box.getAttribute('data-dock'), 'right');
  await page.setViewportSize({ width: 1440, height: 900 });
  assert.equal((await edges()).right, 1440);

  // Left edge. The frame is the edge of the graph, beside the navigation.
  grip = await lift(200);
  meets = graph.x + grip.x;
  assert.ok(meets - 16 > graph.x + 150, 'The pointer stays far from the graph edge');
  await page.mouse.move(meets - 6, 300, { steps: 4 });
  assert.deepEqual(await guide(), floating);
  await page.mouse.move(meets - 16, 300, { steps: 2 });
  assert.deepEqual(await guide(), docking('left', 'Dock left'));
  await page.mouse.up();
  assert.equal(await box.getAttribute('data-dock'), 'left');
  assert.equal((await edges()).left, graph.x);

  // Above and below take a firmer push. A panel resting against the top edge still floats.
  // Held by its title, it docks above once the pointer reaches the edge of the window.
  grip = await lift(48);
  await page.mouse.move(700, grip.y - 8, { steps: 4 });
  assert.deepEqual(await guide(), floating);
  assert.equal((await edges()).top, 0);
  await page.mouse.move(700, 2, { steps: 2 });
  assert.deepEqual(await guide(), docking('top', 'Dock above'));

  // A panel is often taller than the space below it, so going down it stops only when its
  // header reaches the bottom edge. Hanging below the window is not a push.
  await page.mouse.move(700, 600, { steps: 4 });
  assert.ok((await edges()).bottom > 900 + 24);
  assert.deepEqual(await guide(), floating);
  const header = await box.locator('.module-head').boundingBox();
  const stops = 900 - header.height + grip.y;
  assert.ok(stops + 30 < 900 - 10, 'The pointer stays clear of the window edge');
  await page.mouse.move(700, stops + 16, { steps: 4 });
  assert.deepEqual(await guide(), floating);
  assert.ok(Math.abs((await edges()).top - (900 - header.height)) <= 1);
  await page.mouse.move(700, stops + 30, { steps: 2 });
  assert.deepEqual(await guide(), docking('bottom', 'Dock below'));
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.equal(await box.getAttribute('data-dock'), 'left');

  assert.deepEqual(errors, []);
  console.log(
    engine + ': a panel pushed past the frame docks there, with a firmer push above and below; a panel can float flush with any edge.',
  );
} finally {
  await browser.close();
}
