// The focused panel is a bottom sheet on phones. One grip straddles its top edge, so a
// thumb that lands slightly above or below the edge still starts the resize.
export const sheetSizes = ['peek', 'half', 'tall'];
// Matches the 76dvh ceiling in phone-sheet.css.
const tallFraction = 0.76;
const heightProperty = '--phone-sheet-height';

export function mountPhoneSheet(studio) {
  const body = document.body;
  const grip = document.createElement('div');
  grip.className = 'sheet-grip';
  grip.tabIndex = 0;
  grip.setAttribute('role', 'separator');
  grip.setAttribute('aria-orientation', 'horizontal');
  grip.setAttribute('aria-label', 'Resize panel');
  grip.title = 'Drag to resize the panel';
  studio.append(grip);

  const sheet = () => studio.querySelector(':is(.dock, #floats) > .module.focus');
  // The grip is displayed only while the portrait sheet layout is in effect.
  const active = () => grip.getClientRects().length > 0;
  const size = () => body.dataset.sheet || 'half';
  const measured = (box) => box.getBoundingClientRect().height;

  function limits(box) {
    const top = box.getBoundingClientRect().top;
    const titleRow = box.querySelector('.panel-actions').getBoundingClientRect();
    const min = Math.ceil(titleRow.bottom - top) + 4;
    return [min, Math.max(min, Math.round(innerHeight * tallFraction))];
  }
  // Below this height the sheet shows its header and no usable content.
  const contentFloor = (box, min) => Math.max(min, measured(box.querySelector('.module-head'))) + 28;

  function describe() {
    const label = 'Change sheet height · ' + size();
    for (const button of studio.querySelectorAll('.sheet-size')) {
      button.title = label;
      button.setAttribute('aria-label', label);
    }
    const box = sheet();
    if (!box || !active()) return;
    const [min, max] = limits(box);
    grip.setAttribute('aria-valuemin', min);
    grip.setAttribute('aria-valuemax', max);
    grip.setAttribute('aria-valuenow', Math.round(measured(box)));
  }

  function set(next, height) {
    body.dataset.sheet = next;
    if (next === 'custom') body.style.setProperty(heightProperty, Math.round(height) + 'px');
    else body.style.removeProperty(heightProperty);
    describe();
  }

  // A height without usable content collapses to the title row, and the ceiling becomes
  // the tall preset. Anything between keeps the chosen height.
  function settle(box, height) {
    const [min, max] = limits(box);
    if (height < contentFloor(box, min)) set('peek');
    else if (height >= max - 12) set('tall');
    else set('custom', height);
  }

  function cycle() {
    set(sheetSizes[(sheetSizes.indexOf(size()) + 1) % sheetSizes.length]);
  }

  function drag(start) {
    const box = sheet();
    if (!box || !active() || !start.isPrimary || start.button !== 0) return;
    start.preventDefault();
    const surface = start.currentTarget;
    surface.setPointerCapture(start.pointerId);
    const original = { size: size(), height: Number.parseFloat(body.style.getPropertyValue(heightProperty)) };
    const first = measured(box);
    const [min, max] = limits(box);
    const listeners = new AbortController();
    let height = first,
      changed = false;
    function move(event) {
      if (event.pointerId !== start.pointerId) return;
      const dy = event.clientY - start.clientY;
      // A press on the title that barely moves is not a resize.
      if (!changed && Math.abs(dy) < 4) return;
      changed = true;
      height = Math.min(max, Math.max(min, first - dy));
      set('custom', height);
      grip.classList.add('dragging');
    }
    function finish(cancel) {
      listeners.abort();
      if (surface.hasPointerCapture(start.pointerId)) surface.releasePointerCapture(start.pointerId);
      grip.classList.remove('dragging');
      if (!changed) return;
      if (cancel) set(original.size, original.height);
      // A short pull up from the collapsed row opens the fitted sheet.
      else if (original.size === 'peek' && height - first > 24 && height < contentFloor(box, min)) set('half');
      else settle(box, height);
    }
    const listen = (node, type, fn) => node.addEventListener(type, fn, { signal: listeners.signal });
    listen(surface, 'pointermove', move);
    listen(surface, 'pointerup', (event) => {
      if (event.pointerId !== start.pointerId) return;
      move(event);
      finish(false);
    });
    listen(surface, 'pointercancel', (event) => {
      if (event.pointerId === start.pointerId) finish(true);
    });
    // Capturing on a header moves the touch's implicit capture away from its title or
    // tab row. That loss bubbles here and is not the end of this drag.
    listen(surface, 'lostpointercapture', (event) => {
      if (event.target === surface) finish(true);
    });
    listen(window, 'blur', () => finish(true));
    listen(window, 'keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      finish(true);
    });
  }

  grip.addEventListener('pointerdown', (start) => {
    grip.focus({ preventScroll: true });
    drag(start);
  });
  grip.addEventListener('keydown', (event) => {
    const box = sheet();
    if (!box || !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Home') set('peek');
    else if (event.key === 'End') set('tall');
    else if (size() === 'peek') {
      // Leaving the collapsed row with the keyboard opens the fitted sheet first.
      if (event.key === 'ArrowUp') set('half');
    } else {
      const [min, max] = limits(box);
      const step = (event.key === 'ArrowUp' ? 1 : -1) * (event.shiftKey ? 1 : 16);
      settle(box, Math.min(max, Math.max(min, measured(box) + step)));
    }
  });
  grip.addEventListener('focus', describe);
  addEventListener('resize', describe);
  describe();
  return { cycle, drag, set, size };
}
