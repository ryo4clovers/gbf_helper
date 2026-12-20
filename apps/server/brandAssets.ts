import { readFile } from "node:fs/promises";
import path from "node:path";
import { projectRoot } from "@gbf/shared/paths.mjs";

const types = new Map([
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".ico", "image/x-icon"],
]);

export async function readBrandAsset(urlPath: string, root = path.join(projectRoot, "assets/brand")) {
  const ext = path.extname(urlPath);
  const contentType = types.get(ext);
  if (!contentType) return;

  // Reload the small allowlist on image requests so a design change needs no restart.
  try {
    const { web } = JSON.parse(await readFile(path.join(root, "manifest.json"), "utf8"));
    const file = web?.[urlPath];
    if (typeof file !== "string" || !/^(?:[\w-]+\/)*[\w-]+\.(svg|png|ico)$/.test(file) || path.extname(file) !== ext) return;
    return { contentType, content: await readFile(path.join(root, file)) };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
}
