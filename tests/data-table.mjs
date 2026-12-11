// Run against a packaged Studio, e.g. node tests/data-table.mjs http://127.0.0.1:8719 ./helios-web
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const origin = process.argv[2] || 'http://127.0.0.1:8719';
const engines = createRequire(resolve(process.argv[3] || '../helios-web', 'package.json'))(
  'playwright',
);
const engine = process.env.ENGINE || 'chromium';
const browser = await engines[engine].launch(
  engine === 'chromium' ? { channel: process.env.CHROME_CHANNEL } : {},
);
const fixture = `<!doctype html><style>main{width:540px;}body{margin:0}</style>
<link rel="stylesheet" href="/concepts/workspace/studio/studio.css"><link rel="stylesheet" href="/concepts/workspace/studio/data-table.css">
<main></main><script type="module">
import Net,{AttributeType} from '/docs/assets/vendor/helios/helios-network.js';
import {mountDataTable} from '/concepts/workspace/studio/data-table.js';
const total=1000001, net=await Net.create({initialNodes:total,initialEdges:total-1});
const endpoints=new Uint32Array((total-1)*2);
for(let i=0;i<total-1;i++){endpoints[i*2]=i;endpoints[i*2+1]=i+1;}
net.addEdges(endpoints);
net.defineNodeAttribute('Name',AttributeType.String,1);
net.setNodeStringAttribute('Name',3,'Orchid');net.setNodeStringAttribute('Name',total-1,'Orchid');
net.removeNodes([14]);net.removeEdges([21]);
window.graph=net;
window.meter={ids:0,values:0};
for(const key of ['nodeIndices','edgeIndices']){
 const get=Object.getOwnPropertyDescriptor(Net.prototype,key).get;
 Object.defineProperty(net,key,{get(){return new Proxy(get.call(this),{get(target,prop){
   if(typeof prop==='string' && /^[0-9]+$/.test(prop)){meter.ids++;return target[prop];}
   throw Error('Unexpected bulk read '+String(prop));
 }})}});
}
const getBuffer=net.getNodeAttributeBuffer;
net.getNodeAttributeBuffer=function(...args){
 const buf=getBuffer.apply(this,args);
 if(buf.getString){const read=buf.getString;buf.getString=(id)=>{meter.values++;return read(id)};}
 return buf;
};
const selection={state:{selectedNodes:new Set(),selectedEdges:new Set()}};
const body=document.querySelector('main');
for(const scope of ['Nodes','Edges'])selection['select'+scope]=([id],{mode})=>{
 const ids=selection.state['selected'+scope];
 if(mode==='replace')ids.clear();if(mode==='remove')ids.delete(id);else ids.add(id);
 body.onSelection();
};
let life;
window.mount=tab=>{
 life?.abort();life=new AbortController();body.replaceChildren();
 mountDataTable(body,tab,{network:net,behavior:{selection}}, {signal:life.signal,
 inspect:()=>window.inspected=true,inspectField:(...key)=>window.field=key});
};
mount('nodes');document.body.dataset.ready=1;
</script>`;
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 720 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/__virtual_table_test', (route) =>
    route.fulfill({ body: fixture, contentType: 'text/html' }),
  );
  await page.goto(new URL('/__virtual_table_test', origin).href);
  await page.waitForSelector('body[data-ready]', { timeout: 90000 });
  const rows = page.locator('tbody tr[data-id]'),
    scroll = page.getByRole('region');
  const report = () => page.locator('.sheet-footer small').textContent();
  const settle = () =>
    page.evaluate(
      () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))),
    );
  async function jumpAndCheckHeaders(fraction) {
    const check = (viewport, fraction) => {
      if (fraction !== null) viewport.scrollTop = (viewport.scrollHeight - viewport.clientHeight) * fraction;
      const top = viewport.getBoundingClientRect().top + viewport.clientTop;
      return Array.from(viewport.querySelectorAll('thead th')).every(th => Math.abs(th.getBoundingClientRect().top - top) < 1);
    };
    // A native sticky heading must remain at the viewport edge even before the scheduled draw.
    assert.ok(await scroll.evaluate(check,fraction), 'header moved during scrollbar jump to '+fraction);
    await settle();
    assert.ok(await scroll.evaluate(check,null), 'header moved after rendering at '+fraction);
  }
  async function checkToolbar() {
    const [search,toggle] = await Promise.all([page.getByRole('searchbox'),page.getByLabel('Selected rows')].map(l=>l.boundingBox()));
    assert.ok(search.width>70 && search.width<=320 && search.x+search.width<=toggle.x);
    assert.ok(Math.abs(search.y+search.height/2 - toggle.y-toggle.height/2)<2);
  }
  await settle();
  await checkToolbar();
  assert.match(await report(), /^1–\d+ of 1000000$/);
  assert.ok((await rows.count()) < 30);
  assert.ok(await page.evaluate(() => meter.ids < 40 && meter.values < 40));
  await page.evaluate(() => {
    window.initialRows = new Set(document.querySelectorAll('tbody tr'));
    meter.ids = meter.values = 0;
  });
  await scroll.evaluate((e) => {
    e.scrollTop = 280;
  });
  await settle();
  assert.match(await report(), /^11–/);
  assert.ok(
    await page.evaluate(() => meter.ids > 0 && meter.ids < 15 && meter.values === meter.ids),
  );
  await page.evaluate(() => {
    meter.ids = meter.values = 0;
  });
  await jumpAndCheckHeaders(1);
  assert.match(await report(), /–1000000 of 1000000$/);
  assert.ok(await page.evaluate(() => meter.ids < 30 && meter.values === meter.ids));
  assert.ok(
    await page.evaluate(() =>
      [...document.querySelectorAll('tbody tr')].some((r) => initialRows.has(r)),
    ),
  );
  const last = await rows.last().getAttribute('data-id');
  assert.equal(await page.evaluate((id) => graph.hasNodeIndex(+id), last), true);
  assert.ok(
    await scroll.evaluate(
      (e) =>
        Math.abs(
          e.querySelector('th').getBoundingClientRect().top - e.getBoundingClientRect().top,
        ) < 2,
    ),
  );
  for (const fraction of [.4,.9,.1,0]) await jumpAndCheckHeaders(fraction);
  await page.getByRole('button', { name: 'Name', exact: true }).click();
  assert.deepEqual(await page.evaluate(() => field), ['node', 'Name']);
  await page.getByRole('searchbox').fill('orchid');
  await page.waitForFunction(
    () => document.querySelector('.sheet-footer small').textContent === '1–2 of 2',
  );
  assert.deepEqual((await rows.allTextContents()).map((s) => s.replace('Orchid', '')).sort(), [
    '1000000',
    '3',
  ]);
  await rows.first().click();
  await rows.last().click({ modifiers: ['Shift'] });
  assert.equal(await page.locator('tr.selected').count(), 2);
  await rows.last().dblclick();
  assert.equal(await page.evaluate(() => inspected), true);
  await page.getByLabel('Selected rows').check();
  await page.getByRole('searchbox').fill('');
  assert.equal(await rows.count(), 1);
  const old = await rows.first().getAttribute('data-id');
  await page.evaluate((id) => graph.removeNodes([+id]), old);
  await page.waitForFunction(
    () => document.querySelector('.sheet-footer small').textContent === 'No rows',
  );
  await page.evaluate(() => mount('edges'));
  await settle();
  assert.deepEqual(await rows.first().locator('td').allTextContents(), ['0', '0', '1']);
  for (const fraction of [.6,1,.5]) await jumpAndCheckHeaders(fraction);
  assert.ok((await rows.count()) < 30);
  await page.getByRole('searchbox').fill('21');
  assert.equal(await report(), 'No rows');
  await page.getByRole('searchbox').fill('22');
  assert.deepEqual(await rows.first().locator('td').allTextContents(), ['22', '22', '23']);
  await page.getByRole('searchbox').fill('');
  const before = await rows.count();
  await page.setViewportSize({ width: 390, height: 640 });
  await settle();
  assert.ok((await rows.count()) < before);
  await checkToolbar();
  assert.deepEqual(errors, []);
  console.log(
    engine +
      ': virtual node and edge tables passed for 1M rows, sparse edits, bounded reads, row reuse, selection, search, inspection, and resize',
  );
} finally {
  await browser.close();
}
