// Sockets and cables are independent of their host panel and of the graph renderer.
import { el } from './catalog.js';
import { createMappingCords } from './mapping-cords.js';

const CHANNEL_COLORS = {
  color: '#79bbdd',
  size: '#dcab78',
  width: '#dcab78',
  shape: '#a8bd88',
  decoration: '#acb38c',
  outline: '#e08fb4',
  outlineColor: '#b196d0',
  position: '#5fc9bd',
  opacity: '#99b5b1',
  weight: '#d4ab90',
  style: '#b6b189',
};

export function mappingBoard({
  channels,
  attributes,
  selected,
  sourceFor,
  choose,
  chooseAttribute,
  connect,
  canConnect,
  fieldKind,
  preview,
  readView = (_, initial) => initial,
  saveView = () => {},
}) {
  const host = document.createElement('studio-map-board');
  const section = el('section', null, 'mapping-board');
  const search = el('input');
  search.type = 'search';
  search.placeholder = 'Find attribute';
  search.setAttribute('aria-label', 'Find mapping attribute');
  const grid = el('div', null, 'mapping-grid'),
    outlets = el('div', null, 'map-field-list'),
    inlets = el('div', null, 'map-channel-list');
  function column(title, list) {
    const col = el('div');
    col.append(el('h3', title, 'group-label'), list);
    return col;
  }
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('map-wires');
  svg.setAttribute('aria-hidden', 'true');
  grid.append(svg, column('Attributes', outlets), column('Visuals', inlets));
  const grip = el('div', null, 'map-height-grip');
  grip.tabIndex = 0;
  grip.setAttribute('role', 'separator');
  grip.setAttribute('aria-orientation', 'horizontal');
  grip.setAttribute('aria-label', 'Mapping board height');
  grip.setAttribute('aria-valuemin', '72');
  grip.setAttribute('aria-valuemax', '420');
  grip.title = 'Resize connections · Double-click to reset';
  grip.append(el('i'));
  const status = el('span', null, 'map-status');
  status.setAttribute('role', 'status');
  section.append(search, grid, grip, status);
  host.append(section);
  const outputs = new Map(),
    inputs = new Map();
  let physics,
    observer,
    listeners,
    queued = 0,
    drag = null,
    armed = null,
    awaiting = null,
    hover = null,
    point = null,
    inspectedAttribute = null,
    suppressClick = false;
  let previousPreview = null,
    height;
  const selectedSource = (id) => (outputs.has(sourceFor(id)) ? sourceFor(id) : null);

  function socket(label, name, source) {
    const b = el('div', null, 'map-socket');
    const body = el('button', null, 'socket-body');
    const jack = el('button', null, 'socket-jack');
    body.type = jack.type = 'button';
    b.dataset[source ? 'src' : 'dst'] = name;
    body.setAttribute('aria-label', source ? 'Attribute ' + label : label + ' channel');
    jack.setAttribute('aria-label', (source ? 'Attribute port, ' : 'Visual port, ') + label);
    const plug = el('i'),
      text = el('span', label);
    const marks = {
      color: '◉',
      size: '↔',
      outline: '◎',
      outlineColor: '◌',
      shape: '◇',
      position: '⌖',
      decoration: '⇢',
      width: '↔',
      opacity: '◑',
      weight: 'B',
      style: '𝑖',
    };
    const mark = el('span', source ? fieldKind?.(name) || '' : marks[name] || '•', 'socket-type');
    mark.setAttribute('aria-hidden', 'true');
    text.className = 'socket-text';
    body.append(mark, text);
    jack.append(plug);
    b.append(...(source ? [body, jack] : [jack, body]));
    if (source) {
      body.title = label + ' attribute options';
      jack.title = 'Connect ' + label;
      outputs.set(name, b);
      outlets.append(b);
    } else {
      body.setAttribute('aria-keyshortcuts', 'Delete Backspace');
      inputs.set(name, b);
      inlets.append(b);
    }
    return b;
  }
  for (const name of attributes) socket(name, name, true);
  const empty = el('span', 'No matching attributes', 'map-empty');
  empty.hidden = !!attributes.length;
  outlets.append(empty);
  for (const [id, label] of Object.entries(channels)) socket(label, id, false);
  function refreshInputStates() {
    const sourceAnchor = drag?.active ? (drag.fromSource ? drag.attr : null) : armed;
    const channelAnchor = drag?.active ? (drag.fromSource ? null : drag.channel) : awaiting;
    for (const [name, b] of outputs) {
      b.classList.toggle('available-port', !!channelAnchor && canConnect(channelAnchor, name));
      b.classList.toggle('incompatible-port', !!channelAnchor && !canConnect(channelAnchor, name));
      b.querySelector('.socket-body').setAttribute('aria-pressed', String(name === inspectedAttribute));
      b.querySelector('.socket-jack').setAttribute('aria-pressed', String(name === armed));
      b.querySelector('.socket-jack').disabled = !!awaiting && !canConnect(awaiting, name);
      b.classList.toggle('is-current', name === inspectedAttribute);
    }
    for (const [id, b] of inputs) {
      b.classList.toggle('available-port', !!sourceAnchor && canConnect(id, sourceAnchor));
      b.classList.toggle('incompatible-port', !!sourceAnchor && !canConnect(id, sourceAnchor));
      b.classList.toggle('is-current', !inspectedAttribute && id === selected);
      b.querySelector('.socket-body').setAttribute(
        'aria-pressed',
        String(!inspectedAttribute && id === selected),
      );
      const jack = b.querySelector('.socket-jack');
      jack.setAttribute('aria-pressed', String(id === awaiting));
      jack.disabled = !!armed && !canConnect(id, armed);
      const attr = selectedSource(id);
      b.classList.toggle('is-mapped', !!attr);
      b.querySelector('.socket-body').title = channels[id] + ' mapping options';
      jack.title =
        channels[id] +
        (attr
          ? ' ← ' + attr + ' · Drag to rewire. Click the plug to disconnect.'
          : ' · Choose or drag to an attribute');
    }
    // A connector has no colour of its own. A connection gives its line and both of its
    // connectors one colour. An attribute that feeds several visuals shows all of its lines.
    const lines = new Map();
    for (const [id, b] of inputs) {
      const attr = selectedSource(id);
      const color = CHANNEL_COLORS[id] || '#ba9d84';
      if (attr) {
        b.style.setProperty('--socket', color);
        lines.set(attr, [...(lines.get(attr) || []), color]);
      } else b.style.removeProperty('--socket');
    }
    for (const [name, b] of outputs) {
      const colors = [...new Set(lines.get(name) || [])];
      b.classList.toggle('is-mapped', colors.length > 0);
      b.classList.toggle('is-mixed', colors.length > 1);
      if (colors.length) b.style.setProperty('--socket', colors[0]);
      else b.style.removeProperty('--socket');
      if (colors.length > 1) {
        const share = 100 / colors.length;
        b.style.setProperty(
          '--socket-mix',
          'conic-gradient(' + colors.map((color, index) => color + ' ' + index * share + '% ' + (index + 1) * share + '%').join(', ') + ')',
        );
      } else b.style.removeProperty('--socket-mix');
    }
  }
  function resize(value) {
    height = Math.max(72, Math.min(420, value));
    grid.style.setProperty('--list-height', height + 'px');
    grip.setAttribute('aria-valuenow', String(Math.round(height)));
    queueDraw();
  }
  function draw() {
    if (!physics || !grid.getClientRects().length) return;
    const g = grid.getBoundingClientRect(),
      left = outlets.getBoundingClientRect(),
      right = inlets.getBoundingClientRect();
    const listTop = left.top - g.top,
      listBottom = Math.max(left.bottom, right.bottom) - g.top;
    svg.style.clipPath =
      'inset(' + Math.max(0, listTop - 4) + 'px 0 ' + Math.max(0, g.height - listBottom - 12) + 'px 0)';
    grip.setAttribute(
      'aria-valuenow',
      String(Math.round(height ?? Math.max(left.height, right.height))),
    );
    function end(name, src, rank) {
      const b = (src ? outputs : inputs).get(name);
      if (!b || b.hidden) return null;
      const port = b.querySelector('i').getBoundingClientRect(),
        bounds = src ? left : right;
      const y = port.top + port.height / 2;
      const side = y < bounds.top + 2 ? 'above' : y > bounds.bottom - 2 ? 'below' : null;
      if (!side) return { x: port.left + port.width / 2 - g.left, y: y - g.top };
      const offset =
        (right.left - left.right) * (0.08 + (0.28 * (rank + 0.5)) / Math.max(1, inputs.size));
      return {
        side,
        x: (src ? left.right + offset : right.left - offset) - g.left,
        y: (side === 'above' ? bounds.top + 1.5 : bounds.bottom - 1.5) - g.top,
      };
    }
    const moving = drag?.active ? drag : null,
      target = moving?.target || hover;
    const pendingSource = moving?.attr || armed,
      pendingChannel = moving?.channel || awaiting;
    const targetId = target?.dataset.dst || (target?.dataset.src ? pendingChannel : null);
    const specs = [];
    for (const [id] of inputs) {
      const src = selectedSource(id);
      if (!src || id === moving?.original || id === targetId) continue;
      const rank = specs.length,
        a = end(src, true, rank),
        b = end(id, false, rank);
      if (a && b) specs.push({ id, channel: id, rank, a, b, color: CHANNEL_COLORS[id] });
    }
    if (moving || armed || awaiting) {
      const fromSource = moving ? moving.fromSource : !!armed;
      const anchor = end(fromSource ? pendingSource : pendingChannel, fromSource, 0);
      if (anchor) {
        const snapped = target
          ? end(fromSource ? target.dataset.dst : target.dataset.src, !fromSource, 0)
          : null;
        const cursor = moving || point;
        const tip =
          snapped ||
          (cursor
            ? { x: cursor.x - g.left, y: cursor.y - g.top }
            : { x: (left.right + right.left) / 2 - g.left, y: anchor.y + 12 });
        specs.push({
          id: moving?.original || 'loose',
          channel: null,
          rank: 0,
          a: fromSource ? anchor : tip,
          b: fromSource ? tip : anchor,
          color: CHANNEL_COLORS[targetId || pendingChannel] || 'var(--accent)',
          tip: snapped ? null : tip,
          loose: true,
        });
      }
    }
    physics.update(specs);
  }
  function queueDraw() {
    if (!queued)
      queued = requestAnimationFrame(() => {
        queued = 0;
        draw();
      });
  }
  function setPreview(key, attr) {
    const next = key && attr ? JSON.stringify([key, attr]) : null;
    if (next !== previousPreview) {
      previousPreview = next;
      preview?.(key, attr);
    }
  }
  function clearArming() {
    hover?.classList.remove('cable-target');
    armed = awaiting = hover = point = null;
    refreshInputStates();
    setPreview(null, null);
    queueDraw();
  }
  function arm(name, channel) {
    clearArming();
    armed = name;
    awaiting = channel;
    refreshInputStates();
    queueDraw();
  }
  function nearestTarget(event, srcAnchor, attr, id) {
    const b = document.elementFromPoint(event.clientX, event.clientY)?.closest('.map-socket');
    if (!b || !grid.contains(b) || (srcAnchor ? !b.dataset.dst : !b.dataset.src)) return null;
    return canConnect(b.dataset.dst || id, b.dataset.src || attr) ? b : null;
  }
  function markTarget(b) {
    hover?.classList.remove('cable-target');
    hover = b;
    b?.classList.add('cable-target');
    if (b) setPreview(b.dataset.dst || drag?.channel || awaiting, b.dataset.src || drag?.attr || armed);
    else setPreview(null, null);
  }
  function unpatch(id, keepLoose) {
    const attr = selectedSource(id);
    if (!attr) return;
    clearArming();
    if (keepLoose && outputs.get(attr).hidden) {
      search.value = '';
      search.oninput();
    }
    connect(id, null);
    selected = id;
    if (keepLoose) {
      arm(attr, null);
      outputs.get(attr)?.querySelector('.socket-jack').focus({ preventScroll: true });
    }
    status.textContent = channels[id] + ' disconnected';
  }
  function patch(id, attr, original) {
    if (!canConnect(id, attr)) return;
    clearArming();
    connect(id, attr, original);
    selected = id;
    refreshInputStates();
    draw();
    inputs.get(id)?.querySelector('.socket-body').focus({ preventScroll: true });
    status.textContent = attr + ' → ' + channels[id];
  }
  function filter() {
    clearArming();
    for (const [name, b] of outputs)
      b.hidden = !name.toLowerCase().includes(search.value.trim().toLowerCase());
    empty.hidden = [...outputs.values()].some((b) => !b.hidden);
    draw();
  }
  search.oninput = () => {
    saveView('query', search.value);
    filter();
  };
  function down(e) {
    if (e.button !== 0 || !e.isPrimary || drag) return;
    suppressClick = false;
    const b = e.target.closest('.map-socket'),
      wire = e.target.closest('.cable-hit,.cable-plug');
    if (!b && !wire) return;
    if (e.pointerType === 'touch' && b && !e.target.closest('.socket-jack')) return;
    let attr = b?.dataset.src,
      channel = b?.dataset.dst,
      fromSource = !!attr;
    if (wire) {
      channel = wire.parentNode.dataset.channel;
      if (!channel) {
        attr = armed;
        if (!attr) return;
        fromSource = true;
      } else {
        const path = wire.parentNode.querySelector('.cable-hit'),
          m = path.getScreenCTM();
        const a = path.getPointAtLength(0).matrixTransform(m),
          z = path.getPointAtLength(path.getTotalLength()).matrixTransform(m);
        fromSource =
          Math.hypot(e.clientX - a.x, e.clientY - a.y) > Math.hypot(e.clientX - z.x, e.clientY - z.y);
      }
    }
    const connected = channel && selectedSource(channel);
    if (connected) {
      attr = connected;
      if (b) fromSource = true;
    }
    drag = {
      pid: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      attr,
      channel,
      fromSource,
      original: connected ? channel : null,
      active: false,
      target: null,
    };
  }
  function move(e) {
    if (drag && drag.pid === e.pointerId) {
      if (!drag.active && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 4) return;
      if (!drag.active) {
        clearArming();
        drag.active = true;
        grid.setPointerCapture(e.pointerId);
        grid.classList.add('patching');
        refreshInputStates();
        suppressClick = true;
      }
      drag.x = e.clientX;
      drag.y = e.clientY;
      drag.target = nearestTarget(e, drag.fromSource, drag.attr, drag.channel);
      markTarget(drag.target);
      draw();
    } else if (!drag && (armed || awaiting) && e.pointerType !== 'touch' && grid.contains(e.target)) {
      point = { x: e.clientX, y: e.clientY };
      markTarget(nearestTarget(e, !!armed, armed, awaiting));
      draw();
    }
  }
  function finish(e, cancelled) {
    if (!drag || e.pointerId !== drag.pid) return;
    const d = drag;
    drag = null;
    if (!d.active) return;
    const b = cancelled ? null : nearestTarget(e, d.fromSource, d.attr, d.channel);
    grid.classList.remove('patching');
    markTarget(null);
    if (grid.hasPointerCapture(d.pid)) grid.releasePointerCapture(d.pid);
    if (b) patch(b.dataset.dst || d.channel, b.dataset.src || d.attr, d.original);
    else if (!cancelled && d.original) {
      physics.retract(d.original, d.fromSource);
      unpatch(d.original, false);
    } else {
      if (!d.original) physics.retract('loose', d.fromSource);
      clearArming();
      draw();
    }
  }
  function clicked(e) {
    if (suppressClick && e.detail) {
      e.preventDefault();
      e.stopPropagation();
      suppressClick = false;
      return;
    }
    const b = e.target.closest('.map-socket');
    if (!b) return;
    const attr = b.dataset.src;
    const id = b.dataset.dst;
    if (e.target.closest('.socket-jack')) {
      if (attr) {
        if (awaiting) patch(awaiting, attr);
        else arm(armed === attr ? null : attr, null);
      } else if (armed) patch(id, armed);
      else if (selectedSource(id)) unpatch(id, true);
      else arm(null, awaiting === id ? null : id);
      return;
    }
    clearArming();
    inspectedAttribute = attr ?? null;
    if (attr) chooseAttribute(attr);
    else {
      selected = id;
      choose(id);
    }
    refreshInputStates();
  }
  function keydown(e) {
    if (e.key === 'Escape') {
      if (drag) finish({ pointerId: drag.pid }, true);
      clearArming();
      markTarget(null);
      return;
    }
    const id = grid.contains(e.target) && e.target.closest('.map-socket')?.dataset.dst;
    if (id && ['Delete', 'Backspace'].includes(e.key)) {
      e.preventDefault();
      unpatch(id, true);
    }
  }
  grid.addEventListener('pointerdown', down);
  grid.addEventListener('click', clicked, true);
  grid.addEventListener('focusin', (e) => {
    queueDraw();
    if (!(armed || awaiting) || drag || !e.target.matches('.socket-jack:focus-visible')) return;
    const b = e.target.closest('.map-socket');
    if (
      b &&
      ((armed && b.dataset.dst && canConnect(b.dataset.dst, armed)) ||
        (awaiting && b.dataset.src && canConnect(awaiting, b.dataset.src)))
    ) {
      markTarget(b);
      queueDraw();
    }
  });
  grid.addEventListener('focusout', queueDraw);
  grid.addEventListener('pointerleave', () => {
    if (!drag) {
      point = null;
      markTarget(null);
      queueDraw();
    }
  });
  for (const [list, key] of [
    [outlets, 'sourcesTop'],
    [inlets, 'channelsTop'],
  ]) {
    list.onscroll = () => {
      saveView(key, list.scrollTop);
      queueDraw();
    };
  }
  let gripStart = null;
  grip.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    gripStart = { y: e.clientY, height: Math.max(inlets.clientHeight, outlets.clientHeight) };
    grip.setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  grip.onpointermove = (e) => {
    if (gripStart) resize(gripStart.height + e.clientY - gripStart.y);
  };
  grip.onpointerup =
    grip.onpointercancel =
    grip.onlostpointercapture =
      () => {
        if (gripStart && height != null) saveView('height', height);
        gripStart = null;
      };
  grip.ondblclick = () => {
    height = null;
    saveView('height', null);
    grid.style.removeProperty('--list-height');
    queueDraw();
  };
  grip.onkeydown = (e) => {
    const steps = { ArrowUp: -12, ArrowDown: 12, Home: -420, End: 420 };
    if (e.key in steps) {
      e.preventDefault();
      resize(Math.max(inlets.clientHeight, outlets.clientHeight) + steps[e.key]);
      saveView('height', height);
    }
  };
  host.updateSelection = (id, attr = null) => {
    selected = id;
    inspectedAttribute = attr;
    refreshInputStates();
    queueDraw();
  };
  host.disconnectSelected = () => unpatch(selected, true);
  host.startBoard = () => {
    physics = createMappingCords(svg);
    search.value = readView('query', '');
    filter();
    const savedHeight = readView('height', null);
    if (savedHeight != null) resize(savedHeight);
    outlets.scrollTop = readView('sourcesTop', 0);
    inlets.scrollTop = readView('channelsTop', 0);
    observer = new ResizeObserver(queueDraw);
    observer.observe(grid);
    listeners = new AbortController();
    const options = { signal: listeners.signal };
    window.addEventListener('pointermove', move, options);
    window.addEventListener('pointerup', (e) => finish(e, false), options);
    window.addEventListener('pointercancel', (e) => finish(e, true), options);
    grid.addEventListener(
      'lostpointercapture',
      (e) => {
        if (e.target === grid) finish(e, true);
      },
      options,
    );
    window.addEventListener('keydown', keydown, options);
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (!grid.contains(e.target) && !drag) {
          markTarget(null);
          clearArming();
        }
      },
      options,
    );
    refreshInputStates();
    queueDraw();
  };
  host.stopBoard = () => {
    listeners?.abort();
    observer?.disconnect();
    cancelAnimationFrame(queued);
    queued = 0;
    physics?.dispose();
    physics = null;
    drag = armed = awaiting = point = hover = null;
    setPreview(null, null);
  };
  return host;
}
if (!customElements.get('studio-map-board'))
  customElements.define(
    'studio-map-board',
    class extends HTMLElement {
      connectedCallback() {
        this.startBoard();
      }
      disconnectedCallback() {
        this.stopBoard();
      }
    },
  );
