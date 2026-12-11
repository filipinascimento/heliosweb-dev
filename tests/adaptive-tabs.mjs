// Usage: ENGINE=webkit node tests/adaptive-tabs.mjs <site origin> <Helios Web checkout>
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const [origin, checkout] = process.argv.slice(2);
const engine = process.env.ENGINE ?? 'chromium';
const playwright = createRequire(resolve(checkout, 'package.json'))('playwright');
const browser = await playwright[engine].launch(engine === 'chromium'
  ? { args: ['--enable-unsafe-swiftshader'],channel:process.env.CHROME_CHANNEL } : {});
try {
  const page = await browser.newPage({ viewport: { width: 1800, height: 1000 } });
  await page.goto(new URL('/concepts/workspace/studio/?renderer=webgl', origin).href);
  await page.locator('body[data-ready]').waitFor();
  const rail = page.locator('#nav');
  await rail.getByRole('button', {name:'Inspect & select'}).click();
  const inspector = page.locator('.module[data-key=explore]');
  await inspector.evaluate(el => { el.style.width = '322px'; });
  const inspectorList = inspector.locator('[role=tablist][data-icons-only]');
  await inspectorList.waitFor();
  async function assertFullStrip(strip) {
    const result = await strip.evaluate(list => {
      const css = getComputedStyle(list);
      const tabs = [...list.querySelectorAll('[role=tab]')];
      const widths = tabs.map(el => el.getBoundingClientRect().width);
      const content = list.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
      return { widths, glyph:tabs[0].querySelector('svg').getBoundingClientRect().width,
        excess:content - widths.reduce((sum,w)=>sum+w,0) - parseFloat(css.columnGap)*(widths.length-1) };
    });
    assert.ok(Math.max(...result.widths) - Math.min(...result.widths) < 1);
    assert.ok(Math.abs(result.excess) < 1);
    assert.equal(result.glyph,18);
  }
  await assertFullStrip(inspectorList);
  assert.equal(await inspector.locator('.module-head').getAttribute('data-tab-layout'),'stacked');
  await rail.getByRole('button', {name:'Mapping & style'}).click();
  const panel = page.locator('.module[data-key=style]');
  const list = panel.getByRole('tablist');
  const tabs = list.getByRole('tab');
  const labels = await tabs.evaluateAll(elements => elements.map(e => e.getAttribute('aria-label')));
  assert.deepEqual(labels,['Nodes','Edges','Labels','Density','Legends']);
  // Exercise both directions against the same elements with the dock still open.
  async function resize(width, layout, compact) {
    await panel.evaluate((p,w) => { p.style.width = w+'px'; }, width);
    await page.waitForFunction(({width,layout,compact}) => {
      const p=document.querySelector('.module[data-key=style]'), h=p.querySelector('.module-head'), t=h.querySelector('[role=tablist]');
      return Math.abs(p.clientWidth-width)<5 && h.scrollWidth<=h.clientWidth+1 && t.scrollWidth<=t.clientWidth+1
        && (layout == null || h.dataset.tabLayout===layout)
        && (compact == null || t.hasAttribute('data-icons-only')===compact);
    },{width,layout,compact});
    const bounds = await panel.evaluate(p=>{
      const rect=el=>el.getBoundingClientRect().toJSON();
      return Object.fromEntries(Object.entries({head:p.querySelector('.module-head'),title:p.querySelector('h1'),
        tabs:p.querySelector('.tabs'),actions:p.querySelector('.panel-actions'),content:p.querySelector('.module-content')}).map(([k,v])=>[k,rect(v)]));
    });
    const {head,title,tabs:strip,actions,content}=bounds;
    assert.ok(strip.left>=head.left && actions.right<=head.right && strip.right<=head.right, JSON.stringify(bounds));
    assert.ok(strip.bottom<=content.top+1 && actions.bottom<=content.top+1,JSON.stringify(bounds));
    const actualLayout = await panel.locator('.module-head').getAttribute('data-tab-layout');
    assert.ok(['inline','stacked'].includes(actualLayout));
    if(actualLayout==='inline') assert.ok(title.right<=strip.left && strip.right<=actions.left && strip.top<actions.bottom,JSON.stringify(bounds));
    else assert.ok(strip.top>=title.bottom && strip.top>=actions.bottom,JSON.stringify(bounds));
    assert.ok(await list.evaluate(el => el.scrollWidth <= el.clientWidth+1));
    const iconsOnly = await list.evaluate(el => el.hasAttribute('data-icons-only'));
    assert.equal(await tabs.nth(0).locator('span').isVisible(), !iconsOnly);
    assert.ok(await panel.getByRole('heading',{name:'Mapping & style',exact:true}).isVisible());
  }
  await resize(710,'stacked',false);
  await resize(390,'stacked',null);
  await resize(322,'stacked',null);
  await resize(240,'stacked',true);
  await resize(255,'stacked',true);
  const edges = list.getByRole('tab',{name:'Edges'});
  await edges.hover();
  assert.equal(await page.getByRole('tooltip').innerText(),'Edges');
  await page.mouse.move(1,1);
  await tabs.first().focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await edges.getAttribute('aria-selected'),'true');
  assert.equal(await page.getByRole('tooltip').innerText(),'Edges');
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('tooltip').count(),0);
  await page.keyboard.press('End');
  assert.equal(await list.getByRole('tab',{name:'Legends'}).getAttribute('tabindex'),'0');
  await page.keyboard.press('Home');
  await resize(710,'stacked',false);
  assert.equal(await page.getByRole('tooltip').count(),0);
  // The same header follows the panel onto a wide horizontal dock.
  await panel.getByRole('button',{name:'Arrange Mapping & style'}).click();
  await page.getByRole('button',{name:'Attach below graph',exact:true}).click();
  await page.waitForFunction(()=>{
    const h=document.querySelector('#bottom .module[data-key=style] .module-head');
    return h?.dataset.tabLayout==='inline' && !h.querySelector('.tabs').hasAttribute('data-icons-only');
  });
  await panel.getByRole('button',{name:'Arrange Mapping & style'}).click();
  await page.getByRole('button',{name:'Attach right',exact:true}).click();
  await page.waitForFunction(() => document.querySelector('#right .module[data-key=style] .module-head')?.dataset.tabLayout === 'stacked');
  await panel.getByRole('button',{name:'Arrange Mapping & style'}).click();
  await page.getByRole('button',{name:'Float on canvas',exact:true}).click();
  await resize(590,'stacked',false);
  // A host can provide long names and omit tab icons. Text-only tabs retain their labels.
  await page.evaluate(async() => {
    const {registerPanel} = await import('./panel-registry.js');
    registerPanel({id:'adaptive-example',name:'Coverage by community',group:'Analysis',
      tabs:{nodes:'Nodes',example:'Parameter estimates'},render({body,ui}){
        body.append(ui.more('Parameters',ui.more('Range',ui.row('Minimum',ui.number('example.low',0)))));
      }});
  });
  const custom = rail.getByRole('button',{name:'Coverage by community'});
  await custom.click();
  const named = page.getByRole('tab',{name:'Parameter estimates'});
  assert.ok(await named.isVisible());
  const extension=page.locator('.module[data-key=adaptive-example]');
  const disclosure=extension.locator('summary',{hasText:'Parameters'});
  const disclosureBox = await disclosure.boundingBox();
  assert.equal(await disclosure.evaluate(summary=>getComputedStyle(summary).listStyleType),'none');
  await disclosure.focus();
  await page.keyboard.press('Enter');
  const nested=extension.locator('summary',{hasText:'Range'});
  assert.ok(await nested.isVisible());
  const openBox=await disclosure.boundingBox();
  assert.equal(openBox.x,disclosureBox.x);
  const nestedBox=await nested.boundingBox();
  assert.ok(nestedBox.x >= openBox.x + 6, 'Nested heading is inset under its parent');
  await nested.click();
  assert.ok(await extension.getByRole('spinbutton',{name:'Minimum'}).isVisible());
  const caption=extension.locator('.control-row > span').filter({hasText:/^Minimum$/});
  assert.ok((await caption.boundingBox()).x >= nestedBox.x + 6, 'Nested controls have a second inset');
  assert.equal(await caption.evaluate(el=>getComputedStyle(el).textAlign),'end');
  await disclosure.click();
  assert.ok(await disclosure.evaluate(summary=>!summary.parentElement.open
    && summary.parentElement.getBoundingClientRect().height<=summary.getBoundingClientRect().height+1));
  async function checkRail() {
    const clipping = await rail.getByRole('button').evaluateAll(items => items.flatMap(b => {
      const label = [...b.querySelectorAll('span')].find(s => s.getBoundingClientRect().width);
      if (!label) return [b.getAttribute('aria-label')];
      const box = b.getBoundingClientRect(),range = document.createRange();
      range.selectNodeContents(label);
      return [...range.getClientRects()].some(r => r.left < box.left-0.6 || r.right > box.right+0.6 ||
        r.top < box.top-0.6 || r.bottom > box.bottom+0.6) ? [b.textContent] : [];
    }));
    assert.deepEqual(clipping,[]);
  }
  await checkRail();
  await page.setViewportSize({width:390,height:844});
  await checkRail();
  await rail.getByRole('button',{name:'Mapping & style'}).click();
  // Narrower phone. The whole toolbar remains reachable by touch.
  await page.setViewportSize({width:320,height:650});
  await list.locator(':scope[data-icons-only]').waitFor();
  await assertFullStrip(list);
  const head=await panel.locator('.module-head').boundingBox();
  const tabBox=await list.boundingBox();
  assert.ok(tabBox.y+tabBox.height<=head.y+head.height+1);
  const box = await edges.boundingBox();
  assert.ok(box.width >= 44 && box.height >= 44);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  console.log(engine + ': tab fit, accessible navigation, captions, rail labels and phone targets passed.');
} finally { await browser.close(); }
