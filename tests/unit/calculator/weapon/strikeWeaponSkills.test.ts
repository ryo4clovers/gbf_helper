import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { calculateNormalAttackSkillFrames } from "../../../../packages/calculator/damage/normal/normalAttackSkillFrames.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";
import { calculateOtherWeaponSkills } from "../../../../packages/calculator/weapon/otherWeaponSkillCalculator.ts";
import { loadIncrementalWeaponCatalog } from "../../../../packages/calculator/weapon/weaponCatalog.ts";

const earth = "1040517000";
const light = "1040122000";
const ripening = "1040621300";
const eleventh = "1040621100";
const stages = [[1, 2.75], [10, 5], [15, 7.5]] as const;

function config(...ids: string[]): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    weapons: ids.map((weaponId, i) => ({ weaponId, slot: i + 1, position: i ? "grid" : "main",
      level: 150, skillLevel: 15, uncapLevel: 4, attackOverride: 2000, hpOverride: 200 })),
    characters: [], summons: [],
  };
}

function cap(input: CalculatorDeckConfig) {
  return calculateNormalAttackSkillFrames(resolveCalculatorDeckConfig(input).deck).damageCap;
}

test("Strike has separate unboosted level rows for the four native IDs", () => {
  const { skills } = loadIncrementalWeaponCatalog();
  for (const [id, element] of [["2465", "1"], ["2466", "2"], ["2467", "3"], ["2469", "5"]]) {
    const effects = skills.get(id)!.effects;
    assert.deepEqual(effects.map(e => [e.skillLevel, e.amountPercent]), stages);
    assert.ok(effects.every(e => e.kind === "normal-only-damage-cap-up" && e.elementCode === element &&
      !e.boostGroup && !e.protagonistOnly && !e.mainWeaponOnly && e.verificationStatus === "下書き" && e.source));
  }
});

for (const [id, weaponId, primal, maxUncap] of [
  ["2465", "1040121100", "2040094000", 3], ["2466", "1040518100", "2040100000", 4],
  ["2467", earth, "2040084000", 4], ["2467", "1040622200", "2040084000", 3],
  ["2469", light, "2040080000", 4],
] as const) {
  test("Strike " + id + " on " + weaponId + " works from Lv1 with no primal scaling", () => {
    const input = config(weaponId);
    input.summons = [{ slot: 1, position: "main", summonId: primal, level: 250, uncapLevel: 6 }];
    for (const [sl, expected] of stages) {
      Object.assign(input.weapons[0], { skillLevel: sl, uncapLevel: maxUncap,
        level: sl === 1 ? 1 : maxUncap === 3 ? 100 : 150 });
      const { deck, issues } = resolveCalculatorDeckConfig(input);
      const result = calculateNormalAttackSkillFrames(deck).damageCap;
      assert.equal(result.contributions.length, 1);
      assert.equal(result.contributions[0].sourceSkillId, id);
      assert.deepEqual(result.contributions[0].appliedModifiers, []);
      const clamped = maxUncap === 3 && sl === 15;
      assert.equal(result.effectivePercent, clamped ? 5 : expected);
      assert.equal(issues.some(i => i.code === "weapon-skill-level-exceeds-uncap"), clamped);
    }
  });
}

for (const [gated, initial] of [[ripening, earth], [eleventh, light]]) {
  test("Strike Lv120 only gates the third slot on " + gated, () => {
    for (const input of [config(gated, initial), config(initial, gated)]) {
      input.weapons.find(w => w.weaponId === initial)!.level = 1;
      for (const level of [undefined, 119, 120]) {
        input.weapons.find(w => w.weaponId === gated)!.level = level;
        const result = cap(input);
        assert.equal(result.effectivePercent, level === 120 ? 15 : 7.5);
        assert.equal(result.contributions.some(e => e.sourceWeaponId === gated), level === 120);
      }
    }
  });
}

test("undocumented Strike levels warn only when unlocked, retaining the other copy", () => {
  const input = config(earth, ripening);
  input.weapons[1].skillLevel = 12;
  for (const level of [119, 120]) {
    input.weapons[1].level = level;
    const { deck, issues } = resolveCalculatorDeckConfig(input);
    assert.equal(issues.some(i => i.code === "weapon-skill-level-unresolved" && i.message.includes("2467")), level === 120);
    assert.equal(calculateNormalAttackSkillFrames(deck).damageCap.effectivePercent, 7.5);
  }
});

test("Strike shares 20% with Striking Art without raising ability or charge caps", () => {
  const input = config(earth, earth, "1040316700", light);
  assert.equal(cap(config(earth, earth, light)).effectivePercent, 15);
  assert.equal(cap(input).rawPercent, 20);
  input.weapons.push({ ...input.weapons[1], slot: 5 });
  const { deck } = resolveCalculatorDeckConfig(input);
  const frame = calculateNormalAttackSkillFrames(deck).damageCap;
  assert.equal(frame.rawPercent, 27.5);
  assert.equal(frame.effectivePercent, 20);
  assert.equal(calculateOtherWeaponSkills(deck).abilityDamageCap.effectivePercent, 10);
  assert.equal(calculateOtherWeaponSkills(deck).chargeDamageCap.effectivePercent, 0);
});

test("Strike and Zenith Strike combine independently of the general cap in normal damage", () => {
  const deckConfig = config(light, eleventh, "1040117600", "1040914500");
  deckConfig.summons = [{ slot: 1, position: "main", summonId: "2040047000", level: 250, uncapLevel: 6 }];
  const { result } = calculateNormalAttackFromRequest({ schemaVersion: 1, deckConfig,
    supportSummon: { summonId: "2040047000" }, enemy: { elementCode: "6", defense: 10, maxHp: 1e9 }, modifiers: {} });
  assert.equal(result.normalAttackSkillFrames.damageCap.rawPercent, 20);
  assert.equal(result.bodyDamageAttenuation.normalFrameDamageCapPercent, 7);
  assert.equal(result.bodyDamageAttenuation.damageCapUpPercent, 27);
  assert.equal(calculateOtherWeaponSkills(resolveCalculatorDeckConfig(deckConfig).deck).chargeDamageCap.effectivePercent, 10);
});
