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
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(new URL('/concepts/workspace/studio/?renderer=webgl&tool=explore&tab=select', origin).href);
  await page.locator('body[data-ready]').waitFor();
  const panel = page.locator('.module[data-key=explore]');
  const tab = name => panel.getByRole('tab', { name, exact: true }).click();
  const picker = panel.getByLabel('Attribute', { exact: true });
  const min = panel.getByRole('spinbutton', { name: 'Minimum', exact: true });
  const max = panel.getByRole('spinbutton', { name: 'Maximum', exact: true });
  const sample = await page.evaluate(async () => {
    const { sampleNetwork } = await import('../panels/topics.js');
    const degrees = sampleNetwork.nodes.map(node => node.degree);
    const largest = Math.max(...degrees);
    return {
      min: Math.min(...degrees),
      max: largest,
      matches: degrees.filter(degree => degree === largest).length,
    };
  });
  await panel.getByText('0 nodes · 0 edges', { exact: true }).waitFor();
  await picker.selectOption('Degree');
  assert.equal(Number(await min.inputValue()), sample.min);
  assert.equal(Number(await max.inputValue()), sample.max);
  await min.fill(String(sample.max));
  await panel.getByRole('button', { name: 'Replace', exact: true }).click();
  await panel.getByText(sample.matches + ' nodes · 0 edges', { exact: true }).waitFor();

  await tab('Filters');
  await picker.selectOption('Degree');
  await min.fill(String(sample.max));
  await panel.getByRole('button', { name: 'Add filter' }).click();
  await panel.getByRole('button', { name: 'Remove' }).click();
  await panel.getByRole('radio', { name: 'Edges' }).click();
  assert.equal(await picker.inputValue(), 'Weight');
  assert.ok(Number(await max.inputValue()) > Number(await min.inputValue()));

  // Reopening must construct both editors when the remembered attribute is numeric.
  await tab('Selection');
  assert.equal(await picker.inputValue(), 'Degree');
  assert.equal(Number(await min.inputValue()), sample.max);
  await tab('Filters');
  assert.equal(await picker.inputValue(), 'Weight');
  await panel.getByRole('button', { name: 'Open Filters as a separate panel' }).click();
  const detached = page.locator('.module[data-key=filters]');
  const edgeMax = detached.getByRole('spinbutton', { name: 'Maximum', exact: true });
  await detached.getByRole('spinbutton', { name: 'Minimum', exact: true }).fill(await edgeMax.inputValue());
  await detached.getByRole('button', { name: 'Add filter' }).click();
  await detached.getByRole('button', { name: 'Remove' }).click();
  assert.deepEqual(errors, []);
  console.log(engine + ': numeric selection, node and edge filters, reopened tabs and detached Filters passed');
} finally {
  await browser.close();
}
