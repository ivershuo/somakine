import "./style.css";
import { SomakineCatalog, type RegionId, type StructureId, type StructureType } from "@somakine/core";
import {
  createSomakine,
  type InteractionMode,
  type ViewerAssetProgress,
  type ViewerSelection,
} from "@somakine/viewer";
import { bodyParts3DMusculoskeletal } from "@somakine/bodyparts3d-musculoskeletal";

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  document.body.textContent = `Somakine failed to start: ${message}`;
});

async function main(): Promise<void> {
const catalog = new SomakineCatalog(bodyParts3DMusculoskeletal);
// Default render: every renderable non-muscle structure plus the curated
// primary muscles. The rest stays unloaded until a host action needs it.
const initialVisibleStructureIds = catalog.structures()
  .filter((structure) => {
    const mode = catalog.representation(structure.id)?.mode;
    return (mode === "direct" || mode === "compound")
      && (structure.type !== "muscle" || structure.groups?.includes("primary") === true);
  })
  .map((structure) => structure.id);
const viewerHost = required<HTMLElement>("viewer");
const regionGroup = required<HTMLElement>("region");
const layerGroup = required<HTMLElement>("layer-select");
const dragModeGroup = required<HTMLElement>("drag-mode");
const resetButton = required<HTMLButtonElement>("reset");
const status = required<HTMLElement>("status");
const viewerLoading = required<HTMLElement>("viewer-loading");
const viewerLoadingLabel = required<HTMLElement>("viewer-loading-label");
const viewerLoadingProgress = required<HTMLElement>("viewer-loading-progress");
const viewerProgress = required<HTMLProgressElement>("viewer-progress");
const viewerHelp = required<HTMLElement>("viewer-help");
const selectionTitle = required<HTMLElement>("selection-title");
const selectionId = required<HTMLElement>("selection-id");
const selectionType = required<HTMLElement>("selection-type");
const selectionCoverage = required<HTMLElement>("selection-coverage");
const selectionContext = required<HTMLElement>("selection-context");
const selectionSide = required<HTMLElement>("selection-side");
const attribution = required<HTMLElement>("attribution");

const locale = "en";
let regionFilter: RegionId | "body" = "body";
let layerFilter: StructureType | null = null;
let selectedStructureId: StructureId | null = null;
let interactionMode: InteractionMode = "rotate";
const viewer = await createSomakine(viewerHost, {
  dataset: bodyParts3DMusculoskeletal,
  locale,
  // BodyParts3D is Z-up after Three.js' glTF coordinate conversion.
  initialViewDirection: [0, -1, 0.18],
  initialViewUp: [0, 0, 1],
  // Let the host surface carry the model instead of introducing a second dark canvas.
  background: null,
  initialVisibleStructureIds,
  // Keep network, verification, and GLB decoding bounded for host devices.
  loading: { mode: "visible", concurrency: 3 },
  accessibleLabel: "Interactive BodyParts3D musculoskeletal model",
  onStateChange(next) {
    status.textContent = next.message;
    viewerLoadingLabel.textContent = next.message;
    const loading = next.phase === "loading";
    viewerHost.setAttribute("aria-busy", String(loading));
    viewerLoading.hidden = !loading;
    viewerLoading.setAttribute("aria-hidden", String(!loading));
  },
  onAssetProgress(progress) {
    updateAssetProgress(progress);
  },
  onSelection(selection) {
    handleSelection(selection);
  },
  onSelectionGroup(selections) {
    if (selections.length !== 1) handleSelectionGroup(selections);
  },
});

// Demonstrate occlusion-aware picking: log the visible structures under the
// cursor, nearest first, including ones covered by muscles on top. A host can
// use pickAt to build a cycle/picker UI without changing the viewer selection.
viewer.canvas.addEventListener("click", (event) => {
  const picks = viewer.pickAt(event.clientX, event.clientY);
  if (picks.length > 1) {
    console.info(
      "Under cursor:",
      picks.map((pick) => `${pick.label}${pick.side === "none" ? "" : ` · ${pick.side}`} @ ${pick.distance.toFixed(2)}`),
    );
  }
});

renderControls();
setViewerAccessibility();
const licenseAttribution = bodyParts3DMusculoskeletal.licenses.map((license) => license.attribution).join(" · ");
attribution.textContent = "BodyParts3D";
attribution.setAttribute("aria-label", licenseAttribution);
attribution.title = licenseAttribution;

regionGroup.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-value]");
  if (!button) return;
  regionFilter = (button.dataset.value || "body") as RegionId | "body";
  if (selectedStructureId && !structureMatchesRegion(selectedStructureId, regionFilter)) clearSelection();
  renderControls();
  applyFilters();
});

layerGroup.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-value]");
  if (!button) return;
  const value = button.dataset.value as StructureType | "all";
  layerFilter = value === "all" ? null : value;
  if (selectedStructureId && !structureMatchesLayer(selectedStructureId, layerFilter)) clearSelection();
  renderControls();
  applyFilters();
});

dragModeGroup.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-value]");
  if (!button) return;
  interactionMode = button.dataset.value as InteractionMode;
  viewer.setInteractionMode(interactionMode);
  renderControls();
});

resetButton.addEventListener("click", () => {
  regionFilter = "body";
  layerFilter = null;
  clearSelection();
  renderControls();
  viewer.reset();
});

function renderControls(): void {
  const regionIds: (RegionId | "body")[] = ["body", ...catalog.regions().map((region) => region.id)];
  if (!regionIds.some((id) => id === regionFilter)) regionFilter = "body";
  regionGroup.replaceChildren(
    segment("body", "Whole body", regionFilter === "body"),
    ...catalog.regions().map((region) => segment(region.id, catalog.label(region.id, locale), regionFilter === region.id)),
  );

  const layerLabels = { all: "All", bone: "Bone", muscle: "Muscle", joint: "Joint", ligament: "Ligament", tendon: "Tendon" };
  const layerKeys = ["all", "bone", "muscle", "joint", "ligament", "tendon"] as const;
  const activeLayer = layerFilter ?? "all";
  layerGroup.replaceChildren(...layerKeys.map((key) => segment(key, layerLabels[key], activeLayer === key)));

  const dragLabels: Record<InteractionMode, string> = { rotate: "Rotate", pan: "Pan", move: "Move" };
  const dragKeys = ["rotate", "pan", "move"] as const;
  dragModeGroup.replaceChildren(...dragKeys.map((mode) => segment(mode, dragLabels[mode], interactionMode === mode)));

  resetButton.textContent = "Reset";
  viewerHelp.textContent = interactionMode === "rotate"
    ? "Drag to rotate · Right-drag to pan · Ctrl/Cmd-click to multi-select · Scroll to zoom"
    : interactionMode === "pan"
      ? "Drag to pan · Right-drag to rotate · Ctrl/Cmd-click to multi-select · Scroll to zoom"
      : "Drag a structure to move it · Drag empty space to pan · Right-drag to rotate · Scroll to zoom";
}

function applyFilters(): void {
  const visibleIds = catalog.structures()
    .filter((structure) => regionFilter === "body" || structure.regionIds.includes(regionFilter))
    .filter((structure) => layerFilter === null || structure.type === layerFilter)
    .filter((structure) => {
      const mode = catalog.representation(structure.id)?.mode;
      return mode === "direct" || mode === "compound";
    })
    .filter((structure) => structure.type !== "muscle" || (structure.groups?.includes("primary") ?? false))
    .map((structure) => structure.id);
  viewer.setVisible(visibleIds);
}

function updateAssetProgress(progress: ViewerAssetProgress): void {
  viewerProgress.max = Math.max(progress.total, 1);
  viewerProgress.value = progress.completed;
  if (progress.total === 0) {
    viewerLoadingProgress.textContent = "Preparing assets…";
    return;
  }
  const loaded = `${progress.completed}/${progress.total} assets loaded`;
  const phase = progress.phase === "error" ? " · asset failed" : "";
  viewerLoadingProgress.textContent = `${loaded}${phase}`;
}

function clearSelection(): void {
  selectedStructureId = null;
  selectionTitle.textContent = "Choose a structure";
  selectionId.textContent = "—";
  selectionType.textContent = "—";
  selectionCoverage.textContent = "—";
  selectionContext.textContent = "—";
  selectionSide.textContent = "—";
}

function handleSelection(selection: ViewerSelection): void {
  selectedStructureId = selection.structure.id;
  if (!structureMatchesRegion(selection.structure.id, regionFilter)) regionFilter = selection.structure.regionIds[0] ?? "body";
  if (!structureMatchesLayer(selection.structure.id, layerFilter)) layerFilter = null;
  renderControls();
  // Prefix the label with the resolved side (Left/Right).
  const sidePrefix = (selection.side === "left" || selection.side === "right") ? sideDisplay(selection.side) : "";
  selectionTitle.textContent = sidePrefix ? `${sidePrefix} ${selection.label}` : selection.label;
  selectionSide.textContent = sideDisplay(selection.side);
  selectionId.textContent = selection.structure.id;
  selectionType.textContent = selection.structure.type;
  selectionCoverage.textContent = selection.coverage;
  selectionContext.textContent = selection.contextStructureIds.length
    ? selection.contextStructureIds.map((id) => catalog.label(id, locale)).join(", ")
    : "—";
}

function handleSelectionGroup(selections: readonly ViewerSelection[]): void {
  if (selections.length === 0) {
    clearSelection();
    return;
  }
  if (selections.length === 1) {
    const [selection] = selections;
    if (selection) handleSelection(selection);
    return;
  }
  selectedStructureId = null;
  renderControls();
  selectionTitle.textContent = `${selections.length} structures selected`;
  selectionId.textContent = selections.map((selection) => selection.structure.id).join(", ");
  selectionType.textContent = [...new Set(selections.map((selection) => selection.structure.type))].join(", ");
  selectionCoverage.textContent = [...new Set(selections.map((selection) => selection.coverage))].join(", ");
  selectionContext.textContent = "—";
}

function structureMatchesRegion(id: StructureId, region: RegionId | "body"): boolean {
  return region === "body" || catalog.structure(id)?.regionIds.includes(region) === true;
}

function sideDisplay(side: ViewerSelection["side"]): string {
  const labels: Record<ViewerSelection["side"], string> = { left: "Left", right: "Right", bilateral: "Bilateral", none: "—" };
  return labels[side] ?? "—";
}

function structureMatchesLayer(id: StructureId, layer: StructureType | null): boolean {
  return layer === null || catalog.structure(id)?.type === layer;
}

function setViewerAccessibility(): void {
  viewer.canvas.setAttribute("aria-label", "Interactive BodyParts3D musculoskeletal model");
  viewer.canvas.setAttribute("aria-describedby", "viewer-help status");
}

function segment(value: string, label: string, pressed: boolean): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.value = value;
  button.textContent = label;
  button.setAttribute("aria-pressed", String(pressed));
  return button;
}

function required<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element as T;
}
}
