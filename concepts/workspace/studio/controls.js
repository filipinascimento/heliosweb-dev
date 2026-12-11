// Controls belong to the studio concept. The graph supplies attributes and a live preview.
import { button, el, fold, icon } from './catalog.js';

export function createControls({ show, detach, openNetwork, onChange }) {
  const parts = new Map();
  const numericOptions = new WeakMap();
  let values = Object.create(null);
  const get = (key, fallback) => Object.hasOwn(values, key) ? values[key] : fallback;
  function set(key, value) {
    values[key] = value;
    const shown = marks.get(key);
    if (shown) shown.node.dataset.state = differs(key, shown.initial) ? 'changed' : 'default';
    onChange();
  }
  // A mark beside a setting shows that it differs from its default. Pressing the mark
  // restores the default. Later a mark can hold a keyframe.
  const defaults = new WeakMap();
  const marks = new Map();
  // A view may offer the live value as the default each time it is drawn. The default of a
  // setting is the one it was first shown with in this workspace.
  const baselines = new Map();
  // The control last drawn for each setting.
  const live = new Map();
  const differs = (key, initial) =>
    Object.hasOwn(values, key) && String(values[key]).toLowerCase() !== String(initial ?? '').toLowerCase();
  function tracked(control, key, initial, restore) {
    if (!baselines.has(key)) baselines.set(key, initial);
    defaults.set(control, { key, initial: baselines.get(key), restore });
    live.set(key, { control, restore });
    return control;
  }
  // A setting can also change away from its control, as the dimension does from the canvas
  // toolbar. The saved value follows, and so does the control while it is on screen. A
  // control that is applying a change of its own settles by itself. The value before the
  // first change is the default of a setting that has not been shown yet.
  function follow(key, value, previous) {
    if (Object.hasOwn(values, key) && values[key] === value) return;
    if (previous !== undefined && !baselines.has(key)) baselines.set(key, previous);
    const shown = live.get(key);
    if (!shown?.control.isConnected) set(key, value);
    else if (shown.control.getAttribute('aria-busy') !== 'true') shown.restore(value);
  }
  function mark(control) {
    const setting = defaults.get(control);
    if (!setting) return null;
    const node = el('span', null, 'setting-mark');
    node.setAttribute('role', 'button');
    node.tabIndex = 0;
    node.title = 'Changed from the default · Restore the default';
    node.setAttribute('aria-label', 'Restore the default');
    node.dataset.state = differs(setting.key, setting.initial) ? 'changed' : 'default';
    // Inside a label a press would also reach the labelled control.
    const press = (event) => {
      event.preventDefault();
      event.stopPropagation();
      setting.restore(setting.initial);
    };
    node.addEventListener('click', press);
    node.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') press(event);
    });
    marks.set(setting.key, { node, initial: setting.initial });
    return node;
  }
  function field(type, key, initial, options = {}) {
    const input = el('input');
    input.type = type;
    input.value = get(key, initial) ?? '';
    for (const prop of ['min', 'max', 'step']) if (options[prop] != null) input[prop] = options[prop];
    if (type === 'number') {
      numericOptions.set(input, options);
      input.step = options.step ?? 'any';
    }
    input.onchange = event => {
      if (type === 'number' && (!Number.isFinite(input.valueAsNumber) || !input.validity.valid)) {
        input.value = get(key, initial);
        event.stopImmediatePropagation();
        return;
      }
      set(key, type === 'number' ? input.valueAsNumber : input.value);
    };
    return tracked(input, key, initial, (value) => {
      input.value = value ?? '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }

  function numberRange(input, limits, name, constrain = value => value) {
    const min = Number(limits.sliderMin ?? limits.min);
    const max = Number(limits.sliderMax ?? limits.max);
    if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return null;
    const log = limits.scale === 'log' && min > 0;
    const step = Number(limits.step) || (max - min) / 200;
    const integer = Number.isInteger(Number(limits.step)) && Number(limits.step) >= 1;
    const slider = el('input', null, 'value-track');
    slider.type = 'range';
    slider.min = log ? '0' : String(min);
    slider.max = log ? '1000' : String(max);
    slider.step = log ? '1' : String(step);
    slider.setAttribute('aria-label', name + ' slider');
    input.setAttribute('aria-label', name);
    // Exact entry and fine keyboard adjustments are independent of track resolution.
    input.step = integer ? '1' : 'any';
    function sync() {
      const v = input.valueAsNumber;
      if (!Number.isFinite(v)) return;
      const bounded = Math.min(max, Math.max(min, v));
      slider.value = log ? 1000 * Math.log(bounded / min) / Math.log(max / min) : bounded;
      slider.setAttribute('aria-valuetext', input.value);
      slider.style.setProperty('--value-position', (100 * (slider.valueAsNumber - Number(slider.min)) /
        (Number(slider.max) - Number(slider.min))) + '%');
    }
    function publish(value, commit) {
      input.value = String(Number(constrain(value).toPrecision(10)));
      input.dispatchEvent(new Event(commit ? 'change' : 'input', { bubbles: true }));
      sync();
    }
    function fromSlider(commit) {
      const v = slider.valueAsNumber;
      const raw = log ? min * (max / min) ** (v / 1000) : v;
      publish(integer ? Math.round(raw / Number(limits.step)) * Number(limits.step) : raw, commit);
    }
    slider.addEventListener('input', () => fromSlider(false));
    slider.addEventListener('change', event => { event.stopPropagation(); fromSlider(true); });
    input.addEventListener('input', sync);
    input.addEventListener('change', sync);
    function fineStep(event) {
      if (!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key)) return;
      if (event.currentTarget === input && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) return;
      if (!event.shiftKey) return;
      event.preventDefault();
      const sign = event.key === 'ArrowUp' || event.key === 'ArrowRight' ? 1 : -1;
      const v = input.valueAsNumber;
      if (!Number.isFinite(v)) return;
      const increment = log ? Math.max(Math.abs(v), min) * Math.expm1(Math.log(max / min) / 1000) : step;
      const delta = integer ? 1 : increment / 10;
      const low = input.min === '' ? -Infinity : Number(input.min);
      const high = input.max === '' ? Infinity : Number(input.max);
      publish(Math.max(low,Math.min(high,v + sign * delta)), true);
    }
    slider.addEventListener('keydown', fineStep);
    input.addEventListener('keydown', fineStep);
    slider.title = 'Use the arrow keys to adjust. Hold Shift for a fine step.';
    sync();
    return slider;
  }

  // One value per endpoint is saved in the workspace, including inverted output ranges.
  function interval(key, initial, limits = {}) {
    const bounds = {...limits};
    const lo = Math.min(...initial), hi = Math.max(...initial);
    bounds.sliderMin ??= bounds.min ?? lo;
    bounds.sliderMax ??= bounds.max ?? (hi > lo ? hi : lo + 1);
    const wrap = el('div', null, 'interval-control');
    wrap.setAttribute('role','group');
    const values = ['min','max'].map((suffix, i) => field('number',key + '.' + suffix,initial[i],bounds));
    const track = el('div', null, 'interval-track');
    function ordered(i, v) {
      if (limits.allowReverse) return v;
      return i === 0 ? Math.min(v, values[1].valueAsNumber) : Math.max(v, values[0].valueAsNumber);
    }
    const rails = values.map((input, i) => numberRange(input, bounds,
      i === 0 ? 'Minimum' : 'Maximum', v => ordered(i,v)));
    wrap.values = () => values.map(input => input.valueAsNumber);
    function sync() {
      for (let i = 0; i < 2; ++i) {
        const rail = rails[i];
        if (!rail) continue;
        const percent = Number.parseFloat(rail.style.getPropertyValue('--value-position')) || 0;
        track.style.setProperty(i ? '--end':'--start', percent + '%');
      }
    }
    function cap(i) {
      const other = values[1-i].valueAsNumber;
      const current = values[i].valueAsNumber;
      if (!limits.allowReverse && Number.isFinite(other) &&
          (i === 0 ? current > other : current < other)) values[i].value = other;
    }
    values.forEach((input,i) => {
      input.addEventListener('change', () => cap(i), {capture:true});
      input.addEventListener('change', sync);
      input.addEventListener('input', sync);
    });
    for (const rail of rails) if (rail) track.append(rail);
    if (rails.every(Boolean)) {
      // A click on the interval track operates its nearest handle. Both handles
      // are also individually focusable native sliders for keyboard adjustment.
      let active = null;
      const fraction = event => {
        const bounds = track.getBoundingClientRect();
        return Math.min(1,Math.max(0,(event.clientX - bounds.left - 5) / Math.max(1,bounds.width - 10)));
      };
      function move(event, commit) {
        if (!active) return;
        active.value = Number(active.min) + fraction(event) * (Number(active.max) - Number(active.min));
        active.dispatchEvent(new Event(commit ? 'change' : 'input', {bubbles:true}));
      }
      track.onpointerdown = event => {
        if (event.target !== track || event.button !== 0) return;
        const position = fraction(event);
        const a = parseFloat(rails[0].style.getPropertyValue('--value-position')) / 100;
        const b = parseFloat(rails[1].style.getPropertyValue('--value-position')) / 100;
        active = rails[a === b ? (position <= a ? 0 : 1) : (Math.abs(position-a) < Math.abs(position-b) ? 0 : 1)];
        active.focus({preventScroll:true});
        track.setPointerCapture(event.pointerId);
        move(event,false);
      };
      track.onpointermove = event => { if (track.hasPointerCapture(event.pointerId)) move(event,false); };
      track.onpointerup = event => {
        if (!track.hasPointerCapture(event.pointerId)) return;
        move(event,true);
        active = null;
        track.releasePointerCapture(event.pointerId);
      };
      track.onpointercancel = () => {
        if (active) active.dispatchEvent(new Event('change', {bubbles:true}));
        active = null;
      };
    }
    wrap.append(values[0], track, values[1]);
    sync();
    return wrap;
  }

  const normalize = item => Array.isArray(item) ? item : [item, item];
  function select(key, choices, initial, change) {
    const input = el('select');
    for (const item of choices) {
      const [value, label] = normalize(item);
      input.add(new Option(label, value));
    }
    const saved = get(key, initial);
    if ([...input.options].some(option => option.value === String(saved))) input.value = saved;
    input.onchange = () => { set(key, input.value); change?.(input.value); };
    return tracked(input, key, initial, (value) => {
      input.value = value;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }
  function toggle(key, initial, change) {
    const input = el('input', null, 'switch-input');
    input.type = 'checkbox';
    input.setAttribute('role', 'switch');
    input.checked = !!get(key, initial);
    input.onchange = () => { set(key, input.checked); change?.(input.checked); };
    return tracked(input, key, !!initial, (value) => {
      if (input.checked !== !!value) input.click();
    });
  }
  /** One switch with two named states. Keep the option values in the saved workspace. */
  function modeSwitch(key, options, initial, change) {
    if (options.length !== 2) throw new TypeError('A mode switch has two states.');
    const [off, on] = options.map(normalize);
    const control = el('button', null, 'mode-switch');
    control.type = 'button';
    control.setAttribute('role', 'switch');
    control.setAttribute('aria-label', on[1]);
    control.setAttribute('aria-description', 'Off selects ' + off[1] + '. On selects ' + on[1] + '.');
    control.dataset.onLabel = on[1];
    const labels = [off, on].map(([, text]) => el('span', text));
    for (const label of labels) label.setAttribute('aria-hidden', 'true');
    control.append(...labels);
    const saved = get(key, initial);
    const start = [off[0],on[0]].includes(saved) ? saved : initial;
    let selected = start === on[0] ? on[0] : off[0];
    let applied = selected;
    let applying = false;
    function sync() {
      control.value = String(selected);
      control.setAttribute('aria-checked', String(selected === on[0]));
    }
    async function apply() {
      // The camera transition is asynchronous. Coalesce further input while it runs.
      if (applying) return;
      applying = true;
      control.setAttribute('aria-busy', 'true');
      try {
        while (applied !== selected) {
          const next = selected;
          await change?.(next);
          applied = next;
        }
      } catch(error) {
        selected = applied;
        sync();
        set(key,applied);
        throw error;
      } finally {
        applying = false;
        control.removeAttribute('aria-busy');
      }
    }
    function select(value) {
      if (value === selected) return;
      selected = value;
      sync();
      set(key, value);
      return apply();
    }
    sync();
    control.onclick = () => select(control.getAttribute('aria-checked') === 'true' ? off[0] : on[0]);
    control.onkeydown = (event) => {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        select(event.key === 'ArrowLeft' || event.key === 'Home' ? off[0] : on[0]);
      }
    };
    tracked(control, key, initial === on[0] ? on[0] : off[0], (value) => select(value));
    return control;
  }

  /** Exclusive options share one tab stop. Arrow keys select and focus the next option. */
  function segment(key, options, initial, change) {
    const line = el('div', null, 'choice-strip');
    line.setAttribute('role', 'radiogroup');
    line.dataset.choiceKey = key;
    const choices = options.map(normalize);
    line.setAttribute('aria-label', choices.map(([, label]) => label).join(' / '));
    const saved = get(key, initial);
    let current = choices.findIndex(([value]) => value === saved);
    if (current < 0)
      current = Math.max(
        0,
        choices.findIndex(([value]) => value === initial),
      );
    function sync() {
      line.value = choices[current]?.[0];
      Array.from(line.children).forEach((choice, i) => {
        choice.setAttribute('aria-checked', String(i === current));
        choice.tabIndex = i === current ? 0 : -1;
      });
    }
    function choose(i) {
      if (i === current) return;
      current = i;
      sync();
      const [value] = choices[i];
      set(key, value);
      change?.(value);
      // Some choices replace the controls beneath them, including this group.
      if (!line.isConnected) {
        document
          .querySelector('[data-choice-key="' + CSS.escape(key) + '"] [aria-checked=true]')
          ?.focus({ preventScroll: true });
      }
    }
    choices.forEach(([value, name], i) => {
      const choice = button(name, () => choose(i), '');
      choice.setAttribute('role', 'radio');
      choice.dataset.value = value;
      choice.onkeydown = (event) => {
        const count = choices.length;
        let next;
        switch (event.key) {
          case 'ArrowRight':
          case 'ArrowDown':
            next = (i + 1) % count;
            break;
          case 'ArrowLeft':
          case 'ArrowUp':
            next = (i + count - 1) % count;
            break;
          case 'Home':
            next = 0;
            break;
          case 'End':
            next = count - 1;
            break;
          default:
            return;
        }
        event.preventDefault();
        line.children[next].focus({ preventScroll: true });
        choose(next);
      };
      line.append(choice);
    });
    sync();
    const usual = Math.max(0, choices.findIndex(([value]) => value === initial));
    return tracked(line, key, choices[usual][0], (value) => {
      const index = choices.findIndex(([choice]) => choice === value);
      if (index >= 0) choose(index);
    });
  }
  function row(label, control) {
    const node = el('div', null, 'control-row');
    const caption = el('span', label);
    const sign = mark(control);
    if (sign) caption.append(sign);
    if (control.type === 'number' && numericOptions.has(control)) {
      const slider = numberRange(control, numericOptions.get(control), label);
      if (slider) {
        const pair = el('div', null, 'value-control');
        pair.append(slider,control);
        node.append(caption,pair);
        return node;
      }
    }
    if (control.matches('input,select,textarea')) {
      if (!control.hasAttribute('aria-label')) control.setAttribute('aria-label',label);
      const wrapper = el('label');
      wrapper.className = node.className;
      wrapper.append(caption,control);
      return wrapper;
    }
    if (control.matches('.mode-switch')) control.setAttribute('aria-label', label + ', ' + control.dataset.onLabel);
    else if (control.matches('.choice-strip') || (!control.matches('button') && !control.hasAttribute('aria-label'))) {
      control.setAttribute('aria-label',label);
    }
    node.append(caption, control);
    return node;
  }
  function group(title, ...children) {
    const node = el('section', null, 'control-group');
    if (title) node.append(el('h3',title,'group-label'));
    node.append(...children.flat().filter(Boolean));
    return node;
  }
  function part(id,title,...children) {
    if (parts.has(id)) return parts.get(id);
    const node = group(title,...children);
    node.dataset.section = id;
    const open = button('',() => detach(id),'detach');
    open.title = 'Open ' + title + ' as a separate panel';
    open.setAttribute('aria-label',open.title);
    open.append(icon('detach'));
    const caption = node.querySelector('.group-label');
    caption.append(open);
    parts.set(id,node);
    return node;
  }
  return { parts, get, set, follow, row, group, part, select, interval, toggle, modeSwitch, segment, action: button, more: fold,
    show, openNetwork,
    number: (key, initial, opts) => field('number',key,initial,opts),
    color: (key, initial) => field('color',key,initial),
    text: (key, initial) => field('text',key,initial),
    snapshot: () => ({...values}),
    restore(saved) { values = Object.assign(Object.create(null), saved); parts.clear(); baselines.clear(); marks.clear(); live.clear(); },
  };
}
