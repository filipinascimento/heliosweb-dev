// A table fills the height its panel has, so the panel does not scroll around it. Every
// region that scrolls inside a panel shows an arrow at each edge that hides more.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const [origin, checkout] = process.argv.slice(2);
const engines = createRequire(resolve(checkout, 'package.json'))('playwright');
const engine = process.env.ENGINE || 'chromium';
const browser = await engines[engine].launch(
  engine === 'chromium' ? { args: ['--enable-unsafe-swiftshader'] } : {},
);
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(new URL('/concepts/workspace/studio/?renderer=webgl', origin).href);
  await page.waitForSelector('body[data-ready]');
  const nav = page.getByRole('navigation', { name: 'Workspace tools' });

  await nav.getByRole('button', { name: 'Network data', exact: true }).click();
  const box = page.locator('.module[data-key=data]');
  await box.getByRole('tab', { name: 'Nodes' }).click();
  const table = box.locator('.sheet-viewport');
  // Each part is measured from the top of the panel.
  const layout = () =>
    box.evaluate((panel) => {
      const frame = panel.getBoundingClientRect();
      const content = panel.querySelector('.module-content');
      const view = panel.querySelector('.sheet-viewport');
      const box = (element) => {
        const rect = element.getBoundingClientRect();
        return { top: rect.top - frame.top, bottom: rect.bottom - frame.top };
      };
      return {
        panel: frame.height,
        panelScrolls: content.scrollHeight > content.clientHeight + 1,
        tableScrolls: view.scrollHeight > view.clientHeight + 1,
        table: box(view),
        head: box(view.querySelector('thead')),
        footer: box(panel.querySelector('.sheet-footer')),
        content: box(content),
      };
    });
  const arrows = (scope = box) =>
    scope.locator('.inner-scroll-hints .scroll-hint:not([hidden])').evaluateAll((hints) =>
      hints.map((hint) => hint.dataset.edge).sort(),
    );
  const drag = async (from, to) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 6, from.y + 12, { steps: 3 });
    await page.mouse.move(to.x, to.y, { steps: 6 });
    await page.mouse.up();
  };
  const resize = async (by) => {
    const grip = await box.locator('.float-resize').boundingBox();
    const from = { x: grip.x + 9, y: grip.y + 9 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x, Math.min(899, from.y + by), { steps: 5 });
    await page.mouse.up();
  };

  // Lift the panel, then give it less height than its table asks for.
  const head = await box.locator('.module-head').boundingBox();
  await drag({ x: head.x + 60, y: head.y + 14 }, { x: 520, y: 120 });
  await expectFloating();
  async function expectFloating() {
    await page.waitForFunction(() => document.querySelector('.module[data-key=data]').classList.contains('floating'));
  }
  const usual = await layout();
  await resize(-210);
  const short = await layout();
  assert.ok(short.panel < usual.panel - 150, 'the panel is shorter');
  assert.equal(short.panelScrolls, false, 'a short panel does not scroll around its table');
  assert.equal(short.tableScrolls, true);
  assert.ok(short.footer.bottom <= short.content.bottom + 1, 'the footer stays inside a short panel');
  assert.ok(short.table.bottom - short.table.top < usual.table.bottom - usual.table.top - 150, 'the table gives up the height');

  // A taller panel is filled by its table.
  await resize(420);
  const tall = await layout();
  assert.ok(tall.panel > usual.panel + 100, 'the panel is taller');
  assert.equal(tall.panelScrolls, false);
  assert.ok(tall.content.bottom - tall.footer.bottom < 24, 'the table fills a tall panel down to the footer');
  assert.ok(tall.table.bottom - tall.table.top > usual.table.bottom - usual.table.top + 100, 'the table takes the height');

  // The table shows an arrow at each edge that hides rows or columns.
  await resize(-420);
  assert.ok((await arrows()).includes('down'));
  assert.ok(!(await arrows()).includes('up'));
  await box.locator('.inner-scroll-hints .scroll-hint[data-edge=down] > span').click();
  await page.waitForFunction(() => document.querySelector('.module[data-key=data] .sheet-viewport').scrollTop > 40);
  await page.waitForFunction(() => {
    const view = document.querySelector('.module[data-key=data] .sheet-viewport');
    const now = view.scrollTop;
    return new Promise((done) => setTimeout(() => done(view.scrollTop === now), 120));
  });
  assert.ok((await arrows()).includes('up'), 'the table shows the way back up');
  // The arrow up lies under the column headings, not over them.
  const up = await box.locator('.inner-scroll-hints .scroll-hint[data-edge=up]').boundingBox();
  const frame = await box.boundingBox();
  const now = await layout();
  assert.ok(up.y - frame.y >= now.head.bottom - 1, 'the arrow up starts below the column headings');
  await table.evaluate((view) => view.scrollTo(0, view.scrollHeight));
  await page.waitForFunction(() => !document.querySelector('.module[data-key=data] .inner-scroll-hints .scroll-hint[data-edge=down]:not([hidden])'));
  assert.ok(!(await arrows()).includes('down'), 'no arrow down at the last row');

  // A list inside a panel gets the same arrows.
  await nav.getByRole('button', { name: 'Mapping & style', exact: true }).click();
  const style = page.locator('.module[data-key=style]');
  await style.locator('.control-row', { hasText: 'Palette' }).locator('button').first().click();
  const palettes = style.locator('.palette-list');
  await page.waitForFunction(() => {
    const list = document.querySelector('.module[data-key=style] .palette-list');
    return list && list.scrollHeight > list.clientHeight + 1;
  });
  await page.waitForFunction(() => document.querySelector('.module[data-key=style] .inner-scroll-hints .scroll-hint[data-edge=down]:not([hidden])'));
  const listBox = await palettes.boundingBox();
  const down = await style.locator('.inner-scroll-hints .scroll-hint[data-edge=down]').boundingBox();
  assert.ok(Math.abs(down.y + down.height - (listBox.y + listBox.height)) < 4, 'the arrow lies on the lower edge of the list');
  // The list draws more palettes as it is scrolled, so go on until it ends.
  await page.waitForFunction(() => {
    const list = document.querySelector('.module[data-key=style] .palette-list');
    list.scrollTo(0, list.scrollHeight);
    return !document.querySelector('.module[data-key=style] .inner-scroll-hints .scroll-hint[data-edge=down]:not([hidden])');
  }, null, { polling: 200 });
  assert.deepEqual(await arrows(style), ['up']);

  // The list of workspaces scrolls under its heading and shows the same arrow.
  await page.keyboard.press('Escape');
  await page.locator('#document').click();
  const drawer = page.locator('#workspace-drawer');
  await drawer.evaluate((node) => { node.style.maxHeight = '150px'; });
  await page.waitForFunction(() => document.querySelector('#workspace-drawer > .scroll-hint[data-edge=down]:not([hidden])'));
  const places = await drawer.evaluate((node) => ({
    drawerScrolls: node.scrollHeight > node.clientHeight + 1,
    listScrolls: node.querySelector('#workspace-list').scrollHeight > node.querySelector('#workspace-list').clientHeight + 1,
  }));
  assert.deepEqual(places, { drawerScrolls: false, listScrolls: true });

  assert.deepEqual(errors, []);
  console.log(engine + ': a table fills its panel, and inner scrolling regions show their arrows.');
} finally {
  await browser.close();
}
