// A dragged panel docks once it is pushed a little past the frame, wherever its header was grabbed.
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
    return { x: 700 - frame.x, width: frame.width };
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

  // An edge that starts outside the frame docks only once it is pushed further out.
  await page.setViewportSize({ width: 1300, height: 900 });
  assert.ok((await edges()).right > 1300 + 12);
  const head = await box.locator('.module-head').boundingBox();
  await page.mouse.move(head.x + 48, head.y + 14);
  await page.mouse.down();
  await page.mouse.move(head.x + 48, head.y + 60, { steps: 4 });
  assert.deepEqual(await guide(), floating);
  await page.mouse.move(head.x + 28, head.y + 60, { steps: 2 });
  assert.deepEqual(await guide(), floating);
  await page.mouse.move(head.x + 44, head.y + 60, { steps: 2 });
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

  // The top docks as the panel reaches it. A panel is often taller than the space below it,
  // so its bottom edge passing the window is not a push. Docking below needs the pointer there.
  grip = await lift(48);
  await page.mouse.move(700, 20, { steps: 4 });
  assert.deepEqual(await guide(), docking('top', 'Dock above'));
  await page.mouse.move(700, 600, { steps: 4 });
  assert.ok((await edges()).bottom > 900 + 12);
  assert.deepEqual(await guide(), floating);
  await page.mouse.move(700, 860, { steps: 4 });
  assert.deepEqual(await guide(), docking('bottom', 'Dock below'));
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.equal(await box.getAttribute('data-dock'), 'left');

  assert.deepEqual(errors, []);
  console.log(
    engine + ': a panel pushed past the left, right or top frame docks there; flush floats and the bottom edge are unchanged.',
  );
} finally {
  await browser.close();
}
