import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import { calculateNormalAttackPower } from "../../../../packages/calculator/damage/normal/normalAttackPowerCalculator.ts";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { resolveSummonDefense } from "../../../../packages/calculator/damage/common/incomingDamageCalculator.ts";
import { loadIncrementalSummonCatalog, resolveBattleSupportSummon, resolveCatalogSummonAura } from "../../../../packages/calculator/summon/summonCatalog.ts";
import { resolveEffectiveWeaponSkillEffects } from "../../../../packages/calculator/weapon/weaponEffectResolver.ts";
import type { DeckWeapon } from "../../../../packages/calculator/types/types.ts";
import { request } from "../damage/normalAttackRequests.ts";

const catalog = loadIncrementalSummonCatalog();
for (const [summonId, elementCode, prefix] of [
  ["2040034000", "1", "機炎方陣"], ["2040028000", "2", "海神方陣"],
  ["2040027000", "3", "創樹方陣"], ["2040020000", "4", "嵐竜方陣"],
  ["2040047000", "5", "騎解方陣"], ["2040046000", "6", "黒霧方陣"],
] as const) {
  const master = catalog.summons.get(summonId)!;
  test(`${prefix} resolves main and sub thresholds by uncap and level`, () => {
    for (const [uncap, level, boost, attack, defense] of [
      [0, 1, 50, 0, 0], [1, 40, 50, 0, 0], [2, 60, 50, 0, 0],
      [3, 100, 100, 0, 0], [4, 150, 120, 0, 0], [5, 200, 140, 0, 0],
      [5, 250, 140, 0, 0], [6, 209, 140, 0, 0], [6, 210, 140, 10, 0],
      [6, 229, 140, 10, 0], [6, 230, 150, 10, 0], [6, 239, 150, 10, 0],
      [6, 240, 160, 10, 0], [6, 249, 160, 10, 0], [6, 250, 170, 10, 10],
    ]) {
      const aura = resolveCatalogSummonAura(master, uncap, level);
      const values = aura.auraEffects.map(effect => "amountPercent" in effect ? effect.amountPercent : 0);
      assert.deepEqual(values, [boost, attack, defense].filter(Boolean), `${uncap} / ${level}`);
      assert.ok(aura.auraDescription.includes(`${boost}%`));
    }
  });

  test(`${prefix} boosts both CA effects only on main/support and grants stats only in sub slots`, () => {
    const { deck } = resolveCalculatorDeckConfig({
      schemaVersion: 1, format: "gbf-helper-calculator-deck",
      protagonist: { elementCode, attackOverride: 10000, hpOverride: 10000 }, weapons: [],
      summons: [{ slot: 1, position: "main", summonId, level: 250, uncapLevel: 6 }],
    });
    const support = resolveBattleSupportSummon({ schemaVersion: 1, enemies: [], supportSummon: { masterId: summonId } }, catalog)!;
    const other = elementCode === "1" ? "2" : "1";
    const weapon: DeckWeapon = { slot: 1, position: "main", masterId: "fixture", skills: [{
      sourceKey: "skill1", name: `${prefix}・必殺II`, effects: [
        { kind: "charge-damage-up", elementCode, boostGroup: "magna", amountPercent: 9.5 },
        { kind: "charge-damage-cap-up", elementCode, boostGroup: "magna", amountPercent: 9.5 },
        { kind: "charge-damage-up", elementCode, boostGroup: "normal", amountPercent: 9.5 },
        { kind: "charge-damage-up", elementCode: other, boostGroup: "magna", amountPercent: 9.5 },
      ],
    }] };
    const amounts = (summons: typeof deck.summons, friend = false) =>
      resolveEffectiveWeaponSkillEffects([weapon], summons, friend ? support : undefined).effects.map(e => e.effectiveAmountPercent);
    assert.deepEqual(amounts(deck.summons), [25.65, 25.65, 9.5, 9.5]);
    assert.deepEqual(amounts([], true), [25.65, 25.65, 9.5, 9.5]);
    assert.deepEqual(amounts(deck.summons, true), [41.8, 41.8, 9.5, 9.5]);
    assert.equal(resolveSummonDefense(deck.summons, elementCode), 0);
    assert.equal(calculateNormalAttackPower(deck).totalCharacterAttackSummonAuraPercent, 0);
    for (const position of ["grid", "sub"] as const) {
      const summons = [{ ...deck.summons[0], position }];
      assert.deepEqual(amounts(summons), [9.5, 9.5, 9.5, 9.5]);
      assert.equal(calculateNormalAttackPower({ ...deck, summons }).totalCharacterAttackSummonAuraPercent, 10);
      assert.equal(calculateNormalAttackPower({ ...deck, summons }, { elementCode: other }).totalCharacterAttackSummonAuraPercent, 0);
      assert.equal(resolveSummonDefense(summons, elementCode), 10);
      assert.equal(resolveSummonDefense(summons, other), 0);
    }
  });
}

test("duplicate Magna sub auras count once and add to normal attack instead of multiplying it", () => {
  const { deck } = resolveCalculatorDeckConfig({
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { elementCode: "2", attackOverride: 10000, hpOverride: 10000 }, weapons: [],
    summons: [{ slot: 2, position: "grid", summonId: "2040028000", level: 250, uncapLevel: 6 }],
  });
  const summons = [...deck.summons, { ...deck.summons[0], position: "sub" as const, slot: 1 }];
  const result = calculateNormalAttackPower({ ...deck, summons, effectiveWeaponSkillEffects: [{
    sourceWeaponSlot: 1, sourceWeaponId: "fixture", sourceSkillId: "fixture", sourceSkillName: "水の攻刃",
    kind: "normal-attack-up", elementCode: "2", baseAmountPercent: 20, effectiveAmountPercent: 20,
    verificationStatus: "下書き", appliedModifiers: [],
  }] });
  assert.equal(result.totalEffectiveNormalAttackPercent, 30);
  assert.equal(result.totalCharacterAttackSummonAuraPercent, 10);
  assert.equal(result.characterAttackSummonAuraMultiplier, 1);
  assert.equal(resolveSummonDefense(summons, "2"), 10);
});

test("Lv250 Magna sub defense joins base defense before incoming damage rounding", () => {
  for (const level of [249, 250]) {
    const input = request();
    const summon = { slot: 2, position: "sub", summonId: "2040034000", level, uncapLevel: 6 };
    const result = calculateNormalAttackFromRequest({
      ...input, deckConfig: { ...input.deckConfig, summons: [summon] },
      enemy: { ...input.enemy, attack: 10000 }, modifiers: { ...input.modifiers, protagonistDefensePercent: 40 },
    }).result.incomingDamage!;
    assert.equal(result.summonDefensePercent, level === 250 ? 10 : 0);
    assert.equal(result.nominalDamage, Math.ceil(10000 / (level === 250 ? 1.5 : 1.4)));
  }
});
