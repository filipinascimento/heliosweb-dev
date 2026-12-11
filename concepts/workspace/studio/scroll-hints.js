// A scrolling region shows a chevron at each edge that hides more content. The chevron
// sits on a small scrim over that edge and scrolls most of a page when pressed.
// Colors come from --scroll-hint-scrim, --scroll-hint-chip and --scroll-hint-ink, so a
// theme can darken or lighten the region around the arrow.
export const scrollHintStyles = new CSSStyleSheet();
scrollHintStyles.replaceSync(`
  /* A panel is the hints' coordinate space and keeps their layer to itself. */
  :where(.module) { position: relative; isolation: isolate; }
  .scroll-hint {
    --scrim: var(--scroll-hint-scrim, color-mix(in srgb, var(--surface, #151b23) 86%, transparent));
    position: absolute;
    z-index: 3;
    display: grid;
    place-items: center;
    box-sizing: border-box;
    pointer-events: none;
    user-select: none;
    -webkit-user-select: none;
  }
  .scroll-hint[hidden] { display: none; }
  .scroll-hint[data-edge=up], .scroll-hint[data-edge=down] { height: 30px; }
  .scroll-hint[data-edge=left], .scroll-hint[data-edge=right] { width: 24px; }
  .scroll-hint[data-edge=up] { background: linear-gradient(to top, transparent, var(--scrim)); padding-bottom: 6px; }
  .scroll-hint[data-edge=down] { background: linear-gradient(to bottom, transparent, var(--scrim)); padding-top: 6px; transform: translateY(-100%); }
  .scroll-hint[data-edge=left] { background: linear-gradient(to left, transparent, var(--scrim)); padding-right: 4px; }
  .scroll-hint[data-edge=right] { background: linear-gradient(to right, transparent, var(--scrim)); padding-left: 4px; transform: translateX(-100%); }
  .scroll-hint > span {
    display: grid;
    place-items: center;
    box-sizing: border-box;
    border: 1px solid color-mix(in srgb, var(--scroll-hint-ink, #c9d8e3) 22%, transparent);
    border-radius: 999px;
    background: var(--scroll-hint-chip, color-mix(in srgb, var(--surface, #151b23) 62%, #000));
    color: var(--scroll-hint-ink, #c9d8e3);
    box-shadow: 0 1px 5px #0006;
    pointer-events: auto;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }
  .scroll-hint:is([data-edge=up], [data-edge=down]) > span { width: 44px; height: 20px; }
  .scroll-hint:is([data-edge=left], [data-edge=right]) > span { width: 20px; height: min(100% - 6px, 36px); }
  .scroll-hint > span:active { color: var(--cyan, #7de6dc); border-color: currentColor; }
  @media (hover: hover) {
    .scroll-hint > span:hover { color: var(--cyan, #7de6dc); border-color: currentColor; }
  }
  .scroll-hint svg {
    width: 14px; height: 14px; display: block;
    fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round;
  }
  .scroll-hint[data-edge=up] svg { transform: rotate(180deg); }
  .scroll-hint[data-edge=left] svg { transform: rotate(90deg); }
  .scroll-hint[data-edge=right] svg { transform: rotate(-90deg); }
  :where([data-panel-surface=glass]) { --scroll-hint-scrim: rgb(12 14 18 / 62%); }
  /* The hints of the regions inside a panel lie in a layer that scrolls with the panel. */
  .inner-scroll-hints { position: relative; width: 0; height: 0; flex: none; }
  @media (pointer: coarse) {
    .scroll-hint[data-edge=up], .scroll-hint[data-edge=down] { height: 32px; }
    .scroll-hint:is([data-edge=up], [data-edge=down]) > span { width: 48px; height: 22px; }
  }
`);
document.adoptedStyleSheets = [...document.adoptedStyleSheets, scrollHintStyles];

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const edges = { y: ['up', 'down'], x: ['left', 'right'] };
const chevron = 'M5 9l7 7 7-7';

// The hints are appended to `container` and placed in the coordinates of `host`, a
// positioned element that does not scroll with `scroller`. `content` lists the elements
// whose size decides how far the region scrolls.
export function mountScrollHints(scroller, {
  host = scroller.parentElement, container = host, axes = ['y', 'x'], content = () => [...scroller.children],
} = {}) {
  const hints = new Map();
  const sizes = new ResizeObserver(schedule);
  let frame = 0;

  function hint(edge) {
    if (hints.has(edge)) return hints.get(edge);
    const element = document.createElement('div');
    element.className = 'scroll-hint';
    element.dataset.edge = edge;
    element.hidden = true;
    // Scrolling is already available to the keyboard and to assistive technology.
    element.setAttribute('aria-hidden', 'true');
    const chip = document.createElement('span');
    chip.title = 'Scroll ' + edge;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', chevron);
    svg.append(path);
    chip.append(svg);
    element.append(chip);
    const vertical = edge === 'up' || edge === 'down';
    const sign = edge === 'up' || edge === 'left' ? -1 : 1;
    // Keep focus where it is, for example in a field inside the panel.
    chip.addEventListener('mousedown', (event) => event.preventDefault());
    chip.addEventListener('click', () => {
      const page = Math.max(40, (vertical ? scroller.clientHeight : scroller.clientWidth) * 0.8);
      scroller.scrollBy({ [vertical ? 'top' : 'left']: sign * page, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
    });
    // The chip lies outside the scroller, so pass a wheel over it through.
    chip.addEventListener('wheel', (event) => scroller.scrollBy(event.deltaX, event.deltaY), { passive: true });
    container.append(element);
    hints.set(edge, element);
    return element;
  }

  function update() {
    frame = 0;
    const { scrollTop, scrollLeft, clientWidth, clientHeight, scrollWidth, scrollHeight } = scroller;
    const shown = clientWidth > 0 && clientHeight > 0;
    const more = {
      up: scrollTop > 1,
      down: scrollTop + clientHeight < scrollHeight - 1,
      left: Math.abs(scrollLeft) > 1,
      right: Math.abs(scrollLeft) + clientWidth < scrollWidth - 1,
    };
    let frameBox, hostBox, covered;
    for (const axis of axes) {
      for (const edge of edges[axis]) {
        const visible = shown && more[edge];
        if (!visible && !hints.has(edge)) continue;
        const element = hint(edge);
        element.hidden = !visible;
        if (!visible) continue;
        frameBox ??= scroller.getBoundingClientRect();
        hostBox ??= host.getBoundingClientRect();
        const left = frameBox.left + scroller.clientLeft - hostBox.left - host.clientLeft;
        const top = frameBox.top + scroller.clientTop - hostBox.top - host.clientTop;
        // A region declares what a sticky header covers with scroll-padding.
        covered ??= parseFloat(getComputedStyle(scroller).scrollPaddingTop) || 0;
        const style = element.style;
        style.left = (edge === 'right' ? left + clientWidth : left) + 'px';
        style.top = (edge === 'down' ? top + clientHeight : edge === 'up' ? top + covered : top) + 'px';
        if (axis === 'y') style.width = clientWidth + 'px';
        else style.height = clientHeight + 'px';
      }
    }
  }
  function schedule() {
    frame ||= requestAnimationFrame(update);
  }
  // Observe the frame, its coordinate space and the content that sets the scroll range.
  function refresh() {
    sizes.disconnect();
    sizes.observe(scroller);
    sizes.observe(host);
    for (const element of content()) sizes.observe(element);
    schedule();
  }
  scroller.addEventListener('scroll', schedule, { passive: true });
  refresh();
  return {
    refresh,
    release() {
      sizes.disconnect();
      cancelAnimationFrame(frame);
      scroller.removeEventListener('scroll', schedule);
      for (const element of hints.values()) element.remove();
      hints.clear();
    },
  };
}

// Every region that scrolls inside `root` gets its own hints: a table, a list of fields,
// a palette list. Regions are found by their computed overflow, so a new view needs no
// registration. Native fields keep their own scrolling.
export function mountInnerScrollHints(root) {
  const layer = document.createElement('div');
  layer.className = 'inner-scroll-hints';
  const mounted = new Map();
  const scrolls = (value) => value === 'auto' || value === 'scroll';
  let frame = 0;

  function scan() {
    frame = 0;
    for (const [scroller, hints] of mounted) {
      if (root.contains(scroller)) continue;
      hints.release();
      mounted.delete(scroller);
    }
    if (layer.parentElement !== root) root.append(layer);
    for (const element of root.querySelectorAll('*')) {
      if (mounted.has(element) || layer.contains(element) || element.matches('textarea, select, input')) continue;
      const style = getComputedStyle(element);
      const axes = [scrolls(style.overflowY) && 'y', scrolls(style.overflowX) && 'x'].filter(Boolean);
      if (axes.length) mounted.set(element, mountScrollHints(element, { host: layer, axes }));
    }
  }
  function schedule() {
    frame ||= requestAnimationFrame(scan);
  }
  // Rows drawn inside a known region, and the hints themselves, add no region.
  function outside(node) {
    for (let at = node; at && at !== root; at = at.parentElement) {
      if (at === layer || mounted.has(at)) return false;
    }
    return true;
  }
  const changes = new MutationObserver((records) => {
    if (records.some((record) => outside(record.target))) schedule();
  });
  changes.observe(root, { childList: true, subtree: true });
  schedule();
  return {
    refresh: schedule,
    release() {
      changes.disconnect();
      cancelAnimationFrame(frame);
      for (const hints of mounted.values()) hints.release();
      mounted.clear();
      layer.remove();
    },
  };
}
