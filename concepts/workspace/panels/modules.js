const make = (tag, text, className) => {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (className) el.className = className;
  return el;
};
export function action(label, callback) {
  const el = make('button', label, 'study-button');
  el.type = 'button';
  el.onclick = callback;
  return el;
}
export const channels = [
  { mode: 'node', key: 'color', name: 'Node color', tint: '#89c6ff' },
  { mode: 'node', key: 'size', name: 'Node size', tint: '#ffa77b' },
  { mode: 'edge', key: 'width', name: 'Edge width', tint: '#9cdcc8' },
];
function channelInfo(h, channel) {
  const config =
    h.behavior.mappers.getChannelConfig(channel.mode, channel.key) || {};
  return {
    source:
      [config.attributes].flat().filter(Boolean).join(', ') || 'Fixed value',
    type: config.type || 'constant',
  };
}
export function mappingView(h, wiring, open, topics) {
  const body = make('section', null, 'study');
  const surface = make('div');
  const details = action('Open full mapper', () => open('mappers'));
  details.classList.add('full');
  body.append(surface, details);
  function draw() {
    surface.replaceChildren();
    if (!wiring) {
      for (const channel of channels) {
        const info = channelInfo(h, channel);
        const row = make('div', null, 'summary-row');
        row.append(make('span', channel.name));
        if (channel.key === 'color') {
          const select = make('select');
          select.setAttribute('aria-label', 'Color nodes by');
          for (const label of [...new Set(['Field', 'Degree', info.source])]) {
            const opt = make('option', label);
            opt.selected = label === info.source;
            select.append(opt);
          }
          select.onchange = () => {
            if (select.value === 'Degree')
              h.nodeMapper
                .channel('color')
                .from('Degree')
                .colormap('viridis', { domain: [1, 18], clamp: true })
                .done();
            else if (select.value === 'Field')
              h.behavior.mappers.setChannelConfig('node', 'color', topics);
            draw();
          };
          row.append(select);
        } else {
          const jump = action(info.source + ' ↗', () =>
            open('mappers', channel),
          );
          jump.classList.add('channel-jump');
          jump.setAttribute(
            'aria-label',
            'Edit ' + channel.name.toLowerCase() + ' mapping',
          );
          row.append(jump);
        }
        surface.append(row);
      }
      return;
    }
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 262 126');
    svg.classList.add('wire');
    svg.setAttribute('role', 'img');
    svg.setAttribute(
      'aria-label',
      channels
        .map((c) => channelInfo(h, c).source + ' to ' + c.name)
        .join(', '),
    );
    function part(tag, attrs, value) {
      const el = document.createElementNS(svgNS, tag);
      Object.entries(attrs).forEach(([key, val]) => el.setAttribute(key, val));
      if (value) el.textContent = value;
      svg.append(el);
    }
    channels.forEach((c, i) => {
      const y = 22 + i * 39,
        end = 22 + [1, 0, 2][i] * 39;
      const info = channelInfo(h, c);
      part('path', {
        d: 'M89 ' + y + ' C125 ' + y + ' 134 ' + end + ' 169 ' + end,
        stroke: c.tint,
      });
      for (const [x, v] of [
        [89, y],
        [169, end],
      ])
        part('circle', { cx: x, cy: v, r: 3.8, fill: c.tint });
      part('text', { x: 1, y: y + 4 }, info.source);
      part('text', { x: 179, y: end + 4 }, c.name);
    });
    surface.append(svg);
  }
  draw();
  h.behavior.mappers.on?.('change', draw);
  return { body, refresh: draw };
}
export function sheetView(h, network, sample, inspect) {
  let kind = 'nodes';
  const body = make('section', null, 'study'),
    tools = make('div', null, 'sheet-tools');
  const search = make('input');
  search.type = 'search';
  search.placeholder = 'Search rows';
  search.setAttribute('aria-label', 'Search sheet rows');
  const buttons = ['nodes', 'edges'].map((key) =>
    action(key === 'nodes' ? 'Nodes' : 'Edges', () => {
      kind = key;
      search.value = '';
      draw();
    }),
  );
  tools.append(...buttons, search);
  const wrap = make('div', null, 'sheet-wrap'),
    count = make('small', null, 'module-note');
  body.append(tools, wrap, count);
  const byId = new Map(sample.nodes.map((n) => [n.id, n]));
  function draw() {
    wrap.replaceChildren();
    buttons.forEach((b, i) =>
      b.setAttribute('aria-pressed', kind === ['nodes', 'edges'][i]),
    );
    if (
      h.network !== network ||
      network.nodeCount !== sample.nodes.length ||
      network.edgeCount !== sample.edges.length
    ) {
      count.textContent =
        'This sample sheet belongs to the original topic network.';
      return;
    }
    const nodes = kind === 'nodes';
    const table = make('table', null, 'sheet'),
      headings = table.createTHead().insertRow();
    (nodes
      ? ['Topic', 'Field', 'Degree']
      : ['Source', 'Target', 'Weight']
    ).forEach((t) => headings.append(make('th', t)));
    const tbody = table.createTBody();
    let n = 0;
    sample[kind].forEach((item, i) => {
      const group = nodes ? sample.groups[item.group] : null;
      const columns = nodes
        ? [item.name, group.name, item.degree]
        : [byId.get(item.source).name, byId.get(item.target).name, item.weight];
      if (
        !columns
          .join(' ')
          .toLowerCase()
          .includes(search.value.trim().toLowerCase())
      )
        return;
      n++;
      const row = tbody.insertRow();
      const selected =
        h.behavior.selection.state[nodes ? 'selectedNodes' : 'selectedEdges'];
      row.classList.toggle('chosen', selected.has(i));
      function pick() {
        const select = h.behavior.selection;
        if (nodes) select.selectNodes([i]);
        else select.selectEdges([i]);
        inspect();
        draw();
      }
      const cell = row.insertCell();
      if (nodes) {
        const dot = make('i', null, 'dot');
        dot.style.setProperty('--dot', group.color);
        cell.append(dot);
      }
      const pickButton = action(columns[0], pick);
      cell.append(pickButton);
      columns.slice(1).forEach((val) => (row.insertCell().textContent = val));
    });
    wrap.append(table);
    count.textContent = n + ' of ' + sample[kind].length + ' ' + kind;
  }
  search.oninput = draw;
  draw();
  return { body, refresh: draw };
}

export function distribution(h, original, sample) {
  const body = make('section', null, 'study');
  const values = sample.nodes.map((n) => n.degree),
    peak = Math.max(...values);
  const counts = Array.from(
    { length: peak + 1 },
    (_, i) => values.filter((d) => d === i).length,
  );
  const wrap = make('div', null, 'hist');
  counts.forEach((n, i) => {
    const b = action('', () => {
      if (h.network === original)
        h.behavior.selection.selectNodes(
          values.flatMap((degree, id) => (degree === i ? [id] : [])),
        );
    });
    b.disabled = !n;
    b.setAttribute('aria-label', 'Select ' + n + ' topics of degree ' + i);
    b.title = 'Degree ' + i + ' · ' + n + ' topics';
    b.style.setProperty('--height', (100 * n) / Math.max(...counts) + '%');
    wrap.append(b);
  });
  const scale = make('div', null, 'strip axis');
  scale.append(
    make('span', '0'),
    make('span', 'Node degree'),
    make('span', peak),
  );
  body.append(wrap, scale, make('small', 'Choose a bar to select its topics.'));
  return {
    body,
    refresh() {
      body.hidden =
        h.network !== original || h.network.edgeCount !== sample.edges.length;
    },
  };
}

export function importStudy() {
  const body = make('section', null, 'study');
  const heading = make('div', null, 'strip');
  heading.append(make('b', 'topic-links.csv'), make('small', 'Preview'));
  body.append(heading);
  const table = make('table', null, 'sheet');
  const labels = ['Column', 'Use as', 'Sample'];
  const header = table.createTHead().insertRow();
  labels.forEach((s) => header.append(make('th', s)));
  const tbody = table.createTBody();
  for (const [col, role, val] of [
    ['from', 'Source', 'n001'],
    ['to', 'Target', 'n002'],
    ['strength', 'Weight', '4'],
  ]) {
    const row = tbody.insertRow();
    row.insertCell().textContent = col;
    const select = make('select');
    select.setAttribute('aria-label', 'Use ' + col + ' as');
    for (const value of ['Source', 'Target', 'Weight', 'Ignore']) {
      const opt = make('option', value);
      opt.selected = role === value;
      select.append(opt);
    }
    row.insertCell().append(select);
    row.insertCell().textContent = val;
  }
  body.append(
    table,
    make('small', 'Import study · sample rows only', 'module-note'),
  );
  return { body, refresh() {} };
}

// A workbench operation has inputs, scope and a named output attribute.
// This panel is a design study; it never starts an analysis worker.
export function analysisStudy() {
  const body = make('section', null, 'study');
  const operations = {
    'Leiden communities': ['Resolution', '1.0', 'community'],
    'Louvain communities': ['Resolution', '1.0', 'community'],
    Coreness: [null, null, 'coreness'],
  };
  function selectRow(label, values) {
    const row = make('label', null, 'summary-row'),
      select = make('select');
    row.append(make('span', label), select);
    for (const value of values) select.append(make('option', value));
    body.append(row);
    return select;
  }
  const method = selectRow('Method', Object.keys(operations));
  selectRow('Scope', ['Whole network', 'Selection']);
  const row = make('label', null, 'summary-row'),
    name = make('span'),
    parameter = make('input');
  parameter.type = 'number';
  parameter.step = 'any';
  row.append(name, parameter);
  body.append(row);
  const out = make('label', null, 'summary-row'),
    attribute = make('input');
  out.append(make('span', 'Write attribute'), attribute);
  body.append(out);
  function change() {
    const [key, value, target] = operations[method.value];
    row.hidden = !key;
    name.textContent = key;
    parameter.value = value;
    attribute.value = target;
  }
  method.onchange = change;
  change();
  body.append(
    make('small', 'Analysis study · settings preview', 'module-note'),
  );
  return { body, refresh() {} };
}

// The document picker is a UI study. Its working copies live only in this panel.
export function documentStudy(sample) {
  const body = make('section', null, 'study');
  const list = make('div', null, 'doc-list');
  const name = make('input');
  name.setAttribute('aria-label', 'Workspace name');
  const meta = make('small', null, 'module-note');
  const docs = [
    { title: 'Research topics', state: 'Saved' },
    { title: 'Research topics', state: 'Recovered draft' },
  ];
  let current = 0;
  function draw() {
    list.replaceChildren();
    docs.forEach((doc, i) => {
      const b = action('', () => {
        current = i;
        draw();
      });
      b.setAttribute('aria-pressed', String(i === current));
      const glyph = make('span', null, 'doc-icon');
      glyph.setAttribute('aria-hidden', 'true');
      for (const field of sample.groups) {
        const dot = make('i', null, 'dot');
        dot.style.setProperty('--dot', field.color);
        glyph.append(dot);
      }
      const caption = make('span', null, 'doc-caption');
      caption.append(make('strong', doc.title), make('small', doc.state));
      b.append(glyph, caption);
      list.append(b);
    });
    name.value = docs[current].title;
    meta.textContent =
      sample.nodes.length + ' nodes · ' + sample.edges.length + ' edges';
  }
  name.onchange = () => {
    const title = name.value.trim();
    if (title) docs[current].title = title;
    draw();
  };
  const edit = make('label', null, 'summary-row');
  edit.append(make('span', 'Name'), name);
  const copy = action('Duplicate', () => {
    docs.push({ title: docs[current].title + ' copy', state: 'Working copy' });
    current = docs.length - 1;
    draw();
  });
  body.append(
    list,
    edit,
    meta,
    copy,
    make(
      'small',
      'Document preview · changes last until reload',
      'module-note',
    ),
  );
  draw();
  return { body, refresh() {} };
}
