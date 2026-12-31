import assert from "node:assert/strict";
import test from "node:test";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { calculateBattleTurn } from "../../../../packages/battle/battleTurn.ts";
import { calculateProfileDamage } from "../../../../packages/calculator/damage/ability/automaticAbilityDamage.ts";
import { PROVISIONAL_STANDARD_DAMAGE_ATTENUATION_PROFILES as tables } from "../../../../packages/calculator/damage/common/damageAttenuationCalculator.ts";
import { localMetrics } from "../../../../apps/web/calculator/computeLocalMetrics.ts";

function config(...ids) {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    weapons: ids.map((weaponId, i) => ({ weaponId, slot: i + 1, position: i ? "grid" : "main",
      level: 150, uncapLevel: 4, skillLevel: 15, attackOverride: 2000, hpOverride: 200 })),
    characters: [], summons: [],
  };
}

function request(deckConfig, mode = "downside") {
  return { calculation: { schemaVersion: 1, deckConfig, enemy: { elementCode: "5", defense: 10, maxHp: 1e9, attack: 10000 } },
    protagonistCharge: { enabled: false, gauge: 0 }, characters: deckConfig.characters.map(c =>
      ({ characterSlot: c.slot, currentHpPercent: 100, chargeGauge: 100 })), secondsPerTurn: 15, mode };
}
function calc(deck, battleEffects) {
  return calculateNormalAttackFromRequest({ ...request(deck).calculation, battleEffects }).result;
}

const sword = "1040008900", fist = "1040602900", staff = "1040414000", bow = "1040702500",
  gun = "1040504900", glas = "1040611800", other = "1040014300";
function rates(deck, state) {
  const r = calc(deck, state).multiattackRates;
  return [r.weaponSkillDoubleAttackRatePercent, r.weaponSkillTripleAttackRatePercent];
}
function ally(deck, battleEffects) {
  deck.characters = [{ slot: 1, position: "front", characterId: "3040456000", level: 80,
    attackOverride: 10000, hpOverride: 2000 }];
  return calculateNormalAttackFromRequest({ ...request(deck).calculation,
    battleEffects, attacker: { characterSlot: 1, currentHpPercent: 100 } }).result;
}

test("493 First Dash subtracts 15 points once from the product, not normal ATK or final damage", () => {
  const d = config(sword, sword);
  assert.deepEqual(rates(d), [0, 7]);
  d.summons = [{ slot: 1, position: "main", summonId: "2040098000", level: 250, uncapLevel: 6 }];
  assert.deepEqual(rates(d), [0, 18.9]);
  for (const calculationModel of ["article-2026-07", "defense-first-provisional"]) {
    const r = calculateNormalAttackFromRequest({ ...request(d).calculation, calculationModel }).result;
    const stages = r.baseDamage.stages;
    const penalty = stages.find(s => s.stage === "weapon-multiplier-down");
    const before = stages.find(s => s.stage === "normal-weapon-skill").inputDamage;
    assert.ok(Math.abs(penalty.inputDamage - penalty.outputDamage - before * .15) < .001);
    assert.equal(r.attackPower.weaponMultiplierPenalty.percent, 15);
  }
  assert.equal(ally(d).attackPower.weaponMultiplierPenalty, undefined);
  assert.equal(calc(config(other, sword)).attackPower.weaponMultiplierPenalty, undefined);
});

test("842 and 998 use weapon specialties and separate main-hand requirements", () => {
  const d = config(fist, fist);
  assert.deepEqual(rates(d), [0, 0]);
  d.protagonist.jobId = "160001";
  assert.deepEqual(rates(d), [15, 0]);
  d.weapons[0].level = 119;
  assert.deepEqual(rates(d), [0, 0]);
  const b = config(other, bow, bow);
  b.protagonist.jobId = "170301";
  assert.equal(rates(b)[1], 14);
  b.weapons[1].level = 119;
  assert.equal(rates(b)[1], 7);
  assert.equal(ally(b).characterWeaponRates.weaponSkillTripleAttackRatePercent, 7);
  const full = config(...Array(6).fill(bow));
  full.protagonist.jobId = "170301";
  assert.equal(rates(full)[1], 42);
});

test("observed conditional DA enters the 75% cap and overskill only while active", () => {
  const d = config("1040210300");
  d.weapons[0].multiattackObservation = { skillId: "833", skillLevel: 15, doubleAttackRatePercent: 80 };
  assert.equal(calc(d).bodyDamageAttenuation.weaponOverskills.addedHitRatePercent, 0);
  const r = calc(d, { enemyBlinded: true });
  assert.equal(r.multiattackRates.weaponSkillDoubleAttackRatePercent, 75);
  assert.equal(r.bodyDamageAttenuation.weaponOverskills.addedHitRatePercent, 2);
});

test("962 TA follows the provisional large table; only MC has petrification immunity", () => {
  const d = config(other, staff);
  const w = d.weapons[1];
  w.level = 119;
  assert.equal(calc(d).otherWeaponSkills.petrificationImmune, false);
  w.level = 120;
  for (const [level, amount] of [[1, 1.2], [10, 5], [15, 7]]) {
    w.skillLevel = level;
    assert.equal(rates(d)[1], amount);
  }
  const mc = calc(d);
  assert.equal(mc.otherWeaponSkills.petrificationImmune, true);
  assert.match(localMetrics(mc, false, false).values["debuff-resistance-rate"], /石化無効/);
  assert.equal(ally(d).otherWeaponSkills.petrificationImmune, false);
});

test("1337 requires a water cut on the earth actor and a level 120 main hand", () => {
  const d = config(glas), cut = { waterDamageCut: true };
  assert.equal(rates(d)[0], 0);
  assert.equal(rates(d, cut)[0], 30);
  assert.equal(ally(d, cut).characterWeaponRates.weaponSkillDoubleAttackRatePercent, 0);
  d.weapons[0].level = 119;
  assert.equal(rates(d, cut)[0], 0);
  assert.equal(rates(config(staff, glas), cut)[0], 0);
});

test("1007 unlocks at 150, not 100; Break and Onslaught guarantee TA without generating overskill", () => {
  const d = config(gun);
  for (const state of [{ enemyInBreak: true }, { enemyOnslaught: true }]) {
    d.weapons[0].level = 149;
    assert.equal(calc(d, state).multiattackRates.guaranteedMinimumAttackCount, 1);
    d.weapons[0].level = 150;
    const r = calc(d, state);
    assert.equal(r.multiattackRates.guaranteedMinimumAttackCount, 3);
    assert.equal(r.bodyDamageAttenuation.weaponOverskills.addedHitRatePercent, 0);
    assert.equal(r.bodyDamageAttenuation.supplementalDamagePerHit, 100000);
    const input = request(d);
    input.calculation.battleEffects = state;
    assert.equal(calculateBattleTurn(input).events.find(e => e.kind === "normal").attackCount, 3);
  }
  assert.equal(calc(d).multiattackRates.guaranteedMinimumAttackCount, 1);
  assert.equal(calc(config(other, gun), { enemyInBreak: true }).bodyDamageAttenuation.supplementalDamagePerHit, 0);
  assert.equal(ally(d, { enemyInBreak: true }).otherWeaponSkills.supplementalDamage.effectiveAmount, 0);
});

test("Freikugel: the first skill only increases attack from level 60 across all elements", () => {
  for (const id of ["1040504400","1040504600","1040504700","1040504800","1040504900","1040505000"]) {
    const d = config(id);
    const atk = level => {
      d.weapons[0].level = level;
      return calc(d).baseDamage.stages.find(s => s.stage === "normal-weapon-skill");
    };
    const before = atk(59);
    assert.equal(before.inputDamage, before.outputDamage, id);
    const unlocked = atk(60);
    assert.ok(unlocked.outputDamage > unlocked.inputDamage, id);
  }
});

test("Freikugel: medium Trium only contributes from level 200, independently of Break", () => {
  for (const id of ["1040504600", "1040504800", "1040504900", "1040505000"]) {
    const d = config(id);
    Object.assign(d.weapons[0], { uncapLevel: 5, skillLevel: 20 });
    for (const level of [100, 150, 199, 200]) {
      d.weapons[0].level = level;
      assert.deepEqual(rates(d), level < 200 ? [0, 0] : [6, 6], id + " Lv" + level);
    }
  }
});

test("Golden Advent II uses one shared weapon pool in battle across all six elements", () => {
  for (const id of ["1040504400","1040504600","1040504700","1040504800","1040504900","1040505000"]) {
    const d = config(id);
    const input = request(d);
    input.calculation.enemy.maxHp = 100001;
    input.calculation.battleEffects = { enemyOnslaught: true };
    const hit = calculateBattleTurn(input).events.find(e => e.kind === "normal");
    assert.equal(hit.attackCount, 3);
    assert.equal(hit.calculationPatch?.battleEffects?.enemySupplementalDamage ?? 0, 0);
    assert.equal(calculateNormalAttackFromRequest(input.calculation).result.bodyDamageAttenuation.supplementalDamagePerHit, 2001);
  }
});

test("1007 shares the 100k cap and uses 2% HP on normals, charges and skills", () => {
  const d = config(gun, "1040220500", "1040313000");
  Object.assign(d.protagonist, { jobId: "100501", jobLevel: 50 });
  const input = { ...request(d).calculation, modifiers: {}, battleEffects: { enemyInBreak: true, enemyOnslaught: true } };
  for (const [hp, value] of [[100001, 2001], [5000000, 100000], [1e9, 100000]]) {
    input.enemy.maxHp = hp;
    const r = calculateNormalAttackFromRequest(input).result;
    assert.equal(r.bodyDamageAttenuation.supplementalDamagePerHit, value);
    assert.deepEqual(r.multiattackSupplements.map(s => s.normal), [0, 0, 0]);
    for (const mode of ["charge", "ability"]) {
      const profile = { name: "test", element: "character", multiplier: 5, fixedChargeDamage: 0,
        attenuation: tables.chargeAttackMassive, source: "test", multiplierStatus: "test" };
      assert.equal(calculateProfileDamage(input, mode === "ability" ? "beast-fang" : "fixture", profile, 50, mode).trace.supplementalDamage, value);
    }
  }
});

for (const [skillId, weapon, flag] of [
  ["808", "1040000300"], ["825", "1040001000"], ["833", "1040210300", "enemyBlinded"],
  ["1064", "1040802600", "enemyCharmed"], ["1127", "1040406800", "flare"],
]) {
  test(skillId + " applies only a matching observation on an unlocked, active main hand", () => {
    const d = config(weapon), w = d.weapons[0], active = flag ? { [flag]: true } : {};
    const baseline = rates(d, active);
    // Synthetic observation, not a measured rate.
    w.multiattackObservation = { skillId, skillLevel: 15, doubleAttackRatePercent: 13, tripleAttackRatePercent: 9 };
    const expected = [baseline[0] + 13, baseline[1] + (skillId === "825" ? 9 : 0)];
    assert.deepEqual(rates(d, active), expected);
    if (flag) assert.deepEqual(rates(d), baseline);
    assert.equal(ally(d, active).characterWeaponRates.weaponSkillDoubleAttackRatePercent, skillId === "1064" ? 13 : 0);
    w.multiattackObservation.skillId = "999";
    assert.deepEqual(rates(d, active), baseline);
    w.multiattackObservation.skillId = skillId;
    w.multiattackObservation.skillLevel = 14;
    assert.deepEqual(rates(d, active), baseline);
    w.multiattackObservation.skillLevel = 15;
    w.level = 119;
    assert.deepEqual(rates(d, active), baseline);
    const grid = config(other, weapon);
    grid.weapons[1].multiattackObservation = w.multiattackObservation;
    assert.deepEqual(rates(grid, active), rates(config(other, weapon), active));
  });
}
