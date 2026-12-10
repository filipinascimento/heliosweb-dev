// The Studio samples the same registry entries available to the renderer.
import { el } from './catalog.js';

let nextPicker = 0;

function paletteStrip(entry, discrete) {
  const colors = (entry.colors ?? entry.desc.scheme(12)).map((color) => {
    if (typeof color === 'string') return color;
    const [r, g, b, a = 1] = color;
    return `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;
  });
  const stops =
    discrete || entry.desc?.isScheme
      ? colors.map(
          (color, i) => `${color} ${(100 * i) / colors.length}% ${(100 * (i + 1)) / colors.length}%`,
        )
      : colors;
  const strip = el('i', null, 'palette-chip');
  strip.setAttribute('aria-hidden', 'true');
  strip.style.background =
    colors.length <= 1 ? colors[0] || 'transparent' : 'linear-gradient(90deg,' + stops.join(',') + ')';
  return strip;
}

export function palettePicker(ui, key, choices, initial, discrete) {
  const root = el('div', null, 'studio-palette');
  const trigger = el('button', null, 'palette-trigger');
  trigger.type = 'button';
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-expanded', 'false');
  const id = 'studio-palette-' + ++nextPicker;
  const popup = el('section', null, 'palette-picker');
  popup.id = id;
  popup.hidden = true;
  popup.setAttribute('role', 'dialog');
  popup.setAttribute('aria-label', 'Choose palette');
  trigger.setAttribute('aria-controls', id);
  const query = el('input');
  query.type = 'search';
  query.placeholder = 'Find a palette';
  query.setAttribute('aria-label', 'Find a palette');
  const list = el('div', null, 'palette-list');
  list.id = id + '-list';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Palettes');
  query.setAttribute('role', 'combobox');
  query.setAttribute('aria-autocomplete', 'list');
  query.setAttribute('aria-controls', list.id);
  query.setAttribute('aria-expanded', 'true');
  const empty = el('span', 'No matching palettes', 'palette-empty');
  empty.setAttribute('role', 'status');
  popup.append(query, list, empty);
  root.append(ui.row('Palette', trigger), popup);
  let selected =
    choices.find((p) => p.key === ui.get(key, initial)) ??
    choices.find((p) => p.key === initial) ??
    choices[0];
  let matches = [],
    index = -1;

  function updateTrigger() {
    trigger.replaceChildren(
      paletteStrip(selected, discrete),
      el('span', selected.label),
      el('i', null, 'palette-chevron'),
    );
    trigger.setAttribute('aria-label', 'Choose palette, ' + selected.label);
    trigger.title = selected.family ? selected.label + ' · ' + selected.family : selected.label;
  }
  const batch = 28;
  function appendRows(end) {
    const frag = document.createDocumentFragment();
    for (let i = list.children.length; i < Math.min(end, matches.length); i++) {
      const entry = matches[i];
      const row = el('div', null, 'palette-item');
      row.id = list.id + '-' + i;
      row.dataset.index = i;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(entry === selected));
      row.setAttribute('aria-posinset', String(i + 1));
      row.setAttribute('aria-setsize', String(matches.length));
      row.append(
        paletteStrip(entry, discrete),
        el('span', entry.label),
        el('small', entry.family || ''),
      );
      frag.append(row);
    }
    list.append(frag);
  }
  function highlight(i) {
    list.children[index]?.classList.remove('active');
    if (matches.length === 0) {
      index = -1;
      query.removeAttribute('aria-activedescendant');
      return;
    }
    index = Math.max(0, Math.min(matches.length - 1, i));
    if (index >= list.children.length) appendRows(index + batch);
    const row = list.children[index];
    row.classList.add('active');
    query.setAttribute('aria-activedescendant', row.id);
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
    if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
    }
  }
  function search() {
    const terms = query.value.trim().toLowerCase().split(/\s+/);
    const filtered = choices.filter((p) =>
      terms.every((t) => (p.label + ' ' + p.key + ' ' + (p.family || '')).toLowerCase().includes(t)),
    );
    // Keep a workspace's current colors within reach, even for a large catalog.
    matches = filtered.includes(selected)
      ? [selected, ...filtered.filter((p) => p !== selected)]
      : filtered;
    list.replaceChildren();
    index = -1;
    list.scrollTop = 0;
    appendRows(batch);
    empty.hidden = !!matches.length;
    highlight(0);
  }
  function close(focusTrigger = true) {
    popup.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    list.replaceChildren();
    if (focusTrigger) trigger.focus({ preventScroll: true });
  }
  function pick(i) {
    if (!matches[i]) return;
    selected = matches[i];
    ui.set(key, selected.key);
    updateTrigger();
    close();
  }
  trigger.onclick = () => {
    if (!popup.hidden) return close();
    popup.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    query.value = '';
    search();
    query.focus();
  };
  trigger.onkeydown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (popup.hidden) trigger.click();
      else query.focus();
    }
  };
  query.oninput = search;
  query.onkeydown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      highlight(index + (e.key === 'ArrowDown' ? 1 : -1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      pick(index);
    }
  };
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !popup.hidden) {
      e.stopPropagation();
      e.preventDefault();
      close();
    }
  });
  // Selection is committed on click so swiping through results remains a normal touch scroll.
  list.onpointerdown = (e) => {
    if (e.pointerType === 'mouse') e.preventDefault();
  };
  list.onclick = (e) => {
    const option = e.target.closest('[role=option]');
    if (option) pick(Number(option.dataset.index));
  };
  list.onscroll = () => {
    if (list.scrollTop + list.clientHeight >= list.scrollHeight - 80)
      appendRows(list.children.length + batch);
  };
  root.onfocusout = (e) => {
    if (!root.contains(e.relatedTarget))
      requestAnimationFrame(() => {
        if (!popup.hidden && !root.contains(document.activeElement)) close(false);
      });
  };
  updateTrigger();
  return root;
}
