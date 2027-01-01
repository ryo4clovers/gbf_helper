import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateProtagonistHp } from "../../../../packages/calculator/protagonist/protagonistHpCalculator.ts";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { calculateNormalAttackPower } from "../../../../packages/calculator/damage/normal/normalAttackPowerCalculator.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";
import { calculateOtherWeaponSkills } from "../../../../packages/calculator/weapon/otherWeaponSkillCalculator.ts";
import { loadIncrementalWeaponCatalog } from "../../../../packages/calculator/weapon/weaponCatalog.ts";

const rows = [
  ["2192", "1040310600", "1", "normal", "2040094000", "2040034000"],
  ["2193", "1040415000", "2", "normal", "2040100000", "2040028000"],
  ["2194", "1040809400", "3", "normal", "2040084000", "2040027000"],
  ["2195", "1040212500", "4", "normal", "2040098000", "2040020000"],
  ["2196", "1040017000", "5", "normal", "2040080000", "2040047000"],
  ["2197", "1040911000", "6", "normal", "2040090000", "2040046000"],
  ["2198", "1040310700", "1", "magna", "2040034000", "2040094000"],
  ["2199", "1040415100", "2", "magna", "2040028000", "2040100000"],
  ["2200", "1040809500", "3", "magna", "2040027000", "2040084000"],
  ["2201", "1040212600", "4", "magna", "2040020000", "2040098000"],
  ["2202", "1040017100", "5", "magna", "2040047000", "2040080000"],
  ["2203", "1040911100", "6", "magna", "2040046000", "2040090000"],
] as const;
const catalog = loadIncrementalWeaponCatalog();

function config(weaponId: string, level = 250, skillLevel = 25, summonId?: string): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    characters: [], weapons: [{ weaponId, slot: 1, position: "main", level, skillLevel,
      uncapLevel: 6, attackOverride: 2000, hpOverride: 200 }],
    summons: summonId ? [{ slot: 1, position: "main", summonId, level: 250, uncapLevel: 6 }] : [],
  };
}

test("Falsehood: explicit skill 1726 supplies echo and gauge penalty at Lv200 on all twelve Opus weapons", () => {
  for (const [, weaponId] of rows) {
    for (const level of [199, 200]) {
      const input = config(weaponId, level, 20);
      input.weapons[0].skill3Id = "1726";
      const { deck, issues } = resolveCalculatorDeckConfig(input);
      assert.equal(issues.some(i => i.path === "weapons.0.skill3Id"), false, weaponId);
      assert.deepEqual(deck.weapons[0].skills?.filter(s => s.sourceKey === "skill3").map(s => s.id), ["1726"], weaponId);
      const effects = deck.effectiveWeaponSkillEffects!.filter(e => e.sourceSkillId === "1726");
      assert.deepEqual(effects.map(e => [e.kind, e.effectiveAmountPercent]), level === 200
        ? [["passive-pursuit", 20], ["charge-bar-gain-down", 100]] : [], weaponId);
    }
  }
  const original = resolveCalculatorDeckConfig(config("1040310600", 200, 20)).deck;
  assert.equal(original.weapons[0].skills?.find(s => s.sourceKey === "skill3")?.id, "502");
});

for (const [id, weaponId, element, group, matching, other] of rows) {
  test("Apotheosis " + id + " applies three effects once with the correct element and aura", () => {
    const effects = catalog.skills.get(id)!.effects;
    assert.equal(effects.length, 75);
    for (const [sl, amount, amp] of [[1, 8, 0.1], [10, 17, 1], [15, 20, 1.5], [20, 22, 1.75], [21, 22.4, 1.8],
      [22, 22.8, 1.85], [23, 23.2, 1.9], [24, 23.6, 1.95], [25, 24, 2]]) {
      const selected = effects.filter(e => e.skillLevel === sl);
      assert.deepEqual(selected.map(e => [e.kind, e.amountPercent]), [
        [group + "-attack-up", amount], [group + "-hp-up", amount], ["damage-dealt-up", amp],
      ]);
      assert.ok(selected.every(e => e.elementCode === element && e.boostGroup === group &&
        e.verificationStatus === (id === "2198" && sl === 25 ? "検証済み" : "下書き")));
    }
    for (const [level, sl, aura, amount, amp] of [
      [230, 20, matching, 59.4, 4.725], [250, 25, matching, 64.8, 5.4], [250, 25, other, 24, 2],
    ] as const) {
      const { deck } = resolveCalculatorDeckConfig(config(weaponId, level, sl, aura));
      const power = calculateNormalAttackPower(deck);
      assert.equal(group === "normal" ? power.totalEffectiveNormalAttackPercent : power.totalEffectiveMagnaAttackPercent, amount);
      assert.equal(calculateProtagonistHp(deck)!.weaponSkillHpPercent, amount);
      assert.equal(calculateOtherWeaponSkills(deck).damageDealt.effectivePercent, amp);
      assert.equal(deck.effectiveWeaponSkillEffects!.filter(e => e.sourceSkillId === id).length, 3);
    }
  });
}

for (const [id, weaponId, , group, matching] of [rows[1], rows[7]]) {
  test(id + " replaces Majesty once at Lv220 and Lv230 without inventing earlier IDs", () => {
    for (const [level, skillLevel, attack, amp] of [
      [219, 20, 20, 0], [220, 20, 22, 0], [229, 20, 22, 0], [230, 20, 22, 1.75],
      [230, 25, 22, 1.75], [250, 20, 22, 1.75], [250, 23, 23.2, 1.9],
    ]) {
      const { deck, issues } = resolveCalculatorDeckConfig(config(weaponId, level, skillLevel, matching));
      const first = deck.weapons[0].skills.find(s => s.sourceKey === "skill1")!;
      assert.equal(first.id, level < 230 ? undefined : id);
      assert.equal(issues.some(i => i.message.includes("神威") && i.message.includes("未照合")), level < 230);
      const active = deck.effectiveWeaponSkillEffects!.filter(e => e.kind === group + "-attack-up" || e.kind === group + "-hp-up");
      assert.deepEqual(active.map(e => e.effectiveAmountPercent), Array(2).fill(Number((attack * 2.7).toFixed(5))));
      assert.equal(calculateOtherWeaponSkills(deck).damageDealt.effectivePercent, Number((amp * 2.7).toFixed(5)));
    }
  });
}

test("missing weapon level or invalid uncap cannot grant Apotheosis", () => {
  const input = config(rows[1][1]);
  input.weapons[0].level = undefined;
  const missing = resolveCalculatorDeckConfig(input);
  assert.ok(!missing.deck.effectiveWeaponSkillEffects!.some(e => e.sourceSkillId === "2193"));
  assert.ok(missing.issues.some(i => i.message.includes("神醒")));
  Object.assign(input.weapons[0], { level: 250, uncapLevel: 5 });
  const capped = resolveCalculatorDeckConfig(input).deck;
  assert.equal(calculateOtherWeaponSkills(capped).damageDealt.effectivePercent, 0);
  assert.equal(calculateProtagonistHp(capped)!.weaponSkillHpPercent, 20);
});

test("illegal duplicates cannot combine normal and Omega first skills or pick different winners by effect", () => {
  const input = config(rows[1][1], 230, 20);
  for (const i of [1, 7]) input.weapons.push({ ...input.weapons[0], slot: input.weapons.length + 1,
    weaponId: rows[i][1], position: "grid", level: 250, skillLevel: 25 });
  const { deck, issues } = resolveCalculatorDeckConfig(input);
  assert.equal(calculateProtagonistHp(deck)!.weaponSkillHpPercent, 22);
  assert.equal(calculateOtherWeaponSkills(deck).damageDealt.effectivePercent, 1.75);
  assert.equal(issues.filter(i => i.message.includes("終末") && i.message.includes("1本")).length, 2);
});

test("weapon boosts add to the matching summon aura once for all three effects", () => {
  for (const [index, boostWeapon, expected] of [
    [4, "1040025900", [72, 72, 6]], // Optimus +30%
    [7, "1040119700", [69.6, 69.6, 5.8]], // Omega +20%
  ] as const) {
    const [id, weaponId, , , aura] = rows[index];
    const input = config(weaponId, 250, 25, aura);
    input.weapons.push({ weaponId: boostWeapon, slot: 2, position: "grid", level: 150, skillLevel: 15 });
    const { deck } = resolveCalculatorDeckConfig(input);
    assert.deepEqual(deck.effectiveWeaponSkillEffects!.filter(e => e.sourceSkillId === id)
      .map(e => e.effectiveAmountPercent), expected);
  }
});

test("SLv21 through 25 require access to final transcendence, not a maxed weapon", () => {
  for (const [level, sl] of [[239, 20], [240, 25], [249, 25], [250, 25]]) {
    const { deck, issues } = resolveCalculatorDeckConfig(config(rows[6][1], level, 25));
    assert.equal(deck.weapons[0].skillLevel, sl);
    assert.equal(issues.some(i => i.code === "weapon-skill-level-exceeds-uncap"), level === 239);
    assert.equal(calculateOtherWeaponSkills(deck).damageDealt.effectivePercent, sl === 20 ? 1.75 : 2);
  }
});

test("a sub-slot Opus stacks both matching auras and applies amplification only to matching allies", () => {
  const input = config(rows[7][1], 250, 25, rows[7][4]);
  input.weapons[0].position = "grid";
  input.weapons[0].slot = 2;
  input.weapons.unshift({ slot: 1, position: "main", weaponId: "1040007100", level: 150, skillLevel: 15 });
  const request = { schemaVersion: 1 as const, deckConfig: input, supportSummon: { summonId: rows[7][4] },
    enemy: { elementCode: "1", defense: 10, maxHp: 1e9 }, modifiers: {} };
  assert.equal(calculateNormalAttackFromRequest(request).result.otherWeaponSkills.damageDealt.effectivePercent, 0);
  input.weapons[0].weaponId = "1040420100";
  const { result } = calculateNormalAttackFromRequest(request);
  assert.equal(result.otherWeaponSkills.damageDealt.effectivePercent, 8.8);
  assert.equal(result.baseDamage.stages.find(s => s.stage === "damage-dealt")!.totalPercent, 8.8);
});
