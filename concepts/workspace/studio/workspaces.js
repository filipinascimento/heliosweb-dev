// A workspace record owns its graph, visualization and layout of the tool panels.
// Explicit saves and recovery drafts have distinct keys. Graph bytes stay in IndexedDB.
const summaryKey = 'summaries';
function metadata(record) {
  const light = (snap) => snap && { modified: snap.modified, nodes: snap.nodes, edges: snap.edges };
  return {
    id: record.id,
    name: record.name,
    icon: record.icon || (record.name === 'Research topics' ? 'topics' : 'network'),
    saved: light(record.saved),
    draft: light(record.draft),
  };
}
const db = new Promise((resolve, reject) => {
  const r = indexedDB.open('helios-workspace-studio-v1', 2);
  r.onupgradeneeded = (event) => {
    const docs =
      event.oldVersion === 0
        ? r.result.createObjectStore('documents', { keyPath: 'id' })
        : r.transaction.objectStore('documents');
    const summaries = r.result.createObjectStore(summaryKey, { keyPath: 'id' });
    const cursor = docs.openCursor();
    cursor.onsuccess = () => {
      const entry = cursor.result;
      if (entry) {
        summaries.put(metadata(entry.value));
        entry.continue();
      }
    };
  };
  r.onsuccess = () => {
    r.result.onversionchange = () => r.result.close();
    resolve(r.result);
  };
  r.onblocked = () => window.dispatchEvent(new Event('studio:storage-upgrade-blocked'));
  r.onerror = () => reject(r.error);
});
async function access(stores, mode, operation) {
  const database = await db;
  return new Promise((resolve, reject) => {
    const tx = database.transaction(stores, mode);
    const request = operation(tx);
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
}
const put = (record) =>
  access(['documents', summaryKey], 'readwrite', (tx) => {
    tx.objectStore(summaryKey).put(metadata(record));
    return tx.objectStore('documents').put(record);
  });
const get = (id) => access('documents', 'readonly', (tx) => tx.objectStore('documents').get(id));
const all = () => access(summaryKey, 'readonly', (tx) => tx.objectStore(summaryKey).getAll());
const dataKey = 'helios-studio.active.v1';
export function createLibrary({ h, arrangement, arrange, installGraph, showEmpty, onName, onAdopt, isDirty }) {
  let current = null,
    empty = false;
  function setEmpty(value) {
    empty = value;
    showEmpty(value);
  }

  async function capture() {
    if (empty)
      return {
        empty: true,
        graph: null,
        view: null,
        nodes: 0,
        edges: 0,
        arrangement: arrangement(),
        modified: Date.now(),
      };

    const view = await h.serializeVisualizationStateAsync();
    const graph = await (await h.saveNetwork('bxnet', { output: 'blob' })).arrayBuffer();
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
    if (snapshot.empty) {
      setEmpty(true);
      arrange(snapshot.arrangement);
      return;
    }

    await h.loadNetwork(snapshot.graph, {
      format: 'bxnet',
      restoreVisualizationState: false,
    });
    await h.restoreVisualizationState(snapshot.view);
    setEmpty(false);
    arrange(snapshot.arrangement);
  }
  function adopt(record) {
    current = record;
    localStorage.setItem(dataKey, record.id);
    onName(record.name, metadata(record).icon);
    onAdopt(record);
  }
  async function create(name, snapshot, id = crypto.randomUUID(), icon = 'network') {
    const rec = {
      id,
      icon,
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
    if (current && isDirty()) {
      const snapshot = await capture();
      await put({...current,draft:snapshot});
      current.draft = snapshot;
    }
  }
  async function open(id) {
    if (current?.id === id) return;
    const rec = await get(id);
    if (!rec) throw Error('Workspace could not be found');
    await draft();
    try {
      await apply(rec.draft || rec.saved);
      adopt(rec);
    } catch (error) {
      if (current) await apply(current.draft || current.saved);
      throw error;
    }
  }
  async function save() {
    const snapshot = await capture();
    const next = {...current,previous:current.saved,saved:snapshot,draft:null};
    await put(next);
    current = next;
  }
  async function pack(id = current.id) {
    const doc = id === current.id ? current : await get(id);
    if (!doc) throw Error('Workspace could not be found');
    const s = id === current.id ? await capture() : doc.draft || doc.saved;
    const { graph, ...state } = s;
    const meta = new TextEncoder().encode(
      JSON.stringify({
        format: 'helios-workspace',
        version: 1,
        name: doc.name,
        icon: doc.icon || 'network',
        ...state,
      }),
    );
    const prefix = new DataView(new ArrayBuffer(4));
    prefix.setUint32(0, meta.length, true);
    return new Blob(graph ? [prefix, meta, graph] : [prefix, meta], {
      type: 'application/octet-stream',
    });
  }
  async function unpack(file) {
    if (file.size < 5) throw Error('Choose a Helios workspace file');
    const size = new DataView(await file.slice(0, 4).arrayBuffer()).getUint32(0, true);
    if (!size || size > file.size - 4) throw Error('Invalid workspace header');
    const { format, version, name, icon, ...state } = JSON.parse(
      await file.slice(4, 4 + size).text(),
    );
    if (
      format !== 'helios-workspace' ||
      version !== 1 ||
      (!state.empty && !state.view) ||
      !state.arrangement
    )
      throw Error('Unsupported workspace document');
    state.graph = state.empty ? null : await file.slice(4 + size).arrayBuffer();
    if (!state.empty && !state.graph.byteLength) throw Error('Missing workspace graph');
    await draft();
    try {
      await apply(state);
      await create(String(name || 'Imported workspace'), state, crypto.randomUUID(), icon);
    } catch (error) {
      if (current) await apply(current.draft || current.saved);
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
      } else await create('Research topics', await capture(), crypto.randomUUID(), 'topics');
    }),
    list: all,
    current: () => current,
    empty: () => empty,
    open: serial(open),
    save: serial(save),
    draft: serial(draft),
    rename: serial(async (name, id = current.id) => {
      if (!name.trim()) throw Error('Enter a workspace name');
      const record = id === current.id ? current : await get(id);
      if (!record) throw Error('Workspace could not be found');
      const renamed = { ...record, name: name.trim() };
      await put(renamed);
      if (id === current.id) {
        current = renamed;
        onName(current.name, metadata(current).icon);
      }
    }),
    duplicate: serial(async (id = current.id) => {
      if (id !== current.id) await open(id);
      await draft();
      await create(current.name + ' copy', current.draft || current.saved, crypto.randomUUID(), current.icon);
    }),
    openExample: serial(async (example, make) => {
      if (await get(example.id)) {
        await open(example.id);
        return;
      }
      await draft();
      try {
        const { network, configure } = await make(example);
        await installGraph(network);
        setEmpty(false);
        configure(h);
        await create(example.name, await capture(), example.id, example.icon);
      } catch (error) {
        if (current) await apply(current.draft || current.saved);
        throw error;
      }
    }),
    newDocument: serial(async (name) => {
      await draft();
      const initial = {
        focus: 'workspace',
        panels: [{ key: 'workspace', tab: 'contents', dock: 'right' }],
      };
      try {
        setEmpty(true);
        arrange(initial);
        await create(name.trim() || 'Untitled workspace', await capture());
      } catch (error) {
        if (current) await apply(current.draft || current.saved);
        throw error;
      }
    }),
    addGraph: serial(async (name, network) => {
      const intoBlank = empty;
      await draft();
      try {
        await installGraph(network);
        setEmpty(false);
        if (intoBlank) {
          await save();
          adopt(current);
        }
        else await create(name, await capture());
      } catch (error) {
        if (current) await apply(current.draft || current.saved);
        throw error;
      }
    }),
    loadFile: serial(async (file, format) => {
      await draft();
      try {
        await h.loadNetwork(file, { format });
        setEmpty(false);
        await save();
        adopt(current);
      } catch (error) {
        if (current) await apply(current.draft || current.saved);
        throw error;
      }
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
