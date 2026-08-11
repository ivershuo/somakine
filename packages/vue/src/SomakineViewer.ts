import { defineComponent, h, onBeforeUnmount, onMounted, shallowRef, type PropType } from "vue";
import {
  createSomakine,
  type AssetResolver,
  type CreateSomakineOptions,
  type SomakineViewer as SomakineViewerInstance,
  type ViewerSelection,
  type ViewerSelectionGroup,
  type ViewerState,
  type ViewerAssetProgress,
  type ViewerLoadingOptions,
  type ViewerZoomLimits,
  type StructureTransformChange,
} from "@somakine/viewer";
import type { DataPack, StructureId } from "@somakine/core";
import type { SomakineViewerHandle } from "./types.js";

/**
 * Vue 3 component that mounts a Somakine anatomy viewer into its host element.
 *
 * The viewer is created on mount and disposed on unmount. An `AbortController`
 * cancels in-flight creation on unmount. Events are emitted for selection and
 * lifecycle state changes; the imperative handle is exposed via the template
 * `ref`.
 *
 * Rendered with a `defineComponent` + `h()` render function so the package ships
 * as plain ESM (no `.vue` single-file compiler required by the host build).
 *
 * @example
 * <SomakineViewer
 *   ref="viewer"
 *   :dataset="musculoskeletalBasic"
 *   accessible-label="Interactive body model"
 *   style="height: 32rem"
 *   @selection="onSelection"
 *   @state-change="onStateChange"
 * />
 */
export const SomakineViewer = defineComponent({
  name: "SomakineViewer",
  props: {
    dataset: { type: Object as PropType<DataPack>, required: true },
    accessibleLabel: { type: String, required: true },
    locale: { type: String },
    background: { type: String as PropType<string | null> },
    initialViewDirection: { type: Array as unknown as PropType<readonly [number, number, number]> },
    initialViewUp: { type: Array as unknown as PropType<readonly [number, number, number]> },
    initialVisibleStructureIds: { type: Array as unknown as PropType<readonly StructureId[]> },
    loading: { type: Object as PropType<ViewerLoadingOptions> },
    zoomLimits: { type: Object as PropType<ViewerZoomLimits> },
    assetResolver: { type: Function as PropType<AssetResolver> },
  },
  emits: {
    selection: (_payload: ViewerSelection) => true,
    selectionGroup: (_payload: ViewerSelectionGroup) => true,
    stateChange: (_payload: ViewerState) => true,
    assetProgress: (_payload: ViewerAssetProgress) => true,
    structureTransformChange: (_payload: StructureTransformChange) => true,
    error: (_payload: unknown) => true,
  },
  setup(props, { expose, emit }) {
    const host = shallowRef<HTMLDivElement | null>(null);
    const controller = new AbortController();
    let viewer: SomakineViewerInstance | null = null;

    onMounted(() => {
      const element = host.value;
      if (!element) return;
      const options: CreateSomakineOptions = {
        dataset: props.dataset,
        accessibleLabel: props.accessibleLabel,
        signal: controller.signal,
        onSelection: (selection) => {
          emit("selection", selection);
        },
        onSelectionGroup: (selections) => {
          emit("selectionGroup", selections);
        },
        onStateChange: (state) => {
          emit("stateChange", state);
        },
        onAssetProgress: (progress) => {
          emit("assetProgress", progress);
        },
        onStructureTransformChange: (change) => {
          emit("structureTransformChange", change);
        },
      };
      // Optional value props are assigned only when defined so the viewer's own
      // defaults apply otherwise (and to respect `exactOptionalPropertyTypes`).
      if (props.locale !== undefined) options.locale = props.locale;
      if (props.background !== undefined) options.background = props.background;
      if (props.initialViewDirection) options.initialViewDirection = props.initialViewDirection;
      if (props.initialViewUp) options.initialViewUp = props.initialViewUp;
      if (props.initialVisibleStructureIds) options.initialVisibleStructureIds = props.initialVisibleStructureIds;
      if (props.loading !== undefined) options.loading = props.loading;
      if (props.zoomLimits !== undefined) options.zoomLimits = props.zoomLimits;
      if (props.assetResolver) options.assetResolver = props.assetResolver;

      createSomakine(element, options)
        .then((instance) => {
          viewer = instance;
        })
        .catch((error: unknown) => {
          // Aborts come from unmounting and are expected.
          if (controller.signal.aborted) return;
          emit("error", error);
        });
    });

    onBeforeUnmount(() => {
      controller.abort();
      if (viewer) {
        viewer.dispose();
        viewer = null;
      }
    });

    expose({
      get canvas() {
        return viewer?.canvas ?? null;
      },
      get isReady() {
        return viewer !== null;
      },
      setLocale: (locale) => {
        viewer?.setLocale(locale);
      },
      setInteractionMode: (mode) => {
        viewer?.setInteractionMode(mode);
      },
      setLayer: (type) => {
        viewer?.setLayer(type);
      },
      setLayerVisibility: (type, visible) => {
        viewer?.setLayerVisibility(type, visible);
      },
      selectStructure: (id, options) => {
        viewer?.selectStructure(id, options);
      },
      selectStructures: (entries, options) => {
        viewer?.selectStructures(entries, options);
      },
      focusStructure: (id, options) => {
        viewer?.focusStructure(id, options);
      },
      focusRegion: (id) => {
        viewer?.focusRegion(id);
      },
      setVisible: (ids, options) => {
        viewer?.setVisible(ids, options);
      },
      preloadStructures: (ids) => viewer?.preloadStructures(ids) ?? Promise.resolve(),
      setExplode: (amount, options) => {
        viewer?.setExplode(amount, options);
      },
      setStructureOffset: (id, offset, options) => {
        viewer?.setStructureOffset(id, offset, options);
      },
      resetStructureOffsets: (ids) => {
        viewer?.resetStructureOffsets(ids);
      },
      setStructureStyle: (id, style, options) => {
        viewer?.setStructureStyle(id, style, options);
      },
      setLayerStyle: (type, style) => {
        viewer?.setLayerStyle(type, style);
      },
      setViewYaw: (radians) => {
        viewer?.setViewYaw(radians);
      },
      pickAt: (clientX, clientY) => viewer?.pickAt(clientX, clientY) ?? [],
      showBody: () => {
        viewer?.showBody();
      },
      resetView: () => {
        viewer?.resetView();
      },
      reset: () => {
        viewer?.reset();
      },
    } satisfies SomakineViewerHandle);

    return () => h("div", { ref: host, class: "somakine-host", style: { width: "100%", height: "100%" } });
  },
});
