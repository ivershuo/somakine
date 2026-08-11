import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  SomakineCatalog,
  SOMAKINE_MAX_ASSET_BYTES,
  type Asset,
  type CoverageMode,
  type DataPack,
  type GltfAsset,
  type LateralSide,
  type MeshInstance,
  type PrimitiveAsset,
  type RegionId,
  type Structure,
  type StructureId,
  type StructureType,
} from "@somakine/core";
import { buildExplosionPlan, type ExplosionTarget } from "./explode.js";
import { AssetLoadQueue } from "./loading.js";
import { isEffectiveStructureVisible, restoreInitialVisibilityState } from "./visibility.js";
import { captureViewSnapshot, restoreViewSnapshot, type ViewSnapshot } from "./view.js";

export type StructureSide = "none" | "left" | "right" | "bilateral";

export interface ViewerSelection {
  structure: Structure;
  label: string;
  coverage: CoverageMode;
  contextStructureIds: readonly StructureId[];
  /**
   * Which side of the structure the selection resolves to: `"left"` or
   * `"right"` when a single side of a paired structure is picked, `"bilateral"`
   * when both sides apply (a whole-structure selection, a bilateral instance, or
   * both sides picked together), and `"none"` for midline or non-lateral
   * structures.
   */
  side: StructureSide;
}

export type ViewerSelectionGroup = readonly ViewerSelection[];

/**
 * One visible structure under a point, from {@link SomakineViewer.pickAt}.
 * Multiple picks (nearest first) let a host implement occlusion-aware picking —
 * cycling through or listing the structures covered by the one on top.
 */
export interface StructurePick {
  structure: Structure;
  label: string;
  coverage: CoverageMode;
  side: StructureSide;
  /** Raycast distance in world units; lower is nearer the camera. */
  distance: number;
}

interface HighlightTarget {
  object: THREE.Object3D;
  structureId: StructureId;
}

interface StructureDragSession {
  pointerId: number;
  structureId: StructureId;
  side?: LateralSide;
  targets: THREE.Object3D[];
  parent: THREE.Object3D;
  plane: THREE.Plane;
  startPoint: THREE.Vector3;
  startOffset: THREE.Vector3;
  moved: boolean;
}

export type ViewerPhase = "loading" | "ready" | "selected" | "empty" | "error" | "disposed";

export type InteractionMode = "rotate" | "pan" | "move";

export type StructureOffset = readonly [number, number, number];

/** Options for moving a whole structure or one of its lateral instances. */
export interface StructureOffsetOptions {
  side?: LateralSide;
}

/** Restrict an exploded layout to selected semantic structure types. */
export interface ExplodeOptions {
  /**
   * Only structures of these types receive explode offsets. Omit to move all
   * visible renderable types; non-selected visible types remain as anatomical
   * anchors and blockers.
   */
  types?: readonly StructureType[];
}

export interface StructureTransformChange {
  structureId: StructureId;
  /** The addressed side, or the resolved whole-structure side. */
  side: StructureSide;
  /** User-applied translation in the pack's coordinate system. */
  offset: StructureOffset;
}

export interface StructureStyle {
  /** Six-digit hex colour applied to compatible mesh materials. */
  color?: string;
  /** Six-digit hex emissive colour applied when the structure is not selected. */
  emissive?: string;
  emissiveIntensity?: number;
  opacity?: number;
  transparent?: boolean;
  roughness?: number;
  metalness?: number;
}

/** Options for structure-level operations that can be restricted to one side. */
export interface StructureSelectionOptions {
  /**
   * Restrict the operation to one side of a paired structure. Omit (or pass
   * `{}`) to address the whole structure. When the requested side has no
   * matching instance, the operation falls back to the whole structure and the
   * emitted {@link ViewerSelection.side} reports what was actually shown.
   */
  side?: LateralSide;
}

/**
 * A structure to select, optionally restricted to one side. A bare id addresses
 * the whole structure (or the {@link StructureSelectionOptions.side} default);
 * an `{ id, side }` object targets one side, enabling mixed-side selection in a
 * single {@link SomakineViewer.selectStructures} call.
 */
export type StructureSelectionEntry = StructureId | { id: StructureId; side?: LateralSide };

export interface ViewerState {
  phase: ViewerPhase;
  message: string;
}

export type AssetResolver = (asset: GltfAsset, signal: AbortSignal) => Promise<ArrayBuffer>;

export type ViewerLoadingMode = "eager" | "visible";

export interface ViewerLoadingOptions {
  /** Load all renderable assets during creation, or load only requested visibility. Defaults to `eager`. */
  mode?: ViewerLoadingMode;
  /** Maximum number of asset fetch/verify/parse jobs active at once. Defaults to `3`. */
  concurrency?: number;
}

export interface ViewerZoomLimits {
  /**
   * Initial camera distance as a factor of the automatically fitted distance.
   * This only affects the first frame; later refits use the fitted distance.
   */
  initialDistanceFactor?: number;
  /**
   * Minimum camera distance as a factor of the automatically fitted distance.
   * Values below 1 allow the host to zoom into the model.
   */
  minDistanceFactor?: number;
  /**
   * Maximum camera distance as a factor of the automatically fitted distance.
   * Values above 1 allow the host to zoom away from the model.
   */
  maxDistanceFactor?: number;
}

export type ViewerAssetLoadingPhase = "queued" | "fetching" | "decoding" | "ready" | "error";

export interface ViewerAssetProgress {
  assetId: string;
  phase: ViewerAssetLoadingPhase;
  /** Number of successfully decoded GLB assets in this data pack. */
  completed: number;
  /** Number of unique GLB assets referenced by renderable structures. */
  total: number;
  error?: unknown;
}

export interface CreateSomakineOptions {
  dataset: DataPack;
  accessibleLabel: string;
  locale?: string;
  /** Initial camera direction in the pack's coordinate system. */
  initialViewDirection?: readonly [number, number, number];
  /** Up axis used by OrbitControls in the pack's coordinate system. */
  initialViewUp?: readonly [number, number, number];
  /**
   * Structures visible immediately on load; everything else starts hidden.
   * Lets a host default to a curated subset (e.g. only primary muscles)
   * without a "show everything, then filter" flash. Ids with no geometry
   * (context/unavailable) are ignored. Omit to show the whole body.
   */
  initialVisibleStructureIds?: readonly StructureId[];
  /** Demand-driven loading and asset-level concurrency controls. */
  loading?: ViewerLoadingOptions;
  /** Optional bounds for camera zoom, expressed relative to the fitted view distance. */
  zoomLimits?: ViewerZoomLimits;
  signal?: AbortSignal;
  assetResolver?: AssetResolver;
  onSelection?: (selection: ViewerSelection) => void;
  onSelectionGroup?: (selections: ViewerSelectionGroup) => void;
  onStateChange?: (state: ViewerState) => void;
  onAssetProgress?: (progress: ViewerAssetProgress) => void;
  onStructureTransformChange?: (change: StructureTransformChange) => void;
  /**
   * Canvas clear colour. Pass `null` when the host wants the canvas to inherit
   * its own surface colour through the renderer's alpha channel.
   */
  background?: string | null;
}

export interface SomakineViewer {
  readonly canvas: HTMLCanvasElement;
  setLocale(locale: string): void;
  /** Set the primary pointer gesture: rotate/pan the camera, or move picked structures. */
  setInteractionMode(mode: InteractionMode): void;
  setLayer(type: StructureType | null): void;
  /** Hide or restore a semantic layer without loading geometry or reframing the camera. */
  setLayerVisibility(type: StructureType, visible: boolean): void;
  selectStructure(id: StructureId, options?: StructureSelectionOptions): void;
  selectStructures(entries: readonly StructureSelectionEntry[], options?: StructureSelectionOptions): void;
  focusStructure(id: StructureId, options?: StructureSelectionOptions): void;
  focusRegion(id: RegionId): void;
  setVisible(ids: readonly StructureId[], options?: StructureSelectionOptions): void;
  /** Load the geometry needed by the listed direct, compound, or context structures. */
  preloadStructures(ids: readonly StructureId[]): Promise<void>;
  /** Interpolate a cached, constraint-aware exploded layout for visible structures. Amount is normalized to [0, 1]. */
  setExplode(amount: number, options?: ExplodeOptions): void;
  /** Set a host/user translation without changing the data pack's authored transform. */
  setStructureOffset(id: StructureId, offset: StructureOffset, options?: StructureOffsetOptions): void;
  /** Clear host/user translations. Omit ids to clear every structure without loading new geometry. */
  resetStructureOffsets(ids?: readonly StructureId[]): void;
  setStructureStyle(id: StructureId, style: StructureStyle | null, options?: StructureSelectionOptions): void;
  /**
   * Apply a style to every structure of a type (e.g. ghost all muscles with
   * `{ opacity: 0.2, transparent: true }` so underlying tissue shows through).
   * Structure- and side-level fields override the corresponding layer fields;
   * `null` removes the layer defaults and restores each structure's own style.
   */
  setLayerStyle(type: StructureType, style: StructureStyle | null): void;
  /**
   * Set a bounded yaw offset around the initial fitted view. The value is in
   * radians and does not change the current zoom distance.
   */
  setViewYaw(radians: number): void;
  /**
   * All visible structures under a screen point, nearest first. Occluded
   * structures are included, so a host can build a picker that reaches past
   * overlapping muscles. Does not change selection.
   */
  pickAt(clientX: number, clientY: number): readonly StructurePick[];
  showBody(): void;
  /** Restore the initial camera and transforms without changing visibility or loading assets. */
  resetView(): void;
  /** Restore the viewer's initialization-time scene state without evicting loaded assets. */
  reset(): void;
  dispose(): void;
}

export interface ViewFit {
  distance: number;
  minDistance: number;
  maxDistance: number;
  near: number;
  far: number;
}

/**
 * Calculate camera and orbit limits for a bounding sphere.
 *
 * The horizontal field of view matters on wide viewports while the vertical
 * field of view is the limiting dimension on narrow ones. Keeping this math
 * outside the renderer makes the fit behavior deterministic and testable.
 */
export function calculateViewFit(
  radius: number,
  fovDegrees: number,
  aspect = 1,
  padding = 1.2,
): ViewFit {
  const safeRadius = Number.isFinite(radius) && radius > 0 ? radius : 1;
  const safeFov = THREE.MathUtils.clamp(Number.isFinite(fovDegrees) ? fovDegrees : 38, 1, 179);
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const safePadding = Number.isFinite(padding) && padding > 1 ? padding : 1.2;
  const verticalFov = THREE.MathUtils.degToRad(safeFov);
  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * safeAspect);
  const limitingFov = Math.min(verticalFov, horizontalFov);
  const distance = Math.max(safeRadius / Math.sin(limitingFov / 2) * safePadding, safeRadius * 2);

  return {
    distance,
    minDistance: Math.max(safeRadius * 0.12, 0.001),
    maxDistance: Math.max(safeRadius * 12, distance * 2.75, 0.25),
    near: Math.max(safeRadius * 0.0015, 0.001),
    far: Math.max(safeRadius * 32, distance * 4, 10),
  };
}

function zoomDistance(distance: number, factor: number | undefined, fallback: number): number {
  if (factor === undefined) return fallback;
  if (!Number.isFinite(factor) || factor <= 0) throw new TypeError("Somakine zoom distance factors must be positive finite numbers");
  return distance * factor;
}

export function normalizeViewVector(
  value: readonly [number, number, number] | undefined,
  fallback: readonly [number, number, number],
): readonly [number, number, number] {
  const vector = new THREE.Vector3(...(value ?? fallback));
  if (![vector.x, vector.y, vector.z].every(Number.isFinite) || vector.lengthSq() === 0) {
    vector.set(...fallback);
  }
  if (![vector.x, vector.y, vector.z].every(Number.isFinite) || vector.lengthSq() === 0) {
    throw new TypeError("Somakine view vectors must contain a finite non-zero direction");
  }
  return vector.normalize().toArray() as [number, number, number];
}

/**
 * Reduce a collection of instance sides to a single structure side.
 *
 * A `bilateral` side, or both `left` and `right` together, collapse to
 * `"bilateral"`; a lone `left` or `right` is preserved; anything else (including
 * an empty collection or only `none`) resolves to `"none"`. Used to derive the
 * `side` of a {@link ViewerSelection} from the sides of the meshes it covers.
 */
export function combineStructureSides(sides: Iterable<StructureSide>): StructureSide {
  const distinct = sides instanceof Set ? sides : new Set(sides);
  if (distinct.has("bilateral")) return "bilateral";
  const left = distinct.has("left");
  const right = distinct.has("right");
  if (left && right) return "bilateral";
  if (left) return "left";
  if (right) return "right";
  return "none";
}

/**
 * Report whether an instance side matches a requested lateral side.
 *
 * A `"bilateral"` instance (one mesh spanning both sides) matches either
 * `"left"` or `"right"`, since addressing one side still includes it.
 */
export function matchesSide(value: unknown, side: LateralSide): boolean {
  return value === side || value === "bilateral";
}

/**
 * Hide the non-matching side of a group's instances, but only when the group
 * actually has a matching-side instance — so a non-lateral structure (whose
 * instances are all `"none"`) stays fully visible instead of disappearing.
 */
export function applySideVisibility(group: THREE.Group, side: LateralSide): void {
  if (!group.children.some((child) => matchesSide(child.userData.somakineSide, side))) return;
  for (const child of group.children) {
    if (!matchesSide(child.userData.somakineSide, side)) child.visible = false;
  }
}

/**
 * Resolve the renderable objects a structure-level operation should act on.
 *
 * With no `side`, this is the structure's whole group (or, for `context` mode,
 * its context structures' groups). With a `side`, it narrows to the per-instance
 * child subtrees whose stamped `somakineSide` matches. When the requested side
 * has no matching instance (a `variable`/`none`/midline structure, or a paired
 * structure missing that side), it falls back to the whole structure so the
 * operation still addresses what exists and the emitted `side` reports reality.
 */
export function structureHighlightObjects(
  groups: ReadonlyMap<StructureId, THREE.Group>,
  id: StructureId,
  representation: import("@somakine/core").Representation,
  side: LateralSide | undefined,
): THREE.Object3D[] {
  const baseGroups = representation.mode === "context"
    ? representation.contextStructureIds.map((contextId) => groups.get(contextId)).filter(isGroup)
    : [groups.get(id)].filter(isGroup);
  if (side === undefined) return baseGroups;
  const filtered: THREE.Object3D[] = [];
  for (const group of baseGroups) {
    for (const child of group.children) {
      if (matchesSide(child.userData.somakineSide, side)) filtered.push(child);
    }
  }
  return filtered.length > 0 ? filtered : baseGroups;
}

function isObjectVisible(object: THREE.Object3D): boolean {
  let node: THREE.Object3D | null = object;
  while (node) {
    if (node.visible === false) return false;
    node = node.parent;
  }
  return true;
}

/**
 * Pick the nearest raycast hit that belongs to a visible structure.
 *
 * Three.js `Raycaster` ignores `Object3D.visible`, so without filtering a hit on
 * a structure hidden by `setLayer`/`setVisible`/`focusRegion`/`focusStructure`
 * or `setLayerVisibility` would still be selectable — for example clicking a
 * bone and selecting an overlapped, hidden muscle. Pass a predicate that
 * reports whether a structure's group is currently shown; hits with no
 * `structureId` or a hidden object/
 * ancestor are skipped.
 */
export function pickStructureHit(
  hits: ReadonlyArray<THREE.Intersection>,
  isVisible: (id: StructureId) => boolean,
): { object: THREE.Object3D; structureId: StructureId } | undefined {
  for (const hit of hits) {
    const id = hit.object?.userData?.structureId;
    if (typeof id === "string" && isObjectVisible(hit.object) && isVisible(id as StructureId)) {
      return { object: hit.object, structureId: id as StructureId };
    }
  }
  return undefined;
}

/** A visible raycast hit narrowed to its structure, keeping its distance. */
export interface StructureHit {
  object: THREE.Object3D;
  structureId: StructureId;
  distance: number;
}

/**
 * All visible hits for occlusion-aware picking, deduplicated per
 * structure-and-side and ordered nearest-first (raycast order). Hits on
 * structures hidden by `setLayer`/`setVisible`/`focus*`/`setLayerVisibility` and hits without a
 * structure id or a hidden object/ancestor are skipped; occluded-but-visible
 * structures are kept so a host can cycle through or list what lies beneath
 * overlapping muscles.
 */
export function visibleStructureHits(
  hits: ReadonlyArray<THREE.Intersection>,
  isVisible: (id: StructureId) => boolean,
): StructureHit[] {
  const result: StructureHit[] = [];
  const seen = new Set<string>();
  for (const hit of hits) {
    const id = hit.object?.userData?.structureId as StructureId | undefined;
    if (!isObjectVisible(hit.object) || typeof id !== "string" || !isVisible(id)) continue;
    const side = hit.object.userData.somakineSide as StructureSide | undefined;
    const key = `${id}|${side ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ object: hit.object, structureId: id, distance: hit.distance });
  }
  return result;
}

export async function createSomakine(container: HTMLElement, options: CreateSomakineOptions): Promise<SomakineViewer> {
  if (!(container instanceof HTMLElement)) throw new TypeError("Somakine container must be an HTMLElement");
  if (!options.accessibleLabel.trim()) throw new TypeError("Somakine accessibleLabel is required");
  if (options.signal?.aborted) throw abortError();

  const loading = normalizeViewerLoading(options.loading);
  const catalog = new SomakineCatalog(options.dataset);
  let locale = options.locale ?? "en";
  const internalAbort = new AbortController();
  const canvas = document.createElement("canvas");
  canvas.className = "somakine-canvas";
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", options.accessibleLabel);
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.display = "block";
  canvas.style.touchAction = "none";
  container.append(canvas);

  let disposed = false;
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  } catch (error) {
    canvas.remove();
    emitState("error", "WebGL renderer initialization failed");
    throw error;
  }
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  if (options.background === null) renderer.setClearColor(0x000000, 0);
  else renderer.setClearColor(new THREE.Color(options.background ?? "#0f1717"), 1);

  const scene = new THREE.Scene();
  const model = new THREE.Group();
  model.name = "somakine-model";
  scene.add(model);
  // Use a neutral fill plus a soft camera-facing key so the source geometry
  // keeps its volume without the previous colored rim or back-lighting.
  scene.add(new THREE.AmbientLight(0xffffff, 0.55));

  const initialViewDirection = normalizeViewVector(options.initialViewDirection, [0, 0.2, 1]);
  let initialViewUp = normalizeViewVector(options.initialViewUp, [0, 1, 0]);
  if (Math.abs(new THREE.Vector3(...initialViewDirection).dot(new THREE.Vector3(...initialViewUp))) > 0.999) {
    initialViewUp = normalizeViewVector(undefined, Math.abs(initialViewDirection[1]) < 0.999 ? [0, 1, 0] : [1, 0, 0]);
  }
  const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 100);
  camera.up.fromArray(initialViewUp);
  // Keep the key in camera space: rotating around the model rotates the light
  // with the canvas, so the newly exposed back never becomes an unlit wall.
  scene.add(camera);
  const key = new THREE.DirectionalLight(0xffffff, 2.45);
  const keyTarget = new THREE.Object3D();
  key.position.set(-3, 2, 4);
  keyTarget.position.set(0, 0, -8);
  key.target = keyTarget;
  camera.add(key, keyTarget);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = false;
  controls.enablePan = true;
  controls.rotateSpeed = 0.55;
  controls.zoomSpeed = 0.8;
  controls.panSpeed = 0.45;
  controls.keyPanSpeed = 7;
  // Keep pan movement in the camera's screen plane so vertical and diagonal
  // drags remain useful for packs that use a non-Y-up coordinate system.
  controls.screenSpacePanning = true;
  controls.minPolarAngle = Math.PI * 0.04;
  controls.maxPolarAngle = Math.PI * 0.96;
  let interactionMode: InteractionMode = "rotate";
  applyInteractionMode(controls, interactionMode);
  const initialViewDirectionVector = new THREE.Vector3(...initialViewDirection);
  const groups = new Map<StructureId, THREE.Group>();
  const structureInstances = new Map<StructureId, readonly MeshInstance[]>();
  const structureAssets = new Map<StructureId, readonly Asset[]>();
  const assetStructureIds = new Map<string, Set<StructureId>>();
  const renderableStructureIds: StructureId[] = [];
  const allGltfAssets = new Map<string, GltfAsset>();
  const loadedStructures = new Set<StructureId>();
  const structureLoads = new Map<StructureId, Promise<void>>();
  const sourceScenes = new Map<string, Promise<THREE.Object3D>>();
  const assetQueue = new AssetLoadQueue({ concurrency: loading.concurrency });
  const completedAssetIds = new Set<string>();
  const basePositions = new WeakMap<THREE.Object3D, THREE.Vector3>();
  const structureOffsets = new Map<string, THREE.Vector3>();
  const explodeObjectOffsets = new Map<THREE.Object3D, THREE.Vector3>();
  const contextStructuresByDirect = new Map<StructureId, StructureId[]>();
  const layerStyles = new Map<StructureType, StructureStyle | null>();
  // The semantic set is the result of setVisible/setLayer/focus/showBody/reset.
  // Layer visibility is an independent effective-visibility override so a
  // hidden layer can be restored without showing structures outside that set.
  const semanticVisibleIds = new Set<StructureId>();
  // Immutable reset baseline captured from initialVisibleStructureIds after
  // the catalog's renderable groups are known. Later asset loads never widen it.
  const initialSemanticVisibleIds = new Set<StructureId>();
  const hiddenLayerTypes = new Set<StructureType>();
  const structureStyles = new Map<StructureId, {
    whole?: StructureStyle | null;
    sides: Map<LateralSide, StructureStyle | null>;
  }>();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let initialView: ViewSnapshot | null = null;
  let selectedTargets: HighlightTarget[] = [];
  let pointerDown: { x: number; y: number } | null = null;
  let pointerDragged = false;
  let dragSession: StructureDragSession | null = null;
  let explodeAmount = 0;
  let explodeTypes: ReadonlySet<StructureType> | null = null;
  let explosionPlanDirty = true;
  let operationRevision = 0;

  for (const structure of catalog.structures()) {
    const representation = catalog.representation(structure.id);
    if (representation?.mode !== "context") continue;
    for (const directId of representation.contextStructureIds) {
      const contexts = contextStructuresByDirect.get(directId) ?? [];
      contexts.push(structure.id);
      contextStructuresByDirect.set(directId, contexts);
    }
  }

  const onExternalAbort = () => internalAbort.abort(options.signal?.reason);
  const onInternalAbort = () => assetQueue.close(abortError());
  internalAbort.signal.addEventListener("abort", onInternalAbort, { once: true });
  options.signal?.addEventListener("abort", onExternalAbort, { once: true });
  const onControlsChange = () => render();
  controls.addEventListener("change", onControlsChange);
  const resizeObserver = new ResizeObserver(() => render());
  resizeObserver.observe(container);
  const onPointerDown = (event: PointerEvent) => {
    pointerDown = { x: event.clientX, y: event.clientY };
    pointerDragged = false;
    if (interactionMode !== "move" || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const picked = pickVisibleHits(event.clientX, event.clientY)[0];
    if (!picked) return;
    const target = createDragSession(picked, event);
    if (!target) return;
    selectPickedObject(picked.object, picked.structureId, false);
    dragSession = target;
    controls.enabled = false;
    event.preventDefault();
    canvas.setPointerCapture?.(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent) => {
    if (dragSession?.pointerId === event.pointerId) {
      const point = pointerPlaneIntersection(event.clientX, event.clientY, dragSession.plane);
      if (!point) return;
      if (Math.hypot(event.clientX - (pointerDown?.x ?? event.clientX), event.clientY - (pointerDown?.y ?? event.clientY)) > 5) {
        pointerDragged = true;
        dragSession.moved = true;
        const start = dragSession.parent.worldToLocal(dragSession.startPoint.clone());
        const current = dragSession.parent.worldToLocal(point);
        const nextOffset = dragSession.startOffset.clone().add(current.sub(start));
        setStructureOffsetVector(dragSession.structureId, nextOffset, dragSession.side, true);
      }
      event.preventDefault();
      return;
    }
    if (pointerDown && Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y) > 5) pointerDragged = true;
  };
  const onPointerEnd = (event: PointerEvent) => {
    if (dragSession?.pointerId === event.pointerId) {
      controls.enabled = true;
      if (canvas.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      dragSession = null;
      event.preventDefault();
    }
    pointerDown = null;
  };
  const onContextMenu = (event: MouseEvent) => event.preventDefault();
  const onClick = (event: MouseEvent) => {
    if (pointerDragged) { pointerDragged = false; return }
    const picked = pickVisibleHits(event.clientX, event.clientY)[0];
    if (picked) selectPickedObject(picked.object, picked.structureId, event.ctrlKey || event.metaKey);
  };
  canvas.addEventListener("pointerdown", onPointerDown, true);
  canvas.addEventListener("pointermove", onPointerMove, true);
  canvas.addEventListener("pointerup", onPointerEnd, true);
  canvas.addEventListener("pointercancel", onPointerEnd, true);
  canvas.addEventListener("contextmenu", onContextMenu);
  canvas.addEventListener("click", onClick);

  emitState("loading", "Loading anatomy");
  try {
    for (const structure of catalog.structures()) {
      const representation = catalog.representation(structure.id)!;
      if (representation.mode !== "direct" && representation.mode !== "compound") continue;
      const group = new THREE.Group();
      group.name = structure.id;
      group.userData.structureId = structure.id;
      basePositions.set(group, group.position.clone());
      groups.set(structure.id, group);
      model.add(group);
      renderableStructureIds.push(structure.id);
      const instances = catalog.instancesFor(structure.id);
      structureInstances.set(structure.id, instances);
      const assets: Asset[] = [];
      for (const instance of instances) {
        const asset = catalog.asset(instance.assetId);
        if (!asset) throw new Error(`Missing asset ${instance.assetId}`);
        assets.push(asset);
        if (asset.kind === "gltf") {
          allGltfAssets.set(asset.id, asset);
          const users = assetStructureIds.get(asset.id) ?? new Set<StructureId>();
          users.add(structure.id);
          assetStructureIds.set(asset.id, users);
        }
      }
      structureAssets.set(structure.id, assets);
    }

    const initialVisible = options.initialVisibleStructureIds ? new Set(options.initialVisibleStructureIds) : null;
    const initialRenderableIds = initialVisible
      ? renderableStructureIds.filter((id) => initialVisible.has(id))
      : renderableStructureIds;
    for (const id of initialRenderableIds) initialSemanticVisibleIds.add(id);
    setSemanticVisibleIds(initialSemanticVisibleIds);
    const initialLoadIds = loading.mode === "visible" && initialVisible
      ? initialRenderableIds
      : renderableStructureIds;
    await preloadStructureIds(initialLoadIds, 0);
    if (internalAbort.signal.aborted) throw abortError();
    restoreInstanceVisibility();
    clearHighlight();
    const visible = visibleGroups();
    if (visible.length > 0) frameObjects(visible, false);
    initialView = snapshotView();
    emitState(visible.length > 0 ? "ready" : "empty", visible.length > 0 ? "Anatomy ready" : "No visible geometry");
    render();
  } catch (error) {
    const wasAborted = internalAbort.signal.aborted || (error instanceof DOMException && error.name === "AbortError");
    dispose();
    if (wasAborted) throw abortError();
    throw error;
  }

  return {
    canvas,
    setLocale,
    setInteractionMode,
    setLayer,
    setLayerVisibility,
    selectStructure,
    selectStructures,
    focusStructure,
    focusRegion,
    setVisible,
    preloadStructures,
    setExplode,
    setStructureOffset,
    resetStructureOffsets,
    setStructureStyle,
    setLayerStyle,
    setViewYaw,
    pickAt,
    showBody,
    resetView,
    reset,
    dispose,
  };

  function setLocale(nextLocale: string): void {
    ensureActive();
    if (!nextLocale.trim()) throw new TypeError("Somakine locale must be non-empty");
    locale = nextLocale;
  }

  function setInteractionMode(nextMode: InteractionMode): void {
    ensureActive();
    if (nextMode !== "rotate" && nextMode !== "pan" && nextMode !== "move") throw new TypeError("Somakine interaction mode must be rotate, pan, or move");
    interactionMode = nextMode;
    applyInteractionMode(controls, interactionMode);
    render();
  }

  function setViewYaw(radians: number): void {
    ensureActive();
    if (!Number.isFinite(radians)) throw new TypeError("Somakine view yaw must be finite");
    if (!initialView) return;

    const baseOffset = initialView.position.clone().sub(initialView.target);
    const distance = camera.position.distanceTo(controls.target) || baseOffset.length();
    const axis = camera.up.clone().normalize();
    const direction = baseOffset
      .normalize()
      .applyAxisAngle(axis, THREE.MathUtils.clamp(radians, -Math.PI / 2, Math.PI / 2));
    camera.position.copy(controls.target).add(direction.multiplyScalar(distance));
    controls.update();
    render();
  }

  function loadGltf(asset: GltfAsset, priority = 0): Promise<THREE.Object3D> {
    const existing = sourceScenes.get(asset.id);
    if (existing) return existing;
    reportAssetProgress(asset, "queued");
    const pending = assetQueue.enqueue(asset.id, async () => {
      try {
        reportAssetProgress(asset, "fetching");
        const resolver = options.assetResolver ?? defaultAssetResolver;
        const bytes = await resolver(asset, internalAbort.signal);
        if (internalAbort.signal.aborted) throw abortError();
        await verifyAssetBytes(asset, bytes);
        if (asset.mediaType !== "model/gltf-binary") throw new Error("Default Somakine viewer accepts self-contained binary GLB assets only");
        assertSelfContainedGlb(bytes);
        reportAssetProgress(asset, "decoding");
        const gltf = await new GLTFLoader().parseAsync(bytes, "");
        if (internalAbort.signal.aborted) throw abortError();
        completedAssetIds.add(asset.id);
        reportAssetProgress(asset, "ready");
        return gltf.scene;
      } catch (error) {
        reportAssetProgress(asset, "error", error);
        throw error;
      }
    }, priority);
    sourceScenes.set(asset.id, pending);
    pending.catch(() => {
      if (sourceScenes.get(asset.id) === pending) sourceScenes.delete(asset.id);
    });
    return pending;
  }

  async function loadStructure(id: StructureId, priority = 0): Promise<void> {
    if (loadedStructures.has(id)) return;
    const existing = structureLoads.get(id);
    if (existing) return existing;
    const pending = (async () => {
      const assets = structureAssets.get(id) ?? [];
      const gltfAssets = assets.filter((asset): asset is GltfAsset => asset.kind === "gltf");
      await Promise.all(gltfAssets.map((asset) => loadGltf(asset, priority)));
      const group = groups.get(id);
      if (!group || loadedStructures.has(id)) return;
      for (const instance of structureInstances.get(id) ?? []) {
        const asset = catalog.asset(instance.assetId);
        if (!asset) throw new Error(`Missing asset ${instance.assetId}`);
        let object: THREE.Object3D;
        if (asset.kind === "primitive") object = createPrimitiveObject(asset);
        else if (instance.selector.kind === "node-name") {
          const source = await loadGltf(asset, priority);
          const selected = findGltfNode(source, instance.selector.value ?? "");
          if (!selected) throw new Error(`Missing glTF node ${instance.selector.value ?? ""}`);
          object = cloneRenderable(selected);
        } else object = cloneRenderable(await loadGltf(asset, priority));
        applyTransform(object, instance.transform);
        basePositions.set(object, object.position.clone());
        markStructure(object, id, instance.laterality);
        group.add(object);
      }
      explosionPlanDirty = true;
      applyStoredStyles(id);
      applyTransformsForStructure(id);
      loadedStructures.add(id);
      releaseUnusedSourceScenes(id);
    })().catch((error) => {
      structureLoads.delete(id);
      throw error;
    });
    structureLoads.set(id, pending);
    return pending;
  }

  async function preloadStructureIds(ids: readonly StructureId[], priority: number): Promise<void> {
    const renderableIds = expandRenderableStructureIds(ids);
    await Promise.all(renderableIds.map((id) => loadStructure(id, priority)));
    if (internalAbort.signal.aborted) throw abortError();
  }

  function preloadStructures(ids: readonly StructureId[]): Promise<void> {
    ensureActive();
    return preloadStructureIds(ids, 5).then(() => {
      if (disposed) return;
      if (explodeAmount > 0 && explosionPlanDirty) applyExplodeToVisible();
      render();
    });
  }

  function setExplode(amount: number, options?: ExplodeOptions): void {
    ensureActive();
    if (!Number.isFinite(amount) || amount < 0 || amount > 1) {
      throw new TypeError("Somakine explode amount must be a finite number between 0 and 1");
    }
    const nextTypes = options?.types === undefined ? null : new Set(options.types);
    if (!sameExplodeTypes(explodeTypes, nextTypes)) explosionPlanDirty = true;
    explodeTypes = nextTypes;
    explodeAmount = amount;
    if (explodeAmount > 0 && explosionPlanDirty) applyExplodeToVisible();
    else for (const id of renderableStructureIds) applyTransformsForStructure(id);
    render();
  }

  function setStructureOffset(id: StructureId, offset: StructureOffset, options?: StructureOffsetOptions): void {
    ensureActive();
    const vector = normalizeStructureOffset(offset);
    setStructureOffsetVector(id, vector, options?.side, true);
  }

  function resetStructureOffsets(ids?: readonly StructureId[]): void {
    ensureActive();
    if (ids === undefined) structureOffsets.clear();
    else {
      const requested = new Set(ids);
      for (const key of structureOffsets.keys()) {
        const separator = key.indexOf("|");
        if (separator >= 0 && requested.has(key.slice(0, separator) as StructureId)) structureOffsets.delete(key);
      }
    }
    const targetIds = ids === undefined ? renderableStructureIds : ids;
    for (const id of targetIds) applyTransformsForStructure(id);
    render();
  }

  function setStructureOffsetVector(id: StructureId, offset: THREE.Vector3, side: LateralSide | undefined, notify: boolean): void {
    const representation = catalog.representation(id);
    if (!representation) return;
    const resolvedSide = resolveOffsetSide(id, side);
    const key = structureOffsetKey(id, resolvedSide);
    if (offset.lengthSq() === 0) structureOffsets.delete(key);
    else structureOffsets.set(key, offset.clone());
    applyTransformsForStructure(id);
    if (notify) {
      options.onStructureTransformChange?.({
        structureId: id,
        side: transformSide(id, resolvedSide),
        offset: [offset.x, offset.y, offset.z],
      });
    }
    render();
  }

  function resolveOffsetSide(id: StructureId, side: LateralSide | undefined): LateralSide | undefined {
    if (side === undefined) return undefined;
    const representation = catalog.representation(id);
    const instanceStructureIds = representation?.mode === "context" ? representation.contextStructureIds : [id];
    return instanceStructureIds.some((structureId) => catalog.instancesFor(structureId)
      .some((instance) => instance.laterality === side)) ? side : undefined;
  }

  function applyTransformsForStructure(id: StructureId): void {
    const representation = catalog.representation(id);
    if (!representation) return;
    const targets = new Map<THREE.Object3D, string>();
    for (const object of structureHighlightObjects(groups, id, representation, undefined)) {
      targets.set(object, structureOffsetKey(id, undefined));
    }
    for (const side of ["left", "right"] as const) {
      for (const object of structureHighlightObjects(groups, id, representation, side)) {
        // A bilateral or non-lateral instance cannot be separated into one
        // side; keep its whole-structure transform instead of applying both
        // side offsets to the same object.
        if (targets.has(object) || object.userData.somakineSide === "bilateral") continue;
        targets.set(object, structureOffsetKey(id, side));
      }
    }
    for (const [object, key] of targets) applyObjectOffset(object, key);
    const group = groups.get(id);
    if (!group) return;
    for (const child of group.children) {
      if (targets.has(child)) continue;
      const base = basePositions.get(child);
      if (!base) continue;
      child.position.copy(base);
      const explodeOffset = explodeObjectOffsets.get(child);
      if (explodeOffset && explodeAmount > 0) child.position.addScaledVector(explodeOffset, explodeStrength());
    }
  }

  function applyObjectOffset(object: THREE.Object3D, key: string): void {
    const base = basePositions.get(object);
    if (!base) return;
    const separator = key.lastIndexOf("|");
    const addressedId = key.slice(0, separator) as StructureId;
    const addressedSide = key.slice(separator + 1);
    const side = addressedSide === "left" || addressedSide === "right" ? addressedSide : undefined;
    const ownerId = owningStructureId(object);
    const offset = new THREE.Vector3();

    addStoredOffset(offset, addressedId, side);
    const explodeOffset = explodeObjectOffsets.get(object);
    if (explodeOffset && explodeAmount > 0) offset.addScaledVector(explodeOffset, explodeStrength());
    if (ownerId && ownerId !== addressedId) {
      // A context operation addresses the direct group that owns its geometry.
      // Combine both semantic addresses so the result does not depend on
      // which one was loaded or transformed last.
      addStoredOffset(offset, ownerId, side);
    }
    if (ownerId) {
      // Whole offsets live on the owning group; side offsets live on the
      // matching child. This prevents a context-wide offset from being added
      // twice through every child while still preserving side-specific moves.
      for (const contextId of contextStructuresByDirect.get(ownerId) ?? []) {
        if (contextId !== addressedId) addStoredOffset(offset, contextId, side);
      }
    }
    object.position.copy(base);
    object.position.add(offset);
  }

  function addStoredOffset(target: THREE.Vector3, id: StructureId, side: LateralSide | undefined): void {
    const offset = structureOffsets.get(structureOffsetKey(id, side));
    if (offset) target.add(offset);
  }

  function owningStructureId(object: THREE.Object3D): StructureId | undefined {
    let current: THREE.Object3D | null = object;
    while (current && current.parent !== model) current = current.parent;
    if (!current) return undefined;
    const id = current.name as StructureId;
    return groups.get(id) === current ? id : undefined;
  }

  function applyExplodeToVisible(): void {
    explodeObjectOffsets.clear();
    for (const id of renderableStructureIds) applyTransformsForStructure(id);
    if (explodeAmount === 0) {
      explosionPlanDirty = true;
      return;
    }
    model.updateMatrixWorld(true);
    const visible = visibleGroups();
    if (visible.length === 0) return;
    const bounds = new THREE.Box3();
    const targetInputs: Array<Omit<ExplosionTarget, "lateralSign"> & {
      object: THREE.Object3D;
      center: THREE.Vector3;
    }> = [];
    for (const group of visible) {
      const id = group.name as StructureId;
      const structure = catalog.structure(id);
      if (!structure) continue;
      for (let index = 0; index < group.children.length; index += 1) {
        const object = group.children[index]!;
        if (!isObjectVisible(object)) continue;
        const targetBounds = new THREE.Box3().setFromObject(object);
        if (targetBounds.isEmpty()) continue;
        const targetCenter = targetBounds.getCenter(new THREE.Vector3());
        bounds.union(targetBounds);
        targetInputs.push({
          key: `${id}|${object.userData.somakineSide ?? "none"}|${index}`,
          object,
          bounds: targetBounds,
          center: targetCenter,
          regionId: structure.regionIds[0] ?? id,
          movable: explodeTypes === null || explodeTypes.has(structure.type),
        });
      }
    }
    if (bounds.isEmpty()) return;
    const center = bounds.getCenter(new THREE.Vector3());
    const bodyRadius = Math.max(bounds.getBoundingSphere(new THREE.Sphere()).radius, 0.01);
    const targets: Array<ExplosionTarget & { object: THREE.Object3D }> = targetInputs.map((target) => ({
      key: target.key,
      object: target.object,
      bounds: target.bounds,
      regionId: target.regionId,
      movable: target.movable !== false,
      lateralSign: target.center.x < center.x - bodyRadius * 0.04
        ? -1
        : target.center.x > center.x + bodyRadius * 0.04 ? 1 : 0,
    }));

    const plan = buildExplosionPlan(targets);
    for (const target of targets) {
      const offset = plan.offsets.get(target.key);
      if (offset) explodeObjectOffsets.set(target.object, offset);
    }
    explosionPlanDirty = false;

    for (const group of visible) applyTransformsForStructure(group.name as StructureId);
  }

  function explodeStrength(): number {
    // Ease out so useful separation appears before the end of the slider while
    // preserving fine control near the authored arrangement.
    return explodeAmount * (2 - explodeAmount);
  }

  function sameExplodeTypes(
    previous: ReadonlySet<StructureType> | null,
    next: ReadonlySet<StructureType> | null,
  ): boolean {
    if (previous === next) return true;
    if (previous === null || next === null || previous.size !== next.size) return false;
    for (const type of previous) if (!next.has(type)) return false;
    return true;
  }

  function structureOffsetKey(id: StructureId, side: LateralSide | undefined): string {
    return `${id}|${side ?? "whole"}`;
  }

  function transformSide(id: StructureId, side: LateralSide | undefined): StructureSide {
    if (side) return side;
    const structure = catalog.structure(id);
    if (structure?.laterality === "paired" || structure?.laterality === "variable") return "bilateral";
    return "none";
  }

  function releaseUnusedSourceScenes(structureId: StructureId): void {
    for (const asset of structureAssets.get(structureId) ?? []) {
      if (asset.kind !== "gltf") continue;
      const users = assetStructureIds.get(asset.id);
      if (!users || ![...users].every((id) => loadedStructures.has(id))) continue;
      const source = sourceScenes.get(asset.id);
      if (!source) continue;
      sourceScenes.delete(asset.id);
      source.then(disposeObject3D).catch(() => undefined);
    }
  }

  function expandRenderableStructureIds(ids: readonly StructureId[]): StructureId[] {
    const expanded = new Set<StructureId>();
    for (const id of ids) {
      const representation = catalog.representation(id);
      if (!representation) continue;
      if ((representation.mode === "direct" || representation.mode === "compound") && groups.has(id)) {
        expanded.add(id);
      } else if (representation.mode === "context") {
        for (const contextId of representation.contextStructureIds) if (groups.has(contextId)) expanded.add(contextId);
      }
    }
    return [...expanded];
  }

  function runAfterStructures(
    ids: readonly StructureId[],
    revision: number,
    message: string,
    onReady: () => void,
  ): void {
    const renderableIds = expandRenderableStructureIds(ids);
    const missing = renderableIds.filter((id) => !loadedStructures.has(id));
    if (missing.length === 0) {
      onReady();
      return;
    }
    emitState("loading", `${message} · loading ${missing.length} structure group${missing.length === 1 ? "" : "s"}`);
    render();
    void preloadStructureIds(renderableIds, 10).then(() => {
      if (!disposed && revision === operationRevision) onReady();
    }).catch((error: unknown) => {
      if (disposed || internalAbort.signal.aborted || revision !== operationRevision) return;
      emitState("error", loadingErrorMessage(error));
      render();
    });
  }

  function setLayer(type: StructureType | null): void {
    ensureActive();
    const revision = ++operationRevision;
    restoreInstanceVisibility();
    clearHighlight();
    const ids = type === null ? renderableStructureIds : renderableStructureIds.filter((id) => catalog.structure(id)?.type === type);
    setSemanticVisibleIds(ids);
    runAfterStructures(ids, revision, type ? `Loading ${type} layer` : "Loading anatomy", () => applyLayerState(type));
  }

  function applyLayerState(type: StructureType | null): void {
    restoreInstanceVisibility();
    applyEffectiveVisibility();
    if (explodeAmount > 0) applyExplodeToVisible();
    const visible = visibleGroups();
    if (visible.length > 0) {
      frameObjects(visible, true);
      emitState("ready", type ? `${type} layer` : "All layers");
    } else emitState("empty", type ? `No direct ${type} geometry` : "No visible geometry");
    render();
  }

  function selectStructure(id: StructureId, selectionOptions?: StructureSelectionOptions): void {
    selectStructures([id], selectionOptions);
  }

  function selectStructures(entries: readonly StructureSelectionEntry[], selectionOptions?: StructureSelectionOptions): void {
    ensureActive();
    const revision = ++operationRevision;
    clearHighlight();
    const ids = entries.map((entry) => typeof entry === "string" ? entry : entry.id);
    runAfterStructures(ids, revision, "Loading selected structures", () => selectStructuresLoaded(entries, selectionOptions));
  }

  function selectStructuresLoaded(entries: readonly StructureSelectionEntry[], selectionOptions?: StructureSelectionOptions): void {
    const defaultSide = selectionOptions?.side;
    const targetSet = new Map<THREE.Object3D, HighlightTarget>();
    const selections: ViewerSelection[] = [];
    const seen = new Set<string>();
    for (const entry of entries) {
      const id = typeof entry === "string" ? entry : entry.id;
      const side = (typeof entry === "string" ? undefined : entry.side) ?? defaultSide;
      const key = `${id}|${side ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const structure = catalog.structure(id);
      const representation = catalog.representation(id);
      if (!structure || !representation) continue;
      const objects = structureHighlightObjects(groups, id, representation, side);
      for (const object of objects) targetSet.set(object, { object, structureId: targetStructureId(object, id) });
      selections.push(selectionRecord(structure, representation, combineStructureSides(sidesOfObjects(objects))));
    }
    const targets = [...targetSet.values()];
    for (const target of targets) setHighlightedTarget(target, true);
    selectedTargets = targets;
    if (selections.length === 1) {
      const [selection] = selections;
      if (selection) options.onSelection?.(selection);
    }
    options.onSelectionGroup?.(selections);
    const message = selections.length === 0
      ? "No structures selected"
      : selections.length === 1 && selections[0]
        ? `${selections[0].label} · ${selections[0].coverage}`
        : `${selections.length} structures selected`;
    emitState(targets.length > 0 ? "selected" : "empty", message);
    render();
  }

  function selectPickedObject(object: THREE.Object3D, id: StructureId, additive: boolean): void {
    ensureActive();
    operationRevision += 1;
    const structure = catalog.structure(id);
    const representation = catalog.representation(id);
    if (!structure || !representation) return;
    const target: HighlightTarget = { object, structureId: id };
    const existingIndex = selectedTargets.findIndex((entry) => entry.object === object);
    if (!additive) {
      clearHighlight();
      selectedTargets = [target];
      setHighlightedTarget(target, true);
    } else if (existingIndex >= 0) {
      const [removed] = selectedTargets.splice(existingIndex, 1);
      if (removed) setHighlightedTarget(removed, false);
    } else {
      selectedTargets = [...selectedTargets, target];
      setHighlightedTarget(target, true);
    }
    const selections = selectionsFromTargets(selectedTargets);
    if (selections.length === 1) {
      const [selection] = selections;
      if (selection) options.onSelection?.(selection);
    }
    options.onSelectionGroup?.(selections);
    const message = selections.length === 0
      ? "No structures selected"
      : selections.length === 1 && selections[0]
        ? `${selections[0].label} · ${selections[0].coverage}`
        : `${selections.length} structures selected`;
    emitState(selectedTargets.length > 0 ? "selected" : "empty", message);
    render();
  }

  function pickAt(clientX: number, clientY: number): readonly StructurePick[] {
    ensureActive();
    const picks: StructurePick[] = [];
    for (const hit of pickVisibleHits(clientX, clientY)) {
      const structure = catalog.structure(hit.structureId);
      const representation = catalog.representation(hit.structureId);
      if (!structure || !representation) continue;
      picks.push({
        structure,
        label: catalog.label(structure.id, locale),
        coverage: representation.mode,
        side: combineStructureSides(sidesOfObjects([hit.object])),
        distance: hit.distance,
      });
    }
    return picks;
  }

  function pickVisibleHits(clientX: number, clientY: number): StructureHit[] {
    if (!setPointerRay(clientX, clientY)) return [];
    return visibleStructureHits(raycaster.intersectObject(model, true), (id) => groups.get(id)?.visible === true);
  }

  function setPointerRay(clientX: number, clientY: number): boolean {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    return true;
  }

  function createDragSession(picked: StructureHit, event: PointerEvent): StructureDragSession | null {
    const representation = catalog.representation(picked.structureId);
    if (!representation) return null;
    const wholeTargets = structureHighlightObjects(groups, picked.structureId, representation, undefined);
    const pickedSide = picked.object.userData.somakineSide as StructureSide | undefined;
    const requestedSide = pickedSide === "left" || pickedSide === "right" ? pickedSide : undefined;
    const sideTargets = requestedSide === undefined
      ? wholeTargets
      : structureHighlightObjects(groups, picked.structureId, representation, requestedSide);
    const targets = sideTargets.length > 0 ? sideTargets : wholeTargets;
    if (targets.length === 0) return null;
    const side = requestedSide !== undefined && sideTargets.some((target) => !wholeTargets.includes(target))
      ? requestedSide
      : undefined;
    const bounds = new THREE.Box3();
    for (const target of targets) bounds.expandByObject(target);
    if (bounds.isEmpty()) return null;
    const center = bounds.getCenter(new THREE.Vector3());
    const normal = camera.getWorldDirection(new THREE.Vector3());
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, center);
    const startPoint = pointerPlaneIntersection(event.clientX, event.clientY, plane);
    if (!startPoint) return null;
    const parent = targets[0]?.parent ?? model;
    return {
      pointerId: event.pointerId,
      structureId: picked.structureId,
      ...(side === undefined ? {} : { side }),
      targets,
      parent,
      plane,
      startPoint,
      startOffset: structureOffsets.get(structureOffsetKey(picked.structureId, side))?.clone() ?? new THREE.Vector3(),
      moved: false,
    };
  }

  function pointerPlaneIntersection(clientX: number, clientY: number, plane: THREE.Plane): THREE.Vector3 | null {
    if (!setPointerRay(clientX, clientY)) return null;
    return raycaster.ray.intersectPlane(plane, new THREE.Vector3());
  }

  function focusStructure(id: StructureId, selectionOptions?: StructureSelectionOptions): void {
    ensureActive();
    const structure = catalog.structure(id);
    const representation = catalog.representation(id);
    if (!structure || !representation) return;
    const revision = ++operationRevision;
    const side = selectionOptions?.side;
    clearHighlight();
    restoreInstanceVisibility();
    const wanted = new Set(expandRenderableStructureIds([id]));
    setSemanticVisibleIds(wanted);
    runAfterStructures([id], revision, `Loading ${catalog.label(id, locale)}`, () => applyFocusStructure(id, representation, side));
  }

  function applyFocusStructure(
    id: StructureId,
    representation: import("@somakine/core").Representation,
    side: LateralSide | undefined,
  ): void {
    restoreInstanceVisibility();
    const targets = structureHighlightObjects(groups, id, representation, side);
    const visibleGroupIds = new Set<StructureId>();
    for (const object of targets) visibleGroupIds.add(targetStructureId(object, id));
    setSemanticVisibleIds(visibleGroupIds);
    if (side !== undefined) {
      for (const groupId of visibleGroupIds) {
        const group = groups.get(groupId);
        if (group) applySideVisibility(group, side);
      }
    }
    if (explodeAmount > 0) applyExplodeToVisible();
    for (const object of targets) setHighlighted(object, true);
    selectedTargets = targets.map((object) => ({ object, structureId: targetStructureId(object, id) }));
    const frameTargets = targets.filter(isObjectVisible);
    if (frameTargets.length > 0) frameObjects(frameTargets, true);
    announceSelection(catalog.structure(id)!, representation, targets);
  }

  function focusRegion(id: RegionId): void {
    ensureActive();
    const revision = ++operationRevision;
    restoreInstanceVisibility();
    clearHighlight();
    const regionStructures = new Set(catalog.structures({ regionId: id }).map((structure) => structure.id));
    const requested = renderableStructureIds.filter((structureId) => regionStructures.has(structureId));
    setSemanticVisibleIds(requested);
    runAfterStructures(requested, revision, `Loading ${catalog.label(id, locale)}`, () => applyFocusRegion(id, regionStructures));
  }

  function applyFocusRegion(id: RegionId, regionStructures: ReadonlySet<StructureId>): void {
    restoreInstanceVisibility();
    setSemanticVisibleIds(renderableStructureIds.filter((structureId) => regionStructures.has(structureId)));
    if (explodeAmount > 0) applyExplodeToVisible();
    const visible = visibleGroups();
    if (visible.length > 0) { frameObjects(visible, true); emitState("ready", catalog.label(id, locale)) }
    else emitState("empty", `${catalog.label(id, locale)} has no direct geometry`);
    render();
  }

  function setVisible(ids: readonly StructureId[], options?: StructureSelectionOptions): void {
    ensureActive();
    const revision = ++operationRevision;
    restoreInstanceVisibility();
    clearHighlight();
    const wanted = new Set(ids);
    const side = options?.side;
    const requested = renderableStructureIds.filter((id) => wanted.has(id));
    setSemanticVisibleIds(requested);
    runAfterStructures(requested, revision, "Loading visible structures", () => applyVisibleState(wanted, side));
  }

  function applyVisibleState(wanted: ReadonlySet<StructureId>, side: LateralSide | undefined): void {
    restoreInstanceVisibility();
    setSemanticVisibleIds(renderableStructureIds.filter((id) => wanted.has(id)));
    if (side !== undefined) {
      for (const groupId of semanticVisibleIds) {
        const group = groups.get(groupId);
        if (group) applySideVisibility(group, side);
      }
    }
    if (explodeAmount > 0) applyExplodeToVisible();
    const visible = visibleGroups();
    if (visible.length > 0) {
      // Frame only the still-visible instance children so a side-scoped setVisible
      // bounds the camera to that side (Three.Box3 includes hidden descendants).
      const frameTargets = visible.flatMap((group) => group.children.filter((child) => child.visible));
      frameObjects(frameTargets, true);
      emitState("ready", `${visible.length} visible structure groups`);
    } else emitState("empty", "No visible geometry");
    render();
  }

  function setStructureStyle(id: StructureId, style: StructureStyle | null, selectionOptions?: StructureSelectionOptions): void {
    ensureActive();
    const normalized = style === null ? null : normalizeStructureStyle(style);
    const stored = structureStyles.get(id) ?? { sides: new Map<LateralSide, StructureStyle | null>() };
    if (selectionOptions?.side === undefined) stored.whole = normalized;
    else stored.sides.set(selectionOptions.side, normalized);
    structureStyles.set(id, stored);
    applyStructureStyle(id, normalized, selectionOptions);
    render();
  }

  function setLayerStyle(type: StructureType, style: StructureStyle | null): void {
    ensureActive();
    const normalized = style === null ? null : normalizeStructureStyle(style);
    layerStyles.set(type, normalized);
    for (const id of groups.keys()) {
      if (catalog.structure(id)?.type === type) applyLayerStyle(id, normalized);
    }
    render();
  }

  function setLayerVisibility(type: StructureType, visible: boolean): void {
    ensureActive();
    if (visible) hiddenLayerTypes.delete(type);
    else hiddenLayerTypes.add(type);
    // This deliberately does not call a visibility operation: no loading,
    // camera framing, highlight clearing, explode planning, or offset changes.
    applyEffectiveVisibility();
    render();
  }

  function applyLayerStyle(id: StructureId, style: StructureStyle | null): void {
    const group = groups.get(id);
    if (!group) return;
    if (style === null) delete group.userData.somakineLayerStyle;
    else group.userData.somakineLayerStyle = style;
    setHighlighted(group, false);
    for (const target of selectedTargets) if (target.structureId === id) setHighlightedTarget(target, true);
  }

  function applyStructureStyle(id: StructureId, style: StructureStyle | null, selectionOptions?: StructureSelectionOptions): void {
    const structure = catalog.structure(id);
    const representation = catalog.representation(id);
    if (!structure || !representation) return;
    // No side addresses the whole structure (style stored on the group as the
    // base); a side addresses one instance subtree and overrides the base.
    const targets = structureHighlightObjects(groups, id, representation, selectionOptions?.side);
    for (const object of targets) {
      if (style === null) delete object.userData.somakineStyle;
      else object.userData.somakineStyle = style;
    }
    for (const object of targets) setHighlighted(object, false);
    for (const target of selectedTargets) if (target.structureId === id) setHighlightedTarget(target, true);
  }

  function applyStoredStyles(id: StructureId): void {
    const group = groups.get(id);
    const structure = catalog.structure(id);
    if (!group || !structure) return;
    const layerStyle = layerStyles.get(structure.type);
    if (layerStyle !== undefined) applyLayerStyle(id, layerStyle);
    const stored = structureStyles.get(id);
    if (stored) applyStoredStyleRecord(group, stored);
    // Context representations style their declared context geometry. Apply
    // those deferred overrides when the context group is materialized.
    for (const context of catalog.structures()) {
      const representation = catalog.representation(context.id);
      if (representation?.mode !== "context" || !representation.contextStructureIds.includes(id)) continue;
      const contextStyle = structureStyles.get(context.id);
      if (contextStyle) applyStoredStyleRecord(group, contextStyle);
    }
  }

  function applyStoredStyleRecord(group: THREE.Group, stored: { whole?: StructureStyle | null; sides: Map<LateralSide, StructureStyle | null> }): void {
    if (stored.whole !== undefined) {
      if (stored.whole === null) delete group.userData.somakineStyle;
      else group.userData.somakineStyle = stored.whole;
    }
    for (const [side, style] of stored.sides) {
      const matching = group.children.filter((child) => matchesSide(child.userData.somakineSide, side));
      const targets = matching.length > 0 ? matching : [group];
      for (const target of targets) {
        if (style === null) delete target.userData.somakineStyle;
        else target.userData.somakineStyle = style;
      }
    }
  }

  function runWholeBodyOperation(): void {
    ensureActive();
    const revision = ++operationRevision;
    restoreInstanceVisibility();
    clearHighlight();
    setSemanticVisibleIds(renderableStructureIds);
    runAfterStructures(renderableStructureIds, revision, "Loading whole anatomy", applyWholeBodyState);
  }

  function applyWholeBodyState(): void {
    restoreInstanceVisibility();
    setSemanticVisibleIds(renderableStructureIds);
    if (explodeAmount > 0) applyExplodeToVisible();
    const visible = visibleGroups();
    if (visible.length > 0) frameObjects(visible, true);
    emitState(visible.length > 0 ? "ready" : "empty", visible.length > 0 ? "Anatomy ready" : "No visible geometry");
    render();
  }

  function showBody(): void { runWholeBodyOperation(); }

  function reset(): void {
    ensureActive();
    const revision = ++operationRevision;
    restoreInstanceVisibility();
    clearHighlight();
    resetTransforms(false);
    resetStyles();

    // This is intentionally one atomic semantic replacement: every group not
    // in the immutable initialization baseline becomes hidden, including
    // geometry loaded after creation. The loaded cache itself is untouched.
    restoreInitialVisibilityState(semanticVisibleIds, hiddenLayerTypes, initialSemanticVisibleIds);
    applyEffectiveVisibility();
    const visible = visibleGroups();
    if (initialView) restoreView(initialView);
    else if (visible.length > 0) frameObjects(visible, false, initialViewDirectionVector);

    options.onSelectionGroup?.([]);
    if (disposed || revision !== operationRevision) return;
    emitState(visible.length > 0 ? "ready" : "empty", visible.length > 0 ? "Initial state restored" : "No visible geometry");
    render();
  }

  function resetView(): void {
    ensureActive();
    const revision = ++operationRevision;
    // Keep a host's explode type filter as presentation state. The active
    // amount and cached offsets are reset, so a later setExplode() recomputes
    // the filtered plan from the authored layout.
    resetTransforms(true);
    clearHighlight();
    // Do not call restoreInstanceVisibility here. Side-scoped visibility is a
    // presentation detail of the current semantic set and must survive a
    // camera/transform reset just like layer visibility and styles.
    applyEffectiveVisibility();

    const visible = visibleGroups();
    if (initialView) restoreView(initialView);
    else if (visible.length > 0) frameObjects(visible, false, initialViewDirectionVector);

    // A resetView clear is observable even when the viewer did not have a
    // local target: hosts use the empty group to clear their selection state.
    options.onSelectionGroup?.([]);
    // A host callback may intentionally start a newer operation (for example
    // reconciling an empty selection). In that case its operation owns the
    // resulting state and resetView must not publish a stale ready event.
    if (disposed || revision !== operationRevision) return;
    emitState(visible.length > 0 ? "ready" : "empty", visible.length > 0 ? "View reset" : "No visible geometry");
    render();
  }

  function resetTransforms(preserveExplodeTypes: boolean): void {
    explodeAmount = 0;
    if (!preserveExplodeTypes) explodeTypes = null;
    explodeObjectOffsets.clear();
    structureOffsets.clear();
    // The cached offsets were discarded above. Mark the planner dirty so a
    // later setExplode() recomputes them instead of reusing the empty cache.
    explosionPlanDirty = true;
    for (const id of renderableStructureIds) applyTransformsForStructure(id);
  }

  function resetStyles(): void {
    layerStyles.clear();
    structureStyles.clear();
    for (const group of groups.values()) {
      group.traverse((object) => {
        delete object.userData.somakineLayerStyle;
        delete object.userData.somakineStyle;
      });
      setHighlighted(group, false);
    }
  }

  function snapshotView(): ViewSnapshot {
    return captureViewSnapshot(camera, controls);
  }

  function restoreView(view: ViewSnapshot): void {
    restoreViewSnapshot(camera, controls, view);
  }

  function render(): void {
    if (disposed) return;
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }

  function frameObjects(objects: readonly THREE.Object3D[], animate: boolean, viewDirection?: THREE.Vector3): void {
    const box = new THREE.Box3();
    for (const object of objects) if (object.visible) box.expandByObject(object);
    if (box.isEmpty()) return;
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const direction = viewDirection?.clone() ?? camera.position.clone().sub(controls.target);
    if (direction.lengthSq() === 0) direction.copy(initialViewDirectionVector);
    direction.normalize();
    const fit = calculateViewFit(sphere.radius, camera.fov, camera.aspect);
    const initialDistance = initialView === null
      ? zoomDistance(fit.distance, options.zoomLimits?.initialDistanceFactor, fit.distance)
      : fit.distance;
    const nextPosition = sphere.center.clone().add(direction.multiplyScalar(initialDistance));
    camera.near = fit.near;
    camera.far = fit.far;
    camera.updateProjectionMatrix();
    camera.position.copy(nextPosition);
    controls.target.copy(sphere.center);
    const minDistance = zoomDistance(fit.distance, options.zoomLimits?.minDistanceFactor, fit.minDistance);
    const maxDistance = zoomDistance(fit.distance, options.zoomLimits?.maxDistanceFactor, fit.maxDistance);
    if (minDistance >= maxDistance) throw new RangeError("Somakine zoom limits must leave a positive distance range");
    controls.minDistance = minDistance;
    controls.maxDistance = maxDistance;
    controls.update();
    if (!animate || globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches) render();
  }

  function clearHighlight(): void {
    for (const target of selectedTargets) setHighlightedTarget(target, false);
    selectedTargets = [];
  }

  function restoreInstanceVisibility(): void {
    // Side filtering and visibility operations change the planner's node set.
    // Defer rebuilding until explosion is next displayed.
    explosionPlanDirty = true;
    for (const group of groups.values()) for (const child of group.children) child.visible = true;
  }

  function setSemanticVisibleIds(ids: Iterable<StructureId>): void {
    semanticVisibleIds.clear();
    for (const id of ids) if (groups.has(id)) semanticVisibleIds.add(id);
    applyEffectiveVisibility();
  }

  function applyEffectiveVisibility(): void {
    for (const [id, group] of groups) {
      const type = catalog.structure(id)?.type;
      group.visible = isEffectiveStructureVisible(id, type, semanticVisibleIds, hiddenLayerTypes);
    }
  }

  function selectionsFromTargets(targets: readonly HighlightTarget[]): ViewerSelection[] {
    const objectsByStructure = new Map<StructureId, THREE.Object3D[]>();
    for (const target of targets) {
      const list = objectsByStructure.get(target.structureId) ?? [];
      list.push(target.object);
      objectsByStructure.set(target.structureId, list);
    }
    const selections: ViewerSelection[] = [];
    for (const [structureId, objects] of objectsByStructure) {
      const structure = catalog.structure(structureId);
      const representation = catalog.representation(structureId);
      if (!structure || !representation) continue;
      selections.push(selectionRecord(structure, representation, combineStructureSides(sidesOfObjects(objects))));
    }
    return selections;
  }

  function sidesOfObjects(objects: readonly THREE.Object3D[]): Set<StructureSide> {
    const sides = new Set<StructureSide>();
    for (const object of objects) {
      object.traverse((child) => {
        const side = child.userData.somakineSide as StructureSide | undefined;
        if (side === "left" || side === "right" || side === "bilateral" || side === "none") sides.add(side);
      });
    }
    return sides;
  }

  function targetStructureId(object: THREE.Object3D, fallback: StructureId): StructureId {
    return typeof object.userData.structureId === "string"
      ? object.userData.structureId as StructureId
      : fallback;
  }

  function setHighlightedTarget(target: HighlightTarget, highlighted: boolean): void {
    setHighlighted(target.object, highlighted);
  }

  function selectionRecord(structure: Structure, representation: import("@somakine/core").Representation, side: StructureSide): ViewerSelection {
    return {
      structure,
      label: catalog.label(structure.id, locale),
      coverage: representation.mode,
      contextStructureIds: representation.contextStructureIds,
      side,
    };
  }

  function announceSelection(
    structure: Structure,
    representation: import("@somakine/core").Representation,
    targets: readonly THREE.Object3D[],
  ): void {
    const selection = selectionRecord(structure, representation, combineStructureSides(sidesOfObjects(targets)));
    options.onSelection?.(selection);
    options.onSelectionGroup?.([selection]);
    emitState(targets.length > 0 ? "selected" : "empty", `${catalog.label(structure.id, locale)} · ${representation.mode}`);
    render();
  }

  function reportAssetProgress(asset: GltfAsset, phase: ViewerAssetLoadingPhase, error?: unknown): void {
    if (disposed) return;
    options.onAssetProgress?.({
      assetId: asset.id,
      phase,
      completed: completedAssetIds.size,
      total: allGltfAssets.size,
      ...(error === undefined ? {} : { error }),
    });
  }

  function visibleGroups(): THREE.Group[] {
    return [...groups.values()].filter((group) => group.visible && group.children.length > 0);
  }

  function loadingErrorMessage(error: unknown): string {
    return error instanceof Error && error.message ? error.message : "Anatomy asset loading failed";
  }

  function ensureActive(): void { if (disposed) throw new Error("Somakine viewer is disposed") }
  function emitState(phase: ViewerPhase, message: string): void { options.onStateChange?.({ phase, message }) }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    operationRevision += 1;
    assetQueue.close(abortError());
    internalAbort.abort();
    options.signal?.removeEventListener("abort", onExternalAbort);
    resizeObserver.disconnect();
    controls.removeEventListener("change", onControlsChange);
    controls.dispose();
    dragSession = null;
    canvas.removeEventListener("pointerdown", onPointerDown, true);
    canvas.removeEventListener("pointermove", onPointerMove, true);
    canvas.removeEventListener("pointerup", onPointerEnd, true);
    canvas.removeEventListener("pointercancel", onPointerEnd, true);
    canvas.removeEventListener("contextmenu", onContextMenu);
    canvas.removeEventListener("click", onClick);
    disposeObject3D(model);
    for (const source of sourceScenes.values()) source.then(disposeObject3D).catch(() => undefined);
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
    emitState("disposed", "Viewer disposed");
  }
}

export function createPrimitiveObject(asset: PrimitiveAsset): THREE.Object3D {
  const [width, height, depth] = asset.primitive.dimensions;
  let geometry: THREE.BufferGeometry;
  if (asset.primitive.shape === "box") geometry = new THREE.BoxGeometry(width, height, depth);
  else if (asset.primitive.shape === "sphere") {
    geometry = new THREE.SphereGeometry(0.5, 32, 20);
    geometry.scale(width, height, depth);
  } else if (asset.primitive.shape === "cylinder") {
    geometry = new THREE.CylinderGeometry(width / 2, width / 2, height, 24);
    geometry.scale(1, 1, depth / width);
  } else {
    geometry = new THREE.CapsuleGeometry(width / 2, Math.max(0.001, height - width), 8, 16);
    geometry.scale(1, 1, depth / width);
  }
  const material = new THREE.MeshStandardMaterial({ color: asset.primitive.color, roughness: 0.72, metalness: 0.02 });
  return new THREE.Mesh(geometry, material);
}

export function findGltfNode(root: THREE.Object3D, sourceName: string): THREE.Object3D | undefined {
  return root.getObjectByName(sourceName) ?? root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(sourceName));
}

export async function defaultAssetResolver(asset: GltfAsset, signal: AbortSignal): Promise<ArrayBuffer> {
  if (asset.mediaType !== "model/gltf-binary") throw new Error("Default resolver accepts self-contained binary GLB assets only");
  if (asset.bytes > SOMAKINE_MAX_ASSET_BYTES) throw new Error("Asset exceeds the Somakine runtime byte limit");
  const response = await fetch(asset.uri, { signal, credentials: "omit", redirect: "error", cache: "default" });
  if (!response.ok) throw new Error(`Asset request failed (${response.status})`);
  const contentLength = response.headers.get("content-length");
  if (contentLength !== null && Number(contentLength) !== asset.bytes) throw new Error("Asset Content-Length does not match manifest");
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Asset response body is unavailable");
  const output = new Uint8Array(asset.bytes);
  let offset = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (offset + value.length > asset.bytes) { await reader.cancel(); throw new Error("Asset exceeds declared byte count") }
    output.set(value, offset);
    offset += value.length;
  }
  if (offset !== asset.bytes) throw new Error(`Asset byte mismatch: expected ${asset.bytes}, received ${offset}`);
  return output.buffer;
}

export async function verifyAssetBytes(asset: GltfAsset, bytes: ArrayBuffer): Promise<void> {
  if (asset.bytes > SOMAKINE_MAX_ASSET_BYTES) throw new Error("Asset exceeds the Somakine runtime byte limit");
  if (bytes.byteLength !== asset.bytes) throw new Error(`Asset byte mismatch: expected ${asset.bytes}, received ${bytes.byteLength}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  if (hex !== asset.sha256) throw new Error("Asset SHA-256 mismatch");
}

export function assertSelfContainedGlb(bytes: ArrayBuffer): void {
  if (bytes.byteLength < 20) throw new Error("GLB is too short");
  const view = new DataView(bytes);
  if (view.getUint32(0, true) !== 0x46546c67) throw new Error("Invalid GLB magic");
  if (view.getUint32(4, true) !== 2) throw new Error("Unsupported GLB version");
  if (view.getUint32(8, true) !== bytes.byteLength) throw new Error("GLB declared length does not match asset bytes");
  const jsonLength = view.getUint32(12, true);
  if (view.getUint32(16, true) !== 0x4e4f534a || jsonLength === 0 || 20 + jsonLength > bytes.byteLength) {
    throw new Error("GLB has an invalid JSON chunk");
  }
  let document: unknown;
  try {
    const json = new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes, 20, jsonLength)).replace(/[\u0000\u0020]+$/u, "");
    document = JSON.parse(json);
  } catch {
    throw new Error("GLB JSON chunk is invalid");
  }
  if (!isJsonRecord(document) || !isJsonRecord(document.asset) || document.asset.version !== "2.0") {
    throw new Error("GLB must contain a glTF 2.0 document");
  }
  rejectExternalUris(document);
}

function rejectExternalUris(value: unknown): void {
  if (Array.isArray(value)) {
    for (const entry of value) rejectExternalUris(entry);
    return;
  }
  if (!isJsonRecord(value)) return;
  if (Object.hasOwn(value, "uri")) throw new Error("GLB must not contain external or data URIs");
  for (const entry of Object.values(value)) rejectExternalUris(entry);
}

function isJsonRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
      material.dispose();
    }
  });
}

function cloneRenderable(root: THREE.Object3D): THREE.Object3D {
  const clone = root.clone(true);
  clone.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry = object.geometry.clone();
    object.material = Array.isArray(object.material)
      ? object.material.map((material) => material.clone())
      : object.material.clone();
  });
  return clone;
}

function applyTransform(object: THREE.Object3D, transform: import("@somakine/core").Transform | undefined): void {
  if (!transform) return;
  if (transform.position) object.position.fromArray(transform.position);
  if (transform.rotation) object.rotation.set(...transform.rotation, object.rotation.order);
  if (transform.scale) object.scale.fromArray(transform.scale);
}

function normalizeStructureOffset(offset: StructureOffset): THREE.Vector3 {
  if (!Array.isArray(offset) || offset.length !== 3 || offset.some((value) => !Number.isFinite(value))) {
    throw new TypeError("Somakine structure offset must contain three finite numbers");
  }
  return new THREE.Vector3(offset[0], offset[1], offset[2]);
}

function applyInteractionMode(controls: OrbitControls, mode: InteractionMode): void {
  // The primary drag is the mode selected by the host. Keep the secondary
  // drag available for the opposite operation so the canvas remains useful
  // without requiring a modifier key.
  controls.mouseButtons.LEFT = mode === "rotate" ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
  controls.mouseButtons.RIGHT = mode === "rotate" ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
  // OrbitControls ignores mouseButtons on touch devices and reads touches.ONE
  // (default TOUCH.ROTATE), so mirror the primary drag for single-touch too.
  controls.touches.ONE = mode === "rotate" ? THREE.TOUCH.ROTATE : THREE.TOUCH.PAN;
}

function markStructure(object: THREE.Object3D, structureId: StructureId, side: StructureSide): void {
  object.traverse((child) => {
    child.userData.structureId = structureId;
    child.userData.somakineSide = side;
  });
}

const STYLE_COLOR = /^#[0-9a-fA-F]{6}$/;
const HIGHLIGHT_COLOR = "#e19a5b";
const HIGHLIGHT_EMISSIVE = "#6b3d20";
const HIGHLIGHT_EMISSIVE_INTENSITY = 0.9;
const BASE_STYLE_KEY = "somakineBaseStyle";

interface BaseMaterialStyle {
  color: number;
  emissive?: number;
  emissiveIntensity?: number;
  opacity: number;
  transparent: boolean;
  roughness?: number;
  metalness?: number;
}

interface HighlightMaterial extends THREE.Material {
  color: THREE.Color;
  emissive?: THREE.Color;
  emissiveIntensity?: number;
  roughness?: number;
  metalness?: number;
}

function normalizeStructureStyle(style: StructureStyle): StructureStyle {
  if (!style || typeof style !== "object") throw new TypeError("Somakine structure style must be an object or null");
  const next = { ...style };
  for (const key of ["color", "emissive"] as const) {
    if (next[key] !== undefined && (typeof next[key] !== "string" || !STYLE_COLOR.test(next[key]))) {
      throw new TypeError(`Somakine ${key} style must be a six-digit hex colour`);
    }
  }
  if (next.emissiveIntensity !== undefined && (!Number.isFinite(next.emissiveIntensity) || next.emissiveIntensity < 0)) {
    throw new TypeError("Somakine emissiveIntensity must be a finite non-negative number");
  }
  if (next.opacity !== undefined && (!Number.isFinite(next.opacity) || next.opacity < 0 || next.opacity > 1)) {
    throw new TypeError("Somakine opacity must be between 0 and 1");
  }
  for (const key of ["roughness", "metalness"] as const) {
    if (next[key] !== undefined && (!Number.isFinite(next[key]) || next[key] < 0 || next[key] > 1)) {
      throw new TypeError(`Somakine ${key} must be between 0 and 1`);
    }
  }
  if (next.transparent !== undefined && typeof next.transparent !== "boolean") {
    throw new TypeError("Somakine transparent style must be boolean");
  }
  return next;
}

function setHighlighted(root: THREE.Object3D, highlighted: boolean): void {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      const highlightMaterial = asHighlightMaterial(material);
      if (highlightMaterial) applyMaterialAppearance(highlightMaterial, effectiveStyle(object), highlighted);
    }
  });
}

// Merge layer defaults with structure/side overrides from the root to the
// mesh. More specific fields win without erasing unrelated fields.
function effectiveStyle(object: THREE.Object3D): StructureStyle | undefined {
  const chain: THREE.Object3D[] = [];
  let node: THREE.Object3D | null = object;
  while (node) {
    chain.unshift(node);
    node = node.parent;
  }
  const merged: StructureStyle = {};
  for (const item of chain) {
    const layerStyle = item.userData?.somakineLayerStyle as StructureStyle | undefined;
    const structureStyle = item.userData?.somakineStyle as StructureStyle | undefined;
    if (layerStyle) Object.assign(merged, layerStyle);
    if (structureStyle) Object.assign(merged, structureStyle);
  }
  return Object.keys(merged).length > 0 ? merged : undefined;
}

function asHighlightMaterial(material: THREE.Material): HighlightMaterial | null {
  const candidate = material as unknown as Partial<HighlightMaterial>;
  return candidate.color instanceof THREE.Color ? candidate as HighlightMaterial : null;
}

function applyMaterialAppearance(material: HighlightMaterial, style: StructureStyle | undefined, highlighted: boolean): void {
  const base = material.userData[BASE_STYLE_KEY] as BaseMaterialStyle | undefined ?? captureBaseStyle(material);
  material.color.set(highlighted ? HIGHLIGHT_COLOR : style?.color ?? base.color);
  const emissive = highlighted ? HIGHLIGHT_EMISSIVE : style?.emissive ?? base.emissive;
  if (material.emissive && emissive !== undefined) material.emissive.set(emissive);
  if (material.emissiveIntensity !== undefined) {
    material.emissiveIntensity = highlighted
      ? HIGHLIGHT_EMISSIVE_INTENSITY
      : style?.emissiveIntensity ?? base.emissiveIntensity ?? material.emissiveIntensity;
  }
  material.opacity = style?.opacity ?? base.opacity;
  material.transparent = style?.transparent ?? (style?.opacity !== undefined && style.opacity < 1 ? true : base.transparent);
  if (material.roughness !== undefined) material.roughness = style?.roughness ?? base.roughness ?? material.roughness;
  if (material.metalness !== undefined) material.metalness = style?.metalness ?? base.metalness ?? material.metalness;
  material.needsUpdate = true;
}

function captureBaseStyle(material: HighlightMaterial): BaseMaterialStyle {
  const base: BaseMaterialStyle = {
    color: material.color.getHex(),
    opacity: material.opacity,
    transparent: material.transparent,
    ...(material.emissive ? { emissive: material.emissive.getHex() } : {}),
    ...(material.emissiveIntensity !== undefined ? { emissiveIntensity: material.emissiveIntensity } : {}),
    ...(material.roughness !== undefined ? { roughness: material.roughness } : {}),
    ...(material.metalness !== undefined ? { metalness: material.metalness } : {}),
  };
  material.userData[BASE_STYLE_KEY] = base;
  return base;
}

function isGroup(value: THREE.Group | undefined): value is THREE.Group { return value instanceof THREE.Group }

function normalizeViewerLoading(options: ViewerLoadingOptions | undefined): Required<ViewerLoadingOptions> {
  const mode = options?.mode ?? "eager";
  if (mode !== "eager" && mode !== "visible") throw new TypeError("Somakine loading mode must be eager or visible");
  const concurrency = options?.concurrency ?? 3;
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new TypeError("Somakine asset loading concurrency must be a positive integer");
  }
  return { mode, concurrency };
}

function abortError(): DOMException { return new DOMException("Somakine initialization aborted", "AbortError") }

export type { Asset, LateralSide };
