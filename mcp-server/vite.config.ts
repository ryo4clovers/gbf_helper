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
        popup: local("./web/connector/popup.jsx"),
        "af-panel": local("./web/connector/af-panel.jsx"),
        viewer: local("./web/connector/viewer.jsx"),
      }
    : {
        actions: local("./web/actions.jsx"),
        progress: local("./web/progress.jsx"),
        app: local("./web/app.js"),
        artifacts: local("./web/artifacts/index.jsx"),
        battle: local("./web/battle/index.jsx"),
      };
  return {
    root: local("./web"),
    publicDir: false,
    plugins: [react(), tailwindcss(), connector && {
      name: "connector-brand",
      writeBundle() {
        for (const asset of ["favicon16.png", "favicon32.png", "clover-A-refined.svg"]) {
          copyFileSync(local("../assets/brand/" + asset), local("../tools/network-recorder/" + asset));
        }
      },
    }],
    resolve: { alias: { "@": local("../packages/ui") } },
    build: {
      outDir: local(connector ? "../tools/network-recorder/ui-dist" : "./dist/calculator-ui"),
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
