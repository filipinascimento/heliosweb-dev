// The preview uses the same dock and insertion point as the eventual drop.
export function enablePanelDragging(panel, header, { place, commit, focus }) {
  header.title = 'Drag to dock or float';
  header.addEventListener('pointerdown', (start) => {
    if (
      start.button !== 0 ||
      !start.isPrimary ||
      start.target.closest('button') ||
      !matchMedia('(min-width:801px)').matches
    )
      return;
    const original = {
      dock: panel.dock,
      x: panel.x,
      y: panel.y,
      next: panel.box.nextElementSibling,
      width: panel.width,
    };
    const bounds = panel.box.getBoundingClientRect();
    const offset = { x: start.clientX - bounds.left, y: start.clientY - bounds.top };
    const screen = document.querySelector('#canvas-area').getBoundingClientRect();
    const layer = document.createElement('div');
    layer.className = 'dock-guide';
    layer.setAttribute('aria-hidden', 'true');
    const zones = ['left', 'right', 'bottom'].map((side) => {
      const marker = document.createElement('span');
      marker.className = 'dock-mark';
      marker.dataset.side = side;
      marker.textContent = { left: 'Dock left', right: 'Dock right', bottom: 'Dock below' }[side];
      layer.append(marker);
      return { side, marker, host: document.getElementById(side) };
    });
    const preview = document.createElement('div');
    preview.className = 'dock-preview';
    const hint = document.createElement('span');
    hint.className = 'drag-hint';
    layer.append(preview, hint);
    panel.box.classList.add('lifted');
    let active = false,
      target = null,
      before = null;
    function move(event) {
      if (event.pointerId !== start.pointerId) return;
      const { clientX: x, clientY: y } = event;
      if (!active) {
        if (Math.hypot(x - start.clientX, y - start.clientY) < 6) return;
        active = true;
        focus(panel.key);
        place(panel, 'float', bounds.left, bounds.top);
        offset.x = Math.min(offset.x, panel.box.offsetWidth - 12);
        panel.box.classList.add('moving');
        document.body.append(layer);
        document.body.classList.add('dragging-panel');
        layer.style.setProperty('--graph-left', screen.left + 'px');
      }
      panel.box.style.left =
        Math.max(0, Math.min(innerWidth - panel.box.offsetWidth, x - offset.x)) + 'px';
      panel.box.style.top =
        Math.max(0, Math.min(innerHeight - header.offsetHeight, y - offset.y)) + 'px';
      const hit =
        zones.find(({ marker }) => {
          const r = marker.getBoundingClientRect();
          return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
        }) ??
        zones.find(({ host }) => {
          const b = host.getBoundingClientRect();
          return (
            b.width && x >= b.left - 6 && x <= b.right + 6 && y >= b.top - 6 && y <= b.bottom + 10
          );
        });
      const side =
        hit?.side ??
        (y >= innerHeight - 58
          ? 'bottom'
          : x < screen.left + 80
            ? 'left'
            : x > screen.right - 80
              ? 'right'
              : null);
      target = zones.find((z) => z.side === side);
      before = null;
      for (const zone of zones) {
        zone.marker.classList.toggle('hot', zone === target);
        zone.host.classList.toggle('receiving', zone === target);
      }
      hint.textContent = target ? target.marker.textContent : 'Float panel';
      hint.style.left = Math.min(innerWidth - 108, x + 14) + 'px';
      hint.style.top = Math.max(4, Math.min(innerHeight - 29, y + 17)) + 'px';
      preview.hidden = !target;
      if (!target) return;
      const host = target.host,
        horizontal = side === 'bottom';
      const children = [...host.children];
      before =
        children.find((child) => {
          const r = child.getBoundingClientRect();
          return horizontal ? x < r.left + r.width / 2 : y < r.top + r.height / 2;
        }) || null;
      const next = before?.getBoundingClientRect();
      const last = children.at(-1)?.getBoundingClientRect();
      const hostBox = host.getBoundingClientRect();
      const available = document.getElementById('canvas-area').getBoundingClientRect();
      const width = horizontal ? available.width : Math.min(panel.width, available.width * .42,
        innerWidth <= 1180 ? innerWidth * .29 : Infinity);
      const height = horizontal
        ? hostBox.height || Math.min(panel.box.scrollHeight, parseFloat(host.style.getPropertyValue('--bottom-height')) || innerHeight * .34, innerHeight * .5)
        : Math.min(panel.box.offsetHeight, available.height);
      // An empty bottom dock spans the graph. An occupied dock shows its insertion seam.
      const left = horizontal
        ? (next?.left ?? (last ? last.right - 4 : available.left))
        : (last ? hostBox.left : side === 'left' ? available.left : available.right - width);
      const top = horizontal
        ? innerHeight - height
        : (next?.top ?? (last ? Math.min(last.bottom, available.bottom - 4) : available.top));
      hint.style.left = Math.max(available.left + 4, Math.min(available.right - 115, left + 12)) + 'px';
      hint.style.top = Math.max(4, Math.min(innerHeight - 32, top + 7)) + 'px';
      preview.dataset.shape = children.length ? (horizontal ? 'vertical' : 'horizontal') : 'panel';
      Object.assign(preview.style, {
        left: left + 'px',
        top: top + 'px',
        width: (horizontal && last ? 4 : last?.width || width) + 'px',
        height: (!horizontal && last ? 4 : height) + 'px',
      });
    }
    const listeners = new AbortController();
    const listen = (type, fn) => window.addEventListener(type, fn, { signal: listeners.signal });
    function finish(cancel) {
      listeners.abort();
      panel.box.classList.remove('lifted');
      if (!active) return;
      if (cancel) {
        panel.width = original.width;
        place(panel, original.dock, original.x, original.y);
        if (original.next?.parentElement === panel.box.parentElement)
          original.next.before(panel.box);
      } else {
        if (target) {
          place(panel, target.side);
          before?.before(panel.box);
        } else {
          panel.x = panel.box.offsetLeft;
          panel.y = panel.box.offsetTop;
        }
        commit(panel);
      }
      for (const zone of zones) zone.host.classList.remove('receiving');
      layer.remove();
      panel.box.classList.remove('moving');
      document.body.classList.remove('dragging-panel');
    }
    listen('pointermove', move);
    listen('pointerup', (e) => {
      if (e.pointerId === start.pointerId) {
        if (active) move(e);
        finish(false);
      }
    });
    listen('pointercancel', (e) => {
      if (e.pointerId === start.pointerId) finish(true);
    });
    listen('keydown', (e) => {
      if (e.key === 'Escape') finish(true);
    });
    listen('blur', () => finish(true));
  });
}

export function addWidthHandle(panel, resize, done) {
  const handle = document.createElement('div');
  handle.className = 'dock-width';
  handle.tabIndex = 0;
  handle.setAttribute('role', 'separator');
  handle.setAttribute('aria-orientation', 'vertical');
  handle.setAttribute('aria-label', 'Resize dock');
  handle.setAttribute('aria-valuemin', '240');
  handle.setAttribute('aria-valuemax', '650');
  handle.title = 'Drag to resize dock';
  panel.box.append(handle);
  handle.onpointerdown = (start) => {
    if (!start.isPrimary || start.button !== 0) return;
    start.preventDefault();
    handle.setPointerCapture(start.pointerId);
    const below = panel.dock === 'bottom';
    const first = below ? panel.box.offsetHeight : panel.box.getBoundingClientRect().width;
    const original = below ? first : panel.width;
    const scale = panel.dock === 'right' ? -1 : 1;
    handle.onpointermove = (e) => {
      if (e.pointerId === start.pointerId)
        resize(panel, first + (below ? start.clientY - e.clientY : scale * (e.clientX - start.clientX)));
    };
    const end = (e) => {
      if (e.pointerId !== start.pointerId) return;
      if (e.type === 'pointercancel') resize(panel, original);
      handle.onpointermove = handle.onpointerup = handle.onpointercancel = null;
      done();
    };
    handle.onpointerup = handle.onpointercancel = end;
  };
  handle.onkeydown = (e) => {
    const below = panel.dock === 'bottom';
    const keys = below ? ['ArrowDown', 'ArrowUp'] : ['ArrowLeft', 'ArrowRight'];
    const d = e.key === keys[0] ? -1 : e.key === keys[1] ? 1 : 0;
    if (!d) return;
    e.preventDefault();
    resize(panel, (below ? panel.box.offsetHeight : panel.width) + d * (panel.dock === 'right' ? -1 : 1) * (e.shiftKey ? 1 : 16));
    done();
  };
  return handle;
}
