import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createSelectableJobCatalog } from "../../../../packages/calculator/catalog/jobCatalogView.ts";
import { createJobAbilityConfigs } from "../../../../packages/calculator/catalog/jobAbilityCatalog.ts";

test("ability filters cover all job candidates without changing equipment limits", () => {
  const categories = new Set<string>();
  for (const job of createSelectableJobCatalog().jobs) {
    for (const ability of job.abilities!.candidates) {
      categories.add(ability.filterCategory);
      assert.equal(ability.filterCategory.split("-")[0], ability.category);
    }
  }
  assert.deepEqual(categories, new Set(["ex-damage", "ex-debuff", "ex-buff", "ex-heal", "limit", "base"]));
});

test("job loadout icons come from local Markdown assets and preserve inherited Origin abilities", () => {
  const jobs = createSelectableJobCatalog().jobs;
  assert.equal(jobs.length, 81);
  const fighter = jobs.find(j => j.jobId === "100501")!.abilities!;
  assert.equal(fighter.fixed[0].imageUrl, "/images/ability/2711_3.png");
  assert.equal(fighter.candidates.find(a => a.id === "202071")?.imageUrl, "/images/ability/1978_1.png");
  assert.equal(fighter.candidates.find(a => a.id === "200721")?.imageUrl, "/images/ability/1096_3.png");
  for (const job of jobs) for (const ability of [...job.abilities!.fixed, ...job.abilities!.candidates]) {
    if (ability.imageUrl) assert.match(ability.imageUrl, /^\/images\/ability\/[A-Za-z0-9_-]+\.png$/);
  }
});

test("same-name icons prefer the current job; ambiguous inherited or remote-only icons stay absent", async t => {
  const root = await mkdtemp(path.join(tmpdir(), "gbf-ability-icons-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, "abilities"));
  const documents = ["alpha", "beta", "gamma"].map((slug, index) => ({
    slug, jobId: String(index + 1), classTier: "ClassIV",
    markdown: `## アビリティ構成\n### アビリティ1: 同名\n![同名](${index < 2 ? `../_image/ability/${index}.png` : "https://example.com/icon.png"})\n`,
  }));
  await writeFile(path.join(root, "abilities/free-slot-candidates.json"), JSON.stringify({
    abilities: { "1": { name: "同名", comment: "合成テスト", category: "ex-damage" } },
    jobs: Object.fromEntries(documents.map(doc => [doc.slug, { slot_caps: { ex: 2, base: 2, zenith_limit: 2 }, ex_ability_ids: ["1"], limit_ability_ids: [], base_ability_ids: [] }])),
  }));
  const configs = createJobAbilityConfigs(root, documents);
  for (const [id, url] of [["1", "/images/ability/0.png"], ["2", "/images/ability/1.png"], ["3", undefined]]) {
    assert.equal(configs.get(id!)!.fixed[0].imageUrl, url);
    assert.equal(configs.get(id!)!.candidates[0].imageUrl, url);
  }
});
