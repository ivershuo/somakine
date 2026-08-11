# `@somakine/viewer` API reference

```sh
npm install @somakine/viewer@alpha three
```

A framework-neutral Three.js viewer for Somakine data packs. It owns the canvas,
scene, verified asset loading, picking, focus, and resource disposal. The host
application owns the surrounding markup, controls, navigation, and content.

`three` is a **peer dependency** and must be installed by the host application.

- [`createSomakine(container, options)`](#createsomakinecontainer-options)
- [Options and types](#options-and-types)
  - [`CreateSomakineOptions`](#createsomakineoptions)
  - [`ViewerLoadingOptions` / `ViewerAssetProgress`](#viewerloadingoptions--viewerassetprogress)
  - [`ViewerZoomLimits`](#viewerzoomlimits)
  - [`AssetResolver`](#assetresolver)
  - [`ViewerSelection` / `ViewerSelectionGroup`](#viewerselection--viewerselectiongroup)
  - [`ViewerState` / `ViewerPhase`](#viewerstate--viewerphase)
  - [`StructureStyle`](#structurestyle)
  - [`StructureOffset` / `StructureTransformChange`](#structureoffset--structuretransformchange)
  - [`InteractionMode`](#interactionmode)
  - [`SomakineViewer`](#somakineviewer)
  - [`StructureSelectionOptions` / `StructureSelectionEntry`](#structureselectionoptions--structureselectionentry)
  - [`ExplodeOptions`](#explodeoptions)
  - [`SomakineViewer` methods](#somakineviewer-methods)
- [Selection helpers](#selection-helpers)
- [Camera helpers](#camera-helpers)
- [Asset helpers](#asset-helpers)

## `createSomakine(container, options)`

```ts
function createSomakine(
  container: HTMLElement,
  options: CreateSomakineOptions,
): Promise<SomakineViewer>
```

The single entry point. Validates the dataset via `SomakineCatalog`, creates a
canvas inside `container`, loads the initial asset set, frames the model, and
resolves to a `SomakineViewer` once the requested initial scene is ready.
`loading.mode` defaults to `"eager"` for compatibility; `"visible"` loads only
the structures in `initialVisibleStructureIds` and fills later requests on
demand.

- Throws `TypeError` if `container` is not an `HTMLElement` or `accessibleLabel`
  is empty.
- Throws an `AbortError` (DOMException) immediately if `options.signal` is
  already aborted.
- During initialization it emits `onStateChange({ phase: "loading" })`. A
  successful initialization ends in `ready`; a pack with no direct or compound
  geometry may briefly emit `empty` while it is being framed. WebGL renderer
  initialization emits `error`. Asset or other loading failures dispose the
  partially-created viewer (emitting `disposed`) and reject the promise, so the
  caller should handle the rejected `createSomakine()` call.

The container must have an explicit height (for example `style="height: 32rem"`);
the canvas fills 100% of it.

```ts
import { createSomakine } from "@somakine/viewer";
import { musculoskeletalBasic } from "@somakine/musculoskeletal-basic";

const viewer = await createSomakine(container, {
  dataset: musculoskeletalBasic,
  accessibleLabel: "Somakine anatomy model",
  onSelection(selection) {
    console.log(selection.label, selection.structure.id);
  },
});
```

The canvas is focusable (`tabIndex = 0`), exposes `role="img"`, and is labelled
with `accessibleLabel`. Connect keyboard pan/zoom hints and
`aria-describedby` from the host as needed.

## Options and types

### `CreateSomakineOptions`

```ts
interface CreateSomakineOptions {
  dataset: DataPack;
  accessibleLabel: string;
  locale?: string;                          // default "en"
  initialViewDirection?: readonly [number, number, number];
  initialViewUp?: readonly [number, number, number];
  initialVisibleStructureIds?: readonly StructureId[]; // default: whole body
  loading?: ViewerLoadingOptions;
  zoomLimits?: ViewerZoomLimits;
  signal?: AbortSignal;
  assetResolver?: AssetResolver;
  onSelection?: (selection: ViewerSelection) => void;
  onSelectionGroup?: (selections: ViewerSelectionGroup) => void;
  onStateChange?: (state: ViewerState) => void;
  onAssetProgress?: (progress: ViewerAssetProgress) => void;
  onStructureTransformChange?: (change: StructureTransformChange) => void;
  background?: string | null;
}
```

| Option | Description |
| --- | --- |
| `dataset` | A validated `DataPack` from `@somakine/core` or a published pack. |
| `accessibleLabel` | Required. Sets the canvas `aria-label`; must be non-empty. |
| `locale` | Initial locale for labels and messages. Defaults to `"en"`. |
| `initialViewDirection` | Initial camera direction in the pack's coordinate system. Defaults to `[0, 0.2, 1]`. |
| `initialViewUp` | Up axis used by `OrbitControls`. Defaults to `[0, 1, 0]`. Pass a non-parallel vector for Z-up packs (for example `[0, 0, 1]` for BodyParts3D). |
| `initialVisibleStructureIds` | Structures visible immediately on load; everything else starts hidden — e.g. bones plus only the primary muscles — so a sparse default render never flashes a fully-covered body. Ids with no geometry (`context`/`unavailable`) are ignored. Omit to show the whole body. |
| `loading` | Controls demand-driven loading and the maximum number of asset fetch/verify/parse jobs active at once. Defaults to `{ mode: "eager", concurrency: 3 }`. |
| `zoomLimits` | Optional initial, minimum, and maximum camera distances expressed as factors of the automatically fitted distance. Positive factors only. |
| `signal` | Abort the entire initialization. An aborted init disposes everything and rejects with `AbortError`. |
| `assetResolver` | Custom GLB byte loader. Falls back to `defaultAssetResolver`. |
| `onSelection` | Fires for single-structure selections (programmatic or click). |
| `onSelectionGroup` | Fires for canvas/programmatic selection changes and receives the complete group. An empty group is emitted when selection is explicitly cleared, including by `reset()` and `resetView()`; other visibility, layer, and region-focus operations clear highlighting without emitting a selection callback. |
| `onStateChange` | Lifecycle/state updates for spinners, status text, and `aria-busy`. |
| `onAssetProgress` | Fires for each requested GLB asset at `queued`, `fetching`, `decoding`, `ready`, or `error`; `completed`/`total` count unique GLB assets referenced by renderable structures. |
| `onStructureTransformChange` | Fires when a host call or `"move"` interaction changes a structure's user-owned offset. |
| `background` | Canvas clear colour as a hex string. Pass `null` to make the canvas transparent so the host surface shows through. Defaults to a dark teal (`#0f1717`). |

`initialViewDirection` and `initialViewUp` are normalized and validated; a
non-finite or zero vector falls back to the default, and an up vector parallel
to the direction is auto-corrected.

### `ViewerZoomLimits`

```ts
interface ViewerZoomLimits {
  initialDistanceFactor?: number;
  minDistanceFactor?: number;
  maxDistanceFactor?: number;
}
```

The factors are relative to the distance calculated by the viewer's automatic
fit. `initialDistanceFactor` only affects the first frame; later refits use the
fitted distance. A value below `1` moves the camera closer to the model, while
a value above `1` moves it farther away. All supplied factors must be positive
finite numbers, and the resulting minimum must remain below the maximum.

```ts
const viewer = await createSomakine(container, {
  dataset: pack,
  accessibleLabel: "Interactive anatomy model",
  zoomLimits: {
    initialDistanceFactor: 0.8,
    minDistanceFactor: 0.6,
    maxDistanceFactor: 1.3,
  },
});
```

### `ViewerLoadingOptions` / `ViewerAssetProgress`

```ts
interface ViewerLoadingOptions {
  mode?: "eager" | "visible"; // default: "eager"
  concurrency?: number;        // default: 3, positive integer
}

interface ViewerAssetProgress {
  assetId: string;
  phase: "queued" | "fetching" | "decoding" | "ready" | "error";
  completed: number;
  total: number;
  error?: unknown;
}
```

`"visible"` uses the pack's semantic structure and region relationships, not
example-specific IDs. The initial visible list is optional: omitting it keeps
whole-body startup behavior, while providing it makes creation load only that
subset. `setVisible`, `setLayer`, `focus*`, and `showBody` automatically load
any missing geometry they need. `reset` never loads: it restores the immutable
creation-time subset, whose resources were loaded before creation completed.
Use `preloadStructures` when a host wants to warm a route or interaction before
making it visible.
`setLayerVisibility` is intentionally different: it only toggles an already
created structure group's effective visibility, so it never loads assets or
re-frames the camera.

The concurrency limit covers the resolver, byte verification, and GLB parse
job. It bounds network pressure and the number of outstanding parse jobs; GLTF
scene construction remains on the main thread in P0. Moving decode and Three.js
object creation to a worker requires a transferable intermediate scene format
and is a separate follow-up, not an implicit behavior of this option.

### `AssetResolver`

```ts
type AssetResolver = (asset: GltfAsset, signal: AbortSignal) => Promise<ArrayBuffer>;
```

A host-owned function that returns the raw bytes for a `GltfAsset`. The viewer
verifies the returned bytes against the asset's declared `bytes` and `sha256`
before parsing, so the resolver controls *where* bytes come from (package URL,
local `File`, authenticated storage) while Somakine controls *whether* they are
trusted. Throwing or aborting via `signal` cancels loading.

```ts
const assetResolver: AssetResolver = async (asset, signal) => {
  // `asset.uri` is already a safe relative path (for example,
  // `assets/bodyparts3d/ankle-foot.glb`). Replace this with your bundler's
  // package-asset map when the files are emitted somewhere else.
  const url = new URL(asset.uri, import.meta.url);
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`asset ${asset.id} failed (${response.status})`);
  return response.arrayBuffer();
};
```

If omitted, [`defaultAssetResolver`](#defaultassetresolverasset-signal) is used.

### `ViewerSelection` / `ViewerSelectionGroup`

```ts
interface ViewerSelection {
  structure: Structure;            // the canonical structure record
  label: string;                   // localized label for the active locale
  coverage: CoverageMode;          // the representation's coverage mode
  contextStructureIds: readonly StructureId[]; // non-empty only for context mode
  side: StructureSide;             // which side of the structure was selected
}

type ViewerSelectionGroup = readonly ViewerSelection[];

type StructureSide = "none" | "left" | "right" | "bilateral";

interface StructurePick {
  structure: Structure;      // the canonical structure record
  label: string;             // localized label for the active locale
  coverage: CoverageMode;    // the representation's coverage mode
  side: StructureSide;       // which side of the structure the pick hit
  distance: number;          // raycast distance in world units; lower is nearer
}
```

`onSelection` receives a single `ViewerSelection` for one-structure selections.
`onSelectionGroup` receives the full group (one entry for a single selection,
many for multi-select, and an empty group when an explicit selection operation
clears the selection). When exactly one structure is selected, both fire; for
multi-select only `onSelectionGroup` fires with more than one entry. Operations
that change visibility, such as `setLayer`, `focusRegion`, `setVisible`,
and `showBody`, clear highlighting without emitting these selection callbacks.
Both `reset` and `resetView` clear highlighting and emit one empty
`onSelectionGroup` callback so a host can clear its selection state.
`setLayerVisibility` is an effective-visibility override and intentionally does
not clear the current selection or emit a selection callback.

`side` reports which side of a paired structure the selection resolves to. A
canvas click on one half of a paired structure (for example the left femur)
yields `"left"` or `"right"`, as does a programmatic side-scoped selection
(`selectStructure(id, { side: "left" })`). A whole-structure selection
(`selectStructure(id)` / `selectStructures(...)` / `focusStructure(id)`), a
bilateral mesh instance, or both sides picked together yield `"bilateral"`;
midline and non-lateral structures yield `"none"`. Use it to prefix a label
(for example `"Left femur"`) or to disambiguate the two halves of a paired
structure.

### `ViewerState` / `ViewerPhase`

```ts
type ViewerPhase = "loading" | "ready" | "selected" | "empty" | "error" | "disposed";

interface ViewerState {
  phase: ViewerPhase;
  message: string;
}
```

`onStateChange` is the primary hook for status UI. `message` is a short string;
labels inserted into selection and region messages use the active locale, while
the built-in status phrases are currently English (for example `Anatomy ready`,
`Bone layer`, `5 structures selected`, and `No visible geometry`). `loading` maps
naturally to `aria-busy="true"`; `disposed` is the final emission before the
canvas is removed.

### `StructureStyle`

```ts
interface StructureStyle {
  color?: string;             // #rrggbb
  emissive?: string;          // #rrggbb, applied when not selected
  emissiveIntensity?: number; // finite, >= 0
  opacity?: number;           // 0..1
  transparent?: boolean;
  roughness?: number;         // 0..1
  metalness?: number;         // 0..1
}
```

A per-structure material override applied by `setStructureStyle`. All fields are
optional. Each call replaces the previous override; omitted fields fall back to
the material's captured base style rather than merging with an earlier override.
`color` and `emissive` must be six-digit hex values. `emissiveIntensity` must be
finite and non-negative, while `opacity`, `roughness`, and `metalness` must be
within `0..1`; invalid values throw `TypeError` rather than being clamped. When
an opacity below `1` is supplied without an explicit `transparent` value, the
viewer enables transparency for that appearance.
Selection highlighting overrides the style while a structure is picked and is
removed when the selection clears.

### `StructureOffset` / `StructureTransformChange`

```ts
type StructureOffset = readonly [number, number, number];

interface StructureOffsetOptions {
  side?: LateralSide;
}

interface StructureTransformChange {
  structureId: StructureId;
  side: StructureSide;
  offset: StructureOffset;
}
```

Offsets are session-level translations in the data pack's coordinate system.
They are applied on top of authored mesh-instance transforms and never mutate
the `DataPack`. A side option moves only the matching lateral instance when the
pack provides separate side geometry; a bilateral or non-lateral mesh falls
back to the whole structure.

### `InteractionMode`

```ts
type InteractionMode = "rotate" | "pan" | "move";
```

The primary mouse-drag behaviour. `"rotate"` and `"pan"` select the camera
operation; `"move"` moves a picked structure on a camera-facing plane while
blank-space dragging pans. The secondary drag always keeps the opposite camera
operation available (right-drag). See [`setInteractionMode`](#setinteractionmodemode).

### `SomakineViewer`

```ts
interface SomakineViewer {
  readonly canvas: HTMLCanvasElement;
  setLocale(locale: string): void;
  setInteractionMode(mode: InteractionMode): void;
  setLayer(type: StructureType | null): void;
  setLayerVisibility(type: StructureType, visible: boolean): void;
  selectStructure(id: StructureId, options?: StructureSelectionOptions): void;
  selectStructures(entries: readonly StructureSelectionEntry[], options?: StructureSelectionOptions): void;
  focusStructure(id: StructureId, options?: StructureSelectionOptions): void;
  focusRegion(id: RegionId): void;
  setVisible(ids: readonly StructureId[], options?: StructureSelectionOptions): void;
  preloadStructures(ids: readonly StructureId[]): Promise<void>;
  setExplode(amount: number, options?: ExplodeOptions): void;
  setStructureOffset(id: StructureId, offset: StructureOffset, options?: StructureOffsetOptions): void;
  resetStructureOffsets(ids?: readonly StructureId[]): void;
  setStructureStyle(id: StructureId, style: StructureStyle | null, options?: StructureSelectionOptions): void;
  setLayerStyle(type: StructureType, style: StructureStyle | null): void;
  setViewYaw(radians: number): void;
  pickAt(clientX: number, clientY: number): readonly StructurePick[];
  showBody(): void;
  resetView(): void;
  reset(): void;
  dispose(): void;
}
```

### `StructureSelectionOptions` / `StructureSelectionEntry`

```ts
type LateralSide = "left" | "right"; // re-exported from @somakine/core

interface StructureSelectionOptions {
  side?: LateralSide;
}

type StructureSelectionEntry = StructureId | { id: StructureId; side?: LateralSide };
```

`StructureSelectionOptions` restricts a structure-level operation to one side of
a paired structure. Omit it (or pass `{}`) to address the whole structure. When
the requested side has no matching instance (a non-lateral structure, or a paired
structure missing that side), the operation falls back to the whole structure and
the emitted [`ViewerSelection.side`](#viewerselection--viewerselectiongroup)
reports what was actually shown. `LateralSide` is the input/operation dimension;
the derived output dimension, `StructureSide` (`"none" | "left" | "right" |
"bilateral"`), is carried on `ViewerSelection.side`.

`selectStructures` accepts `StructureSelectionEntry` — a mix of bare ids and
`{ id, side }` objects — so a single call can target different sides of different
structures. An `options.side` passed to `selectStructures` is the default for
entries that do not specify their own.

### `ExplodeOptions`

```ts
interface ExplodeOptions {
  types?: readonly StructureType[];
}
```

When `types` is omitted, every currently visible renderable type participates in
the exploded layout. When it is provided, only structures whose semantic type
is listed receive explode offsets; other visible types remain in their authored
positions and continue to act as anatomical anchors and blockers. Passing an
empty array moves no structures. This makes it possible to inspect muscles
against a fixed skeleton without changing the visibility set.

### `SomakineViewer` methods

Every method except `dispose()` throws `"Somakine viewer is disposed"` after
`dispose()` is called. `dispose()` itself is idempotent.

#### `.preloadStructures(ids)`

```ts
preloadStructures(ids: readonly StructureId[]): Promise<void>
```

Loads the geometry required by the listed direct/compound structures. Context
structures resolve to their declared context geometry. Preloading does not
change visibility or camera state, and resolves after the structures have been
decoded and attached to the scene. It rejects if a resolver, verification, or
GLB parse fails.

#### `.setExplode(amount, options?)`

```ts
setExplode(amount: number, options?: ExplodeOptions): void
```

Applies a bounded, constraint-aware exploded layout to the structures currently
visible in the viewer. `amount` must be a finite value from `0` to `1`; `0`
restores the authored arrangement. A bounds-only planner chooses among 26
canonical model-space directions, estimates the minimum compact movement away
from nearby blocking structures, and distributes repeated directions within an
anatomical region. Clear original up/down, left/right, and front/back ordering
is preserved, preventing structures such as skull/cervical elements or opposite
ribs from overtaking one another. Explode transforms are assigned per renderable
instance, so multiple instances in one compound semantic structure do not move
as a single rigid cluster; host-authored drag offsets remain structure-level.
Paired structures are addressed per lateral instance. The operation only
transforms already-visible geometry and never loads hidden structures.

Pass `options.types` to scope the movement to semantic structure types. The
unselected visible structures stay fixed, but are still included in body bounds
and blocking calculations so the selected parts separate away from the intact
anatomical reference instead of being planned as an isolated mini-model.

The plan is recomputed when the loaded visible set or `options.types` changes.
Changing only `amount` interpolates the cached offsets in O(n) time without
recomputing bounds, blocking pairs, or directions, and preserves the current
camera. Visibility and focus operations continue to frame their resulting view
as usual.

```ts
viewer.setExplode(0.5);
viewer.setExplode(0.5, { types: ["muscle"] }); // move muscles; keep other visible types fixed
viewer.setExplode(0.5, { types: ["bone"] });   // move bones; keep other visible types fixed
viewer.setExplode(0);
```

#### `.setStructureOffset(id, offset, options?)`

```ts
setStructureOffset(
  id: StructureId,
  offset: StructureOffset,
  options?: StructureOffsetOptions,
): void
```

Applies a host-owned translation to a direct, compound, or context structure.
It does not load an unloaded structure; the offset is retained and applied if
that structure is loaded later. With `{ side: "left" | "right" }`, only the
matching side instance moves when the data pack exposes one. Passing a zero
offset clears the addressed offset. `onStructureTransformChange` receives the
resolved change for host persistence.

```ts
viewer.setStructureOffset("somakine:structure:femur", [0.15, 0, 0]);
viewer.setStructureOffset("somakine:structure:femur", [0.2, 0, 0], { side: "left" });
```

#### `.resetStructureOffsets(ids?)`

```ts
resetStructureOffsets(ids?: readonly StructureId[]): void
```

Clears host-owned translations without loading geometry. Omit `ids` to clear
all structure offsets. This does not change the explode amount; call
`setExplode(0)` when resetting the complete arrangement.

#### `.canvas`

```ts
readonly canvas: HTMLCanvasElement
```

The viewer-owned canvas. The host may set additional ARIA attributes (such as
`aria-describedby`) and focus it, but should not reparent or restyle it in ways
that fight the viewer's sizing.

#### `.setLocale(locale)`

```ts
setLocale(locale: string): void
```

Changes the active locale. Subsequent selection messages, focus labels, and any
re-rendered labels use it. Throws if `locale` is empty. Does not re-emit a
selection; call `selectStructure` again to refresh a panel.

```ts
viewer.setLocale("zh-CN");
```

#### `.setInteractionMode(mode)`

```ts
setInteractionMode(mode: InteractionMode): void
```

Sets the primary drag to rotate, pan, or move a picked structure. In `"move"`
mode, dragging empty space pans the camera and dragging a visible structure
moves it on a camera-facing plane; right-drag still rotates. Re-renders
immediately. Use it to keep your on-screen drag hint in sync.

#### `.setViewYaw(radians)`

```ts
setViewYaw(radians: number): void
```

Sets a bounded horizontal camera offset around the initial fitted view. The
value is in radians and is clamped to `[-Math.PI / 2, Math.PI / 2]`. It keeps
the current zoom distance, so a host can layer a gentle pointer-follow effect
on top of the viewer without changing the user's zoom level.

```ts
viewer.setViewYaw(Math.PI / 12);  // turn toward one side
viewer.setViewYaw(0);             // return to the initial view
```

#### `.setLayer(type)`

```ts
setLayer(type: StructureType | null): void
```

Shows only structures of one anatomical type, or all structures when `null`.
Clears the current highlight, replaces the current visibility set, re-frames the
visible bounds, and emits a state message such as `"bone layer"` (or `"No direct
bone geometry"` for an `empty` result). This is a visibility operation rather
than a persistent filter; later calls to `setVisible`, `focus*`, or `showBody`
replace its semantic result. An explicit `setLayerVisibility(type, false)`
override remains active until cleared.

```ts
viewer.setLayer("bone");
viewer.setLayer(null); // everything
```

#### `.setLayerVisibility(type, visible)`

```ts
setLayerVisibility(type: StructureType, visible: boolean): void
```

Temporarily hides or restores every currently semantic-visible structure of a
type without changing the camera, loading assets, clearing selection, or
recomputing explode/offset state. Hiding uses real `Object3D.visible = false`,
so the structures are excluded from clicks, `pickAt`, and move-mode dragging.
Restoring removes only the layer override: it does not show structures excluded
by the latest `setVisible`, `setLayer`, `focus*`, `showBody`, or `reset` call.

Layer visibility is independent from layer style. For example, a ghost style is
preserved while a layer is hidden and is still present when that layer is
restored:

```ts
viewer.setLayerStyle("muscle", { opacity: 0.2, transparent: true });
viewer.setLayerVisibility("muscle", false); // real hidden state; no camera change
viewer.setLayerVisibility("muscle", true);  // restores the current semantic subset
```

The override remains active across later semantic visibility operations and
`showBody()` until the host explicitly passes `true`. `reset()` clears all
layer visibility overrides as part of restoring the creation-time state.

#### `.selectStructure(id, options?)`

```ts
selectStructure(id: StructureId, options?: StructureSelectionOptions): void
```

Selects one structure, keeping the current visibility set and applying the
selection style. Equivalent to `selectStructures([id], options)`. Emits
`onSelection` and `onSelectionGroup` when the ID resolves. An unknown ID resolves
to an empty selection, clearing the current highlight and emitting an empty
group. Pass `{ side }` to highlight only one side of a paired structure; the
emitted `side` then reflects that side.

#### `.selectStructures(entries, options?)`

```ts
selectStructures(entries: readonly StructureSelectionEntry[], options?: StructureSelectionOptions): void
```

Selects any set of structures. Entries are deduplicated by `id`/`side` and
unknown IDs are omitted; if none resolve (including an empty list), the current
highlight is cleared and an empty group is emitted. Entries may be bare ids or
`{ id, side }` objects (an `options.side` is the default for entries that omit
their own), so one call can address different sides. The IDs need not share a
region. Emits `onSelectionGroup` (and `onSelection` when exactly one resolves).
Keeps the current visibility set.

```ts
viewer.selectStructures(["somakine:structure:femur", "somakine:structure:humerus"]);
// Mixed sides in one call:
viewer.selectStructures([
  { id: "somakine:structure:femur", side: "left" },
  { id: "somakine:structure:humerus", side: "right" },
]);
```

#### `.focusStructure(id, options?)`

```ts
focusStructure(id: StructureId, options?: StructureSelectionOptions): void
```

The explicit isolation operation: shows only the selected direct/compound
structure (or, for `context` mode, its declared context structures), highlights
it, frames it, and announces the selection. Use it when a caller wants only that
structure visible, in contrast to `selectStructure` which keeps the current set.
An unknown ID is ignored without changing the current visibility or highlight.
Pass `{ side }` to isolate, highlight, and frame only one side of a paired
structure.

#### `.focusRegion(id)`

```ts
focusRegion(id: RegionId): void
```

Shows only the structures in a region, frames them, and emits a state message
with the region's localized label. Emits `empty` if the region has no direct
geometry.

#### `.setVisible(ids, options?)`

```ts
setVisible(ids: readonly StructureId[], options?: StructureSelectionOptions): void
```

Shows exactly the listed structures and hides everything else, then re-frames.
Use this for arbitrary visibility (for example, a search-result view) that does
not map to a single type or region. Pass `{ side }` to show only one side of each
listed paired structure.

```ts
viewer.setVisible(catalog.structures({ type: "bone" }).map((s) => s.id));
```

#### `.setStructureStyle(id, style, options?)`

```ts
setStructureStyle(id: StructureId, style: StructureStyle | null, options?: StructureSelectionOptions): void
```

Applies (or, with `null`, clears) a per-structure material style. The viewer
captures each compatible material's base style when it first applies an
appearance and restores it on `null`. Each call replaces the previous override;
omitted fields fall back to the matching layer default, if any, and then to the
captured base style. A no-op if the structure has no group (for example, an
`unavailable` structure). Without a `side` the style is the structure's base;
pass `{ side }` to style one side of a paired structure, where a per-side style
overrides the corresponding base/layer fields (clear it by passing `null` with
the same `{ side }`).

```ts
viewer.setStructureStyle("somakine:structure:femur", {
  color: "#bf7a5a", opacity: 0.85, transparent: true,
});
viewer.setStructureStyle("somakine:structure:femur", null); // restore
viewer.setStructureStyle("somakine:structure:femur", { color: "#e19a5b" }, { side: "left" });
```

#### `.setLayerStyle(type, style)`

```ts
setLayerStyle(type: StructureType, style: StructureStyle | null): void
```

Applies (or, with `null`, removes) material defaults to **every** structure of a
type in one call — the bulk form of `setStructureStyle`. Structure- and
side-level fields override only the corresponding layer fields. Use it to ghost
an occluding layer so the tissue underneath shows through:

```ts
viewer.setLayerStyle("muscle", { opacity: 0.2, transparent: true }); // ghost all muscles
viewer.setLayerStyle("muscle", null);                                // restore
```

#### `.pickAt(clientX, clientY)`

```ts
pickAt(clientX: number, clientY: number): readonly StructurePick[]
```

All **visible** structures under a screen point, nearest first, including ones
occluded by overlapping tissue — a host can build a cycle/picker UI that reaches
past overlapping muscles without changing the viewer selection. Picks are
deduplicated per structure-and-side (a paired structure under the cursor yields
one `left` and one `right` entry). Screen coordinates match pointer events
(`event.clientX` / `event.clientY`).

```ts
viewer.canvas.addEventListener("click", (event) => {
  const [top, ...covered] = viewer.pickAt(event.clientX, event.clientY);
  // top is what a normal click would select; covered is what lies beneath it.
});
```

#### `.showBody()`

```ts
showBody(): void
```

Restores the whole-body semantic visibility set: every required structure is
loaded, and every type without an active `setLayerVisibility(type, false)` override
is made visible. The current highlight is cleared and the visible bounds are
framed. In
`loading.mode: "visible"`, this may emit loading progress before the operation
completes. Framing may move the camera. Use `resetView()` to restore the initial
camera while keeping the current semantic set, or `reset()` to restore the
complete creation-time scene state.

#### `.resetView()`

```ts
resetView(): void
```

Restores the initial camera position, target, orbit distance limits, clipping
range, and zoom. It clears the active explode amount and all host-owned
structure offsets, returning loaded geometry to its authored transforms. The
current semantic-visible IDs, side-scoped visibility, layer visibility/style
overrides, explode type filter, and loaded-asset set are preserved. It never
requests new assets or changes the semantic visibility set. Clearing the viewer
highlight emits an empty `onSelectionGroup` callback. Use this for a product
“reset view” control when the host owns a curated overview or uses
`loading.mode: "visible"`.

#### `.reset()`

```ts
reset(): void
```

Restores the scene state captured at creation. The semantic visible set returns
to `initialVisibleStructureIds` (or the whole body when that option was omitted),
and the camera returns to the view originally framed for that set. Side filters,
layer visibility overrides, layer/structure styles, explode state, host-owned
structure offsets, and selection are cleared. An empty `onSelectionGroup` is
emitted so the host can reconcile its selection UI.

This operation never requests assets and never evicts assets already loaded.
If resource A was dynamically loaded after creation, reset hides A unless it
belongs to the initial set but leaves its geometry cached; a later operation on
A reuses that geometry. Even if A was still loading when reset ran, completion
cannot widen the reset visibility set. Locale and interaction mode are runtime
configuration and are intentionally preserved.

Use `showBody()` for the explicit whole-body operation. Use `resetView()` when
the current semantic visibility, side filters, layer overrides/styles, and
loaded-asset set must all be preserved while only camera and transforms reset.

#### `.dispose()`

```ts
dispose(): void
```

Tears down everything: aborts in-flight loads, disconnects the `ResizeObserver`,
releases `OrbitControls`, disposes every mesh geometry/material/texture, forces
WebGL context loss, removes the canvas, and emits a final
`onStateChange({ phase: "disposed" })`. It is idempotent; other viewer methods
throw after disposal. Call this on host unmount or route change.

## Selection helpers

Pure functions the viewer exports for hosts that want to reason about selection
sides or reuse the picking filter.

### `combineStructureSides(sides)`

```ts
function combineStructureSides(sides: Iterable<StructureSide>): StructureSide
```

Reduces a collection of instance sides to a single structure side: a `bilateral`
side, or both `left` and `right` together, collapse to `"bilateral"`; a lone
`left`/`right` is preserved; anything else resolves to `"none"`. Used to derive
`ViewerSelection.side` from the sides of the meshes a selection covers.

### `matchesSide(value, side)`

```ts
function matchesSide(value: unknown, side: LateralSide): boolean
```

Reports whether an instance side matches a requested lateral side. A `bilateral`
instance (one mesh spanning both sides) matches either `"left"` or `"right"`.

### `structureHighlightObjects(groups, id, representation, side)`

```ts
function structureHighlightObjects(
  groups: ReadonlyMap<StructureId, THREE.Group>,
  id: StructureId,
  representation: Representation,
  side: LateralSide | undefined,
): THREE.Object3D[]
```

Resolves the renderable objects a structure-level operation should act on. With
no `side` it is the structure's whole group (or, for `context` mode, its context
groups); with a `side` it narrows to the per-instance child subtrees whose
stamped side matches. When the requested side has no matching instance it falls
back to the whole structure.

### `applySideVisibility(group, side)`

```ts
function applySideVisibility(group: THREE.Group, side: LateralSide): void
```

Hides the non-matching side of a group's instances, but only when the group
actually has a matching-side instance — so a non-lateral structure stays fully
visible instead of disappearing.

### `pickStructureHit(hits, isVisible)`

```ts
function pickStructureHit(
  hits: ReadonlyArray<THREE.Intersection>,
  isVisible: (id: StructureId) => boolean,
): { object: THREE.Object3D; structureId: StructureId } | undefined
```

Returns the nearest raycast hit that belongs to a currently visible structure.
Three.js raycasting ignores `Object3D.visible`, so without this filter a hit on a
structure hidden by `setLayer`/`setVisible`/`focus*`/`setLayerVisibility` (including a hidden object
ancestor) would still be selectable.

### `visibleStructureHits(hits, isVisible)`

```ts
interface StructureHit {
  object: THREE.Object3D;
  structureId: StructureId;
  distance: number;
}

function visibleStructureHits(
  hits: ReadonlyArray<THREE.Intersection>,
  isVisible: (id: StructureId) => boolean,
): StructureHit[]
```

All visible hits, deduplicated per structure-and-side and ordered nearest-first
(raycast order) — the core of `pickAt`. Occluded-but-visible structures are kept
so hosts can reach past overlapping muscles; hits on hidden structures/ancestors
and hits without a structure id are skipped.

## Camera helpers

These keep camera math deterministic and testable outside the renderer.

```ts
import { calculateViewFit, normalizeViewVector } from "@somakine/viewer";
```

### `calculateViewFit(radius, fovDegrees, aspect?, padding?)`

```ts
interface ViewFit {
  distance: number;
  minDistance: number;
  maxDistance: number;
  near: number;
  far: number;
}

function calculateViewFit(
  radius: number,
  fovDegrees: number,
  aspect?: number,   // default 1
  padding?: number,  // default 1.2, must be > 1
): ViewFit
```

Computes camera distance and near/far/min/max orbit limits to fit a bounding
sphere. It uses the limiting field of view — vertical on narrow viewports,
horizontal on wide ones — so the model stays framed in both portrait and
landscape. Non-finite or invalid radius/aspect/padding values use safe defaults;
the field of view is sanitized to the supported `1..179` degree range. You rarely
call this directly; the viewer uses it internally on every frame operation.

```ts
const fit = calculateViewFit(sphereRadius, camera.fov, camera.aspect);
// camera.position = center + direction * fit.distance; near = fit.near; ...
```

### `normalizeViewVector(value, fallback)`

```ts
function normalizeViewVector(
  value: readonly [number, number, number] | undefined,
  fallback: readonly [number, number, number],
): readonly [number, number, number]
```

Normalizes a view direction/up vector, substituting `fallback` when `value` is
missing, non-finite, or zero-length. Throws `TypeError` only when the fallback
itself is invalid (a programmer error). Returns a unit vector.

```ts
normalizeViewVector([0, 0, 2], [0, 1, 0]);        // [0, 0, 1]
normalizeViewVector([0, 0, 0], [0, 1, 0]);        // [0, 1, 0] (fallback)
normalizeViewVector([NaN, 0, 0], [0, 0, 1]);      // [0, 0, 1] (fallback)
```

## Asset helpers

The viewer exposes the same low-level helpers it uses internally, so hosts and
tooling can verify assets consistently. Import them from `@somakine/viewer`.

```ts
import {
  createPrimitiveObject, defaultAssetResolver, verifyAssetBytes,
  assertSelfContainedGlb, findGltfNode, disposeObject3D,
} from "@somakine/viewer";
```

### `createPrimitiveObject(asset)`

```ts
function createPrimitiveObject(asset: PrimitiveAsset): THREE.Object3D
```

Builds a disposable Three.js mesh for a `PrimitiveAsset`: `box`, `sphere`,
`cylinder`, or `capsule` from `asset.primitive.dimensions` and `color`. Used by
the viewer for synthetic packs and useful in tests or previews.

### `defaultAssetResolver(asset, signal)`

```ts
function defaultAssetResolver(asset: GltfAsset, signal: AbortSignal): Promise<ArrayBuffer>
```

The fallback resolver used when `options.assetResolver` is omitted. Accepts
`model/gltf-binary` assets only, rejects assets above `SOMAKINE_MAX_ASSET_BYTES`,
fetches with `credentials: "omit"` and `redirect: "error"`, validates the
`Content-Length` header when present, and streams into a buffer exactly
`asset.bytes` long. Throwing aborts loading. Provide your own resolver for
package URLs, local files, or authenticated storage.

### `verifyAssetBytes(asset, bytes)`

```ts
function verifyAssetBytes(asset: GltfAsset, bytes: ArrayBuffer): Promise<void>
```

Rejects assets above the runtime byte limit, checks `bytes.byteLength === asset.bytes`,
and recomputes the SHA-256 digest to compare against `asset.sha256`. Throws on
any mismatch. The viewer calls this on every resolved asset before parsing.

```ts
await verifyAssetBytes(asset, buffer); // throws on length or digest mismatch
```

### `assertSelfContainedGlb(bytes)`

```ts
function assertSelfContainedGlb(bytes: ArrayBuffer): void
```

Validates a GLB header (magic, version 2, declared length, JSON chunk) and
rejects any document containing an external or data `uri` anywhere in the glTF
JSON (images, buffers, etc.). The viewer calls this before parsing so a GLB
cannot secretly fetch from the network. Throws with a descriptive message on
failure.

### `findGltfNode(root, sourceName)`

```ts
function findGltfNode(root: THREE.Object3D, sourceName: string): THREE.Object3D | undefined
```

Resolves a `node-name` mesh selector, looking up `sourceName` directly and then
under its Three.js-sanitized form (glTF permits names like `head-neck:atlas`
that Three.js rewrites). Returns `undefined` when no matching node exists.

```ts
const node = findGltfNode(gltfScene, "head-neck:atlas");
```

### `disposeObject3D(root)`

```ts
function disposeObject3D(root: THREE.Object3D): void
```

Recursively disposes every mesh geometry, material, and material texture under
`root`. Used by the viewer on disposal and on the transient source scenes created
during loading; useful when you build your own Three.js objects from Somakine
assets.

## Re-exports

The viewer re-exports `Asset` and `LateralSide` from `@somakine/core` for
convenience:

```ts
import type { Asset, LateralSide } from "@somakine/viewer";
```
