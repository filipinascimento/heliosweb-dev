// Usage: node tests/studio-panel.mjs <site origin> <Helios Web checkout>
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const [origin, webCheckout] = process.argv.slice(2);
if (!origin || !webCheckout) throw new Error('Pass the site origin and the Helios Web checkout.');
const engines = createRequire(resolve(webCheckout, 'package.json'))('playwright');
const engine = process.env.ENGINE ?? 'chromium';
const browser = await engines[engine].launch(
  engine === 'chromium'
    ? {
        channel: process.env.CHROME_CHANNEL,
        args: ['--enable-unsafe-swiftshader'],
      }
    : {},
);

// Serve a trusted extension just as an embedding application would. Its only dependency
// on the Studio is the public registration contract and the services passed to render.
const extension = `
  import { registerPanel } from './panel-registry.js';
  export const life = { mounts: [], stops: [], probes: [] };
  const record = (tab, signal) => {
    life.mounts.push(tab);
    window.addEventListener('test:probe', () => life.probes.push(tab), { signal });
    signal.addEventListener('abort', () => life.stops.push(tab), { once: true });
  };
  const definition = {
    id: 'panel-insights', name: 'Custom insights', group: 'Analysis', shortName: 'Insights',
    iconPath: 'M3 20h18M6 17V9m6 8V4m6 13v-6', width: 360,
    tabs: { summary: 'Summary', parameters: 'Parameters' },
    render({ body, tab, ui, helios, signal }) {
      if (!helios.network) throw new Error('The renderer was not passed to the panel');
      record(tab, signal);
      if (tab === 'summary') {
        const heading = document.createElement('h2');
        heading.textContent = 'Custom network summary';
        body.append(heading);
      } else {
        body.append(ui.row('Sample size', ui.number('panel-insights.sampleSize', 10, {min:1, max:200})));
      }
    }
  };
  registerPanel(definition);
  registerPanel({ id:'panel-readout', name:'Custom readout', group:'Analysis',
    render({body, signal}) {
      record('readout', signal);
      const output = document.createElement('output');
      output.textContent = 'Readout mounted';
      body.append(output);
    }
  });
  export function duplicate() {registerPanel(definition);}
  export function active() {
    life.probes.length = 0;
    window.dispatchEvent(new Event('test:probe'));
    return [...life.probes];
  }
`;

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const base = new URL('/concepts/workspace/studio/', origin);
  const extensionURL = new URL('test-extension.js', base).href;
  await page.route(extensionURL, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: extension }),
  );
  async function ready() {
    await page.waitForFunction(() => document.body.dataset.ready || document.body.dataset.error, null, {
      timeout: 90000,
    });
    assert.equal(await page.locator('body').getAttribute('data-error'), null);
  }
  async function active() {
    return page.evaluate(async (url) => (await import(url)).active(), extensionURL);
  }
  async function lifecycle() {
    return page.evaluate(async (url) => (await import(url)).life, extensionURL);
  }

  await page.goto(new URL('?renderer=webgl', base).href);
  await ready();
  // An extension loaded after startup must become discoverable without a reload.
  const duplicateRejected = await page.evaluate(async (url) => {
    const api = await import(url);
    try {
      api.duplicate();
      return false;
    } catch {
      return true;
    }
  }, extensionURL);
  assert.equal(duplicateRejected, true, 'Registering a duplicate identifier must fail.');
  const nav = page.getByRole('navigation', { name: 'Workspace tools' });
  const insights = nav.getByRole('button', { name: 'Custom insights', exact: true });
  assert.equal(await insights.count(), 1);
  await insights.click();
  const panel = page.locator('.module[data-key="panel-insights"]');
  await panel.getByRole('heading', { name: 'Custom network summary' }).waitFor();
  assert.deepEqual(await active(), ['summary']);
  await panel.getByRole('tab', { name: 'Parameters' }).click();
  const sample = panel.getByRole('spinbutton', { name: 'Sample size' });
  await sample.fill('37');
  await sample.press('Tab');
  assert.deepEqual(await active(), ['parameters']);
  assert.deepEqual((await lifecycle()).stops, ['summary']);

  // Opening a different tool replaces an unpinned panel and releases its listeners.
  await nav.getByRole('button', { name: 'Custom readout', exact: true }).click();
  const readout = page.locator('.module[data-key="panel-readout"]');
  await readout.getByText('Readout mounted').waitFor();
  assert.equal(await readout.getByRole('tab').count(), 0);
  assert.equal(await readout.getByRole('tablist').count(), 0);
  assert.deepEqual(await active(), ['readout']);
  assert.deepEqual((await lifecycle()).stops, ['summary', 'parameters']);
  await readout.getByRole('button', { name: 'Close Custom readout' }).click();
  assert.deepEqual(await active(), []);

  await insights.click();
  await panel.getByRole('tab', { name: 'Parameters' }).click();
  assert.equal(await sample.inputValue(), '37');
  await panel.getByRole('button', { name: 'Arrange Custom insights' }).click();
  await page.getByRole('button', { name: 'Attach left', exact: true }).click();
  await page.locator('#left [data-key="panel-insights"]').waitFor();
  await page.getByRole('button', { name: 'Save workspace', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'Saved workspace' }).waitFor();

  // Simulate a page that installs its extension before the Studio restores its workspace.
  // Playwright routing disables HTTP cache, so both ESM requests also run on reload.
  const bootstrapURL = new URL('studio.js', base).href;
  await page.route(bootstrapURL, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: "import './test-extension.js';\n" + (await response.text()) });
  });
  await page.reload();
  await ready();
  assert.equal(await nav.getByRole('button').first().getAttribute('aria-label'), 'Workspace');
  await page.locator('#left [data-key="panel-insights"]').waitFor();
  assert.equal(
    await panel.getByRole('tab', { name: 'Parameters' }).getAttribute('aria-selected'),
    'true',
  );
  assert.equal(await sample.inputValue(), '37');
  assert.deepEqual(await active(), ['parameters']);
  await panel.getByRole('button', { name: 'Close Custom insights' }).click();
  assert.deepEqual(await active(), []);
  assert.deepEqual((await lifecycle()).stops, ['parameters']);

  // Keep two extension panels open in different docks. An installation without
  // the extension must retain their placements across an explicit save and reload.
  await insights.click();
  await panel.getByRole('tab', { name: 'Parameters' }).click();
  await sample.fill('83');
  await sample.press('Tab');
  const keep = panel.getByRole('button', { name: 'Keep Custom insights open' });
  if ((await keep.getAttribute('aria-pressed')) !== 'true') await keep.click();
  await nav.getByRole('button', { name: 'Custom readout', exact: true }).click();
  await page.locator('#right [data-key="panel-readout"]').waitFor();
  const saved = page.getByRole('status').filter({ hasText: 'Saved workspace' });
  const save = page.getByRole('button', { name: 'Save workspace', exact: true });
  await save.click();
  await saved.waitFor();
  await page.unroute(bootstrapURL);
  await page.reload();
  await ready();
  assert.equal(await insights.count(), 0);
  assert.equal(await readout.count(), 0);
  await save.click();
  await saved.waitFor();
  await page.reload();
  await ready();
  assert.equal(await insights.count(), 0);
  await page.evaluate((url) => import(url).then(() => undefined), extensionURL);
  await page.locator('#left [data-key="panel-insights"]').waitFor();
  await page.locator('#right [data-key="panel-readout"]').waitFor();
  assert.equal(await nav.getByRole('button').first().getAttribute('aria-label'), 'Workspace');
  assert.equal(await keep.getAttribute('aria-pressed'), 'true');
  assert.equal(
    await panel.getByRole('tab', { name: 'Parameters' }).getAttribute('aria-selected'),
    'true',
  );
  assert.equal(await sample.inputValue(), '83');
  assert.deepEqual((await active()).sort(), ['parameters', 'readout']);
  assert.deepEqual(errors, []);
  console.log(
    engine +
      ': custom tabbed and single-view panels registered, mounted, docked, saved, restored and cleaned up.',
  );
} finally {
  await browser.close();
}
