const surfaces = new WeakMap();
const storageKey = 'helios-studio.panel-surface';
const modes = ['auto', 'solid', 'glass'];

// Optional host configuration. Calling this before Studio starts configures the same
// controller the app will use. Programmatic choices belong to this host instance.
export function configurePanelSurface(options, studio = document.getElementById('studio')) {
  return setupPanelSurface(studio).configure(options);
}

export function setupPanelSurface(studio, options) {
  if (!studio) throw new TypeError('Provide the Studio root element');
  if (!surfaces.has(studio)) {
    const system = matchMedia('(prefers-reduced-transparency: reduce)');
    const fromUrl = new URLSearchParams(location.search).get('panelSurface');
    const stored = localStorage.getItem(storageKey);
    let choice = modes.includes(fromUrl) ? fromUrl : modes.includes(stored) ? stored : 'auto';
    let input;
    const apply = () => {
      studio.dataset.panelSurface =
        choice === 'auto' ? (system.matches ? 'solid' : 'glass') : choice;
      const dialog = studio.ownerDocument.getElementById('dialog');
      if (dialog && dialog.previousElementSibling === studio) {
        dialog.dataset.panelSurface = studio.dataset.panelSurface;
        for (const key of ['--studio-panel-opacity', '--studio-panel-blur']) {
          dialog.style.setProperty(key, studio.style.getPropertyValue(key));
        }
      }
      if (input) input.checked = studio.dataset.panelSurface === 'glass';
    };
    system.addEventListener('change', apply);
    apply();
    surfaces.set(studio, {
      configure({ mode, blurPx, opacity } = {}) {
        if (mode !== undefined && !modes.includes(mode))
          throw new TypeError('mode must be auto, glass or solid');
        if (blurPx !== undefined && (!Number.isFinite(blurPx) || blurPx < 0))
          throw new RangeError('blurPx must be nonnegative');
        if (opacity !== undefined && (!Number.isFinite(opacity) || opacity < 0 || opacity > 1))
          throw new RangeError('opacity must be between 0 and 1');
        if (mode !== undefined) choice = mode;
        if (blurPx !== undefined) studio.style.setProperty('--studio-panel-blur', blurPx + 'px');
        if (opacity !== undefined)
          studio.style.setProperty('--studio-panel-opacity', String(opacity));
        apply();
        return this;
      },
      control() {
        const label = document.createElement('label');
        label.className = 'panel-surface-setting';
        input = document.createElement('input');
        input.type = 'checkbox';
        input.className = 'switch-input';
        input.setAttribute('role', 'switch');
        input.checked = studio.dataset.panelSurface === 'glass';
        input.onchange = () => {
          choice = input.checked ? 'glass' : 'solid';
          localStorage.setItem(storageKey, choice);
          apply();
        };
        label.append('Blur panel backgrounds', input);
        return label;
      },
    });
  }
  const surface = surfaces.get(studio);
  return options ? surface.configure(options) : surface;
}
