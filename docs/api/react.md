# `@somakine/react` API reference

```sh
npm install @somakine/react react three
```

A React component that mounts the framework-neutral Somakine viewer. The
component owns the host element and the viewer's lifecycle (creation and
disposal); the viewer owns the canvas, scene, verified asset loading, picking,
focus, and resource disposal. The host application still owns the surrounding
markup, controls, navigation, and content.

`react` and `three` are **peer dependencies** and must be installed by the host
application.

- [`<SomakineViewer>`](#somakineviewer)
- [Props](#props)
- [Imperative handle](#imperative-handle)
- [Callbacks and events](#callbacks-and-events)
- [Lifecycle and remounting](#lifecycle-and-remounting)

## `<SomakineViewer>`

```tsx
function SomakineViewer(
  props: SomakineViewerProps,
  ref: Ref<SomakineViewerHandle>,
): JSX.Element
```

A `forwardRef` component rendered with the automatic JSX runtime. It renders a
single host `<div>` and appends the viewer's canvas inside it. The host fills its
parent (`width: 100%; height: 100%`); the parent — or the `style` prop — must
provide a height.

```tsx
import { useRef, useState } from "react";
import { SomakineViewer, type SomakineViewerHandle } from "@somakine/react";
import type { ViewerState } from "@somakine/viewer";
import { musculoskeletalBasic } from "@somakine/musculoskeletal-basic";

function Anatomy() {
  const viewer = useRef<SomakineViewerHandle>(null);
  const [phase, setPhase] = useState<ViewerState["phase"]>("loading");
  return (
    <SomakineViewer
      ref={viewer}
      dataset={musculoskeletalBasic}
      accessibleLabel="Interactive body model"
      background={null}
      onStateChange={(state) => setPhase(state.phase)}
      onSelection={(selection) => console.log(selection.label, selection.structure.id)}
      style={{ height: "32rem" }}
    />
  );
}
```

## Props

```ts
interface SomakineViewerProps {
  dataset: DataPack;
  accessibleLabel: string;
  locale?: string;
  background?: string | null;
  initialViewDirection?: readonly [number, number, number];
  initialViewUp?: readonly [number, number, number];
  initialVisibleStructureIds?: readonly StructureId[];
  loading?: ViewerLoadingOptions;
  zoomLimits?: ViewerZoomLimits;
  assetResolver?: AssetResolver;
  onSelection?: (selection: ViewerSelection) => void;
  onSelectionGroup?: (selections: ViewerSelectionGroup) => void;
  onStateChange?: (state: ViewerState) => void;
  onAssetProgress?: (progress: ViewerAssetProgress) => void;
  onStructureTransformChange?: (change: StructureTransformChange) => void;
  onError?: (error: unknown) => void;
  className?: string;
  style?: CSSProperties;
}
```

| Prop | Type | Notes |
| --- | --- | --- |
| `dataset` | `DataPack` | **Required.** Validated Somakine data pack. |
| `accessibleLabel` | `string` | **Required.** Canvas `aria-label`. |
| `locale` | `string` | Initial label language. Default `"en"`. |
| `background` | `string \| null` | Clear colour (hex), or `null` for a transparent canvas. |
| `initialViewDirection` | `[number, number, number]` | Initial camera direction in the pack coordinate system. |
| `initialViewUp` | `[number, number, number]` | Camera up axis in the pack coordinate system. |
| `initialVisibleStructureIds` | `readonly StructureId[]` | Initial semantic subset; with `loading.mode: "visible"`, only this subset loads initially. |
| `loading` | `ViewerLoadingOptions` | Demand-driven mode and asset concurrency. |
| `zoomLimits` | `ViewerZoomLimits` | Initial and bounded camera distance factors relative to the fitted view. |
| `assetResolver` | `AssetResolver` | Custom GLB byte resolver. The default resolver fetches `asset.uri`. |
| `className` | `string` | Host element class (default `"somakine-host"`). |
| `style` | `CSSProperties` | Host element inline style. Must provide a height. |

These mirror `CreateSomakineOptions`; see the
[`@somakine/viewer` reference](./viewer.md#options-and-types) for option
semantics.

## Imperative handle

```ts
interface SomakineViewerHandle {
  readonly canvas: HTMLCanvasElement | null;
  readonly isReady: boolean;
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
}
```

The handle is stable for the component's lifetime and forwards to the underlying
`SomakineViewer`. Methods are no-ops until the viewer is ready (`isReady` becomes
`true` after `onStateChange` reports `phase: "ready"`). The underlying methods are
documented under [`SomakineViewer` methods](./viewer.md#somakineviewer-methods).

```tsx
viewer.current?.setLocale("zh-CN");
viewer.current?.setInteractionMode("pan");
viewer.current?.selectStructure("somakine:structure:femur");
viewer.current?.focusRegion("somakine:region:knee");
viewer.current?.setExplode(0.5, { types: ["muscle"] });
viewer.current?.setInteractionMode("move");
viewer.current?.setLayerStyle("muscle", { opacity: 0.2, transparent: true });
viewer.current?.setViewYaw(Math.PI / 12);
viewer.current?.setLayerVisibility("muscle", false); // hide without reframing
function inspectPoint(clientX: number, clientY: number) {
  return viewer.current?.pickAt(clientX, clientY) ?? [];
}
viewer.current?.resetStructureOffsets();
viewer.current?.resetView(); // preserve the current semantic visibility
viewer.current?.reset(); // restore the complete creation-time scene state
```

`setLayerStyle` applies a shared style such as a ghosted layer. `pickAt` returns
all visible structures under the client-point, nearest first, including
occluded structures; before the viewer is ready it returns an empty array.
`setLayerVisibility` hides a type with real scene visibility, excludes it from
picking and move-mode dragging, and restores only the current semantic subset;
it does not load assets or change the camera. It is independent from
`setLayerStyle`, so a ghost style is preserved while a layer is hidden.
`setExplode` accepts the same optional `ExplodeOptions` as the framework-neutral
viewer, so a host can move only muscles, bones, or another semantic type while
keeping the remaining visible anatomy fixed.

## Callbacks and events

- `onSelection(selection)` — fires when exactly one structure is selected
  (programmatic or click). Mirrors `createSomakine`'s `onSelection`.
- `onSelectionGroup(selections)` — fires for every selection change, including
  multi-select and clears (empty array). Mirrors `onSelectionGroup`.
- `onStateChange(state)` — fires for every lifecycle state transition
  (`phase` + `message`). Use it to drive a loading indicator and `aria-busy`.
- `onAssetProgress(progress)` — fires for asset queue phases (`queued`,
  `fetching`, `decoding`, `ready`, `error`).
- `onStructureTransformChange(change)` — fires when a host call or move-mode
  gesture changes a structure offset.
- `onError(error)` — fires when `createSomakine` rejects for a reason other than
  unmounting (for example WebGL initialization failure or an asset hash
  mismatch). Aborts caused by unmount are swallowed.

`setLayer`, `setVisible`, `focusRegion`, and `showBody` clear highlighting
**without** emitting a selection callback. `reset` and `resetView` clear
highlighting and emit an empty `onSelectionGroup` callback so the host can
clear its selection state. `focusStructure` is the selection-oriented
exception: it isolates the target and emits its resolved selection.

## Lifecycle and remounting

The viewer is created in a mount `useEffect` and disposed in its cleanup. An
`AbortController` cancels in-flight creation on unmount and on React Strict Mode
re-invocation, so the component is safe under double-invoke.

Creation-time props (`dataset`, `background`, `initialViewDirection`,
`initialViewUp`, `initialVisibleStructureIds`, `loading`, `zoomLimits`,
`assetResolver`, `locale`) are read when the viewer is created.
To change any of them, remount the component — for example by changing its
`key`. Callback props are forwarded through a ref, so they can change between
renders without recreating the viewer.

For live changes that do not require remounting, use the imperative handle
(`setLocale`, `setInteractionMode`, selection and visibility methods).
