// Controls belong to the studio concept. The graph supplies attributes and a live preview.
import { button, el, fold, icon } from './catalog.js';

export function createControls({ show, detach, openNetwork, onChange }) {
  const parts = new Map();
  let values = Object.create(null);
  const get = (key, fallback) => Object.hasOwn(values, key) ? values[key] : fallback;
  function set(key, value) {
    values[key] = value;
    onChange();
  }
  function field(type, key, initial, options = {}) {
    const input = el('input');
    input.type = type;
    input.value = get(key, initial) ?? '';
    for (const prop of ['min', 'max', 'step']) if (options[prop] != null) input[prop] = options[prop];
    input.onchange = () => set(key, type === 'number' ? input.valueAsNumber : input.value);
    return input;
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
    return input;
  }
  function toggle(key, initial, change) {
    const input = el('input', null, 'switch-input');
    input.type = 'checkbox';
    input.setAttribute('role', 'switch');
    input.checked = !!get(key, initial);
    input.onchange = () => { set(key, input.checked); change?.(input.checked); };
    return input;
  }
  function segment(key, options, initial, change) {
    const line = el('div', null, 'choice-strip');
    line.setAttribute('role','group');
    let value = get(key, initial);
    function update() {
      for (const child of line.children) child.setAttribute('aria-pressed', String(child.dataset.value === String(value)));
    }
    for (const item of options) {
      const [id, name] = normalize(item);
      const choice = button(name, () => { value = id; set(key, value); update(); change?.(id); }, '');
      choice.dataset.value = id;
      line.append(choice);
    }
    update();
    return line;
  }
  function row(label, control) {
    const node = el('div', null, 'control-row');
    const caption = el('span', label);
    if (control.matches('input,select,textarea')) {
      if (!control.hasAttribute('aria-label')) control.setAttribute('aria-label',label);
      const wrapper = el('label');
      wrapper.className = node.className;
      wrapper.append(caption,control);
      return wrapper;
    }
    if (!control.matches('button') && !control.hasAttribute('aria-label')) control.setAttribute('aria-label',label);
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
  return { parts, get, set, row, group, part, select, toggle, segment, action: button, more: fold,
    show, openNetwork,
    number: (key, initial, opts) => field('number',key,initial,opts),
    color: (key, initial) => field('color',key,initial),
    text: (key, initial) => field('text',key,initial),
    snapshot: () => ({...values}),
    restore(saved) { values = Object.assign(Object.create(null), saved); parts.clear(); },
  };
}
