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
  const labels = () =>
    box.locator('.control-row > span:first-child').evaluateAll((captions) =>
      captions.map((caption) => {
        const rect = caption.getBoundingClientRect();
        return [Math.round(rect.left), Math.round(rect.top), Math.round(rect.width), Math.round(rect.height)].join(' ');
      }),
    );
  const before = await labels();
  const usual = { sampling: await sampling.inputValue(), exponent: await exponent.inputValue() };
  assert.equal(await blend.isChecked(), false);

  // Changing a setting shows its mark after the label, before the control. The label keeps
  // its place.
  await sampling.selectOption({ index: 2 });
  await blend.click();
  await exponent.fill('0.6');
  await exponent.press('Enter');
  assert.deepEqual(await changed(), ['Supersampling', 'Semantic zoom exponent', 'Blend nodes']);
  assert.deepEqual(await labels(), before, 'no label moves when a mark appears');
  for (const label of ['Blend nodes', 'Semantic zoom exponent', 'Supersampling']) {
    const place = await mark(label).evaluate((node) => {
      const dot = node.getBoundingClientRect();
      const row = node.closest('.control-row');
      const text = document.createRange();
      text.selectNodeContents(node.parentElement.firstChild);
      const words = text.getBoundingClientRect();
      const control = node.parentElement.nextElementSibling.getBoundingClientRect();
      const frame = row.getBoundingClientRect();
      return {
        afterLabel: dot.left >= words.right + 2,
        beforeControl: dot.right <= control.left - 2,
        level: dot.top >= frame.top && dot.bottom <= frame.bottom,
      };
    });
    assert.deepEqual(place, { afterLabel: true, beforeControl: true, level: true }, label);
  }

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
