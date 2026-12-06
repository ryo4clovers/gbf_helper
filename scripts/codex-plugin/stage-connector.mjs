// Stage only runtime files and approved artwork. The source extension can also
// contain private captures, local configuration and images of other origins.
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(new URL("../../tools/network-recorder/", import.meta.url));
if (!process.argv[2]) throw Error("Specify an empty Connector staging path.");
const target = path.resolve(process.argv[2]);
const runtimeFiles = [
  "manifest.json", "README.md", "af-images.json",
  "background.js", "db.js", "inbox.js", "download.js", "popup.html", "popup.js",
  "viewer.html", "viewer.js", "viewer-filters.js", "viewer-webmcp.js",
  "af-panel.html", "af-panel.js", "af-page.js", "af-thumbnail.js", "af-storage.js",
  "launcher/register.ps1", "launcher/host.ps1", "launcher/host.cmd",
  "launcher/af-host.ps1", "launcher/af-host.cmd", "launcher/player-root.ps1",
];
await mkdir(target); // Never mix a new release with older or unreviewed files.
for (const name of runtimeFiles) {
  const destination = path.join(target, name);
  await mkdir(path.dirname(destination), { recursive: true });
  await copyFile(path.join(source, name), destination);
}
const { files } = JSON.parse(await readFile(path.join(target, "af-images.json"), "utf8"));
if (!Object.keys(files).length) throw Error("The approved image list is empty.");
for (const [name, hash] of Object.entries(files)) {
  if (!/^(artifacts|elements|weapons)\/[a-z0-9_-]+\.png$/.test(name)) throw Error("Invalid asset path: " + name);
  const bytes = await readFile(path.join(source, "af-assets", name));
  if (createHash("sha256").update(bytes).digest("hex") !== hash) throw Error("Unexpected image contents: " + name);
  const destination = path.join(target, "af-assets", name);
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, bytes);
}
