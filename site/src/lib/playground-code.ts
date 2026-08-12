import type { InteractionMode } from "@somakine/viewer";
import type { StructureId, StructureType } from "@somakine/core";

export type PlaygroundCodeTarget = "typescript" | "react" | "vue";

export interface PlaygroundCodeState {
  visibleStructureIds: readonly StructureId[];
  hiddenTypes: readonly StructureType[];
  selectedStructureId: StructureId | null;
  selectedSide: "left" | "right" | null;
  focusedStructureId: StructureId | null;
  focusedRegionId: string | null;
  interactionMode: InteractionMode;
  structureOffsets: Partial<Record<StructureId, readonly [number, number, number]>>;
}

const types: readonly StructureType[] = ["bone", "joint", "ligament", "muscle", "tendon", "skin"];

function literal(value: unknown): string {
  return JSON.stringify(value);
}

function commands(state: PlaygroundCodeState): string[] {
  const output: string[] = [];
  if (state.visibleStructureIds.length > 0) output.push(`viewer.setVisible(${literal(state.visibleStructureIds)});`);
  for (const type of types) {
    if (state.hiddenTypes.includes(type)) output.push(`viewer.setLayerVisibility(${literal(type)}, false);`);
  }
  if (state.interactionMode !== "rotate") output.push(`viewer.setInteractionMode(${literal(state.interactionMode)});`);
  if (state.focusedRegionId) output.push(`viewer.focusRegion(${literal(state.focusedRegionId)});`);
  if (state.focusedStructureId) {
    const side = state.selectedSide ? `, { side: ${literal(state.selectedSide)} }` : "";
    output.push(`viewer.focusStructure(${literal(state.focusedStructureId)}${side});`);
  }
  if (state.selectedStructureId) {
    const side = state.selectedSide ? `, { side: ${literal(state.selectedSide)} }` : "";
    output.push(`viewer.selectStructure(${literal(state.selectedStructureId)}${side});`);
  }
  for (const [id, offset] of Object.entries(state.structureOffsets)) {
    if (offset) output.push(`viewer.setStructureOffset(${literal(id)}, ${literal(offset)});`);
  }
  return output;
}

export function generatePlaygroundCode(state: PlaygroundCodeState, target: PlaygroundCodeTarget): string {
  const body = commands(state).map((line) => `  ${line}`).join("\n") || "  // Adjust the controls to generate viewer calls";
  if (target === "typescript") {
    return [
      'import { createSomakine } from "@somakine/viewer";',
      'import { bodyParts3DMusculoskeletal } from "@somakine/bodyparts3d-musculoskeletal";',
      "",
      'const container = document.querySelector<HTMLElement>("#somakine-viewer");',
      'if (!container) throw new Error("Viewer container not found");',
      "",
      "const viewer = await createSomakine(container, {",
      "  dataset: bodyParts3DMusculoskeletal,",
      '  accessibleLabel: "Interactive anatomy model",',
      "  background: null,",
      "  initialViewDirection: [0.3, -1, 0.18],",
      "  initialViewUp: [0, 0, 1],",
      "});",
      "",
      body,
    ].join("\n") + "\n";
  }
  if (target === "react") {
    return `import { useEffect, useRef } from "react";\nimport { SomakineViewer, type SomakineViewerHandle } from "@somakine/react";\nimport { bodyParts3DMusculoskeletal } from "@somakine/bodyparts3d-musculoskeletal";\n\nexport function AnatomyScene() {\n  const viewerRef = useRef<SomakineViewerHandle>(null);\n\n  useEffect(() => {\n    const viewer = viewerRef.current;\n    if (!viewer) return;\n${commands(state).map((line) => `    ${line}`).join("\n") || "    // Adjust the controls to generate viewer calls"}\n  }, []);\n\n  return (\n    <SomakineViewer\n      ref={viewerRef}\n      dataset={bodyParts3DMusculoskeletal}\n      accessibleLabel="Interactive anatomy model"\n      background={null}\n    />\n  );\n}\n`;
  }
  return `<template>\n  <SomakineViewer ref="viewer" :dataset="bodyParts3DMusculoskeletal" background="" accessible-label="Interactive anatomy model" />\n</template>\n\n<script setup lang="ts">\nimport { onMounted, ref } from "vue";\nimport { SomakineViewer } from "@somakine/vue";\nimport { bodyParts3DMusculoskeletal } from "@somakine/bodyparts3d-musculoskeletal";\n\nconst viewer = ref<InstanceType<typeof SomakineViewer> | null>(null);\nonMounted(() => {\n  const instance = viewer.value;\n  if (!instance) return;\n${commands(state).map((line) => `  ${line}`).join("\n") || "  // Adjust the controls to generate viewer calls"}\n});\n</script>\n`;
}
