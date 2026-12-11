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
  const handle = page.getByRole('separator', {name:'Resize bottom dock',exact:true});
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
  await page.mouse.move(title.x+14,title.y+8,{steps:4});
  assert.equal(await page.evaluate(()=>getSelection().toString()),'');
  await page.mouse.move(620,320,{steps:5});
  assert.equal(await table.getAttribute('data-dock'),'float');
  await page.mouse.move(620,810,{steps:5});
  const preview = await page.locator('.dock-preview[data-shape=panel]').boundingBox();
  const surface = await graph.boundingBox();
  assert.equal(preview.x,surface.x);
  assert.equal(preview.width,surface.width);
  await page.mouse.up();
  assert.equal(await page.evaluate(()=>getSelection().toString()),'');
  assert.equal(await geometry(),Math.round(before)-16);

  // Dropping another panel into the bottom row shares the full available width.
  await selectDock('explore','Attach below graph');
  const [first,last,g] = await Promise.all([table.boundingBox(),panel('explore').boundingBox(),graph.boundingBox()]);
  assert.equal(first.x,g.x);
  assert.equal(first.x+first.width,last.x);
  assert.equal(last.x+last.width,g.x+g.width);
  assert.equal(first.height,last.height);
  assert.equal(await page.getByRole('separator',{name:'Resize bottom dock'}).count(),1);
  assert.equal(await table.getByRole('separator').count(),0);
  await selectDock('explore','Attach right');
  await page.locator('#nav [data-panel=scene]').click();
  const scene = panel('scene');
  const stacked = await scene.boundingBox(), top = await panel('explore').boundingBox();
  assert.equal(stacked.y,top.y+top.height);
  assert.equal(stacked.x,top.x);
  if (process.env.REVIEW_DIR) await page.screenshot({path:resolve(process.env.REVIEW_DIR,'docked-'+engine+'.png')});
  const grip = side => page.getByRole('separator',{name:'Resize '+side+' dock',exact:true});
  const right = grip('right');
  assert.equal(await right.count(),1);
  await page.waitForFunction(() => {
    const dock = document.querySelector('#right').getBoundingClientRect();
    const grip = document.querySelector('.dock-resizer[data-side=right]').getBoundingClientRect();
    return Math.abs(grip.height - dock.height) < 1 && Math.abs(grip.y - dock.y) < 1;
  });
  const b = await right.boundingBox();
  assert.ok(Math.abs(b.y - top.y)<1);
  const sidebar = await page.locator('#right').boundingBox();
  assert.ok(Math.abs(b.height - sidebar.height)<1, JSON.stringify({b,sidebar,stacked,top}));
  await right.press('ArrowLeft');
  assert.equal((await scene.boundingBox()).width,stacked.width+16);
  assert.equal((await panel('explore').boundingBox()).width,stacked.width+16);
  const from = await right.boundingBox(), startX=from.x+from.width/2, startY=from.y+from.height/2;
  await page.mouse.move(startX,startY);
  await page.mouse.down();
  await page.mouse.move(startX-31,startY,{steps:4});
  assert.equal((await scene.boundingBox()).width,stacked.width+47);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.equal((await scene.boundingBox()).width,stacked.width+16);
  await selectDock('scene','Attach left');
  await selectDock('explore','Attach left');
  await right.waitFor({state:'hidden'});
  assert.equal(await grip('left').count(),1);
  const leftWidth=(await scene.boundingBox()).width;
  await grip('left').press('Shift+ArrowRight');
  assert.equal((await scene.boundingBox()).width,leftWidth+1);
  assert.equal((await panel('explore').boundingBox()).width,leftWidth+1);
  await selectDock('scene','Attach above graph');
  await selectDock('explore','Attach above graph');
  await grip('top').waitFor();
  assert.equal(await grip('top').count(),1);
  await grip('left').waitFor({state:'hidden'});
  assert.equal(await grip('bottom').getAttribute('aria-valuemax'),String(Math.floor(815*.36)));
  const topHeight=(await scene.boundingBox()).height;
  await grip('top').press('ArrowUp');
  assert.equal((await panel('explore').boundingBox()).height,Math.max(96,Math.round(topHeight)-16));
  assert.equal((await scene.boundingBox()).height,(await panel('explore').boundingBox()).height);
  await selectDock('scene','Float on canvas');
  assert.notEqual(await scene.evaluate(n=>getComputedStyle(n).borderRadius),'0px');
  const material = () => scene.evaluate(n=>({ blur:getComputedStyle(n).backdropFilter, tint:getComputedStyle(n).backgroundColor }));
  assert.deepEqual(await material(),{blur:'blur(14px)',tint:'rgba(12, 14, 18, 0.72)'});
  await page.evaluate(async()=>{
    const {configurePanelSurface}=await import('./panel-surface.js');
    configurePanelSurface({mode:'glass',blurPx:8,opacity:.54});
  });
  assert.deepEqual(await material(),{blur:'blur(8px)',tint:'rgba(12, 14, 18, 0.54)'});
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
