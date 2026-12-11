// A setting that differs from its default carries a mark. Pressing the mark restores the
// default.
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
    .getByRole('button', { name: 'Scene & effects', exact: true })
    .click();
  const box = page.locator('.module[data-key=scene]');
  await box.getByRole('tab', { name: 'Rendering' }).click();
  const changed = () =>
    box.locator('.setting-mark[data-state=changed]').evaluateAll((marks) =>
      marks.map((mark) => mark.parentElement.textContent.trim()),
    );
  const mark = (label) => box.locator('.control-row', { hasText: label }).locator('.setting-mark');
  const sampling = box.getByRole('combobox', { name: 'Supersampling' });
  const blend = box.getByRole('switch', { name: 'Blend nodes' });
  const exponent = box.getByRole('spinbutton', { name: 'Semantic zoom exponent' });

  // Every setting starts at its default, with its mark hidden.
  assert.ok((await box.locator('.setting-mark').count()) > 5);
  assert.deepEqual(await changed(), []);
  assert.equal(await mark('Blend nodes').isVisible(), false);
  const usual = { sampling: await sampling.inputValue(), exponent: await exponent.inputValue() };
  assert.equal(await blend.isChecked(), false);

  // Changing a setting shows its mark, in the margin beside its row.
  await sampling.selectOption({ index: 2 });
  await blend.click();
  await exponent.fill('0.6');
  await exponent.press('Enter');
  assert.deepEqual(await changed(), ['Supersampling', 'Semantic zoom exponent', 'Blend nodes']);
  const place = await mark('Blend nodes').evaluate((node) => {
    const dot = node.getBoundingClientRect();
    const row = node.closest('.control-row').getBoundingClientRect();
    const content = node.closest('.module-content').getBoundingClientRect();
    return { beside: dot.right <= row.left, inside: dot.left >= content.left, level: dot.top >= row.top && dot.bottom <= row.bottom };
  });
  assert.deepEqual(place, { beside: true, inside: true, level: true });

  // The marks stay with their settings when the view is drawn again.
  await box.getByRole('tab', { name: 'Scene', exact: true }).click();
  await box.getByRole('tab', { name: 'Rendering' }).click();
  assert.deepEqual(await changed(), ['Supersampling', 'Semantic zoom exponent', 'Blend nodes']);

  // Pressing a mark restores the default, by pointer or keyboard.
  await mark('Blend nodes').click();
  assert.equal(await blend.isChecked(), false);
  await mark('Supersampling').focus();
  await page.keyboard.press('Enter');
  assert.equal(await sampling.inputValue(), usual.sampling);
  await mark('Semantic zoom exponent').click();
  assert.equal(Number(await exponent.inputValue()), Number(usual.exponent));
  assert.deepEqual(await changed(), []);

  assert.deepEqual(errors, []);
  console.log(engine + ': a changed setting carries a mark, and pressing the mark restores its default.');
} finally {
  await browser.close();
}
