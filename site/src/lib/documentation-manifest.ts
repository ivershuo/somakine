export type DocumentationGroup = "Guides" | "API reference";

export interface DocumentationDefinition {
  route: string;
  sourcePath: string;
  label: string;
  group: DocumentationGroup;
}

export const documentationManifest: readonly DocumentationDefinition[] = [
  { route: "/docs", sourcePath: "docs/API.md", label: "Developer guide", group: "Guides" },
  { route: "/docs/architecture", sourcePath: "docs/ARCHITECTURE.md", label: "Architecture", group: "Guides" },
  { route: "/docs/schema", sourcePath: "docs/SCHEMA.md", label: "Schema", group: "Guides" },
  { route: "/docs/data-extensions", sourcePath: "docs/DATA_EXTENSIONS.md", label: "Data extensions", group: "Guides" },
  { route: "/docs/api/core", sourcePath: "docs/api/core.md", label: "@somakine/core", group: "API reference" },
  { route: "/docs/api/viewer", sourcePath: "docs/api/viewer.md", label: "@somakine/viewer", group: "API reference" },
  { route: "/docs/api/react", sourcePath: "docs/api/react.md", label: "@somakine/react", group: "API reference" },
  { route: "/docs/api/vue", sourcePath: "docs/api/vue.md", label: "@somakine/vue", group: "API reference" },
  { route: "/docs/api/cli", sourcePath: "docs/api/cli.md", label: "@somakine/cli", group: "API reference" },
  { route: "/docs/api/bodyparts3d", sourcePath: "docs/api/bodyparts3d.md", label: "@somakine/bodyparts3d", group: "API reference" },
  { route: "/docs/api/data-packs", sourcePath: "docs/api/data-packs.md", label: "Published data packs", group: "API reference" },
];

export const githubDocumentationBase = "https://github.com/ivershuo/somakine/blob/main/";

export function rawDocumentationRoute(sourcePath: string): string {
  return `/docs/raw/${sourcePath.replace(/^docs\//, "")}`;
}

export function githubDocumentationUrl(sourcePath: string): string {
  return `${githubDocumentationBase}${sourcePath}`;
}
