// The state of a running layout and its temperature use the columns of a setting row, at
// any panel width.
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
    .getByRole('button', { name: 'Layout', exact: true })
    .click();
  const box = page.locator('.module[data-key=motion]');
  await box.getByRole('button', { name: 'Run force layout', exact: true }).click();
  await box.locator('.temperature-readout polyline[points]').waitFor({ state: 'attached' });

  // The left and right edge of each part, in whole pixels.
  const edges = () =>
    box.evaluate((panel) => {
      const span = (element) => {
        const rect = element.getBoundingClientRect();
        return [Math.round(rect.left), Math.round(rect.right)];
      };
      const find = (selector) => span(panel.querySelector(selector));
      const number = panel.querySelector('.value-control input[type=number]');
      const row = number.closest('.control-row');
      return {
        label: span(row.firstElementChild),
        slider: span(number.previousElementSibling),
        number: span(number),
        state: find('.simulation-state'),
        buttons: find('.simulation-buttons'),
        name: find('.temperature-readout > span'),
        trace: find('.temperature-readout svg'),
        reading: find('.temperature-readout output'),
      };
    });
  const aligned = async () => {
    const at = await edges();
    assert.deepEqual(at.state, at.label, 'the state stands in the label column');
    assert.deepEqual(at.name, at.label, 'Temperature stands in the label column');
    assert.equal(at.buttons[0], at.slider[0], 'the buttons start where the controls start');
    assert.deepEqual(at.trace, at.slider, 'the trace spans the width of a slider');
    assert.deepEqual(at.reading, at.number, 'the reading stands under the number fields');
    return at;
  };
  const docked = await aligned();

  // A floating panel made wider keeps every part in its column, and the trace grows.
  const head = await box.locator('.module-head').boundingBox();
  await page.mouse.move(head.x + 60, head.y + 14);
  await page.mouse.down();
  await page.mouse.move(head.x + 66, head.y + 26, { steps: 3 });
  await page.mouse.move(400, 160, { steps: 6 });
  await page.mouse.up();
  await box.locator('.float-resize').waitFor();
  const grip = await box.locator('.float-resize').boundingBox();
  await page.mouse.move(grip.x + 9, grip.y + 9);
  await page.mouse.down();
  await page.mouse.move(grip.x + 269, grip.y + 9, { steps: 5 });
  await page.mouse.up();
  const wide = await aligned();
  const width = ([left, right]) => right - left;
  assert.ok(width(wide.trace) > width(docked.trace) + 100, 'the trace grows with the panel');
  assert.equal(width(wide.reading), width(docked.reading), 'the reading keeps its width');

  assert.deepEqual(errors, []);
  console.log(engine + ': the layout state and temperature follow the setting columns.');
} finally {
  await browser.close();
}
