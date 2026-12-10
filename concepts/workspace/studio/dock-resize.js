import { desktopLayout } from './workspace-layout.js';
// Keep separators outside dock contents. Panels can move without rebuilding their grips.
export const horizontalDock = (side) => side === 'top' || side === 'bottom';

export function dockLimits(studio, side) {
  if (!horizontalDock(side)) return [240, 650];
  const fraction = Number.parseFloat(
    getComputedStyle(studio).getPropertyValue('--row-max-fraction'),
  );
  return [96, Math.floor(innerHeight * (Number.isFinite(fraction) ? fraction : 0.5))];
}

export function mountDockResizers(studio, { requestedSize, resize, commit }) {
  const desktop = desktopLayout;
  const layer = document.createElement('div');
  layer.className = 'dock-resizers';
  studio.append(layer);
  const entries = [];
  for (const side of ['left', 'right', 'top', 'bottom']) {
    const host = document.getElementById(side);
    if (!host) continue;
    const horizontal = horizontalDock(side);
    const handle = document.createElement('div');
    handle.className = 'dock-resizer';
    handle.dataset.side = side;
    handle.tabIndex = 0;
    handle.setAttribute('role', 'separator');
    handle.setAttribute('aria-controls', side);
    handle.setAttribute('aria-orientation', horizontal ? 'horizontal' : 'vertical');
    handle.setAttribute('aria-label', 'Resize ' + side + ' dock');
    handle.title = 'Drag to resize ' + side + ' dock';
    layer.append(handle);
    entries.push({ side, host, handle });
    const measured = () => host.getBoundingClientRect()[horizontal ? 'height' : 'width'];
    const sign = side === 'right' || side === 'bottom' ? -1 : 1;
    const bounded = (size) => {
      const [min, max] = dockLimits(studio, side);
      return Math.round(Math.min(max, Math.max(min, size)));
    };
    handle.addEventListener('keydown', (event) => {
      const keys = horizontal ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
      if (!keys.includes(event.key)) return;
      event.preventDefault();
      resize(
        side,
        bounded(measured() + sign * (event.key === keys[1] ? 1 : -1) * (event.shiftKey ? 1 : 16)),
      );
      update();
      commit();
    });
    handle.addEventListener('pointerdown', (start) => {
      if (!start.isPrimary || start.button !== 0) return;
      start.preventDefault();
      handle.focus({ preventScroll: true });
      handle.setPointerCapture(start.pointerId);
      const coord = horizontal ? 'clientY' : 'clientX',
        first = measured(),
        original = requestedSize(side);
      const listeners = new AbortController();
      let changed = false;
      function move(event) {
        if (event.pointerId !== start.pointerId) return;
        const value = bounded(first + sign * (event[coord] - start[coord]));
        if (value === Math.round(first) && !changed) return;
        resize(side, value);
        changed = true;
        update();
      }
      function finish(cancel) {
        listeners.abort();
        if (handle.hasPointerCapture(start.pointerId))
          handle.releasePointerCapture(start.pointerId);
        if (!changed) return;
        if (cancel) {
          resize(side, original);
          update();
        } else commit();
      }
      const listen = (node, event, fn) =>
        node.addEventListener(event, fn, { signal: listeners.signal });
      listen(handle, 'pointermove', move);
      listen(handle, 'pointerup', (event) => {
        if (event.pointerId === start.pointerId) {
          move(event);
          finish(false);
        }
      });
      listen(handle, 'lostpointercapture', () => finish(true));
      listen(handle, 'pointercancel', (event) => {
        if (event.pointerId === start.pointerId) finish(true);
      });
      listen(window, 'blur', () => finish(true));
      listen(window, 'keydown', (event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          finish(true);
        }
      });
    });
  }
  function update() {
    const geometries = entries.map((e) => e.host.getBoundingClientRect());
    entries.forEach(({ side, host, handle }, i) => {
      const box = geometries[i],
        horizontal = horizontalDock(side);
      handle.hidden = !desktop.matches || !host.childElementCount || !box.width || !box.height;
      if (handle.hidden) return;
      const [min, max] = dockLimits(studio, side);
      handle.setAttribute('aria-valuemin', min);
      handle.setAttribute('aria-valuemax', max);
      handle.setAttribute('aria-valuenow', Math.round(horizontal ? box.height : box.width));
      const left = side === 'left' ? box.right : box.left;
      const top = side === 'top' ? box.bottom : box.top;
      handle.style.left = left + 'px';
      handle.style.top = top + 'px';
      if (horizontal) handle.style.width = box.width + 'px';
      else handle.style.height = box.height + 'px';
    });
  }
  update();
  return { update };
}
