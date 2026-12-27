import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateIlsaDamage } from "../../../../packages/calculator/character/ilsaDamage.ts";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { calculateNormalAttackSkillFrames } from "../../../../packages/calculator/damage/normal/normalAttackSkillFrames.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";
import { calculateWeaponChargeDamage } from "../../../../packages/calculator/weapon/weaponChargeAttack.ts";

const rows = [
  ["1248", "1040017200", "1", "4"],
  ["1249", "1040415300", "2", "1"],
  ["1250", "1040611300", "3", "2"],
  ["1251", "1040709100", "4", "3"],
  ["1252", "1040809600", "5", "6"],
  ["1253", "1040310800", "6", "5"],
] as const;
const dark = "1040310800";
const fallen = "1040014300";
const hades = "2040090000";

function request(elementCode: string, ...ids: string[]) {
  const deckConfig: CalculatorDeckConfig = {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { attackOverride: 10000, hpOverride: 1000 },
    weapons: ids.map((weaponId, i) => ({ weaponId, slot: i + 1, position: i ? "grid" : "main",
      level: 150, uncapLevel: 4, skillLevel: 15 })),
    characters: [], summons: [],
  };
  return { schemaVersion: 1 as const, deckConfig, enemy: { elementCode, defense: 10, maxHp: 1e9 }, modifiers: {} };
}

for (const [id, weapon, actor, foe] of rows) {
  test("Blessing III " + id + " requires the exact ally and foe and stays at 23% across levels", () => {
    for (const [level, skillLevel] of [[1, 1], [100, 10], [150, 15]]) {
      const input = request(foe, weapon);
      Object.assign(input.deckConfig.weapons[0], { level, skillLevel });
      const result = calculateNormalAttackFromRequest(input).result;
      const frame = result.normalAttackSkillFrames.elementalSuperiority;
      assert.equal(result.bodyDamageAttenuation.postAttenuationPercent, 23);
      assert.deepEqual(frame.contributions.map(e => [e.sourceSkillId, e.elementCode, e.targetElementCode, e.appliedModifiers]),
        [[id, actor, foe, []]]);
      const { deck } = resolveCalculatorDeckConfig(input.deckConfig);
      for (const target of [undefined, ..."0123456"]) {
        assert.equal(calculateNormalAttackSkillFrames(deck, target).elementalSuperiority.effectivePercent, target === foe ? 23 : 0);
      }
      deck.protagonist.elementCode = foe;
      assert.equal(calculateNormalAttackSkillFrames(deck, foe).elementalSuperiority.effectivePercent, 0);
    }
  });
}

test("Blessing uses the acting character for normal, ability and charge damage, including main weapon charge", () => {
  const input = request("5", "1040007100", dark);
  input.deckConfig.characters.push({ slot: 1, position: "front", characterId: "3040456000", level: 80, attackOverride: 50000, hpOverride: 10000 });
  assert.equal(calculateNormalAttackFromRequest(input).result.bodyDamageAttenuation.postAttenuationPercent, 0);
  const ally = { ...input, attacker: { characterSlot: 1, currentHpPercent: 100 } };
  assert.equal(calculateNormalAttackFromRequest(ally).result.bodyDamageAttenuation.postAttenuationPercent, 23);
  for (const mode of ["ability", "charge"] as const) {
    assert.equal(calculateIlsaDamage(ally, mode, 1).trace.amplificationPercent, 23);
    assert.equal(calculateIlsaDamage({ ...ally, enemy: { ...input.enemy, elementCode: "1" } }, mode, 1).trace.amplificationPercent, 0);
  }
  assert.equal(calculateWeaponChargeDamage(request("5", fallen, dark)).trace.amplificationPercent, 23);
});

test("Blessing competes by maximum, independent of order, duplicates and aura boosts", () => {
  const input = request("5", fallen, dark, dark);
  input.deckConfig.summons.push({ summonId: hades, slot: 1, position: "main", level: 250, uncapLevel: 6 });
  const { deck } = resolveCalculatorDeckConfig(input.deckConfig);
  const frame = () => calculateNormalAttackSkillFrames(deck, "5").elementalSuperiority;
  assert.equal(frame().rawPercent, 23);
  assert.deepEqual(frame().contributions[0].appliedModifiers, []);
  // A generic 25% competitor models Tria without assigning an unobserved game ID.
  for (const percent of [20, 25]) {
    const generic = { ...frame().contributions[0], sourceSkillId: "synthetic", targetElementCode: undefined,
      baseAmountPercent: percent, effectiveAmountPercent: percent };
    deck.effectiveWeaponSkillEffects!.push(generic);
    for (let i = 0; i < 2; i++) {
      deck.effectiveWeaponSkillEffects!.reverse();
      assert.equal(frame().rawPercent, Math.max(23, percent));
      assert.equal(frame().contributions.length, 1);
      assert.equal(calculateNormalAttackSkillFrames(deck, "1").elementalSuperiority.effectivePercent, percent);
    }
  }
});

test("2666 replaces Blessing only when active, and destruction does not bypass Blessing's target", () => {
  for (const foe of ["5", "1"]) {
    const input = request(foe, fallen, dark, "1040817900");
    Object.assign(input.deckConfig.weapons[2], { level: 200, uncapLevel: 5, skillLevel: 1 });
    const before = calculateNormalAttackFromRequest(input).result;
    assert.equal(before.destructionPursuitDamage?.stages?.postAttenuationPercent, foe === "5" ? 23 : 0);
    input.deckConfig.summons.push({ summonId: hades, slot: 1, position: "main", level: 250, uncapLevel: 6 });
    const after = calculateNormalAttackFromRequest({ ...input, supportSummon: { summonId: hades } }).result;
    assert.deepEqual(after.normalAttackSkillFrames.elementalSuperiority.contributions.map(e => e.sourceSkillId), ["2666"]);
    assert.equal(after.destructionPursuitDamage?.stages?.postAttenuationPercent, 30);
    assert.equal(after.bodyDamageAttenuation.postAttenuationPercent, foe === "5" ? 30 : 0);
  }
});

test("low damage elemental pursuit includes Blessing once", () => {
  const result = calculateNormalAttackFromRequest(request("5", fallen, dark, "1040916700")).result;
  assert.equal(result.pursuitDamage?.stages?.postAttenuationPercent, 23);
});
