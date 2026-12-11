// A corner belongs either to the horizontal row or to its neighbouring side dock.
export function createRowEnds(studio, onChange) {
  const controls = [];
  const sides = ['left', 'right'];
  const rows = ['top', 'bottom'];
  const state = { top: {}, bottom: {} };

  function set(row, side, across) {
    state[row][side] = across;
    studio.toggleAttribute('data-' + row + '-inside-' + side, !across);
    controls
      .find((item) => item.row === row && item.side === side)
      ?.grip.setAttribute('aria-pressed', String(across));
  }
  function overlapsBottom(side, bottomTop) {
    const dock = studio.querySelector('#' + side);
    return dock.childElementCount > 0 && dock.getBoundingClientRect().bottom > bottomTop + 0.5;
  }
  function updateOverlap() {
    const bottom = studio.querySelector('#bottom');
    const top = bottom.getBoundingClientRect().top;
    for (const side of sides) {
      studio.toggleAttribute('data-bottom-overlaps-' + side,
        bottom.childElementCount > 0 && overlapsBottom(side, top));
    }
  }
  function bounds(row, height) {
    const canvas = studio.querySelector('#canvas-area').getBoundingClientRect();
    const bottomTop = studio.getBoundingClientRect().bottom - height;
    const inset = side => !state[row][side] && (row === 'top' || overlapsBottom(side, bottomTop))
      ? studio.querySelector('#' + side).offsetWidth : 0;
    const left = canvas.left + inset('left');
    const right = canvas.right - inset('right');
    return { left, right, width: right - left };
  }

  for (const row of rows) {
    const pair = document.createElement('div');
    pair.className = 'row-ends';
    pair.dataset.row = row;
    for (const side of sides) {
      const grip = document.createElement('button');
      grip.type = 'button';
      grip.className = 'row-end';
      grip.dataset.side = side;
      const label = 'Give ' + row + ' row priority over ' + side + ' dock';
      grip.setAttribute('aria-label', label);
      grip.title = label + ' · drag or click';
      controls.push({ row, side, grip });
      let drag,
        skipClick = false;
      grip.onpointerdown = (event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        const rect = studio.querySelector('#' + side).getBoundingClientRect();
        drag = {
          id: event.pointerId,
          x: event.clientX,
          across: state[row][side],
          middle: rect.left + rect.width / 2,
        };
        skipClick = false;
        grip.setPointerCapture(event.pointerId);
      };
      grip.onpointermove = (event) => {
        if (event.pointerId !== drag?.id) return;
        if (!skipClick && Math.abs(event.clientX - drag.x) < 4) return;
        skipClick = true;
        grip.classList.add('dragging');
        set(row, side, side === 'left' ? event.clientX < drag.middle : event.clientX > drag.middle);
      };
      function finish(cancel) {
        if (!drag) return;
        if (cancel) set(row, side, drag.across);
        else if (state[row][side] !== drag.across) onChange();
        grip.classList.remove('dragging');
        drag = null;
      }
      grip.onpointerup = () => finish(false);
      grip.onlostpointercapture = () => finish(true);
      grip.onkeydown = (event) => {
        if (event.key === 'Escape' && drag) {
          skipClick = true;
          finish(true);
        }
      };
      grip.onclick = (event) => {
        if (!skipClick || event.detail === 0) {
          set(row, side, !state[row][side]);
          onChange();
        }
        skipClick = false;
      };
      set(row, side, true);
      pair.append(grip);
    }
    studio.append(pair);
  }
  return {
    bounds, updateOverlap,
    snapshot: () => structuredClone(state),
    restore(saved) {
      for (const row of rows)
        for (const side of sides) set(row, side, saved?.[row]?.[side] !== false);
    },
    options(row) {
      return sides.map((side) => {
        const label = document.createElement('label');
        label.className = 'panel-surface-setting';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.className = 'switch-input';
        input.checked = state[row][side];
        input.onchange = () => {
          set(row, side, input.checked);
          onChange();
        };
        label.append('Priority over ' + side + ' dock', input);
        return label;
      });
    },
  };
}
