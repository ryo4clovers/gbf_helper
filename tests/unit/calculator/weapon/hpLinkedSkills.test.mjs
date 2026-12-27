import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import { calculateHpDependentAttack } from "../../../../packages/calculator/damage/normal/hpDependentAttackCalculator.ts";
import { calculateOtherWeaponSkills } from "../../../../packages/calculator/weapon/otherWeaponSkillCalculator.ts";

function config(...ids) {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    weapons: ids.map((weaponId, i) => ({ weaponId, slot: i + 1, position: i ? "grid" : "main",
      level: 150, uncapLevel: 4, skillLevel: 15, attackOverride: 2000, hpOverride: 200 })),
    characters: [], summons: [],
  };
}


const omega = "1040011900", pierce = "1040213700", duel = "1040908800";
const party = JSON.parse(readFileSync(new URL("../../../../data/examples/battle-actions-request.v1.json", import.meta.url), "utf8")).deckConfig.characters;
function calculate(deckConfig, hp = 100, attacker) {
  return calculateNormalAttackFromRequest({ schemaVersion: 1, deckConfig, protagonistCurrentHpPercent: hp, attacker,
    enemy: { elementCode: "6", defense: 10, maxHp: 1e8 }, modifiers: {} });
}
const resolved = deck => resolveCalculatorDeckConfig(deck).deck;
const status = result => [result.attackPower.totalEffectiveExAttackPercent, result.protagonistHp.weaponSkillHpPercent,
  +result.hpDependentAttack.totalEffectiveNormalStaminaPercent.toFixed(2)];
const maxWeapon = weapon => Object.assign(weapon, { level: 200, uncapLevel: 5, skillLevel: 20 });

test("727: EX / HP / normal stamina use sword specialty, no aura, and one copy independently of grid order", () => {
  const deck = config(omega);
  deck.summons = [{ slot: 1, position: "main", summonId: "2040094000", level: 250, uncapLevel: 6 }];
  maxWeapon(deck.weapons[0]);
  for (const [level, attack, hp, stamina] of [[10, 15, 10, 13.13], [15, 20, 15, 17.79], [20, 25, 20, 20.4]]) {
    deck.weapons[0].skillLevel = level;
    assert.deepEqual(status(calculate(deck).result), [attack, hp, stamina]);
    assert.ok(resolved(deck).effectiveWeaponSkillEffects.filter(e => e.sourceSkillId === "727").every(e => !e.appliedModifiers.length));
  }
  const grid = config(omega, omega);
  for (const i of [0, 1]) {
    grid.weapons.forEach((w,j) => { maxWeapon(w); w.skillLevel = j === i ? 20 : 10; });
    assert.deepEqual(status(calculate(grid).result), [25, 20, 20.4]);
  }
  deck.protagonist.jobId = "190501";
  assert.deepEqual(status(calculate(deck).result), [0, 0, 0]);
});

test("727: only stamina drops below 25%, alternate selected keys remove all three components", () => {
  const deck = config(omega);
  maxWeapon(deck.weapons[0]);
  for (const [hp, amount] of [[100, 20.4], [80, 11.68], [60, 6.26], [40, 3.38], [25, 2.43], [24.999, 0]]) {
    assert.deepEqual(status(calculate(deck, hp).result), [25, 20, amount]);
  }
  deck.weapons[0].skill1Id = "727";
  deck.weapons[0].skillLevel = 1;
  const low = calculate(deck);
  assert.deepEqual(status(low.result), [0, 0, 8.51]);
  assert.ok(low.deckResolutionIssues.some(issue => issue.code === "weapon-skill-level-unresolved"));
  deck.weapons[0].skillLevel = 20;
  deck.weapons[0].skill1Id = "999999";
  const alternate = calculate(deck);
  assert.deepEqual(status(alternate.result), [0, 0, 0]);
  assert.ok(alternate.deckResolutionIssues.some(issue => issue.path === "weapons.0.skill1Id"));
  assert.equal(alternate.result.otherWeaponSkills.chargeDamageCap.effectivePercent, 50);
});

test("727: the character never inherits the protagonist's sword proficiency", () => {
  const deck = config(omega);
  deck.characters = party;
  const hp = calculate(deck).battleHp;
  assert.equal(hp.protagonist.weaponSkillHpPercent, 15);
  assert.ok(hp.characters.every(c => c.result.weaponSkillHpPercent === 0));
  const { result } = calculate(deck, 100, { characterSlot: 3, currentHpPercent: 80 });
  assert.equal(result.hpDependentAttack.totalEffectiveNormalStaminaPercent, 0);
  assert.equal(result.attackPower.totalEffectiveExAttackPercent, 0);
  const actor = resolved(deck);
  actor.protagonist.allyTraits = { weaponKinds: ["4", "1"], isPrimal: false };
  assert.equal(+calculateHpDependentAttack(actor, 100).totalEffectiveNormalStaminaPercent.toFixed(2), 17.79);
});

test("1530: main 120, sub 200, attacker HP interpolation and element before beta selection", () => {
  const cap = (deck, hp) => calculate(deck, hp).result.abilityDamage.damageCapUpPercent;
  const main = config(pierce);
  main.weapons[0].level = 119;
  assert.equal(cap(main, 100), 0);
  main.weapons[0].level = 120;
  for (const [hp, expected] of [[100, 50], [75, 40], [50, 30], [25, 20], [1, 10.4]]) {
    assert.equal(cap(main, hp), expected);
  }
  const grid = config("1040609900", pierce);
  grid.weapons[1].level = 199;
  assert.equal(cap(grid, 75), 0);
  maxWeapon(grid.weapons[1]);
  assert.equal(cap(grid, 75), 40);
  const actor = resolved(grid);
  assert.equal(calculateOtherWeaponSkills(actor, undefined, 0).abilityDamageCap.effectivePercent, 10);
  grid.weapons[0].weaponId = "1040014300";
  assert.equal(cap(grid, 100), 0);
  for (const hp of [20, 100]) {
    assert.equal(cap(config(pierce, "1040415000"), hp), 50);
  }
});

test("913: only exact observed HP and SLv are used. Test amounts are synthetic, never defaults", () => {
  const deck = config(duel);
  const value = (hp, attacker) => calculate(deck, hp, attacker).result.otherWeaponSkills.chargeDamage;
  const warning = () => calculate(deck).deckResolutionIssues.some(e => e.code === "weapon-skill-partially-supported" && e.message.includes("913"));
  assert.equal(value(75).contributions.length, 0);
  assert.ok(warning());
  const sample = { skillId: "913", skillLevel: 15, hpPercent: 75, amountPercent: 33 };
  deck.weapons[0].chargeDamageObservation = sample;
  deck.weapons[0].level = 119;
  assert.equal(value(75).effectivePercent, 0);
  assert.equal(warning(), false);
  deck.weapons[0].level = 120;
  assert.equal(value(75).effectivePercent, 33);
  assert.equal(value(75).contributions[0].skillLevel, 15);
  assert.equal(value(74.99).contributions.length, 0);
  deck.weapons[0].skillLevel = 14;
  assert.equal(value(75).contributions.length, 0);
  deck.weapons[0].skillLevel = 15;
  deck.characters = party;
  assert.equal(value(75, { characterSlot: 3, currentHpPercent: 75 }).contributions.length, 0);
  const grid = config("1040014300", duel);
  grid.weapons[1].chargeDamageObservation = sample;
  assert.equal(calculate(grid, 75).result.otherWeaponSkills.chargeDamage.contributions.length, 0);
  sample.amountPercent = 125;
  assert.equal(value(75).effectivePercent, 120);
  sample.hpPercent = 101;
  assert.throws(() => value(75));
});
