import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateIlsaDamage } from "../../../../packages/calculator/character/ilsaDamage.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import { calculateOtherWeaponSkills } from "../../../../packages/calculator/weapon/otherWeaponSkillCalculator.ts";
import { loadIncrementalWeaponCatalog } from "../../../../packages/calculator/weapon/weaponCatalog.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";

function config(elementCode: string, ids: string[], skillLevel = 15, summonId?: string): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { elementCode, attackOverride: 10000, hpOverride: 1000, jobId: "110001", jobLevel: 20 },
    weapons: ids.map((weaponId, i) => ({
      slot: i + 1, position: i ? "grid" : "main", weaponId, level: 150, uncapLevel: 4, skillLevel,
    })),
    summons: summonId ? [{ slot: 1, position: "main", summonId, level: 250, uncapLevel: 6 }] : [],
  };
}

test("all six Arts IDs have only the documented unboosted ability cap levels", () => {
  const { skills } = loadIncrementalWeaponCatalog();
  for (const [i, id] of ["1126", "1286", "1316", "1471", "1166", "1302"].entries()) {
    const effects = skills.get(id)!.effects;
    assert.deepEqual(effects.map(e => [e.skillLevel, e.amountPercent]), [[1, 5.5], [10, 10], [15, 15], [20, 20]], id);
    assert.ok(effects.every(e => e.kind === "ability-damage-cap-up" && e.elementCode === String(i + 1)
      && e.boostGroup === undefined && e.verificationStatus === "下書き" && e.source), id);
  }
});

test("Arts shares the 100% cap with Tempering but only Tempering receives Colossus", () => {
  const { deck } = resolveCalculatorDeckConfig(config("1", [
    "1040317400", ...Array(6).fill("1040912900"),
  ], 15, "2040034000"));
  const { abilityDamageCap } = calculateOtherWeaponSkills(deck);
  assert.equal(abilityDamageCap.uncappedPercent, 104.85);
  assert.equal(abilityDamageCap.effectivePercent, 100);
  assert.equal(abilityDamageCap.contributions.filter(e => e.sourceSkillId === "1126").length, 6);
  const other = calculateOtherWeaponSkills({ ...deck, protagonist: { elementCode: "2" } });
  assert.equal(other.abilityDamageCap.effectivePercent, 0);
});

test("unpublished Arts levels are reported without fallback", () => {
  const { deck, issues } = resolveCalculatorDeckConfig(config("1", ["1040912900"], 12));
  assert.ok(issues.some(i => i.code === "weapon-skill-level-unresolved" && i.message.includes("1126")));
  assert.equal(calculateOtherWeaponSkills(deck).abilityDamageCap.contributions.length, 0);
});

test("Graphite Arts reaches ally ability cap once under Hades without affecting charge attacks", () => {
  const deckConfig = config("6", ["1040014300", "1040212900"], 15, "2040090000");
  deckConfig.characters = [{ slot: 1, position: "front", characterId: "3040456000",
    level: 80, attackOverride: 10000, hpOverride: 1000 }];
  const request = { schemaVersion: 1 as const, deckConfig, enemy: { elementCode: "5", defense: 10, maxHp: 1e9 },
    attacker: { characterSlot: 1, currentHpPercent: 100 }, modifiers: {} };
  const ability = calculateIlsaDamage(request, "ability", 1).trace;
  assert.equal(ability.capContributions.weaponAbilityCap, 15);
  assert.equal(ability.damageContributions.weapon, 0);
  const charge = calculateIlsaDamage(request, "charge", 1).trace;
  assert.equal(charge.capContributions.weaponAbilityCap, 0);
  assert.equal(charge.capContributions.weaponChargeCap, 0);
});
