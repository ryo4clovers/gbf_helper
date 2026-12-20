// Stage only runtime files and approved artwork. The source extension can also
// contain private captures, local configuration and images of other origins.
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import brand from "../../assets/brand/manifest.json" with { type: "json" };

const source = fileURLToPath(new URL("../../apps/connector/", import.meta.url));
if (!process.argv[2]) throw Error("Specify an empty Connector staging path.");
const target = path.resolve(process.argv[2]);
const runtimeFiles = [
  "manifest.json", ...brand.connector, "README.md", "af-images.json",
  "background.js", "src/storage/db.js", "src/storage/inbox.js", "popup.html", "helper-theme.css", "helper-theme.js", "connector.css",
  "viewer.html",
  "af-panel.html", "src/artifacts/page.js", "src/artifacts/scan.js", "af-thumbnail.js", "src/artifacts/storage.js",
  "launcher/register.ps1", "launcher/host.ps1", "launcher/host.cmd",
  "launcher/af-host.ps1", "launcher/af-host.cmd", "launcher/player-root.ps1",
];
// Copy only the connector build graph, never arbitrary files from the extension.
const manifest = JSON.parse(await readFile(path.join(source, "ui-dist/.vite/manifest.json"), "utf8"));
const outputs = new Set(Object.values(manifest).flatMap(entry => [entry.file, ...(entry.css ?? [])]));
for (const file of ["popup.js","viewer.js","af-panel.js","connector.css"]) {
  if (!outputs.has(file)) throw Error("Missing connector build output: " + file);
}
for (const file of outputs) {
  if (!/^(?:(?:popup|viewer|af-panel|ui\/[\w-]+)\.js|connector\.css)$/.test(file)) throw Error("Unexpected connector asset: " + file);
  runtimeFiles.push("ui-dist/" + file);
}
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
