import { useMemo, useRef, useState } from "react";
import {
  SomakineCatalog,
  type StructureId,
  type StructureType,
} from "@somakine/core";
import {
  type InteractionMode,
  type ViewerAssetProgress,
  type ViewerSelection,
  type ViewerState,
} from "@somakine/viewer";
import { bodyParts3DMusculoskeletal } from "@somakine/bodyparts3d-musculoskeletal";
import { SomakineViewer, type SomakineViewerHandle } from "@somakine/react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const layerOptions: readonly { label: string; value: StructureType | null }[] = [
  { label: "All", value: null },
  { label: "Bone", value: "bone" },
  { label: "Muscle", value: "muscle" },
  { label: "Joint", value: "joint" },
];

const modeOptions: readonly { label: string; value: InteractionMode }[] = [
  { label: "Rotate", value: "rotate" },
  { label: "Pan", value: "pan" },
  { label: "Move", value: "move" },
];

export function AnatomyWorkbench(): React.JSX.Element {
  const viewerRef = useRef<SomakineViewerHandle>(null);
  const catalog = useMemo(() => new SomakineCatalog(bodyParts3DMusculoskeletal), []);
  const initialVisibleStructureIds = useMemo(
    () =>
      catalog
        .structures()
        .filter((structure) => {
          const representation = catalog.representation(structure.id)?.mode;
          return (
            (representation === "direct" || representation === "compound") &&
            (structure.type !== "muscle" || structure.groups?.includes("primary") === true)
          );
        })
        .map((structure) => structure.id),
    [catalog],
  );

  const [activeLayer, setActiveLayer] = useState<StructureType | null>(null);
  const [interactionMode, setInteractionMode] = useState<InteractionMode>("rotate");
  const [selected, setSelected] = useState<ViewerSelection | null>(null);
  const [phase, setPhase] = useState<ViewerState["phase"]>("loading");
  const [status, setStatus] = useState("Loading the verified model");
  const [progress, setProgress] = useState<ViewerAssetProgress | null>(null);
  const [isExploded, setIsExploded] = useState(false);

  function handleStateChange(next: ViewerState): void {
    setPhase(next.phase);
    setStatus(next.message);
  }

  function handleProgress(next: ViewerAssetProgress): void {
    setProgress(next);
  }

  function handleSelection(next: ViewerSelection): void {
    setSelected(next);
    setStatus(`Selected ${next.label}`);
  }

  function handleSelectionGroup(next: readonly ViewerSelection[]): void {
    if (next.length === 1 && next[0]) {
      handleSelection(next[0]);
      return;
    }
    setSelected(null);
    setStatus(next.length === 0 ? "No structure selected" : `${next.length} structures selected`);
  }

  function handleLayerChange(next: StructureType | null): void {
    setActiveLayer(next);
    setSelected(null);
    viewerRef.current?.setLayer(next);
  }

  function handleModeChange(next: InteractionMode): void {
    setInteractionMode(next);
    viewerRef.current?.setInteractionMode(next);
  }

  function handleExplode(): void {
    const next = !isExploded;
    setIsExploded(next);
    viewerRef.current?.setExplode(next ? 0.5 : 0, { types: ["muscle"] });
  }

  function handleReset(): void {
    setActiveLayer(null);
    setInteractionMode("rotate");
    setSelected(null);
    setIsExploded(false);
    viewerRef.current?.reset();
    viewerRef.current?.setInteractionMode("rotate");
  }

  const isLoading = phase === "loading";
  const progressLabel = progress && progress.total > 0 ? `${progress.completed}/${progress.total} assets ready` : "Preparing assets";

  return (
    <div className="workbench-shell">
      <aside className="workbench-rail workbench-controls" aria-label="Viewer controls">
        <div className="control-group">
          <span className="control-label">Visual layer</span>
          <div className="control-list" role="group" aria-label="Visual layer">
            {layerOptions.map((option) => (
              <Button
                key={option.label}
                variant="ghost"
                size="sm"
                className={cn("workbench-control", activeLayer === option.value && "is-active")}
                data-active={activeLayer === option.value}
                aria-pressed={activeLayer === option.value}
                onClick={() => handleLayerChange(option.value)}
              >
                {option.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="control-group">
          <span className="control-label">Interaction</span>
          <div className="control-list" role="group" aria-label="Interaction mode">
            {modeOptions.map((option) => (
              <Button
                key={option.value}
                variant="ghost"
                size="sm"
                className={cn("workbench-control", interactionMode === option.value && "is-active")}
                data-active={interactionMode === option.value}
                aria-pressed={interactionMode === option.value}
                onClick={() => handleModeChange(option.value)}
              >
                {option.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="control-group control-group-last">
          <Button variant="outline" size="sm" className="workbench-action" onClick={handleExplode} aria-pressed={isExploded}>
            {isExploded ? "Restore layers" : "Separate muscles"}
          </Button>
          <Button variant="ghost" size="sm" className="workbench-action" onClick={handleReset}>
            Reset view
          </Button>
        </div>

        <p className="control-note">Drag to {interactionMode}. Right-drag keeps the alternate view available.</p>
      </aside>

      <div className="viewer-stage" aria-busy={isLoading}>
        <div className="viewer-canvas-wrap">
          <SomakineViewer
            ref={viewerRef}
            dataset={bodyParts3DMusculoskeletal}
            locale="en"
            accessibleLabel="Interactive BodyParts3D musculoskeletal model"
            background={null}
            initialVisibleStructureIds={initialVisibleStructureIds as readonly StructureId[]}
            initialViewDirection={[0, -1, 0.18]}
            initialViewUp={[0, 0, 1]}
            loading={{ mode: "visible", concurrency: 3 }}
            onStateChange={handleStateChange}
            onAssetProgress={handleProgress}
            onSelection={handleSelection}
            onSelectionGroup={handleSelectionGroup}
            onError={() => {
              setPhase("error");
              setStatus("WebGL renderer unavailable");
            }}
            style={{ height: "100%" }}
          />
        </div>
        <div className="viewer-overlay-status" role="status" aria-live="polite">
          <span>{status}</span>
          <span className="viewer-status-detail">{progressLabel}</span>
        </div>
        {isLoading ? (
          <div className="viewer-loading" aria-hidden="true">
            <span className="viewer-loading-label">Preparing the model</span>
            <progress value={progress?.completed ?? 0} max={Math.max(progress?.total ?? 1, 1)} />
          </div>
        ) : null}
      </div>

      <aside className="workbench-rail workbench-detail" aria-label="Selection details">
        <span className="control-label">Semantic selection</span>
        <h3>{selected?.label ?? "Choose a structure"}</h3>
        <dl className="selection-details">
          <div>
            <dt>Canonical ID</dt>
            <dd>{selected?.structure.id ?? "—"}</dd>
          </div>
          <div>
            <dt>Type</dt>
            <dd>{selected?.structure.type ?? "—"}</dd>
          </div>
          <div>
            <dt>Coverage</dt>
            <dd>{selected?.coverage ?? "—"}</dd>
          </div>
          <div>
            <dt>Side</dt>
            <dd>{selected?.side ?? "—"}</dd>
          </div>
        </dl>
        <div className="detail-source">
          <span className="control-label">Source</span>
          <span>BodyParts3D 4.0</span>
        </div>
      </aside>
    </div>
  );
}
