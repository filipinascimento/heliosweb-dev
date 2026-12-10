// Exercise the two ES modules exactly as a contributor copies them from the guide.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const [origin, checkout] = process.argv.slice(2);
const { chromium } = createRequire(resolve(checkout, 'package.json'))('playwright');
const guide = await readFile(
  new URL('../concepts/workspace/studio/extensions.md', import.meta.url),
  'utf8',
);
const examples = [...guide.matchAll(/^```js\n([\s\S]*?)^```/gm)].map((match) => match[1]);
assert.equal(examples.length, 2);
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const base = new URL('/concepts/workspace/studio/', origin);
  const url = new URL('contributed-tools.js', base).href;
  await page.route(url, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: examples.join('\n') }),
  );
  await page.goto(base.href + '?tool=analyze&renderer=webgl');
  await page.waitForSelector('body[data-ready]', { timeout: 90000 });
  await page.evaluate((url) => import(url), url);
  const panel = page.locator('.module[data-key=analyze]');
  await panel.getByRole('combobox', { name: 'Method' }).selectOption('degree-power');
  await panel.getByRole('button', { name: 'Calculate', exact: true }).click();
  await panel.getByRole('img', { name: 'Node distribution' }).waitFor();
  await panel.getByText(/Wrote degree_power/).waitFor();
  assert.equal(await panel.getByRole('button', { name: 'Map to node size' }).isEnabled(), true);
  await panel.getByRole('button', { name: 'Map to node size' }).click();
  const mapping = page.locator('.module[data-key=style]');
  await mapping.waitFor();
  assert.equal(
    await mapping.getByLabel('Source attribute', { exact: true }).inputValue(),
    'degree_power',
  );
  await page
    .getByRole('navigation', { name: 'Workspace tools' })
    .getByRole('button', { name: 'Network counts' })
    .click();
  assert.equal(
    await page.locator('.module[data-key=network-counts] output').innerText(),
    await page.locator('#counts').innerText(),
  );
  await page.locator('#save').click();
  await page.getByRole('status').filter({ hasText: 'Saved workspace' }).waitFor();
  await page.goto(base.href + '?tool=style&renderer=webgl');
  await page.waitForSelector('body[data-ready]', { timeout: 90000 });
  assert.equal(
    await mapping.getByLabel('Source attribute', { exact: true }).inputValue(),
    'degree_power',
  );
  await mapping.getByRole('button', { name: 'Attribute degree_power', exact: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log('Both extension guide examples work with an open Studio.');
} finally {
  await browser.close();
}
