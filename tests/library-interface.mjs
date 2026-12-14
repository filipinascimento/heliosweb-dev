// The workspace interface of the helios-web library in the packaged app: /app/ (the studio is the default)
// Run against a packaged site, e.g. node tests/library-interface.mjs http://127.0.0.1:8719 ./helios-web
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const origin = process.argv[2] || 'http://127.0.0.1:8719';
const { chromium } = createRequire(resolve(process.argv[3] || '../helios-web', 'package.json'))('playwright');
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });

async function open(page, query, session = '&session=0') {
  await page.goto(new URL(`/?renderer=webgl&nodes=200${session}${query}`, origin).href);
  await page.waitForFunction(() => {
    const status = window.__HELIOS_DIAGNOSTICS__;
    return status?.ready || status?.error;
  }, undefined, { timeout: 90000 });
  return page.evaluate(() => ({ ready: window.__HELIOS_DIAGNOSTICS__.ready, error: window.__HELIOS_DIAGNOSTICS__.error ?? null }));
}

try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });

  // The packaged app with the flag: the engine loads the interface from the one bundle file.
  const status = await open(page, '&interface=studio');
  assert.equal(new URL(page.url()).pathname, '/app/');
  assert.equal(status.ready, true, status.error);
  const app = await page.evaluate(() => {
    const rail = document.querySelector('helios-navigation-rail');
    return {
      workspaces: document.querySelectorAll('helios-workspace').length,
      preset: window.__heliosUI?.preset?.id ?? null,
      same: window.__heliosUI === window.__helios.ui,
      rail: rail ? [...rail.querySelectorAll('button')].map((button) => button.textContent.trim()).filter(Boolean) : [],
      toolbars: document.querySelectorAll('helios-canvas-toolbar').length,
      oldPanels: Boolean(window.__heliosSelectionPanel),
    };
  });
  assert.deepEqual([app.workspaces, app.preset, app.same, app.toolbars, app.oldPanels], [1, 'studio', true, 1, false]);
  for (const name of ['Overview', 'Data', 'Inspector', 'Analyze', 'Mapping', 'Layout', 'Scene', 'Export', 'Open network', 'Save network']) {
    assert.ok(app.rail.includes(name), `the rail has no "${name}": ${app.rail}`);
  }

  // A panel of the interface changes the instance.
  await page.locator('helios-navigation-rail').getByRole('button', { name: 'Scene & effects' }).click();
  const scene = page.locator('helios-panel[panel-id="scene"]');
  await scene.getByRole('heading', { name: 'Scene & effects' }).waitFor();
  const before = await page.evaluate(() => window.__helios.mode());
  await scene.getByRole('switch', { name: /^Dimension/ }).click();
  await page.waitForFunction((before) => window.__helios.mode() !== before, before);

  // Network data lists the nodes of the instance, and the mapping panel has its five tabs.
  const rail = page.locator('helios-navigation-rail');
  await rail.getByRole('button', { name: 'Network data' }).click();
  const data = page.locator('helios-panel[panel-id="data"]');
  await data.getByRole('heading', { name: 'Network data' }).waitFor();
  await data.getByRole('tab', { name: 'Nodes' }).click();
  await data.locator('helios-data-table').first().waitFor();
  await rail.getByRole('button', { name: 'Mapping & style' }).click();
  const mapping = page.locator('helios-panel[panel-id="mapping"]');
  await mapping.getByRole('heading', { name: 'Mapping & style' }).waitFor();
  assert.deepEqual(await mapping.getByRole('tab').allTextContents().then((tabs) => tabs.map((tab) => tab.trim())), ['Nodes', 'Edges', 'Labels', 'Density', 'Legends']);
  await mapping.locator('helios-mapping-board').first().waitFor();
  // "Save network" of the rail opens the Export panel at its Network tab.
  await rail.getByRole('button', { name: 'Save network' }).click();
  const exported = page.locator('helios-panel[panel-id="export"]');
  await exported.getByRole('tab', { name: 'Network', selected: true }).waitFor();

  // The canvas toolbar of the interface stands on the canvas.
  const toolbar = await page.locator('helios-canvas-toolbar').boundingBox();
  assert.ok(toolbar && toolbar.width > 40 && toolbar.height > 20, 'the canvas toolbar has no box');
  assert.deepEqual(errors, []);

  // Without the flag the app is the same studio: the workspace is the interface of the package since 0.13.
  const standard = await open(page, '');
  assert.equal(standard.ready, true, standard.error);
  assert.equal(await page.locator('helios-workspace').count(), 1);
  assert.equal(await page.evaluate(() => window.__heliosUI?.preset?.id ?? null), 'studio');
  // `interface=off` builds no interface at all.
  const off = await open(page, '&interface=off');
  assert.equal(off.ready, true, off.error);
  assert.equal(await page.locator('helios-workspace').count(), 0);
  assert.equal(await page.evaluate(() => window.__helios.ui ?? null), null);

  // A phone: the interface boots, and its navigation is on the screen.
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const phoneErrors = [];
  phone.on('pageerror', (error) => phoneErrors.push(error.message));
  const small = await open(phone, '&interface=studio');
  assert.equal(small.ready, true, small.error);
  assert.equal(await phone.locator('helios-workspace').count(), 1);
  const strip = await phone.locator('helios-navigation-rail').boundingBox();
  assert.ok(strip && strip.x >= 0 && strip.y >= 0 && strip.x + strip.width <= 391 && strip.y + strip.height <= 845, `the navigation is off the phone's screen: ${JSON.stringify(strip)}`);
  assert.deepEqual(phoneErrors, []);

  // With the sessions of the app the studio keeps workspaces: the list at the top of the rail, the overview
  // as the first rail entry, and a save. A second visit shows its own network and offers the first.
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const kept = await context.newPage();
  const keptErrors = [];
  kept.on('pageerror', (error) => keptErrors.push(error.message));
  const first = await open(kept, '&interface=studio', '');
  assert.equal(first.ready, true, first.error);
  await kept.waitForFunction(() => window.__heliosUI?.documents?.current?.());
  await kept.locator('helios-document-switch').waitFor();
  assert.equal(await kept.locator('helios-notice').count(), 0, 'a first visit has nothing to resume');
  await kept.locator('helios-navigation-rail').getByRole('button', { name: 'Workspace', exact: true }).click();
  await kept.locator('helios-panel[panel-id="workspace"]').getByRole('heading', { name: 'Workspace' }).waitFor();
  const saved = await kept.evaluate(async () => {
    const documents = window.__heliosUI.documents;
    window.__helios.states.set('behaviors.appearance.nodeSizeScale', 2.25);
    await documents.save();
    return { id: documents.current().id, state: documents.state, listed: (await documents.list()).length };
  });
  assert.equal(saved.state, 'saved');
  assert.equal(saved.listed, 1);
  await kept.locator('helios-document-switch').getByRole('button').first().click();
  await kept.locator('helios-document-list').waitFor();
  await kept.keyboard.press('Escape');
  // `documents=0` shows the studio without workspaces.
  const none = await open(kept, '&interface=studio&documents=0', '');
  assert.equal(none.ready, true, none.error);
  assert.equal(await kept.evaluate(() => window.__heliosUI.documents), null);
  assert.equal(await kept.locator('helios-document-switch').count(), 0);
  // The second visit.
  const second = await open(kept, '&interface=studio', '');
  assert.equal(second.ready, true, second.error);
  const notice = kept.locator('helios-notice');
  await notice.waitFor();
  assert.match((await notice.textContent()).trim(), /^Resume /);
  assert.notEqual(await kept.evaluate(() => window.__heliosUI.documents.current().id), saved.id);
  await notice.getByRole('button', { name: /^(Resume|Choose…)$/ }).click();
  assert.deepEqual(keptErrors, []);
  await context.close();
  console.log('library interface: /app/?interface=studio boots the workspace interface from the packaged bundle, on a desktop and a phone');
} finally {
  await browser.close();
}
