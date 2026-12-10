import HeliosNetwork from '/docs/assets/vendor/helios/helios-network.js';
import { Helios, HeliosUI } from '/docs/assets/vendor/helios/helios-web.es.js';
import { sampleNetwork as sample } from './topics.js';
import {
  action,
  mappingView,
  sheetView,
  distribution,
  importStudy,
  analysisStudy,
  documentStudy,
} from './modules.js';

const $ = (id) => document.getElementById(id);
const names = {
  shelf: 'Shelf',
  wiring: 'Mapping bench',
  ledger: 'Data ledger',
  embed: 'Single-panel embed',
};
const groups = {
  Workspace: {
    documents: 'Workspace documents',
    summary: 'Mapping summary',
    connections: 'Mapping connections',
    sheet: 'Topic sheet',
    importPreview: 'Import preview',
    data: 'Data and figure export',
  },
  Visuals: {
    mappers: 'Mappers',
    scene: 'Scene and labels',
    legends: 'Legends',
    layout: 'Layout',
  },
  Explore: {
    distribution: 'Degree distribution',
    analysis: 'Network analysis',
    inspector: 'Inspector',
    filter: 'Filter',
    selection: 'Selection',
    camera: 'Camera',
  },
  Diagnostics: { metrics: 'Metrics', debug: 'Debug' },
};
const titles = Object.assign({}, ...Object.values(groups));
const factories = {
  mappers: 'Mappers',
  legends: 'Legends',
  layout: 'Layout',
  inspector: 'Inspector',
  filter: 'Filter',
  selection: 'Selection',
  camera: 'Camera',
  metrics: 'Metrics',
  debug: 'Debug',
};
const presets = {
  shelf: [['summary', 'free', 226]],
  wiring: [
    ['connections', 'left', 282],
    ['mappers', 'right', 318],
  ],
  ledger: [
    ['sheet', 'left', 415],
    ['distribution', 'right', 240],
    ['inspector', 'right', 240],
  ],
  embed: [['mappers', 'right', 318]],
};
const embedded = location.hash === '#embed';
const params = new URLSearchParams(location.search);
const panels = new Map(),
  visible = new Set(),
  refresh = new Map();
let ui, h, network, active, fieldColorConfig;
const compact = () => innerWidth < 780;
const keyFromHash = () =>
  Object.hasOwn(names, location.hash.slice(1))
    ? location.hash.slice(1)
    : 'shelf';

function dialog(title) {
  $('menu-title').textContent = title;
  const list = $('choices');
  list.replaceChildren();
  if (!$('menu').open) $('menu').showModal();
  return list;
}
function close() {
  $('menu').close();
}
$('dismiss').onclick = close;
$('menu').onclick = (e) => {
  if (e.target === $('menu')) close();
};
function placement(key) {
  const list = dialog(titles[key]);
  for (const [id, label] of [
    ['left', 'Attach left'],
    ['right', 'Attach right'],
    ['free', 'Float over graph'],
    ['close', 'Put away'],
  ]) {
    if (compact() && ['left', 'right'].includes(id)) continue;
    list.append(
      action(label, () => {
        close();
        if (id === 'close') park(key);
        else show(key, id);
      }),
    );
  }
}
function register(key, p) {
  panels.set(key, p);
  const btn = action('⋯', () => placement(key));
  btn.className = 'place';
  btn.title = 'Place ' + titles[key];
  btn.setAttribute('aria-label', btn.title);
  btn.onpointerdown = (e) => e.stopPropagation();
  if (!embedded) p.actionsEl?.prepend(btn);
  p.element.dataset.studyModule = key;
  return p;
}
function park(key) {
  const p = panels.get(key);
  if (!p) return;
  p.element.hidden = true;
  p.setDock('free');
  visible.delete(key);
}
function ensure(key) {
  if (panels.has(key)) return panels.get(key);
  if (key === 'data' || key === 'scene') {
    const scene = ui.createDemoPanel({ dock: 'free', dataPanelDock: 'free' });
    register('scene', scene);
    register('data', scene.dataPanel);
    park('scene');
    park('data');
    return panels.get(key);
  }
  if (factories[key])
    return register(
      key,
      ui['create' + factories[key] + 'Panel']({ dock: 'free', editable: true }),
    );
  const open = (k, channel) => {
    const panel = visible.has(k)
      ? panels.get(k)
      : show(k, compact() ? 'free' : 'right');
    panel.setCollapsed(false);
    if (!channel) return;
    const tab = channel.mode === 'node' ? 'Nodes' : 'Edges';
    panel.body.querySelector('button[aria-label="' + tab + '"]').click();
    const picker = panel.body.querySelector(
      'select[aria-label="Visual channel"]',
    );
    picker.value = channel.key;
    picker.dispatchEvent(new Event('change', { bubbles: true }));
    picker.focus();
  };
  let view;
  if (key === 'distribution') view = distribution(h, network, sample);
  else if (key === 'documents') view = documentStudy(sample);
  else if (key === 'analysis') view = analysisStudy();
  else if (key === 'importPreview') view = importStudy();
  else
    view =
      key === 'sheet'
        ? sheetView(h, network, sample, () => {
            if (!visible.has('inspector')) open('inspector');
          })
        : mappingView(h, key === 'connections', open, fieldColorConfig);
  const p = register(
    key,
    ui.createPanel({
      id: 'study-' + key,
      title: titles[key],
      dock: 'free',
      content: view.body,
      persistencePath: false,
    }),
  );
  refresh.set(key, view.refresh);
  return p;
}
function show(key, dock = 'free', width) {
  const p = ensure(key);
  const w = Math.min(width || p.width || 296, innerWidth - 24);
  if (compact()) dock = 'free';
  const y = key === 'summary' ? Math.max(14, innerHeight - 270) : 16;
  p.element.hidden = false;
  visible.add(key);
  p.restoreState({ dock, width: w, position: { x: 14, y }, collapsed: false });
  refresh.get(key)?.();
  return p;
}
function setPreset() {
  active = keyFromHash();
  if ((active === 'embed') !== embedded) {
    location.reload();
    return;
  }
  for (const key of [...visible]) park(key);
  $('current').textContent = names[active];
  document.body.dataset.arrangement = active;
  document.title = names[active] + ' · Helios panel studies';
  const entries = presets[active];
  for (const [key, side, width] of entries) {
    if (compact() && key !== entries[0][0]) continue;
    const p = show(key, compact() ? 'free' : side, width);
    if (compact() && active !== 'embed') {
      p.setPosition(12, Math.max(12, innerHeight - 145));
      p.setCollapsed(true);
      // Expanded sheets need to be reachable from the top on a phone.
      p.collapseButton?.addEventListener(
        'click',
        () => {
          if (!p.collapsed()) p.setPosition(12, 12);
        },
        { once: true },
      );
    }
  }
  $('pod').hidden = embedded;
  requestAnimationFrame(() =>
    requestAnimationFrame(() =>
      h.requestFrameNetwork({ animate: false, paddingPx: compact() ? 35 : 60 }),
    ),
  );
}
function catalog() {
  const list = dialog('Panels');
  const input = document.createElement('input');
  input.type = 'search';
  input.placeholder = 'Find a panel';
  input.setAttribute('aria-label', 'Find a panel');
  list.append(input);
  const sections = [];
  for (const [name, items] of Object.entries(groups)) {
    const title = document.createElement('h3');
    title.textContent = name;
    list.append(title);
    const buttons = [];
    for (const [key, label] of Object.entries(items)) {
      const b = action(label, () => {
        close();
        show(key, compact() ? 'free' : 'right');
      });
      if (visible.has(key)) {
        const tick = document.createElement('span');
        tick.textContent = 'Open';
        b.append(tick);
      }
      list.append(b);
      buttons.push([label, b]);
    }
    sections.push([title, buttons]);
  }
  input.oninput = () => {
    for (const [title, buttons] of sections) {
      for (const [label, b] of buttons)
        b.hidden = !label.toLowerCase().includes(input.value.toLowerCase());
      title.hidden = buttons.every(([, b]) => b.hidden);
    }
  };
  input.focus();
}
function arrangements() {
  const list = dialog('Research topics · Workspace');
  list.append(
    action('Workspace documents', () => {
      close();
      show('documents', compact() ? 'free' : 'left');
    }),
  );
  for (const [id, label] of Object.entries(names)) {
    list.append(
      action(label, () => {
        close();
        if (id === 'embed') location.hash = 'embed';
        else if (active === id) setPreset();
        else location.hash = id;
      }),
    );
  }
  const savedKey = 'helios-panel-study:' + active;
  list.append(
    action('Save this arrangement on this device', () => {
      const data = {
        order: ui.panelManager.serializeState(),
        panels: Object.fromEntries(
          [...visible].map((key) => [key, panels.get(key).serializeState()]),
        ),
      };
      localStorage.setItem(savedKey, JSON.stringify(data));
      close();
    }),
  );
  if (localStorage.getItem(savedKey))
    list.append(
      action('Restore saved arrangement', () => {
        const data = JSON.parse(localStorage.getItem(savedKey));
        close();
        for (const key of [...visible]) park(key);
        for (const [key, state] of Object.entries(data.panels))
          show(key, state.dock, state.width).restoreState(state);
        ui.panelManager.restoreState(data.order);
      }),
    );
  const a = document.createElement('a');
  a.href =
    'https://github.com/filipinascimento/heliosweb-dev/blob/main/concepts/workspace/panels/design.md';
  a.textContent = 'Design notes and feature inventory';
  list.append(a);
}
async function start() {
  const { groups: fields, nodes, edges } = sample;
  network = await HeliosNetwork.create({
    directed: false,
    initialNodes: nodes.length,
    initialEdges: edges.length,
  });
  const ids = new Map(nodes.map((n, i) => [n.id, i]));
  network.addEdges(
    Uint32Array.from(
      edges.flatMap((e) => [ids.get(e.source), ids.get(e.target)]),
    ),
  );
  network.nodeAttribute(
    'Field',
    nodes.map((n) => fields[n.group].name),
    { type: 'string' },
  );
  network.categorizeNodeAttribute('Field', { sortOrder: 'alphabetical' });
  network.nodeAttribute(
    'Topic',
    nodes.map((n) => n.name),
    { type: 'string' },
  );
  network.nodeAttribute(
    'Degree',
    nodes.map((n) => n.degree),
  );
  network.edgeAttribute(
    'Weight',
    edges.map((e) => e.weight),
  );
  network.nodeAttribute(
    '_helios_visuals_position',
    nodes.map((n) => [n.x - 420, 250 - n.y, 0]),
    { type: 'float', dimension: 3 },
  );
  h = new Helios(network, {
    container: $('graph'),
    mode: '2d',
    renderer: params.get('renderer') || undefined,
    ui: false,
    session: false,
    quickControls: embedded ? false : { areaSelection: true },
    layout: { type: 'static' },
  });
  await h.ready;
  h.behavior.interface.update({
    fullscreenBreakpoint: 0,
    compactBreakpoint: 0,
  });
  h.background('#101319');
  const palette = ['#78afff', '#bb9af7', '#ffaf64', '#69cdb6', '#ef8fa7'];
  fields.forEach((field, i) => (field.color = palette[i]));
  const entries = network.getNodeAttributeCategoryDictionary('Field').entries;
  h.behavior.mappers.setChannelConfig('node', 'color', {
    type: 'categorical',
    attributes: 'Field',
    domain: entries.map((e) => e.id),
    range: entries.map(
      (e) => palette[fields.findIndex((g) => g.name === e.label)],
    ),
    meta: { categorical: { preferScheme: false } },
  });
  fieldColorConfig = h.behavior.mappers.getChannelConfig('node', 'color');
  h.nodeMapper.channel('size').from('Degree').linear([1, 18], [4, 13]).done();
  h.edgeMapper
    .channel('width')
    .from('Weight')
    .linear([1, 8], [0.7, 1.7])
    .done();
  h.nodeSizeBase(0).nodeSizeScale(1).edgeWidthBase(0).edgeWidthScale(1);
  h.labels({
    mode: 'auto',
    source: 'Topic',
    fallbackSources: [],
    maxVisible: 5,
    minScreenRadiusPx: 0,
  });
  h.legends({ showNodeColor: true, showNodeSize: false, showEdgeWidth: false });
  ui = new HeliosUI({ helios: h, allowDrag: true, theme: 'dark' });
  ui.panelManager.onDockMetricsChange((insets) => {
    if (!compact()) h.layers.setViewportInsets(insets);
  });
  h.behavior.selection.on('change', (e) => {
    if (
      visible.has('sheet') &&
      !String((e.detail || e).reason).includes('hover')
    )
      refresh.get('sheet')?.();
  });
  h.on('network:replaced', () => {
    for (const fn of refresh.values()) fn();
  });
  for (const btn of document.querySelectorAll('[data-launch]'))
    btn.onclick = () => show(btn.dataset.launch, compact() ? 'free' : 'right');
  $('switch').onclick = arrangements;
  $('panels').onclick = catalog;
  window.addEventListener('hashchange', setPreset);
  setPreset();
  $('status').hidden = true;
  document.body.dataset.ready = 'true';
}
start().catch((error) => {
  $('status').textContent = 'Could not open the study: ' + error.message;
  console.error(error);
});
