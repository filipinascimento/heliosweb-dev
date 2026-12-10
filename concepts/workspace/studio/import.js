import HeliosNetwork from '/docs/assets/vendor/helios/helios-network.js';
import { el, button } from './catalog.js';

function formField(label, control) {
  const row = el('label', null, 'import-row');
  row.append(el('span', label), control);
  return row;
}
function selector(options) {
  const s = el('select', null, 'field');
  for (const o of options) s.append(el('option', o));
  return s;
}
function position(graph) {
  if (graph.nodeCount)
    graph.nodeAttribute(
      '_helios_visuals_position',
      (_v, _id, i) => {
        const t = i * 2.39996323,
          r = 22 * Math.sqrt(i);
        return [r * Math.cos(t), r * Math.sin(t), 0];
      },
      { type: 'float', dimension: 3 },
    );
  return graph;
}
export function generator(body, create, actionLabel = 'Create workspace') {
  const model = selector([
    'Small world',
    'Preferential attachment',
    'Random geometric',
    'Waxman',
  ]);
  const n = el('input', null, 'field'),
    seed = el('input', null, 'field');
  for (const [input, v] of [
    [n, 120],
    [seed, 1],
  ]) {
    input.type = 'number';
    input.value = v;
  }
  n.min = 6;
  n.max = 10000;
  const detail = el('div'),
    status = el('p', null, 'meta');
  const specs = {
    'Small world': [
      'Rewiring probability',
      0.1,
      'rewiringProbability',
      'generateWattsStrogatz',
    ],
    'Preferential attachment': [
      'Edges per new node',
      2,
      'edgesPerNewNode',
      'generateBarabasiAlbert',
    ],
    'Random geometric': ['Radius', 0.12, 'radius', 'generateRandomGeometric'],
    Waxman: ['Alpha', 0.4, 'alpha', 'generateWaxman'],
  };
  const param = el('input', null, 'field');
  param.type = 'number';
  param.step = 'any';
  function update() {
    const spec = specs[model.value];
    param.value = spec[1];
    detail.replaceChildren(formField(spec[0], param));
  }
  model.onchange = update;
  update();
  const go = button(actionLabel, async () => {
    go.disabled = true;
    try {
      const [, , key, method] = specs[model.value],
        count = Number(n.value);
      if (!Number.isInteger(count) || count < 6 || count > 10000)
        throw Error('Use 6–10,000 nodes in this preview.');
      const graph = await HeliosNetwork[method]({
        nodeCount: count,
        seed: Number(seed.value),
        [key]: Number(param.value),
      });
      await create(model.value, position(graph));
    } catch (e) {
      status.textContent = e.message;
    } finally {
      go.disabled = false;
    }
  });
  body.replaceChildren(
    formField('Model', model),
    formField('Nodes', n),
    detail,
    formField('Seed', seed),
    go,
    status,
  );
}
// Parse quoted fields and embedded newlines. Keep the two source tables separate until validation.
function parse(text) {
  const delimiter = text.split(/\r?\n/, 1)[0].includes('\t') ? '\t' : ',',
    rows = [];
  let row = [],
    value = '',
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && c === delimiter) {
      row.push(value);
      value = '';
    } else if (!quoted && c === '\n') {
      row.push(value.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      value = '';
    } else value += c;
  }
  if (quoted) throw Error('Unclosed quoted field.');
  row.push(value.replace(/\r$/, ''));
  rows.push(row);
  const nonempty = rows.filter((r) => r.some((v) => v !== ''));
  if (nonempty.length < 2)
    throw Error('Each table needs a header and at least one row.');
  const [header, ...data] = nonempty;
  header[0] = header[0].replace(/^\uFEFF/, '');
  if (
    header.some((v) => !v.trim()) ||
    new Set(header).size !== header.length ||
    data.some((r) => r.length !== header.length)
  )
    throw Error('Check the column names and number of fields.');
  return { header, data };
}
export function tables(body, create, actionLabel = 'Import as new workspace') {
  const status = el('p', null, 'meta'),
    preview = el('div');
  const files = {};
  function file(label) {
    const f = el('input');
    f.type = 'file';
    f.accept = '.csv,.tsv,.txt';
    f.onchange = async () => {
      try {
        files[label] = parse(await f.files[0].text());
        update();
      } catch (error) {
        delete files[label];
        preview.replaceChildren();
        status.textContent = error.message;
      }
    };
    return formField(label, f);
  }
  function update() {
    preview.replaceChildren();
    const n = files.Nodes,
      e = files.Edges;
    if (!n || !e) return;
    const id = selector(n.header),
      source = selector(e.header),
      target = selector(e.header),
      direction = selector(['Undirected', 'Directed']);
    target.selectedIndex = Math.min(1, e.header.length - 1);
    const table = el('table', null, 'sheet-table');
    for (const r of [e.header, ...e.data.slice(0, 3)]) {
      const tr = table.insertRow();
      for (const v of r) tr.insertCell().textContent = v;
    }
    status.textContent = n.data.length + ' nodes · ' + e.data.length + ' edges';
    const submit = button(actionLabel, async () => {
      submit.disabled = true;
      let g;
      try {
        const ids = n.data.map((row) => row[id.selectedIndex]),
          lookup = new Map(ids.map((v, i) => [v, i]));
        if (ids.some((v) => !v) || lookup.size !== ids.length)
          throw Error('Each node ID must be present and unique.');
        if (source.value === target.value)
          throw Error('Choose different source and target columns.');
        const endpoints = e.data.flatMap((row) =>
          [row[source.selectedIndex], row[target.selectedIndex]].map((v) => {
            if (!lookup.has(v)) throw Error('Unknown endpoint: ' + v);
            return lookup.get(v);
          }),
        );
        g = await HeliosNetwork.create({
          directed: direction.value === 'Directed',
          initialNodes: ids.length,
          initialEdges: e.data.length,
        });
        g.addEdges(Uint32Array.from(endpoints));
        function attributes(t, scope, skip) {
          t.header.forEach((name, col) => {
            if (skip.includes(col) || name.startsWith('_helios_')) return;
            const values = t.data.map((row) => row[col]);
            const num =
              scope === 'node' && col === id.selectedIndex
                ? false
                : values.every(
                    (v) => v.trim() !== '' && Number.isFinite(Number(v)),
                  );
            g[scope + 'Attribute'](name, num ? values.map(Number) : values, {
              type: num ? 'float' : 'string',
            });
          });
        }
        attributes(n, 'node', []);
        attributes(e, 'edge', [source.selectedIndex, target.selectedIndex]);
        await create('Imported tables', position(g));
      } catch (error) {
        status.textContent = error.message;
      } finally {
        submit.disabled = false;
      }
    });
    preview.append(
      formField('Node ID', id),
      formField('Source', source),
      formField('Target', target),
      formField('Direction', direction),
      table,
      submit,
    );
  }
  const sample = button('Use sample tables', () => {
    files.Nodes = parse(
      'id,Name,Score\na,Library,3\nb,Station,8\nc,Museum,5\nd,Park,2',
    );
    files.Edges = parse('source,target,Weight\na,b,2\nb,c,4\nc,d,1\nd,a,3');
    update();
  });
  body.replaceChildren(file('Nodes'), file('Edges'), sample, status, preview);
}
