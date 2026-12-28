import { test } from "node:test";
import assert from "node:assert/strict";
import { createSelectableSummonCatalog } from "../../../../packages/calculator/summon/summonCatalogView.ts";

test("summon effects cover the recorded stage without leaking later upgrades", () => {
  const { summons } = createSelectableSummonCatalog();
  for (const summon of summons) {
    assert.ok(summon.levelStats && summon.selectionDefaults, summon.name);
    const uncap = summon.selectionDefaults.uncapLevel;
    const effects = summon.stageEffects.find(s => s.uncapLevel === uncap && (uncap !== 6 || s.transcendenceStage === 5));
    assert.ok(effects?.call && effects.mainAura, summon.name);
    assert.doesNotMatch(effects.mainAura, /サブ加護|サブ装備時/, summon.name);
  }
  const wilnas = summons.find(s => s.summonId === "2040398000")!;
  assert.equal(wilnas.stageEffects.find(s => s.uncapLevel === 3)?.call, undefined);
  const gods = summons.filter(s => s.isOptimus);
  assert.equal(gods.length, 6);
  for (const summon of gods) {
    assert.match(summon.stageEffects.find(s => s.uncapLevel === 4)?.call ?? "", /4倍/);
    const stages = summon.stageEffects.filter(s => s.uncapLevel >= 5);
    assert.deepEqual(stages.map(s => [s.transcendenceStage, s.mainAura?.match(/\d+%/)?.[0],
      Boolean(s.mainOnly), s.call?.match(/\d+倍/)?.[0]]), [
      [undefined, "150%", false, "4倍"], [1, "150%", false, "8倍"],
      [2, "150%", false, "8倍"], [3, "160%", false, "8倍"],
      [4, "160%", true, "8倍"], [5, "170%", true, "12倍"],
    ], summon.name);
    assert.equal(stages[0].subAura, undefined);
    for (const [stage, percent] of [[1, 10], [5, 20]]) {
      const text = stages[stage].subAura ?? "";
      assert.ok(text.includes("属性攻撃力が" + percent + "%"), summon.name);
      assert.ok(text.includes("HPが" + percent + "%"), summon.name);
    }
    assert.notEqual(stages[1].call, stages[2].call);
    assert.equal(stages[2].call, stages[4].call);
  }
});

test("separates sub aura text from main descriptions across summon families", () => {
  const { summons } = createSelectableSummonCatalog();
  const stages = (id: string) => summons.find(s => s.summonId === id)!.stageEffects;
  const wilnas = stages("2040398000");
  assert.deepEqual(wilnas.map(s => s.subAura?.match(/\d+%/)?.[0]), ["10%", "20%", "40%"]);
  assert.equal(wilnas.find(s => s.uncapLevel === 2), undefined);
  assert.equal(stages("2040450000").find(s => s.uncapLevel === 4)?.subAura, undefined);
  assert.match(stages("2040450000").at(-1)?.subAura ?? "", /コク.*20%/);
  assert.match(stages("2040020000").at(-1)?.subAura ?? "", /攻防10%/);
});

test("creates a deterministic browser-safe summon catalog", () => {
  const catalog = createSelectableSummonCatalog();

  assert.equal(catalog.schemaVersion, 1);
  assert.equal(catalog.summons.length, 125);
  assert.deepEqual(
    catalog.summons.map((summon) => `${summon.name}:${summon.summonId}`),
    [...catalog.summons]
      .sort((left, right) => left.name.localeCompare(right.name, "ja") || left.summonId.localeCompare(right.summonId))
      .map((summon) => `${summon.name}:${summon.summonId}`),
  );
  const hades = catalog.summons.find((summon) => summon.summonId === "2040090000");
  const agni = catalog.summons.find((summon) => summon.summonId === "2040094000");
  const wilnas = catalog.summons.find((summon) => summon.summonId === "2040398000");
  const versusia = catalog.summons.find((summon) => summon.summonId === "2040448000");
  assert.equal(
    agni?.imageUrl,
    "/images/summon/2040094000.jpg",
  );
  assert.equal(hades?.auraEffects.length, 4);
  assert.equal(hades?.auraEffects[0]?.kind, "normal-skill-boost");
  assert.equal(hades?.supportSelectable, true);
  assert.deepEqual(agni?.selectionDefaults, {
    level: 250,
    uncapLevel: 6,
    plusMark: 0,
    attack: 4157,
    hp: 1414,
  });
  assert.deepEqual(wilnas?.selectionDefaults, {
    level: 150,
    uncapLevel: 4,
    plusMark: 0,
    attack: 3324,
    hp: 1093,
  });
  assert.deepEqual(wilnas?.levelStats?.points.map((point) => point.level), [1, 100, 150]);
  assert.deepEqual(versusia?.levelStats?.points.map((point) => point.level), [1, 100, 150]);
  assert.equal(versusia?.supportSelectable, false);
  assert.equal(JSON.stringify(catalog).includes("instanceId"), false);
});
