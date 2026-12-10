// A workspace record owns its graph, visualization and layout of the tool panels.
// Explicit saves and recovery drafts have distinct keys. Graph bytes stay in IndexedDB.
const db = new Promise((resolve, reject) => {
  const r = indexedDB.open('helios-workspace-studio-v1', 1);
  r.onupgradeneeded = () =>
    r.result.createObjectStore('documents', { keyPath: 'id' });
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});
async function access(mode, operation) {
  const database = await db;
  return new Promise((resolve, reject) => {
    const tx = database.transaction('documents', mode);
    const request = operation(tx.objectStore('documents'));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = tx.onerror = () => reject(tx.error || request.error);
  });
}
const put = (record) => access('readwrite', (s) => s.put(record));
const get = (id) => access('readonly', (s) => s.get(id));
const all = () => access('readonly', (s) => s.getAll());
const dataKey = 'helios-studio.active.v1';
export function createLibrary({ h, arrangement, arrange, blank, onName }) {
  let current = null;
  async function capture() {
    const view = await h.serializeVisualizationStateAsync();
    const graph = await (
      await h.saveNetwork('bxnet', { output: 'blob' })
    ).arrayBuffer();
    return {
      view,
      graph,
      arrangement: arrangement(),
      modified: Date.now(),
      nodes: h.network.nodeCount,
      edges: h.network.edgeCount,
    };
  }
  async function apply(snapshot) {
    await h.loadNetwork(snapshot.graph, {
      format: 'bxnet',
      restoreVisualizationState: false,
    });
    await h.restoreVisualizationState(snapshot.view);
    arrange(snapshot.arrangement);
  }
  function adopt(record) {
    current = record;
    localStorage.setItem(dataKey, record.id);
    onName(record.name);
  }
  async function create(name, snapshot) {
    const rec = {
      id: crypto.randomUUID(),
      name,
      saved: snapshot,
      draft: null,
      previous: null,
    };
    await put(rec);
    adopt(rec);
    return rec;
  }
  async function draft() {
    if (current) {
      current.draft = await capture();
      await put(current);
    }
  }
  async function open(id) {
    if (current?.id === id) return;
    const rec = await get(id);
    if (!rec) throw Error('Workspace could not be found');
    await draft();
    await apply(rec.draft || rec.saved);
    adopt(rec);
  }
  async function save() {
    const snapshot = await capture();
    current.previous = current.saved;
    current.saved = snapshot;
    current.draft = null;
    await put(current);
  }
  async function pack() {
    const s = await capture();
    const { graph, ...state } = s;
    const meta = new TextEncoder().encode(
      JSON.stringify({
        format: 'helios-workspace',
        version: 1,
        name: current.name,
        ...state,
      }),
    );
    const prefix = new DataView(new ArrayBuffer(4));
    prefix.setUint32(0, meta.length, true);
    return new Blob([prefix, meta, graph], {
      type: 'application/octet-stream',
    });
  }
  async function unpack(file) {
    if (file.size < 5) throw Error('Choose a Helios workspace file');
    const size = new DataView(await file.slice(0, 4).arrayBuffer()).getUint32(
      0,
      true,
    );
    if (!size || size > file.size - 5) throw Error('Invalid workspace header');
    const { format, version, name, ...state } = JSON.parse(
      await file.slice(4, 4 + size).text(),
    );
    if (
      format !== 'helios-workspace' ||
      version !== 1 ||
      !state.view ||
      !state.arrangement
    )
      throw Error('Unsupported workspace document');
    state.graph = await file.slice(4 + size).arrayBuffer();
    await draft();
    try {
      await apply(state);
      await create(String(name || 'Imported workspace'), state);
    } catch (error) {
      if (current?.draft) await apply(current.draft);
      throw error;
    }
  }
  // Serialize document operations so rapid successive saves/switches cannot cross-write.
  let queue = Promise.resolve();
  const serial =
    (fn) =>
    (...args) => {
      const next = queue.then(() => fn(...args));
      queue = next.catch(() => {});
      return next;
    };
  return {
    init: serial(async () => {
      const id = localStorage.getItem(dataKey),
        rec = id && (await get(id));
      if (rec) {
        await apply(rec.draft || rec.saved);
        adopt(rec);
      } else await create('Research topics', await capture());
    }),
    list: all,
    current: () => current,
    open: serial(open),
    save: serial(save),
    draft: serial(draft),
    rename: serial(async (name) => {
      if (!name.trim()) throw Error('Enter a workspace name');
      current.name = name.trim();
      await put(current);
      onName(current.name);
    }),
    duplicate: serial(async () => {
      await draft();
      await create(current.name + ' copy', current.draft);
    }),
    newDocument: serial(async (name) => {
      await draft();
      await blank();
      await create(name.trim() || 'Untitled workspace', await capture());
    }),
    revert: serial(async () => {
      await apply(current.saved);
      current.draft = null;
      await put(current);
    }),
    previous: serial(async () => {
      if (!current.previous) return;
      const snapshot = current.previous;
      await apply(snapshot);
      current.previous = current.saved;
      current.saved = snapshot;
      current.draft = null;
      await put(current);
    }),
    pack: serial(pack),
    unpack: serial(unpack),
  };
}
