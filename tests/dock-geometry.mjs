// Inspect the actual boxes, including the canvas, after docking and after a reload.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const [origin, checkout] = process.argv.slice(2);
const engines = createRequire(resolve(checkout, 'package.json'))('playwright');
const engine = process.env.ENGINE || 'chromium';
const browser = await engines[engine].launch(engine === 'chromium' ? {args:['--enable-unsafe-swiftshader']} : {});
try {
  const page = await browser.newPage({viewport:{width:1300,height:815}});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const open = async (suffix = '') => {
    await page.goto(new URL('/concepts/workspace/studio/?renderer=webgl' + suffix, origin).href);
    await page.waitForSelector('body[data-ready]');
  };
  await open('&panelSurface=glass');
  const panel = key => page.locator('.module[data-key="' + key + '"]');
  const selectDock = async (key, name) => {
    await panel(key).locator('.place').click();
    await page.getByRole('button', {name,exact:true}).click();
  };
  await page.locator('#arrangements').click();
  await page.getByRole('button', {name:/Inspect data/}).click();

  const graph = page.locator('#canvas-area'), table = panel('data');
  const geometry = async () => {
    const [g,d,r] = await Promise.all([graph.boundingBox(),table.boundingBox(),panel('explore').boundingBox()]);
    assert.equal(d.x,g.x);
    assert.equal(d.width,g.width);
    assert.equal(d.y,g.y+g.height);
    assert.ok(Math.abs(d.y+d.height-815) < 0.05);
    assert.equal(r.x+r.width,1300);
    assert.equal(r.y,0);
    assert.ok(r.y+r.height <= d.y);
    assert.equal(await table.evaluate(n=>getComputedStyle(n).borderTopLeftRadius),'0px');
    return d.height;
  };
  const before = await geometry();
  const handle = table.getByRole('separator', {name:'Resize dock'});
  assert.equal(await handle.getAttribute('aria-orientation'),'horizontal');
  await handle.press('ArrowDown');
  assert.equal(await geometry(),Math.round(before)-16);
  await table.getByRole('tab',{name:'Attributes'}).click();
  assert.equal(await geometry(),Math.round(before)-16);
  await page.locator('#save').click();
  await page.waitForSelector('#save[data-state=saved]');
  await page.reload();
  await page.waitForSelector('body[data-ready]');
  assert.equal(await geometry(),Math.round(before)-16);

  // Drag the full-width panel away by its title and dock it back at the window edge.
  const title = await table.locator('h1').boundingBox();
  await page.mouse.move(title.x+10,title.y+8);
  await page.mouse.down();
  await page.mouse.move(620,320,{steps:5});
  assert.equal(await table.getAttribute('data-dock'),'float');
  await page.mouse.move(620,810,{steps:5});
  const preview = await page.locator('.dock-preview[data-shape=panel]').boundingBox();
  const surface = await graph.boundingBox();
  assert.equal(preview.x,surface.x);
  assert.equal(preview.width,surface.width);
  await page.mouse.up();
  assert.equal(await geometry(),Math.round(before)-16);

  // Dropping another panel into the bottom row shares the full available width.
  await selectDock('explore','Attach below graph');
  const [first,last,g] = await Promise.all([table.boundingBox(),panel('explore').boundingBox(),graph.boundingBox()]);
  assert.equal(first.x,g.x);
  assert.equal(first.x+first.width,last.x);
  assert.equal(last.x+last.width,g.x+g.width);
  assert.equal(first.height,last.height);
  await selectDock('explore','Attach right');
  await page.locator('#nav [data-panel=scene]').click();
  const scene = panel('scene');
  const stacked = await scene.boundingBox(), top = await panel('explore').boundingBox();
  assert.equal(stacked.y,top.y+top.height);
  assert.equal(stacked.x,top.x);
  if (process.env.REVIEW_DIR) await page.screenshot({path:resolve(process.env.REVIEW_DIR,'docked-'+engine+'.png')});
  await selectDock('scene','Float on canvas');
  assert.notEqual(await scene.evaluate(n=>getComputedStyle(n).borderRadius),'0px');
  assert.ok(await scene.evaluate(n=>getComputedStyle(n).backdropFilter.includes('blur')));
  await page.locator('#arrangements').click();
  await page.getByRole('switch',{name:'Blur panel backgrounds'}).uncheck();
  await page.keyboard.press('Escape');
  assert.equal(await scene.evaluate(n=>getComputedStyle(n).backdropFilter),'none');
  await open();
  assert.equal(await page.locator('#studio').getAttribute('data-panel-surface'),'solid');
  await open('&panelSurface=glass');
  assert.equal(await page.locator('#studio').getAttribute('data-panel-surface'),'glass');
  assert.deepEqual(errors,[]);
  console.log(engine + ': flush side and bottom docks, shared row, resize, restore and panel surfaces passed');
} finally {
  await browser.close();
}
