// Anchor a stack to the sizes it had when it was assembled. A tab switches the
// contents of its scrollport without moving a neighbouring panel's header.
const members = new WeakMap();

export function measureDockSlots(studio, desktop) {
  if (!desktop) return;
  for (const name of ['left', 'right']) {
    const panels = [...studio.querySelector('#' + name).children];
    for (const panel of panels) {
      if (panels.length < 2) {
        panel.style.removeProperty('--stack-slot');
        delete panel.dataset.stackSide;
      } else if (panel.dataset.stackSide !== name) {
        const body = panel.querySelector('.module-content');
        if (!body?.childElementCount) continue;
        const header = [...panel.children].filter(child => child !== body)
          .reduce((size, child) => size + child.getBoundingClientRect().height, 0);
        const natural = Math.ceil(header + body.scrollHeight + 1);
        panel.style.setProperty('--stack-slot', Math.max(110, Math.min(natural, studio.clientHeight * .55)) + 'px');
        panel.dataset.stackSide = name;
      }
    }
  }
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
