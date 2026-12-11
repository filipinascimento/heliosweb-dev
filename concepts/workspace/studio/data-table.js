import { AttributeType } from '/docs/assets/vendor/helios/helios-network.js';
import { button, el } from './catalog.js';
import { markField } from './fields.js';

const ROW_HEIGHT = 28,
  HEAD_HEIGHT = 31,
  OVERSCAN = 4;
// CSS engines clamp very large box dimensions. Keep the scrollbar representable even
// for tens of millions of entries, with ordinary wheel/touch steps remaining pixel-local.
const MAX_TRACK = 8_000_000;

function valuesFor(net, prefix, field) {
  const { name, type, dimension } = field;
  if (type === AttributeType.MultiCategory) {
    const { offsets, ids, weights } = net['get' + prefix + 'MultiCategoryBuffers'](name);
    return (id) => {
      const cells = [],
        end = offsets[id + 1];
      for (let i = offsets[id]; i < Math.min(end, offsets[id] + 8); i++)
        cells.push(weights ? ids[i] + ' (' + weights[i] + ')' : ids[i]);
      return cells.join(', ') + (end - offsets[id] > 8 ? '…' : '');
    };
  }
  const buffer = net['get' + prefix + 'AttributeBuffer'](name);
  if (type === AttributeType.String) return (id) => buffer.getString(id) || '';
  if (buffer.get)
    return (id) => {
      const value = buffer.get(id);
      if (value === null || typeof value !== 'object') return String(value ?? '');
      if (ArrayBuffer.isView(value))
        return value.constructor.name + ' (' + value.byteLength + ' bytes)';
      return Array.isArray(value) ? 'Array (' + value.length + ' items)' : 'Object';
    };
  const { view } = buffer;
  if (dimension === 1)
    return (id) => (type === AttributeType.Boolean ? String(Boolean(view[id])) : String(view[id]));
  return (id) => {
    const at = id * dimension;
    return view.subarray(at, at + Math.min(dimension, 8)).join(', ') + (dimension > 8 ? '…' : '');
  };
}

export function mountDataTable(body, tab, h, { signal, inspect, inspectField }) {
  const net = h.network,
    nodes = tab === 'nodes',
    scope = nodes ? 'node' : 'edge',
    prefix = nodes ? 'Node' : 'Edge';
  const indexKey = nodes ? 'nodeIndices' : 'edgeIndices',
    countKey = nodes ? 'nodeCount' : 'edgeCount';
  const selected = () => h.behavior.selection.state[nodes ? 'selectedNodes' : 'selectedEdges'];
  const search = el('input', null, 'field'),
    only = el('input'),
    label = el('label');
  search.type = 'search';
  only.type = 'checkbox';
  label.append(only, document.createTextNode('Selected rows'));
  const toolbar = el('div', null, 'sheet-tools');
  toolbar.append(search, label);
  const viewport = el('div', null, 'sheet-wrap sheet-viewport');
  viewport.tabIndex = 0;
  viewport.setAttribute('role', 'region');
  viewport.setAttribute('aria-label', nodes ? 'Scrollable node rows' : 'Scrollable edge rows');
  const track = el('div', null, 'sheet-scroll-track'),
    grid = el('table', null, 'sheet-table sheet-grid');
  const columns = el('colgroup');
  grid.append(columns);
  const header = grid.createTHead().insertRow(),
    tbody = grid.createTBody();
  track.append(grid);
  viewport.append(track);
  const feedback = el('small', null, 'meta');
  const footer = el('div', null, 'sheet-footer');
  footer.append(feedback, button('Inspect selection', inspect));
  body.append(toolbar, viewport, footer);

  let fields,
    nameField,
    matches = null,
    searchToken = 0,
    searching = false,
    frame = 0;
  let physical = 0,
    logical = 0;
  const visible = new Map();
  let dirty = true,
    refreshSchema = false,
    refreshQuery = false;
  function schema() {
    const names = net['get' + prefix + 'AttributeNames']().filter((n) => !n.startsWith('_'));
    const descriptor = (name) => ({ name, ...net['get' + prefix + 'AttributeInfo'](name) });
    fields = names.slice(0, 4).map(descriptor);
    const name = names.find((n) => ['topic', 'name', 'label'].includes(n.toLowerCase()));
    nameField = name ? descriptor(name) : null;
    search.placeholder = name ? 'Find by ID or ' + name : 'Find by ID';
    search.setAttribute('aria-label', search.placeholder);
    header.replaceChildren();
    columns.replaceChildren();
    for (const key of ['ID', ...(nodes ? [] : ['From', 'To'])]) {
      const th = el('th', key);
      header.append(th);
      columns.append(el('col', null, 'sheet-id-column'));
    }
    for (const field of fields) {
      const th = el('th');
      th.append(
        markField(
          button(field.name, () => inspectField(scope, field.name), 'field-link'),
          field.name,
        ),
      );
      header.append(th);
      columns.append(el('col'));
    }
    grid.style.minWidth = (nodes ? 1 : 3) * 52 + fields.length * 108 + 'px';
    dirty = true;
    visible.clear();
    tbody.replaceChildren();
  }
  function pick(id, event) {
    const toggle = event.metaKey || event.ctrlKey;
    const mode =
      toggle && selected().has(id) ? 'remove' : event.shiftKey || toggle ? 'add' : 'replace';
    h.behavior.selection[nodes ? 'selectNodes' : 'selectEdges']([id], { mode });
  }
  tbody.onclick = (event) => {
    const row = event.target.closest('tr[data-id]');
    if (row) pick(+row.dataset.id, event);
  };
  tbody.ondblclick = (event) => {
    if (event.target.closest('tr[data-id]')) inspect();
  };
  function newRow() {
    const row = el('tr');
    const cell = row.insertCell(),
      id = el('button', null, 'sheet-record-id');
    id.type = 'button';
    cell.append(id);
    for (let i = 1; i < header.cells.length; i++) row.insertCell();
    return row;
  }
  function schedule() {
    if (!frame && !signal.aborted)
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (signal.aborted || h.network !== net) return;
        if (refreshSchema) {
          refreshSchema = false;
          schema();
        }
        if (refreshQuery) {
          refreshQuery = false;
          find(false);
        } else draw();
      });
  }
  function draw() {
    if (signal.aborted || h.network !== net) return;
    const count = matches ? matches.length : net[countKey];
    // Field-name buttons can increase the native header height on touch devices.
    const headerHeight = header.getBoundingClientRect().height || HEAD_HEIGHT;
    const logicalHeight = count * ROW_HEIGHT + headerHeight;
    const trackHeight = Math.min(MAX_TRACK, logicalHeight);
    track.style.height = trackHeight + 'px';
    viewport.style.setProperty('--sheet-height', trackHeight + 'px');
    // The header stays over the first rows. Scrolling and the scroll hints start below it.
    viewport.style.scrollPaddingTop = headerHeight + 'px';
    // Native scrollTop is relative to a bounded track. Large thumb jumps map proportionally.
    // For nearby scrolling we advance one logical pixel per pixel and occasionally rebase.
    const height = viewport.clientHeight;
    const available = Math.max(0, height - headerHeight);
    const maxPhysical = Math.max(0, trackHeight - height),
      maxLogical = Math.max(0, logicalHeight - height);
    let y = Math.min(maxPhysical, Math.max(0, viewport.scrollTop));
    if (maxLogical === maxPhysical || !y) logical = y;
    else if (y >= maxPhysical) logical = maxLogical;
    else if (Math.abs(y - physical) > Math.max(96, height))
      logical = (y / maxPhysical) * maxLogical;
    else {
      logical = Math.max(0, Math.min(maxLogical, logical + y - physical));
      const scaled = Math.round((logical / maxLogical) * maxPhysical);
      if (Math.abs(y - scaled) > Math.max(96, height)) y = viewport.scrollTop = scaled;
    }
    physical = y;
    const firstVisible = Math.min(count, Math.floor(logical / ROW_HEIGHT));
    const pastVisible = Math.min(count, Math.ceil((logical + available) / ROW_HEIGHT));
    const first = Math.max(0, firstVisible - OVERSCAN),
      end = Math.min(count, pastVisible + OVERSCAN);
    // Keep the table anchored at the scroll origin so native sticky column headers
    // stay visible even between a scrollbar jump and the next render frame.
    const before = Math.max(0, physical + first * ROW_HEIGHT - logical);
    const after = Math.max(0, trackHeight - headerHeight - before - (end - first) * ROW_HEIGHT);
    tbody.style.setProperty('--rows-before', before + 'px');
    tbody.style.setProperty('--rows-after', after + 'px');
    grid.setAttribute('aria-rowcount', count + 1);
    const free = [];
    for (const [index, row] of visible)
      if (index < first || index >= end) {
        row.remove();
        free.push(row);
        visible.delete(index);
      }
    const updates = [];
    let anchor = tbody.firstChild;
    for (let i = first; i < end; i++) {
      let row = visible.get(i);
      if (!row) {
        row = free.pop() || newRow();
        visible.set(i, row);
        updates.push([i, row]);
      } else if (dirty) updates.push([i, row]);
      if (row !== anchor) tbody.insertBefore(row, anchor);
      anchor = row.nextSibling;
    }
    dirty = false;
    if (updates.length) {
      // Acquire fresh WASM views for each batch. Only read IDs for the entering rows.
      net.withBufferAccess(
        () => {
          const ids = matches || net[indexKey];
          const edges = nodes ? null : net.edgesView;
          for (const [ordinal, row] of updates) {
            const id = ids[ordinal];
            row.dataset.id = id;
            row.setAttribute('aria-rowindex', ordinal + 2);
            row.cells[0].firstChild.textContent = id;
            if (edges) {
              row.cells[1].textContent = edges[2 * id];
              row.cells[2].textContent = edges[2 * id + 1];
            }
            row.classList.toggle('selected', selected().has(id));
          }
        },
        { [indexKey]: !matches },
      );
      // Scope each attribute reader to its own buffer session, including strings and vectors.
      fields.forEach((field, column) =>
        net.withBufferAccess(() => {
          const read = valuesFor(net, prefix, field);
          for (const [, row] of updates) {
            const cell = row.cells[(nodes ? 1 : 3) + column],
              value = read(+row.dataset.id);
            cell.textContent = value;
            cell.title = value;
          }
        }),
      );
    }
    feedback.textContent = searching
      ? 'Searching…'
      : count
        ? firstVisible + 1 + '–' + pastVisible + ' of ' + count
        : 'No rows';
  }
  function find(reset = true) {
    const token = ++searchToken,
      term = search.value.trim().toLowerCase();
    if (reset) {
      physical = logical = viewport.scrollTop = 0;
    }
    dirty = true;
    searching = false;
    if (!term && !only.checked) {
      matches = null;
      draw();
      return;
    }
    const result = [];
    if (term && !nameField) {
      const id = Number(term);
      if (
        Number.isSafeInteger(id) &&
        String(id) === term &&
        net['has' + prefix + 'Index'](id) &&
        (!only.checked || selected().has(id))
      )
        result.push(id);
      matches = result;
      draw();
      return;
    }
    const selection = only.checked ? selected().values() : null;
    const count = only.checked ? selected().size : net[countKey];
    let from = 0;
    if (reset || !matches) matches = [];
    searching = true;
    draw();
    function chunk() {
      if (signal.aborted || token !== searchToken || h.network !== net) return;
      const deadline = performance.now() + 7;
      do {
        const end = Math.min(count, from + 256);
        net.withBufferAccess(
          () => {
            const read = term && nameField ? valuesFor(net, prefix, nameField) : null;
            const ids = selection ? null : net[indexKey];
            for (; from < end; from++) {
              const id = selection ? selection.next().value : ids[from];
              if (selection && (id == null || !net['has' + prefix + 'Index'](id))) continue;
              if (!term || String(id) === term || (read && read(id).toLowerCase().includes(term)))
                result.push(id);
            }
          },
          { [indexKey]: !selection },
        );
      } while (from < count && performance.now() < deadline);
      if (from < count) setTimeout(chunk, 0);
      else {
        matches = result;
        dirty = true;
        searching = false;
        draw();
      }
    }
    chunk();
  }
  viewport.addEventListener('scroll', schedule, { passive: true, signal });
  search.oninput = only.onchange = () => find();
  body.onSelection = () => {
    if (only.checked) find(false);
    else
      for (const row of visible.values())
        row.classList.toggle('selected', selected().has(+row.dataset.id));
  };
  const observer = new ResizeObserver(schedule);
  observer.observe(viewport);
  observer.observe(header);
  function invalidate(schemaChanged = false) {
    searchToken++;
    refreshQuery = true;
    refreshSchema ||= schemaChanged;
    schedule();
  }
  const off = [
    net.on('topology:changed', () => invalidate()),
    ...['attribute:defined', 'attribute:removed'].map((type) =>
      net.on(type, (e) => {
        if (e.detail.scope !== scope || e.detail.name?.startsWith('_')) return;
        invalidate(true);
      }),
    ),
    net.on('attribute:changed', (e) => {
      if (e.detail.scope !== scope || e.detail.name?.startsWith('_')) return;
      if (nameField?.name === e.detail.name && search.value) invalidate();
      else if (fields.some((f) => f.name === e.detail.name)) {
        dirty = true;
        schedule();
      }
    }),
  ];
  signal.addEventListener(
    'abort',
    () => {
      searchToken++;
      cancelAnimationFrame(frame);
      observer.disconnect();
      off.forEach((fn) => fn());
      body.onSelection = null;
    },
    { once: true },
  );
  schema();
  draw();
}
