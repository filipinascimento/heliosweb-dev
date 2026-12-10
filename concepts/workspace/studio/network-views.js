import { analysisView } from './analysis-view.js';
import { attributeTypeName, attributeTypeLabel } from './attribute-types.js';
import { el } from './catalog.js';
import { markField } from './fields.js';

const scopes = ['node', 'edge', 'network'];
const capital = (text) => text[0].toUpperCase() + text.slice(1);
const combo = (...items) => {
  const box = el('div', null, 'actions');
  box.append(...items);
  return box;
};

function attributes(network, scope, hidden = false) {
  const api = capital(scope);
  return Array.from(network['get' + api + 'AttributeNames']())
    .filter((name) => hidden || !name.startsWith('_'))
    .map((name) => {
      const info = network['get' + api + 'AttributeInfo'](name);
      return { name, type: attributeTypeName(info.type), dimension: info.dimension, scope };
    });
}
function resultsTable(headings, rows) {
  const table = el('table', null, 'sheet-table');
  const head = table.createTHead().insertRow();
  for (const name of headings) head.append(el('th', name));
  const body = table.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) row.insertCell().textContent = value;
  }
  return table;
}

// Only the first four active IDs and up to four components per value are sampled.
function attributeSample(network, field) {
  const { name, type, dimension, scope } = field,
    api = capital(scope);
  const indexKey = scope === 'node' ? 'nodeIndices' : 'edgeIndices';
  const ids =
    scope === 'network'
      ? [0]
      : network.withBufferAccess(() => Array.from(network[indexKey].subarray(0, 4)), {
          [indexKey]: true,
        });
  const categories =
    type === 'Category'
      ? new Map(
          network['get' + api + 'AttributeCategoryDictionary'](name).entries.map((c) => [
            c.id,
            c.label,
          ]),
        )
      : null;
  function value(id) {
    if (type === 'String') return network['get' + api + 'StringAttribute'](name, id);
    if (type === 'MultiCategory') {
      const { start, end } = network['get' + api + 'MultiCategoryEntryRange'](name, id);
      return network.withBufferAccess(
        () =>
          Array.from(
            network['get' + api + 'MultiCategoryBuffers'](name).ids.subarray(
              start,
              Math.min(start + 4, end),
            ),
          ).join(', ') + (end - start > 4 ? '…' : ''),
      );
    }
    return network.withBufferAccess(() => {
      const attr = network['get' + api + 'AttributeBuffer'](name);
      if (type === 'Javascript' || type === 'Data') {
        const entry = attr.get(id);
        return entry && typeof entry === 'object'
          ? Object.prototype.toString.call(entry)
          : String(entry);
      }
      const offset = id * dimension;
      return (
        Array.from(
          attr.view.subarray(offset, offset + Math.min(4, dimension)),
          (v) => categories?.get(v) ?? (type === 'Boolean' ? Boolean(v) : v),
        ).join(', ') + (dimension > 4 ? '…' : '')
      );
    });
  }
  return ids.map((id) => [
    scope === 'network' ? 'Graph' : capital(scope) + ' ' + id,
    String(value(id) ?? '—'),
  ]);
}
function mapCompatible(field) {
  if (field.scope === 'network' || field.name.startsWith('_')) return false;
  const numeric = [
    'Boolean',
    'Float',
    'Double',
    'Integer',
    'UnsignedInteger',
    'BigInteger',
    'UnsignedBigInteger',
  ].includes(field.type);
  return (
    (field.dimension === 1 && (numeric || ['String', 'Category'].includes(field.type))) ||
    (numeric && (field.scope === 'node' ? [3, 4] : [4, 8]).includes(field.dimension))
  );
}

export function dataView(tab, ui, h, { signal } = {}) {
  const net = h.network;
  if (tab === 'fields') {
    const list = el('div');
    const scope = ui.select('data.fields.scope', ['All', ...scopes.map(capital)], 'All', render);
    const hidden = ui.toggle('data.fields.hidden', false, render);
    function render() {
      const included = scope.value === 'All' ? scopes : [scope.value.toLowerCase()];
      const attrs = included.flatMap((s) => attributes(net, s, hidden.checked));
      if (!attrs.length) {
        list.replaceChildren(el('p', 'No attributes in this scope.', 'meta'));
        return;
      }
      const selected = ui.get('data.fields.active', '');
      const active = attrs.find((a) => a.scope + '.' + a.name === selected) || attrs[0];
      const table = resultsTable(
        ['Attribute', 'Scope', 'Type'],
        attrs.map((a) => [a.name, capital(a.scope), attributeTypeLabel(a.type)]),
      );
      for (const [i, line] of Array.from(table.tBodies[0].rows).entries()) {
        const attr = attrs[i],
          choose = () => {
            ui.set('data.fields.active', attr.scope + '.' + attr.name);
            render();
          };
        line.cells[0].replaceChildren(markField(ui.action(attr.name, choose), attr.name));
        line.onclick = (event) => {
          if (!event.target.closest('button')) choose();
        };
        line.classList.toggle('selected', active === attr);
        line.querySelector('button').setAttribute('aria-pressed', String(active === attr));
      }
      const tab = active.scope === 'node' ? 'nodes' : 'edges';
      const map = ui.action('Map to ' + active.scope + ' color', () => {
        ui.set('style.' + tab + '.channel', 'color');
        ui.set('style.' + tab + '.color.source', active.name);
        ui.show('style', tab);
      });
      map.disabled = !mapCompatible(active);
      if (!mapCompatible(active))
        map.title = 'Color mapping requires a compatible node or edge attribute';
      const sample = attributeSample(net, active);
      const detail = ui.group(
        active.name,
        ui.row('Scope', el('span', capital(active.scope))),
        ui.row('Type', el('span', attributeTypeLabel(active.type))),
        ui.row('Dimensions', el('span', active.dimension)),
        sample.length ? resultsTable(['Element', 'Value'], sample) : el('span', 'No values'),
        map,
      );
      list.replaceChildren(table, detail);
    }
    render();
    return [
      ui.group('Attributes', ui.row('Scope', scope), list),
      ui.more('Display options', ui.row('Internal attributes', hidden)),
    ];
  }
  const summary = el('div', null, 'network-summary');
  summary.setAttribute('role', 'group');
  summary.setAttribute('aria-label', 'Network summary');
  const type = el('div', null, 'network-stat');
  type.append(el('span', 'Type'), el('strong', net.directed ? 'Directed' : 'Undirected'));
  summary.append(type);
  const counts = ['nodes', 'edges'].map(tab => {
    const button = ui.action('', () => ui.show('data', tab), 'network-stat network-count');
    const value = el('strong');
    button.append(el('span', capital(tab)), value);
    summary.append(button);
    return { button, value, tab };
  });
  const mean = el('span');
  function readCounts() {
    const { nodeCount, edgeCount } = net;
    for (const { button, value, tab } of counts) {
      const n = tab === 'nodes' ? nodeCount : edgeCount;
      value.textContent = n.toLocaleString();
      button.setAttribute('aria-label', 'Browse ' + value.textContent + ' ' + (n === 1 ? tab.slice(0, -1) : tab));
    }
    mean.textContent = (nodeCount ? edgeCount * (net.directed ? 1 : 2) / nodeCount : 0).toFixed(2);
  }
  readCounts();
  if (signal) net.on('topology:changed', readCounts, { signal });
  const files = combo(
    ui.action('Open network…', ui.openNetwork),
    ui.action('Save network…', () => ui.show('output', 'network')),
  );
  files.classList.add('network-files');
  // Keep the saved key compatible with workspaces created when the switch lived in Inspector.
  const editable = ui.toggle('inspector.edit', h.editing(), enabled => h.editing(enabled));
  editable.checked = h.editing();
  h.on('editing:changed', () => { editable.checked = h.editing(); }, { signal });
  return [
    ui.group('', summary, files, ui.row('Editable network', editable)),
    ui.more(
      'Network details',
      ui.row(net.directed ? 'Mean out-degree' : 'Mean degree', mean),
      ui.action('Browse attributes', () => ui.show('data', 'fields')),
    ),
  ];
}

function ruleBuilder(ui, h, mode, scope, onApply) {
  const key = [mode, scope, 'rule'].join('.');
  const rows = el('div');
  const fields = attributes(h.network, scope).filter(
    (a) =>
      a.dimension === 1 &&
      [
        'Category',
        'MultiCategory',
        'Float',
        'Double',
        'Integer',
        'UnsignedInteger',
        'String',
        'Boolean',
      ].includes(a.type),
  );
  const picker = ui.select(
    key + '.attribute',
    [...fields.map((a) => a.name), ['$query', 'Query']],
    fields[0]?.name || '$query',
    draw,
  );
  let read;
  function draw() {
    const attr = fields.find((a) => a.name === picker.value);
    const fieldKey = key + '.' + picker.value;
    const base = { scope, attribute: picker.value, id: scope + '-' + picker.value };
    if (!attr) {
      const query = ui.text(fieldKey, '');
      query.placeholder = 'Degree > 4';
      rows.replaceChildren(ui.row('Expression', query));
      read = () =>
        query.value.trim() && {
          scope,
          type: 'query',
          id: scope + '-query',
          query: query.value.trim(),
        };
    } else if (attr.type === 'String') {
      const operator = ui.select(
        fieldKey + '.operator',
        [
          ['contains', 'Contains'],
          ['starts_with', 'Starts with'],
          ['ends_with', 'Ends with'],
          ['regex', 'Regular expression'],
        ],
        'contains',
      );
      const value = ui.text(fieldKey + '.value', '');
      rows.replaceChildren(ui.row('Match', operator), ui.row('Text', value));
      read = () =>
        value.value && { ...base, type: 'string', operator: operator.value, value: value.value };
    } else if (attr.type.includes('Category')) {
      const choices =
        h.network['get' + capital(scope) + 'AttributeCategoryDictionary'](attr.name)?.entries || [];
      const select = el('select');
      select.multiple = true;
      select.size = Math.min(4, Math.max(2, choices.length));
      for (const item of choices) select.add(new Option(item.label, item.label));
      const text = ui.text(fieldKey + '.values', '');
      text.placeholder = 'Comma-separated values';
      const entry = ui.select(fieldKey + '.entry', ['List', 'Text'], 'List', changeEntry);
      const choicesRow = ui.row('Categories', select),
        textRow = ui.row('Categories', text);
      function changeEntry() {
        choicesRow.hidden = entry.value !== 'List';
        textRow.hidden = entry.value === 'List';
      }
      changeEntry();
      rows.replaceChildren(ui.row('Choose by', entry), choicesRow, textRow);
      read = () => {
        const values =
          entry.value === 'List'
            ? Array.from(select.selectedOptions, (o) => o.value)
            : text.value
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);
        return values.length && { ...base, type: 'categorical', values };
      };
    } else {
      // Read the current scalar attribute directly on demand. The sliders never materialize a value array.
      const prefix = capital(scope),
        key = scope === 'node' ? 'nodeIndices' : 'edgeIndices';
      h.network['get' + prefix + 'AttributeBuffer'](attr.name);
      const extent = h.network.withBufferAccess(
        () => {
          const values = h.network['get' + prefix + 'AttributeBuffer'](attr.name).view;
          let min = Infinity,
            max = -Infinity;
          for (const id of h.network[key]) {
            const value = Number(values[id]);
            if (Number.isFinite(value)) {
              min = Math.min(min, value);
              max = Math.max(max, value);
            }
          }
          return Number.isFinite(min) ? [min, max] : [0, 1];
        },
        { [key]: true },
      );
      const range = ui.interval(fieldKey, extent, {
        sliderMin: extent[0],
        sliderMax: extent[0] === extent[1] ? extent[1] + 1 : extent[1],
        step: 'any',
      });
      rows.replaceChildren(ui.row('Range', range));
      read = () => {
        const [min, max] = range.values();
        return max >= min && { ...base, type: 'numeric', min, max };
      };
    }
  }
  draw();
  return {
    controls: [ui.row('Attribute', picker), rows],
    apply: (how) => {
      const rule = read();
      if (rule) onApply(rule, how);
    },
  };
}

function filters(ui, h) {
  const inner = el('div', null, 'dock-sections');
  const scopeChoice = ui.segment('filter.scope', ['Nodes', 'Edges'], 'Nodes', draw);
  function draw(label = ui.get('filter.scope', 'Nodes')) {
    const scope = label === 'Nodes' ? 'node' : 'edge';
    const behavior = h.behavior.filters || h.useBehavior('filters');
    const current = behavior.serialize().filter;
    const apply = (rules, scopeMode = current.scope, min = current.minComponentSize) => {
      behavior.replaceRules({
        nodeRules: rules.filter((r) => r.scope === 'node'),
        edgeRules: rules.filter((r) => r.scope === 'edge'),
        scope: scopeMode,
        minComponentSize: min,
      });
      draw(label);
    };
    const items = current.rules
      .filter((r) => r.scope === scope)
      .map((rule) =>
        ui.row(
          rule.attribute || rule.query,
          ui.action('Remove', () => apply(current.rules.filter((r) => r.id !== rule.id))),
        ),
      );
    const builder = ruleBuilder(ui, h, 'filter', scope, (rule) =>
      apply([...current.rules.filter((r) => r.id !== rule.id), rule]),
    );
    const min = ui.number('filter.component', current.minComponentSize || 1, { min: 1, step: 1 });
    min.addEventListener('change', () => apply(current.rules, current.scope, min.valueAsNumber));
    const target = ui.select(
      'filter.target',
      [
        ['render', 'Drawing only'],
        ['render+layout', 'Drawing and layout'],
      ],
      current.scope,
      (mode) => apply(current.rules, mode),
    );
    const editing = el('div');
    editing.append(...items, ...builder.controls, ui.action('Add filter', () => builder.apply()));
    inner.replaceChildren(editing, ui.more(
        'Filter scope & components',
        ui.row('Apply to', target),
        ui.row('Minimum component size', min),
      ),
    );
  }
  draw();
  return [ui.part('filters', 'Filters', scopeChoice, inner)];
}

function selection(ui, h) {
  const selection = h.behavior.selection,
    s = selection.state;
  const status = s.selectedNodes.size + ' nodes · ' + s.selectedEdges.size + ' edges';
  const query = ruleBuilder(ui, h, 'selection', 'node', (rule, mode) =>
    selection.applyNodeSelectionQuery([rule], mode),
  );
  const saved = selection.collectSavedSelectionAttributes().map((x) => x.name);
  const saveName = ui.text('selection.name', 'selection');
  const savedPicker = ui.select(
    'selection.saved',
    [['', 'Current selection'], ...saved],
    '',
    (v) => {
      if (v) selection.restoreSelectionFromAttribute(v);
    },
  );
  const auto = ui.toggle('selection.auto', false);
  const matcher = ui.group(
    'Select matching nodes',
    ...query.controls,
    combo(
      ui.action('Replace', () => query.apply('replace')),
      ui.action('Add matches', () => query.apply('add')),
    ),
    ui.more('Selection updates', ui.row('Replace on change', auto)),
  );
  matcher.onchange = (e) => {
    if (auto.checked && e.target !== auto) query.apply('replace');
  };
  return [
    ui.group(
      'Current selection',
      el('strong', status),
      combo(
        ui.action('Center', () => selection.centerSelectedNodesOrNetwork()),
        ui.action('Expand neighbors', () => selection.expandSelectionToNeighbors()),
        ui.action('Clear', () => selection.clearSelection()),
      ),
    ),
    matcher,
    ui.more(
      'Saved selections',
      ui.row('Recall', savedPicker),
      ui.row('Attribute name', saveName),
      ui.action('Save selection', () => {
        const name = selection.saveSelectionToAttribute(saveName.value);
        if (!Array.from(savedPicker.options).some((o) => o.value === name))
          savedPicker.add(new Option(name, name));
        savedPicker.value = name;
      }),
    ),
  ];
}

function displayFieldValue(value) {
  if (Array.isArray(value)) return value.map(displayFieldValue).join(', ');
  if (value && typeof value === 'object' && 'id' in value)
    return value.id + ' (' + value.weight + ')';
  return String(value ?? '');
}

function fieldValuesMatch(a, b) {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((v, i) => fieldValuesMatch(v, b[i]));
  if (a && b && typeof a === 'object' && typeof b === 'object' && 'id' in a && 'id' in b)
    return a.id === b.id && a.weight === b.weight;
  return false;
}

function inspector(ui, h, signal) {
  const s = h.behavior.selection.state;
  const both = s.selectedNodes.size && s.selectedEdges.size;
  const scopePicker = both
    ? ui.select(
        'inspect.scope',
        [
          ['node', 'Nodes (' + s.selectedNodes.size + ')'],
          ['edge', 'Edges (' + s.selectedEdges.size + ')'],
        ],
        'node',
        render,
      )
    : null;
  const body = el('div');
  h.on('editing:changed', render, { signal });
  function render() {
    const scope = scopePicker?.value || (s.selectedNodes.size ? 'node' : 'edge');
    const ids = scope === 'node' ? s.selectedNodes : s.selectedEdges;
    if (!ids.size) {
      body.replaceChildren(
        el('p', 'Select a node or edge to inspect its attributes.', 'meta'),
        combo(
          ui.action('Browse nodes', () => ui.show('data', 'nodes')),
          ui.action('Browse edges', () => ui.show('data', 'edges')),
        ),
      );
      return;
    }
    const firstId = ids.values().next().value;
    const first = h.inspectElement(scope, firstId);
    if (!first) {
      body.replaceChildren();
      return;
    }
    const name =
      ids.size > 1 ? ids.size + ' selected ' + scope + 's' : capital(scope) + ' ' + firstId;
    const rows = [];
    if (scope === 'edge' && ids.size === 1)
      rows.push(
        ui.row(
          'Endpoints',
          el('span', first.source + (h.network.directed ? ' → ' : ' — ') + first.target),
        ),
      );
    const grid = el('table', null, 'sheet-table inspector-fields');
    const columnHeaders = grid.createTHead().insertRow();
    for (const title of ['Attribute', 'Type', 'Value']) columnHeaders.append(el('th', title));
    const fields = grid.createTBody();
    const visible = first.attributes.filter((a) => !a.name.startsWith('_'));
    if (visible.length > 5) {
      const search = el('input');
      search.type = 'search';
      search.placeholder = 'Find attribute';
      search.setAttribute('aria-label', 'Find attribute');
      search.oninput = () => {
        for (const row of fields.rows)
          row.hidden = !row.cells[0].textContent.toLowerCase().includes(search.value.toLowerCase());
      };
      rows.push(search);
    }
    const shared = new Map(visible.map((a) => [a.name, a.value]));
    for (const id of ids) {
      if (!shared.size) break;
      if (id === firstId) continue;
      for (const attr of h.inspectElement(scope, id)?.attributes || []) {
        if (shared.has(attr.name) && !fieldValuesMatch(attr.value, shared.get(attr.name)))
          shared.delete(attr.name);
      }
    }
    for (const attr of visible) {
      const mixed = !shared.has(attr.name);
      const current = mixed
        ? 'Multiple values'
        : attr.type === 'category'
          ? (attr.choices?.find((c) => c.id === attr.value)?.label ?? attr.value)
          : displayFieldValue(attr.value);
      let control = el('span', current);
      if (h.editing() && attr.editable) {
        const choices =
          attr.type === 'category'
            ? attr.choices?.map((c) => [c.id, c.label])
            : attr.type === 'boolean'
              ? [
                  ['true', 'True'],
                  ['false', 'False'],
                ]
              : null;
        control = el(choices ? 'select' : 'input');
        if (choices) {
          if (mixed) control.add(new Option('Multiple values', ''));
          for (const [v, t] of choices) control.add(new Option(t, v));
        }
        control.value = mixed ? '' : displayFieldValue(attr.value);
        control.placeholder = mixed ? 'Multiple values' : '';
        control.onchange = () => {
          const parse = (v) =>
            attr.type === 'boolean'
              ? v === 'true'
              : ['category', 'integer', 'unsignedInteger', 'float', 'double'].includes(attr.type)
                ? Number(v)
                : v;
          const value =
            attr.dimension > 1
              ? control.value.split(',').map((v) => parse(v.trim()))
              : parse(control.value);
          if (attr.dimension > 1 && value.length !== attr.dimension) {
            render();
            return;
          }
          try {
            for (const id of ids) h.setElementAttribute(scope, id, attr.name, value);
            render();
          } catch (error) {
            control.setCustomValidity(error.message);
            control.reportValidity();
            control.oninput = () => control.setCustomValidity('');
          }
        };
      }
      const line = fields.insertRow();
      line.insertCell().append(
        markField(
          ui.action(attr.name, () => ui.inspectField(scope, attr.name)),
          attr.name,
        ),
      );
      line.insertCell().textContent = attributeTypeLabel(attr.type, attr.dimension);
      control.setAttribute('aria-label', attr.name);
      line.insertCell().append(control);
    }
    body.replaceChildren(
      ui.group(name, ...rows, grid),
      ui.action('Deselect', () => h.behavior.selection.clearSelection()),
    );
  }
  render();
  return scopePicker ? [ui.row('Selection', scopePicker), body] : [body];
}

function styles(ui, h) {
  const s = h.behavior.selection,
    hover = h.behavior.hover || h.useBehavior('hover');
  const behaviorSwitch = (label, behavior, field, defaultValue) =>
    ui.row(
      label,
      ui.toggle('interaction.' + field, behavior.state?.[field] ?? defaultValue, (v) =>
        behavior.update({ [field]: v }),
      ),
    );
  const target = el('div');
  const stateKey = 'style.emphasis.state',
    kindKey = 'style.emphasis.kind';
  function draw() {
    const state = ui.get(stateKey, 'Selected'),
      kind = ui.get(kindKey, 'Nodes'),
      node = kind === 'Nodes',
      prefix = 'style.emphasis.' + state + '.' + kind + '.';
    const magnitude = (label, k, value) =>
      ui.row(
        label,
        ui.number(prefix + k, value, {
          min: 0,
          sliderMax: ['blendAlpha', 'tintAlpha', 'autoMix'].includes(k) ? 1 : 3,
          step: 0.05,
        }),
      );
    const paint = (label, k, value) => ui.row(label, ui.color(prefix + k, value));
    const list = [
      magnitude(node ? 'Size' : 'Width', 'size', 1),
      magnitude('Opacity gain', 'opacity', 1),
    ];
    if (node) list.push(magnitude('Outline', 'outline', 1));
    const advanced = [
      ui.row('Discard', ui.toggle(prefix + 'discard', false)),
      paint('Tint', 'tint', '#ffffff'),
      magnitude('Tint alpha', 'tintAlpha', 1),
      paint('Blend', 'blend', '#ffffff'),
      magnitude('Blend alpha', 'blendAlpha', 0),
    ];
    if (!state.startsWith('Other'))
      advanced.unshift(ui.row('Visibility boost', ui.toggle(prefix + 'boost', false)));
    else
      advanced.push(
        ui.row('Automatic color', ui.toggle(prefix + 'autoColor', true)),
        magnitude('Auto mix', 'autoMix', 0.5),
      );
    if (state === 'Hover')
      list.unshift(ui.row('Use highlight style', ui.toggle(prefix + 'useHighlight', false)));
    target.replaceChildren(...list, ui.more('Color & visibility', ...advanced));
  }
  draw();
  return [
    ui.group(
      'Picking',
      behaviorSwitch('Select nodes on click', s, 'nodeClick', true),
      behaviorSwitch('Select edges on click', s, 'edgeClick', false),
      behaviorSwitch('Hover nodes', hover, 'nodeHover', true),
      behaviorSwitch('Hover edges', hover, 'edgeHover', false),
    ),
    ui.group(
      'Emphasis',
      ui.row(
        'State',
        ui.select(
          stateKey,
          ['Selected', 'Hover', 'Highlighted', 'Other when selected', 'Other when highlighted'],
          'Selected',
          draw,
        ),
      ),
      ui.row('Apply to', ui.segment(kindKey, ['Nodes', 'Edges'], 'Nodes', draw)),
      target,
    ),
    ui.more(
      'Connected edges',
      behaviorSwitch('On hover', hover, 'hoverConnectedEdges', false),
      behaviorSwitch('On highlight', hover, 'highlightConnectedEdges', true),
      behaviorSwitch('On selection', s, 'selectedConnectedEdges', true),
      ui.row(
        'Direction',
        ui.select(
          'interaction.edgeDirection',
          [
            ['both', 'Both'],
            ['incoming', 'Incoming'],
            ['outgoing', 'Outgoing'],
          ],
          s.state.selectedEdgeDirection || 'both',
          (v) => s.update({ selectedEdgeDirection: v }),
        ),
      ),
    ),
    ui.more(
      'Hover labels & draw order',
      behaviorSwitch('Dim others on hover', hover, 'hoverAffectsOtherElements', false),
      behaviorSwitch('Hover label', hover, 'hoverLabel', true),
      ui.row(
        'Label source',
        ui.select(
          'interaction.labelSource',
          [
            'Auto',
            ...attributes(h.network, 'node')
              .filter((a) => a.type === 'String')
              .map((a) => a.name),
          ],
          'Auto',
          (v) => hover.update({ hoverLabelSource: v === 'Auto' ? 'auto' : v }),
        ),
      ),
      ui.row(
        'Draw active items on top',
        ui.toggle('interaction.onTop', h.interactionRenderOrder(), (v) =>
          h.interactionRenderOrder(v),
        ),
      ),
    ),
  ];
}

export function exploreView(tab, ui, h, { signal } = {}) {
  if (tab === 'inspect') return inspector(ui, h, signal);
  if (tab === 'select') return selection(ui, h);
  if (tab === 'filter') return filters(ui, h);
  return styles(ui, h);
}

export function analyzeView(_tab, ui, h, lifetime) {
  const weights = attributes(h.network, 'edge').filter(a =>
    ['Float', 'Double', 'Integer', 'UnsignedInteger'].includes(a.type) && a.dimension === 1,
  ).map(a => a.name);
  return analysisView(ui, h, weights, lifetime);
}
