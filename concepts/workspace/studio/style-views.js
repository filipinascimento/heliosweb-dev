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
  const root = document.createElement('div');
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
  let board;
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
      sourceFor: (key) => ui.get(prefix + '.' + key + '.source', defaultSource(key)),
      choose(key) {
        ui.set(prefix + '.channel', key);
        draw();
      },
      canConnect: (key, attr) => !!types(key, attr).length,
      connect(key, attr, original) {
        if (attr !== null && !types(key, attr).length) return;
        if (original && key !== original)
          ui.set(prefix + '.' + original + '.source', unassignedSource(original));
        ui.set(prefix + '.channel', key);
        ui.set(prefix + '.' + key + '.source', attr ?? unassignedSource(key));
        draw();
      },
    });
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
    const editor = ui.group(channels[tab][channel], ...controls);
    if (root.firstElementChild === board) root.lastElementChild.replaceWith(editor);
    else root.replaceChildren(board, editor);
    board.updateSelection(channel);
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
  return ui.group(
    'Label display',
    r.s('Visibility', 'visibility', ['Off', 'Auto labels', 'Selected only'], 'Auto labels'),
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
}
function density(ui, h) {
  const r = rows(ui, 'style.density');
  const attributes = fields(h, 'nodes').filter((name) => {
    const info = h.network.getNodeAttributeInfo(name);
    return info.dimension === 1 && [1, 2, 3, 4, 5, 9, 10].includes(info.type);
  });
  const choices = [...new Set(['Uniform', 'Degree', ...attributes])];
  const root = document.createElement('div');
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
        'Density layer',
        r.t('Show density', 'show', false),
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
  draw();
  return [root];
}
function legends(ui) {
  const r = rows(ui, 'style.legends');
  return ui.part(
    'legends',
    'Legends',
    r.t('Show legends', 'show', true),
    r.t('Node colors', 'nodes', true),
    r.t('Edge colors', 'edges', false),
    r.t('Node sizes', 'size', false),
    r.t('Edge widths', 'width', false),
    r.t('Label colors', 'labels', false),
    r.t('Density', 'density', true),
    ui.more(
      'Placement & text',
      r.t('Avoid docks', 'dock', true),
      r.n('Scale', 'scale', 1, { sliderMin: 0.1, sliderMax: 4, step: 0.05 }),
      r.n('Bar height', 'height', 100, { sliderMin: 20, sliderMax: 300, step: 1 }),
      r.n('Maximum characters', 'chars', 30, { sliderMin: 1, sliderMax: 120, step: 1 }),
      r.n('Maximum rows', 'rows', 12, { sliderMin: 1, sliderMax: 30, step: 1 }),
    ),
  );
}
export function styleView(tab, ui, h) {
  if (tab === 'legends') return [legends(ui)];
  if (tab === 'density') return density(ui, h);
  if (tab === 'labels') return [labelAppearance(ui, h), mapping(ui, h, tab)];
  return [mapping(ui, h, tab), tab === 'edges' ? edgeGeometry(ui) : nodeScale(ui)];
}

export function sceneView(tab, ui) {
  const r = rows(ui, 'scene');
  if (tab === 'advanced')
    return [
      ui.group(
        'Rendering',
        r.s('Supersampling', 'samples', ['Off', 'Auto', '2×'], 'Auto'),
        r.n('Semantic zoom exponent', 'zoom', 1, { sliderMin: 0, sliderMax: 2, step: 0.01 }),
        r.t('Blend nodes', 'blendNodes', false),
        r.t('Edge depth write', 'depth', false),
        r.t('Clamp edge widths', 'clamp', true),
      ),
      ui.group(
        'Edge performance',
        r.t('Fast edge lines', 'fast', false),
        r.t('Adaptive edges', 'adaptive', true),
        ui.more(
          'Timing & interaction',
          r.n('Slow frame threshold (ms)', 'slow', 30, { sliderMin: 4, sliderMax: 100, step: 1 }),
          r.n('Averaging frames', 'frames', 8, { sliderMin: 1, sliderMax: 60, step: 1 }),
          r.n('Probe interval (ms)', 'probe', 1000, { sliderMin: 100, sliderMax: 10000, step: 50 }),
          r.n('Interaction hold (ms)', 'hold', 200, { sliderMin: 0, sliderMax: 1000, step: 10 }),
          r.t('Fast during camera motion', 'fastCamera', true),
          r.t('Fast during layout', 'fastLayout', true),
        ),
      ),
    ];
  return [
    ui.group(
      'Canvas',
      r.seg('Dimension', 'dim', ['2D', '3D'], '2D'),
      r.c('Background', 'background', '#101319'),
      r.s(
        'Blending',
        'blend',
        [
          'Alpha',
          'Smooth',
          'Additive',
          'Screen',
          'Max',
          'Additive (normalized)',
          'Additive (tonemapped)',
          'Additive (normalized bright)',
        ],
        'Smooth',
      ),
      ui.more(
        'Background & theme',
        r.n('Background alpha', 'alpha', 1, { min: 0, max: 1, step: 0.05 }),
        r.seg('Interface theme', 'theme', ['Light', 'Dark'], 'Dark'),
      ),
    ),
    ui.part(
      'shading',
      'Shading',
      r.t('Directional light', 'lit', false),
      lightDirection(ui),
      r.c('Light color', 'light', '#ffffff'),
      r.n('Diffuse intensity', 'diffuse', 0.5, { sliderMin: 0, sliderMax: 2, step: 0.02 }),
      ui.more(
        'Material & targets',
        r.t('Shade nodes', 'shadeNodes', true),
        r.t('Shade edges', 'shadeEdges', true),
        r.c('Ambient top', 'top', '#ffffff'),
        r.c('Ambient bottom', 'bottom', '#687180'),
        r.n('Ambient intensity', 'ambient', 0.5, { sliderMin: 0, sliderMax: 2, step: 0.02 }),
        r.c('Specular color', 'specColor', '#ffffff'),
        r.n('Specular intensity', 'spec', 0.3, { sliderMin: 0, sliderMax: 2, step: 0.02 }),
        r.n('Shininess', 'shininess', 32, { sliderMin: 1, sliderMax: 128, step: 1 }),
      ),
    ),
    ui.part(
      'occlusion',
      'Ambient occlusion',
      r.t('Contact shadows', 'ao', false),
      r.n('Strength', 'strength', 1.5, { sliderMin: 0, sliderMax: 5, step: 0.05 }),
      r.n('Radius', 'radius', 50, { sliderMin: 0, sliderMax: 100, step: 0.1 }),
      ui.more(
        'Sampling & targets',
        r.s('Mode', 'aoMode', ['Fast SSAO', 'Smooth SSAO'], 'Fast SSAO'),
        r.s('Quality', 'quality', ['Low', 'Medium', 'High', 'Ultra'], 'Medium'),
        r.t('Include nodes', 'aoNodes', true),
        r.t('Include edges', 'aoEdges', true),
        r.n('Bias', 'bias', 0.01, { sliderMin: 0, sliderMax: 1, step: 0.01 }),
        r.n('Fast scale', 'fastScale', 1, { sliderMin: 0, sliderMax: 4, step: 0.05 }),
        r.n('Fast shift', 'fastShift', 0, { sliderMin: -1, sliderMax: 1, step: 0.02 }),
      ),
    ),
  ];
}
