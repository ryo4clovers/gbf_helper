import assert from "node:assert/strict";
import test from "node:test";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { applyNormalAttackHitStages } from "../../../../packages/calculator/damage/pursuit/pursuitDamageCalculator.ts";
import { calculateWeaponChargeDamage } from "../../../../packages/calculator/weapon/weaponChargeAttack.ts";
import { calculateBattleTurn } from "../../../../packages/battle/battleTurn.ts";
import { buildBattleTurnRequest } from "../../../../apps/web/battle/battleTurnClient.ts";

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

const water = "1040019700", earth = "1040416600", wind = "1040811600", dark = "1040612500";
const alpha = "1040415100", beta = "1040415000", cutie = "1040415600";
const normal = (deck, state) => calc(deck, state).normalAttackSkillFrames.damageCap.effectivePercent;
const ability = (deck, buffCount) => calc(deck, { buffCount }).abilityDamage.damageCapUpPercent;
const setLevel = (deck, i, level) => Object.assign(deck.weapons[i], {
  level, uncapLevel: level >= 210 ? 6 : level >= 200 ? 5 : 4,
});

test("Astral main at 120, grid at 200, debuffs are counted only against the target", () => {
  const main = config(water);
  for (const [level, expected] of [[119, 0], [120, 10], [200, 10]]) {
    setLevel(main, 0, level);
    assert.equal(normal(main, { enemyDebuffCount: 5 }), expected);
  }
  const grid = config("1040018700", water);
  setLevel(grid, 1, 199);
  assert.equal(normal(grid, { enemyDebuffCount: 6 }), 0);
  setLevel(grid, 1, 200);
  assert.equal(normal(grid, { enemyDebuffCount: 4 }), 0);
  assert.equal(normal(grid, { enemyDebuffCount: 5 }), 10);
  const wrong = config(wind, water);
  setLevel(wrong, 1, 200);
  assert.equal(normal(wrong, { enemyDebuffCount: 5 }), 0);
});

test("Astral Arts and Echo scale by attacker buffs before comparing with the appropriate pendulum", () => {
  for (const count of [0, 1, 4, 5, 6, 9, 10, 11]) {
    assert.equal(ability(config(earth), count), Math.min(50, count * 10));
    assert.equal(normal(config(wind), { buffCount: count }), Math.min(10, count));
  }
  for (const [id, count] of [[earth, 3], [earth, 6], [wind, 4], [wind, 12]]) {
    const deck = config(id, id === earth ? beta : alpha);
    const result = calc(deck, { buffCount: count });
    assert.equal(result.abilityDamage.damageCapUpPercent, id === earth ? 50 : 0);
    assert.equal(result.normalAttackSkillFrames.damageCap.effectivePercent, id === earth ? 0 : 10);
  }
  const reverse = config(alpha, water);
  setLevel(reverse, 1, 200);
  assert.equal(normal(reverse, { enemyDebuffCount: 5 }), 10);
});

test("Opus alpha retains both DA/TA at 210 despite the shared normal cap and supports explicit selection", () => {
  for (const id of [alpha, "1040017100"]) {
    const deck = config(id);
    for (const level of [119, 120, 209, 210]) {
      setLevel(deck, 0, level);
      const result = calc(deck);
      const rates = result.multiattackRates;
      assert.equal(result.normalAttackSkillFrames.damageCap.effectivePercent, level >= 120 ? 10 : 0);
      assert.equal(rates.weaponSkillDoubleAttackRatePercent, level >= 210 ? 2.5 : 0);
      assert.equal(rates.weaponSkillTripleAttackRatePercent, level >= 210 ? 2.5 : 0);
    }
    deck.weapons[0].skill2Id = "2209";
    assert.equal(ability(deck, 0), 50);
    assert.equal(normal(deck), 0);
    assert.equal(calc(deck).multiattackRates.weaponSkillTripleAttackRatePercent, 0);
    deck.weapons[0].skill2Id = "999999";
    assert.equal(normal(deck), 0);
    assert.equal(ability(deck, 0), 0);
  }
  const deck = config(wind, beta);
  setLevel(deck, 1, 210);
  deck.weapons[1].skill2Id = "2208";
  const result = calc(deck, { buffCount: 10 });
  assert.equal(result.normalAttackSkillFrames.damageCap.effectivePercent, 10);
  assert.equal(result.multiattackRates.weaponSkillTripleAttackRatePercent, 2.5);
});

test("Claw uses actual DA/TA, independent of a preview setting, split hits or attack repeats", () => {
  const deck = config(dark);
  assert.equal(normal(deck), 0);
  assert.equal(normal(deck, { normalAttackCount: 2 }), 10);
  for (const [mode, count] of [["downside", 1], ["upside", 3]]) {
    const r = request(deck, mode);
    r.calculation.battleEffects = { normalAttackCount: count === 1 ? 3 : 1 };
    const event = calculateBattleTurn(r).events.find(e => e.kind === "normal");
    assert.equal(event.attackCount, count);
    assert.equal(event.calculation.normalAttackSkillFrames.damageCap.effectivePercent, count === 1 ? 0 : 10);
  }
});

test("All ten Foundations give 20% only in Arcarum, plus a general cap from level 200", () => {
  for (const id of ["1040614300", "1040912600", "1040020800", "1040710700", "1040215500",
    "1040313500", "1040418200", "1040813300", "1040513700", "1040113200"]) {
    const deck = config(id);
    setLevel(deck, 0, 199);
    assert.equal(calc(deck).bodyDamageAttenuation.damageCapUpPercent, 0, id);
    assert.equal(calc(deck, { arcarum: true }).bodyDamageAttenuation.damageCapUpPercent, 20, id);
    setLevel(deck, 0, 200);
    const active = calc(deck, { arcarum: true });
    assert.equal(calc(deck).bodyDamageAttenuation.damageCapUpPercent, 5, id);
    assert.equal(active.bodyDamageAttenuation.damageCapUpPercent, 25, id);
    assert.equal(active.abilityDamage.damageCapUpPercent, 25, id);
  }
});

test("Sephira Maxi competes by element, separate from the ordinary frame and CA cap", () => {
  const deck = config("1040020800", "1040710700", "1040113200");
  deck.weapons.forEach((_, i) => setLevel(deck, i, 200));
  const result = calc(deck, { arcarum: true });
  assert.equal(result.otherWeaponSkills.arcarumDamageCap.contributions.length, 1);
  assert.equal(result.bodyDamageAttenuation.normalFrameDamageCapPercent, 10);
  assert.equal(result.bodyDamageAttenuation.damageCapUpPercent, 30);
  const charge = config("1040014300", "1040113200");
  setLevel(charge, 1, 200);
  const input = request(charge).calculation;
  assert.equal(calculateWeaponChargeDamage(input).trace.capPercent, 5);
  assert.equal(calculateWeaponChargeDamage({ ...input, battleEffects: { arcarum: true } }).trace.capPercent, 25);
});

test("Critical cap is main-only from 120 and raises only critical hit thresholds, including echoes", () => {
  const deck = config(cutie);
  setLevel(deck, 0, 119);
  assert.equal(calc(deck).otherWeaponSkills.criticalHit, undefined);
  assert.equal(calc(config(water, cutie)).otherWeaponSkills.criticalHit, undefined);
  setLevel(deck, 0, 120);
  const result = calc(deck);
  const stages = result.bodyDamageAttenuation;
  assert.equal(stages.damageCapUpPercent, 0);
  assert.equal(stages.criticalHitBonus.capPercent, 5);
  for (const percentage of [100, 20]) {
    const hit = (criticalDamageBonusPercent, criticalHitBonus) =>
      applyNormalAttackHitStages(1e6, percentage, { ...stages, criticalDamageBonusPercent, criticalHitBonus });
    assert.equal(hit(0, stages.criticalHitBonus), hit(0, undefined));
    assert.ok(hit(50, stages.criticalHitBonus) > hit(50, undefined));
  }
  assert.throws(() => calc(deck, { buffCount: -1 }));
  assert.throws(() => calc(deck, { normalAttackCount: 4 }));
});

test("Web turn preserves explicit field conditions and drops the single-hit count", () => {
  const battleEffects = { enemyDebuffCount: 5, arcarum: true, buffCount: 7, normalAttackCount: 3 };
  const setup = { request: { ...request(config(wind)).calculation, battleEffects } };
  const state = { party: [{ hp: 10, maxHp: 10, slot: 0, charge: 0 }], enemy: { maxHp: 1e7 } };
  const r = buildBattleTurnRequest(setup, state, "downside", { secondsPerTurn: 15, characters: [] }, undefined);
  const event = calculateBattleTurn(r).events.find(e => e.kind === "normal");
  assert.equal(event.calculation.normalAttackSkillFrames.damageCap.effectivePercent, 7);
  assert.equal(r.calculation.battleEffects.normalAttackCount, undefined);
  assert.equal(r.calculation.battleEffects.enemyDebuffCount, 5);
  assert.equal(r.calculation.battleEffects.arcarum, true);
});
