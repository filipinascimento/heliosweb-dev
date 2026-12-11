import { desktopLayout } from './workspace-layout.js';
// Pushing a dragged panel this far past where it stops docks it on that side. The docks
// above and below take a firmer push than the side docks.
const pushToDock = { left: 12, right: 12, top: 24, bottom: 24 };
// In full screen the pointer cannot leave the window. Reaching its edge is then the push.
const edgeReach = 4;
// The preview uses the same dock and insertion point as the eventual drop.
export function enablePanelDragging(panel, header, { place, commit, focus, rowBounds }) {
  header.title = 'Drag to dock or float';
  header.addEventListener('pointerdown', (start) => {
    if (
      start.button !== 0 ||
      !start.isPrimary ||
      start.target.closest('button') ||
      !desktopLayout.matches
    )
      return;
    // Cancel native text selection on the press, before the drag threshold is
    // reached. Header buttons and tabs still receive their normal activation.
    start.preventDefault();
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
    const zones = ['top','bottom','left','right'].map((side) => {
      const marker = document.createElement('span');
      marker.className = 'dock-mark';
      marker.dataset.side = side;
      marker.textContent = { left: 'Dock left', right: 'Dock right', top: 'Dock above', bottom: 'Dock below' }[side];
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
    // The frame is the window edge, and on the left the edge of the graph beside the
    // navigation. A panel is often taller than the space below it, so going down it stops
    // only when its header reaches the bottom edge. A push below is measured from there.
    // An edge that already lay outside counts only once it is pushed further out.
    const outside = { left: Infinity, right: Infinity, top: Infinity, bottom: Infinity };
    function pushedSide(x, y) {
      const left = x - offset.x;
      const past = {
        left: screen.left - left,
        right: left + panel.box.offsetWidth - innerWidth,
        top: offset.y - y,
        bottom: y - offset.y - (innerHeight - header.offsetHeight),
      };
      let side = null,
        beyond = 0;
      for (const name in past) {
        outside[name] = Math.min(outside[name], Math.max(0, past[name]));
        const over = past[name] - outside[name] - pushToDock[name];
        if (over >= beyond) [side, beyond] = [name, over];
      }
      return side;
    }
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
      const pushed = pushedSide(x, y);
      const side =
        hit?.side ??
        (y >= innerHeight - edgeReach
          ? 'bottom'
          : y <= edgeReach ? 'top'
          : x < screen.left + 80
            ? 'left'
            : x > screen.right - 80
              ? 'right'
              : pushed);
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
        horizontal = side === 'bottom' || side === 'top';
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
      const height = horizontal
        ? hostBox.height || Math.min(panel.box.scrollHeight, parseFloat(getComputedStyle(host).getPropertyValue('--row-height')) || innerHeight * .34, innerHeight * .5)
        : Math.min(panel.box.offsetHeight, available.height);
      const row = horizontal ? rowBounds(side, height) : null;
      const width = horizontal ? row.width : Math.min(panel.width, available.width * .42,
        innerWidth <= 1180 ? innerWidth * .29 : Infinity);
      // An empty bottom dock spans the graph. An occupied dock shows its insertion seam.
      const left = horizontal
        ? (next?.left ?? (last ? last.right - 4 : row.left))
        : (last ? hostBox.left : side === 'left' ? available.left : available.right - width);
      const top = horizontal
        ? (side === 'top' ? 0 : innerHeight - height)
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
          // Placing the panel again fits it to the window where it was dropped.
          place(panel, 'float', panel.box.offsetLeft, panel.box.offsetTop);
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
