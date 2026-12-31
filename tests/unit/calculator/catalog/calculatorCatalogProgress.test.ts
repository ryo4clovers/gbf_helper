import assert from "node:assert/strict";
import { test } from "node:test";
import { createCalculatorCatalogProgressView } from "../../../../packages/calculator/catalog/calculatorCatalogProgress.ts";

test("summarizes calculator catalog targets and exposes browser-safe entry lists", () => {
  const progress = createCalculatorCatalogProgressView();
  const byId = new Map(progress.categories.map((category) => [category.id, category]));

  assert.equal(progress.schemaVersion, 2);
  assert.equal(progress.targetConfirmedAt, "2026-09-09");
  assert.deepEqual(
    progress.categories.map(({ id, registeredCount, targetCount, remainingCount, coveragePercent, exceedsTarget }) => ({
      id,
      registeredCount,
      targetCount,
      remainingCount,
      coveragePercent,
      exceedsTarget,
    })),
    [
      { id: "weapons", registeredCount: 2962, targetCount: 2967, remainingCount: 5, coveragePercent: 99.8, exceedsTarget: false },
      { id: "summons", registeredCount: 125, targetCount: 461, remainingCount: 336, coveragePercent: 27.1, exceedsTarget: false },
      { id: "characters", registeredCount: 1018, targetCount: 1017, remainingCount: 0, coveragePercent: 100.1, exceedsTarget: true },
    ],
  );
  assert.equal(byId.get("weapons")?.items.length, 2962);
  assert.equal(byId.get("summons")?.items.length, 125);
  assert.equal(byId.get("characters")?.items.length, 1018);
  const weapon = byId.get("weapons")!.items.find(w => w.id === "1040609900")!;
  assert.equal(weapon.reference?.articleId, "94212");
  assert.equal(weapon.reference?.wikiPage, "Mittron's Gauntlet");
  assert.equal(weapon.imageUrl, "/images/weapon/1040609900.jpg");
  assert.deepEqual(weapon.levelStats?.points.at(-1), { level: 150, attack: 2540, hp: 270 });
  const excalibur = byId.get("weapons")!.items.find(w => w.id === "1040002000")!;
  assert.equal(excalibur.reference?.group, true);
  assert.equal(excalibur.reference?.articleId, "75097");
  const summon = byId.get("summons")!.items.find(s => s.id === "2040057000")!;
  assert.equal(summon.reference?.wikiPage, "Ranko Kanzaki (Summon)");
  assert.equal(summon.levelStats?.points[0].uncapLevel, 0);
  assert.ok(summon.aura?.description);
  assert.ok(byId.get("summons")!.items.every(item => item.reference?.articleId && item.reference?.wikiPage));
  const characters = byId.get("characters")!.items;
  assert.ok(characters.every(c => c.reference?.wikiPage && c.reference.articleId));
  const ilsa = characters.find(c => c.id === "dark-ssr-ilsa-yukata")!;
  assert.deepEqual(ilsa.levelStats?.points, [{ level: 80, attack: 11200, hp: 1266 }]);
  const shift = characters.find(c => c.id === "water-ssr-yngwie-shift")!;
  assert.match(shift.imageUrl!, /_st2\.jpg$/);
  assert.deepEqual(shift.levelStats?.points, [{ level: 100, hp: 1440, attack: 11800 }]);
  assert.equal(progress.jobReferences["260201"].articleId, "23896");
  assert.equal(progress.skillReference.articleId, "255060");
  assert.equal(JSON.stringify(progress).includes("captures"), false);
  assert.equal(JSON.stringify(progress).includes("user_id"), false);
});
