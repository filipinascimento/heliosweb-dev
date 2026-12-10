// Concept fixture. A deterministic, invented exchange network keeps the UI review reproducible.
const habitats = ['Estuary', 'Shelf', 'Island', 'Offshore'];
const colors = ['#217a70', '#cc7846', '#6874b4', '#ac5770'];
const hubs = ['Reed Inlet', 'Shelf Beacon', 'Gull Island', 'Meridian Buoy'];
const centers = [
  [231, 204],
  [477, 139],
  [361, 351],
  [594, 294],
];
let seed = 417;
function random() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}
const nodes = [],
  edges = [],
  pairs = new Set();
function connect(a, b) {
  const key = [Math.min(a, b), Math.max(a, b)].join('-');
  if (a === b || pairs.has(key)) return;
  pairs.add(key);
  edges.push({ a, b });
  nodes[a].degree++;
  nodes[b].degree++;
}
for (let g = 0; g < 4; g++) {
  const [cx, cy] = centers[g],
    start = nodes.length;
  for (let i = 0; i < 23; i++) {
    const theta = i * 2.4 + random() * 0.55;
    const r = i ? 21 + Math.sqrt(i / 22) * (70 + random() * 43) : 0;
    const id = nodes.length;
    nodes.push({
      id,
      name: i
        ? ['Reed', 'Shelf', 'Gull', 'Meridian'][g] +
          ' ' +
          String(i).padStart(2, '0')
        : hubs[g],
      group: g,
      x: cx + Math.cos(theta) * r,
      y: cy + Math.sin(theta) * r * 0.83,
      degree: 0,
    });
    if (i) {
      connect(id, i % 3 ? start + Math.floor(random() * i) : start);
      if (i > 2) connect(id, start + Math.floor(random() * i));
    }
  }
}
for (const [a, b] of [
  [0, 1],
  [0, 2],
  [1, 2],
  [1, 3],
  [2, 3],
]) {
  connect(a * 23, b * 23);
  for (let k = 0; k < 3; k++)
    connect(
      a * 23 + 1 + Math.floor(random() * 15),
      b * 23 + 1 + Math.floor(random() * 15),
    );
}

for (const n of nodes) {
  const angle = (2 * Math.PI * n.id) / nodes.length;
  n.circle = { x: 400 + 200 * Math.cos(angle), y: 245 + 175 * Math.sin(angle) };
}
const $ = (id) => document.getElementById(id);
const svgNS = 'http://www.w3.org/2000/svg';
const key = 'helios.dev.concepts.workspace.v1';
const defaults = () => ({
  name: 'Field exchange',
  arrangement: 'explore',
  tab: 'style',
  color: 'Habitat',
  size: 'Degree',
  labels: 'Hub names',
  layout: 'clusters',
  scale: 1,
  opacity: 1,
  showKey: true,
  showAnalyze: true,
  zoom: 1,
  sheet: false,
  ids: [],
});
let library = { active: 0, docs: [defaults()] };
try {
  const stored = JSON.parse(localStorage.getItem(key));
  if (stored?.docs?.[stored.active]) library = stored;
} catch {}
let w = library.docs[library.active],
  source = 'nodes',
  selectedOnly = false,
  degreeOrder = 0;
let cardOpen = false;
const route = location.hash.slice(1);
if (['explore', 'table', 'focus'].includes(route)) w.arrangement = route;
const pressed = (id, yes) => $(id).setAttribute('aria-pressed', String(yes));
const show = (id, yes) => {
  $(id).hidden = !yes;
};
function save() {
  try {
    localStorage.setItem(key, JSON.stringify(library));
    $('saved').textContent = 'Saved on this device';
  } catch {
    $('saved').textContent = 'Browser storage unavailable · changes in memory';
  }
}
function svg(tag, attrs) {
  const el = document.createElementNS(svgNS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  return el;
}
function select(id, extend) {
  if (extend)
    w.ids = w.ids.includes(id) ? w.ids.filter((i) => i !== id) : [...w.ids, id];
  else w.ids = [id];
  if (!w.ids.length) selectedOnly = false;
  update();
}
function swatches(el, entries) {
  el.replaceChildren();
  for (const [name, color] of entries) {
    const span = document.createElement('span'),
      dot = document.createElement('i');
    span.className = 'swatch';
    dot.style.background = color;
    span.append(dot, name);
    el.append(span);
  }
}
const maxDegree = Math.max(...nodes.map((n) => n.degree));
function color(n) {
  if (w.color === 'Uniform') return colors[0];
  if (w.color === 'Degree')
    return 'hsl(171 45% ' + (74 - (48 * n.degree) / maxDegree) + '%)';
  return colors[n.group];
}
function renderGraph() {
  const scene = $('scene');
  scene.replaceChildren();
  scene.setAttribute(
    'transform',
    'translate(400 245) scale(' + w.zoom + ') translate(-400 -245)',
  );
  const position = (n) => (w.layout === 'circle' ? n.circle : n);
  const links = svg('g', {
    'pointer-events': 'none',
    'stroke-linecap': 'round',
    stroke: '#749385',
    'stroke-opacity': 0.35,
  });
  for (const { a, b } of edges) {
    const p = position(nodes[a]),
      q = position(nodes[b]);
    links.append(
      svg('line', {
        x1: p.x,
        y1: p.y,
        x2: q.x,
        y2: q.y,
        'stroke-width': p.group === q.group ? 1.4 : 1,
      }),
    );
  }
  scene.append(links);
  const order = [...nodes].sort((a, b) => a.degree - b.degree);
  for (const n of order) {
    const r =
      (w.size === 'Degree' ? 2.8 + Math.sqrt(n.degree) * 1.65 : 5.6) * w.scale;
    const active = w.ids.includes(n.id),
      point = position(n);
    const g = svg('g', {
      class: 'graph-node',
      transform: 'translate(' + point.x + ' ' + point.y + ')',
      role: 'button',
      'aria-label': n.name,
      'aria-pressed': active,
      tabindex: n.id % 23 === 0 || active ? '0' : '-1',
    });
    g.append(svg('circle', { r: Math.max(10, r + 4), fill: 'transparent' }));
    if (active)
      g.append(
        svg('circle', {
          r: r + 3,
          fill: 'none',
          stroke: '#1f3931',
          'stroke-width': 2,
        }),
      );
    g.append(
      svg('circle', {
        r,
        fill: color(n),
        'fill-opacity': w.opacity,
        stroke: '#fff',
        'stroke-width': 1.2,
      }),
    );
    if (
      w.labels !== 'Off' &&
      (active || (w.labels === 'Hub names' && n.id % 23 === 0))
    ) {
      const t = svg('text', { x: r + 5, y: 4 });
      t.textContent = n.name;
      g.append(t);
    }
    g.onclick = (e) => select(n.id, e.shiftKey);
    g.onkeydown = (e) => {
      if (['Enter', ' '].includes(e.key)) {
        e.preventDefault();
        select(n.id, e.shiftKey);
        $('scene')
          .querySelector('[aria-label="' + n.name + '"]')
          .focus();
      }
    };
    scene.append(g);
  }
  const entries =
    w.color === 'Habitat'
      ? habitats.map((h, i) => [h, colors[i]])
      : w.color === 'Degree'
        ? [
            ['Low degree', color({ degree: 1 })],
            ['High degree', color({ degree: maxDegree })],
          ]
        : [['All stations', colors[0]]];
  for (const el of [$('palette'), $('legend')]) swatches(el, entries);
  $('fit').textContent = Math.round(w.zoom * 100) + '%';
}
function facts(el, pairs) {
  const list = document.createElement('dl');
  for (const [field, value] of pairs) {
    const row = document.createElement('div'),
      dt = document.createElement('dt'),
      dd = document.createElement('dd');
    dt.textContent = field;
    dd.textContent = value;
    row.append(dt, dd);
    list.append(row);
  }
  el.replaceChildren(list);
}
function renderSheet() {
  const table = $('sheet').querySelector('table'),
    head = table.tHead,
    body = table.tBodies[0];
  head.replaceChildren();
  body.replaceChildren();
  const labels =
    source === 'nodes'
      ? ['Station', 'Habitat', 'Degree']
      : ['Source', 'Target'];
  const tr = head.insertRow();
  for (const label of labels) {
    const th = document.createElement('th');
    th.scope = 'col';
    if (label === 'Degree') {
      const sort = document.createElement('button');
      sort.textContent =
        degreeOrder === 0
          ? 'Degree ↕'
          : degreeOrder < 0
            ? 'Degree ↓'
            : 'Degree ↑';
      th.setAttribute(
        'aria-sort',
        degreeOrder === 0
          ? 'none'
          : degreeOrder < 0
            ? 'descending'
            : 'ascending',
      );
      sort.onclick = () => {
        degreeOrder = degreeOrder < 0 ? 1 : -1;
        renderSheet();
        $('sheet').querySelector('th button').focus();
      };
      th.append(sort);
    } else th.textContent = label;
    tr.append(th);
  }
  const term = $('find').value.trim().toLowerCase();
  const data =
    source === 'nodes'
      ? nodes.map((n) => ({
          cells: [n.name, habitats[n.group], n.degree],
          ids: [n.id],
        }))
      : edges.map((e) => ({
          cells: [nodes[e.a].name, nodes[e.b].name],
          ids: [e.a, e.b],
        }));
  if (source === 'nodes' && degreeOrder)
    data.sort((a, b) => degreeOrder * (a.cells[2] - b.cells[2]));
  for (const { cells, ids } of data) {
    if (selectedOnly && !ids.some((id) => w.ids.includes(id))) continue;
    if (term && !cells.join(' ').toLowerCase().includes(term)) continue;
    const row = body.insertRow();
    row.setAttribute(
      'aria-selected',
      String(ids.every((id) => w.ids.includes(id))),
    );
    cells.forEach((value, i) => {
      const td = row.insertCell();
      if (i === 0) {
        const b = document.createElement('button');
        b.textContent = value;
        b.onclick = (e) => {
          if (source === 'nodes') select(ids[0], e.shiftKey);
          else {
            w.ids = ids;
            update();
          }
        };
        if (source === 'edges')
          b.setAttribute(
            'aria-label',
            'Inspect endpoints ' + cells.join(' and '),
          );
        td.append(b);
      } else td.textContent = value;
    });
  }
  if (!body.rows.length)
    body.insertRow().insertCell().textContent = 'No matching rows';
}
function update(persist = true) {
  $('name').textContent = w.name;
  $('counts').textContent =
    nodes.length + ' stations · ' + edges.length + ' exchanges';
  const tabular = w.arrangement === 'table',
    focus = w.arrangement === 'focus',
    sheet = tabular || w.sheet;
  document.body.classList.toggle('focus-canvas', focus);
  document.body.classList.toggle('card-open', cardOpen);
  show('commands', focus);
  show('hideCard', focus);
  $('arrangement').value = w.arrangement;
  document.body.classList.toggle('table-first', tabular);
  pressed('explore', !tabular && !focus);
  pressed('table', tabular);
  show('sheet', sheet);
  show('sheetToggle', !tabular);
  $('sheetToggle').textContent = sheet
    ? 'Close data sheet ↓'
    : 'Open data sheet ↑';
  const count = w.ids.length;
  $('selection').textContent = count
    ? count + ' ' + (count === 1 ? 'node' : 'nodes') + ' selected'
    : 'No selection';
  show('rows', !!count && !selectedOnly);
  show('clear', !!count);
  show('subset', !!count);
  pressed('subset', selectedOnly);
  pressed('edges', source === 'edges');
  pressed('nodes', source === 'nodes');
  show('legend', w.showKey);
  show('analyzeTab', w.showAnalyze);
  for (const tab of ['style', 'inspect', 'analyze']) {
    show(tab + 'Panel', w.tab === tab);
    pressed(tab + 'Tab', w.tab === tab);
  }
  for (const field of ['color', 'size', 'labels', 'scale', 'opacity', 'layout'])
    $(field).value = w[field];
  $('scaleValue').textContent = Number(w.scale).toFixed(2) + '×';
  $('showKey').checked = w.showKey;
  $('showAnalyze').checked = w.showAnalyze;
  if (!count)
    $('attributes').textContent =
      'Pick a station on the graph or in the node table.';
  else if (count === 1) {
    const n = nodes[w.ids[0]];
    facts($('attributes'), [
      ['Station', n.name],
      ['Habitat', habitats[n.group]],
      ['Degree', n.degree],
    ]);
  } else
    facts($('attributes'), [
      ['Stations', count],
      ['Habitats', new Set(w.ids.map((i) => nodes[i].group)).size],
    ]);
  const scope =
    $('scope').value === 'Selected nodes'
      ? nodes.filter((n) => w.ids.includes(n.id))
      : nodes;
  facts($('summary'), [
    ['Stations', scope.length],
    [
      'Mean degree',
      scope.length
        ? (scope.reduce((a, n) => a + n.degree, 0) / scope.length).toFixed(1)
        : '—',
    ],
    [
      'Highest degree',
      scope.length ? Math.max(...scope.map((n) => n.degree)) : '—',
    ],
  ]);
  renderGraph();
  if (sheet) renderSheet();
  if (persist) save();
}
for (const tab of ['style', 'inspect', 'analyze'])
  $(tab + 'Tab').onclick = () => {
    w.tab = tab;
    update();
  };
function arrange(view) {
  w.arrangement = view;
  cardOpen = false;
  document.body.classList.remove('tools-open');
  history.replaceState(null, '', '#' + view);
  update();
}
window.addEventListener('hashchange', () => {
  const view = location.hash.slice(1);
  if (['explore', 'table', 'focus'].includes(view)) arrange(view);
});
for (const view of ['explore', 'table']) $(view).onclick = () => arrange(view);
$('arrangement').onchange = () => {
  arrange($('arrangement').value);
  $('preferences').close();
};
for (const field of ['color', 'size', 'labels', 'scale', 'opacity', 'layout'])
  $(field).oninput = () => {
    w[field] =
      $(field).type === 'range' ? Number($(field).value) : $(field).value;
    update();
  };
for (const field of ['showKey', 'showAnalyze'])
  $(field).onchange = () => {
    w[field] = $(field).checked;
    if (!w.showAnalyze && w.tab === 'analyze') w.tab = 'style';
    update();
  };
for (const [id, factor] of [
  ['plus', 1.2],
  ['minus', 1 / 1.2],
  ['fit', 0],
])
  $(id).onclick = () => {
    w.zoom = factor ? Math.max(0.5, Math.min(2.5, w.zoom * factor)) : 1;
    update();
  };
$('clear').onclick = () => {
  w.ids = [];
  selectedOnly = false;
  update();
};
$('rows').onclick = () => {
  w.sheet = true;
  source = 'nodes';
  selectedOnly = true;
  $('find').value = '';
  update();
};
$('sheetToggle').onclick = () => {
  w.sheet = !w.sheet;
  update();
};
for (const type of ['nodes', 'edges'])
  $(type).onclick = () => {
    source = type;
    update();
  };
$('subset').onclick = () => {
  selectedOnly = !selectedOnly;
  update();
};
$('find').oninput = renderSheet;
$('scope').onchange = () => update(false);
$('tools').onclick = () => {
  document.body.classList.add('tools-open');
  $(w.tab + 'Tab').focus();
};
function closeTools() {
  document.body.classList.remove('tools-open');
  cardOpen = false;
  update(false);
  $(w.arrangement === 'focus' ? 'commands' : 'tools').focus();
}
$('closeDock').onclick = closeTools;
document.addEventListener('keydown', (e) => {
  if (
    e.key === 'Escape' &&
    !document.querySelector('dialog[open]') &&
    document.body.classList.contains('tools-open')
  )
    closeTools();
});
$('custom').onclick = () => $('preferences').showModal();
function switchTo(index) {
  library.active = index;
  w = library.docs[index];
  selectedOnly = false;
  source = 'nodes';
  $('find').value = '';
  $('scope').selectedIndex = 0;
  history.replaceState(null, '', '#' + w.arrangement);
  cardOpen = false;
  $('picker').close();
  update();
}
$('workspace').onclick = () => {
  $('list').replaceChildren();
  library.docs.forEach((doc, i) => {
    const b = document.createElement('button');
    b.textContent = doc.name;
    b.setAttribute('aria-current', String(i === library.active));
    b.onclick = () => switchTo(i);
    $('list').append(b);
  });
  $('picker').showModal();
};
$('copyForm').onsubmit = (e) => {
  e.preventDefault();
  const name = $('newName').value.trim();
  if (!name) return;
  library.docs.push({ ...structuredClone(w), name });
  $('newName').value = '';
  switchTo(library.docs.length - 1);
};
function openCard(tab) {
  w.tab = tab;
  cardOpen = true;
  document.body.classList.add('tools-open');
  update();
  $(tab + 'Tab').focus();
}
$('hideCard').onclick = () => {
  cardOpen = false;
  document.body.classList.remove('tools-open');
  update();
  $('commands').focus();
};
const commands = [
  ['Style nodes and labels', () => openCard('style')],
  ['Inspect selection', () => openCard('inspect')],
  ['Analyze degree', () => openCard('analyze')],
  [
    'Open data sheet',
    () => {
      w.sheet = true;
      update();
    },
  ],
  ['Return to Explore', () => arrange('explore')],
];
function matchCommands() {
  const matches = $('matches');
  matches.replaceChildren();
  for (const [title, act] of commands) {
    if (title === 'Analyze degree' && !w.showAnalyze) continue;
    if (!title.toLowerCase().includes($('query').value.toLowerCase().trim()))
      continue;
    const b = document.createElement('button');
    b.textContent = title;
    b.onclick = () => {
      $('paletteDialog').close();
      act();
    };
    matches.append(b);
  }
  if (!matches.childElementCount) matches.textContent = 'No matching commands';
}
$('commands').onclick = () => {
  $('query').value = '';
  matchCommands();
  $('paletteDialog').showModal();
  $('query').focus();
};
$('query').oninput = matchCommands;
$('query').onkeydown = (e) => {
  if (e.key === 'Enter') $('matches').querySelector('button')?.click();
};
document.addEventListener('keydown', (e) => {
  if (
    w.arrangement === 'focus' &&
    e.key === '/' &&
    !document.querySelector('dialog[open]') &&
    !['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)
  ) {
    e.preventDefault();
    $('commands').click();
  }
});
update();
