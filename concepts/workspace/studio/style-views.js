import { el } from './catalog.js';
import { attributeTypeLabel } from './attribute-types.js';
import { lightDirection } from './light-direction.js';
import { palettePicker } from './palette-picker.js';
import { mappingBoard } from './mapping-board.js';
import { colormaps } from '/docs/assets/vendor/helios/helios-web.es.js';

const channels = {
  nodes: {
    color: 'Color',
    size: 'Size',
    shape: 'Shape',
    outline: 'Outline width',
    outlineColor: 'Outline color',
    position: 'Position',
  },
  edges: { color: 'Color', width: 'Width', opacity: 'Opacity', decoration: 'Decoration' },
  labels: {
    color: 'Text color',
    size: 'Font size',
    weight: 'Font weight',
    style: 'Font style',
    outline: 'Outline width',
    outlineColor: 'Outline color',
  },
};
const values = {
  shape: ['Circle', 'Square', 'Diamond', 'Triangle', 'Cross', 'Star', 'Wye'],
  decoration: ['Solid', 'Dashed', 'Arrow', 'Dashed arrow'],
  weight: ['Normal', 'Bold', '100', '200', '300', '400', '500', '600', '700', '800', '900'],
  style: ['Normal', 'Italic'],
};
const collection = Object.entries(colormaps).flatMap(([family, maps]) =>
  Object.entries(maps).map(([key, desc]) => ({
    key,
    family,
    label: key.replace(/^(interpolate|scheme|CET_|cmasher_)/, ''),
    desc,
  })),
);
const presets = ['Stable', 'Balanced', 'Responsive'];
const topicColors = ['#ef8fa7', '#ffaf64', '#bb9af7', '#69cdb6', '#78afff'];

function fields(h, scope) {
  return (
    scope === 'edges' ? h.network.getEdgeAttributeNames() : h.network.getNodeAttributeNames()
  ).filter((name) => !name.startsWith('_'));
}
function rows(ui, prefix) {
  const key = (name) => prefix + '.' + name;
  return {
    n: (label, name, initial, opts = {}) => ui.row(label, ui.number(key(name), initial, opts)),
    s: (label, name, choices, initial, change) =>
      ui.row(label, ui.select(key(name), choices, initial, change)),
    t: (label, name, initial) => ui.row(label, ui.toggle(key(name), initial)),
    c: (label, name, initial) => ui.row(label, ui.color(key(name), initial)),
    x: (label, name, initial) => ui.row(label, ui.text(key(name), initial)),
    seg: (label, name, choices, initial, change) =>
      ui.row(label, ui.segment(key(name), choices, initial, change)),
  };
}

const divergingPresets = new Set([
  'interpolateBrBG',
  'interpolatePRGn',
  'interpolatePiYG',
  'interpolatePuOr',
  'interpolateRdBu',
  'interpolateRdGy',
  'interpolateRdYlBu',
  'interpolateRdYlGn',
  'interpolateSpectral',
  ...[
    'copper',
    'emergency',
    'fusion',
    'guppy',
    'holly',
    'iceburn',
    'infinity',
    'neutral',
    'pride',
    'prinsenvlag',
    'redshift',
    'seasons',
    'viola',
    'voltage',
    'waterlily',
    'watermelon',
  ].map((key) => 'cmasher_' + key),
]);
function palette(ui, prefix, categorical, currentColors, { diverging = false, defaultMap } = {}) {
  const choices = collection.filter(
    (p) =>
      (categorical || !p.desc.isScheme) &&
      (!diverging || divergingPresets.has(p.key) || /^CET_D\d|(?:^|[-_:])Diverg/i.test(p.key)),
  );
  const initial =
    choices.find((p) => p.key === defaultMap)?.key ||
    (categorical
      ? choices.find((p) => p.key === 'category18')?.key
      : diverging
        ? 'interpolateRdBu'
        : 'interpolateViridis');
  if (currentColors?.length) choices.unshift({key: 'current', label: 'Workspace colors', colors: currentColors});
  return palettePicker(ui, prefix + '.palette', choices, currentColors?.length ? 'current' : initial, categorical);
}
function pair(ui, prefix, first, last) {
  return ui.interval(prefix, [first, last], { allowReverse: !prefix.endsWith('.domain'), step: 'any' });
}

function mapping(ui, h, tab) {
  const root = el('div', null, 'mapping-editor');
  const scope = { nodes: 'node', edges: 'edge', labels: 'label' }[tab];
  const prefix = 'style.' + tab;
  const names = fields(h, tab);
  const getInfo = (name) =>
    h.network[tab === 'edges' ? 'getEdgeAttributeInfo' : 'getNodeAttributeInfo'](name);
  const numeric = (type) => [1, 2, 3, 4, 5, 9, 10].includes(type);
  const aliasDimensions = { color: 4, size: 1, outline: 1, outlineColor: 4, position: 3 };
  function types(channel, attribute) {
    if (attribute === 'Edge state flags') return ['Passthrough'];
    const visual = Object.hasOwn(aliasDimensions, attribute);
    const info =
      attribute === 'Index'
        ? { type: 3, dimension: 1 }
        : visual
          ? { type: 2, dimension: aliasDimensions[attribute] }
          : getInfo(attribute);
    if (!info) return [];
    const dim = info.dimension ?? 1;
    if (channel === 'position') return dim === 3 && numeric(info.type) ? ['Passthrough'] : [];
    if ((info.type === 0 || info.type === 6) && dim === 1) return ['Categories'];
    if (!numeric(info.type)) return [];
    if (channel === 'shape' || channel === 'decoration') {
      if (dim !== 1 || attribute === 'Index') return [];
      return [
        ...(info.type !== 1 ? ['Ranges'] : []),
        ...(channel === 'decoration' ? ['Passthrough'] : []),
      ];
    }
    if (channel === 'style' || channel === 'weight') return [];
    const color = ['color', 'outlineColor'].includes(channel);
    const direct = color
      ? (tab === 'edges' ? [4, 8] : [3, 4]).includes(dim)
      : dim === 1 || (tab === 'edges' && dim === 2);
    return [...(dim === 1 ? [color ? 'Color scale' : 'Scale'] : []), ...(direct ? ['Passthrough'] : [])];
  }
  const currentSpec = (key) => h.behavior.mappers.getChannelConfig(scope, key) || {};
  function defaultSource(key) {
    const config = currentSpec(key);
    const attr = [config.attributes].flat().filter(Boolean)[0];
    if (config.type === 'contrast' || config.type === 'auto-contrast') return 'Contrast with text';
    if (attr === '_helios_visuals_edge_state') return 'Edge state flags';
    if (attr === '$index') return 'Index';
    if (tab === 'labels' && attr === 'color') return 'Node color';
    if (attr) return attr;
    return tab === 'labels' && config.type !== 'constant'
      ? 'Label settings'
      : key === 'position' && config.type !== 'constant'
        ? 'Layout'
        : 'Fixed value';
  }
  let board,
    inspectedAttribute = null;
  function channelSource(key) {
    return ui.get(prefix + '.' + key + '.source', defaultSource(key));
  }
  function choose(key) {
    inspectedAttribute = null;
    ui.set(prefix + '.channel', key);
    draw();
  }
  function connect(key, attr, original) {
    if (attr !== null && !types(key, attr).length) return;
    if (original && key !== original)
      ui.set(prefix + '.' + original + '.source', unassignedSource(original));
    ui.set(prefix + '.' + key + '.source', attr ?? unassignedSource(key));
    choose(key);
  }
  function showEditor(editor) {
    if (root.firstElementChild === board) root.lastElementChild.replaceWith(editor);
    else root.replaceChildren(board, editor);
    board.updateSelection(ui.get(prefix + '.channel', 'color'), inspectedAttribute);
  }
  function attributeOptions(attr) {
    const info = getInfo(attr);
    const controls = [
      ui.row('Data type', el('span', attributeTypeLabel(info.type, info.dimension))),
    ];
    const mapped = el('div', null, 'actions');
    const destinations = el('select');
    destinations.append(new Option('Choose visual…', ''));
    for (const [key, label] of Object.entries(channels[tab])) {
      if (channelSource(key) === attr) mapped.append(ui.action(label, () => choose(key)));
      else if (types(key, attr).length) destinations.append(new Option(label, key));
    }
    if (mapped.childElementCount) controls.push(ui.row('Used by', mapped));
    if (destinations.options.length > 1) {
      destinations.onchange = () => {
        if (destinations.value) connect(destinations.value, attr);
      };
      controls.push(ui.row('Connect to', destinations));
    }
    controls.push(
      ui.action('View attribute data', () => ui.inspectField(tab === 'edges' ? 'edge' : 'node', attr)),
    );
    return ui.group(attr + ' attribute', ...controls);
  }

  function unassignedSource(key) {
    return tab === 'labels' ? 'Label settings' : key === 'position' ? 'Layout' : 'Fixed value';
  }
  function draw() {
    const openDetails = new Set(
      [...root.querySelectorAll('details[open] > summary')].map((el) => el.textContent),
    );
    const channel = ui.get(prefix + '.channel', 'color');
    const spec = currentSpec(channel);
    const id = prefix + '.' + channel;
    const color = channel === 'color' || channel === 'outlineColor';
    const initialSource = defaultSource(channel);
    const localNames =
      tab === 'nodes' ? [...new Set([...names, ...Object.keys(aliasDimensions)])] : names;
    const sources = [
      'Fixed value',
      ...['Index', ...localNames].filter((name) => types(channel, name).length),
    ];
    if (channel === 'position') sources.unshift('Layout');
    if (channel === 'decoration') sources.push('Edge state flags');
    if (tab === 'labels') sources.unshift('Label settings');
    if (tab === 'labels' && color) sources.push('Node color');
    if (tab === 'labels' && channel === 'outlineColor') sources.push('Contrast with text');
    if (tab === 'edges' && channel !== 'decoration') {
      const nodeNames = [...new Set([...fields(h, 'nodes'), ...Object.keys(aliasDimensions)])];
      sources.push(
        ...nodeNames
          .filter((name) => {
            const info = Object.hasOwn(aliasDimensions, name)
              ? { dimension: aliasDimensions[name], type: 2 }
              : h.network.getNodeAttributeInfo(name);
            return info?.type === 2 && info.dimension === (color ? 4 : 1);
          })
          .map((name) => '@node.' + name),
      );
    }
    const source = ui.get(id + '.source', initialSource);
    const r = rows(ui, id);
    board ??= mappingBoard({
      channels: channels[tab],
      readView: (key, initial) => ui.get(prefix + '.board.' + key, initial),
      saveView: (key, value) => ui.set(prefix + '.board.' + key, value),
      attributes: names,
      fieldKind: (name) => {
        const info = getInfo(name);
        if (info?.dimension > 1) return '⟨⟩';
        if (info?.type === 6 || info?.type === 11) return '▦';
        return numeric(info?.type) ? '#' : 'Aa';
      },
      selected: channel,
      sourceFor: channelSource,
      choose,
      chooseAttribute(name) { inspectedAttribute = name; draw(); },
      canConnect: (key, attr) => !!types(key, attr).length,
      connect,
    });
    if (inspectedAttribute) {
      showEditor(attributeOptions(inspectedAttribute));
      return;
    }
    const controls = [
      r.s(
        'Source attribute',
        'source',
        [...new Set([...sources, initialSource])].map((s) => [
          s,
          s.startsWith('@node.') ? 'Node · ' + s.slice(6) : s,
        ]),
        initialSource,
        draw,
      ),
    ];
    const current = Array.isArray(spec.range) ? spec.range : [];
    const discrete = values[channel];
    function valueEditor(key, sample, index = 0) {
      if (discrete)
        return ui.select(id + '.' + key, discrete, sample || discrete[index % discrete.length]);
      if (color)
        return ui.color(
          id + '.' + key,
          typeof sample === 'string' && sample.startsWith('#')
            ? sample
            : topicColors[index % topicColors.length],
        );
      if (channel === 'position') return ui.text(id + '.' + key, '0, 0, 0');
      return ui.number(id + '.' + key, Number.isFinite(sample) ? sample : 1);
    }
    if (source === 'Fixed value') {
      const splitCapable = tab === 'edges' && ['width', 'color', 'opacity'].includes(channel);
      const split = splitCapable && ui.get(id + '.split', 'Shared') === 'Separate';
      if (splitCapable)
        controls.push(r.seg('Endpoints', 'split', ['Shared', 'Separate'], 'Shared', draw));
      if (split)
        controls.push(
          ui.row('Source value', valueEditor('start', spec.value?.source)),
          ui.row('Target value', valueEditor('end', spec.value?.target)),
        );
      else if (channel === 'shape')
        controls.push(
          ui.row('Value', ui.select(id + '.fixed', [...discrete, 'Cycle by node ID'], discrete[0])),
        );
      else controls.push(ui.row('Value', valueEditor('fixed', spec.value)));
      if (color) controls.push(r.n('Alpha', 'alpha', 1, { min: 0, max: 1, step: 0.05 }));
    } else if (source.startsWith('@node.')) {
      controls.push(r.seg('Endpoints', 'ends', ['Both', 'Source', 'Target'], 'Both'));
    } else if (!['Layout', 'Label settings', 'Contrast with text', 'Node color'].includes(source)) {
      const isEdge = tab === 'edges';
      const info = names.includes(source)
        ? h.network[isEdge ? 'getEdgeAttributeInfo' : 'getNodeAttributeInfo'](source)
        : null;
      const category = info?.type === 6;
      const methods = types(channel, source);
      const defaultMethod = methods[0];
      const modeKey = 'method.' + source;
      const method = ui.get(id + '.' + modeKey, defaultMethod);
      controls.push(r.s('Map with', modeKey, methods, defaultMethod, draw));
      if (method === 'Categories') {
        if (info?.type === 0)
          controls.push(
            ui.action('Create categories', () => {
              h.network[isEdge ? 'categorizeEdgeAttribute' : 'categorizeNodeAttribute'](source);
              draw();
            }),
          );
        const entries = category
          ? h.network[
              isEdge ? 'getEdgeAttributeCategoryDictionary' : 'getNodeAttributeCategoryDictionary'
            ](source).entries
          : [];
        const rgba =
          current.length && current.every((c) => typeof c === 'string' && c[0] === '#') ? current : null;
        if (color) controls.push(palette(ui, id, true, rgba));
        const items = document.createElement('div');
        items.style.cssText = 'max-height:164px;overflow:auto';
        const max = ui.get(id + '.cap', 64);
        const order = ui.get(id + '.order', 'Alphabetical');
        const manual = ui.get(id + '.manual', []);
        const sorted = [...entries].sort((a, b) => {
          if (order === 'Frequency') return (b.count || 0) - (a.count || 0);
          if (order === 'Natural') return a.id - b.id;
          if (order === 'Manual' && manual.length) return manual.indexOf(a.id) - manual.indexOf(b.id);
          return a.label.localeCompare(b.label);
        });
        for (const [i, group] of sorted.slice(0, max).entries()) {
          const index = spec.domain?.indexOf(group.id) ?? -1;
          const row = ui.row(group.label, valueEditor('category.' + group.id, current[index], i));
          if (order === 'Manual') {
            const move = (delta) => {
              const next = sorted.map((item) => item.id);
              const neighbor = i + delta;
              if (neighbor < 0 || neighbor >= next.length) return;
              [next[i], next[neighbor]] = [next[neighbor], next[i]];
              ui.set(id + '.manual', next);
              draw();
            };
            const up = ui.action('↑', () => move(-1)),
              down = ui.action('↓', () => move(1));
            up.setAttribute('aria-label', 'Move ' + group.label + ' up');
            down.setAttribute('aria-label', 'Move ' + group.label + ' down');
            const line = document.createElement('div');
            line.style.cssText = 'display:flex;align-items:center';
            row.style.flex = '1';
            line.append(row, up, down);
            items.append(line);
          } else items.append(row);
        }
        controls.push(
          ui.more(
            'Category assignments',
            items,
            ui.row('Other values', valueEditor('other')),
            r.s(
              'Order',
              'order',
              ['Frequency', 'Alphabetical', 'Natural', 'Manual'],
              'Alphabetical',
              draw,
            ),
            r.n('Maximum categories', 'cap', 64, { min: 1 }),
            ...(!color && !discrete
              ? [
                  ui.row('Distribute over', pair(ui, id + '.categoryRange', 1, 8)),
                  r.seg('Direction', 'direction', ['Ascending', 'Descending'], 'Ascending'),
                ]
              : []),
          ),
        );
      } else if (method === 'Ranges') {
        const rangeRows = document.createElement('div');
        const countKey = id + '.breakCount';
        const count = ui.get(countKey, 1);
        for (let i = 0; i < count; i++) {
          rangeRows.append(
            r.n('Upper bound ' + (i + 1), 'bound.' + i, i + 1),
            ui.row('Below bound', valueEditor('interval.' + i, undefined, i)),
          );
        }
        controls.push(
          rangeRows,
          ui.row('Above last bound', valueEditor('last', undefined, count)),
          ui.action('Add range break', () => {
            ui.set(countKey, count + 1);
            draw();
          }),
        );
        if (count > 1)
          controls.push(
            ui.action('Remove last break', () => {
              ui.set(countKey, count - 1);
              draw();
            }),
          );
      } else if (method !== 'Passthrough') {
        if (color) controls.push(palette(ui, id, false));
        else
          controls.push(
            ui.row('Output range', pair(ui, id + '.range', current[0] ?? 1, current[1] ?? 8)),
          );
        controls.push(
          ui.row('Data domain', pair(ui, id + '.domain', spec.domain?.[0] ?? 0, spec.domain?.[1] ?? 1)),
        );
        const fine = [
          r.s(
            'Transform',
            'transform',
            [
              'Linear',
              'Log',
              'Log1p',
              'Logit',
              'Power',
              ...(tab !== 'labels' || source === 'Index' ? ['Percentile'] : []),
            ],
            'Linear',
          ),
          r.n('Exponent', 'exponent', 1),
          ui.row('Missing value', valueEditor('missing')),
        ];
        if (color)
          fine.push(
            r.t('Diverging', 'diverging', false),
            r.t('Clamp minimum', 'clampmin', true),
            r.t('Clamp maximum', 'clampmax', true),
            r.n('Alpha', 'alpha', 1, { min: 0, max: 1, step: 0.05 }),
          );
        const ruleCount = ui.get(id + '.ruleCount', 0);
        for (let index = 0; index < ruleCount; index++) {
          const key = 'rule.' + index + '.';
          fine.push(
            r.s('Override when', key + 'condition', ['=', '<', '≤', '>', '≥', 'NaN', 'Null'], '='),
            r.n('Match value', key + 'match', 0),
            ui.row('Override value', valueEditor(key + 'output')),
          );
        }
        fine.push(
          ui.action('Add override', () => {
            ui.set(id + '.ruleCount', ruleCount + 1);
            draw();
          }),
        );
        if (ruleCount)
          fine.push(
            ui.action('Remove last override', () => {
              ui.set(id + '.ruleCount', ruleCount - 1);
              draw();
            }),
          );
        controls.push(ui.more('Transform, limits & overrides', ...fine));
      }
    }
    if (spec.type === 'custom')
      controls.push(
        ui.more(
          'Custom mapping',
          r.x('Description', 'customDescription', spec.meta?.description || ''),
          r.x('Source', 'customSource', spec.meta?.source || ''),
        ),
      );
    if (names.includes(source)) controls.push(ui.action('Disconnect', () => board.disconnectSelected()));
    showEditor(ui.group(channels[tab][channel] + ' mapping', ...controls));
    for (const summary of root.querySelectorAll('details > summary'))
      if (openDetails.has(summary.textContent)) summary.parentElement.open = true;
  }
  draw();
  return root;
}

function nodeScale(ui) {
  const r = rows(ui, 'style.nodes.scale');
  return ui.group(
    'Node scale',
    r.n('Size', 'size', 1, { sliderMin: 0, sliderMax: 5, step: 0.05 }),
    r.n('Opacity', 'opacity', 1, { sliderMin: 0, sliderMax: 2, step: 0.05 }),
    ui.more(
      'Outline & base values',
      r.n('Outline scale', 'outline', 1, { sliderMin: 0, sliderMax: 4, step: 0.05 }),
      r.n('Base size', 'baseSize', 0, { sliderMin: 0, sliderMax: 10, step: 0.1 }),
      r.n('Base opacity', 'baseOpacity', 0, { sliderMin: 0, sliderMax: 1, step: 0.01 }),
      r.n('Base outline', 'baseOutline', 0, { sliderMin: 0, sliderMax: 5, step: 0.05 }),
    ),
  );
}
function edgeGeometry(ui) {
  const r = rows(ui, 'style.edges.geometry');
  return ui.group(
    'Edge geometry',
    r.s(
      'Parallel edges',
      'routing',
      ['Off', 'Straight offsets', 'Curved', 'Clockwise (directed)'],
      'Off',
    ),
    r.t('Show self-loops', 'loops', false),
    ui.more(
      'Arrowheads & stroke',
      r.s('Arrowhead', 'head', ['Triangle', 'Diamond', 'Bar'], 'Triangle'),
      r.n('Arrowhead scale', 'headScale', 1, { sliderMin: 0, sliderMax: 5, step: 0.05 }),
      r.n('Width scale', 'width', 1, { sliderMin: 0, sliderMax: 5, step: 0.05 }),
      r.n('Opacity scale', 'opacity', 1, { sliderMin: 0, sliderMax: 2, step: 0.05 }),
      r.n('Base width', 'baseWidth', 0, { sliderMin: 0, sliderMax: 5, step: 0.05 }),
      r.n('Base opacity', 'baseOpacity', 0, { sliderMin: 0, sliderMax: 1, step: 0.01 }),
      r.n('Endpoint trim', 'trim', 1, { sliderMin: 0, sliderMax: 2, step: 0.01 }),
    ),
  );
}
function labelAppearance(ui, h) {
  const r = rows(ui, 'style.labels.display');
  const related = el('div');
  related.id = 'studio-label-settings';
  const modes = { Off: 'off', 'Auto labels': 'auto', 'Selected only': 'selected-only' };
  const currentMode = h.labels().mode;
  const initial = Object.keys(modes).find((label) => modes[label] === currentMode) ?? 'Off';
  function sync(value) {
    if (modes[value] !== h.labels().mode) h.labels({ mode: modes[value] });
    related.hidden = value === 'Off';
    if (!related.hidden && !related.childElementCount) addSettings();
  }
  const visibility = ui.segment('style.labels.display.visibility', ['Off', ['Auto labels', 'Auto'], 'Selected only'], initial, sync);
  visibility.setAttribute('aria-controls', related.id);
  function addSettings() {
    related.classList.add('dock-sections');
    const appearance = el('div');
    appearance.append(
      r.s(
        'Text source',
        'source',
        ['Auto', 'Node ID', ...fields(h, 'nodes')],
        fields(h, 'nodes').includes('Topic') ? 'Topic' : 'Auto',
      ),
      r.n('Font scale', 'scale', 1, { sliderMin: 0.1, sliderMax: 4, step: 0.05 }),
      ui.more(
        'Typography & placement',
        r.x('Font family', 'family', 'system-ui'),
        r.c('Text color', 'fill', '#ffffff'),
        r.n('Text alpha', 'alpha', 1, { sliderMin: 0, sliderMax: 1, step: 0.01 }),
        r.c('Outline color', 'outline', '#101319'),
        r.n('Outline alpha', 'outlineAlpha', 1, { sliderMin: 0, sliderMax: 1, step: 0.01 }),
        r.n('Outline width', 'width', 1, { sliderMin: 0, sliderMax: 5, step: 0.05 }),
        r.n('Offset', 'offset', 3, { sliderMin: 0, sliderMax: 25, step: 0.1 }),
        r.n('Maximum characters', 'chars', 50, { sliderMin: 1, sliderMax: 120, step: 1 }),
        r.n('Maximum lines', 'lines', 2),
      ),
      ui.more(
        'Visibility budget',
        r.n('Maximum labels', 'budget', 5, { sliderMin: 0, sliderMax: 100, step: 1 }),
        r.n('Minimum screen radius', 'radius', 0, { sliderMin: 0, sliderMax: 100, step: 0.1 }),
        r.s('Stability', 'stability', presets, 'Balanced'),
        r.s('Responsiveness', 'responsiveness', presets, 'Balanced'),
      ),
    );
    related.append(appearance, mapping(ui, h, 'labels'));
  }
  sync(visibility.value);
  return ui.group('Label display', ui.row('Visibility', visibility), related);
}

// Show the owning switch even when its optional layer is hidden. Retaining
// the settings element preserves its current controls when it is switched on again.
function layerSwitch(ui, key, label, enabled, settings, apply) {
  settings.id = key.replaceAll('.', '-') + '-settings';
  const switcher = ui.toggle(key, enabled, (value) => {
    settings.hidden = !value;
    apply(value);
  });
  switcher.setAttribute('aria-controls', settings.id);
  settings.hidden = !switcher.checked;
  if (enabled !== switcher.checked) apply(switcher.checked);
  return ui.row(label, switcher);
}

function density(ui, h) {
  const r = rows(ui, 'style.density');
  const attributes = fields(h, 'nodes').filter((name) => {
    const info = h.network.getNodeAttributeInfo(name);
    return info.dimension === 1 && [1, 2, 3, 4, 5, 9, 10].includes(info.type);
  });
  const choices = [...new Set(['Uniform', 'Degree', ...attributes])];
  const root = el('div', null, 'dock-sections');
  function draw() {
    const against = ui.get('style.density.against', 'None');
    const mode = ui.get('style.density.mode', 'Difference');
    const property = ui.get('style.density.property', 'Uniform');
    const diverging = ui.get('style.density.diverging', against !== 'None');
    const settings = [
      r.s(
        'Compare with',
        'against',
        ['None', ...choices.filter((choice) => choice !== property)],
        'None',
        (value) => {
          ui.set('style.density.diverging', value !== 'None');
          draw();
        },
      ),
    ];
    if (against !== 'None') {
      settings.push(r.seg('Comparison', 'mode', ['Difference', 'Log ratio'], 'Difference', draw));
      if (mode === 'Difference')
        settings.push(r.seg('Normalization', 'norm', ['Raw', 'Normalized'], 'Normalized'));
      if (mode === 'Log ratio')
        settings.push(
          ui.more(
            'Log ratio settings',
            r.n('Range', 'range', 2),
            r.n('Epsilon', 'eps', 0.0001, { step: 0.0001 }),
            r.t('Z-score', 'z', false),
            r.t('Support correction', 'support', true),
          ),
        );
    }
    const cfg = h.density();
    root.replaceChildren(
      ui.group(
        '',
        r.s('Property', 'property', choices, 'Uniform', (value) => {
          if (value === against) ui.set('style.density.against', 'None');
          draw();
        }),
        r.n('Bandwidth', 'bandwidth', cfg.bandwidth, { sliderMin: 0.05, sliderMax: 100, step: 0.05 }),
        ...(against !== 'None' && mode === 'Log ratio'
          ? []
          : [r.n('Weight', 'weight', cfg.weightScale, { sliderMin: 1, sliderMax: 1000, step: 1 })]),
        palette(ui, 'style.density', false, null, {
          diverging,
          defaultMap: diverging ? cfg.divergingColormap : cfg.colormap,
        }),
      ),
      ui.group('Comparison', ...settings),
      ui.more(
        'Sampling & relief',
        ui.row('Diverging palettes', ui.toggle('style.density.diverging', against !== 'None', draw)),
        r.s(
          'Focus',
          'focus',
          ['Auto', 'All active', 'Selected', 'Highlighted', 'Selected, then highlighted'],
          'Auto',
        ),
        r.s('Resolution', 'resolution', ['1/20', '1/10', '1/5', '1/4', '1/3', '1/2', '1'], '1/2'),
        r.seg('Bandwidth on zoom', 'zoom', ['Fixed', 'Scale'], 'Fixed'),
        r.seg('Surface', 'surface', ['Flat', 'Relief'], 'Flat'),
        r.seg('Background', 'bg', ['Manual', 'Match'], 'Manual'),
      ),
    );
  }
  const power = layerSwitch(
    ui,
    'style.density.show',
    'Show density',
    h.density().enabled,
    root,
    (value) => {
      h.density({ enabled: value });
      if (value && !root.childElementCount) draw();
    },
  );
  if (!root.hidden && !root.childElementCount) draw();
  return [ui.group('Density layer', power, root)];
}
function legends(ui, h) {
  if (ui.parts.has('legends')) return ui.parts.get('legends');
  const r = rows(ui, 'style.legends');
  const settings = el('div');
  settings.classList.add('dock-sections');
  const channels = el('div');
  channels.append(
    r.t('Node colors', 'nodes', true),
    r.t('Edge colors', 'edges', false),
    r.t('Node sizes', 'size', false),
    r.t('Edge widths', 'width', false),
    r.t('Label colors', 'labels', false),
    r.t('Density', 'density', true),
  );
  settings.append(channels,
    ui.more(
      'Placement & text',
      r.t('Avoid docks', 'dock', true),
      r.n('Scale', 'scale', 1, { sliderMin: 0.1, sliderMax: 4, step: 0.05 }),
      r.n('Bar height', 'height', 100, { sliderMin: 20, sliderMax: 300, step: 1 }),
      r.n('Maximum characters', 'chars', 30, { sliderMin: 1, sliderMax: 120, step: 1 }),
      r.n('Maximum rows', 'rows', 12, { sliderMin: 1, sliderMax: 30, step: 1 }),
    ),
  );
  const power = layerSwitch(
    ui,
    'style.legends.show',
    'Show legends',
    h.legends().enabled,
    settings,
    (value) => h.legends({ enabled: value }),
  );
  return ui.part('legends', 'Legends', power, settings);
}
export function styleView(tab, ui, h) {
  if (tab === 'legends') return [legends(ui, h)];
  if (tab === 'density') return density(ui, h);
  if (tab === 'labels') return [labelAppearance(ui, h)];
  return [mapping(ui, h, tab), tab === 'edges' ? edgeGeometry(ui) : nodeScale(ui)];
}

export function sceneView(tab, ui, h) {
  function effect(id, title, key, accessor, content) {
    if (ui.parts.has(id)) return ui.parts.get(id);
    const body = document.createElement('div');
    body.className = 'effect-settings';
    body.id = 'scene-' + id + '-settings';
    const initial = h[accessor]();
    const state = document.createElement('span');
    state.className = 'effect-state';
    function sync(enabled) {
      body.hidden = !enabled;
      state.textContent = enabled ? 'On' : 'Off';
      if (h[accessor]() !== enabled) h[accessor](enabled);
    }
    const toggle = ui.toggle('scene.' + key, initial, sync);
    toggle.setAttribute('aria-label', 'Enable ' + title.toLowerCase());
    toggle.setAttribute('aria-controls', body.id);
    const label = document.createElement('label');
    label.className = 'effect-power';
    label.append(document.createTextNode('Enable ' + title.toLowerCase()), state, toggle);
    body.append(...content());
    sync(toggle.checked);
    return ui.part(id, title, label, body);
  }
  function amount(label, key, prop, limits) {
    const input = ui.number('scene.' + key, h[prop](), limits);
    input.addEventListener('change', () => h[prop](input.valueAsNumber));
    if (input.valueAsNumber !== h[prop]()) h[prop](input.valueAsNumber);
    return ui.row(label, input);
  }
  function target(label, key, prop) {
    const toggle = ui.toggle('scene.' + key, h[prop](), value => h[prop](value));
    if (toggle.checked !== h[prop]()) h[prop](toggle.checked);
    return ui.row(label, toggle);
  }
  function tint(label, key, prop) {
    const hex = '#' + Array.from(h[prop]()).slice(0, 3).map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
    const input = ui.color('scene.' + key, hex);
    const apply = () => {
      const rgb = input.value.slice(1).match(/../g).map(v => parseInt(v, 16)/255);
      h[prop]([...rgb, h[prop]()[3] ?? 1]);
    };
    input.addEventListener('input', apply);
    input.addEventListener('change', apply);
    if (input.value !== hex) apply();
    return ui.row(label, input);
  }
  function choice(label, key, prop, options) {
    const current = options.find(([value]) => value === h[prop]());
    const select = ui.select('scene.' + key, options.map(([, text])=>text), current[1], name => h[prop](options.find(([, text])=>text === name)[0]));
    const value = options.find(([, text])=>text === select.value)[0];
    if (value !== h[prop]()) h[prop](value);
    return ui.row(label, select);
  }
  const r = rows(ui, 'scene');
  if (tab === 'advanced') {
    const timing = ui.more(
      'Timing & interaction',
      amount('Slow frame threshold (ms)', 'slow', 'edgeAdaptiveQualitySlowFrameThresholdMs', { sliderMin: 4, sliderMax: 100, step: 1 }),
      amount('Consecutive slow frames', 'frames', 'edgeAdaptiveQualitySlowFrameConsecutiveFrames', { sliderMin: 1, sliderMax: 60, step: 1 }),
      amount('Probe interval (ms)', 'probe', 'edgeAdaptiveQualityProbeIntervalMs', { sliderMin: 100, sliderMax: 10000, step: 50 }),
      amount('Interaction hold (ms)', 'hold', 'edgeAdaptiveQualityInteractionHoldMs', { sliderMin: 0, sliderMax: 1000, step: 10 }),
      target('Fast during camera motion', 'fastCamera', 'edgeAdaptiveQualityFastDuringCamera'),
      target('Fast during layout', 'fastLayout', 'edgeAdaptiveQualityFastDuringLayout'),
    );
    const adaptive = ui.toggle('scene.adaptive', h.edgeAdaptiveQualityEnabled(), active => {
      h.edgeAdaptiveQualityEnabled(active);
      timing.hidden = !active;
    });
    if (adaptive.checked !== h.edgeAdaptiveQualityEnabled()) h.edgeAdaptiveQualityEnabled(adaptive.checked);
    timing.hidden = !adaptive.checked;
    return [
      ui.group(
        'Rendering',
        choice('Supersampling', 'samples', 'supersampling', [['off', 'Off'], ['auto', 'Auto'], ['2x', '2×']]),
        amount('Semantic zoom exponent', 'zoom', 'semanticZoomExponent', { sliderMin: 0, sliderMax: 2, step: 0.01 }),
        target('Blend nodes', 'blendNodes', 'nodeBlendWithEdges'),
        target('Edge depth write', 'depth', 'edgeDepthWrite'),
        target('Clamp edge widths', 'clamp', 'edgeWidthClampToNodeDiameter'),
      ),
      ui.group(
        'Edge performance',
        target('Fast edge lines', 'fast', 'edgeFastRendering'),
        ui.row('Adaptive edges', adaptive),
        timing,
      ),
    ];
  }
  const alpha = ui.number('scene.alpha', h.background()[3] ?? 1, { min: 0, max: 1, step: 0.05 });
  const applyAlpha = () => h.background([...h.background().slice(0,3), alpha.valueAsNumber]);
  alpha.addEventListener('change', applyAlpha);
  if (alpha.valueAsNumber !== h.background()[3]) applyAlpha();
  const mode = ['2D','3D'].includes(ui.get('scene.dim')) ? ui.get('scene.dim').toLowerCase() : h.mode();
  if (h.mode() !== mode) h.setMode(mode);
  return [
    ui.group(
      'Canvas',
      ui.row('Dimension', ui.modeSwitch('scene.dim', ['2D', '3D'], mode.toUpperCase(), value => h.setMode(value.toLowerCase()))),
      tint('Background', 'background', 'background'),
      choice('Blending', 'blend', 'edgeTransparencyMode', [
        ['alpha','Alpha'], ['weighted','Smooth'], ['additive','Additive'], ['screen','Screen'], ['max','Max'],
        ['additive-normalized','Additive (normalized)'], ['additive-tonemapped','Additive (tonemapped)'],
        ['additive-normalized-bright','Additive (normalized bright)'],
      ]),
      ui.more(
        'Background & theme',
        ui.row('Background alpha', alpha),
        r.seg('Interface theme', 'theme', ['Light', 'Dark'], 'Dark'),
      ),
    ),
    effect('shading', 'Shading', 'lit', 'shadedEnabled', () => {
      const initial = h.shadedLightDirection();
      const saved = String(ui.get('scene.direction', initial)).split(',').map(Number);
      if (saved.length === 3 && saved.every(Number.isFinite) && Math.hypot(...saved) > 0) h.shadedLightDirection(saved);
      const lighting = el('div');
      lighting.append(
        lightDirection(ui, initial, vector => h.shadedLightDirection(vector)),
        tint('Light color', 'light', 'shadedLightColor'),
        amount('Diffuse intensity', 'diffuse', 'shadedDiffuseStrength', { min: 0, sliderMax: 2, step: 0.02 }),
      );
      return [
        lighting,
        ui.more('Material & targets',
          target('Shade nodes', 'shadeNodes', 'shadedNodes'),
          target('Shade edges', 'shadeEdges', 'shadedEdges'),
          tint('Ambient top', 'top', 'shadedAmbientTopColor'),
          tint('Ambient bottom', 'bottom', 'shadedAmbientBottomColor'),
          amount('Ambient intensity', 'ambient', 'shadedAmbientStrength', { min: 0, sliderMax: 2, step: 0.02 }),
          tint('Specular color', 'specColor', 'shadedSpecularColor'),
          amount('Specular intensity', 'spec', 'shadedSpecularStrength', { min: 0, sliderMax: 2, step: 0.02 }),
          amount('Shininess', 'shininess', 'shadedShininess', { min: 1, sliderMax: 128, step: 1 }),
        ),
      ];
    }),
    effect('occlusion', 'Ambient occlusion', 'ao', 'ambientOcclusionEnabled', () => {
      const mode = choice('Mode', 'aoMode', 'ambientOcclusionMode', [['fast','Fast SSAO'],['smooth','Smooth SSAO']]);
      const fast = document.createElement('div');
      fast.append(
        amount('Intensity scale', 'fastScale', 'ambientOcclusionIntensityScale', { min: 0, sliderMax: 4, step: 0.05 }),
        amount('Intensity shift', 'fastShift', 'ambientOcclusionIntensityShift', { min: 0, sliderMax: 1, step: 0.02 }),
      );
      const syncMode = () => { fast.hidden = h.ambientOcclusionMode() !== 'fast'; };
      mode.addEventListener('change', syncMode);
      syncMode();
      const shadows = el('div');
      shadows.append(
        amount('Strength', 'strength', 'ambientOcclusionStrength', { min: 0, sliderMax: 5, step: 0.05 }),
        amount('Radius', 'radius', 'ambientOcclusionRadius', { min: 1, sliderMax: 100, step: 0.1 }),
      );
      return [
        shadows,
        ui.more('Sampling & targets', mode,
          choice('Quality', 'quality', 'ambientOcclusionQuality', ['Low','Medium','High','Ultra'].map(name => [name.toLowerCase(), name])),
          target('Include nodes', 'aoNodes', 'ambientOcclusionNodes'),
          target('Include edges', 'aoEdges', 'ambientOcclusionEdges'),
          amount('Bias', 'bias', 'ambientOcclusionBias', { min: 0, sliderMax: 1, step: 0.01 }),
          fast,
        ),
      ];
    }),
  ];
}
