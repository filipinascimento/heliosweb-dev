// Usage: node tests/scroll-hints.mjs <site origin> <Helios Web checkout>
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const [origin, webCheckout] = process.argv.slice(2);
if (!origin || !webCheckout) throw new Error('Pass the site origin and the Helios Web checkout.');
const engines = createRequire(resolve(webCheckout, 'package.json'))('playwright');
const engine = process.env.ENGINE ?? 'chromium';
const browser = await engines[engine].launch(
  engine === 'chromium' ? { channel: process.env.CHROME_CHANNEL, args: ['--enable-unsafe-swiftshader'] } : {},
);
const studio = new URL('/concepts/workspace/studio/?renderer=webgl&panelSurface=glass', origin).href;
const shown = '.scroll-hint:not([hidden])';

try {
  // A phone sheet: the content scrolls under a compact, blurred canvas toolbar.
  const phone = await browser.newContext({ viewport: { width: 390, height: 664 }, hasTouch: true, reducedMotion: 'reduce' });
  const page = await phone.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(studio);
  await page.getByRole('navigation', { name: 'Workspace tools' }).getByRole('button', { name: 'Mapping & style', exact: true }).click();
  const panel = page.locator('.module.focus');
  const content = panel.locator('.module-content');
  await panel.locator('.module-head[data-tab-layout]').waitFor();
  const scroll = () => content.evaluate((el) => ({ top: el.scrollTop, page: el.clientHeight, range: el.scrollHeight - el.clientHeight }));
  // The panel's own hints are its children. The lists inside it have theirs in a layer.
  const down = panel.locator(':scope > ' + shown + '[data-edge=down]');
  const up = panel.locator(':scope > ' + shown + '[data-edge=up]');
  await down.waitFor();
  assert.ok((await scroll()).range > 40, 'The mapping board is taller than its sheet');
  assert.equal(await up.count(), 0);
  assert.equal(await down.getAttribute('aria-hidden'), 'true');

  // The hint lies on the bottom edge of the scrolling area and leaves the header alone.
  // Measure the area inside borders and scrollbars. A classic scrollbar stays uncovered.
  const frame = await content.evaluate((el) => {
    const box = el.getBoundingClientRect();
    return { x: box.left + el.clientLeft, y: box.top + el.clientTop, width: el.clientWidth, height: el.clientHeight };
  });
  const [band, chip] = await Promise.all([down.boundingBox(), down.locator('span').boundingBox()]);
  assert.ok(Math.abs(band.y + band.height - (frame.y + frame.height)) <= 1 && band.y >= frame.y);
  assert.ok(Math.abs(band.x - frame.x) <= 1 && Math.abs(band.width - frame.width) <= 1);
  assert.ok(chip.width >= 40 && chip.height >= 20 && chip.width < frame.width / 3, 'The pressable chip is a small region');

  // Pressing it scrolls most of a page, keeps focus in the field and reveals the way back.
  const search = panel.getByPlaceholder('Find attribute');
  await search.focus();
  await down.locator('span').click();
  await page.waitForFunction((el) => el.scrollTop > 0, await content.elementHandle());
  const moved = await scroll();
  assert.ok(Math.abs(moved.top - Math.min(moved.range, moved.page * 0.8)) <= 2, 'One press scrolls most of a page');
  assert.ok(await search.evaluate((el) => el === document.activeElement), 'The field keeps focus');
  await up.waitFor();
  await content.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await page.waitForFunction((root) => !root.querySelector(':scope > .scroll-hint[data-edge=down]:not([hidden])'), await panel.elementHandle());
  const end = (await scroll()).top;
  await up.locator('span').click();
  await page.waitForFunction(({ el, end }) => el.scrollTop < end, { el: await content.elementHandle(), end });
  await down.waitFor();

  // A collapsed sheet has no content to scroll, so it has no hints.
  await page.evaluate(() => { document.body.dataset.sheet = 'peek'; });
  await page.waitForFunction((root) => !root.querySelector('.scroll-hint:not([hidden])'), await panel.elementHandle());
  await page.evaluate(() => { document.body.dataset.sheet = 'half'; });
  await panel.locator(shown).first().waitFor();

  // The strip of tools along the bottom marks the tools scrolled out of view, and pages to them.
  const strip = page.locator('#nav');
  const railHint = (edge) => page.locator('.rail-hints ' + shown + '[data-edge=' + edge + '] span');
  await strip.evaluate((nav) => nav.scrollTo(0, 0));
  await railHint('left').waitFor({ state: 'hidden' });
  await railHint('right').waitFor();
  const [stripBox, nextBox] = await Promise.all([strip.boundingBox(), railHint('right').boundingBox()]);
  assert.ok(nextBox.x > stripBox.x + stripBox.width / 2 && nextBox.x + nextBox.width <= stripBox.x + stripBox.width + 1);
  assert.ok(nextBox.y >= stripBox.y && nextBox.y + nextBox.height <= stripBox.y + stripBox.height + 1);
  await railHint('right').click();
  await page.waitForFunction(() => document.querySelector('#nav').scrollLeft > 100);
  await railHint('left').waitFor();

  const tools = await page.evaluate(() => {
    const visible = [...document.querySelectorAll('.canvas-tool')].filter((tool) => tool.getClientRects().length);
    const row = getComputedStyle(document.querySelector('.canvas-tool-row'));
    return {
      sizes: visible.map((tool) => { const box = tool.getBoundingClientRect(); return [box.width, box.height]; }),
      corner: document.querySelector('.canvas-tool-corner').getBoundingClientRect().width,
      blur: row.backdropFilter || row.webkitBackdropFilter,
      panelBlur: getComputedStyle(document.querySelector('.module.focus')).backdropFilter || getComputedStyle(document.querySelector('.module.focus')).webkitBackdropFilter,
    };
  });
  assert.ok(tools.sizes.length >= 6 && tools.sizes.every(([width, height]) => width === 39 && height === 39), 'Phone tools are compact');
  // Touch controls are a little larger than on a desktop, and well short of 44 px.
  const touch = await panel.evaluate((box) => ['.module-head .pin', '.tabs button', '.module-content input']
    .map((selector) => Math.round(box.querySelector(selector).getBoundingClientRect().height)));
  assert.deepEqual(touch, [36, 36, 34]);
  assert.equal(tools.corner, 43);
  assert.match(tools.blur, /blur\(/);
  assert.equal(tools.blur, tools.panelBlur, 'The toolbar uses the panel blur');
  await page.goto(studio.replace('panelSurface=glass', 'panelSurface=solid'));
  await page.locator('.canvas-tool-row').waitFor();
  assert.equal(await page.locator('.canvas-tool-row').evaluate((el) => getComputedStyle(el).backdropFilter || getComputedStyle(el).webkitBackdropFilter), 'none');

  // Any scrolling region can mount the hints. This one has more content on every side.
  const edges = await page.evaluate(async () => {
    const { mountScrollHints } = await import('./scroll-hints.js');
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:20px;top:20px;width:200px;height:120px;z-index:99;border:3px solid #888';
    const scroller = document.createElement('div');
    scroller.style.cssText = 'width:100%;height:100%;overflow:auto';
    const wide = document.createElement('div');
    wide.style.cssText = 'width:900px;height:700px';
    scroller.append(wide);
    host.append(scroller);
    document.body.append(host);
    const hints = mountScrollHints(scroller, { host });
    const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const read = () => [...host.querySelectorAll('.scroll-hint:not([hidden])')].map((hint) => hint.dataset.edge).sort().join(' ');
    const steps = [];
    await frame(); steps.push(read());
    host.querySelector('[data-edge=right] span').click();
    await frame(); steps.push(read(), scroller.scrollLeft);
    scroller.scrollTo(scroller.scrollWidth, scroller.scrollHeight);
    await frame(); steps.push(read());
    wide.style.cssText = 'width:50px;height:50px';
    await frame(); steps.push(read());
    hints.release();
    steps.push(host.querySelectorAll('.scroll-hint').length);
    host.remove();
    return steps;
  });
  assert.deepEqual(edges.slice(0, 2), ['down right', 'down left right']);
  assert.ok(edges[2] > 100, 'The side hint scrolls sideways');
  assert.deepEqual(edges.slice(3), ['left up', '', 0]);
  assert.deepEqual(errors, []);
  await phone.close();

  // A wide bottom dock scrolls each settings column. Each column has its own hint.
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const wide = await desktop.newPage();
  wide.on('pageerror', (error) => errors.push(error.message));
  await wide.goto(studio);
  await wide.locator('#nav').getByRole('button', { name: 'Scene & effects', exact: true }).click();
  const scene = wide.locator('.module[data-key=scene]');
  await scene.locator('.place').click();
  await wide.getByRole('button', { name: 'Attach below graph', exact: true }).click();
  await scene.getByRole('switch', { name: 'Enable shading' }).check();
  const laneHint = scene.locator(shown + '[data-edge=down]').first();
  await laneHint.waitFor();
  const lanes = () => scene.locator('.toolbody').evaluate((columns) => [...columns.shadowRoot.querySelectorAll('.column')].map((lane) => lane.scrollTop));
  const pressed = await laneHint.evaluate((hint) => {
    const lanes = [...hint.getRootNode().querySelectorAll('.column')];
    const box = hint.getBoundingClientRect();
    return lanes.findIndex((lane) => { const frame = lane.getBoundingClientRect(); return box.left >= frame.left - 1 && box.right <= frame.right + 1; });
  });
  assert.ok(pressed >= 0, 'The hint spans one column');
  assert.ok((await lanes()).every((top) => top === 0));
  await laneHint.locator('span').click();
  await wide.waitForFunction(({ columns, index }) => columns.shadowRoot.querySelectorAll('.column')[index].scrollTop > 0,
    { columns: await scene.locator('.toolbody').elementHandle(), index: pressed });
  assert.ok((await lanes()).every((top, index) => (index === pressed ? top > 0 : top === 0)), 'Only the pressed column scrolls');
  assert.equal(await scene.locator('.module-content').evaluate((el) => el.scrollTop), 0);
  if (process.env.REVIEW_DIR) await wide.screenshot({ path: resolve(process.env.REVIEW_DIR, 'scroll-hints-columns.png') });

  // The navigation rail fits this window and has no hint. In a short window it scrolls as a
  // whole, so the hint lies on the rail's bottom edge and pages through it.
  const rail = wide.locator('#library');
  const railMark = (edge) => wide.locator('.rail-hints ' + shown + '[data-edge=' + edge + ']');
  assert.equal(await wide.locator('.rail-hints ' + shown).count(), 0);
  await wide.setViewportSize({ width: 1440, height: 520 });
  await railMark('down').waitFor();
  const [railBox, markBox] = await Promise.all([rail.boundingBox(), railMark('down').boundingBox()]);
  assert.ok(markBox.x >= railBox.x && markBox.x + markBox.width <= railBox.x + railBox.width);
  assert.ok(Math.abs(markBox.y + markBox.height - (railBox.y + railBox.height)) <= 1);
  await railMark('down').locator('span').click();
  await wide.waitForFunction(() => document.querySelector('#library').scrollTop > 40);
  await railMark('up').waitFor();
  assert.ok(await wide.locator('#save').isVisible());
  if (process.env.REVIEW_DIR) await wide.screenshot({ path: resolve(process.env.REVIEW_DIR, 'scroll-hints-rail.png') });
  assert.deepEqual(errors, []);
  console.log(engine + ': scroll hints mark and scroll hidden content in panels, columns, the navigation and any mounted region; phone tools are compact and blurred.');
} finally {
  await browser.close();
}
