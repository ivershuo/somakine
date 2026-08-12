import { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import GithubSlugger from "github-slugger";
import ts from "typescript";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const docsRoot = join(repoRoot, "docs");
const fenceMarker = String.fromCharCode(96);
const failures = [];
const metrics = {
  localLinks: 0,
  packageImports: 0,
  compiledExamples: 0,
  memberReferences: 0,
};

const packageDeclarations = new Map([
  ["@somakine/core", "packages/core/dist/index.d.ts"],
  ["@somakine/viewer", "packages/viewer/dist/index.d.ts"],
  ["@somakine/react", "packages/react/dist/index.d.ts"],
  ["@somakine/vue", "packages/vue/dist/index.d.ts"],
  ["@somakine/cli", "packages/cli/dist/index.d.ts"],
  ["@somakine/bodyparts3d", "packages/bodyparts3d/dist/index.d.ts"],
  ["@somakine/musculoskeletal-basic", "data-packs/musculoskeletal-basic/dist/index.d.ts"],
  [
    "@somakine/bodyparts3d-musculoskeletal",
    "data-packs/bodyparts3d-musculoskeletal/dist/index.d.ts",
  ],
]);

const ambientDeclarations = new Map([
  ["container", "declare const container: HTMLElement;"],
  ["pack", 'declare const pack: import("@somakine/core").DataPack;'],
  ["basePack", 'declare const basePack: import("@somakine/core").DataPack;'],
  ["kneeExtension", 'declare const kneeExtension: import("@somakine/core").DataExtension;'],
  ["extension", 'declare const extension: import("@somakine/core").DataExtension;'],
  ["value", "declare const value: unknown;"],
  ["unknownValue", "declare const unknownValue: unknown;"],
  ["showFormErrors", "declare function showFormErrors(issues: readonly unknown[]): void;"],
  ["spinner", "declare const spinner: { hidden: boolean };"],
  [
    "panel",
    "declare const panel: { title: HTMLElement; id: HTMLElement; coverage: HTMLElement; count: HTMLElement };",
  ],
  ["assetResolver", 'declare const assetResolver: import("@somakine/viewer").AssetResolver;'],
  [
    "resolvePackAsset",
    'declare const resolvePackAsset: import("@somakine/viewer").AssetResolver;',
  ],
  ["regions", 'declare const regions: import("@somakine/core").Region[];'],
  ["structures", 'declare const structures: import("@somakine/core").Structure[];'],
  ["relations", 'declare const relations: import("@somakine/core").Relation[];'],
  ["assets", 'declare const assets: import("@somakine/core").GltfAsset[];'],
  ["meshInstances", 'declare const meshInstances: import("@somakine/core").MeshInstance[];'],
  [
    "representations",
    'declare const representations: import("@somakine/core").Representation[];',
  ],
  ["locales", 'declare const locales: import("@somakine/core").LocalePack[];'],
]);

function report(message) {
  failures.push(message);
}

function repoRelative(path) {
  return relative(repoRoot, path).split(sep).join("/");
}

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}

async function collectMarkdownFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectMarkdownFiles(path)));
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      files.push(path);
    }
  }
  return files.sort();
}

function publicDocumentationPath(sourcePath) {
  const normalized = sourcePath.split(sep).join("/");
  return (
    !normalized.includes("/internal/") &&
    !normalized.includes("/private/") &&
    !basename(normalized).startsWith("_")
  );
}

function lineAt(content, index) {
  return content.slice(0, index).split("\n").length;
}

function plainHeading(value) {
  return value
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(new RegExp("[" + String.fromCharCode(96) + "*_~]", "g"), "")
    .replace(/\s+#+\s*$/, "")
    .trim();
}

function headingSlugs(content) {
  const slugger = new GithubSlugger();
  const slugs = new Set();
  for (const match of content.matchAll(/^#{1,6}\s+(.+?)\s*$/gm)) {
    slugs.add(slugger.slug(plainHeading(match[1] ?? "")));
  }
  return slugs;
}

function extractCodeBlocks(content) {
  const pattern = new RegExp(
    "^" +
      fenceMarker +
      "{3}([^\\n]*)\\n([\\s\\S]*?)^" +
      fenceMarker +
      "{3}[ \\t]*$",
    "gm",
  );
  const blocks = [];
  for (const match of content.matchAll(pattern)) {
    const info = (match[1] ?? "").trim();
    const language = (info.split(/\s+/)[0] ?? "text").toLowerCase();
    const body = match[2] ?? "";
    const script =
      language === "vue"
        ? body.match(/<script\b[^>]*>([\s\S]*?)<\/script>/i)?.[1] ?? ""
        : body;
    blocks.push({
      language,
      body,
      code: script,
      startLine: lineAt(content, match.index ?? 0),
      index: blocks.length + 1,
    });
  }
  return blocks;
}

function extractPackageImports(code) {
  const pattern =
    /\bfrom\s*["'](@somakine\/[^"']+)["']|\bimport\s*(?:\(\s*)?["'](@somakine\/[^"']+)["']/g;
  const packages = [];
  for (const match of code.matchAll(pattern)) {
    const packageName = match[1] ?? match[2];
    if (packageName && !packages.includes(packageName)) packages.push(packageName);
  }
  return packages;
}

function hasLocalDeclaration(code, name) {
  const pattern = new RegExp(
    "\\b(?:const|let|var|function|class|interface|type|enum)\\s+" + name + "\\b",
  );
  return pattern.test(code);
}

function preludeFor(code) {
  return [...ambientDeclarations]
    .filter(([name]) => !hasLocalDeclaration(code, name))
    .map(([, declaration]) => declaration)
    .join("\n");
}

function interfaceMembers(declaration, name) {
  const pattern = new RegExp(
    "(?:export\\s+)?(?:interface|class)\\s+" +
      name +
      "\\b[^\\{]*\\{([\\s\\S]*?)(?:\\r?\\n\\}|$)",
  );
  const body = declaration.match(pattern)?.[1] ?? "";
  const members = new Set();
  const memberPattern =
    /^\s*(?:readonly\s+)?([A-Za-z_$][\w$]*)\s*(?:<[^;\n]+>)?\s*(?=\(|:|;|=)/gm;
  for (const match of body.matchAll(memberPattern)) {
    if (match[1]) members.add(match[1]);
  }
  return members;
}

function memberReferences(code) {
  const pattern = /\b(viewer|catalog)(?:\.(?:current|value))?\??\.(\w+)/g;
  return [...code.matchAll(pattern)].map((match) => ({
    receiver: match[1],
    member: match[2],
    index: match.index ?? 0,
  }));
}

async function checkManifest(publicDocumentation) {
  const manifestPath = join(repoRoot, "site/src/lib/documentation-manifest.ts");
  const content = await readFile(manifestPath, "utf8");
  const pattern = /\{\s*route:\s*"([^"]+)"\s*,\s*sourcePath:\s*"([^"]+)"/g;
  const entries = [...content.matchAll(pattern)].map((match) => ({
    route: match[1],
    sourcePath: match[2],
  }));

  if (entries.length === 0) {
    report("site/src/lib/documentation-manifest.ts does not contain any documentation entries");
    return { entries, sourceSet: new Set() };
  }

  const routes = new Set();
  const sources = new Set();
  for (const entry of entries) {
    if (routes.has(entry.route)) report("duplicate documentation route: " + entry.route);
    if (sources.has(entry.sourcePath)) {
      report("duplicate documentation source: " + entry.sourcePath);
    }
    routes.add(entry.route);
    sources.add(entry.sourcePath);

    if (!entry.sourcePath.startsWith("docs/")) {
      report("documentation source must live under docs/: " + entry.sourcePath);
      continue;
    }
    if (!publicDocumentation.has(entry.sourcePath)) {
      report("manifest source does not exist or is not public: " + entry.sourcePath);
    }

    const expectedRawRoute = "/docs/raw/" + entry.sourcePath.slice("docs/".length);
    if (entry.route !== "/docs" && !entry.route.startsWith("/docs/")) {
      report("documentation route must live under /docs: " + entry.route);
    }
    if (entry.sourcePath.includes("RELEASING.md")) {
      report("internal release instructions must not be in the public documentation manifest");
    }
    if (entry.route === expectedRawRoute) {
      report("documentation page route conflicts with its raw route: " + entry.route);
    }
  }

  for (const sourcePath of publicDocumentation) {
    if (!sources.has(sourcePath)) {
      report("public Markdown file is missing from the documentation manifest: " + sourcePath);
    }
  }

  return { entries, sourceSet: sources };
}

async function checkLinks(markdownFiles) {
  const linkPattern =
    /!?\[[^\]]*\]\((<[^>\n]+>|[^)\s]+)(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\)/g;
  const files = [join(repoRoot, "README.md"), ...markdownFiles];

  for (const file of files) {
    const sourcePath = repoRelative(file);
    const content = await readFile(file, "utf8");
    for (const match of content.matchAll(linkPattern)) {
      let target = match[1] ?? "";
      if (target.startsWith("<") && target.endsWith(">")) target = target.slice(1, -1);
      if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(target)) continue;

      metrics.localLinks += 1;
      const linkLine = lineAt(content, match.index ?? 0);
      const hashIndex = target.indexOf("#");
      const pathPart = hashIndex >= 0 ? target.slice(0, hashIndex) : target;
      const anchor = hashIndex >= 0 ? target.slice(hashIndex + 1) : "";
      const pathWithoutQuery = pathPart.split("?", 1)[0] ?? "";
      const targetRelative = pathWithoutQuery
        ? pathWithoutQuery.startsWith("/")
          ? pathWithoutQuery.slice(1)
          : join(dirname(sourcePath), pathWithoutQuery)
        : sourcePath;
      const targetPath = resolve(repoRoot, targetRelative);
      const repoRootPrefix = repoRoot.endsWith(sep) ? repoRoot : repoRoot + sep;

      if (targetPath !== repoRoot && !targetPath.startsWith(repoRootPrefix)) {
        report(sourcePath + ":" + linkLine + " links outside the repository: " + target);
        continue;
      }
      if (!(await exists(targetPath))) {
        report(sourcePath + ":" + linkLine + " links to a missing file: " + target);
        continue;
      }
      if (anchor) {
        const targetContent = await readFile(targetPath, "utf8");
        if (!headingSlugs(targetContent).has(decodeURIComponent(anchor))) {
          report(sourcePath + ":" + linkLine + " links to a missing anchor: " + target);
        }
      }
    }
  }
}

async function checkPackageDeclarations() {
  for (const [packageName, declarationPath] of packageDeclarations) {
    if (!(await exists(join(repoRoot, declarationPath)))) {
      report(
        "missing built declaration for " +
          packageName +
          ": " +
          declarationPath +
          " (run npm run build:packages first)",
      );
    }
  }
}

async function compileExamples(markdownFiles) {
  const examples = [];
  const typescriptLanguages = new Set(["ts", "tsx", "typescript", "vue"]);

  for (const file of markdownFiles) {
    const sourcePath = repoRelative(file);
    const content = await readFile(file, "utf8");
    for (const block of extractCodeBlocks(content)) {
      if (!typescriptLanguages.has(block.language)) continue;
      const packages = extractPackageImports(block.code);
      if (packages.length === 0) continue;
      for (const packageName of packages) {
        metrics.packageImports += 1;
        if (!packageDeclarations.has(packageName)) {
          report(
            sourcePath +
              ":" +
              block.startLine +
              " imports an unknown Somakine package: " +
              packageName,
          );
        }
      }

      const extension = block.language === "tsx" ? "tsx" : "ts";
      examples.push({
        sourcePath,
        block,
        code: preludeFor(block.code) + "\n" + block.code,
        extension,
      });
    }
  }

  if (examples.length === 0) return;
  metrics.compiledExamples = examples.length;

  const tempDirectory = await mkdtemp(join(repoRoot, ".docs-check-"));
  const sourceFiles = [];
  const sourceMetadata = new Map();

  try {
    for (const [index, example] of examples.entries()) {
      const safeName =
        String(index + 1).padStart(3, "0") +
        "-" +
        example.sourcePath.replace(/[^A-Za-z0-9_.-]+/g, "_") +
        "-" +
        example.block.index +
        "." +
        example.extension;
      const path = join(tempDirectory, safeName);
      await writeFile(path, example.code, "utf8");
      sourceFiles.push(path);
      sourceMetadata.set(path, example);
    }

    const options = {
      allowJs: false,
      esModuleInterop: true,
      forceConsistentCasingInFileNames: true,
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
      noEmit: true,
      skipLibCheck: true,
      strict: true,
      target: ts.ScriptTarget.ES2022,
      types: ["node", "react"],
    };
    const program = ts.createProgram(sourceFiles, options);
    const diagnostics = ts.getPreEmitDiagnostics(program);
    for (const diagnostic of diagnostics) {
      const file = diagnostic.file;
      const metadata = file ? sourceMetadata.get(file.fileName) : undefined;
      const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n");
      if (!metadata) {
        report("documentation example compiler error: " + message);
        continue;
      }
      const position = file.getLineAndCharacterOfPosition(diagnostic.start ?? 0);
      const docsLine = metadata.block.startLine + position.line + 1;
      report(metadata.sourcePath + ":" + docsLine + " code example: " + message);
    }
  } finally {
    await rm(tempDirectory, { force: true, recursive: true });
  }
}

async function checkMemberReferences(markdownFiles) {
  const viewerDeclaration = await readFile(
    join(repoRoot, "packages/viewer/dist/index.d.ts"),
    "utf8",
  );
  const reactDeclaration = await readFile(
    join(repoRoot, "packages/react/dist/types.d.ts"),
    "utf8",
  );
  const vueDeclaration = await readFile(
    join(repoRoot, "packages/vue/dist/types.d.ts"),
    "utf8",
  );
  const coreDeclaration = await readFile(
    join(repoRoot, "packages/core/dist/catalog.d.ts"),
    "utf8",
  );
  const viewerMembers = new Set([
    ...interfaceMembers(viewerDeclaration, "SomakineViewer"),
    ...interfaceMembers(reactDeclaration, "SomakineViewerHandle"),
    ...interfaceMembers(vueDeclaration, "SomakineViewerHandle"),
  ]);
  const catalogMembers = interfaceMembers(coreDeclaration, "SomakineCatalog");

  for (const file of markdownFiles) {
    const sourcePath = repoRelative(file);
    const content = await readFile(file, "utf8");
    for (const block of extractCodeBlocks(content)) {
      if (!["ts", "tsx", "typescript", "vue", "js", "jsx"].includes(block.language)) {
        continue;
      }
      for (const reference of memberReferences(block.body)) {
        metrics.memberReferences += 1;
        const members = reference.receiver === "catalog" ? catalogMembers : viewerMembers;
        if (!members.has(reference.member)) {
          const line = block.startLine + lineAt(block.body, reference.index);
          report(
            sourcePath +
              ":" +
              line +
              " references missing " +
              reference.receiver +
              " member: " +
              reference.member,
          );
        }
      }
    }
  }
}

async function main() {
  const markdownFiles = await collectMarkdownFiles(docsRoot);
  const publicDocumentation = new Set(
    markdownFiles
      .map(repoRelative)
      .filter(publicDocumentationPath),
  );

  await checkPackageDeclarations();
  await checkManifest(publicDocumentation);
  await checkLinks(markdownFiles);
  await compileExamples(markdownFiles);
  await checkMemberReferences(markdownFiles);

  if (failures.length > 0) {
    console.error("Documentation consistency check failed:");
    for (const failure of failures) console.error("  - " + failure);
    process.exitCode = 1;
    return;
  }

  console.log(
    "Documentation consistency check passed: " +
      publicDocumentation.size +
      " documents, " +
      metrics.localLinks +
      " local links, " +
      metrics.packageImports +
      " package imports, " +
      metrics.compiledExamples +
      " compiled examples, " +
      metrics.memberReferences +
      " API member references.",
  );
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
