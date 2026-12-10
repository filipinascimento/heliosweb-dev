# Interface audit

The baseline is the [running Helios Web dev app](https://dev.heliosweb.io/app/) at [489f14a](https://github.com/filipinascimento/helios-web/tree/489f14a). I opened the directed parallel-edge sample with sessions and diagnostics enabled, examined the actual panel contents, switched the mapper across its object types and channels, and compared the result with the panel factories. Layout controls also vary with the active algorithm. The comparison below uses the running local workbench including its uncommitted changes over `96ae782`.

## What crosses panel boundaries today

| Task | Controls a user currently has to connect |
| --- | --- |
| Make a node or edge easier to see | Mappers chooses the attribute and transfer function. Scene adds scale, opacity, base values and edge geometry. Selection can change the same object's appearance while it is picked or hovered. Legends explains the mapping. |
| Make a readable label | Scene chooses the source, visibility budget and typography. Mappers chooses mapped text and outline attributes, including node color and contrast. Selection sets edge hover labels and their source. |
| Understand two populations in space | Density lives inside Mappers. Its property and comparison pickers determine which normalization, difference, log ratio, epsilon, support and palette controls are meaningful. Legend and export controls live elsewhere. |
| Find, isolate and inspect a group | A selection is a set of graph IDs. A filter changes what renders and may change which nodes participate in layout. Inspector reads or edits the selected element or mixed attributes. Neighbor expansion and saved selectors live in Selection. |
| Find communities and show them | Metrics runs Leiden and writes an output attribute. Mappers can immediately color nodes by that attribute. Debug counts tracked states, UI changes and persistence changes. |
| Stabilize a view | Layout owns positions and forces. Camera owns framing and orbit. Following a moving node and pinning it in the layout are different operations. |
| Return to a figure | Exporting an image, writing a network and saving a workspace have three different outputs. The existing Data panel contains all three kinds of controls. |

## What works in the workbench

| Interaction studied | What to carry into Helios |
| --- | --- |
| Papers and portable files | A visible document name, local library, new/duplicate/rename/open/download, recovery and history. A portable document travels with graph, computed attributes, visual rules, camera and panel arrangement. The workbench can also include original sources. A graph file has a separate import/export path. |
| Import preview and generators | Resolve table types, endpoint columns, direction, loops and parallel edges before replacing the active graph. New documents can start empty, from data or from a seeded generator. |
| Linked node and edge sheets | Scope, sort and column choice belong to the sheet. Clicking the graph can reveal a pinned row even when local search excludes it. The production workbench virtualizes both axes and supports inline editing. |
| Mapping connections and legends | Show the attribute next to its channel. Use wires for inspecting several connections. Keep transforms, range breaks, source/target rules and missing values attached to the channel editor. Legend brushing can drive a selection. |
| Metrics and saved results | Show the scope before calculation, name the output attribute, make it available for mapping, and retain parameters with the result. Workbench adds summary/components, PageRank, coreness, edge overlap and Louvain alongside methods shared with Helios. |
| Panels and layouts | Independent pane widths, named arrangements, keyboard-accessible splitters and recoverable closed panes. Helios adds freely positioned panels and a graph-local L-shaped toolbar. |
| Technology and camera | The workbench switches between Sigma and Helios and remembers camera/coordinate state by view. Helios Web supports WebGPU and WebGL2. Treat backend-specific controls as conditional. |

The workbench evidence comes from its running Mapping, Layout, Metrics and Display views and the actual implementations in `concepts/papers.js`, `panes.js`, `grid.js`, `import.js`, `network-generators.js`, `cords.js`, `helios-edge-mapping.js`, `network-filter-panel.js`, `analysis.js` and `figure-export.js`.

## Current Helios controls

This inventory includes collapsed sections. Options within an editor change with the graph, channel type and renderer. The sections below combine observed controls with conditional behavior in source.

### Data

**Tabs** · Network, Figure, Attributes, Session.

**Groups** · Preview.

**Controls** · Format, SVG content, Size, Custom, Supersampling, Legends, Interface, Legend Scale, Labels, Background, Alpha, Frame.

Loads XNet, BXNet, ZXNet, GML and GT; lists attributes, manages sync and autosync, and previews PNG, hybrid SVG and editable SVG.

### Scene

**Tabs** · Appearance, Labels, Advanced.

**Groups** · Nodes, Edges, Adaptive, Shaded, Ambient Occlusion.

**Controls** · Theme, Dimension, Background, Blend Mode, Node Size Scale, Node Opacity Scale, Outline Width Scale, Parallel edges, Show self-loops, Arrowhead, Arrowhead Scale, Edge Width Scale, Edge Opacity Scale, Fast Edge Lines, Adaptive Edges, Slow Frame Threshold, Averaging Frames, Probe Interval, Interaction Hold, Fast During Camera, Fast During Layout, Nodes, Edges, Light Direction, Light Color, Diffuse, Ambient Top, Ambient Bottom, Ambient, Specular Color, Specular, Shininess, Mode, Quality, Strength, Radius, Bias, Fast Scale, Fast Shift, Labels, Max Visible, Min Screen Radius, Stability, Responsiveness, Source, Font Size Scale, Outline Width, Offset, Max Chars, Max Rows, Font Family, Fill, Outline, Node Size Base, Semantic Zoom Exp., Node Opacity Base, Outline Width Base, Edge Width Base, Edge Opacity Base, Edge Endpoint Trim, Supersampling, Blend Nodes, Edge Depth Write, Clamp Edge Widths.

### Metrics

**Groups** · Degree, Advanced, Strength, Local Clustering, Eigenvector Centrality, Betweenness Centrality, Communities (Leiden), Dimensionality.

**Controls** · Direction, Status, Output Attr, Measure, Edge Weight, Variant, Max Iterations, Tolerance, Progress, Chunk Iterations, Yield (ms), Normalize, Source Chunk, Resolution, Seed, Max Levels, Max Passes, Timeout (ms), Chunk Budget, Method, Max Level, Order, Output Dmax, Save Levels, Output Levels, Levels Encoding, String Precision.

### Mappers

**Tabs** · Nodes, Edges, Labels, Density.

**Groups** · Advanced.

**Controls** · Attribute, Type, Transform, Colormap, Domain, Divergent, Clamp Min, Clamp Max, Alpha, Default, Endpoints, Enabled, Relief, Map BG, Density, vs, Mode, Norm., Bandwidth, Zoom, Weight, Epsilon, Range, Z-score, Support, Resolution, Focus, Map.

The node channels are color, size, shape, outline width, outline color and position. Edge channels are color, width, opacity and decoration. Label channels are text color, font size, weight, style, outline width and color. Fixed, continuous, categorical, range, index and passthrough models depend on the chosen channel. Density also has its own comparison and focus settings.

### Layout

**Controls** · Layout, Set from, Status, Pause on input.

Static, force worker, GPU force, D3 force and jitter appear in this graph. Initial positions can come from existing coordinates or another compatible attribute. Force bindings include link distance, gravity, attraction, repulsion, sampling, component halos, normalization, damping, thermal schedule and convergence.

### Legends

**Controls** · Visible, Dock Aware, Node Colors, Label Colors, Density, Edge Colors, Node Sizes, Edge Widths, Max Chars, Max Rows, Scale, Bar Height.

### Inspector

Inspect a graph pick, manage selection, toggle network editing, edit typed fields and mixed node values. Graph tools provide repeated add, drag-to-connect, delete, move and modifier-to-pin.

### Filter

**Tabs** · Nodes, Edges.

**Controls** · Comp. size.

Each scope has a typed attribute or query editor. The graph filter can affect rendering alone or layout and rendering together.

### Camera

**Groups** · Auto Fit, Animation, Orbit.

**Controls** · Zoom, Update Freq, Fit, Duration, Orbit Speed, Orbit Axis, Direction.

### Selection

**Groups** · Selectors, Style, Interaction, Selected, Hover, Highlight, Other Elements.

**Controls** · Node Click, Node Hover, Dim Others on Hover, Render on Top, Hover, Highlight, Selected, Edge direction, Edge Click, Edge Hover, Hover Label, Label Source, Size, Opacity Gain, Outline, Discard, Visibility Boost, Tint, Blend, Width, Use Highlight Style, Auto Color, Auto Mix.

Select by attributes/queries, save and recall selections, expand through neighbors, clear or center. Style overrides are independently scoped to nodes/edges and interaction state.

### Debug

Tracked states, state changes, UI changes and persistence changes over a refresh window, with network sync and session status. Enabled through the app debugPanel option.

The quick controls retain pointer, rectangle, lasso, move/pin, add node, drag to connect, conditional delete, fit lock, layout pause and centered zoom. Edit actions depend on edit mode. Docking, floating, resizing, collapsing, compact/fullscreen controls, tooltips and per-setting persistence indicators are UI capabilities in their own right. A host may create individual panels.

[App composition](https://github.com/filipinascimento/helios-web/blob/489f14a/docs/app/main.js#L1007) · [Data, Scene, Filter, Metrics and Debug](https://github.com/filipinascimento/helios-web/blob/489f14a/src/ui/HeliosUI.js) · [Specialized panel implementations](https://github.com/filipinascimento/helios-web/tree/489f14a/src/ui/panels) · [Persistence](https://github.com/filipinascimento/helios-web/tree/489f14a/src/storage)
