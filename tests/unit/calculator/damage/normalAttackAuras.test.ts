import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { derivedNilakanthaRequest } from "./normalAttackRequests.ts";

test("adds Wedges of the Sky's 30% sub aura to Colossus Magna for Nilakantha", () => {
  const normalInput = derivedNilakanthaRequest(false, "1");
  normalInput.deckConfig.protagonist.attackOverride = 16328;
  normalInput.deckConfig.protagonist.hpOverride = 3954;
  normalInput.deckConfig.summons = [
    {
      slot: 1,
      position: "main" as const,
      summonId: "2040034000",
      level: 250,
      uncapLevel: 6,
    },
    {
      slot: 1,
      position: "sub" as const,
      summonId: "2040430000",
      level: 150,
      uncapLevel: 4,
    },
  ];
  const advantageInput = structuredClone(normalInput);
  advantageInput.enemy.elementCode = "4";
  advantageInput.modifiers.targetElementDamagePercent = 5;

  const normal = calculateNormalAttackFromRequest(normalInput);
  const advantage = calculateNormalAttackFromRequest(advantageInput);

  assert.equal(normal.result.attackPower.baseAttack, 16328);
  assert.equal(normal.result.protagonistHp?.hp, 5674);
  assert.equal(
    Math.round(normal.result.hpDependentAttack.totalEffectiveMagnaStaminaPercent * 100) / 100,
    45.01,
  );
  assert.equal(normal.result.protagonistHp?.weaponSkillHpPercent, 43.5);
  assert.equal(normal.result.baseDamage.damageBeforeRandomAndCap, 3454);
  assert.equal(advantage.result.baseDamage.damageBeforeRandomAndCap, 5216);
});

test("applies Wedges of the Sky's elemental attack and flat HP main aura", () => {
  const normalInput = derivedNilakanthaRequest(false, "1");
  normalInput.deckConfig.protagonist.attackOverride = 15635;
  normalInput.deckConfig.protagonist.hpOverride = 3647;
  normalInput.deckConfig.summons = [{
    slot: 1,
    position: "main" as const,
    summonId: "2040430000",
    level: 150,
    uncapLevel: 4,
  }];
  const advantageInput = structuredClone(normalInput);
  advantageInput.enemy.elementCode = "4";
  advantageInput.modifiers.targetElementDamagePercent = 5;

  const normal = calculateNormalAttackFromRequest(normalInput);
  const advantage = calculateNormalAttackFromRequest(advantageInput);

  assert.equal(normal.result.attackPower.totalElementalSummonAuraPercent, 140);
  assert.equal(
    Math.round(normal.result.hpDependentAttack.totalEffectiveMagnaStaminaPercent * 100) / 100,
    15,
  );
  assert.equal(normal.result.protagonistHp?.weaponSkillHpPercent, 14.5);
  assert.equal(normal.result.protagonistHp?.summonAuraFlatHp, 25000);
  assert.equal(normal.result.protagonistHp?.hp, 29176);
  assert.equal(normal.result.baseDamage.damageBeforeRandomAndCap, 5875);
  assert.equal(advantage.result.baseDamage.damageBeforeRandomAndCap, 7366);
});

test("applies Colossus Magna's attack sub aura without applying its magna boost", () => {
  const normalInput = derivedNilakanthaRequest(false, "1");
  normalInput.deckConfig.protagonist.attackOverride = 18940;
  normalInput.deckConfig.protagonist.hpOverride = 4924;
  normalInput.deckConfig.summons = [
    { slot: 1, position: "main", summonId: "2040430000", level: 150, uncapLevel: 4 },
    { slot: 2, position: "grid", summonId: "2040034000", level: 250, uncapLevel: 6 },
  ];
  const advantageInput = structuredClone(normalInput);
  advantageInput.enemy.elementCode = "4";
  advantageInput.modifiers.targetElementDamagePercent = 5;

  const normal = calculateNormalAttackFromRequest(normalInput);
  const advantage = calculateNormalAttackFromRequest(advantageInput);

  assert.equal(normal.result.attackPower.totalCharacterAttackSummonAuraPercent, 10);
  assert.equal(normal.result.hpDependentAttack.totalEffectiveMagnaStaminaPercent, 2.1 + (100 / 41.4) ** 2.9);
  assert.equal(normal.result.protagonistHp?.hp, 30638);
  assert.equal(normal.result.baseDamage.damageBeforeRandomAndCap, 7824);
  assert.equal(advantage.result.baseDamage.damageBeforeRandomAndCap, 9809);
});

test("combines Colossus attack and Agni elemental/HP sub auras", () => {
  const normalInput = derivedNilakanthaRequest(false, "1");
  normalInput.deckConfig.protagonist.attackOverride = 24094;
  normalInput.deckConfig.protagonist.hpOverride = 6620;
  normalInput.deckConfig.summons = [
    { slot: 1, position: "main", summonId: "2040430000", level: 150, uncapLevel: 4 },
    { slot: 2, position: "grid", summonId: "2040034000", level: 250, uncapLevel: 6 },
    { slot: 3, position: "grid", summonId: "2040094000", level: 250, uncapLevel: 6 },
  ];
  const advantageInput = structuredClone(normalInput);
  advantageInput.enemy.elementCode = "4";
  advantageInput.modifiers.targetElementDamagePercent = 5;

  const normal = calculateNormalAttackFromRequest(normalInput);
  const advantage = calculateNormalAttackFromRequest(advantageInput);

  assert.equal(normal.result.attackPower.totalCharacterAttackSummonAuraPercent, 10);
  assert.equal(normal.result.attackPower.totalElementalSummonAuraPercent, 160);
  assert.equal(normal.result.protagonistHp?.summonAuraPercent, 20);
  assert.equal(normal.result.protagonistHp?.hp, 33904);
  assert.equal(normal.result.baseDamage.damageBeforeRandomAndCap, 10739);
  assert.equal(advantage.result.baseDamage.damageBeforeRandomAndCap, 13302);
});
