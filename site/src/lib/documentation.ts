import GithubSlugger from "github-slugger";

import {
  documentationManifest,
  githubDocumentationUrl,
  rawDocumentationRoute,
  type DocumentationDefinition,
} from "@/lib/documentation-manifest";

const rawDocuments = import.meta.glob("../../../docs/**/*.md", {
  eager: true,
  query: "?raw",
  import: "default",
}) as Record<string, string>;

export interface DocumentHeading {
  depth: 2 | 3;
  id: string;
  text: string;
}

export interface DocumentationEntry extends DocumentationDefinition {
  title: string;
  content: string;
  headings: readonly DocumentHeading[];
  githubUrl: string;
  rawRoute: string;
}

function sourceKey(key: string): string {
  const marker = key.indexOf("docs/");
  return marker >= 0 ? key.slice(marker) : key.replace(/^\.\//, "");
}

function plainHeading(value: string): string {
  return value
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[`*_~]/g, "")
    .replace(/\s+#+\s*$/, "")
    .trim();
}

function parseDocument(content: string): { title: string; headings: readonly DocumentHeading[] } {
  const slugger = new GithubSlugger();
  const headings: DocumentHeading[] = [];
  let title = "Documentation";

  for (const match of content.matchAll(/^(#{1,3})\s+(.+?)\s*$/gm)) {
    const depth = match[1]?.length;
    const text = plainHeading(match[2] ?? "");
    const id = slugger.slug(text);
    if (depth === 1) title = text;
    if (depth === 2 || depth === 3) headings.push({ depth, id, text });
  }

  return { title, headings };
}

const sourceDocuments = Object.fromEntries(
  Object.entries(rawDocuments).map(([key, content]) => [sourceKey(key), content]),
);

export const documents: readonly DocumentationEntry[] = documentationManifest.map((definition) => {
  const content = sourceDocuments[definition.sourcePath];
  if (content === undefined) throw new Error(`Missing documentation source: ${definition.sourcePath}`);
  return {
    ...definition,
    content,
    ...parseDocument(content),
    githubUrl: githubDocumentationUrl(definition.sourcePath),
    rawRoute: rawDocumentationRoute(definition.sourcePath),
  };
});

const documentByRoute = new Map(documents.map((document) => [document.route, document]));
const routeBySource = new Map(documents.map((document) => [document.sourcePath, document.route]));

export const documentationNavigation = [
  {
    label: "Guides",
    entries: documents.filter((document) => document.group === "Guides"),
  },
  {
    label: "API reference",
    entries: documents.filter((document) => document.group === "API reference"),
  },
] as const;

export function documentForRoute(route: string): DocumentationEntry | undefined {
  return documentByRoute.get(route);
}

function normalizeSourcePath(path: string): string {
  const parts: string[] = [];
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.join("/");
}

export function resolveDocumentationHref(
  href: string | undefined,
  sourcePath: string,
  currentRoute: string,
): string | undefined {
  if (!href) return href;
  if (href.startsWith("#")) return `${currentRoute}${href}`;
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(href)) return href;

  const [target, hash] = href.split("#", 2);
  const sourceDirectory = sourcePath.slice(0, sourcePath.lastIndexOf("/"));
  const targetSource = normalizeSourcePath(`${sourceDirectory}/${target}`);
  const route = routeBySource.get(targetSource);
  if (!route) return href;
  return hash ? `${route}#${hash}` : route;
}
