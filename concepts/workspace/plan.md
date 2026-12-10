# A workspace for Helios

Open a network, color it by an attribute, inspect an outlier, then come back to the same view tomorrow. That is the first workflow the new app should support. The app can give those steps a permanent home while the framework keeps each piece optional. [Try the concept](https://dev.heliosweb.io/concepts/workspace/)

## Two concepts to compare

**Explore** gives most of the screen to the graph. Color, size, and labels are visible in Style. Select a node while editing its color mapping. The selection count changes, the node gets a ring, and the mapping stays open. Inspect shows the selected records when you choose it. Hold Shift to extend a selection and choose **View selected rows** to bring up the sheet. The canvas only resizes when you ask to see the rows.

**Table** gives the sheet most of the height and keeps a smaller graph above it. Sort Degree, pick a station, then switch back to Explore. Both arrangements use the same graph, selection, mappings, and camera. A search box labeled **Find rows** limits the table. In the full app, a graph filter should have an explicit **Filter network** action and a removable chip visible in both arrangements.

**Focus canvas** tries Fable’s alternate direction. It gives the graph the full width. Press **/** or open **Commands**, search for “style” or “inspect”, and open a floating tool card. Close the card to recover the canvas. This trades discoverability for room to work and suits a repeat user or a tailored embed. Compare it with Explore before investing in arbitrary pinning or draggable cards. [Open Focus canvas](https://dev.heliosweb.io/concepts/workspace/#focus)

The mock uses an invented network of 92 stations. The workspace picker makes independent named copies that survive reload in this browser. Color, size, labels, layout, zoom, selection, degree statistics and both arrangements work on the fixture. Open **Customize** to hide the legend or remove Analyze, then compare the result in the other arrangement. This is a static UI prototype with an SVG graph. GPU rendering, file import, recovery and plugin registration belong to the implementation stages below.

## What we learned from the two implementations

| Observed in the code or design | Decision for Helios |
| --- | --- |
| The workbench has a named document picker, layout presets, and linked graph and table panes. Its wiring editor can display several field-to-channel connections at once. | Adopt named documents and linked selection. Use simple attribute pickers by default. Offer the wiring view as an optional overview of the same mapper definitions, with a keyboard-operable list. |
| The Helios app assembles data/scene, metrics, mappers, layout, legends, filter, camera and selection panels during startup. Its inspector and editing toolbar already know what the user selected and which edits are allowed. | Keep those behaviors and gestures. Introduce one app shell with stable places for common tasks. Mount advanced panel content on demand. |
| Helios already separates renderer-independent behaviors from panel construction. Its storage manager groups session records under a host-supplied workspace ID. | Give user documents their own identity inside that host namespace. Reuse the snapshot and recovery facilities through an adapter. |
| The workbench prototypes multiple engines and has its own state store. Helios already owns the live WASM graph, the renderer, and state subscriptions. | Port the workbench interactions. Bind them to those existing Helios owners so selection, mappings and table edits can never diverge between two live graphs. |

Source entry points in the workbench checkout are `concepts/index.html`, `concepts/papers.js`, `concepts/panes.js`, `concepts/grid.js`, and `concepts/cords.js`. Its `docs/studio.png` shows the inspector and sheet together. On the Helios side, start with [app assembly](https://github.com/filipinascimento/helios-web/blob/489f14a/docs/app/main.js), [panel factories](https://github.com/filipinascimento/helios-web/blob/489f14a/src/ui/HeliosUI.js), [interface behavior](https://github.com/filipinascimento/helios-web/blob/489f14a/src/behaviors/InterfaceBehavior.js), [behavior lifecycle](https://github.com/filipinascimento/helios-web/blob/489f14a/src/behaviors/BehaviorManager.js), and [storage](https://github.com/filipinascimento/helios-web/blob/489f14a/src/storage/HeliosStorageManager.js).

## Where each task belongs in the full app

| Place | Visible first | Available when needed |
| --- | --- | --- |
| Workspace name | New, open, recent workspaces, rename, duplicate, download a portable copy | Recovery copies, storage location and providers |
| Canvas | Familiar Helios pointer, move, rectangle/lasso, fit, pause, zoom, layout and dimension controls | Enable editing to reveal add/remove tools. Layout details include forces, cooling and constraints. Camera details include 3D projection and navigation. |
| Style | Color, size, labels, and the field driving each | Nodes, edges, label mappings, shapes, decoration, range and category assignments, legends, density, lighting and blending. Keep specialized settings beside the feature that owns them. |
| Inspect | Selected element, endpoints or several selected items with mixed values | Edit attributes when editing is enabled, jump to the row or focus the camera. Picking an element keeps the user's current tab open. |
| Analyze | Summary, visible scope and filter controls | Metrics, comparison density and results that can be used as attributes. Show scope and field provenance. |
| Sheet | Search, sort, Nodes and Edges, selection | Columns, attribute types, inline edits, and a selection-only slice. Preserve a stable record ID through sorts and filters. |
| Export | Figure, network data, workspace copy | Vector/hybrid SVG, scale, layers and the existing 3D/effect controls under Figure. |
| Customize | Show/hide modules, reorder tools, choose panel location, reset this arrangement | Named custom arrangements and searchable commands contributed by extensions. |

On a phone, use the same destinations in a bottom sheet. A tap selects an item. A persistent selection action opens details or rows; closing the sheet returns focus to the invoking control. Keep touch selection in the existing toolbar so panning and node movement retain their gestures. User-facing customization should work without writing code.

## Workspace lifecycle

**First visit.** Offer Open network, Open workspace and Try a sample. A file drop goes directly to import. Preview ambiguous columns, types and direction before replacing the graph. Give the workspace the filename as an editable starting name. Returning visitors see the last workspace with recents one click away. Distinguish **Download workspace** from figure and graph export.

**What travels.** A versioned workspace manifest refers to the network payload, mappings, layouts and positions, filters, selected IDs, cameras and arrangement. For figure reproducibility, preserve the camera. Treat selection as resumable context and discard stale IDs on restore. Keep device preferences such as theme, viewport breakpoints and last-opened workspace local. An arrangement can remember its panel widths, table scroll, columns and sorting. A table search is local to the sheet. Explicit network filters apply across arrangements.

**Saving and recovery.** Autosave committed edits to the named workspace. Display “Saved on this device” after a successful commit. Associate an interrupted draft with the workspace and its base revision. On quota failure offer a portable download; on a cross-tab revision conflict offer to reopen the saved revision or keep a separate copy. Large payloads get separate versioned records so changing a panel width never serializes the graph. Validate an imported archive before replacing an open workspace.

**Existing users and embeds.** Introduce a document catalog over the existing storage manager. Treat today's `workspaceId` as a host scope that can already contain many sessions. Map each recoverable legacy record to a stable document ID, retain its source and make migration safe to retry. Resolve old session URLs and honor `session=0`. Surface workspaces in the app. Keep persistence opt-in for library consumers, including custom or remote storage providers. Test both successful and interrupted upgrades before selecting a new default.

## Composition for developers

Use the existing behavior registry for behavior lifecycle and serialization. Add a separate, optional UI contribution registry. A contribution supplies a stable ID, title, required capabilities, preferred location, normal and advanced content, commands, and a mount function that returns cleanup. The shell resolves those descriptors against a workspace arrangement. A headless view needs neither panel descriptors nor their DOM dependencies.

For example, an embed could include just the canvas controls and a color mapping control, move Inspect into its own sidebar, and register a laboratory-specific attribute editor. Its control would read and update the same mapper or selection behavior as the full app. Scope IDs by extension, store arrangement references by ID, and preserve the settings for an unavailable plugin so reinstalling it can restore its place. Hosts choose which modules are permitted; users arrange the available ones. Maintain a reset-to-host-default action.

Start by extracting one existing panel into a mountable view, then host it in both the current panel and the concept dock. Keep old public factories as adapters. Only add a general extension API after an independent panel and a headless embed both exercise it. No new render loop, pick pass, GPU buffer, or dense JS graph copy is needed for panel arrangement. Defer inactive modules and subscribe only while mounted. A production sheet should request visible column slices and virtualize rows and columns.

## Implementation order and review gates

1. **Compare the concepts.** Give five first-time users a network and ask them to color it by habitat, locate the highest-degree station, and reopen their work. Target four of five finding the first mapping without hints within 90 seconds. Watch whether selecting a station disorients them. Ask experienced users to change a scale domain, hide a tool, and restore it. Test a narrow touch viewport and keyboard-only navigation.
2. **Ship one vertical slice with a save/reopen test.** Mount a real Helios graph, the Style and Inspect tabs, and a read-only node sheet over a single graph and selection model. Switch arrangements while a GPU layout runs and while a node is selected. Verify the camera, selection and layout instance survive. Define a minimal versioned document now, before either shell or catalog assigns identity by accident. Save, close, reopen and compare the rendered view and selected records. Repeat after re-importing the same graph with reordered rows; resolve external IDs, surface ambiguous identities and drop missing records explicitly. Compare frame times and memory against the current app with the sheet closed and open, including a million-node case.
3. **Build the catalog over the proven document format.** Implement named catalog operations, portable copy, legacy routing and recovery. Round-trip graph, positions, camera, mappings, filters and arrangement in a clean browser. Exercise aborted writes, quota errors, duplicate names, stale edits across tabs, and the storage-off embed. Do not delete legacy records as part of the first rollout.
4. **Move the remaining panels and open customization.** Bring over edge/label mapping, editing, filters, layouts, density, effects, metrics and export. Keep a capability inventory mapping every existing control to a new destination. Validate WebGPU and WebGL2, desktop/mobile layouts, keyboard focus and touch; ship the workspace shell as the app default after those checks pass.

## Design review with Fable 5.2

Fable proposed a stable dock and a second, command-driven canvas with pinnable cards. The dock makes mapping and inspection discoverable on first use. A command canvas is worth trying later as a custom arrangement. We agreed to keep Style and Inspect separate, make analysis scope explicit, and treat recovery as a responsibility independent of the workspace picker.

Two choices differ from Fable’s initial suggestions. Multi-selection exposes **View selected rows** instead of automatically opening a table mid-gesture. Camera and valid selection IDs are part of workspace restoration because Helios users need to return to a particular view. The first usability trial should test both decisions. In a final review Fable recommended moving a real save/reopen test ahead of the catalog. The revised second stage includes that test and a re-import with reordered rows.
