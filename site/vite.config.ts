import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const dataPackPublicDir = fileURLToPath(
  new URL("../data-packs/bodyparts3d-musculoskeletal/public", import.meta.url),
);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  publicDir: dataPackPublicDir,
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
