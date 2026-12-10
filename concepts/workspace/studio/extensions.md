# Extend the Studio prototype

A **panel** opens in the workspace and can dock, float or be pinned. A **method** belongs in Analyze when its job is to take parameters, calculate a measure and show the result. A new metric can use the same distribution chart as Degree.

Both examples are JavaScript modules for this development prototype. Save either example next to `studio.js` as `my-extension.js` and load it from the host page with `<script type="module" src="./my-extension.js"></script>`. The application chooses which modules to load. The workspace file stores their settings and placement.

## Add a panel

```js
import { registerPanel } from './panel-registry.js';

registerPanel({
  id: 'network-counts',
  name: 'Network counts',
  shortName: 'Counts',
  group: 'Data',
  render({ body, helios, signal }) {
    const counts = document.createElement('output');
    const network = helios.network;
    const update = () => {
      counts.textContent = network.nodeCount + ' nodes · ' + network.edgeCount + ' edges';
    };
    update();
    body.append(counts);
    network.on('topology:changed', update, { signal });
  },
});
```

Open **Counts** in the navigation. It has a title, a pin, a placement menu and a single view. Set `tabs` to an object of named views if the tool needs several. The shell supplies the active `tab` to `render` and aborts the previous view’s signal when switching tabs, changing networks or closing the panel. Use `ui.get` and `ui.set` with keys prefixed by your panel ID to include settings in a saved workspace.

## Add a metric with a parameter

This measure raises each node’s degree to an exponent. On a three-node path, choose an exponent of 2. The endpoints should each score 1 and the middle node should score 4.

```js
import { registerAnalysisMethod } from './analysis-methods.js';
import { distribution, renderDistribution } from './analysis-results.js';

registerAnalysisMethod({
  id: 'degree-power',
  label: 'Degree to a power',
  group: 'Metrics',
  parameters: [
    { key: 'power', label: 'Exponent', type: 'number', initial: 2, min: 1, max: 4, step: 1 },
    { key: 'output', label: 'Output attribute', type: 'text', initial: 'degree_power' },
  ],
  run(network, { power, output }) {
    const { values } = network.measureDegree();
    for (let i = 0; i < values.length; i++) values[i] **= power;
    if (output) network.nodeAttribute(output, values, { type: 'float' });
    return distribution(values);
  },
  renderResult: renderDistribution,
});
```

Open **Analyze → Method → Degree to a power**. Calculate, inspect the histogram, then choose **Map to node size**. The `output` parameter names the attribute available to the data table and mapper. An empty name in this example gives a chart without creating an attribute. Saving and reopening the workspace preserves the attribute and its mapping. The chart history belongs to the currently open network. Recalculate to display a chart after reopening.

Parameters support numbers, text, toggles and selects. Use `when(params)` for a control that depends on another parameter and `advanced: true` for tuning. Methods that yield can report progress and honor cancellation through the third `run` argument. See how Degree reuses the histogram, Dimensionality draws two profiles and Leiden displays community sizes. [Method definitions](./analysis-methods.js) · [Result displays](./analysis-results.js) · [Design notebook](./design-notebook.md)
