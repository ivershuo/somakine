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
