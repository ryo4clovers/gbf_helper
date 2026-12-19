import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { derivedFrogaRequest, derivedNilakanthaRequest } from "./normalAttackRequests.ts";

test("derives Froga display stats and reproduces the game calculator estimates", () => {
  const normal = calculateNormalAttackFromRequest(derivedFrogaRequest("1", 0));
  const advantage = calculateNormalAttackFromRequest(derivedFrogaRequest("4", 5));

  assert.equal(normal.result.attackPower.baseAttack, 19498);
  assert.equal(normal.result.protagonistHp?.baseHp, 4434);
  assert.equal(normal.result.protagonistHp?.hp, 7751);
  assert.equal(normal.result.baseDamage.damageBeforeRandomAndCap, 7342);
  assert.equal(advantage.result.baseDamage.damageBeforeRandomAndCap, 10374);
});

test("reproduces Nilakantha and proves normal/magna stamina multiply as separate frames", () => {
  const nilakantha = calculateNormalAttackFromRequest(derivedNilakanthaRequest(false, "1"));
  const combined = calculateNormalAttackFromRequest(derivedNilakanthaRequest(true, "1"));
  const advantage = calculateNormalAttackFromRequest(derivedNilakanthaRequest(true, "4"));

  assert.equal(nilakantha.result.attackPower.baseAttack, 18178);
  assert.equal(nilakantha.result.protagonistHp?.hp, 5009);
  assert.equal(nilakantha.result.baseDamage.damageBeforeRandomAndCap, 3857);
  assert.equal(combined.result.attackPower.baseAttack, 22709);
  assert.equal(combined.result.protagonistHp?.hp, 8985);
  assert.equal(combined.result.baseDamage.damageBeforeRandomAndCap, 9835);
  assert.equal(advantage.result.baseDamage.damageBeforeRandomAndCap, 13897);
  assert.equal(
    combined.result.baseDamage.stages.some((stage) => stage.stage === "normal-stamina"),
    true,
  );
  assert.equal(
    combined.result.baseDamage.stages.some((stage) => stage.stage === "magna-stamina"),
    true,
  );
});

test("reproduces Nilakantha SLv15 estimates at HP50 and HP75", () => {
  const checkpoints = [
    { hpPercent: 75, normalDamage: 3612, advantageDamage: 5104, staminaDisplay: 7.7 },
    { hpPercent: 50, normalDamage: 3483, advantageDamage: 4920, staminaDisplay: 3.83 },
  ];

  for (const checkpoint of checkpoints) {
    const normal = calculateNormalAttackFromRequest(
      derivedNilakanthaRequest(false, "1", checkpoint.hpPercent),
    );
    const advantage = calculateNormalAttackFromRequest(
      derivedNilakanthaRequest(false, "4", checkpoint.hpPercent),
    );
    assert.equal(normal.result.baseDamage.damageBeforeRandomAndCap, checkpoint.normalDamage);
    assert.equal(advantage.result.baseDamage.damageBeforeRandomAndCap, checkpoint.advantageDamage);
    assert.equal(
      Math.round(
        (normal.result.hpDependentAttack.totalEffectiveMagnaStaminaPercent + Number.EPSILON) * 100,
      ) / 100,
      checkpoint.staminaDisplay,
    );
  }
});

test("reproduces Nilakantha SLv1 estimates at HP100, HP75 and HP50", () => {
  const checkpoints = [
    { hpPercent: 100, normalDamage: 3056, advantageDamage: 4318, staminaDisplay: 7.64 },
    { hpPercent: 75, normalDamage: 2967, advantageDamage: 4192, staminaDisplay: 4.51 },
    { hpPercent: 50, normalDamage: 2920, advantageDamage: 4125, staminaDisplay: 2.84 },
  ];

  for (const checkpoint of checkpoints) {
    const normal = calculateNormalAttackFromRequest(
      derivedNilakanthaRequest(false, "1", checkpoint.hpPercent, 1),
    );
    const advantage = calculateNormalAttackFromRequest(
      derivedNilakanthaRequest(false, "4", checkpoint.hpPercent, 1),
    );
    assert.equal(normal.result.protagonistHp?.hp, 4235);
    assert.equal(normal.result.baseDamage.damageBeforeRandomAndCap, checkpoint.normalDamage);
    assert.equal(advantage.result.baseDamage.damageBeforeRandomAndCap, checkpoint.advantageDamage);
    assert.equal(
      Math.round(
        (normal.result.hpDependentAttack.totalEffectiveMagnaStaminaPercent + Number.EPSILON) * 100,
      ) / 100,
      checkpoint.staminaDisplay,
    );
  }
});

test("applies Colossus Magna's 170% aura to Nilakantha at full HP", () => {
  const normalInput = derivedNilakanthaRequest(false, "1");
  normalInput.deckConfig.protagonist.attackOverride = 16328;
  normalInput.deckConfig.protagonist.hpOverride = 3954;
  normalInput.deckConfig.summons = [{
    slot: 1,
    position: "main" as const,
    summonId: "2040034000",
    level: 250,
    uncapLevel: 6,
  }];
  const advantageInput = structuredClone(normalInput);
  advantageInput.enemy.elementCode = "4";
  advantageInput.modifiers.targetElementDamagePercent = 5;

  const normal = calculateNormalAttackFromRequest(normalInput);
  const advantage = calculateNormalAttackFromRequest(advantageInput);

  assert.equal(normal.result.attackPower.baseAttack, 16328);
  assert.equal(normal.result.protagonistHp?.hp, 5502);
  assert.equal(
    Math.round(normal.result.hpDependentAttack.totalEffectiveMagnaStaminaPercent * 100) / 100,
    40.51,
  );
  assert.equal(normal.result.protagonistHp?.weaponSkillHpPercent, 39.15);
  assert.equal(normal.result.baseDamage.damageBeforeRandomAndCap, 3347);
  assert.equal(advantage.result.baseDamage.damageBeforeRandomAndCap, 5054);
});

test("reproduces Brahman Scimitar's magna attack, DA, HP and damage displays", () => {
  const input = derivedNilakanthaRequest(false, "1");
  input.deckConfig.protagonist.attackOverride = 20391;
  input.deckConfig.protagonist.hpOverride = 4285;
  input.deckConfig.weapons.push({
    slot: 3,
    position: "grid",
    weaponId: "1040015000",
    level: 150,
    skillLevel: 15,
  });
  input.deckConfig.summons = [{
    slot: 1,
    position: "main",
    summonId: "2040034000",
    level: 250,
    uncapLevel: 6,
  }];
  const { supportSummon: _unusedSupportSummon, ...normalInput } = input;
  const advantageInput = structuredClone(normalInput);
  advantageInput.enemy.elementCode = "4";
  advantageInput.modifiers.targetElementDamagePercent = 5;

  const normal = calculateNormalAttackFromRequest(normalInput);
  const advantage = calculateNormalAttackFromRequest(advantageInput);

  assert.equal(normal.result.attackPower.totalEffectiveNormalAttackPercent, 39.15);
  assert.equal(normal.result.protagonistHp?.weaponSkillHpPercent, 78.3);
  assert.equal(normal.result.protagonistHp?.hp, 7641);
  assert.equal(normal.result.multiattackRates.weaponSkillDoubleAttackRatePercent, 13.5);
  assert.equal(normal.result.multiattackRates.doubleAttackRatePercent, 27);
  assert.equal(normal.result.baseDamage.damageBeforeRandomAndCap, 5815);
  assert.equal(advantage.result.baseDamage.damageBeforeRandomAndCap, 8782);
});

test("reproduces Brahman Trident's magna attack, TA, HP and damage displays", () => {
  const input = derivedNilakanthaRequest(false, "1");
  input.deckConfig.protagonist.attackOverride = 28315;
  input.deckConfig.protagonist.hpOverride = 5035;
  input.deckConfig.weapons.push(
    { slot: 3, position: "grid", weaponId: "1040015000", level: 150, skillLevel: 15 },
    { slot: 4, position: "grid", weaponId: "1040026100", level: 150, skillLevel: 15 },
    { slot: 5, position: "grid", weaponId: "1040210400", level: 150, skillLevel: 15 },
  );
  input.deckConfig.summons = [{
    slot: 1,
    position: "main",
    summonId: "2040034000",
    level: 250,
    uncapLevel: 6,
  }];
  const { supportSummon: _unusedSupportSummon, ...normalInput } = input;
  const advantageInput = structuredClone(normalInput);
  advantageInput.enemy.elementCode = "4";
  advantageInput.modifiers.targetElementDamagePercent = 5;

  const normal = calculateNormalAttackFromRequest(normalInput);
  const advantage = calculateNormalAttackFromRequest(advantageInput);

  assert.equal(normal.result.attackPower.totalEffectiveNormalAttackPercent, 78.3);
  assert.equal(normal.result.protagonistHp?.weaponSkillHpPercent, 116.1);
  assert.equal(normal.result.protagonistHp?.hp, 10881);
  assert.equal(normal.result.multiattackRates.weaponSkillDoubleAttackRatePercent, 13.5);
  assert.equal(normal.result.multiattackRates.weaponSkillTripleAttackRatePercent, 6.75);
  assert.equal(normal.result.otherWeaponSkills.healingCap.effectivePercent, 40.5);
  assert.equal(normal.result.otherWeaponSkills.debuffResistance.effectivePercent, 10.8);
  assert.equal(normal.result.baseDamage.damageBeforeRandomAndCap, 10346);
  assert.equal(advantage.result.baseDamage.damageBeforeRandomAndCap, 15623);
});

test("reproduces Dark Opus Magna Majesty's attack, HP, and post-defense damage displays", () => {
  const input = derivedFrogaRequest("1", 0);
  input.deckConfig.protagonist.attackOverride = 18622;
  input.deckConfig.protagonist.hpOverride = 4024;
  input.deckConfig.weapons = [
    input.deckConfig.weapons[0],
    {
      slot: 2,
      position: "grid",
      weaponId: "1040310700",
      level: 250,
      skillLevel: 25,
      attackOverride: 4440,
      hpOverride: 318,
    },
  ];
  input.deckConfig.summons = [{
    slot: 1,
    position: "main",
    summonId: "2040034000",
    level: 250,
    uncapLevel: 6,
  }];
  const { supportSummon: _unusedSupportSummon, ...normalInput } = input;
  const advantageInput = structuredClone(normalInput);
  advantageInput.enemy.elementCode = "4";
  advantageInput.modifiers.targetElementDamagePercent = 5;

  const result = calculateNormalAttackFromRequest(normalInput).result;
  const advantageResult = calculateNormalAttackFromRequest(advantageInput).result;
  const damageDealtStage = result.baseDamage.stages.find((stage) => stage.stage === "damage-dealt");

  assert.equal(result.attackPower.totalEffectiveNormalAttackPercent, 64.8);
  assert.equal(result.protagonistHp?.weaponSkillHpPercent, 64.8);
  assert.equal(result.protagonistHp?.hp, 6632);
  assert.equal(result.otherWeaponSkills.damageDealt.effectivePercent, 5.4);
  assert.equal(damageDealtStage?.totalPercent, 12);
  assert.equal(
    damageDealtStage?.contributions.some(
      (contribution) => "kind" in contribution && contribution.kind === "damage-dealt-up",
    ),
    true,
  );
  assert.equal(result.baseDamage.damageBeforeRandomAndCap, 4704);
  assert.equal(advantageResult.baseDamage.damageBeforeRandomAndCap, 7088);
});

test("reproduces Colossus Bomber Ira's attack and ability-skill displays", () => {
  const input = derivedFrogaRequest("1", 0);
  input.deckConfig.protagonist.masterLevel = 1;
  input.deckConfig.protagonist.attackOverride = 16800;
  input.deckConfig.protagonist.hpOverride = 3896;
  input.deckConfig.weapons = [
    input.deckConfig.weapons[0],
    {
      slot: 2,
      position: "grid",
      weaponId: "1040317400",
      level: 150,
      skillLevel: 15,
      attackOverride: 2970,
      hpOverride: 212,
    },
  ];
  input.deckConfig.summons = [{
    slot: 1,
    position: "main",
    summonId: "2040034000",
    level: 250,
    uncapLevel: 6,
  }];
  const { supportSummon: _unusedSupportSummon, ...normalInput } = input;
  const advantageInput = structuredClone(normalInput);
  advantageInput.enemy.elementCode = "4";
  advantageInput.modifiers.targetElementDamagePercent = 5;

  const result = calculateNormalAttackFromRequest(normalInput).result;
  const advantageResult = calculateNormalAttackFromRequest(advantageInput).result;

  assert.equal(result.attackPower.totalEffectiveNormalAttackPercent, 32.4);
  assert.equal(result.otherWeaponSkills.abilityDamageCap.effectivePercent, 14.85);
  assert.equal(result.otherWeaponSkills.abilitySupplementalDamage.effectiveAmount, 67_500);
  assert.equal(result.baseDamage.damageBeforeRandomAndCap, 3244);
  assert.equal(advantageResult.baseDamage.damageBeforeRandomAndCap, 4899);
});
