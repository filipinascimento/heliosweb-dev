// Run against a packaged Studio: node tests/attribute-types.mjs <origin> <Helios Web checkout>
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const [origin, checkout] = process.argv.slice(2);
const engines = createRequire(resolve(checkout, 'package.json'))('playwright');
const engine = process.env.ENGINE || 'chromium';
const browser = await engines[engine].launch(
  engine === 'chromium'
    ? { channel: process.env.CHROME_CHANNEL, args: ['--enable-unsafe-swiftshader'] }
    : {},
);
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/type-label-fixture.html*', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><div id="graph" style="width:300px;height:180px"></div><main></main>
<script type="module">
import {AttributeType} from '/docs/assets/vendor/helios/helios-network.js';
import {createGraph} from './graph.js';
import {createControls} from './controls.js';
import {dataView,exploreView} from './network-views.js';
import {styleView} from './style-views.js';
import {attributeTypeName,attributeTypeLabel} from './attribute-types.js';
window.types=Object.entries(AttributeType).map(([name,id])=>[name,attributeTypeName(id),attributeTypeLabel(id),attributeTypeLabel(name[0].toLowerCase()+name.slice(1))]);
const h=await createGraph();
h.network.defineNodeAttribute('Sample count',AttributeType.UnsignedInteger);
h.network.defineNodeAttribute('Pair',AttributeType.UnsignedInteger,2);
h.editing(true);
h.behavior.selection.selectNodes([0],{mode:'replace'});
const ui=createControls({show(){},onChange(){}});
ui.inspectField=()=>{};
window.render=view=>document.querySelector('main').replaceChildren(...(view==='mapping'?styleView('nodes',ui,h):view==='inspector'?exploreView('inspect',ui,h):dataView('fields',ui,h)));
window.read=()=>[h.network.getNodeAttributeInfo('Sample count').type,h.inspectElement('node',0).attributes.find(f=>f.name==='Sample count').value];
render('data');
document.body.dataset.ready=1;
</script>`,
    }),
  );
  await page.goto(
    new URL('/concepts/workspace/studio/type-label-fixture.html?renderer=webgl', origin).href,
  );
  await page.waitForSelector('body[data-ready]');
  const expected = {
    String: 'String',
    Boolean: 'Boolean',
    Float: 'Float',
    Integer: 'Integer',
    UnsignedInteger: 'U. Integer',
    Double: 'Double',
    Category: 'Category',
    Data: 'Data',
    Javascript: 'JavaScript',
    BigInteger: 'Big Integer',
    UnsignedBigInteger: 'U. Big Integer',
    MultiCategory: 'Multi Category',
    Unknown: 'Unknown',
  };
  for (const [name, raw, numeric, inspected] of await page.evaluate(() => types)) {
    assert.equal(raw, name);
    assert.equal(numeric, expected[name]);
    assert.equal(inspected, expected[name]);
  }
  const main = page.locator('main');
  const row = main
    .getByRole('row')
    .filter({ has: page.getByRole('button', { name: 'Sample count', exact: true }) });
  assert.equal(await row.locator('td').nth(2).innerText(), 'U. Integer');
  await row.getByRole('button').click();
  assert.ok(
    await main
      .locator('.control-row')
      .filter({ hasText: /^Type/ })
      .getByText('U. Integer', { exact: true })
      .isVisible(),
  );
  await page.evaluate(() => render('inspector'));
  assert.equal(await row.locator('td').nth(1).innerText(), 'U. Integer');
  assert.equal(
    await main
      .getByRole('row')
      .filter({ has: page.getByRole('button', { name: 'Pair', exact: true }) })
      .locator('td')
      .nth(1)
      .innerText(),
    'U. Integer × 2',
  );
  await row.getByRole('textbox').fill('37');
  await row.getByRole('textbox').press('Tab');
  assert.deepEqual(await page.evaluate(() => read()), [4, 37]);
  await page.evaluate(() => render('mapping'));
  await main.getByRole('button', { name: 'Attribute Pair', exact: true }).click();
  assert.ok(await main.getByText('U. Integer × 2', { exact: true }).isVisible());
  assert.deepEqual(errors, []);
  console.log(
    engine +
      ': all enum and inspector forms, Data, Inspector, editing and Mapping type labels passed.',
  );
} finally {
  await browser.close();
}
