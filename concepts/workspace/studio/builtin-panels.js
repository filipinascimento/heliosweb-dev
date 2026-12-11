import { registerPanel } from './panel-registry.js';
import { styleView, sceneView } from './style-views.js';
import { exploreView, dataView, analyzeView } from './network-views.js';
import { motionView, cameraView, figureView } from './view-views.js';

// All built-ins use the same contract as host-provided tools.
const mount =
  (view) =>
  ({ body, tab, ui, helios, signal }) =>
    body.append(...view(tab, ui, helios, { signal }));

export function registerBuiltinPanels({ workspaceView, table, exportView }) {
  registerPanel({
    id: 'workspace',
    name: 'Workspace',
    shortName: 'Overview',
    group: 'Project',
    openTab: 'contents',
    tabs: { contents: 'Overview', import: 'Import', history: 'History' },
    resolveTab: (tab) => (tab === 'debug' ? 'history' : tab),
    render: ({ body, tab, signal }) => workspaceView(body, tab, signal),
  });
  registerPanel({
    id: 'data',
    name: 'Network data',
    shortName: 'Data',
    group: 'Data',
    width: 390,
    tabs: { network: 'Network', nodes: 'Nodes', edges: 'Edges', fields: 'Attributes' },
    render: (context) =>
      ['nodes', 'edges'].includes(context.tab)
        ? table(context.body, context.tab, context.signal)
        : mount(dataView)(context),
  });
  registerPanel({
    id: 'explore',
    name: 'Inspect & select',
    shortName: 'Inspector',
    group: 'Data',
    tabs: {
      inspect: 'Inspector',
      select: 'Selection',
      filter: 'Filters',
      states: 'Interaction styles',
    },
    sections: { filters: { name: 'Filters', tab: 'filter' } },
    render: mount(exploreView),
  });
  registerPanel({
    id: 'analyze',
    name: 'Analyze',
    group: 'Data',
    tabs: { metrics: 'Analysis' },
    resolveTab(tab, ui) {
      if (tab === 'dimension' || tab === 'community') ui.set('analysis.metric', tab);
      return 'metrics';
    },
    render: mount(analyzeView),
  });
  registerPanel({
    id: 'style',
    name: 'Mapping & style',
    shortName: 'Mapping',
    group: 'View',
    width: 390,
    tabs: {
      nodes: 'Nodes',
      edges: 'Edges',
      labels: 'Labels',
      density: 'Density',
      legends: 'Legends',
    },
    sections: { legends: { name: 'Legends', tab: 'legends' } },
    render: mount(styleView),
  });
  registerPanel({
    id: 'motion',
    name: 'Layout',
    group: 'View',
    tabs: { layout: 'Layout' },
    render: mount(motionView),
  });
  registerPanel({
    id: 'scene',
    name: 'Scene & effects',
    shortName: 'Scene',
    group: 'View',
    tabs: { canvas: 'Scene', camera: 'Camera', advanced: 'Rendering' },
    sections: {
      shading: { name: 'Shading', tab: 'canvas' },
      occlusion: { name: 'Ambient occlusion', tab: 'canvas' },
      camera: { name: 'Camera', tab: 'camera' },
    },
    // The camera belongs to the scene. Layout is a separate concern with its own panel.
    render: mount((tab, ui, h) => (tab === 'camera' ? cameraView(ui, h) : sceneView(tab, ui, h))),
  });
  registerPanel({
    id: 'output',
    name: 'Export',
    group: 'Output',
    tabs: { figure: 'Figure', network: 'Network', workspace: 'Workspace' },
    render: ({ body, tab, ui, helios }) =>
      tab === 'figure' ? body.append(...figureView(ui, helios)) : exportView(body, tab),
  });
}
