import type { DataPack, RegionId, Structure, StructureId, StructureType } from "@somakine/core";
import type {
  AssetResolver,
  ExplodeOptions,
  InteractionMode,
  LateralSide,
  StructureSelectionEntry,
  StructureSelectionOptions,
  StructurePick,
  StructureSide,
  StructureOffset,
  StructureOffsetOptions,
  StructureTransformChange,
  StructureStyle,
  ViewerSelection,
  ViewerSelectionGroup,
  ViewerState,
  ViewerPhase,
  ViewerAssetLoadingPhase,
  ViewerAssetProgress,
  ViewerLoadingMode,
  ViewerLoadingOptions,
  ViewerZoomLimits,
} from "@somakine/viewer";

/**
 * Imperative handle exposed via the component's template `ref`.
 *
 * Methods forward to the underlying viewer and are no-ops until the viewer is
 * ready (after the `state-change` event reports the `ready` phase) and after
 * dispose. `canvas` is the viewer-owned canvas element.
 */
export interface SomakineViewerHandle {
  /** The viewer's canvas, or `null` before the viewer is ready. */
  readonly canvas: HTMLCanvasElement | null;
  /** `true` once the viewer has been created and not yet disposed. */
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

export type {
  AssetResolver,
  ExplodeOptions,
  DataPack,
  InteractionMode,
  LateralSide,
  RegionId,
  Structure,
  StructureId,
  StructureSelectionEntry,
  StructureSelectionOptions,
  StructurePick,
  StructureSide,
  StructureOffset,
  StructureOffsetOptions,
  StructureTransformChange,
  StructureStyle,
  StructureType,
  ViewerSelection,
  ViewerSelectionGroup,
  ViewerState,
  ViewerPhase,
  ViewerAssetLoadingPhase,
  ViewerAssetProgress,
  ViewerLoadingMode,
  ViewerLoadingOptions,
  ViewerZoomLimits,
};
