import { connector as connectorAssets } from "./assets/brand/manifest.json";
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
        popup: local("./apps/connector/src/popup/Popup.tsx"),
        "af-panel": local("./apps/connector/src/artifacts/Panel.tsx"),
        viewer: local("./apps/connector/src/viewer/Viewer.tsx"),
      }
    : {
        "calculator-default-deck": local("./apps/web/calculator/calculatorDefaultDeck.ts"),
        "job-picker-filter": local("./apps/web/calculator/jobPickerFilter.ts"),
        "catalog-picker-filter": local("./apps/web/calculator/catalogPickerFilter.ts"),
        "battle-turn-client": local("./apps/web/battle/battleTurnClient.ts"),
        "catalog-progress-filter": local("./apps/web/progress/catalogProgressFilter.ts"),
        "calculator-webmcp": local("./apps/web/shared/calculatorWebMcp.ts"),
        "named-profiles": local("./apps/web/calculator/namedProfiles.ts"),
        actions: local("./apps/web/actions/index.tsx"),
        progress: local("./apps/web/progress/index.tsx"),
        app: local("./apps/web/calculator/app.ts"),
        artifacts: local("./apps/web/artifacts/index.tsx"),
        battle: local("./apps/web/battle/index.tsx"),
      };
  return {
    root: local("./apps/web"),
    publicDir: false,
    plugins: [react(), tailwindcss(), connector && {
      name: "connector-brand",
      writeBundle() {
        for (const asset of ["af-thumbnail.js", "helper-theme.js", "helper-theme.css"]) {
          copyFileSync(local("./packages/ui/" + asset), local("./apps/connector/" + asset));
        }
        for (const asset of connectorAssets) {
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
        // Preserve exports on the standalone browser module URLs.
        preserveEntrySignatures: connector ? false : "strict",
        output: {
          entryFileNames: "[name].js",
          chunkFileNames: "ui/[hash].js",
          assetFileNames: connector ? "connector.[ext]" : "calculator.[ext]",
        },
      },
    },
  };
});
