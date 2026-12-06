import path from "node:path";
import { homedir } from "node:os";

export function imageDirectory(projectRoot, env = process.env) {
  if (env.GBF_IMAGE_DIR) return path.resolve(env.GBF_IMAGE_DIR);
  if (env.LOCALAPPDATA || process.platform === "win32") {
    const local = env.LOCALAPPDATA || path.join(homedir(), "AppData", "Local");
    return path.join(local, "GBFHelper", "user", "images");
  }
  return path.join(projectRoot, "knowledge", "_image");
}
