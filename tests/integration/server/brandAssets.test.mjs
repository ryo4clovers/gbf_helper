import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { readBrandAsset } from "../../../apps/server/brandAssets.ts";
import { startServer } from "../../helpers/server.mjs";

test("a stable logo URL follows file and manifest edits without a restart", async t => {
  const root = await mkdtemp(path.join(tmpdir(), "gbf-brand-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const url = "/brand/logo-light.svg";
  const select = file => writeFile(path.join(root, "manifest.json"), JSON.stringify({ web: { [url]: file } }));
  const logo = async () => (await readBrandAsset(url, root))?.content.toString();
  await writeFile(path.join(root, "one.svg"), "first");
  await writeFile(path.join(root, "two.svg"), "second");
  await select("one.svg");
  assert.equal(await logo(), "first");
  await writeFile(path.join(root, "one.svg"), "updated");
  assert.equal(await logo(), "updated");
  await select("two.svg");
  assert.equal(await logo(), "second");
  assert.equal(await readBrandAsset("/two.svg", root), undefined);
  for (const file of ["../" + path.basename(root) + "/one.svg", "absent.svg", "manifest.json"]) {
    await select(file);
    assert.equal(await logo(), undefined);
  }
});

test("Web serves only listed brand images with revalidation and HEAD support", async t => {
  const base = await startServer(t, "offline");
  const css = await (await fetch(base + "/helper-theme.css")).text();
  const root = new URL("../../../assets/brand/", import.meta.url);
  const { web } = JSON.parse(await readFile(new URL("manifest.json", root), "utf8"));
  for (const theme of ["light", "dark"]) {
    const url = "/brand/logo-" + theme + ".svg";
    assert.ok(css.includes(url) && web[url]);
  }
  for (const [url, file] of Object.entries(web)) {
    const res = await fetch(base + url);
    assert.equal(res.status, 200, url);
    assert.equal(res.headers.get("cache-control"), "no-cache");
    assert.equal(res.headers.get("content-type"), { ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon" }[path.extname(file)]);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), await readFile(new URL(file, root)));
    const head = await fetch(base + url, { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), "");
  }
  for (const url of ["/brand/manifest.json", "/brand/clover-A-refined.svg", "/icon128.png", "/brand/%2e%2e%2ficon128.png"]) {
    assert.equal((await fetch(base + url)).status, 404, url);
  }
});
