import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import { resolveBattleSupportSummon } from "../../../../packages/calculator/summon/summonCatalog.ts";
import { resolveEffectiveWeaponSkillEffects } from "../../../../packages/calculator/weapon/weaponEffectResolver.ts";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";
import { calculateIncomingDamagePrediction } from "../../../../packages/calculator/damage/common/incomingDamageCalculator.ts";

// Skill, Revan weapon, primal, Omega, Taboo, Verboten weapon, second skill.
const rows = [
  ["2103", "1040713000", "2040094000", "2040034000", "2040446000", "1040518800", "2145"],
  ["2104", "1040618000", "2040100000", "2040028000", "2040447000", "1040029000", "2152"],
  ["2105", "1040316700", "2040084000", "2040027000", "2040451000", "1040918300", "2147"],
  ["2106", "1040316900", "2040098000", "2040020000", "2040452000", "1040122800", "2154"],
  ["2107", "1040117600", "2040080000", "2040047000", "2040453000", "1040221100", "2161"],
  ["2108", "1040816100", "2040090000", "2040046000", "2040454000", "1040029500", "2162"],
] as const;

function config(weaponId: string, summonId: string): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    characters: [], weapons: [{ slot: 1, position: "main", weaponId, level: 150,
      uncapLevel: 4, skillLevel: 15, attackOverride: 2000, hpOverride: 200 }],
    summons: [{ slot: 1, position: "main", summonId, level: 250, uncapLevel: 6 }],
  };
}

function support(masterId: string) {
  return resolveBattleSupportSummon({ schemaVersion: 1, enemies: [], supportSummon: { masterId } })!;
}

function resolved(input: CalculatorDeckConfig, friend: string) {
  return resolveCalculatorDeckConfig(input, support(friend)).deck;
}

function predict(deckConfig: CalculatorDeckConfig, summonId: string) {
  return calculateNormalAttackFromRequest({
    schemaVersion: 1, deckConfig, supportSummon: { summonId }, turn: 9, protagonistCurrentHpPercent: 50,
    enemy: { elementCode: "1", defense: 10, maxHp: 1e9, attack: 10000 }, modifiers: {},
  }).result;
}

for (const [id, weapon, primal, magna, taboo, verboten, second] of rows) {
  test("Enforcement " + id + " checks each boost family independently from Lv1", () => {
    const input = config(weapon, primal);
    input.summons = [];
    Object.assign(input.weapons[0], { level: 1, skillLevel: 1 });
    const { weapons } = resolveCalculatorDeckConfig(input).deck;
    for (const stone of [primal, magna, taboo]) {
      for (const percent of [279, 280, 340]) {
        const aura = structuredClone(support(stone));
        const boost = aura.aura.effects.find(e => e.kind === "normal-skill-boost")!;
        boost.amountPercent = percent;
        const effects = resolveEffectiveWeaponSkillEffects(weapons, [], aura).effects.filter(e => e.sourceSkillId === id);
        assert.deepEqual(effects.map(e => [e.kind, e.effectiveAmountPercent]), percent < 280 ? [] :
          [["ex-attack-up", 20], ["weapon-defense-up", 15]]);
        assert.ok(effects.every(e => !e.appliedModifiers.length && e.verificationStatus === "下書き"));
      }
    }
    const mixed = resolved(config(weapon, primal), magna).effectiveWeaponSkillEffects!;
    assert.ok(!mixed.some(e => e.sourceSkillId === id));
    assert.equal(mixed.filter(e => e.sourceSkillId === second).length, 2);
  });

  test("Enforcement " + id + " adds main and grid copies only for the matching element", () => {
    const input = config(weapon, magna);
    input.weapons.push({ ...input.weapons[0], position: "grid", slot: 2 });
    const r = predict(input, magna);
    assert.equal(r.attackPower.totalEffectiveExAttackPercent, 40);
    assert.equal(r.incomingDamage!.weaponDefensePercent, 30);
    assert.equal(r.incomingDamage!.nominalDamage, Math.ceil(10000 / 1.3));
    input.weapons[0].weaponId = id === "2103" ? "1040700700" : "1040500500";
    const foreign = predict(input, magna);
    assert.equal(foreign.attackPower.totalEffectiveExAttackPercent, 0);
    assert.equal(foreign.incomingDamage!.weaponDefensePercent, 0);
  });

  test("Enforcement " + id + " triggers at 16 exorcism levels with two 4-star Taboo auras", () => {
    const input = config(weapon, taboo);
    Object.assign(input.summons[0], { level: 150, uncapLevel: 4 });
    for (let slot = 2; slot <= 5; slot++) input.weapons.push({ weaponId: verboten, position: "grid",
      level: 150, uncapLevel: 4, slot, skillLevel: 15, exorcisionLevel: 4 });
    input.weapons.push({ weaponId: id === "2103" ? rows[1][5] : rows[0][5], position: "grid",
      slot: 6, level: 150, uncapLevel: 4, skillLevel: 15, exorcisionLevel: 5 });
    for (const lv of [3, 4]) {
      input.weapons[1].exorcisionLevel = lv;
      assert.equal(resolved(input, taboo).effectiveWeaponSkillEffects!.some(e => e.sourceSkillId === id), lv === 4);
    }
  });
}

test("light and dark Taboo 5-star main plus 4-star support reach 280.5% at 11 levels", () => {
  for (const [id, weapon, , , taboo, verboten] of rows.slice(4)) {
    const input = config(weapon, taboo);
    Object.assign(input.summons[0], { level: 200, uncapLevel: 5 });
    for (let slot = 2; slot <= 4; slot++) input.weapons.push({ weaponId: verboten, position: "grid",
      level: 150, uncapLevel: 4, slot, skillLevel: 15, exorcisionLevel: 4 });
    for (const lv of [2, 3]) {
      input.weapons[1].exorcisionLevel = lv;
      assert.equal(resolved(input, taboo).effectiveWeaponSkillEffects!.some(e => e.sourceSkillId === id), lv === 3);
    }
  }
});

test("Enforcement adds ordinary EX beyond 80% and shares the 400% weapon DEF cap", () => {
  const [, weapon, primal] = rows[1];
  const input = config(weapon, primal);
  for (let slot = 2; slot <= 5; slot++) input.weapons.push({ ...input.weapons[0], position: "grid", slot });
  const result = predict(input, primal);
  assert.equal(result.attackPower.totalEffectiveExAttackPercent, 100);
  const defense = result.incomingDamage!.weaponDefenseContributions[0];
  for (const other of [384, 385, 386]) {
    const r = calculateIncomingDamagePrediction(5000, 0, [], {}, [
      { ...defense, effectiveAmountPercent: other }, defense,
    ]);
    assert.equal(r.weaponDefensePercent, Math.min(400, other + 15));
  }
});

test("Enforcement adds to the EX bonus from a separate attack awakening", () => {
  const [, weapon, primal] = rows[5];
  const input = config(weapon, primal);
  input.weapons.push({ weaponId: "1040422300", position: "grid", slot: 2, level: 150,
    uncapLevel: 4, skillLevel: 15, awakening: { formCode: "1", level: 20 } });
  assert.equal(predict(input, primal).attackPower.totalEffectiveExAttackPercent, 30);
});
