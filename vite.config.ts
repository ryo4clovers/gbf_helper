import { copyFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const local = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig(({ mode }) => {
  const connector = mode === "connector";
  const input: Record<string, string> = connector
    ? {
        popup: local("./apps/connector/src/popup.jsx"),
        "af-panel": local("./apps/connector/src/af-panel.jsx"),
        viewer: local("./apps/connector/src/viewer.jsx"),
      }
    : {
        actions: local("./apps/web/actions/index.jsx"),
        progress: local("./apps/web/progress/index.jsx"),
        app: local("./apps/web/calculator/app.js"),
        artifacts: local("./apps/web/artifacts/index.jsx"),
        battle: local("./apps/web/battle/index.jsx"),
      };
  return {
    root: local("./apps/web"),
    publicDir: false,
    plugins: [react(), tailwindcss(), connector && {
      name: "connector-brand",
      writeBundle() {
        copyFileSync(local("./packages/ui/af-thumbnail.js"), local("./apps/connector/af-thumbnail.js"));
        for (const asset of ["favicon16.png", "favicon32.png", "clover-A-refined.svg"]) {
          copyFileSync(local("./assets/brand/" + asset), local("./apps/connector/" + asset));
        }
      },
    }],
    resolve: { alias: { "@": local("./packages/ui") } },
    build: {
      outDir: local(connector ? "./apps/connector/ui-dist" : "./dist/calculator-ui"),
      manifest: connector,
      emptyOutDir: true,
      cssCodeSplit: false,
      rolldownOptions: {
        input,
        output: {
          entryFileNames: "[name].js",
          chunkFileNames: "ui/[hash].js",
          assetFileNames: connector ? "connector.[ext]" : "calculator.[ext]",
        },
      },
    },
  };
});
