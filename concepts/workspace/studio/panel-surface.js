export function setupPanelSurface(studio) {
  const key = 'helios-studio.panel-surface';
  const system = matchMedia('(prefers-reduced-transparency: reduce)');
  const option = new URLSearchParams(location.search).get('panelSurface');
  const valid = value => value === 'glass' || value === 'solid';
  let choice = valid(option) ? option : localStorage.getItem(key);
  function apply() {
    studio.dataset.panelSurface = valid(choice) ? choice : system.matches ? 'solid' : 'glass';
  }
  apply();
  system.addEventListener('change', apply);
  return {
    control() {
      const label = document.createElement('label');
      label.className = 'panel-surface-setting';
      label.append('Blur panel backgrounds');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.className = 'switch-input';
      input.setAttribute('role', 'switch');
      input.checked = studio.dataset.panelSurface === 'glass';
      input.onchange = () => {
        choice = input.checked ? 'glass' : 'solid';
        localStorage.setItem(key, choice);
        apply();
      };
      label.append(input);
      return label;
    },
  };
}
