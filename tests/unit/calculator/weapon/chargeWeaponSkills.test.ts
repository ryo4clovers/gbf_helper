import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateIlsaDamage } from "../../../../packages/calculator/character/ilsaDamage.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import { resolveBattleSupportSummon } from "../../../../packages/calculator/summon/summonCatalog.ts";
import { calculateOtherWeaponSkills } from "../../../../packages/calculator/weapon/otherWeaponSkillCalculator.ts";
import { loadIncrementalWeaponCatalog } from "../../../../packages/calculator/weapon/weaponCatalog.ts";
import { calculateWeaponChargeDamage } from "../../../../packages/calculator/weapon/weaponChargeAttack.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";

test("all 36 official IDs have the expected element, aura group and SLv15 effects", () => {
  const catalog = loadIncrementalWeaponCatalog();
  const ids = new Set<string>();
  for (const [group, elements, boost, damage, cap] of [
    ["639 640 641 642 643 644", "123456", "normal", 7.5, 0],
    ["646 648 649 650", "2456", "normal", 9.5, 0],
    ["651 652 653 654 655 656", "123456", "normal", 12.5, 0],
    ["1549", "3", undefined, 25, 0],
    ["1081 1082 1083 1084 1086", "12346", "normal", 7.5, 3],
    ["1087 1089 1091 1092", "1356", "normal", 9.5, 5],
    ["1097 1098", "56", "normal", 12.5, 6.8],
    ["932 949", "26", "magna", 9.5, 9.5],
    ["777 778 779 780 781 782", "123456", undefined, 0, 15],
  ] as const) {
    for (const [i, id] of group.split(" ").entries()) {
      ids.add(id);
      const skill = catalog.skills.get(id)!;
      const effects = skill.effects.filter(e => e.skillLevel === 15);
      assert.deepEqual(effects.map(e => [e.kind, e.amountPercent]), [
        ...(damage ? [["charge-damage-up", damage]] : []),
        ...(cap ? [["charge-damage-cap-up", cap]] : []),
      ], id);
      assert.ok(skill.effects.every(e => e.elementCode === elements[i] && e.boostGroup === boost), id);
      assert.ok(skill.effects.every(e => e.verificationStatus === "下書き" && e.source), id);
      assert.ok([...catalog.weapons.values()].some(w => w.skillSlots.some(s => s.skillId === id)), id);
    }
  }
  assert.equal(ids.size, 36);
});

function config(elementCode: string, ids: string[], summonId?: string, skillLevel = 15): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { elementCode, attackOverride: 10000, hpOverride: 1000, jobId: "110001", jobLevel: 20 },
    weapons: ids.map((weaponId, index) => ({
      slot: index + 1, position: index ? "grid" : "main", weaponId, level: 150, uncapLevel: 4, skillLevel,
    })),
    summons: summonId ? [{ slot: 1, position: "main", summonId, level: 250, uncapLevel: 6 }] : [],
  };
}

test("Tyros Zither SLv15 boosts both effects with Leviathan and neither with Varuna", () => {
  for (const [summonId, amount] of [["2040028000", 25.65], ["2040100000", 9.5]] as const) {
    const { deck } = resolveCalculatorDeckConfig(config("2", ["1040808200"], summonId));
    const { chargeDamage, chargeDamageCap } = calculateOtherWeaponSkills(deck);
    assert.equal(chargeDamage.effectivePercent, amount);
    assert.equal(chargeDamageCap.effectivePercent, amount);
    assert.equal(chargeDamage.contributions[0].sourceSkillId, "932");
    assert.equal(calculateOtherWeaponSkills({ ...deck, protagonist: { elementCode: "6" } }).chargeDamage.effectivePercent, 0);
  }
});

test("Mystery and Excelsior on one weapon resolve independently at SLv12", () => {
  const { deck } = resolveCalculatorDeckConfig(config("2", ["1040016000"], "2040100000", 12));
  const { chargeDamage, chargeDamageCap } = calculateOtherWeaponSkills(deck);
  assert.equal(chargeDamage.effectivePercent, 16.2);
  assert.equal(chargeDamageCap.effectivePercent, 12);
  assert.deepEqual(chargeDamageCap.contributions[0].appliedModifiers, []);
});

test("Galleon's Jaw ignores Titan and small Sentence does not guess missing intermediate values", () => {
  const jaw = resolveCalculatorDeckConfig(config("3", ["1040513400"], "2040084000"));
  assert.equal(calculateOtherWeaponSkills(jaw.deck).chargeDamage.effectivePercent, 25);
  const missing = resolveCalculatorDeckConfig(config("1", ["1040814300"], undefined, 11));
  assert.ok(missing.issues.some(issue => issue.code === "weapon-skill-level-unresolved" && issue.message.includes("1081")));
  const result = calculateOtherWeaponSkills(missing.deck);
  assert.equal(result.chargeDamage.contributions.length, 0);
  assert.equal(result.chargeDamageCap.contributions.length, 0);
});

test("double Celeste and mixed skill families reach shared limits after aura resolution", () => {
  const support = resolveBattleSupportSummon({ schemaVersion: 1, enemies: [], supportSummon: { masterId: "2040046000" } });
  const { deck } = resolveCalculatorDeckConfig(config("6", [
    "1040414200", "1040414200", "1040414200", "1040220700", "1040307100",
  ], "2040046000"), support);
  const { chargeDamage, chargeDamageCap } = calculateOtherWeaponSkills(deck);
  assert.equal(chargeDamage.uncappedPercent, 134.9);
  assert.equal(chargeDamage.effectivePercent, 120);
  assert.equal(chargeDamageCap.uncappedPercent, 145.4);
  assert.equal(chargeDamageCap.effectivePercent, 100);
});

test("normal Sentence reaches protagonist and ally CA traces but not ability traces", () => {
  const deckConfig = config("6", ["1040014300", "1040220700"], "2040090000");
  deckConfig.characters = [{ slot: 1, position: "front", characterId: "3040456000",
    level: 80, attackOverride: 10000, hpOverride: 1000 }];
  const request = { schemaVersion: 1 as const, deckConfig, enemy: { elementCode: "5", defense: 10, maxHp: 1e9 }, modifiers: {} };
  const ally = { ...request, attacker: { characterSlot: 1, currentHpPercent: 100 } };
  for (const { trace } of [calculateWeaponChargeDamage(request), calculateIlsaDamage(ally, "charge", 1)]) {
    assert.equal(trace.damageContributions.weapon, 25.65);
    assert.equal(trace.capContributions.weaponChargeCap, 13.5);
  }
  const { trace } = calculateIlsaDamage(ally, "ability", 1);
  assert.equal(trace.capContributions.weaponChargeCap, 0);
});
