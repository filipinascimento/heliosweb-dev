// Run with ENGINE=chromium|firefox|webkit node tests/analysis.mjs [Helios Web checkout] [Network dist].
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
const source = resolve(process.argv[2] || '../helios-web');
const engines = createRequire(resolve(source, 'package.json'))('playwright');
const base = fileURLToPath(new URL('../concepts/workspace/studio/', import.meta.url));
const dist = resolve(process.argv[3] || '../helios-network-v2/dist');
const fixture = `<!doctype html><link rel="stylesheet" href="/studio.css"><link rel="stylesheet" href="/analysis.css">
<main></main><script type="module">
import Net from '/docs/assets/vendor/helios/helios-network.js';
import {createControls} from './controls.js';
import {analyzeView} from './network-views.js';
import {registerAnalysisMethod} from './analysis-methods.js';
import {cancelAnalysis} from './analysis-view.js';
window.park=()=>cancelAnalysis(h.network);
window.addMethod=registerAnalysisMethod;
const events=new EventTarget();
window.h={on(k,f){events.addEventListener(k,f);return ()=>events.removeEventListener(k,f)},requestRender(){}};
window.ui=createControls({show:(...args)=>window.destination=args,onChange(){}});
let lifetime;
window.mount=()=>{lifetime?.abort();lifetime=new AbortController(); document.querySelector('main').replaceChildren(...analyzeView('metrics',ui,h,{signal:lifetime.signal}));};
window.replace=async()=>{
  const net=await Net.create({directed:false,initialNodes:16});
  net.addEdges(Array.from({length:15},(_,i)=>[i,i+1]));
  net.edgeAttribute('weight',(v,i)=>i+1);
  h.network=net;events.dispatchEvent(new Event('network:replaced')); mount();
};
await replace(); document.body.dataset.ready='1';</script>`;
const prefix = '/docs/assets/vendor/helios/';
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    const body =
      path === '/'
        ? fixture
        : await readFile(
            path.startsWith(prefix)
              ? resolve(dist, '.' + path.slice(prefix.length - 1))
              : resolve(base, '.' + path),
          );
    const type =
      {
        '.js': 'text/javascript',
        '.mjs': 'text/javascript',
        '.wasm': 'application/wasm',
        '.css': 'text/css',
      }[extname(path)] || 'text/html';
    res.writeHead(200, { 'Content-Type': type });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const engine = process.env.ENGINE || 'chromium';
const browser = await engines[engine].launch(
  engine === 'chromium' ? { channel: process.env.CHROME_CHANNEL } : {},
);
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://127.0.0.1:' + server.address().port);
  await page.waitForSelector('body[data-ready]');
  const choose = page.getByLabel('Method', { exact: true }),
    result = page.locator('.analysis-result');
  const method = async (id) => choose.selectOption(id);
  const text = async (selector) => (await selector.innerText()).trim();
  assert.deepEqual(
    await choose
      .locator('optgroup')
      .evaluateAll((gs) => gs.map((g) => [g.label, g.childElementCount])),
    [
      ['Metrics', 6],
      ['Communities', 1],
    ],
  );
  for (const id of [
    'degree',
    'strength',
    'clustering',
    'eigenvector',
    'betweenness',
    'dimension',
    'community',
  ]) {
    await method(id);
    if (id === 'strength') {
      assert.equal(await result.getAttribute('data-method'), 'degree');
      assert.ok(await result.locator('figure').isVisible());
      assert.ok(await result.getByRole('button', { name: 'Map to node size' }).isVisible());
      await page.getByLabel('Edge weight').selectOption('weight');
    }
    if (id === 'betweenness') {
      await page.getByText('Calculation settings', { exact: true }).click();
      await page.getByLabel('Sources per step', { exact: true }).fill('2');
      await page.getByLabel('Yield (ms)', { exact: true }).fill('35');
    }
    await page.getByRole('button', { name: 'Calculate', exact: true }).click();
    if (id === 'betweenness') {
      await method('degree');
      await page.locator('.analysis-recent button').filter({ hasText: 'Betweenness' }).waitFor();
      assert.equal(await result.getAttribute('data-method'), 'eigenvector');
    }
    await page.locator('.analysis-result[data-method="' + id + '"] figure').waitFor();
    if (id === 'dimension') assert.equal(await result.locator('path.analysis-line').count(), 2);
    else if (id === 'community')
      assert.ok((await result.locator('.analysis-community').count()) > 0);
    else assert.ok((await result.locator('rect').count()) > 0);
    assert.ok(
      (await text(result)).includes(
        id === 'community' ? 'Modularity' : id === 'dimension' ? 'Global maximum' : 'Maximum',
      ),
    );
  }
  await page.getByRole('button', { name: 'Map to node color' }).click();
  assert.deepEqual(
    await page.evaluate(() => [window.destination, ui.get('style.nodes.color.source')]),
    [['style', 'nodes'], 'community'],
  );
  await page.getByRole('button', { name: 'Replace community', exact: true }).click();
  await page.getByRole('button', { name: 'Replace community', exact: true }).waitFor();
  await page.evaluate(() => mount());
  assert.ok((await text(result)).includes('Modularity'));
  await method('degree');
  await page.getByLabel('Output attribute').fill('degree_in');
  await page.getByLabel('Direction').selectOption('in');
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await page.getByText(/Wrote degree_in/).waitFor();
  await page.getByRole('button', { name: 'Show Degree · Result', exact: true }).click();
  assert.equal(await page.getByLabel('Output attribute').inputValue(), 'degree');
  assert.equal(await page.getByLabel('Direction').inputValue(), 'both');
  await page.getByRole('button', { name: 'Show Degree · degree_in · Result', exact: true }).click();
  assert.equal(await page.getByLabel('Direction').inputValue(), 'in');
  await page.getByRole('button', { name: 'Map to node size' }).click();
  assert.deepEqual(
    await page.evaluate(() => [ui.get('style.nodes.size.source'), ui.get('style.nodes.channel')]),
    ['degree_in', 'size'],
  );
  const delta = await page.evaluate(() => {
    const expected = h.network.measureBetweennessCentrality({ normalize: true });
    return h.network.withBufferAccess(() => {
      const saved = h.network.getNodeAttributeBuffer('betweenness_centrality').view;
      let diff = 0;
      for (const id of expected.nodeIndices)
        diff = Math.max(diff, Math.abs(expected.valuesByNode[id] - saved[id]));
      return diff;
    });
  });
  assert.ok(delta <= 1e-6);
  await page.evaluate(() => h.network.addNodes(1));
  assert.equal(await page.getByRole('button', { name: 'Map to node color' }).isEnabled(), false);
  await method('betweenness');
  await page.getByRole('button', { name: 'Replace betweenness_centrality', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByText('Canceled', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Replace betweenness_centrality', exact: true }).click();
  const previousVersion = await page.evaluate(() =>
    h.network.getNodeAttributeVersion('betweenness_centrality'),
  );
  await page.evaluate(() => park());
  await page.getByText('Canceled', { exact: true }).waitFor();
  assert.equal(
    await page.evaluate(() => h.network.getNodeAttributeVersion('betweenness_centrality')),
    previousVersion,
  );
  await page.getByRole('button', { name: 'Replace betweenness_centrality', exact: true }).click();
  await page.evaluate(() => replace());
  await page.waitForTimeout(100);
  assert.equal(await result.locator('figure').count(), 0);
  await page.evaluate(() => {
    window.removeMethod = addMethod({
      id: 'nodes',
      label: 'Node count',
      group: 'Metrics',
      parameters: [{ key: 'factor', label: 'Factor', type: 'number', initial: 1, min: 1 }],
      run: (net, p) => net.nodeCount * p.factor,
      renderResult: (n) => [document.createTextNode(n + ' nodes')],
    });
  });
  await method('nodes');
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await page.getByText('16 nodes', { exact: true }).waitFor();
  await page.getByLabel('Factor').fill('3');
  await page.getByRole('button', { name: 'Calculate', exact: true }).click();
  await page.getByText('48 nodes', { exact: true }).waitFor();
  await page.evaluate(() => removeMethod());
  assert.equal(await choose.inputValue(), 'degree');
  assert.deepEqual(errors, []);
  console.log(
    engine +
      ': seven native analyses, graph replacement, progress, result mapping and extension passed',
  );
} finally {
  await browser.close();
  server.close();
}
