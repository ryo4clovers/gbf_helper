import { fileURLToPath } from "node:url";
import path from "node:path";

// Source and tsc output share the same directory structure below the root.
const base = fileURLToPath(new URL("../../", import.meta.url));
export const projectRoot = path.basename(base) === "dist" ? path.dirname(base) : base;
export const catalogPath = (name) => path.join(projectRoot, "mcp-server/catalog", name);
