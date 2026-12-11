// The canvas toolbar names the dimension of the view. Pressing the button shows the two
// choices, and the scene panel and the saved workspace follow the one that is chosen.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const [origin, checkout] = process.argv.slice(2);
const engines = createRequire(resolve(checkout, 'package.json'))('playwright');
const engine = process.env.ENGINE || 'chromium';
const browser = await engines[engine].launch(
  engine === 'chromium' ? { args: ['--enable-unsafe-swiftshader'] } : {},
);
const studio = new URL('/concepts/workspace/studio/?renderer=webgl', origin).href;
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(8000);
  await page.goto(studio);
  await page.waitForSelector('body[data-ready]');
  const toolbar = page.getByRole('toolbar', { name: 'Canvas tools' });
  const tool = toolbar.locator('.dimension-tool');
  const menu = page.getByRole('menu', { name: 'Dimension' });
  const choice = (name) => menu.getByRole('menuitemradio', { name, exact: true });
  const focused = (item) => item.evaluate((node) => node === document.activeElement);
  const settled = () =>
    page.waitForFunction(() => !document.querySelector('.dimension-tool').hasAttribute('aria-busy'));
  const save = page.locator('#save');

  // The button is the first of the view arm and names the current dimension.
  assert.equal(await tool.textContent(), '2D');
  assert.equal(await tool.getAttribute('aria-label'), 'Dimension: 2D');
  assert.ok(await toolbar.locator('.canvas-tool-column > :first-child').evaluate((node) => node.matches('.dimension-tool')));
  assert.equal(await menu.isVisible(), false);
  const rested = await save.getAttribute('data-state');

  // Pressing it shows the two choices beside the arm, level with the button.
  await tool.click();
  await menu.waitFor();
  assert.deepEqual(await menu.getByRole('menuitemradio').allTextContents(), ['2D', '3D']);
  assert.equal(await choice('2D').getAttribute('aria-checked'), 'true');
  assert.equal(await choice('3D').getAttribute('aria-checked'), 'false');
  assert.equal(await tool.getAttribute('aria-expanded'), 'true');
  const [button, other, arm, list] = await Promise.all(
    [tool, choice('3D'), toolbar.locator('.canvas-tool-column'), menu].map((part) => part.boundingBox()),
  );
  assert.ok(list.x + list.width <= arm.x, 'the choices lie beside the view arm');
  assert.ok(Math.abs(other.y - button.y) < 1, 'the choices are level with the button');
  assert.deepEqual([other.width, other.height], [button.width, button.height]);

  // The arrow keys move between the choices. Escape closes them and changes nothing.
  assert.ok(await focused(choice('2D')));
  await page.keyboard.press('ArrowRight');
  assert.ok(await focused(choice('3D')));
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });
  assert.equal(await tool.getAttribute('aria-expanded'), 'false');
  assert.equal(await tool.textContent(), '2D');
  assert.equal(await save.getAttribute('data-state'), rested, 'opening the choices changes nothing');

  // Choosing 3D switches the view. The button says 3D and the workspace has a change to keep.
  await tool.click();
  await choice('3D').click();
  await menu.waitFor({ state: 'hidden' });
  assert.equal(await tool.textContent(), '3D');
  assert.equal(await tool.getAttribute('aria-label'), 'Dimension: 3D');
  await settled();
  assert.match(await save.getAttribute('data-state'), /^(dirty|draft)$/);
  await tool.click();
  assert.equal(await choice('3D').getAttribute('aria-checked'), 'true');
  await page.keyboard.press('Escape');

  // The switch of the scene panel shows the same dimension and follows the toolbar.
  await page
    .getByRole('navigation', { name: 'Workspace tools' })
    .getByRole('button', { name: 'Scene & effects', exact: true })
    .click();
  const dimension = page.getByRole('switch', { name: 'Dimension, 3D', exact: true });
  assert.ok(await dimension.isChecked());
  // 2D is still its default, so the setting carries the mark of a change.
  const mark = page.locator('.module[data-key=scene] .control-row', { hasText: 'Dimension' }).locator('.setting-mark');
  assert.equal(await mark.getAttribute('data-state'), 'changed');
  const shows = async (checked) => {
    const node = await dimension.elementHandle();
    await page.waitForFunction(([element, value]) => element.getAttribute('aria-checked') === value, [node, String(checked)]);
    await node.dispose();
  };
  await tool.click();
  await choice('2D').click();
  await shows(false);
  assert.equal(await tool.textContent(), '2D');
  assert.equal(await mark.getAttribute('data-state'), 'default');
  await settled();

  // The toolbar follows the switch.
  await dimension.click();
  await page.waitForFunction(() => document.querySelector('.dimension-tool').textContent === '3D');
  await shows(true);

  // The dimension is kept with the workspace.
  await save.click();
  await page.waitForSelector('#save[data-state=saved]');
  await page.reload();
  await page.waitForSelector('body[data-ready]');
  await page.waitForFunction(() => document.querySelector('.dimension-tool').textContent === '3D');
  await page.close();

  // On a phone the button and its choices have the size of the other tools.
  const phone = await browser.newPage({ viewport: { width: 390, height: 700 }, hasTouch: true });
  phone.on('pageerror', (error) => errors.push(error.message));
  await phone.goto(studio);
  await phone.waitForSelector('body[data-ready]');
  const small = phone.locator('.dimension-tool');
  await small.click();
  const sizes = await phone.evaluate(() =>
    [...document.querySelectorAll('.dimension-tool, .dimension-menu .canvas-tool')].map((node) => {
      const box = node.getBoundingClientRect();
      return [box.width, box.height, box.left >= 0 && box.right <= innerWidth];
    }),
  );
  assert.deepEqual(sizes, [[39, 39, true], [39, 39, true], [39, 39, true]]);
  await phone.getByRole('menuitemradio', { name: '3D', exact: true }).click();
  assert.equal(await small.textContent(), '3D');

  assert.deepEqual(errors, []);
  console.log(engine + ': the canvas toolbar names and switches the dimension of the view.');
} finally {
  await browser.close();
}
