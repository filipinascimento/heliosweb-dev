// The corner grip of a floating panel. Dragging it sets the panel's width and height.
// Pressing it twice returns the height to what the content needs.
const svg = 'http://www.w3.org/2000/svg';

export function enableFloatResizing(panel, { limits, apply, commit }) {
  const grip = document.createElement('div');
  grip.className = 'float-resize';
  grip.title = 'Resize panel';
  const icon = document.createElementNS(svg, 'svg');
  icon.setAttribute('viewBox', '0 0 12 12');
  icon.setAttribute('aria-hidden', 'true');
  const lines = document.createElementNS(svg, 'path');
  lines.setAttribute('d', 'M11 4L4 11M11 8l-3 3');
  icon.append(lines);
  grip.append(icon);

  grip.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || panel.dock !== 'float') return;
    event.preventDefault();
    grip.setPointerCapture(event.pointerId);
    const frame = panel.box.getBoundingClientRect();
    const start = { x: event.clientX, y: event.clientY };
    panel.box.classList.add('resizing');
    const drag = (move) => {
      const { width, height } = limits(frame);
      panel.width = Math.round(Math.max(width[0], Math.min(width[1], frame.width + move.clientX - start.x)));
      panel.height = Math.round(Math.max(height[0], Math.min(height[1], frame.height + move.clientY - start.y)));
      apply(panel);
    };
    const end = () => {
      grip.removeEventListener('pointermove', drag);
      grip.removeEventListener('pointerup', end);
      grip.removeEventListener('pointercancel', end);
      panel.box.classList.remove('resizing');
      commit(panel);
    };
    grip.addEventListener('pointermove', drag);
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
  });
  grip.addEventListener('dblclick', () => {
    panel.height = null;
    apply(panel);
    commit(panel);
  });
  panel.box.append(grip);
}
