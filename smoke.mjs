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
    workspaces: document.querySelectorAll('helios-workspace').length,
    preset: window.__heliosUI?.preset?.id ?? null,
    nativeTopology: window.__helios?.network?.__heliosSupportsForceTopology,
  }));
  assert.equal(new URL(page.url()).pathname, '/app/');
  assert.equal(status.ready, true, status.error);
  assert.equal(status.nodeCount, 200);
  assert.ok(status.edgeCount > 0);
  // The app's interface is the workspace of the package, with the studio preset.
  assert.deepEqual([status.workspaces, status.preset], [1, 'studio']);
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
  // Since helios-web 0.13 the mappers panel is the Mapping view: its channel editor shows the channel asked for.
  const editing = (scope, channel) => page.waitForFunction(([scope, channel]) => [...document.querySelectorAll('helios-channel-editor')]
    .some(editor => editor.checkVisibility() && editor.scope === scope && editor.channel === channel), [scope, channel]);
  await page.getByRole('button', { name: 'Edit edge width mapping' }).click();
  await editing('edge', 'width');
  await page.getByRole('button', { name: 'Edit node size mapping' }).click();
  await editing('node', 'size');
  await page.goto(studies.href + '#ledger');
  await page.getByRole('searchbox', { name: 'Search sheet rows' }).fill('Protein folding');
  await page.getByRole('button', { name: 'Protein folding' }).click();
  assert.equal(await page.locator('.sheet tr.chosen').count(), 1);
  await page.goto(studies.href + '#embed');
  await page.waitForSelector('body[data-arrangement="embed"] helios-panel:visible');
  assert.equal(await page.locator('helios-panel').count(), 1);
  await page.goto(new URL('/concepts/workspace/studio/?renderer=webgl', origin).href);
  await page.waitForSelector('body[data-ready]');
  const nav = page.getByRole('navigation', { name: 'Workspace tools' });
  const tool = name => nav.getByRole('button', { name, exact:true }).click();
  const panel = key => page.locator('.module[data-key='+key+']');
  const tab = (key,name) => panel(key).getByRole('tab',{name,exact:true}).click();
  async function checkCanvasTools() {
    const toolbar = page.getByRole('toolbar', {name:'Canvas tools'});
    const corner = toolbar.getByRole('button', {name:'Helios Web menu'});
    await corner.waitFor();
    const [logo, fit, zoomOut, pointer, canvas] = await Promise.all([
      corner.boundingBox(),
      toolbar.getByRole('button', {name:'Fit network'}).boundingBox(),
      toolbar.getByRole('button', {name:'Zoom out'}).boundingBox(),
      toolbar.getByRole('button', {name:'Pointer',exact:true}).boundingBox(),
      page.locator('#canvas-area').boundingBox(),
    ]);
    const right = await page.locator('#right').boundingBox();
    const edge = page.viewportSize().width > 800 && right ? right.x : canvas.x + canvas.width;
    assert.ok(Math.abs(edge - logo.x - logo.width - 8) < 1, 'Toolbar follows the visible right edge');
    assert.ok(Math.abs(logo.y - canvas.y - 8) < 1);
    const arm = await toolbar.locator('.canvas-tool-row').boundingBox();
    const stem = await toolbar.locator('.canvas-tool-column').boundingBox();
    assert.ok(Math.abs(arm.x + arm.width - logo.x) < 1, 'Edit arm touches the corner');
    assert.ok(Math.abs(logo.y + logo.height - stem.y) < 1, 'View arm touches the corner');
    assert.ok(pointer.x + pointer.width <= logo.x);
    if (page.viewportSize().width <= 800) assert.ok(pointer.width>=39 && pointer.height>=39);
    assert.ok(fit.y >= logo.y + logo.height && zoomOut.y > fit.y);
    assert.ok(Math.abs((fit.x + fit.width / 2) - (logo.x + logo.width / 2)) < 1);
  }
  await checkCanvasTools();
  await page.locator('#document').click();
  await page.locator('#workspace-drawer').getByRole('button',{name:'Open Research topics',exact:true}).waitFor();
  assert.equal(await page.locator('helios-panel').count(),0);
  await page.locator('#workspace-drawer').getByRole('button',{name:'Open Karate club',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#docname').textContent==='Karate club');
  await page.locator('#document').click();
  await page.locator('#workspace-drawer').getByRole('button',{name:'Open Research topics',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#docname').textContent==='Research topics');
  await tool('Layout');
  const layout = panel('motion');
  await layout.getByRole('button',{name:'Run force layout',exact:true}).click();
  await layout.getByRole('button',{name:'Pause layout',exact:true}).click();
  assert.ok(await layout.locator('.temperature-readout polyline').getAttribute('points'));
  assert.ok(await layout.getByRole('slider').count()>0);
  await tool('Mapping & style');
  const mapping = panel('style');
  await mapping.getByRole('button',{name:/^Choose palette/}).click();
  await mapping.getByRole('combobox',{name:'Find a palette'}).fill('viridis');
  const swatch = mapping.getByRole('option',{name:/viridis/i}).first();
  await swatch.waitFor();
  assert.ok(await swatch.locator('.palette-chip').evaluate(node=>getComputedStyle(node).backgroundImage.includes('gradient')));
  await mapping.getByRole('combobox',{name:'Find a palette'}).press('Escape');
  await mapping.getByRole('button',{name:'Attribute Degree',exact:true}).click();
  await mapping.getByRole('heading',{name:'Degree attribute',exact:true}).waitFor();
  await mapping.getByRole('heading',{name:'Visuals',exact:true}).waitFor();
  await mapping.getByRole('button',{name:'Size channel',exact:true}).click();
  await mapping.getByRole('heading',{name:'Size mapping',exact:true}).waitFor();
  await mapping.getByRole('button',{name:'Attribute port, Degree',exact:true}).click();
  await mapping.getByRole('button',{name:'Visual port, Size',exact:true}).click();
  assert.equal(await mapping.getByLabel('Source attribute',{exact:true}).inputValue(),'Degree');
  await page.waitForFunction(()=>document.querySelector('studio-map-board .map-wires path'));
  await tab('style','Edges');
  await mapping.getByRole('button',{name:'Decoration channel'}).click();
  await tool('Network data'); await tab('data','Nodes');
  const sheet = panel('data').getByRole('region',{name:'Scrollable node rows'});
  const rows = sheet.locator('tbody tr[data-id]');
  await sheet.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await page.waitForFunction(() => /–119 of 119$/.test(document.querySelector('.sheet-footer small')?.textContent));
  assert.ok(await rows.count() < 40);
  await sheet.evaluate(el => { el.scrollTop = 0; });
  await page.waitForFunction(() => /^1–/.test(document.querySelector('.sheet-footer small')?.textContent));
  await rows.nth(0).click();
  await rows.nth(1).click({modifiers:['Shift']});
  assert.equal(await panel('data').locator('tbody tr.selected').count(),2);
  await rows.nth(0).dblclick();
  assert.ok(await panel('explore').locator('.inspector-fields').isVisible());
  await panel('explore').getByRole('button',{name:'Degree',exact:true}).click();
  await panel('data').getByRole('button',{name:'Map to node color'}).click();
  assert.equal(await mapping.getByLabel('Source attribute',{exact:true}).inputValue(),'Degree');
  await page.locator('#document').click();
  await page.locator('#workspace-drawer').getByRole('button',{name:'Manage Research topics',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Duplicate',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#docname').textContent==='Research topics copy');
  await tool('Workspace');
  await panel('workspace').getByRole('button',{name:'Arrange Workspace',exact:true}).click();
  await page.getByRole('button',{name:'Attach left'}).click();
  const anchor = await panel('workspace').boundingBox();
  for (const name of ['Import','History','Overview']) {
    await tab('workspace',name);
    const box = await panel('workspace').boundingBox();
    assert.deepEqual([box.x,box.y,box.width],[anchor.x,anchor.y,anchor.width]);
  }
  await panel('workspace').getByRole('button',{name:'Close Workspace'}).click();
  await tool('Scene & effects');
  const scene = panel('scene');
  const shading = scene.getByRole('switch',{name:'Enable shading'});
  const shadows = scene.getByRole('switch',{name:'Enable ambient occlusion'});
  assert.ok(!await shading.isChecked() && !await shadows.isChecked());
  assert.ok(!await scene.getByRole('button',{name:'Set light source direction'}).isVisible());
  assert.ok(!await scene.getByRole('slider',{name:'Radius slider'}).isVisible());
  assert.ok(await scene.evaluate(el => {
    const b = el.getBoundingClientRect();
    return !!document.elementFromPoint(b.x+b.width/2,b.bottom+15)?.closest('#graph');
  }));
  await shading.check();
  const globe = scene.getByRole('button',{name:'Set light source direction'});
  const lightX = scene.getByRole('spinbutton',{name:'Light X',exact:true});
  const startingX = await lightX.inputValue();
  await globe.press('ArrowRight');
  assert.notEqual(await lightX.inputValue(), startingX);
  await globe.press('Space');
  assert.equal(await globe.getAttribute('data-back'), 'true');
  await shadows.check();
  assert.ok(await scene.getByRole('slider',{name:'Radius slider'}).isVisible());
  const sampling = scene.locator('[data-section=occlusion]');
  await sampling.getByText('Sampling & targets',{exact:true}).click();
  await sampling.getByRole('combobox',{name:'Mode'}).selectOption('Smooth SSAO');
  assert.ok(!await sampling.getByRole('slider',{name:'Intensity scale slider'}).isVisible());
  await shadows.uncheck();
  const control = await shading.elementHandle();
  await scene.getByRole('button',{name:'Open Shading as a separate panel'}).click();
  assert.ok(await control.evaluate(el=>!!el.closest('[data-key=shading]')));
  await panel('shading').getByRole('button',{name:'Close Shading'}).click();
  assert.ok(await control.evaluate(el=>!!el.closest('[data-key=scene]')));
  await page.locator('#arrangements').click();
  await page.getByRole('button',{name:/Design a figure/}).click();
  assert.ok(await page.locator('#left [data-key=style]').isVisible());
  assert.ok(await page.locator('#right [data-key=output]').isVisible());
  // Drag a wide panel onto a narrower stack, then cancel a second drag.
  const header = panel('style').locator('.module-head h1');
  const dragStart = async () => {
    const b = await header.boundingBox();
    await page.mouse.move(b.x+6,b.y+b.height/2);
    await page.mouse.down();
    await page.mouse.move(650,280,{steps:8});
    await page.locator('.dock-guide').waitFor();
  };
  await dragStart();
  assert.equal(await panel('style').getAttribute('data-dock'),'float');
  const receiver = await panel('output').boundingBox();
  await page.mouse.move(receiver.x+35,receiver.y+20,{steps:8});
  assert.ok(await page.locator('.dock-preview[data-shape=horizontal]').isVisible());
  await page.mouse.up();
  assert.equal(await panel('style').getAttribute('data-dock'),'right');
  assert.equal((await panel('style').boundingBox()).width,(await panel('output').boundingBox()).width);
  const sharedWidth = (await panel('output').boundingBox()).width;
  await page.getByRole('separator',{name:'Resize right dock',exact:true}).press('ArrowLeft');
  assert.equal((await panel('output').boundingBox()).width,sharedWidth+16);
  assert.equal((await panel('style').boundingBox()).width,sharedWidth+16);
  await dragStart();
  await page.keyboard.press('Escape'); await page.mouse.up();
  assert.equal(await panel('style').getAttribute('data-dock'),'right');
  assert.equal(await page.locator('.dock-guide').count(),0);
  await panel('style').getByRole('button',{name:'Arrange Mapping & style'}).click();
  await page.getByRole('button',{name:'Attach left'}).click();
  const figure = panel('output');
  const [download] = await Promise.all([page.waitForEvent('download'),figure.getByRole('button',{name:'Export',exact:true}).click()]);
  const png = await readFile(await download.path());
  assert.equal(await figure.locator('.figure-size-status').textContent(),[png.readUInt32BE(16),png.readUInt32BE(20)].join('×'));
  await page.locator('#save').click();
  await page.getByRole('status').filter({hasText:'Saved workspace'}).waitFor();
  await page.reload(); await page.waitForSelector('body[data-ready]');
  assert.ok(await page.locator('#left [data-key=style]').isVisible());
  assert.ok(await page.locator('#right [data-key=output]').isVisible());
  await page.setViewportSize({width:390,height:844});
  await tool('Workspace'); await tab('workspace','Overview');
  const mobileSheet = await panel('workspace').boundingBox();
  const canvas = await page.locator('#canvas-area').boundingBox();
  assert.ok(canvas.y + canvas.height <= mobileSheet.y + 1);
  await panel('workspace').getByRole('button',{name:/Change sheet height/}).click();
  assert.equal(await page.locator('body').getAttribute('data-sheet'),'tall');
  assert.equal(await page.locator('.module:visible').count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
  await checkCanvasTools();
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ renderer: status.renderer, nodes: status.nodeCount, edges: status.edgeCount }));
} finally {
  await browser.close();
}
