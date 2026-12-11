import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const [origin, checkout] = process.argv.slice(2);
const engine = process.env.ENGINE || 'chromium';
const engines = createRequire(resolve(checkout, 'package.json'))('playwright');
const browser = await engines[engine].launch(
  engine === 'chromium' ? { args: ['--enable-unsafe-swiftshader'] } : {},
);
try {
  const page = await browser.newPage({ viewport: { width: 1380, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(8000);
  await page.goto(new URL('/concepts/workspace/studio/?renderer=webgl', origin).href);
  await page.waitForSelector('body[data-ready]', { timeout: 90000 });
  const panel = (key) => page.locator('.module[data-key="' + key + '"]');
  const nav = (key) => page.locator('#nav [data-panel="' + key + '"]').click();
  const place = async (key, name) => {
    await panel(key).locator('.place').click();
    await page.getByRole('button', { name, exact: true }).click();
  };
  const boxes = () =>
    page.evaluate(() =>
      Object.fromEntries(
        ['top', 'left', 'right', 'bottom', 'canvas-area'].map((id) => {
          const { left, right, top, bottom, height, width } = document
            .getElementById(id)
            .getBoundingClientRect();
          return [id, { left, right, top, bottom, height, width }];
        }),
      ),
    );
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.5, a + ' should meet ' + b);
  const grip = (row, side) =>
    page.getByRole('button', { name: 'Give ' + row + ' row priority over ' + side + ' dock' });
  await place('workspace', 'Attach left');
  await nav('explore');
  await place('explore', 'Attach right');
  await nav('data');
  // Enter the top row by drag, preserving the two side docks. Docking above takes a firm
  // push, so the pointer goes to the edge of the window.
  const title = await panel('data').locator('h1').boundingBox();
  await page.mouse.move(title.x + 12, title.y + 7);
  await page.mouse.down();
  await page.mouse.move(700, 340, { steps: 5 });
  await page.mouse.move(720, 2, { steps: 5 });
  await page.locator('.dock-preview:not([hidden])').waitFor();
  await page.mouse.up();
  assert.equal(await panel('data').getAttribute('data-dock'), 'top');
  let b = await boxes();
  near(b.top.left, b['canvas-area'].left);
  near(b.top.right, 1380);
  near(b['canvas-area'].top, b.top.bottom);
  near(b.left.top, b.top.bottom);
  const start = await grip('top', 'left').boundingBox();
  await page.mouse.move(start.x + 4, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.left.right - 4, start.y + start.height / 2, { steps: 14 });
  await page.mouse.up();
  assert.equal(await grip('top', 'left').getAttribute('aria-pressed'), 'false');
  await grip('top', 'right').press('Enter');
  b = await boxes();
  near(b.top.left, b.left.right);
  near(b.top.right, b.right.left);
  near(b.left.top, 0);
  near(b.right.top, 0);
  await nav('scene');
  await place('scene', 'Attach below graph');
  await grip('bottom', 'left').click();
  b = await boxes();
  near(b.bottom.left, b.left.bottom > b.bottom.top + 0.5 ? b.left.right : b['canvas-area'].left);
  near(b.bottom.right, 1380);
  near(b.bottom.top, b['canvas-area'].bottom);
  // The grip stores collision priority. The row still occupies an unused corner.
  await grip('bottom','right').click();
  await page.waitForFunction(() => document.querySelector('#bottom').getBoundingClientRect().right === innerWidth);
  await nav('motion');
  await place('motion','Attach right');
  const layout = panel('motion');
  const run = layout.getByRole('button',{name:'Run force layout'});
  if (await run.count()) await run.click();
  await page.setViewportSize({width:1380,height:1450});
  await page.waitForFunction(() => {
    const content = document.querySelector('#right [data-key=motion] .module-content');
    return content.scrollHeight <= content.clientHeight+1 &&
      document.querySelector('#bottom').getBoundingClientRect().right === innerWidth;
  });
  const titleFits = await panel('scene').locator('h1').evaluate(title =>
    title.textContent === 'Scene & effects' && title.scrollWidth <= title.clientWidth+1);
  assert.ok(titleFits,'The wide row must show the full title without an ellipsis');
  await page.setViewportSize({width:1380,height:620});
  await page.waitForFunction(() => {
    const row = document.querySelector('#bottom').getBoundingClientRect();
    const side = document.querySelector('#right').getBoundingClientRect();
    return side.bottom > row.top && Math.abs(side.left-row.right)<0.5;
  });
  await grip('bottom','right').click();
  await page.waitForFunction(() => {
    const row = document.querySelector('#bottom').getBoundingClientRect();
    return row.right === innerWidth && document.querySelector('#right').getBoundingClientRect().bottom <= row.top+1;
  });
  await page.setViewportSize({width:1380,height:900});
  // A second top-docked panel takes its share of the remaining row.
  await nav('motion');
  await place('motion', 'Attach above graph');
  await page.waitForSelector('#top > .module:nth-child(2)');
  const [one, two] = await Promise.all([
    panel('data').boundingBox(),
    panel('motion').boundingBox(),
  ]);
  near(one.width, two.width);
  near(one.x + one.width, two.x);
  assert.ok(b['canvas-area'].height >= 240);
  await page.locator('#save').click();
  await page.waitForSelector('#save[data-state=saved]');
  await page.reload();
  await page.waitForSelector('body[data-ready]');
  b = await boxes();
  near(b.top.left, b.left.right);
  near(b.top.right, b.right.left);
  near(b.bottom.left, b.left.bottom > b.bottom.top + 0.5 ? b.left.right : b['canvas-area'].left);
  await page.setViewportSize({ width: 390, height: 844 });
  await nav('data');
  assert.equal(await page.locator('.module:visible').count(), 1);
  assert.equal(await page.locator('.row-end:visible').count(), 0);
  near((await panel('data').boundingBox()).width, 390);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.ok((await boxes())['canvas-area'].height > 180);
  if (process.env.REVIEW_DIR)
    await page.screenshot({
      path: resolve(process.env.REVIEW_DIR, 'row-mobile-' + engine + '.png'),
    });
  assert.deepEqual(errors, []);
  console.log(
    engine +
      ': top drop, draggable corner ownership, shared row, persistence and phone layout passed',
  );
} finally {
  await browser.close();
}
