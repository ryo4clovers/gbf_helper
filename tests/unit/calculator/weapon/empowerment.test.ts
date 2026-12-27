import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";
import { summarizeWeaponDamageDealt } from "../../../../packages/calculator/weapon/otherWeaponSkillCalculator.ts";
import { loadIncrementalWeaponCatalog } from "../../../../packages/calculator/weapon/weaponCatalog.ts";

const spear = "1040220800";
const belmervolk = "2040446000";

function grid(...levels: number[]): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    weapons: levels.map((exorcisionLevel, i) => ({ weaponId: spear, slot: i + 1, position: i ? "grid" : "main",
      exorcisionLevel, level: 150, uncapLevel: 4, skillLevel: 15 })),
    characters: [], summons: [],
  };
}

function totals(input: CalculatorDeckConfig) {
  return summarizeWeaponDamageDealt(resolveCalculatorDeckConfig(input).deck);
}

function paired(...levels: number[]) {
  const deckConfig = grid(...levels);
  deckConfig.summons.push({ slot: 1, position: "main", summonId: belmervolk, uncapLevel: 4 });
  return { schemaVersion: 1 as const, deckConfig, supportSummon: { summonId: belmervolk },
    enemy: { elementCode: "4", defense: 10, maxHp: 1e9 }, modifiers: {} };
}

test("2807 grants percentage amplification from Lv1, limited to SLv10 before 4 stars", () => {
  const effects = loadIncrementalWeaponCatalog().skills.get("2807")!.effects;
  assert.deepEqual(effects.map(e => e.amountPercent),
    [0.12, 0.24, 0.36, 0.48, 0.6, 0.72, 0.84, 0.96, 1.08, 1.2, 1.32, 1.44, 1.56, 1.68, 1.8]);
  assert.ok(effects.every((e, i) => e.skillLevel === i + 1 && e.kind === "damage-dealt-up"
    && e.boostGroup === "evil" && e.elementCode === "1" && e.verificationStatus === "下書き"));
  for (const [level, uncapLevel, skillLevel, expected] of [[1, 0, 1, 0.12], [100, 3, 15, 1.2], [150, 4, 15, 1.8]]) {
    const input = grid(1);
    Object.assign(input.weapons[0], { level, uncapLevel, skillLevel });
    assert.equal(totals(input).effectivePercent, expected);
  }
  const input = grid(5);
  input.weapons[0].skillLevel = undefined;
  const { deck, issues } = resolveCalculatorDeckConfig(input);
  assert.equal(summarizeWeaponDamageDealt(deck).effectivePercent, 0);
  assert.ok(issues.some(i => i.code === "weapon-skill-level-unresolved" && i.message.includes("2807")));
});

test("2807 accepts only matching main/support Taboo auras and counts exorcision once per weapon", () => {
  for (const [uncapLevel, base] of [40, 40, 40, 80, 100, 120].entries()) {
    const input = grid(5);
    input.summons = [{ slot: 1, position: "main", summonId: belmervolk, uncapLevel }];
    const result = totals(input);
    assert.equal(result.effectivePercent, Number((1.8 * (1 + base * 1.125 / 100)).toFixed(6)));
    assert.equal(result.contributions[0].appliedModifiers.length, 1);
  }
  const input = grid(5);
  for (const summonId of ["2040094000", "2040034000", "2040447000"]) {
    input.summons = [{ slot: 1, position: "main", summonId, uncapLevel: 4 }];
    assert.equal(totals(input).effectivePercent, 1.8);
  }
  input.summons = [{ slot: 1, position: "sub", summonId: belmervolk, uncapLevel: 4 }];
  assert.equal(totals(input).effectivePercent, 1.8);
  input.summons[0].position = "main";
  input.weapons[0].exorcisionLevel = undefined;
  const { deck, issues } = resolveCalculatorDeckConfig(input);
  assert.equal(summarizeWeaponDamageDealt(deck).effectivePercent, 3.645);
  assert.equal(issues.filter(i => i.code === "exorcism-level-assumed").length, 1);
});

test("2807 applies in grid slots without requiring advantage and excludes non-fire attackers", () => {
  const input = paired(5, 5);
  input.enemy.elementCode = "1";
  input.deckConfig.characters = [{ characterId: "3040456000", slot: 1, position: "front", attackOverride: 10000, hpOverride: 1000 }];
  const result = calculateNormalAttackFromRequest(input).result;
  assert.equal(result.otherWeaponSkills.damageDealt.effectivePercent, 12.6);
  assert.equal(result.otherWeaponSkills.supplementalDamage.effectiveAmount, 0);
  assert.equal(calculateNormalAttackFromRequest({ ...input, attacker: { characterSlot: 1 } }).result.otherWeaponSkills.damageDealt.effectivePercent, 0);
  input.deckConfig.weapons[0] = { weaponId: "1040014300", slot: 1, position: "main", level: 150, skillLevel: 15 };
  assert.equal(totals(input.deckConfig).effectivePercent, 0);
});

test("2807 adds all copies after boosts with separate 20% and 20 exorcision level limits", () => {
  for (const [levels, raw] of [[[5, 5, 4], 19.98], [[5, 5, 5], 20.25], [[5, 5, 5, 5], 28.8], [[5, 5, 5, 5, 5], 36]] as const) {
    const { result } = calculateNormalAttackFromRequest(paired(...levels));
    const summary = result.otherWeaponSkills.damageDealt;
    assert.equal(summary.uncappedPercent, raw);
    assert.equal(summary.effectivePercent, Math.min(20, raw));
    assert.equal(summary.capPercent, 20);
    assert.equal(summary.contributions.length, levels.length);
    assert.ok(summary.contributions.every(e => e.sourceSkillId === "2807" && e.appliedModifiers.length === 2));
    assert.equal(result.baseDamage.stages.find(s => s.stage === "damage-dealt")!.totalPercent, summary.effectivePercent);
  }
  const { deck } = resolveCalculatorDeckConfig(grid(5, 5));
  // Exact boundary with synthetic post-aura contributions.
  for (const e of deck.effectiveWeaponSkillEffects!) if (e.sourceSkillId === "2807") e.effectiveAmountPercent = 10;
  assert.equal(summarizeWeaponDamageDealt(deck).effectivePercent, 20);
});

for (const calculationModel of ["article-2026-07", "article-2026-07-experimental", "defense-first-provisional"]) {
  test(calculationModel + " caps only 2807 and preserves Apotheosis and manual amplification", () => {
    const input = paired(5, 5, 5);
    input.deckConfig.weapons.push({ slot: 4, position: "grid", weaponId: "1040310600", level: 250, skillLevel: 25, uncapLevel: 6 });
    const { result } = calculateNormalAttackFromRequest({ ...input, calculationModel,
      modifiers: { damageDealtPercent: 3, targetElementDamagePercent: 5 } });
    assert.equal(result.otherWeaponSkills.damageDealt.uncappedPercent, 22.25);
    assert.equal(result.otherWeaponSkills.damageDealt.effectivePercent, 22);
    assert.equal(result.otherWeaponSkills.damageDealt.capPercent, undefined);
    const stage = result.baseDamage.stages.find(s => s.stage === "damage-dealt")!;
    assert.equal(stage.totalPercent, 25);
    assert.ok(Math.abs(stage.rawOutputDamage - stage.inputDamage * 1.25) < 1e-5);
    if (result.baseDamage.articleTrace) {
      assert.equal(result.baseDamage.articleTrace.postCapDamagePercent, 30);
      assert.equal(result.abilityDamage?.postAttenuationPercent, 30);
    }
  });
}
