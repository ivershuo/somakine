# Somakine

> The open body framework.

Build interactive 3D musculoskeletal anatomy into your web app with TypeScript
and Three.js. Rotate the model, toggle layers, and select individual structures.

[![Playground demo: rotate the model, hide the muscle layer, then select and focus the femur](docs/media/playground.gif)](https://somakine.pages.dev/playground)

[Try the Playground](https://somakine.pages.dev/playground) · [Minimal integration example](#minimal-integration-example)

## Minimal integration example

Install the viewer, a starter data pack, and its Three.js peer dependency:

```sh
npm install @somakine/viewer @somakine/musculoskeletal-basic three
```

Give the viewer a container with an explicit height:

```html
<div id="somakine-viewer" style="height: 32rem"></div>
```

Initialize the viewer from your browser entry point:

```ts
import { createSomakine } from "@somakine/viewer";
import { musculoskeletalBasic } from "@somakine/musculoskeletal-basic";

const container = document.querySelector<HTMLElement>("#somakine-viewer");
if (!container) throw new Error("Missing #somakine-viewer");

const viewer = await createSomakine(container, {
  dataset: musculoskeletalBasic,
  accessibleLabel: "Somakine anatomy model",
});
```

The starter pack uses generated primitives and needs no asset loader. For the
geometry shown in the demo, use the
[BodyParts3D musculoskeletal pack](data-packs/bodyparts3d-musculoskeletal/README.md).

### Add interactions

Use the viewer API to hide a layer, style a structure, or select multiple
structures:

```ts
viewer.setLayerVisibility("muscle", false);
viewer.setStructureStyle("somakine:structure:femur", {
  color: "#bf7a5a",
  emissive: "#3a1610",
  emissiveIntensity: 0.25,
});
viewer.selectStructures([
  "somakine:structure:femur",
  "somakine:structure:humerus",
]);
```

## Capabilities

Somakine separates anatomy IDs, visual representations, mesh instances, assets,
provenance, and product content so education, fitness, and rehabilitation apps
can share anatomical data independently of their application frameworks.

- canonical anatomy IDs and many-to-many regions;
- strict data-pack validation and deterministic catalog queries;
- direct, compound, contextual, and unavailable visual coverage;
- source, license, attribution, digest, and geometry-budget contracts;
- developer-loaded `DataExtension` packs with deterministic composition policies;
- a Three.js viewer with demand-driven loading, bounded concurrency, styling,
  occlusion-aware picking, exploded layouts, structure dragging, focus, and reset;
- a CLI for validation, inspection, coverage, and asset verification;
- a standalone vanilla example using the real BodyParts3D 4.0 musculoskeletal pack.

## Quick start

```sh
npm install
npm run check
npm run dev
```

Then open the local URL printed by Vite.

`npm run check` includes the documentation consistency check. To run that part
directly after building the packages, use `npm run check:docs`; it validates the
public documentation manifest and raw routes, local Markdown links, documented
Somakine imports, TypeScript examples, and viewer/catalog member references.

## Documentation

The [developer guide](docs/API.md) walks through loading a pack, querying the
catalog, rendering the viewer, handling selection, styling structures, composing
extensions, and handling errors — with runnable recipes for each.

All developer documentation is also available online at
<https://somakine.pages.dev/docs>.

Function-by-function references:

- [Architecture](docs/ARCHITECTURE.md) — layer boundaries and identity model
- [Data-pack schema](docs/SCHEMA.md) — records and coverage modes
- [Developer data extensions](docs/DATA_EXTENSIONS.md) — authoring and composition
- [`@somakine/core`](docs/api/core.md) — catalog, validation, composition
- [`@somakine/viewer`](docs/api/viewer.md) — Three.js viewer
- [`@somakine/react`](docs/api/react.md) — React component wrapper
- [`@somakine/vue`](docs/api/vue.md) — Vue 3 component wrapper
- [`@somakine/cli`](docs/api/cli.md) — `soma` CLI
- [`@somakine/bodyparts3d`](docs/api/bodyparts3d.md) — BodyParts3D pack adapter
- [Published data packs](docs/api/data-packs.md) — starter and BodyParts3D pack exports

## Packages

- `@somakine/core` — schema, validation, catalog, and public types.
- `@somakine/viewer` — framework-neutral Three.js viewer.
- `@somakine/react` — React component wrapper for the viewer.
- `@somakine/vue` — Vue 3 component wrapper for the viewer.
- `@somakine/bodyparts3d` — BodyParts3D provenance and adapter helpers.
- `@somakine/cli` — `soma` validation and inspection commands.
- `@somakine/musculoskeletal-basic` — synthetic fixture and demo pack.
- `@somakine/bodyparts3d-musculoskeletal` — verified BodyParts3D 4.0 geometry,
  canonical identities, bilingual labels, and honest coverage metadata.

Extensions are ordinary JSON/TypeScript data contributions. Validate one with
`soma validate-extension`, compose it with a base pack using `soma compose`, or
call `composeDataPacks()` directly before passing the resulting `DataPack` to
the Viewer. Extension assets retain their own provenance and are loaded through
the host's `AssetResolver`. See [developer data extensions](docs/DATA_EXTENSIONS.md)
for the authoring contract and conflict policies.

## Safety and scope

Somakine is infrastructure, not medical advice, diagnosis, treatment, exercise
prescription, or a substitute for professional care. Data packs must disclose
their sources, licenses, review state, and unavailable geometry.

## License

Framework code is licensed under MIT. The demo renders modified geometry from
BodyParts3D, © The Database Center for Life Science, under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [NOTICE](NOTICE)
for data-pack and visual asset attribution.
