import assert from "node:assert/strict";
import { test } from "node:test";
import { convertDeckResponseToCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckConfig.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import { resolveBattleSupportSummon } from "../../../../packages/calculator/summon/summonCatalog.ts";
import { resolveEffectiveWeaponSkillEffects } from "../../../../packages/calculator/weapon/weaponEffectResolver.ts";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { calculateNormalAttackPower } from "../../../../packages/calculator/damage/normal/normalAttackPowerCalculator.ts";
import { calculateProtagonistMultiattackRates } from "../../../../packages/calculator/damage/normal/multiattackRateCalculator.ts";
import { calculateNormalAttackSkillFrames } from "../../../../packages/calculator/damage/normal/normalAttackSkillFrames.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";

const rows = [
  ["2213", "1040415000", "2040100000", "2040028000", "2040447000", "1040029000"],
  ["2214", "1040809400", "2040084000", "2040027000", "2040451000", "1040918300"],
  ["2215", "1040212500", "2040098000", "2040020000", "2040452000", "1040122800"],
] as const;

function config(opus: string, summonId: string): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    characters: [], weapons: [{ slot: 1, position: "main", weaponId: opus, level: 250,
      uncapLevel: 6, skillLevel: 25, attackOverride: 2000, hpOverride: 200 }],
    summons: [{ slot: 1, position: "main", summonId, level: 250, uncapLevel: 6 }],
  };
}

function support(masterId: string) {
  return resolveBattleSupportSummon({ schemaVersion: 1, enemies: [], supportSummon: { masterId } })!;
}

function resolved(input: CalculatorDeckConfig, friend: string) {
  return resolveCalculatorDeckConfig(input, support(friend)).deck;
}

const amounts = [40, 7, 25, 25, 10];
for (const [id, opus, primal, magna, taboo, verboten] of rows) {
  test("Extremity " + id + " activates at 280% in each family separately and does not scale above it", () => {
    for (const stone of [primal, magna, taboo]) {
      const input = config(opus, stone);
      input.summons = [];
      const { weapons } = resolved(input, stone);
      for (const percent of [279, 280, 340]) {
        const aura = structuredClone(support(stone));
        const boost = aura.aura.effects.find(e => e.kind === "normal-skill-boost")!;
        boost.amountPercent = percent;
        const effects = resolveEffectiveWeaponSkillEffects(weapons, [], aura).effects.filter(e => e.sourceSkillId === id);
        assert.deepEqual(effects.map(e => e.effectiveAmountPercent), percent < 280 ? [] : amounts);
        assert.ok(effects.every(e => !e.appliedModifiers.length && e.verificationStatus === "下書き"));
      }
    }
    for (const [main, friend] of [[primal, magna], [magna, primal], [primal, taboo]]) {
      const deck = resolved(config(opus, main), friend);
      assert.ok(!deck.effectiveWeaponSkillEffects!.some(e => e.sourceSkillId === id));
    }
  });

  test("Extremity " + id + " uses the transcended stage and is independent of SLv", () => {
    const input = config(opus, primal);
    for (const [level, uncapLevel, active] of [
      [200, 5, false], [200, 6, true], [200, undefined, false], [201, undefined, true],
      [250, 5, false], [undefined, undefined, false], [210, 6, true],
    ] as const) {
      Object.assign(input.weapons[0], { level, uncapLevel, skillLevel: 20 });
      const deck = resolved(input, primal);
      assert.deepEqual(deck.effectiveWeaponSkillEffects!.filter(e => e.sourceSkillId === id)
        .map(e => e.effectiveAmountPercent), active ? amounts : []);
    }
  });

  test("Extremity " + id + " applies to matching allies and each of the five weapon frames", () => {
    const input = config(opus, magna);
    const deck = resolved(input, magna);
    for (const [elementCode, active] of [[deck.protagonist.elementCode!, true], ["1", false]] as const) {
      const actor = { ...deck, protagonist: { ...deck.protagonist, elementCode } };
      assert.equal(calculateNormalAttackPower(actor).totalEffectiveExAttackPercent, active ? 40 : 0);
      const rates = calculateProtagonistMultiattackRates(actor);
      assert.equal(rates.weaponSkillDoubleAttackRatePercent, active ? 25 : 0);
      assert.equal(rates.weaponSkillTripleAttackRatePercent, active ? 25 : 0);
      const frames = calculateNormalAttackSkillFrames(actor);
      assert.equal(frames.specialDamageAmplification.effectivePercent, active ? 10 : 0);
      assert.equal(frames.damageAmplification.effectivePercent, 0);
    }
    const { result } = calculateNormalAttackFromRequest({ schemaVersion: 1, deckConfig: input,
      supportSummon: { summonId: magna }, enemy: { elementCode: "1", defense: 10, maxHp: 1e9 }, modifiers: {} });
    assert.equal(result.bodyDamageAttenuation.normalFrameDamageCapPercent, 7);
    assert.equal(result.normalAttackSkillFrames.specialDamageAmplification.effectivePercent, 10);
  });

  test("Extremity " + id + " counts same-element exorcism levels once per slot for both 4-star auras", () => {
    const input = config(opus, taboo);
    Object.assign(input.summons[0], { level: 150, uncapLevel: 4 });
    for (let i = 0; i < 4; i++) input.weapons.push({ weaponId: verboten, position: "grid",
      level: 150, uncapLevel: 4, slot: i + 2, skillLevel: 15, exorcisionLevel: 4 });
    input.weapons.push({ weaponId: "1040220800", position: "grid", slot: 6, exorcisionLevel: 5 });
    for (const lv of [3, 4, 5]) {
      input.weapons[1].exorcisionLevel = lv;
      const deck = resolved(input, taboo);
      assert.equal(deck.effectiveWeaponSkillEffects!.some(e => e.sourceSkillId === id), lv >= 4);
    }
  });
}

test("imported Opus slot 3 cannot activate the catalogue example when a different key is selected", () => {
  for (const skill_id of ["2213", "1726", "99999"]) {
    const input = convertDeckResponseToCalculatorDeckConfig({ deck: { npc: {}, pc: {
      param: {}, summons: {}, sub_summons: {}, weapons: {
        1: { master: { id: rows[0][1], series_id: "3" }, param: { id: "instance", evolution: 6, level: 250, skill_level: 25 },
          skill3: { skill_id } },
      },
    } } });
    assert.equal(input.weapons[0].skill3Id, skill_id);
    input.summons = config(rows[0][1], rows[0][2]).summons;
    const { deck, issues } = resolveCalculatorDeckConfig(input, support(rows[0][2]));
    assert.equal(deck.effectiveWeaponSkillEffects!.some(e => e.sourceSkillId === "2213"), skill_id === "2213");
    assert.equal(deck.effectiveWeaponSkillEffects!.some(e => e.sourceSkillId === "1726"), skill_id === "1726");
    assert.equal(issues.some(i => i.path === "weapons.0.skill3Id"), skill_id === "99999");
  }
});

test("duplicate Opus input cannot double-count Extremity and the main weapon is not required", () => {
  const [, opus, primal] = rows[2];
  const input = config(opus, primal);
  input.weapons.push({ ...input.weapons[0], slot: 2, position: "grid" });
  const count = () => resolved(input, primal).effectiveWeaponSkillEffects!.filter(e => e.sourceSkillId === "2215").length;
  assert.equal(count(), 5);
  input.weapons[0] = { weaponId: "1040117200", slot: 1, position: "main", level: 150, skillLevel: 15 };
  assert.equal(count(), 5);
  const deck = resolved(input, primal);
  const frames = calculateNormalAttackSkillFrames(deck);
  assert.equal(frames.damageAmplification.effectivePercent, 14.1);
  assert.equal(frames.specialDamageAmplification.effectivePercent, 10);
});

test("Extremity adds to Vivification in the 20% cap and keeps EX attack additive", () => {
  const [, opus, , magna] = rows[2];
  const input = config(opus, magna);
  for (let i = 0; i < 4; i++) input.weapons.push({ weaponId: "1040516800", slot: i + 2,
    position: "grid", level: 150, skillLevel: 15 });
  const { result } = calculateNormalAttackFromRequest({ schemaVersion: 1, deckConfig: input,
    supportSummon: { summonId: magna }, enemy: { elementCode: "1", defense: 10, maxHp: 1e9 }, modifiers: {} });
  assert.equal(result.bodyDamageAttenuation.normalFrameDamageCapRawPercent, 23);
  assert.equal(result.bodyDamageAttenuation.normalFrameDamageCapPercent, 20);
  assert.equal(result.attackPower.totalEffectiveExAttackPercent, 72);
});
