import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const [origin, source] = process.argv.slice(2);
const { chromium } = createRequire(resolve(source, 'package.json'))('playwright');
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400) errors.push(response.status() + ' ' + response.url());
  });
  await page.goto(new URL('/?renderer=webgl&nodes=200&session=0', origin).href);
  await page.waitForFunction(() => {
    const status = window.__HELIOS_DIAGNOSTICS__;
    return status?.ready || status?.error;
  }, undefined, { timeout: 90000 });
  const status = await page.evaluate(() => ({
    ...window.__HELIOS_DIAGNOSTICS__,
    selectionPanel: Boolean(window.__heliosSelectionPanel),
    nativeTopology: window.__helios?.network?.__heliosSupportsForceTopology,
  }));
  assert.equal(new URL(page.url()).pathname, '/app/');
  assert.equal(status.ready, true, status.error);
  assert.equal(status.nodeCount, 200);
  assert.ok(status.edgeCount > 0);
  assert.equal(status.selectionPanel, true);
  assert.equal(status.nativeTopology, true);
  await page.goto(new URL('/concepts/workspace/', origin).href);
  await page.getByRole('button', { name: 'Reed Inlet', exact: true }).click();
  assert.equal(await page.locator('#selection').textContent(), '1 node selected');
  await page.locator('#rows').click();
  assert.equal(await page.locator('tbody tr').count(), 1);
  const studies = new URL('/concepts/workspace/panels/?renderer=webgl', origin);
  await page.goto(studies.href + '#shelf');
  await page.getByLabel('Color nodes by').selectOption({ label: 'Degree' });
  await page.getByLabel('Color nodes by').selectOption({ label: 'Field' });
  await page.getByRole('button', { name: 'Edit edge width mapping' }).click();
  assert.equal(await page.getByLabel('Visual channel').inputValue(), 'width');
  await page.getByRole('button', { name: 'Edit node size mapping' }).click();
  assert.equal(await page.getByLabel('Visual channel').inputValue(), 'size');
  await page.goto(studies.href + '#ledger');
  await page.getByRole('searchbox', { name: 'Search sheet rows' }).fill('Protein folding');
  await page.getByRole('button', { name: 'Protein folding' }).click();
  assert.equal(await page.locator('.sheet tr.chosen').count(), 1);
  await page.goto(studies.href + '#embed');
  await page.waitForSelector('body[data-arrangement="embed"] helios-panel:visible');
  assert.equal(await page.locator('helios-panel').count(), 1);
  await page.goto(new URL('/concepts/workspace/studio/?renderer=webgl', origin).href);
  await page.waitForSelector('body[data-ready]');
  assert.equal(await page.locator('.doc-title').textContent(), 'Research topics');
  await page.locator('#nav').getByRole('button', { name: 'Appearance' }).click();
  await page.getByRole('tab', { name: 'Edges', exact: true }).click();
  await page.getByRole('button', { name: /Decoration/ }).click();
  assert.equal(await page.getByLabel('Visual channel').inputValue(), 'decoration');
  await page.locator('#document').click();
  await page.getByRole('button', { name: 'Duplicate', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('#docname').textContent === 'Research topics copy');
  await page.reload();
  await page.waitForSelector('body[data-ready]');
  assert.match(await page.locator('#counts').textContent(), /119 nodes/);
  assert.equal(await page.locator('#docname').textContent(), 'Research topics copy');
  await page.setViewportSize({ width: 390, height: 844 });
  const nav = page.getByRole('navigation', { name: 'Workspace tools' });
  await nav.getByRole('button', {name:'Workspace', exact:true}).click();
  await page.getByRole('tab', {name:'Contents', exact:true}).click();
  const card = page.locator('.module.focus');
  const graphBox = await page.locator('#canvas-area').boundingBox();
  const sheetBox = await card.boundingBox();
  assert.ok(graphBox.y + graphBox.height <= sheetBox.y + 1);
  await card.getByRole('button', {name:/Change sheet height/}).click();
  assert.equal(await page.locator('body').getAttribute('data-sheet'), 'tall');
  await card.getByRole('button', {name:/Change sheet height/}).click();
  assert.equal(await page.locator('body').getAttribute('data-sheet'), 'peek');
  await nav.getByRole('button', {name:'Appearance', exact:true}).click();
  await page.getByRole('tab', {name:'Edges', exact:true}).click();
  const decoration = card.getByRole('button', {name:/^Decoration/});
  await decoration.click();
  assert.equal(await decoration.getAttribute('aria-expanded'), 'true');
  assert.equal(await card.locator('.channel-editor').getByLabel('Visual channel').inputValue(), 'decoration');
  assert.equal(await page.locator('.module:visible').count(), 1);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await page.setViewportSize({width: 1280, height: 800});
  await nav.getByRole('button', {name:'Export', exact:true}).click();
  const figure = page.locator('.module.focus');
  await figure.getByRole('tab', {name:'Figure', exact:true}).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    figure.getByRole('button', {name:'Export', exact:true}).click(),
  ]);
  const png = await readFile(await download.path());
  const dimensions = [png.readUInt32BE(16), png.readUInt32BE(20)].join('×');
  assert.equal(await figure.locator('.helios-ui-figure-preview__status').textContent(), dimensions);
  // A change of content must never relocate a user's workspace.
  await nav.getByRole('button', { name: 'Workspace', exact: true }).click();
  const workspace = page.locator('.module[data-key=workspace]');
  await workspace.getByRole('button', { name: 'Arrange Workspace' }).click();
  await page.getByRole('button', { name: 'Attach left' }).click();
  const anchor = await workspace.boundingBox();
  for (const name of ['Documents', 'History', 'Contents']) {
    await workspace.getByRole('tab', { name, exact: true }).click();
    const box = await workspace.boundingBox();
    assert.deepEqual([box.x, box.y, box.width], [anchor.x, anchor.y, anchor.width]);
  }
  await workspace.getByRole('button', { name: 'Close Workspace' }).click();
  await nav.getByRole('button', { name: 'Scene & effects' }).click();
  const scene = page.locator('.module[data-key=scene]');
  for (const name of ['Light Direction', 'Diffuse', 'Radius', 'Strength']) {
    assert.ok(await scene.getByText(name, {exact:true}).first().isVisible());
  }
  const freeCanvas = await scene.evaluate(el => {
    const box = el.getBoundingClientRect();
    return !!document.elementFromPoint(box.x + box.width / 2, box.bottom + 12)?.closest('#graph');
  });
  assert.ok(freeCanvas, 'The graph beneath a short panel should receive pointer events');
  const detach = scene.getByRole('button', {name:'Open Shading as a separate panel'});
  const control = await scene.locator('[data-section=shading] input').first().elementHandle();
  await detach.click();
  const detached = page.locator('#left [data-key=shading]');
  assert.ok(await detached.isVisible());
  assert.ok(await control.evaluate(el => !!el.closest('[data-key=shading]')));
  await detached.getByRole('button', {name:'Close Shading'}).click();
  assert.ok(await control.evaluate(el => !!el.closest('[data-key=scene]')));
  await page.locator('#save').click();
  await page.getByRole('status').filter({hasText:'Saved workspace'}).waitFor();
  await page.reload();
  await page.waitForSelector('body[data-ready]');
  await nav.getByRole('button', {name:'Workspace', exact:true}).click();
  assert.ok(await page.locator('#left [data-key=workspace]').isVisible());
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ renderer: status.renderer, nodes: status.nodeCount, edges: status.edgeCount }));
} finally {
  await browser.close();
}
