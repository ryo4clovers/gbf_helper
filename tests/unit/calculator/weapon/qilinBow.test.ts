import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateIlsaDamage } from "../../../../packages/calculator/character/ilsaDamage.ts";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";
import { calculateWeaponChargeDamage } from "../../../../packages/calculator/weapon/weaponChargeAttack.ts";
import { calculateWeaponOverskills } from "../../../../packages/calculator/weapon/weaponOverskills.ts";

const bow = "1040706000";
const fallen = "1040014300";
const pain = "1040314300";

function request(...ids: string[]) {
  const deckConfig: CalculatorDeckConfig = {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 50000, hpOverride: 10000 },
    weapons: ids.map((weaponId, i) => ({ weaponId, slot: i + 1, position: i ? "grid" : "main",
      level: 150, uncapLevel: 4, skillLevel: 15 })),
    characters: [{ slot: 1, position: "front", characterId: "3040456000", level: 80, attackOverride: 50000, hpOverride: 10000 }],
    summons: [],
  };
  return { schemaVersion: 1 as const, deckConfig, enemy: { elementCode: "5", defense: 10, maxHp: 1e9 }, modifiers: {} };
}

test("Qilin Bow 616 grants 10% from acquisition through 5 stars, independently of skill level", () => {
  for (const [uncapLevel, level, skillLevel] of [[3, 1, 1], [3, 100, 10], [4, 150, 15], [5, 200, 20], [5, 200, undefined]] as const) {
    const input = request(bow);
    Object.assign(input.deckConfig.weapons[0], { uncapLevel, level, skillLevel });
    const { bodyDamageAttenuation: caps, normalAttackSkillFrames } = calculateNormalAttackFromRequest(input).result;
    assert.equal(caps.normalFrameDamageCapPercent, 10);
    assert.deepEqual(caps.normalFrameDamageCapContributions.map(e => [e.sourceWeaponId, e.sourceSkillId, e.elementCode]),
      [[bow, "616", "6"]]);
    assert.equal(normalAttackSkillFrames.damageCap.effectivePercent, 0);
  }
});

test("616 is independent of Hades and Celeste in both summon slots", () => {
  for (const summonId of ["2040090000", "2040046000"]) {
    const input = request(fallen, bow);
    input.deckConfig.summons.push({ summonId, slot: 1, position: "main", level: 250, uncapLevel: 6 });
    const { bodyDamageAttenuation: caps } = calculateNormalAttackFromRequest({ ...input, supportSummon: { summonId } }).result;
    assert.equal(caps.normalFrameDamageCapPercent, 10);
    assert.deepEqual(caps.normalFrameDamageCapContributions[0].appliedModifiers, []);
  }
});

test("616 checks the attacker element for normal attacks, abilities and charge attacks", () => {
  const input = request("1040007100", bow);
  assert.equal(calculateNormalAttackFromRequest(input).result.bodyDamageAttenuation.normalFrameDamageCapPercent, 0);
  const ally = { ...input, attacker: { characterSlot: 1, currentHpPercent: 100 } };
  assert.equal(calculateNormalAttackFromRequest(ally).result.bodyDamageAttenuation.normalFrameDamageCapPercent, 10);
  for (const mode of ["ability", "charge"] as const) {
    assert.equal(calculateIlsaDamage(ally, mode, 1).trace.capContributions.weaponGeneralCap, 10);
  }
  assert.equal(calculateWeaponChargeDamage(request(fallen, bow)).trace.capContributions.weaponGeneralCap, 10);
});

test("a duplicate of the single obtainable bow does not double 616 or displace Pain and Suffering", () => {
  for (const grid of [[bow, bow, pain], [pain, bow, bow]]) {
    const caps = calculateNormalAttackFromRequest(request(fallen, ...grid)).result.bodyDamageAttenuation;
    assert.equal(caps.normalFrameDamageCapRawPercent, 17);
    assert.deepEqual(caps.normalFrameDamageCapContributions.map(e => e.sourceSkillId).sort(), ["1785", "616"]);
  }
});

test("616 shares the general 20% weapon cap and passes only excess to penetration", () => {
  // 10% Qilin + 7% Pain + 1% per Celeste weapon from one Grace Ater.
  for (const raw of [19, 20, 21, 22]) {
    const input = request(fallen, bow, pain, "1040618800", ...Array<string>(raw - 18).fill("1040422300"));
    const caps = calculateNormalAttackFromRequest(input).result.bodyDamageAttenuation;
    assert.equal(caps.normalFrameDamageCapRawPercent, raw);
    assert.equal(caps.normalFrameDamageCapPercent, Math.min(raw, 20));
    assert.equal(calculateWeaponOverskills(resolveCalculatorDeckConfig(input.deckConfig).deck).damageCapPenetrationPercent, raw === 22 ? 1 : 0);
  }
  const input = request(fallen, bow, pain, pain);
  const ally = { ...input, attacker: { characterSlot: 1, currentHpPercent: 100 } };
  assert.equal(calculateWeaponChargeDamage(input).trace.capContributions.weaponGeneralCap, 20);
  assert.equal(calculateIlsaDamage(ally, "ability", 1).trace.capContributions.weaponGeneralCap, 20);
});
