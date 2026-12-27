import { predictionRequests } from "../../../../apps/web/calculator/damageView.js";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.js";
import { request } from "../damage/normalAttackRequests.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  calculateMemorialItemModifiers,
  defaultMemorialItemSettings,
  extinctionHealingCap,
  describeMemorialItemEffect,
  MEMORIAL_ITEM_DEFINITIONS,
} from "../../../../packages/calculator/environment/memorialItemConfig.js";

test("applies the matching Four Saints item and fixed account items", () => {
  const settings = defaultMemorialItemSettings();
  const result = calculateMemorialItemModifiers(settings, "1", "4");

  assert.equal(result.elementAttackPercent, 10);
  assert.equal(result.targetElementDamagePercent, 5);
  assert.equal(result.normalAttackDamageCapPercent, 5);
  assert.equal(result.allElementAttackPercent, 3);
  assert.equal(result.damageCapPercent, 3);
  assert.equal(result.damageDealtPercent, 3.6);
  assert.equal(result.chainBurstPerformancePercent, 5);
  assert.equal(result.abilityDamagePercent, 5);
  assert.equal(result.abilityDamageCapPercent, 5);
  assert.equal(result.chargeDamagePercent, 5);
  assert.equal(result.chargeDamageCapPercent, 5);
  assert.equal(result.defensePercent, 22);
  assert.deepEqual(result.incomingElementalDamageReductionPercents, [5, 5]);
});

test("uses the requested game-like groups and Other ordering", () => {
  const father = MEMORIAL_ITEM_DEFINITIONS.find((item) => item.id === "29");
  assert.equal(father.group, "メインクエスト");
  assert.deepEqual(
    MEMORIAL_ITEM_DEFINITIONS.filter((item) => item.group === "その他").map((item) => item.id),
    ["9003", "9013", "9014", "9015", "9016", "9017"],
  );
  const fireCrest = MEMORIAL_ITEM_DEFINITIONS.find((item) => item.id === "9009");
  assert.match(describeMemorialItemEffect(fireCrest, { enabled: true, level: 20 }), /DA率\+6%/u);
  assert.match(describeMemorialItemEffect(fireCrest, { enabled: true, level: 20 }), /TA率\+7%/u);
});

test("uses crest level thresholds and supports local-result exclusion", () => {
  const settings = defaultMemorialItemSettings();
  let result = calculateMemorialItemModifiers(settings, "1", "4");
  assert.equal(result.extinctionCrestDoubleAttackRatePercent, 6);
  assert.equal(result.extinctionCrestTripleAttackRatePercent, 7);

  settings.items["9009"].level = 15;
  result = calculateMemorialItemModifiers(settings, "1", "4");
  assert.equal(result.extinctionCrestDoubleAttackRatePercent, 6);
  assert.equal(result.extinctionCrestTripleAttackRatePercent, 5);

  settings.includeExtinctionCrestInLocalResults = false;
  result = calculateMemorialItemModifiers(settings, "1", "4");
  assert.equal(result.extinctionCrestDoubleAttackRatePercent, 0);
  assert.equal(result.extinctionCrestTripleAttackRatePercent, 0);
  assert.equal(result.defensePercent, 10);
  assert.deepEqual(result.incomingElementalDamageReductionPercents, []);
});

test("disabling an item removes only that item's effect", () => {
  const settings = defaultMemorialItemSettings();
  settings.items["1001"].enabled = false;
  settings.items["9015"].enabled = false;
  const result = calculateMemorialItemModifiers(settings, "1", "4");

  assert.equal(result.elementAttackPercent, 0);
  assert.equal(result.targetElementDamagePercent, 0);
  assert.equal(result.abilityDamagePercent, 0);
  assert.equal(result.abilityDamageCapPercent, 0);
  assert.equal(result.damageDealtPercent, 0);
  assert.equal(result.allElementAttackPercent, 3);
});

test("wind crest applies each Lv21–25 bonus only at its threshold", () => {
  const settings = defaultMemorialItemSettings();
  const wind = MEMORIAL_ITEM_DEFINITIONS.find(d => d.id === "9006");
  assert.equal(settings.items["9006"].level, 25);
  const text = describeMemorialItemEffect(wind, settings.items["9006"]);
  assert.equal(text, "Lv25：土属性ダメージ軽減+15%、防御+15%、DA率+9%、回復上限+15%、弱体耐性+10%、TA率+7%、弱体成功率+5%、風属性攻撃力+5%");
  settings.items["1004"].enabled = false;
  for (const level of [20, 21, 22, 23, 24, 25, 26]) {
    settings.items["9006"].level = level;
    const result = calculateMemorialItemModifiers(settings, "4", "3");
    assert.equal(result.defensePercent, level >= 21 ? 15 : 12);
    assert.equal(result.extinctionCrestDoubleAttackRatePercent, level >= 22 ? 9 : 6);
    assert.equal(extinctionHealingCap(settings, "4"), level >= 23 ? 15 : 12);
    assert.deepEqual(result.incomingElementalDamageReductionPercents, level >= 24 ? [5, 5, 5] : [5, 5]);
    assert.equal(result.extinctionCrestElementAttackPercent, level >= 25 ? 5 : 0);
    assert.equal(result.extinctionCrestTripleAttackRatePercent, 7);
  }
  assert.deepEqual(calculateMemorialItemModifiers(settings, "4", "2").incomingElementalDamageReductionPercents, []);
  assert.equal(calculateMemorialItemModifiers(settings, "3", "2").extinctionCrestElementAttackPercent, 0);
  for (const enabled of [true, false]) {
    settings.items["9006"].enabled = enabled;
    settings.includeExtinctionCrestInLocalResults = !enabled;
    const off = calculateMemorialItemModifiers(settings, "4", "3");
    assert.equal(off.extinctionCrestElementAttackPercent, 0);
    assert.equal(off.defensePercent, 0);
    assert.deepEqual(off.incomingElementalDamageReductionPercents, []);
    assert.equal(extinctionHealingCap(settings, "4"), 0);
  }
});

test("dark crest preserves saved Lv15 and caps at Lv20", () => {
  const settings = defaultMemorialItemSettings();
  assert.equal(settings.items["9011"].level, 20);
  settings.items["1006"].enabled = false;
  const dark = MEMORIAL_ITEM_DEFINITIONS.find(d => d.id === "9011");
  for (const level of [15, 16, 17, 18, 19, 20, 25]) {
    settings.items["9011"].level = level;
    const result = calculateMemorialItemModifiers(settings, "6", "5");
    assert.ok(describeMemorialItemEffect(dark, settings.items["9011"]).includes(level >= 16 ? "弱体耐性+10%" : "弱体耐性+9%"));
    assert.equal(result.defensePercent, level >= 17 ? 12 : 9);
    assert.equal(extinctionHealingCap(settings, "6"), level >= 18 ? 12 : 9);
    assert.equal(result.extinctionCrestTripleAttackRatePercent, level >= 19 ? 7 : 5);
    assert.deepEqual(result.incomingElementalDamageReductionPercents, level >= 20 ? [5, 5] : [5]);
    assert.equal(result.extinctionCrestElementAttackPercent, 0);
  }
});

test("Lv25 wind attack stacks with Four Saints only in the local calculation", () => {
  const input = request();
  const memorialItems = defaultMemorialItemSettings();
  input.deckConfig.protagonist = { ...input.deckConfig.protagonist, elementCode: "4", memorialItems };
  input.deckConfig.weapons = [{ slot: 1, position: "main", weaponId: "1040116800", level: 150, skillLevel: 15 }];
  const { defensePercent, ...modifiers } = calculateMemorialItemModifiers(memorialItems, "4", "3");
  input.modifiers = modifiers;
  const predictions = predictionRequests(input);
  const stage = req => calculateNormalAttackFromRequest(req).result.baseDamage.stages.find(s => s.stage === "elemental-attack");
  const local = stage({ ...input, enemy: predictions.normal.enemy });
  assert.equal(local.totalPercent, stage(predictions.normal).totalPercent + 5);
  for (const comparison of Object.values(predictions)) {
    assert.equal(comparison.modifiers.elementAttackPercent, 10);
    assert.equal(comparison.modifiers.extinctionCrestElementAttackPercent, 0);
    assert.equal(comparison.modifiers.extinctionCrestDoubleAttackRatePercent, 0);
    assert.equal(comparison.modifiers.extinctionCrestTripleAttackRatePercent, 0);
  }
});
