import "./style.css";
import { SomakineCatalog, type RegionId, type StructureId, type StructureType } from "@somakine/core";
import {
  createSomakine,
  type ExplodeOptions,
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
const localeSelect = required<HTMLSelectElement>("locale");
const regionSelect = required<HTMLSelectElement>("region");
const structureSelect = required<HTMLSelectElement>("structure");
const layers = required<HTMLElement>("layers");
const dragModes = required<HTMLElement>("drag-modes");
const explodeInput = required<HTMLInputElement>("explode");
const explodeValue = required<HTMLOutputElement>("explode-value");
const explodeScopeSelect = required<HTMLSelectElement>("explode-scope");
const layoutStatus = required<HTMLElement>("layout-status");
const resetLayoutButton = required<HTMLButtonElement>("reset-layout");
const resetButton = required<HTMLButtonElement>("reset");
const demoSideButton = required<HTMLButtonElement>("demo-side");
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

let locale = localeSelect.value;
let regionFilter: RegionId | "body" = "body";
let layerFilter: StructureType | null = null;
let selectedStructureId: StructureId | null = null;
let interactionMode: InteractionMode = "rotate";
let explodeAmount = 0;
let explodeScope: StructureType | "all" = "all";
let ghostMuscles = false;
let musclesHidden = false;
// Primary-muscles-only scope: muscles outside the curated "primary" group are
// hidden unless the host opts them back in. Matches the initial render set.
let muscleFilter: "all" | "primary" = "primary";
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
  onStructureTransformChange(change) {
    const side = change.side === "left" || change.side === "right" ? ` · ${sideDisplay(change.side, locale)}` : "";
    layoutStatus.textContent = locale === "zh-CN"
      ? `已移动 ${catalog.label(change.structureId, locale)}${side}`
      : `Moved ${catalog.label(change.structureId, locale)}${side}`;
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

localeSelect.addEventListener("change", () => {
  locale = localeSelect.value;
  viewer.setLocale(locale);
  regionFilter = "body";
  layerFilter = null;
  muscleFilter = "primary";
  renderControls();
  applyFilters();
  clearSelection();
  setViewerAccessibility();
});

regionSelect.addEventListener("change", () => {
  regionFilter = (regionSelect.value || "body") as RegionId | "body";
  if (selectedStructureId && !structureMatchesRegion(selectedStructureId, regionFilter)) clearSelection();
  renderControls();
  applyFilters();
});

structureSelect.addEventListener("change", () => {
  if (structureSelect.value) chooseStructure(structureSelect.value as StructureId);
});

resetButton.addEventListener("click", () => {
  regionFilter = "body";
  layerFilter = null;
  muscleFilter = "all";
  musclesHidden = false;
  explodeAmount = 0;
  explodeScope = "all";
  clearSelection();
  viewer.setLayerVisibility("muscle", true);
  renderControls();
  viewer.reset();
});

explodeInput.addEventListener("input", () => {
  explodeAmount = Number(explodeInput.value);
  applyExplode();
  renderControls();
});

explodeScopeSelect.addEventListener("change", () => {
  explodeScope = (explodeScopeSelect.value || "all") as StructureType | "all";
  applyExplode();
  renderControls();
});

resetLayoutButton.addEventListener("click", () => {
  explodeAmount = 0;
  explodeScope = "all";
  applyExplode();
  viewer.resetStructureOffsets();
  renderControls();
});

demoSideButton.addEventListener("click", () => {
  // Demonstrate { id, side } addressing: isolate the left second metatarsal.
  viewer.focusStructure("somakine:structure:second-metatarsal", { side: "left" });
});

function renderControls(): void {
  regionSelect.replaceChildren(option("body", locale === "zh-CN" ? "全身" : "Whole body"));
  for (const region of catalog.regions()) regionSelect.append(option(region.id, catalog.label(region.id, locale)));
  regionSelect.value = [...regionSelect.options].some((entry) => entry.value === regionFilter) ? regionFilter : "body";
  regionFilter = regionSelect.value as RegionId | "body";

  structureSelect.replaceChildren();
  for (const structure of catalog.structures()) {
    const coverage = catalog.representation(structure.id)!.mode;
    structureSelect.append(option(structure.id, `${catalog.label(structure.id, locale)} · ${coverage}`));
  }
  structureSelect.value = selectedStructureId ?? "";

  const explodeScopeLabels: Record<StructureType | "all", string> = locale === "zh-CN"
    ? {
      all: "全部可见结构",
      bone: "仅骨骼（其他类型保持原位）",
      muscle: "仅肌肉（其他类型保持原位）",
      joint: "仅关节（其他类型保持原位）",
      ligament: "仅韧带（其他类型保持原位）",
      tendon: "仅肌腱（其他类型保持原位）",
      skin: "仅皮肤（其他类型保持原位）",
    }
    : {
      all: "All visible structures",
      bone: "Bones only (others stay anchored)",
      muscle: "Muscles only (others stay anchored)",
      joint: "Joints only (others stay anchored)",
      ligament: "Ligaments only (others stay anchored)",
      tendon: "Tendons only (others stay anchored)",
      skin: "Skin only (others stay anchored)",
    };
  explodeScopeSelect.replaceChildren();
  for (const scope of ["all", "bone", "muscle", "joint", "ligament", "tendon", "skin"] as const) {
    explodeScopeSelect.append(option(scope, explodeScopeLabels[scope]));
  }
  explodeScopeSelect.value = explodeScope;

  if (!layers.childElementCount) {
    const definitions: Array<[string, StructureType | null]> = [
      ["all", null], ["bone", "bone"], ["muscle", "muscle"], ["joint", "joint"], ["ligament", "ligament"], ["tendon", "tendon"],
    ];
    for (const [label, type] of definitions) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.dataset.layer = label;
      button.setAttribute("aria-pressed", String((type === null && layerFilter === null) || type === layerFilter));
      button.addEventListener("click", () => {
        layerFilter = type;
        if (selectedStructureId && !structureMatchesLayer(selectedStructureId, layerFilter)) clearSelection();
        renderControls();
        applyFilters();
      });
      layers.append(button);
    }
    const ghost = document.createElement("button");
    ghost.type = "button";
    ghost.dataset.ghost = "";
    ghost.setAttribute("aria-pressed", "false");
    ghost.addEventListener("click", () => {
      ghostMuscles = !ghostMuscles;
      viewer.setLayerStyle("muscle", ghostMuscles ? { opacity: 0.2, transparent: true } : null);
      renderControls();
    });
    layers.append(ghost);
    const visibility = document.createElement("button");
    visibility.type = "button";
    visibility.dataset.muscleVisibility = "";
    visibility.setAttribute("aria-pressed", "false");
    visibility.addEventListener("click", () => {
      musclesHidden = !musclesHidden;
      viewer.setLayerVisibility("muscle", !musclesHidden);
      renderControls();
    });
    layers.append(visibility);
    const primaryToggle = document.createElement("button");
    primaryToggle.type = "button";
    primaryToggle.dataset.muscleScope = "";
    primaryToggle.setAttribute("aria-pressed", String(muscleFilter === "primary"));
    primaryToggle.addEventListener("click", () => {
      muscleFilter = muscleFilter === "primary" ? "all" : "primary";
      renderControls();
      applyFilters();
    });
    layers.append(primaryToggle);
  }
  const layerLabels = locale === "zh-CN"
    ? { all: "全部", bone: "骨骼", muscle: "肌肉", joint: "关节", ligament: "韧带", tendon: "肌腱" }
    : { all: "All", bone: "Bone", muscle: "Muscle", joint: "Joint", ligament: "Ligament", tendon: "Tendon" };
  for (const button of layers.querySelectorAll("button")) {
    if (button.dataset.ghost !== undefined) {
      button.textContent = locale === "zh-CN" ? "半透明肌肉" : "Ghost muscles";
      button.setAttribute("aria-pressed", String(ghostMuscles));
      continue;
    }
    if (button.dataset.muscleScope !== undefined) {
      button.textContent = locale === "zh-CN" ? "主要肌肉" : "Primary muscles";
      button.setAttribute("aria-pressed", String(muscleFilter === "primary"));
      continue;
    }
    if (button.dataset.muscleVisibility !== undefined) {
      button.textContent = musclesHidden
        ? (locale === "zh-CN" ? "显示肌肉" : "Show muscles")
        : (locale === "zh-CN" ? "隐藏肌肉" : "Hide muscles");
      button.setAttribute("aria-pressed", String(musclesHidden));
      continue;
    }
    const key = button.dataset.layer as keyof typeof layerLabels;
    button.textContent = layerLabels[key];
    const type = key === "all" ? null : key as StructureType;
    button.setAttribute("aria-pressed", String((type === null && layerFilter === null) || type === layerFilter));
  }

  if (!dragModes.childElementCount) {
    const definitions: Array<[InteractionMode, string]> = [["rotate", "rotate"], ["pan", "pan"], ["move", "move"]];
    for (const [mode, label] of definitions) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.dragMode = mode;
      button.setAttribute("aria-pressed", String(mode === interactionMode));
      button.addEventListener("click", () => {
        interactionMode = mode;
        viewer.setInteractionMode(mode);
        renderControls();
      });
      button.textContent = label;
      dragModes.append(button);
    }
  }
  const dragLabels: Record<InteractionMode, string> = locale === "zh-CN"
    ? { rotate: "旋转", pan: "平移", move: "移动结构" }
    : { rotate: "Rotate", pan: "Pan", move: "Move structures" };
  for (const button of dragModes.querySelectorAll("button")) {
    const mode = button.dataset.dragMode as InteractionMode;
    button.textContent = dragLabels[mode];
    button.setAttribute("aria-pressed", String(mode === interactionMode));
  }
  resetButton.textContent = locale === "zh-CN" ? "重置全身视图" : "Reset body";
  explodeValue.textContent = `${Math.round(explodeAmount * 100)}%`;
  explodeInput.value = String(explodeAmount);
  const scopeLabel = explodeScopeLabels[explodeScope];
  layoutStatus.textContent = locale === "zh-CN"
    ? `打散范围：${scopeLabel}。未选类型保持原位并作为空间锚点。`
    : `Scope: ${scopeLabel}. Unselected types stay in place as spatial anchors.`;
  resetLayoutButton.textContent = locale === "zh-CN" ? "重置结构布局" : "Reset layout";
  demoSideButton.textContent = locale === "zh-CN" ? "聚焦左侧第二跖骨" : "Focus left 2nd metatarsal";
  viewerHelp.textContent = interactionMode === "rotate"
    ? (locale === "zh-CN"
      ? "左键拖拽旋转 · 右键拖拽平移 · Ctrl/Cmd 点击可多选 · 滚轮缩放"
      : "Drag to rotate · Right-drag to pan · Ctrl/Cmd-click to multi-select · Scroll to zoom")
    : interactionMode === "pan"
      ? (locale === "zh-CN"
        ? "左键拖拽平移 · 右键拖拽旋转 · Ctrl/Cmd 点击可多选 · 滚轮缩放"
        : "Drag to pan · Right-drag to rotate · Ctrl/Cmd-click to multi-select · Scroll to zoom")
      : (locale === "zh-CN"
        ? "拖拽结构使其移动 · 空白处平移 · 右键旋转 · 滚轮缩放"
        : "Drag a structure to move it · Drag empty space to pan · Right-drag to rotate · Scroll to zoom");
}

function applyExplode(): void {
  const options = explodeOptions();
  if (options) viewer.setExplode(explodeAmount, options);
  else viewer.setExplode(explodeAmount);
}

function explodeOptions(): ExplodeOptions | undefined {
  return explodeScope === "all" ? undefined : { types: [explodeScope] };
}

function applyFilters(): void {
  const visibleIds = catalog.structures()
    .filter((structure) => regionFilter === "body" || structure.regionIds.includes(regionFilter))
    .filter((structure) => layerFilter === null || structure.type === layerFilter)
    .filter((structure) => {
      const mode = catalog.representation(structure.id)?.mode;
      return mode === "direct" || mode === "compound";
    })
    .filter((structure) => structure.type !== "muscle" || muscleFilter === "all" || (structure.groups?.includes("primary") ?? false))
    .map((structure) => structure.id);
  viewer.setVisible(visibleIds);
}

function updateAssetProgress(progress: ViewerAssetProgress): void {
  viewerProgress.max = Math.max(progress.total, 1);
  viewerProgress.value = progress.completed;
  if (progress.total === 0) {
    viewerLoadingProgress.textContent = locale === "zh-CN" ? "准备资源…" : "Preparing assets…";
    return;
  }
  const loaded = locale === "zh-CN"
    ? `已加载 ${progress.completed}/${progress.total} 个资源`
    : `${progress.completed}/${progress.total} assets loaded`;
  const phase = progress.phase === "error"
    ? (locale === "zh-CN" ? " · 资源加载失败" : " · asset failed")
    : "";
  viewerLoadingProgress.textContent = `${loaded}${phase}`;
}

function clearSelection(): void {
  selectedStructureId = null;
  selectionTitle.textContent = locale === "zh-CN" ? "选择一个结构" : "Choose a structure";
  selectionId.textContent = "—";
  selectionType.textContent = "—";
  selectionCoverage.textContent = "—";
  selectionContext.textContent = "—";
  selectionSide.textContent = "—";
  structureSelect.value = "";
}

function chooseStructure(id: StructureId): void {
  const structure = catalog.structure(id);
  if (!structure) return;
  selectedStructureId = id;
  if (!structureMatchesRegion(id, regionFilter)) regionFilter = structure.regionIds[0] ?? "body";
  if (!structureMatchesLayer(id, layerFilter)) layerFilter = structure.type;
  if (muscleFilter === "primary" && structure.type === "muscle" && !structure.groups?.includes("primary")) muscleFilter = "all";
  renderControls();
  applyFilters();
  viewer.selectStructure(id);
}

function handleSelection(selection: ViewerSelection): void {
  selectedStructureId = selection.structure.id;
  if (!structureMatchesRegion(selection.structure.id, regionFilter)) regionFilter = selection.structure.regionIds[0] ?? "body";
  if (!structureMatchesLayer(selection.structure.id, layerFilter)) layerFilter = null;
  if (muscleFilter === "primary" && selection.structure.type === "muscle" && !selection.structure.groups?.includes("primary")) {
    muscleFilter = "all";
  }
  renderControls();
  // Prefix the localized label with the resolved side (左侧/右侧 · Left/Right).
  const sidePrefix = (selection.side === "left" || selection.side === "right") ? sideDisplay(selection.side, locale) : "";
  selectionTitle.textContent = sidePrefix
    ? (locale === "zh-CN" ? `${sidePrefix}${selection.label}` : `${sidePrefix} ${selection.label}`)
    : selection.label;
  selectionSide.textContent = sideDisplay(selection.side, locale);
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
  selectionTitle.textContent = locale === "zh-CN" ? `已选择 ${selections.length} 个结构` : `${selections.length} structures selected`;
  selectionId.textContent = selections.map((selection) => selection.structure.id).join(", ");
  selectionType.textContent = [...new Set(selections.map((selection) => selection.structure.type))].join(", ");
  selectionCoverage.textContent = [...new Set(selections.map((selection) => selection.coverage))].join(", ");
  selectionContext.textContent = "—";
}

function structureMatchesRegion(id: StructureId, region: RegionId | "body"): boolean {
  return region === "body" || catalog.structure(id)?.regionIds.includes(region) === true;
}

function sideDisplay(side: ViewerSelection["side"], loc: string): string {
  const labels: Record<ViewerSelection["side"], string> = loc === "zh-CN"
    ? { left: "左侧", right: "右侧", bilateral: "双侧", none: "—" }
    : { left: "Left", right: "Right", bilateral: "Bilateral", none: "—" };
  return labels[side] ?? "—";
}

function structureMatchesLayer(id: StructureId, layer: StructureType | null): boolean {
  return layer === null || catalog.structure(id)?.type === layer;
}

function setViewerAccessibility(): void {
  viewer.canvas.setAttribute(
    "aria-label",
    locale === "zh-CN" ? "可交互的 BodyParts3D 肌骨模型" : "Interactive BodyParts3D musculoskeletal model",
  );
  viewer.canvas.setAttribute("aria-describedby", "viewer-help status");
}

function option(value: string, label: string): HTMLOptionElement {
  const element = document.createElement("option");
  element.value = value;
  element.textContent = label;
  return element;
}

function required<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element as T;
}
}
