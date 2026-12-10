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
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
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
  await rail.getByRole('button', {name:'Mapping & style'}).click();
  const panel = page.locator('.module[data-key=style]');
  const list = panel.getByRole('tablist');
  const tabs = list.getByRole('tab');
  const labels = await tabs.evaluateAll(elements => elements.map(e => e.getAttribute('aria-label')));
  assert.deepEqual(labels,['Nodes','Edges','Labels','Density','Legends']);
  // Exercise both directions against the same elements with the dock still open.
  async function resize(width, compact) {
    await panel.evaluate((p,w) => { p.style.width = w+'px'; }, width);
    await page.waitForFunction(({width, compact}) => {
      const t = document.querySelector('.module[data-key=style] [role=tablist]');
      return Math.abs(t.clientWidth-width) < 5 && t.hasAttribute('data-icons-only') === compact;
    },{width,compact},{timeout:4000}).catch(async e => {
      throw new Error('Expected width ' + width + ', compact=' + compact + '; measured ' +
        JSON.stringify(await list.evaluate(t=>[t.clientWidth,t.scrollWidth,t.hasAttribute('data-icons-only')])) + ' (' + e.message + ')');
    });
    assert.ok(await list.evaluate(el => el.scrollWidth <= el.clientWidth));
    assert.equal(await tabs.nth(0).locator('span').isVisible(),!compact);
  }
  await resize(500,false);
  const natural = await tabs.evaluateAll(elements => {
    const list = elements[0].parentElement;
    const css = getComputedStyle(list);
    const measured = elements.reduce((sum,el) => sum + el.getBoundingClientRect().width,0);
    return Math.ceil(measured + parseFloat(css.columnGap)*(elements.length-1)
      + parseFloat(css.paddingLeft) + parseFloat(css.paddingRight)) + 2;
  });
  await resize(natural+3,false);
  await resize(natural-6,true);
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
  await resize(500,false);
  assert.equal(await page.getByRole('tooltip').count(),0);
  // A host can provide long names and omit tab icons. Text-only tabs retain their labels.
  await page.evaluate(async() => {
    const {registerPanel} = await import('./panel-registry.js');
    registerPanel({id:'adaptive-example',name:'Coverage by community',group:'Analysis',
      tabs:{nodes:'Nodes',example:'Parameter estimates'},render(){}});
  });
  const custom = rail.getByRole('button',{name:'Coverage by community'});
  await custom.click();
  const named = page.getByRole('tab',{name:'Parameter estimates'});
  assert.ok(await named.isVisible());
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
  const box = await edges.boundingBox();
  assert.ok(box.width >= 44 && box.height >= 44);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  console.log(engine + ': tab fit, accessible navigation, captions, rail labels and phone targets passed.');
} finally { await browser.close(); }
