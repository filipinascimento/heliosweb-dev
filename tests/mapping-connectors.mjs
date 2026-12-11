// A connector has no colour until it is connected. A connection gives its line and both of
// its connectors one colour. The scroll tracks of both lists sit in the gutter between them.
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
  await page
    .getByRole('navigation', { name: 'Workspace tools' })
    .getByRole('button', { name: 'Mapping & style', exact: true })
    .click();
  const board = page.locator('.module[data-key=style] .mapping-board');
  await board.waitFor();
  const read = () =>
    board.evaluate((node) => {
      const connectors = {};
      for (const socket of node.querySelectorAll('.map-socket')) {
        if (socket.hidden) continue;
        const dot = getComputedStyle(socket.querySelector('i'));
        connectors[socket.dataset.src ? 'attribute ' + socket.dataset.src : 'visual ' + socket.dataset.dst] = {
          ring: dot.borderTopColor,
          fill: dot.backgroundImage === 'none' ? dot.backgroundColor : dot.backgroundImage,
        };
      }
      const probe = document.createElement('i');
      node.append(probe);
      const lines = {};
      for (const line of node.querySelectorAll('.map-wires g[data-channel]')) {
        if (!line.dataset.channel) continue;
        probe.style.color = line.style.getPropertyValue('--wire');
        lines[line.dataset.channel] = getComputedStyle(probe).color;
      }
      probe.remove();
      return { connectors, lines };
    });
  const plain = 'rgb(116, 130, 141)';

  // The sample workspace maps Field to colour and Degree to size.
  let now = await read();
  assert.deepEqual(Object.keys(now.lines).sort(), ['color', 'size']);
  assert.notEqual(now.lines.color, now.lines.size, 'Each line has its own colour');
  for (const [channel, attribute] of [['color', 'Field'], ['size', 'Degree']]) {
    for (const end of ['visual ' + channel, 'attribute ' + attribute]) {
      assert.equal(now.connectors[end].ring, now.lines[channel], end + ' has the colour of its line');
      assert.equal(now.connectors[end].fill, now.lines[channel]);
    }
  }
  // Connectors without a line are plain rings.
  for (const end of ['attribute Topic', 'visual shape', 'visual outline', 'visual position']) {
    assert.equal(now.connectors[end].ring, plain, end + ' has no colour');
    assert.notEqual(now.connectors[end].fill, plain);
  }

  // An attribute that feeds two visuals shows both of its lines.
  const socket = (list, name) => board.locator('.map-' + list + '-list .map-socket', { hasText: name });
  await socket('field', 'Field').locator('.socket-jack').click();
  await socket('channel', 'Shape').locator('.socket-jack').click();
  await board.locator('.map-wires g[data-channel=shape]').waitFor({ state: 'attached' });
  now = await read();
  assert.equal(new Set(Object.values(now.lines)).size, 3, 'Three lines have three colours');
  assert.equal(now.connectors['visual shape'].ring, now.lines.shape);
  const mixed = now.connectors['attribute Field'].fill;
  assert.ok(mixed.startsWith('conic-gradient('), 'The attribute mixes its lines: ' + mixed);
  assert.ok(mixed.includes(now.lines.color) && mixed.includes(now.lines.shape));

  // Both scroll tracks sit in the cable gutter, clear of the connectors.
  await board.evaluate((node) => node.querySelector('.mapping-grid').style.setProperty('--list-height', '90px'));
  const lanes = await board.evaluate((node) => {
    const box = (element) => element.getBoundingClientRect();
    const [fields, channels] = ['.map-field-list', '.map-channel-list'].map((name) => node.querySelector(name));
    const columns = [fields, channels].map((list) => box(list.parentElement));
    return {
      direction: getComputedStyle(channels).direction,
      scrolls: channels.scrollHeight > channels.clientHeight,
      fieldsReach: box(fields).right - columns[0].right,
      channelsReach: columns[1].left - box(channels).left,
      fieldDot: box(fields).right - box(fields.querySelector('i')).right,
      channelDot: box(channels.querySelector('i')).left - box(channels).left,
      between: box(channels).left - box(fields).right,
    };
  });
  assert.ok(lanes.scrolls);
  assert.equal(lanes.direction, 'rtl', 'The visuals list scrolls on its inner side');
  assert.ok(lanes.fieldsReach >= 16 && lanes.channelsReach >= 16, 'Both lists reach into the gutter');
  assert.ok(lanes.fieldDot >= 24 && lanes.channelDot >= 24, 'The scroll tracks are clear of the connectors');
  assert.ok(lanes.between >= 12, 'The lists do not meet');

  // In a narrow panel the rows shrink with their lists, so no connector leaves its list.
  await page.locator('.module[data-key=style]').evaluate((panel) => { panel.style.width = '240px'; });
  const narrow = await board.evaluate((node) =>
    ['.map-field-list', '.map-channel-list'].map((name) => {
      const list = node.querySelector(name);
      const frame = list.getBoundingClientRect();
      return {
        sideways: list.scrollWidth - list.clientWidth,
        outside: [...list.querySelectorAll('.map-socket:not([hidden]) i')].filter((dot) => {
          const box = dot.getBoundingClientRect();
          return box.left < frame.left || box.right > frame.right;
        }).length,
      };
    }),
  );
  assert.deepEqual(narrow, [{ sideways: 0, outside: 0 }, { sideways: 0, outside: 0 }]);

  assert.deepEqual(errors, []);
  console.log(engine + ': connectors take the colour of their lines, and both scroll tracks sit in the cable gutter.');
} finally {
  await browser.close();
}
