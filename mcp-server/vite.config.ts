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
    plugins: [react(), tailwindcss()],
    resolve: { alias: { "@": local("./web/calculator") } },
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
