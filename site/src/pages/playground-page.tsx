import { useMemo, useRef, useState } from "react";
import { SomakineCatalog, type RegionId, type StructureId, type StructureType } from "@somakine/core";
import type { InteractionMode, StructureSide, StructureTransformChange, ViewerAssetProgress, ViewerSelectionGroup, ViewerState } from "@somakine/viewer";
import { bodyParts3DMusculoskeletal } from "@somakine/bodyparts3d-musculoskeletal";
import { SomakineViewer, type SomakineViewerHandle } from "@somakine/react";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { generatePlaygroundCode, type PlaygroundCodeState, type PlaygroundCodeTarget } from "@/lib/playground-code";

const types: readonly StructureType[] = ["bone", "joint", "ligament", "muscle", "tendon", "skin"];
const typeLabels: Record<StructureType, string> = { bone: "Bones", joint: "Joints", ligament: "Ligaments", muscle: "Muscles", tendon: "Tendons", skin: "Skin" };
type PlaygroundLocale = "en" | "zh-CN";
const localeOptions: readonly { value: PlaygroundLocale; label: string }[] = [
  { value: "en", label: "EN" },
  { value: "zh-CN", label: "中文" },
];
export function PlaygroundPage(): React.JSX.Element {
  const viewerRef = useRef<SomakineViewerHandle>(null);
  const catalog = useMemo(() => new SomakineCatalog(bodyParts3DMusculoskeletal), []);
  const structures = useMemo(() => catalog.structures().filter((item) => {
    const mode = catalog.representation(item.id)?.mode;
    return mode === "direct" || mode === "compound";
  }), [catalog]);
  const initialVisible = useMemo(() => structures.filter((item) => item.type !== "muscle" || item.groups?.includes("primary") === true).map((item) => item.id), [structures]);
  const regionOptions = useMemo(() => catalog.regions(), [catalog]);
  const [visibleIds, setVisibleIds] = useState<StructureId[]>(initialVisible);
  const [selectedId, setSelectedId] = useState<StructureId | null>(null);
  const [selectedSide, setSelectedSide] = useState<"left" | "right" | null>(null);
  const [selectionSideLabel, setSelectionSideLabel] = useState<StructureSide | null>(null);
  const [focusedId, setFocusedId] = useState<StructureId | null>(null);
  const [focusedRegionId, setFocusedRegionId] = useState<string | null>(null);
  const [hiddenTypes, setHiddenTypes] = useState<StructureType[]>([]);
  const [structureOffsets, setStructureOffsets] = useState<Partial<Record<StructureId, readonly [number, number, number]>>>({});
  const [typeFilter, setTypeFilter] = useState<StructureType | "all">("all");
  const [regionFilter, setRegionFilter] = useState("");
  const [interactionMode, setInteractionMode] = useState<InteractionMode>("rotate");
  const [codeTarget, setCodeTarget] = useState<PlaygroundCodeTarget>("typescript");
  const [codeOpen, setCodeOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [phase, setPhase] = useState<ViewerState["phase"]>("loading");
  const [statusMessage, setStatusMessage] = useState("Loading anatomy");
  const [progress, setProgress] = useState<ViewerAssetProgress | null>(null);
  const [locale, setLocale] = useState<PlaygroundLocale>("en");

  const filteredStructures = useMemo(() => structures.filter((item) => {
    if (typeFilter !== "all" && item.type !== typeFilter) return false;
    if (regionFilter && !item.regionIds.includes(regionFilter as typeof item.regionIds[number])) return false;
    return true;
  }), [regionFilter, structures, typeFilter]);
  const codeState: PlaygroundCodeState = { visibleStructureIds: visibleIds, hiddenTypes, selectedStructureId: selectedId, selectedSide, focusedStructureId: focusedId, focusedRegionId, interactionMode, structureOffsets };
  const code = useMemo(() => generatePlaygroundCode(codeState, codeTarget), [codeState, codeTarget]);

  function applyVisibility(next: StructureId[]): void {
    const unique = [...new Set(next)];
    setVisibleIds(unique);
    viewerRef.current?.setVisible(unique);
  }
  function toggleLayer(type: StructureType): void {
    const ids = structures.filter((item) => item.type === type).map((item) => item.id);
    const show = hiddenTypes.includes(type);
    setHiddenTypes((current) => show ? current.filter((entry) => entry !== type) : [...current, type]);
    applyVisibility(show ? [...visibleIds, ...ids] : visibleIds.filter((id) => !ids.includes(id)));
  }
  function toggleStructure(id: StructureId): void {
    applyVisibility(visibleIds.includes(id) ? visibleIds.filter((entry) => entry !== id) : [...visibleIds, id]);
  }
  function selectStructure(id: StructureId, side: "left" | "right" | null = null): void {
    setSelectedId(id); setSelectedSide(side); viewerRef.current?.selectStructure(id, side ? { side } : undefined);
  }
  function handleTypeFilterChange(next: StructureType | "all"): void {
    setTypeFilter(next);
    if (next === "all") {
      applyVisibility(initialVisible);
      setHiddenTypes([]);
      return;
    }
    const ids = structures.filter((item) => item.type === next).map((item) => item.id);
    applyVisibility(ids);
    setHiddenTypes(types.filter((type) => type !== next));
  }
  function reset(): void {
    setVisibleIds(initialVisible); setHiddenTypes([]); setSelectedId(null); setSelectedSide(null); setSelectionSideLabel(null); setFocusedId(null); setFocusedRegionId(null); setStructureOffsets({}); setTypeFilter("all"); setInteractionMode("rotate");
    viewerRef.current?.reset(); viewerRef.current?.setVisible(initialVisible); viewerRef.current?.setInteractionMode("rotate");
  }
  function handleSelectionGroup(next: ViewerSelectionGroup): void {
    const first = next[0];
    setSelectedId(first?.structure.id ?? null); setSelectionSideLabel(first?.side ?? null); setSelectedSide(first?.side === "left" || first?.side === "right" ? first.side : null);
  }
  function handleLocaleChange(nextLocale: PlaygroundLocale): void {
    setLocale(nextLocale);
    viewerRef.current?.setLocale(nextLocale);
  }
  function selectionStatus(): string {
    if (!selectedId) return "None";
    const side = selectionSideLabel === "left" ? "Left" : selectionSideLabel === "right" ? "Right" : selectionSideLabel === "bilateral" ? "Bilateral" : selectionSideLabel === "none" ? "Midline" : "Whole structure";
    return `${catalog.label(selectedId, locale)} · ${side}`;
  }
  async function copyCode(): Promise<void> {
    await navigator.clipboard.writeText(code); setCopied(true); window.setTimeout(() => setCopied(false), 1400);
  }

  return <div className="site-page playground-page"><SiteHeader /><main>
    <section className="playground-intro page-width" aria-labelledby="playground-title"><div><p className="section-kicker">Somakine / playground</p><h1 id="playground-title">Compose an anatomy scene.</h1><p className="playground-lede">Map the data pack to viewer controls, inspect structures, and copy the integration code for your host application.</p></div><dl className="playground-intro-meta"><div><dt>Explore</dt><dd>Layers, regions, and structures</dd></div><div><dt>Integrate</dt><dd>TypeScript, React, or Vue output</dd></div></dl></section>
    <section className="playground-frame page-width" aria-labelledby="playground-frame-title"><header className="playground-frame-header"><div><span className="control-label">Interactive workspace</span><h2 id="playground-frame-title">BodyParts3D / musculoskeletal</h2></div><div className="playground-frame-actions"><div className="playground-locale-switcher" role="group" aria-label="Model language">{localeOptions.map((option) => <button key={option.value} type="button" className={locale === option.value ? "is-active" : ""} aria-pressed={locale === option.value} onClick={() => handleLocaleChange(option.value)}>{option.label}</button>)}</div><span className="playground-state">{phase === "ready" ? "Model ready" : "Loading model"}</span><button className="playground-button" type="button" onClick={reset}>Reset</button></div></header>
      <div className="playground-workspace">
        <aside className="playground-panel playground-controls-panel" aria-label="Scene controls"><div className="playground-panel-heading"><span className="control-label">Layers</span><strong>{visibleIds.length} visible structures</strong></div><div className="playground-layer-list">{types.map((type) => <div className={`playground-layer-row${typeFilter === type ? " is-active" : ""}`} key={type} role="button" tabIndex={0} aria-pressed={typeFilter === type} onClick={() => handleTypeFilterChange(type)} onKeyDown={(event) => { if (event.target !== event.currentTarget) return; if (event.key === "Enter" || event.key === " ") { event.preventDefault(); handleTypeFilterChange(type); } }}><span className="playground-layer-name"><span className="playground-layer-dot" data-type={type} />{typeLabels[type]}<small>{structures.filter((item) => item.type === type).length}</small></span><button className="playground-icon-button" type="button" aria-label={`${hiddenTypes.includes(type) ? "Show" : "Hide"} ${typeLabels[type]}`} aria-pressed={!hiddenTypes.includes(type)} onClick={(event) => { event.stopPropagation(); toggleLayer(type); }}>{hiddenTypes.includes(type) ? "○" : "●"}</button></div>)}</div><label className="playground-field"><span>Region</span><select value={regionFilter} onChange={(event) => { const nextRegion = event.target.value as RegionId; setRegionFilter(nextRegion); setFocusedRegionId(nextRegion || null); if (nextRegion) viewerRef.current?.focusRegion(nextRegion); }}><option value="">All regions</option>{regionOptions.map((region) => <option key={region.id} value={region.id}>{catalog.label(region.id, locale)}</option>)}</select></label><div className="playground-panel-note"><span className="control-label">Interaction</span><div className="playground-segmented">{(["rotate", "pan", "move"] as InteractionMode[]).map((mode) => <button key={mode} type="button" className={interactionMode === mode ? "is-active" : ""} onClick={() => { setInteractionMode(mode); viewerRef.current?.setInteractionMode(mode); }}>{mode}</button>)}</div><p>Move mode writes structure offsets into the generated scene.</p></div></aside>
        <div className="playground-viewport"><SomakineViewer ref={viewerRef} dataset={bodyParts3DMusculoskeletal} locale={locale} accessibleLabel="Somakine interactive anatomy model" background={null} initialVisibleStructureIds={initialVisible} initialViewDirection={[0.3, -1, 0.18]} initialViewUp={[0, 0, 1]} zoomLimits={{ initialDistanceFactor: 0.8, minDistanceFactor: 0.58, maxDistanceFactor: 1.35 }} loading={{ mode: "visible", concurrency: 3 }} onStateChange={(state) => { setPhase(state.phase); setStatusMessage(state.message); }} onAssetProgress={setProgress} onSelectionGroup={handleSelectionGroup} onStructureTransformChange={(change: StructureTransformChange) => setStructureOffsets((current) => ({ ...current, [change.structureId]: change.offset }))} onError={() => { setPhase("error"); setStatusMessage("WebGL renderer unavailable"); }} style={{ height: "100%" }} /><div className="playground-viewport-status" role="status" aria-live="polite">{phase === "ready" ? "Ready" : progress && progress.total > 0 ? `${progress.completed}/${progress.total} assets ready` : "Preparing assets"}</div></div>
        <aside className="playground-panel playground-inspector-panel" aria-label="Structure inspector"><div className="playground-panel-heading"><span className="control-label">Structure inspector</span><strong>{filteredStructures.length} structures</strong></div><div className="playground-structure-list">{filteredStructures.map((item) => { const isVisible = visibleIds.includes(item.id); const isSelected = selectedId === item.id; const label = catalog.label(item.id, locale); return <div className={`playground-structure-row${isSelected ? " is-selected" : ""}`} key={item.id}><button className="playground-structure-main" type="button" onClick={() => selectStructure(item.id)}><span>{label}</span><small>{item.type} · {catalog.representation(item.id)?.mode ?? "unavailable"}</small></button><button className="playground-icon-button" type="button" aria-label={`${isVisible ? "Hide" : "Show"} ${label}`} aria-pressed={isVisible} onClick={() => toggleStructure(item.id)}>{isVisible ? "●" : "○"}</button><button className="playground-focus-button" type="button" onClick={() => { setFocusedId(item.id); viewerRef.current?.focusStructure(item.id); }} aria-label={`Focus ${label}`}>↗</button></div>; })}</div></aside>
      </div>
      <section className="playground-status-bar" aria-label="Model operation status"><div className="playground-status-item playground-status-primary"><span className="control-label">Model status</span><strong>{statusMessage}</strong></div><div className="playground-status-item"><span className="control-label">Interaction</span><strong>{interactionMode}</strong></div><div className="playground-status-item"><span className="control-label">Visible</span><strong>{visibleIds.length} structures</strong></div><div className="playground-status-item"><span className="control-label">Selection</span><strong>{selectionStatus()}</strong></div></section>
      <section className={`playground-code-drawer${codeOpen ? " is-open" : ""}`} aria-label="Generated integration code"><header><div><span className="control-label">Integration surface</span><h3>Start from one container.</h3></div><div className="playground-code-actions"><div className="playground-code-tabs" role="tablist" aria-label="Code target">{(["typescript", "react", "vue"] as PlaygroundCodeTarget[]).map((target) => <button key={target} type="button" role="tab" aria-selected={codeTarget === target} className={codeTarget === target ? "is-active" : ""} onClick={() => { setCodeTarget(target); setCodeOpen(true); }}>{target === "typescript" ? "TypeScript" : target[0].toUpperCase() + target.slice(1)}</button>)}</div><button className="playground-button" type="button" onClick={() => setCodeOpen((open) => !open)}>{codeOpen ? "Close code" : "View code"}</button></div></header>{codeOpen ? <div className="playground-code-body"><pre><code>{code}</code></pre><button className="playground-copy-button" type="button" onClick={copyCode}>{copied ? "Copied" : "Copy code"}</button><p>Generated from the current scene state. Hover and transient selection feedback are intentionally not included.</p></div> : null}</section>
    </section>
  </main><SiteFooter /></div>;
}
