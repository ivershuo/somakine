import type { StructureId, StructureType } from "@somakine/core";

/**
 * Resolve the effective group visibility from the host's semantic set and a
 * temporary type-level visibility override.
 *
 * Keeping this calculation independent from Three.js makes it harder for a
 * visibility toggle to accidentally widen the semantic set when a layer is
 * restored.
 */
export function isEffectiveStructureVisible(
  id: StructureId,
  type: StructureType | undefined,
  semanticVisibleIds: ReadonlySet<StructureId>,
  hiddenLayerTypes: ReadonlySet<StructureType>,
): boolean {
  return semanticVisibleIds.has(id) && (type === undefined || !hiddenLayerTypes.has(type));
}

/**
 * Restore the creation-time visibility baseline without touching loaded-asset
 * bookkeeping. Keeping this as a pure state transition makes the reset
 * contract independent from asynchronous resource completion.
 */
export function restoreInitialVisibilityState(
  semanticVisibleIds: Set<StructureId>,
  hiddenLayerTypes: Set<StructureType>,
  initialVisibleIds: ReadonlySet<StructureId>,
): void {
  semanticVisibleIds.clear();
  for (const id of initialVisibleIds) semanticVisibleIds.add(id);
  hiddenLayerTypes.clear();
}
