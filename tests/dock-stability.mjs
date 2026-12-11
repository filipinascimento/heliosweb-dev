// Exercise native scrollports, hit testing and the composited renderer, including
// when a side panel is shorter than the neighbouring dock's row.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
const [origin, checkout] = process.argv.slice(2);
const engine = process.env.ENGINE || 'chromium';
const playwright = createRequire(resolve(checkout,'package.json'))('playwright');
const browser = await playwright[engine].launch(engine === 'chromium' ? {args:['--enable-unsafe-swiftshader']} : {});
try {
  const page = await browser.newPage({viewport:{width:1300,height:880}});
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(12000);
  await page.goto(new URL('/concepts/workspace/studio/?renderer=webgl&panelSurface=glass',origin).href);
  await page.locator('body[data-ready]').waitFor();
  const panel = key => page.locator('.module[data-key="'+key+'"]');
  const nav = key => page.locator('#nav [data-panel="'+key+'"]').click();
  const place = async (key,where) => {
    await panel(key).locator('.place').click();
    await page.getByRole('button',{name:'Attach '+where,exact:true}).click();
  };
  const settled = () => page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const bounds = selector => page.locator(selector).boundingBox();
  const tab = async (key,name) => {
    await panel(key).getByRole('tab',{name,exact:true}).click();
    await settled();
  };
  await page.evaluate(async()=>{
    const {registerPanel}=await import('./panel-registry.js');
    registerPanel({id:'glass-test',name:'Surface probe',group:'Test',render:({helios})=>{window.testGraph=helios;}});
  });
  await nav('glass-test');
  await panel('glass-test').getByRole('button',{name:'Close Surface probe'}).click();
  await nav('explore');
  await place('explore','right');
  await nav('scene');
  await place('scene','below graph');
  await tab('explore','Interaction styles');
  const inspector = panel('explore');
  const naturalHeight = (await inspector.boundingBox()).height;
  await page.setViewportSize({width:1220,height:550});
  await settled();
  const bottom = await bounds('#bottom');
  const compact = await inspector.boundingBox();
  assert.equal(bottom.x + bottom.width,1220);
  assert.ok(Math.abs(bottom.y + bottom.height - 550) < 1,'Bottom panel meets the window edge');
  // The panel keeps its full height above the priority row, and its column scrolls there.
  assert.ok(Math.abs(compact.height - naturalHeight) < 1,'Inspector keeps the height it needs');
  const dock = page.locator('#right');
  const frame = await dock.boundingBox();
  assert.ok(Math.abs(frame.y + frame.height - bottom.y) < 1,'The column ends at the priority row');
  const controls = inspector.locator('.module-content');
  assert.equal(await controls.evaluate(node => node.scrollHeight - node.clientHeight),0,'The panel does not scroll on its own');
  const reach = await dock.evaluate(node => node.scrollHeight - node.clientHeight);
  assert.ok(Math.abs(reach - (naturalHeight - frame.height)) < 1,'The column scrolls by what does not fit');
  await controls.hover();
  await page.mouse.wheel(0,reach + 200);
  await page.waitForFunction(reach => document.getElementById('right').scrollTop >= reach - 1,reach);
  const lastControl = await controls.locator('input:visible, button:visible, select:visible').last().boundingBox();
  assert.ok(lastControl.y + lastControl.height <= bottom.y,'The last control is reached above the row');
  assert.ok(Math.abs((await inspector.boundingBox()).y - (compact.y - reach)) < 1,'The header moves with the column');
  assert.equal(await page.evaluate(() => window.scrollY),0);
  await dock.evaluate(node => { node.scrollTop = 0; });
  await page.setViewportSize({width:1300,height:880});
  await settled();
  assert.equal((await inspector.boundingBox()).height,naturalHeight);
  await tab('explore','Inspector');
  await panel('scene').getByRole('button',{name:'Close Scene & effects'}).click();
  await nav('data');
  await place('data','below graph');
  await settled();
  const row = await bounds('#bottom'), graph = await bounds('#graph canvas');
  for (const name of ['Nodes','Attributes','Network']) {
    await tab('data',name);
    assert.deepEqual(await bounds('#bottom'),row,'default row dimensions on '+name);
    assert.deepEqual(await bounds('#graph canvas'),graph,'camera viewport on '+name);
  }
  await page.getByRole('button',{name:'Give bottom row priority over right dock'}).click();
  await settled();
  const end = await bounds('#bottom');
  assert.equal(end.x+end.width,1300,'The bottom row uses a vacant corner even with side priority');
  assert.equal(await page.evaluate(y=>!!document.elementFromPoint(1260,y)?.closest('#bottom'),end.y+8),true);

  await nav('scene');
  await place('scene','right');
  await settled();
  const headers = () => page.locator('#right > .module > .module-head').evaluateAll(
    items=>items.map(item=>item.getBoundingClientRect().top));
  const initial = await headers();
  await tab('explore','Interaction styles');
  const expanded = await headers();
  assert.equal(expanded[0], initial[0]);
  assert.ok(expanded[1] > initial[1]+40,'The upper panel grows when switching to a longer tab');
  await tab('explore','Inspector');
  assert.deepEqual(await headers(),initial);
  await tab('scene','Rendering');
  await tab('explore','Interaction styles');
  await page.setViewportSize({width:1300,height:540});
  await settled();
  // Stacked panels keep the height they need in a short window, and their column scrolls as
  // one. No panel scrolls on its own.
  const column = page.locator('#right');
  const scrolled = () => column.evaluate(node=>node.scrollTop);
  for (const key of ['explore','scene'])
    assert.equal(await panel(key).locator('.module-content').evaluate(n=>n.scrollHeight-n.clientHeight),0,key+' shows all of its content');
  assert.ok(await column.evaluate(node=>node.scrollHeight-node.clientHeight)>100);
  const anchors = await headers();
  const more = hint => page.locator('.column-hints .scroll-hint[data-edge='+hint+']:not([hidden])');
  await more('down').waitFor();
  assert.equal(await more('up').count(),0);
  await panel('explore').locator('.module-content').hover();
  await page.mouse.wheel(0,120);
  await page.waitForFunction(()=>document.getElementById('right').scrollTop>0);
  await settled();
  const moved = await scrolled();
  for (const [index,top] of (await headers()).entries())
    assert.ok(Math.abs(top-(anchors[index]-moved))<1,'Both panels move together');
  assert.equal(await page.evaluate(()=>window.scrollY),0);
  await more('up').waitFor();
  // The hint below pages the column. Choosing a panel in the navigation brings it back.
  await more('down').locator('span').click();
  await page.waitForFunction(from=>document.getElementById('right').scrollTop>from+40,moved);
  // The hint scrolls smoothly. Wait until the column rests.
  await page.evaluate(()=>new Promise(done=>{
    const node=document.getElementById('right');
    let last=-1, still=0;
    const tick=()=>{ still=node.scrollTop===last?still+1:0; last=node.scrollTop; still>8?done():requestAnimationFrame(tick); };
    tick();
  }));
  await nav('explore');
  await page.waitForFunction(()=>document.getElementById('right').scrollTop===0);
  for (const [index,top] of (await headers()).entries()) assert.ok(Math.abs(top-anchors[index])<1);

  // A real change to the graph's clear color must reach the composited pixel
  // under each glass surface. Computed blur alone won't detect an opaque ancestor.
  const pixel = async (x,y) => {
    const png = await page.screenshot({clip:{x:Math.round(x),y:Math.round(y),width:1,height:1}});
    return page.evaluate(async encoded=>{
      const img = new Image();
      img.src = 'data:image/png;base64,'+encoded;
      await img.decode();
      const c=document.createElement('canvas').getContext('2d');
      c.drawImage(img,0,0);
      return [...c.getImageData(0,0,1,1).data].slice(0,3);
    },png.toString('base64'));
  };
  const through = async (selector,solid=false) => {
    const b=await bounds(selector);
    const x=b.x+5, y=b.y+Math.min(22,b.height/2);
    const colors=[];
    for (const value of ['#ff0000','#0000ff']) {
      await page.evaluate(value=>testGraph.background(value) && undefined,value);
      await settled();
      colors.push(await pixel(x,y));
    }
    const [red,blue]=colors;
    if (solid) assert.deepEqual(red,blue,'solid '+selector);
    else assert.ok(red[0]>blue[0]+3 && blue[2]>red[2]+3,selector+': '+JSON.stringify(colors));
  };
  await through('#library');
  await through('#right > .module:first-child');
  await page.locator('#document').click();
  await through('#workspace-drawer');
  await page.keyboard.press('Escape');
  await page.locator('.canvas-tool-corner').click();
  await through('.helios-links');
  await page.keyboard.press('Escape');
  await page.locator('#arrangements').click();
  await through('#dialog');
  await page.getByRole('switch',{name:'Blur panel backgrounds'}).uncheck();
  await through('#dialog',true);
  await page.keyboard.press('Escape');
  await through('#library',true);
  await page.evaluate(async()=>(await import('./panel-surface.js')).configurePanelSurface({mode:'glass'}) && undefined);
  // Above the graph, a minimal extension can be shorter than the row. The
  // space below that extension must reach the same render canvas too.
  for (const key of ['scene','explore'])
    await panel(key).locator('.module-head button[aria-label^="Close "]').click();
  await nav('glass-test');
  await place('glass-test','right');
  await place('data','above graph');
  await tab('data','Nodes');
  await page.getByRole('button',{name:'Give top row priority over right dock'}).click();
  await settled();
  const upper=await bounds('#top'), narrow=await bounds('#right');
  assert.ok(narrow.y+narrow.height+4<upper.y+upper.height);
  assert.ok(await page.evaluate(y=>!!document.elementFromPoint(1260,y)?.closest('#graph'),upper.y+upper.height-2));
  await panel('glass-test').getByRole('button',{name:'Close Surface probe'}).click();

  for (const [width,height] of [[844,390],[390,844]]) {
    await page.setViewportSize({width,height});
    await nav('scene');
    await settled();
    assert.deepEqual(await bounds('#graph canvas'),{x:0,y:0,width,height});
    await through('#library');
    await through('.module.focus');
    const frame=await bounds('#canvas-area');
    const x=Math.floor(frame.x+frame.width*.45), y=Math.floor(frame.y+frame.height*.58);
    assert.ok(await page.evaluate(([x,y])=>!!document.elementFromPoint(x,y)?.closest('#graph'),[x,y]));
    const zoom=await page.evaluate(()=>testGraph.cameraPose().zoom);
    await page.mouse.move(x,y);
    await page.mouse.wheel(0,-140);
    await page.waitForFunction(v=>testGraph.cameraPose().zoom!==v,zoom);
  }
  assert.deepEqual(errors,[]);
  console.log(engine+': stable row tabs, stack anchors, corner hit, contained scrolling, real canvas behind panels, menus and rail; phone zoom passed');
} finally {
  await browser.close();
}
