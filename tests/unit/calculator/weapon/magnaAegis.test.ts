import { loadIncrementalWeaponCatalog } from "../../../../packages/calculator/weapon/weaponCatalog.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { calculateIncomingDamagePrediction } from "../../../../packages/calculator/damage/common/incomingDamageCalculator.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";
import { calculateBattleHp } from "../../../../packages/calculator/damage/common/battleHpCalculator.ts";
import { calculateCombatHp, calculateProtagonistHp } from "../../../../packages/calculator/protagonist/protagonistHpCalculator.ts";

function weapon(weaponId: string, skillLevel = 15, level = 150) {
  return { weaponId, level, skillLevel, attackOverride: 2000, hpOverride: 200 };
}

function config(...items: ReturnType<typeof weapon>[]): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    weapons: items.map((item, i) => ({ ...item, slot: i + 1, position: i ? "grid" : "main" })),
    characters: [],
    summons: [],
  };
}

function incoming(deckConfig: CalculatorDeckConfig, protagonistCurrentHpPercent = 50, turn = 1) {
  return calculateNormalAttackFromRequest({
    schemaVersion: 1, deckConfig, protagonistCurrentHpPercent, turn,
    enemy: { elementCode: "5", defense: 10, maxHp: 1e9, attack: 10000 }, modifiers: {},
  }).result.incomingDamage!;
}
function boost(deck: CalculatorDeckConfig, summonId: string) {
  deck.summons = [{ slot: 1, position: "main", summonId, level: 250, uncapLevel: 6 }];
  return deck;
}

const catalog = loadIncrementalWeaponCatalog();

for (const [skillId, weaponId, element, aura] of [
  ["44", "1040300900", "4", "2040020000"],
  ["67", "1040700700", "2", "2040028000"],
  ["95", "1040500500", "1", "2040034000"],
  ["102", "1040301100", "5", "2040047000"],
  ["115", "1040813100", "6", "2040046000"],
  ["117", "1040800100", "6", "2040046000"],
]) {
  test("Omega Aegis " + skillId + " scales once with the matching aura, from weapon Lv1", () => {
    const small = skillId === "115";
    const amounts = small ? [3, 12, 14.5] : [6, 15, 18, 20];
    const effects = catalog.skills.get(skillId)!.effects;
    assert.equal(effects.length, small ? 15 : 20);
    assert.ok(effects.every((e, index) => e.skillLevel === index + 1 && e.kind === "magna-hp-up"
      && e.elementCode === element && e.boostGroup === "magna" && e.verificationStatus === "下書き"));
    assert.deepEqual(effects.filter(e => [1, 10, 15, 20].includes(e.skillLevel!)).map(e => e.amountPercent), amounts);
    const first = resolveCalculatorDeckConfig(config(weapon(weaponId, 1, 1))).deck;
    assert.equal(calculateProtagonistHp(first)?.weaponSkillHpPercent, amounts[0]);
    const main = weapon(weaponId);
    const deck = resolveCalculatorDeckConfig(boost(config(main, main), aura)).deck;
    const hp = calculateProtagonistHp(deck)!;
    assert.equal(hp.weaponSkillHpPercent, small ? 78.3 : 97.2);
    assert.deepEqual(hp.appliedWeaponSkillEffects.map(e => e.sourceSkillId), [skillId, skillId]);
  });
}

test("Zechariah and Celeste Harp stack on dark allies only, independently of ordinary Aegis", () => {
  const input = config(weapon("1040813100"), weapon("1040800100", 20, 200), weapon("1040700700"));
  input.characters = ["6", "2"].map((elementCode, i) => ({
    characterId: i === 0 ? "3040456000" : "3040001000", position: "front", slot: i + 1,
    hpOverride: 1000, attackOverride: 10000, elementCode,
  }));
  const hp = calculateBattleHp(resolveCalculatorDeckConfig(boost(input, "2040028000")).deck);
  assert.equal(hp.protagonist?.weaponSkillHpPercent, 34.5);
  assert.deepEqual(hp.characters.map(c => c.result?.weaponSkillHpPercent), [34.5, 48.6]);
});

test("normal and Omega HP share the 400% cap, then overskill starts at 420%", () => {
  const grid = config(weapon("1040700700"), weapon("1040001600"));
  const effects = calculateProtagonistHp(resolveCalculatorDeckConfig(grid).deck)!.appliedWeaponSkillEffects;
  assert.deepEqual(effects.map(e => e.effectiveAmountPercent), [18, 21]);
  for (const [total, expected] of [[399.9, 4999], [400, 5000], [400.1, 5000], [419.9, 5000], [420, 5040], [800, 5800]]) {
    const result = calculateCombatHp({ baseHp: 1000, elementCode: "2",
      effects: [effects[0], { ...effects[1], effectiveAmountPercent: total - 18 }] })!;
    assert.equal(result.weaponSkillHpPercent, total);
    assert.equal(result.hp, expected);
  }
});

const sword = "1040001600";
const bow = weapon("1040700700");

test("Holy Knight's Honor unlocks at Lv120 in either slot and does not expire", () => {
  for (const level of [undefined, 119, 120]) {
    const item = weapon(sword, 10);
    for (const input of [config(item, bow), config(bow, item)]) {
      input.weapons.find(w => w.weaponId === sword)!.level = level;
      assert.equal(incoming(input, 100, 9).weaponDefensePercent, level === 120 ? 6.5 : 0);
    }
  }
  assert.equal(incoming(config(weapon("1040500500"), weapon(sword))).weaponDefensePercent, 0);
});

test("Holy Knight's Honor is independent of Varuna and Leviathan, while both HP skills boost separately", () => {
  for (const [aura, hp] of [["2040100000", 74.7], ["2040028000", 69.6]] as const) {
    const input = boost(config(bow, weapon(sword)), aura);
    const result = incoming(input);
    assert.equal(result.weaponDefensePercent, 7.5);
    assert.deepEqual(result.weaponDefenseContributions[0].appliedModifiers, []);
    assert.equal(result.nominalDamage, Math.ceil(10000 / 1.075));
    assert.equal(calculateProtagonistHp(resolveCalculatorDeckConfig(input).deck)?.weaponSkillHpPercent, hp);
  }
});

test("Holy Knight's Honor adds copies and shares 400% weapon DEF with Garrison", () => {
  const input = config(weapon(sword, 1), weapon(sword, 15), weapon("1040316300", 15));
  const half = incoming(input);
  assert.equal(half.weaponDefensePercent, 2 + 7.5 + 12.5 * 1.875);
  assert.equal(incoming(input, 100).weaponDefensePercent, 9.5);
  const capped = boost(config(weapon(sword), ...Array(4).fill(weapon("1040316300", 15))), "2040100000");
  assert.equal(incoming(capped, 1).weaponDefensePercent, 400);
  const honor = half.weaponDefenseContributions.find(e => e.sourceSkillId === "534")!;
  assert.equal(calculateIncomingDamagePrediction(5000, 0, [], {}, [
    { ...honor, effectiveAmountPercent: 399 }, honor,
  ]).nominalDamage, 1000);
});

test("undocumented Honor levels warn without substituting or dropping the first skill", () => {
  const result = resolveCalculatorDeckConfig(config(weapon(sword, 11)));
  assert.ok(result.issues.some(i => i.code === "weapon-skill-level-unresolved" && i.message.includes("534")));
  assert.ok(!result.deck.effectiveWeaponSkillEffects!.some(e => e.sourceSkillId === "534"));
  assert.equal(calculateProtagonistHp(result.deck)?.weaponSkillHpPercent, 18.6);
});
