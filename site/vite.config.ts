import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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
const repoRoot = fileURLToPath(new URL("../", import.meta.url));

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

export default defineConfig({
  plugins: [rawDocumentationPlugin(), react(), tailwindcss()],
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
