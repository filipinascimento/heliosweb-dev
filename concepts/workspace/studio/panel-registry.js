// Registry for trusted ES modules in the Studio design prototype.
const panels = new Map();
const changes = new EventTarget();
const validId = (value) => typeof value === 'string' && /^[a-z][a-z0-9._-]*$/.test(value);

/**
 * Contribute a tool to the rail, docking system and saved workspaces.
 * render({ body, tab, ui, helios, signal }) mounts contents in body.
 * The signal ends when that view is replaced or closed.
 * Optional sections use ui.part(id, name, ...controls) on their declared tab.
 */
export function registerPanel(definition) {
  const { id, name, group, render, sections = {} } = definition;
  if (!validId(id) || !name?.trim() || !group?.trim() || typeof render !== 'function')
    throw new TypeError('A Studio panel needs an id, name, group and render function.');
  const tabs = { ...(definition.tabs ?? { main: name }) };
  if (
    !Object.keys(tabs).length ||
    Object.entries(tabs).some(
      ([id, label]) => !validId(id) || typeof label !== 'string' || !label.trim(),
    )
  )
    throw new TypeError('Panel tabs need an id and a label.');
  const entries = [
    [
      id,
      {
        ...definition,
        owner: undefined,
        tabs: Object.freeze(tabs),
        shortName: definition.shortName ?? name,
      },
    ],
  ];
  for (const [key, part] of Object.entries(sections)) {
    if (!validId(key) || !part?.name || !Object.hasOwn(tabs, part.tab))
      throw new TypeError('A detachable section needs an id, name and an existing owner tab.');
    entries.push([
      key,
      { id: key, name: part.name, owner: id, tab: part.tab, tabs: { controls: 'Controls' } },
    ]);
  }
  const ids = new Set();
  for (const [key] of entries) {
    if (panels.has(key) || ids.has(key)) throw new Error('Duplicate panel id: ' + key);
    ids.add(key);
  }
  for (const [key, entry] of entries) panels.set(key, Object.freeze(entry));
  changes.dispatchEvent(new Event('change'));
}

export const getPanel = (id) => panels.get(id);
export const listPanels = () => [...panels.values()].filter((panel) => !panel.owner);
export const onPanelRegistration = (listener) => changes.addEventListener('change', listener);
