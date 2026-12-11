// Keep a horizontal row anchored while switching its tabs.
const members = new WeakMap();

export function measureDockSlots(studio, desktop) {
  if (!desktop) return;
  for (const name of ['top', 'bottom']) {
    const dock = studio.querySelector('#' + name);
    const current = [...dock.children];
    const prior = members.get(dock);
    if (prior && !current.some(panel => prior.has(panel))) {
      dock.style.removeProperty('--initial-row-height');
    }
    members.set(dock, new Set(current));
    if (current.length && !dock.style.getPropertyValue('--initial-row-height')) {
      const height = dock.getBoundingClientRect().height;
      if (height && dock.querySelector('.module-content > *'))
        dock.style.setProperty('--initial-row-height', Math.ceil(height) + 'px');
    }
  }
}
