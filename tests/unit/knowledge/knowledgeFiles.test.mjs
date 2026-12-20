import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { knowledgeFiles, knowledgeFilesSync } from "../../../packages/shared/knowledgeFiles.mjs";

test("MCP and catalog readers keep article ID order and portable nested paths", async t => {
  const root = mkdtempSync(path.join(tmpdir(), "gbf-knowledge-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const file of [
    "fire/z.md", "water/a.md", "flat.md", "README.md", "fire/README.md",
    "fire/_template.md", "_sources/secondary.md", "water/notes.json",
  ]) {
    const target = path.join(root, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, "");
  }
  const expected = ["water/a.md", "flat.md", "fire/z.md"];
  assert.deepEqual(knowledgeFilesSync(root), expected);
  assert.deepEqual(await knowledgeFiles(root), expected);
});
