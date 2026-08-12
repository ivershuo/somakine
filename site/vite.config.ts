import { readFileSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

import {
  documentationManifest,
  rawDocumentationRoute,
} from "./src/lib/documentation-manifest";

const dataPackPublicDir = fileURLToPath(
  new URL("../data-packs/bodyparts3d-musculoskeletal/public", import.meta.url),
);
const sitePublicDir = fileURLToPath(new URL("./public", import.meta.url));
const repoRoot = fileURLToPath(new URL("../", import.meta.url));

const publicMimeTypes: Record<string, string> = {
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
};

const rawDocumentationFiles = documentationManifest.map((document) => ({
  route: rawDocumentationRoute(document.sourcePath),
  filePath: resolve(repoRoot, document.sourcePath),
}));

function rawDocumentationPlugin(): Plugin {
  return {
    name: "somakine-raw-documentation",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        let requestPath: string;
        try {
          requestPath = decodeURIComponent((request.url ?? "").split("?", 1)[0] ?? "");
        } catch {
          next();
          return;
        }

        const document = rawDocumentationFiles.find((item) => item.route === requestPath);
        if (!document) {
          next();
          return;
        }

        try {
          const content = readFileSync(document.filePath, "utf8");
          response.statusCode = 200;
          response.setHeader("Content-Type", "text/markdown; charset=utf-8");
          response.setHeader("Cache-Control", "no-cache");
          response.end(request.method === "HEAD" ? undefined : content);
        } catch (error) {
          next(error);
        }
      });
    },
    generateBundle() {
      for (const document of rawDocumentationFiles) {
        this.emitFile({
          type: "asset",
          fileName: document.route.replace(/^\//, ""),
          source: readFileSync(document.filePath, "utf8"),
        });
      }
    },
  };
}

function sitePublicPlugin(): Plugin {
  return {
    name: "somakine-site-public",
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        if (request.method !== "GET" && request.method !== "HEAD") {
          next();
          return;
        }

        const filePath = resolveSitePublicFile(request.url);
        if (!filePath) {
          next();
          return;
        }

        try {
          const fileStats = await stat(filePath);
          if (!fileStats.isFile()) {
            next();
            return;
          }

          const extension = filePath.slice(filePath.lastIndexOf(".")).toLowerCase();
          response.statusCode = 200;
          response.setHeader("Content-Type", publicMimeTypes[extension] ?? "application/octet-stream");
          response.setHeader("Cache-Control", "no-cache");
          response.end(request.method === "HEAD" ? undefined : await readFile(filePath));
        } catch (error) {
          if (error instanceof Error && "code" in error && error.code === "ENOENT") {
            next();
            return;
          }
          next(error);
        }
      });
    },
    async generateBundle() {
      for (const file of await collectPublicFiles(sitePublicDir)) {
        this.emitFile({
          type: "asset",
          fileName: file.relativePath,
          source: await readFile(file.absolutePath),
        });
      }
    },
  };
}

function resolveSitePublicFile(requestUrl: string | undefined): string | null {
  let pathname: string;
  try {
    pathname = decodeURIComponent((requestUrl ?? "").split("?", 1)[0] ?? "");
  } catch {
    return null;
  }

  const relativePath = pathname.replace(/^\/+/, "");
  if (!relativePath || relativePath.includes("\0")) return null;

  const root = resolve(sitePublicDir);
  const filePath = resolve(root, relativePath);
  return filePath === root || !filePath.startsWith(`${root}${sep}`) ? null : filePath;
}

interface PublicFile {
  absolutePath: string;
  relativePath: string;
}

async function collectPublicFiles(directory: string, prefix = ""): Promise<PublicFile[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: PublicFile[] = [];

  for (const entry of entries) {
    if (entry.name === ".DS_Store") continue;
    const absolutePath = resolve(directory, entry.name);
    const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...await collectPublicFiles(absolutePath, relativePath));
    } else if (entry.isFile()) {
      files.push({ absolutePath, relativePath });
    }
  }

  return files;
}

export default defineConfig({
  plugins: [rawDocumentationPlugin(), sitePublicPlugin(), react(), tailwindcss()],
  publicDir: dataPackPublicDir,
  server: {
    fs: {
      allow: [repoRoot],
    },
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
