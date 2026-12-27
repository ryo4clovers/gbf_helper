import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import { calculateOtherWeaponSkills } from "../../../../packages/calculator/weapon/otherWeaponSkillCalculator.ts";

for (const [key, kind, cap] of [
  ["abilityDamage", "ability-damage-up", 100],
  ["chargeDamage", "charge-damage-up", 120],
  ["chargeDamageCap", "charge-damage-cap-up", 100],
] as const) {
  for (const total of [cap - 0.01, cap, cap + 0.01, ...(cap === 100 ? [80] : [117.5])]) {
    test(`${key} applies the shared ${cap}% limit after summing ${total}%`, () => {
      const result = calculateOtherWeaponSkills({
        schemaVersion: 1, protagonist: { elementCode: "6" }, weapons: [], summons: [],
        effectiveWeaponSkillEffects: [25.65, total - 25.65, 50].map((value, i) => ({
          sourceWeaponSlot: i + 1, sourceWeaponId: String(i), sourceSkillId: String(i), sourceSkillName: kind,
          kind, elementCode: i === 2 ? "2" : "6", baseAmountPercent: i === 0 ? 9.5 : value,
          effectiveAmountPercent: value, verificationStatus: "下書き", appliedModifiers: [],
        })),
      })[key];
      assert.equal(result.contributions.length, 2);
      assert.equal(result.uncappedPercent, total);
      assert.equal(result.capPercent, cap);
      assert.equal(result.effectivePercent, Math.min(total, cap));
    });
  }
}

test("matches Colossus Buster Ira healing cap and debuff resistance at SLv15", () => {
  const resolution = resolveCalculatorDeckConfig({
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    protagonist: { elementCode: "1", attackOverride: 1, hpOverride: 1 },
    weapons: [
      {
        slot: 1,
        position: "main",
        weaponId: "1040026100",
        level: 150,
        skillLevel: 15,
        attackOverride: 2826,
        hpOverride: 241,
      },
    ],
    summons: [
      {
        slot: 1,
        position: "main",
        summonId: "2040034000",
        level: 250,
        uncapLevel: 6,
        attackOverride: 2645,
        hpOverride: 1068,
      },
    ],
  });

  const result = calculateOtherWeaponSkills(resolution.deck);
  assert.equal(result.healingCap.uncappedPercent, 40.5);
  assert.equal(result.healingCap.effectivePercent, 40.5);
  assert.equal(result.healingCap.capPercent, 100);
  assert.equal(result.debuffResistance.effectivePercent, 10.8);
  assert.equal(result.incomingDebuffSuccessRateAt100Percent, 89.2);
  assert.equal(result.healingCap.contributions[0]?.sourceSkillId, "2373");
  assert.equal(result.debuffResistance.contributions[0]?.sourceSkillId, "2378");
});

test("caps combined healing cap at 100 percent", () => {
  const result = calculateOtherWeaponSkills({
    schemaVersion: 1,
    protagonist: { masterId: "0", elementCode: "1" },
    weapons: [],
    summons: [],
    effectiveWeaponSkillEffects: [
      {
        sourceWeaponSlot: 1,
        sourceWeaponId: "weapon-1",
        sourceSkillId: "heal-1",
        sourceSkillName: "healing 1",
        kind: "healing-cap-up",
        elementCode: "1",
        baseAmountPercent: 60,
        effectiveAmountPercent: 60,
        verificationStatus: "検証済み",
        appliedModifiers: [],
      },
      {
        sourceWeaponSlot: 2,
        sourceWeaponId: "weapon-2",
        sourceSkillId: "heal-2",
        sourceSkillName: "healing 2",
        kind: "healing-cap-up",
        elementCode: "1",
        baseAmountPercent: 50,
        effectiveAmountPercent: 50,
        verificationStatus: "検証済み",
        appliedModifiers: [],
      },
    ],
  });

  assert.equal(result.healingCap.uncappedPercent, 110);
  assert.equal(result.healingCap.effectivePercent, 100);
});

test("caps Pact-style supplemental damage at 100000", () => {
  const resolution = resolveCalculatorDeckConfig({
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    protagonist: { elementCode: "1", attackOverride: 1, hpOverride: 1 },
    weapons: [
      { slot: 1, position: "main", weaponId: "1040315900", level: 150, skillLevel: 15 },
      { slot: 2, position: "grid", weaponId: "1040315900", level: 150, skillLevel: 15 },
    ],
    summons: [],
  });

  const result = calculateOtherWeaponSkills(resolution.deck);
  assert.equal(result.supplementalDamage.uncappedAmount, 100_000);
  assert.equal(result.supplementalDamage.effectiveAmount, 100_000);
  assert.equal(result.supplementalDamage.capAmount, 100_000);
  assert.deepEqual(
    result.supplementalDamage.contributions.map((effect) => effect.sourceSkillId),
    ["1788", "1788"],
  );
});

test("reports post-cap damage dealt from weapon skills", () => {
  const resolution = resolveCalculatorDeckConfig({
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    protagonist: { elementCode: "1", attackOverride: 1, hpOverride: 1 },
    weapons: [
      {
        slot: 1,
        position: "main",
        weaponId: "1040310700",
        level: 250,
        skillLevel: 25,
        attackOverride: 4440,
        hpOverride: 318,
      },
    ],
    summons: [],
  });

  const result = calculateOtherWeaponSkills(resolution.deck);
  assert.equal(result.damageDealt.effectivePercent, 2);
  assert.equal(result.damageDealt.contributions[0]?.sourceSkillId, "2198");
});

test("reports Colossus Bomber Ira's boosted ability cap and per-hit supplemental damage", () => {
  const resolution = resolveCalculatorDeckConfig({
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    protagonist: { elementCode: "1", attackOverride: 16800, hpOverride: 3896 },
    weapons: [
      {
        slot: 1,
        position: "main",
        weaponId: "1010000400",
        isJobFallback: true,
        level: 1,
        attackOverride: 70,
        hpOverride: 6,
      },
      {
        slot: 2,
        position: "grid",
        weaponId: "1040317400",
        level: 150,
        skillLevel: 15,
        attackOverride: 2970,
        hpOverride: 212,
      },
    ],
    summons: [
      {
        slot: 1,
        position: "main",
        summonId: "2040034000",
        level: 250,
        uncapLevel: 6,
      },
    ],
  });

  const result = calculateOtherWeaponSkills(resolution.deck);
  assert.equal(result.abilityDamageCap.effectivePercent, 14.85);
  assert.equal(result.abilityDamageCap.contributions[0]?.sourceSkillId, "2335");
  assert.equal(result.abilitySupplementalDamage.effectiveAmount, 67_500);
  assert.equal(result.abilitySupplementalDamage.contributions[0]?.sourceSkillId, "2335");
});
