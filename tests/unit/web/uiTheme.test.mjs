import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const extension = "../../../apps/connector/";
test("all eight entry pages load the same shadcn radius scale", async () => {
  const targets = [
    [
      "../../../apps/web/",
      ["calculator", "actions", "artifacts", "battle", "progress"].map(page => page + "/index"),
      "/calculator.css",
      "../../../dist/calculator-ui/calculator.css",
    ],
    [
      extension,
      ["popup", "af-panel", "viewer"],
      "ui-dist/connector.css",
      extension + "ui-dist/connector.css",
    ],
  ];
  const scales = [];
  for (const [root, pages, href, bundle] of targets) {
    for (const name of pages)
      assert.ok((await read(root + name + ".html")).includes('href="' + href + '"'), name);
    const css = await read(bundle);
    const scale = Object.fromEntries(
      [...css.matchAll(/(--radius(?:-[\w-]+)?):([^;}]+)/g)].map(([, name, value]) => [name, value]),
    );
    for (const size of ["--radius", "--radius-md", "--radius-xl", "--radius-2xl", "--radius-full"])
      assert.ok(scale[size], size);
    scales.push(scale);
  }
  assert.deepEqual(scales[0], scales[1]);
});
test("page styles use shared radii with no asymmetric decorative corners", async () => {
  const paths = ["calculator", "actions", "artifacts", "battle", "progress"].map(
    (name) => "../../../apps/web/" + name + "/styles.css",
  );
  paths.push("../../../packages/ui/theme.css", ...["helper-theme.css", "connector.css", "viewer.html"].map((name) => extension + name));
  for (const path of paths) {
    const styles = await read(path);
    for (const [, value] of styles.matchAll(/border-radius:\s*([^;}]+)/g)) {
      // The drawer abuts the viewport edge and the header cells share the table corners.
      if (
        path === "../../../apps/web/artifacts/styles.css" &&
        [
          "var(--radius-2xl) 0 0 var(--radius-2xl)",
          "var(--radius-md) 0 0 0",
          "0 var(--radius-md) 0 0",
        ].includes(value)
      )
        continue;
      assert.match(value, /^(?:inherit|var\(--radius-[\w-]+\))$/, path + " " + value);
    }
  }
});
