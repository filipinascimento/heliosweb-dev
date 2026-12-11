// Usage: ENGINE=webkit node tests/horizontal-panels.mjs <site origin> <Helios Web checkout>
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const [origin, checkout] = process.argv.slice(2);
const engine = process.env.ENGINE ?? 'chromium';
const engines = createRequire(resolve(checkout, 'package.json'))('playwright');
const browser = await engines[engine].launch(engine === 'chromium' ? {args:['--enable-unsafe-swiftshader']} : {});
try {
  const page = await browser.newPage({viewport:{width:1366,height:900}});
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(8000);
  await page.goto(new URL('/concepts/workspace/studio/?renderer=webgl',origin).href);
  await page.locator('body[data-ready]').waitFor();
  async function open(key, label) {
    await page.locator('#nav').getByRole('button',{name:label,exact:true}).click();
    return page.locator('.module[data-key='+key+']');
  }
  async function place(panel, target) {
    await panel.locator('.place').click();
    await page.getByRole('button',{name:target,exact:true}).click();
  }
  async function close(panel) { await panel.getByRole('button',{name:/^Close /}).click(); }
  async function columns(...items) {
    // Docking and resizing schedule the column assignment on a rendering frame.
    // Read all the boxes in one pass once the sections occupy their columns.
    const handles = await Promise.all(items.map(item => item.elementHandle()));
    try {
      await page.waitForFunction(elements => {
        const bounds = elements.map(el => el.getBoundingClientRect());
        return bounds.every((box,i) => box.width > 0 && Math.abs(box.top-bounds[0].top) <= 10
          && (i === 0 || box.left >= bounds[i-1].right-1));
      },handles,{timeout:8000});
    } finally {
      await Promise.all(handles.map(handle => handle.dispose()));
    }
  }
  const scene = await open('scene','Scene & effects');
  await place(scene,'Attach below graph');
  const groups = scene.locator('.toolbody > section');
  const [canvas,shading,shadows] = [groups.nth(0),groups.nth(1),groups.nth(2)];
  await columns(canvas,shading,shadows);
  await scene.getByRole('switch',{name:'Enable shading'}).check();
  await columns(canvas,shading,shadows);
  async function scrollColumn(group, siblings) {
    const lane = await group.evaluateHandle(item => item.assignedSlot.parentElement);
    const point = await lane.boundingBox();
    const still = await Promise.all(siblings.map(item => item.boundingBox()));
    const outer = scene.locator('.module-content');
    const reveal = await outer.evaluate(el => el.scrollTop);
    const before = await lane.evaluate(el => el.scrollTop);
    await page.mouse.move(point.x + 12, point.y + point.height / 2);
    await page.mouse.wheel(0, 340);
    await page.waitForFunction(({el,before}) => el.scrollTop > before, {el:lane,before});
    assert.deepEqual(await Promise.all(siblings.map(item => item.boundingBox())), still);
    assert.equal(await outer.evaluate(el => el.scrollTop), reveal);
    await lane.dispose();
  }
  await scrollColumn(shading,[canvas,shadows]);
  await scene.getByRole('switch',{name:'Enable ambient occlusion'}).check();
  await shadows.locator('summary').click();
  await scrollColumn(shadows,[canvas,shading]);
  const dividers = await groups.evaluateAll(items => items.map(item => {
    const css = getComputedStyle(item.assignedSlot.parentElement);
    return [css.borderInlineStartWidth, css.overscrollBehaviorY];
  }));
  assert.deepEqual(dividers,[['0px','contain'],['1px','contain'],['1px','contain']]);
  // Three sections wrap into two scrollports when the row contracts.
  await page.setViewportSize({width:850,height:850});
  await page.waitForFunction(() => {
    const groups = document.querySelectorAll('.module[data-key=scene] .toolbody > section');
    return groups[0].assignedSlot === groups[2].assignedSlot
      && groups[1].assignedSlot !== groups[0].assignedSlot;
  });
  await page.setViewportSize({width:1366,height:900});
  await place(scene,'Attach above graph');
  await columns(canvas,shading,shadows);
  await shading.getByRole('button',{name:'Open Shading as a separate panel'}).click();
  const detached = page.locator('.module[data-key=shading]');
  await place(detached,'Attach below graph');
  await columns(detached.locator('.effect-settings > div'),detached.locator('.effect-settings > details'));
  await close(detached);
  await place(scene,'Attach below graph');
  await scene.getByRole('tab',{name:'Rendering'}).click();
  await columns(canvas,shading);
  // Two panels in the same dock may independently cross the column threshold.
  const data = await open('data','Network data');
  await place(data,'Attach below graph');
  await page.setViewportSize({width:960,height:800});
  await page.waitForFunction(() => !document.querySelector('.module[data-key=scene] .toolbody').hasAttribute('data-columns'));
  const first = await canvas.boundingBox(), second = await shading.boundingBox();
  assert.ok(second.y >= first.y+first.height-1 && Math.abs(first.x-second.x)<1);
  await page.setViewportSize({width:1366,height:900});
  await close(scene);
  for (const name of ['Nodes','Edges']) {
    await data.getByRole('tab',{name}).click();
    const bounds = await data.locator('.sheet-viewport').boundingBox();
    const available = await data.locator('.toolbody').boundingBox();
    assert.ok(bounds.width >= available.width-3, name+ ' table should fill the panel');
  }
  await close(data);
  const mapping = await open('style','Mapping & style');
  await place(mapping,'Attach below graph');
  const board = mapping.locator('studio-map-board');
  await columns(board,mapping.locator('.mapping-editor > .control-group'),mapping.locator('.toolbody > .control-group'));
  await mapping.getByRole('tab',{name:'Density'}).click();
  await mapping.getByRole('switch',{name:'Show density'}).check();
  const density = mapping.locator('#style-density-show-settings');
  await columns(density.locator(':scope > section').first(),density.locator(':scope > section').nth(1));
  await close(mapping);
  const motion = await open('motion','Layout');
  await place(motion,'Attach below graph');
  await motion.getByRole('button',{name:'Run force layout'}).click();
  const sections = motion.locator('.dock-sections').first().locator(':scope > *');
  await columns(sections.nth(0),sections.nth(1),sections.nth(2));
  assert.equal(await motion.getByRole('tab').count(),0,'Layout has one view and no tabs');
  await close(motion);
  // The camera is a view of the scene panel.
  const view = await open('scene','Scene & effects');
  await place(view,'Attach below graph');
  await view.getByRole('tab',{name:'Camera'}).click();
  const camera = view.locator('[data-section=camera] .dock-sections').locator(':scope > *');
  await columns(camera.nth(0),camera.nth(1),camera.nth(2));
  await close(view);
  const result=await open('output','Export');
  await place(result,'Attach below graph');
  await columns(result.locator('.toolbody > section'),result.locator('.figure-preview-column'),result.locator('.toolbody > div').last());
  await result.locator('.figure-preview-image[src]').waitFor();
  await result.getByRole('radio',{name:'SVG',exact:true}).click();
  const mode = result.getByRole('combobox',{name:'SVG content'});
  const warning = result.getByRole('img',{name:/Hybrid/});
  assert.deepEqual(await mode.locator('option').allTextContents(), ['Auto','Vector','Hybrid']);
  const checkWarningPosition = async () => {
    const select = await mode.boundingBox();
    const icon = await warning.boundingBox();
    assert.ok(icon && icon.x >= select.x + select.width && icon.x < select.x + select.width + 10);
    assert.ok(Math.abs((icon.y + icon.height/2) - (select.y + select.height/2)) < 1);
  };
  await checkWarningPosition();
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(() => !document.querySelector('.module[data-key=output] .toolbody').hasAttribute('data-columns'));
  const form = await result.locator('.toolbody > section').boundingBox();
  const preview=await result.locator('.figure-preview-column').boundingBox();
  assert.ok(preview.y >= form.y+form.height-1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
  await checkWarningPosition();
  await mode.selectOption('hybrid');
  assert.equal(await warning.count(),0);
  await result.getByRole('radio',{name:'PNG',exact:true}).click();
  assert.equal(await mode.isVisible(),false);
  assert.deepEqual(errors,[]);
  console.log(engine + ': wide sections, shared dock, advanced controls, full-width tables and phone layout passed.');
} finally { await browser.close(); }
