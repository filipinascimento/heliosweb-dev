import { el, button, fold } from './catalog.js';

const label = (row) =>
  row.querySelector('.helios-ui-label__title')?.textContent || '';
const blocks = (root) =>
  [...root.querySelectorAll('.helios-ui-subpanel')].filter(
    (b) => !root.contains(b.parentElement.closest('.helios-ui-subpanel')),
  );
const blockTitle = (b) =>
  b.querySelector('.helios-ui-subpanel__label').textContent;
const title = (text) => el('h3', text, 'section-title');
function tier(root, common, caption) {
  const rows = [...root.querySelectorAll('.helios-ui-row')];
  const extra = rows.filter((row) => !common.includes(label(row)));
  if (!extra.length) return root;
  const controls = el('div');
  controls.append(root, fold(caption, ...extra));
  return controls;
}
// Move the native controls with their existing bindings. Opening a palette never enables an effect.
function effectGroup(panel, name, common, moreLabel) {
  const section = el('section', null, 'effect-group');
  const head = el('div', null, 'effect-heading');
  head.append(el('h3', name), panel.querySelector('.helios-ui-subpanel__header-controls'));
  const rows = [...panel.querySelectorAll('.helios-ui-row')];
  const advanced = rows.filter(row => !common.includes(label(row)));
  section.append(head, ...rows.filter(row => common.includes(label(row))));
  if (advanced.length) section.append(fold(moreLabel, ...advanced));
  return section;
}

export function nativeViews(h, ui) {
  const raw = {},
    readers = new Map();
  const scene = ui.createDemoPanel({ dock: 'free', dataPanelDock: 'free' });
  raw.scene = scene;
  raw.data = scene.dataPanel;
  for (const [key, name] of Object.entries({
    mapper: 'Mappers',
    layout: 'Layout',
    legends: 'Legends',
    selection: 'Selection',
    filter: 'Filter',
    inspector: 'Inspector',
    camera: 'Camera',
    metrics: 'Metrics',
    debug: 'Debug',
  }))
    raw[key] = ui['create' + name + 'Panel']({ dock: 'free', editable: true });
  for (const p of Object.values(raw)) p.element.hidden = true;
  const bodies = Object.fromEntries(
    Object.entries(raw).map(([k, p]) => [k, p.body.firstElementChild]),
  );
  const tabs = (key, id) =>
    bodies[key].querySelector('[data-tab-id="' + id + '"]').firstElementChild;
  const dataTabs = Object.fromEntries(
    ['network', 'figure', 'attributes', 'session'].map((id) => [
      id,
      bodies.data.querySelector('[data-tab-id="' + id + '"]')
        ?.firstElementChild,
    ]),
  );
  const dataButtons = [
    ...bodies.data.querySelector('.helios-ui-tabs__bar-left').children,
  ];
  const activateData = (id) =>
    dataButtons.find((b) => b.textContent.toLowerCase() === id)?.click();
  const appearance = tabs('scene', 'appearance'),
    mainScene = appearance.firstElementChild;
  const objects = Object.fromEntries(
    blocks(appearance).map((b) => [blockTitle(b), b]),
  );
  const sceneControls = [title('Canvas'), mainScene,
    effectGroup(objects.Shaded, 'Shading', ['Light Direction', 'Light Color', 'Diffuse'], 'Material & targets')];
  if (objects['Ambient Occlusion']) {
    sceneControls.push(effectGroup(objects['Ambient Occlusion'], 'Ambient occlusion',
      ['Strength', 'Radius', 'Quality'], 'Sampling & targets'));
  }
  const geometry = (name) =>
    objects[name].querySelector('.helios-ui-subpanel__body').firstElementChild;
  const nodes = geometry('Nodes'),
    edges = geometry('Edges');
  const labelControls = tier(
    tabs('scene', 'labels'),
    ['Labels', 'Source', 'Font Size Scale', 'Fill'],
    'Typography, placement & label budget',
  );
  const advancedScene = tabs('scene', 'advanced');
  const localBase = { nodes: [], edges: [] };
  for (const row of advancedScene.querySelectorAll('.helios-ui-row')) {
    const t = label(row);
    if (
      ['Node Size Base', 'Node Opacity Base', 'Outline Width Base'].includes(t)
    )
      localBase.nodes.push(row);
    if (
      ['Edge Width Base', 'Edge Opacity Base', 'Edge Endpoint Trim'].includes(t)
    )
      localBase.edges.push(row);
  }
  for (const rows of Object.values(localBase)) for (const r of rows) r.remove();
  const legends = tier(
    bodies.legends,
    [
      'Visible',
      'Node Colors',
      'Edge Colors',
      'Label Colors',
      'Node Sizes',
      'Edge Widths',
      'Density',
    ],
    'Position, scale & text limits',
  );
  const selectStyle = blocks(bodies.selection).find(
    (b) => blockTitle(b) === 'Style',
  );
  const emphasis = selectStyle.querySelector(
    '.helios-ui-subpanel__body',
  ).firstElementChild;
  selectStyle.remove();
  const metrics = blocks(bodies.metrics);
  const mapper = bodies.mapper,
    channelPick = mapper.querySelector('[aria-label="Visual channel"]');
  const modeButtons = [
    ...mapper.querySelector('.helios-ui-tabs__bar-left').children,
  ];
  modeButtons[0].parentElement.hidden = true;
  const mapTypes = { nodes: 'node', edges: 'edge', labels: 'label' };
  const activeChannel = new Map();
  function mapPage(key) {
    modeButtons
      .find((b) => b.getAttribute('aria-label')?.toLowerCase() === key)
      .click();
    if (key === 'density') return [mapper];
    const wrap = el('div'),
      mode = mapTypes[key];
    const mappings = el('div');
    wrap.append(mappings);
    const editor = el('div', null, 'channel-editor');
    const channels = new Map();
    let opened = null;
    function edit(channel) {
      if (opened) channels.get(opened).row.setAttribute('aria-expanded', 'false');
      editor.remove();
      if (opened === channel) {
        opened = null;
        activeChannel.set(key, null);
        return;
      }
      opened = channel;
      activeChannel.set(key, channel);
      channelPick.value = channel;
      channelPick.dispatchEvent(new Event('change'));
      const { row } = channels.get(channel);
      row.setAttribute('aria-expanded', 'true');
      row.after(editor);
      editor.append(mapper);
    }
    for (const option of channelPick.options) {
      const id = option.value;
      const row = button('', () => edit(id), 'assignment');
      const value = el('span');
      row.append(el('span', option.textContent), value);
      row.setAttribute('aria-expanded', 'false');
      channels.set(id, { row, value });
      mappings.append(row);
    }
    function draw() {
      for (const [id, {value}] of channels) {
        const cfg = h.behavior.mappers.getChannelConfig(mode, id);
        const attr = [cfg?.attributes].flat().filter(Boolean).join(', ');
        value.textContent = attr.startsWith('@node.') ? 'Node ' + attr.slice(6)
          : attr || (cfg?.type === 'constant' ? 'Fixed value' : cfg?.type) || 'Default';
      }
    }
    draw();
    const initial = activeChannel.has(key) ? activeChannel.get(key) : channels.keys().next().value;
    if (channels.has(initial)) edit(initial);
    readers.set('mapping', draw);
    readers.set('editColor', () => {
      if (opened !== 'color') edit('color');
      channels.get('color').row.focus();
    });
    if (key === 'labels') return [labelControls, wrap];
    if (key === 'edges')
      return [
        wrap,
        title('Geometry & scale'),
        edges,
        fold('Base values & endpoint trim', ...localBase.edges),
      ];
    return [
      wrap,
      title('Scale'),
      nodes,
      fold('Base values', ...localBase.nodes),
    ];
  }
  // Dynamic layout bindings are replaced by the native layout editor on algorithm change.
  const layout = bodies.layout,
    bindings = layout.querySelector('.helios-ui-layout__bindings');
  const tuning = el('details', null, 'fold');
  tuning.append(el('summary', 'Solver, sampling & convergence'));
  const simple = [
    'Gravity',
    'Repulsion',
    'Attraction',
    'Link distance',
    'Output scale',
  ];
  function tagBindings() {
    for (const row of bindings?.querySelectorAll('.helios-ui-row') || [])
      row.classList.toggle('solver-extra', !simple.includes(label(row)));
  }
  if (bindings) {
    new MutationObserver(tagBindings).observe(bindings, {
      childList: true,
      subtree: true,
    });
    tagBindings();
    layout.append(tuning);
    tuning.ontoggle = () => layout.classList.toggle('solver-open', tuning.open);
  }
  h.behavior.mappers.on('change', () => {
    if (mapper.isConnected && channelPick.options.length)
      readers.get('mapping')?.();
  });
  function openMetric(section) {
    const b = section.querySelector('.helios-ui-subpanel__header');
    if (b.getAttribute('aria-expanded') === 'false') b.click();
  }
  for (const [root, names] of [
    [bodies.camera, ['Auto Fit', 'Animation']],
    [emphasis, ['Interaction', 'Selected']],
    [bodies.selection, ['Selectors']],
  ]) {
    for (const block of blocks(root)) if (names.includes(blockTitle(block))) openMetric(block);
  }
  // A method selector lets the user compare algorithms without hunting through closed panels.
  const methodPicker = el('select', null, 'field');
  methodPicker.setAttribute('aria-label', 'Measure');
  const methods = metrics.filter(block => !['Communities (Leiden)', 'Dimensionality'].includes(blockTitle(block)));
  for (const block of methods) methodPicker.append(new Option(blockTitle(block), blockTitle(block)));
  const methodView = el('div', null, 'method-view');
  const measureLabel = el('label', 'Measure');
  measureLabel.append(methodPicker);
  function showMethod() {
    const block = methods.find(item => blockTitle(item) === methodPicker.value);
    openMetric(block);
    methodView.replaceChildren(measureLabel, block);
  }
  methodPicker.onchange = showMethod;
  showMethod();
  for (const row of dataTabs.figure.querySelectorAll('.helios-ui-row')) {
    if (label(row) === 'Custom') row.classList.add('custom-figure-size');
  }
  const figure = tier(
    dataTabs.figure,
    ['Format', 'SVG content', 'Size', 'Custom'],
    'Layers, transparency & resolution',
  );
  const figureOptions = figure.querySelector('details.fold');
  let userChoseFigureOptions = false;
  figureOptions.querySelector('summary').addEventListener('click', () => {
    userChoseFigureOptions = true;
  });
  function fitFigureOptions() {
    if (userChoseFigureOptions || !figure.isConnected) return;
    const module = figure.closest('.module');
    const content = module.querySelector('.module-content');
    const dockedSide = ['left', 'right'].includes(module.dataset.dock);
    figureOptions.open = matchMedia('(min-width: 801px)').matches && dockedSide;
    if (!figureOptions.open) return;
    const dock = module.parentElement;
    const occupied = [...dock.children].filter(el => el !== module)
      .reduce((height, el) => height + el.offsetHeight + 6, 0);
    const budget = parseFloat(getComputedStyle(dock).maxHeight);
    const available = Number.isFinite(budget) ? budget : innerHeight - 16;
    if (content.scrollHeight + module.querySelector('.module-head').offsetHeight +
        module.querySelector('.tabs').offsetHeight + occupied + 4 > available)
      figureOptions.open = false;
  }
  function view(key, tab) {
    if (key === 'style') {
      if (tab === 'legends') return [legends];
      return mapPage(tab);
    }
    if (key === 'data' && tab === 'network') {
      return [dataTabs.network];
    }
    if (key === 'data' && tab === 'fields') {
      return [dataTabs.attributes];
    }
    if (key === 'explore' && tab === 'inspect') {
      const p = raw.inspector;
      p.setCollapsed(false);
      p.element.hidden = false;
      p.element.classList.add('embedded-inspector');
      return [p.element];
    }
    if (key === 'explore')
      return [
        { select: bodies.selection, filter: bodies.filter, states: emphasis }[
          tab
        ],
      ];
    if (key === 'scene')
      return {
        canvas: sceneControls,
        advanced: [advancedScene],
        debug: [bodies.debug],
      }[tab];
    if (key === 'motion') return [tab === 'layout' ? layout : bodies.camera];
    if (key === 'analyze') {
      if (tab === 'metrics') return [methodView];
      const chosen = metrics.filter((b) =>
        tab === 'community'
          ? blockTitle(b).includes('Leiden')
          : tab === 'dimension'
            ? blockTitle(b) === 'Dimensionality'
            : !['Communities (Leiden)', 'Dimensionality'].includes(
                blockTitle(b),
              ),
      );
      if (chosen.length === 1) openMetric(chosen[0]);
      return chosen;
    }
    if (key === 'output' && tab === 'figure') {
      activateData('figure');
      requestAnimationFrame(fitFigureOptions);
      return [figure];
    }
    return [];
  }
  const parts = new Map([
    ['shading', sceneControls[2]], ['camera', bodies.camera], ['filters', bodies.filter], ['legends', legends],
  ]);
  if (objects['Ambient Occlusion']) parts.set('occlusion', sceneControls[3]);
  return {
    parts, view,
    debug: bodies.debug,
    editColor: () => readers.get('editColor')?.(),
    leave(key, tab) {
      if (key === 'explore' && tab === 'inspect')
        raw.inspector.element.hidden = true;
      if (key === 'output' && tab === 'figure') activateData('network');
    },
    session: dataTabs.session,
  };
}
