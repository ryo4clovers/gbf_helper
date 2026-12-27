import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { calculateProtagonistMultiattackRates } from "../../../../packages/calculator/damage/normal/multiattackRateCalculator.ts";
import { prepareNormalAttackActor } from "../../../../packages/calculator/character/characterNormalAttack.ts";
import { calculateIlsaDamage } from "../../../../packages/calculator/character/ilsaDamage.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import { calculateOtherWeaponSkills } from "../../../../packages/calculator/weapon/otherWeaponSkillCalculator.ts";
import { calculateWeaponChargeDamage } from "../../../../packages/calculator/weapon/weaponChargeAttack.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";

function weapon(weaponId: string, level = 150, skillLevel = 15) {
  return { weaponId, level, skillLevel, attackOverride: 2000, hpOverride: 200 };
}
function config(elementCode: string, ...items: ReturnType<typeof weapon>[]): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { elementCode, attackOverride: 10000, hpOverride: 1000, jobId: "110001", jobLevel: 20 },
    weapons: items.map((item, i) => ({ ...item, slot: i + 1, position: i ? "grid" : "main" })),
    characters: [{ slot: 1, position: "front", characterId: "3040456000", level: 80, attackOverride: 10000, hpOverride: 1000 }],
    summons: [],
  };
}
const main = weapon("1040014300");
const omega = weapon("1040011900", 200, 20);
const opus = (level: number) => weapon("1040017000", level);
const request = (deckConfig: CalculatorDeckConfig) => ({
  schemaVersion: 1 as const, deckConfig, enemy: { elementCode: "5", defense: 10, maxHp: 1e9 }, modifiers: {},
});

for (const [id, weaponId, element, amount] of [
  ["535", "1040401200", "1", 5], ["542", "1040201700", "3", 5],
  ["803", "1040103800", "4", 5], ["1069", "1040503400", "3", 4],
  ["1115", "1040703300", "1", 4], ["1188", "1040008600", "6", 4],
] as const) {
  test(`skill ${id} unlocks at weapon Lv120, matches its element and does not take aura boosts`, () => {
    const input = config(element, weapon(weaponId, 119));
    input.summons = [{ slot: 1, position: "main", level: 250, uncapLevel: 6,
      summonId: ["2040094000", "", "2040084000", "2040098000", "", "2040090000"][Number(element) - 1] }];
    const cap = () => calculateOtherWeaponSkills(resolveCalculatorDeckConfig(input).deck).abilityDamageCap;
    assert.equal(cap().effectivePercent, 0);
    input.weapons[0].level = 120;
    const active = cap();
    assert.equal(active.effectivePercent, amount);
    assert.equal(active.contributions[0].sourceSkillId, id);
    assert.deepEqual(active.contributions[0].appliedModifiers, []);
    const { deck } = resolveCalculatorDeckConfig(input);
    assert.equal(calculateOtherWeaponSkills({ ...deck, protagonist: { elementCode: "2" } }).abilityDamageCap.effectivePercent, 0);
  });
}

test("individual level tables, duplicate copies and Arts add in the same frame", () => {
  const bow = (sl: number) => weapon("1040703300", 120, sl);
  const deck = resolveCalculatorDeckConfig(config("1", bow(2), bow(10), weapon("1040401200"), weapon("1040912900"))).deck;
  assert.equal(calculateOtherWeaponSkills(deck).abilityDamageCap.effectivePercent, 24.22);
  const wind = (level: number, sl: number) => resolveCalculatorDeckConfig(config("4", weapon("1040103800", level, sl)));
  assert.equal(calculateOtherWeaponSkills(wind(120, 1).deck).abilityDamageCap.effectivePercent, 2);
  assert.equal(calculateOtherWeaponSkills(wind(120, 10).deck).abilityDamageCap.effectivePercent, 4);
  const missing = (level: number) => wind(level, 11).issues.some(i => i.code === "weapon-skill-level-unresolved" && i.message.includes("803"));
  assert.equal(missing(119), false);
  assert.equal(missing(120), true);
});

test("Hidden Aim is main-hand and protagonist only without mutating the original deck", () => {
  const gun = (level: number) => weapon("1040502400", level);
  const total = (...items: ReturnType<typeof weapon>[]) =>
    calculateOtherWeaponSkills(resolveCalculatorDeckConfig(config("2", ...items)).deck).chargeDamageCap.effectivePercent;
  assert.equal(total(gun(119)), 0);
  assert.equal(total(main, gun(120)), 0);
  const { deck } = resolveCalculatorDeckConfig(config("2", gun(120)));
  const actor = prepareNormalAttackActor({ schemaVersion: 1, deck, battle: { schemaVersion: 1, enemies: [] },
    targetEnemySlot: 1, attacker: { characterSlot: 1 } });
  assert.equal(calculateOtherWeaponSkills(actor.deck).chargeDamageCap.effectivePercent, 0);
  assert.equal(calculateOtherWeaponSkills(deck).chargeDamageCap.effectivePercent, 10);
});

test("Hero's Testament requires a Lv120 main hand and targets wind allies at SLv10 through 15", () => {
  const katana = (level: number, sl = 15) => weapon("1040902100", level, sl);
  const damage = (element: string, ...items: ReturnType<typeof weapon>[]) => {
    const { deck } = resolveCalculatorDeckConfig(config(element, ...items));
    return calculateOtherWeaponSkills({ ...deck, protagonist: { elementCode: element } }).chargeDamage;
  };
  assert.equal(damage("4", katana(119)).effectivePercent, 0);
  assert.equal(damage("4", main, katana(120)).effectivePercent, 0);
  assert.equal(damage("6", katana(120)).effectivePercent, 0);
  for (const sl of [10, 12, 15]) {
    const active = damage("4", katana(120, sl));
    assert.equal(active.effectivePercent, 10);
    assert.ok(!active.contributions[0].protagonistOnly);
  }
});

test("gamma is party-wide, does not stack in either order, and keeps only the highest Opus special tier", () => {
  for (const [level, special] of [[119, 0], [120, 0], [209, 0], [210, 2.5], [239, 2.5], [240, 5], [250, 5]]) {
    const trace = calculateWeaponChargeDamage(request(config("6", main, opus(level)))).trace;
    assert.equal(trace.capContributions.weaponChargeCap, level < 120 ? 0 : 50);
    assert.equal(trace.capContributions.weaponSpecialChargeCap, special);
  }
  for (const [grid, special] of [[[omega, opus(250)], 5], [[opus(250), omega], 5], [[omega, omega], 0]] as const) {
    const input = request(config("6", main, ...grid, weapon("1040307100")));
    const ally = { ...input, attacker: { characterSlot: 1, currentHpPercent: 100 } };
    for (const { trace } of [calculateWeaponChargeDamage(input), calculateIlsaDamage(ally, "charge", 1)]) {
      assert.equal(trace.capContributions.weaponChargeCap, 65);
      assert.equal(trace.capContributions.weaponSpecialChargeCap, special);
    }
    assert.equal(calculateIlsaDamage(ally, "ability", 1).trace.capContributions.weaponSpecialChargeCap, 0);
  }
});

const general = "normal-frame-damage-cap-up";
const special = "special-charge-damage-cap-up";
const normal = "normal-only-damage-cap-up";
const ability = "ability-damage-cap-up";
const charge = "charge-damage-cap-up";
const optimus = ["2040094000", "2040100000", "2040084000", "2040098000", "2040080000", "2040090000"];

for (const [id, weaponId, element, level, expected] of [
  ["487", "1040001400", "3", 120, { [general]: 7 }],
  ["678", "1040602500", "2", 120, { [general]: 7 }],
  ["996", "1040210900", "4", 120, { [general]: 7 }],
  ["1347", "1040911300", "1", 120, { [general]: 7 }],
  ["1359", "1040112200", "5", 150, { [general]: 7 }],
  ["1784", "1040914500", "5", 120, { [general]: 7 }],
  ["1874", "1040515300", "1", 120, { [special]: 10 }],
  ["1875", "1040815800", "2", 120, { [special]: 10 }],
  ["1875", "1040915900", "2", 120, { [special]: 10 }],
  ["1878", "1040419000", "5", 120, { [special]: 10 }],
  ["1879", "1040913900", "6", 120, { [special]: 10 }],
  ["2145", "1040713000", "1", 120, { [ability]: 10, [normal]: 5 }],
  ["2147", "1040316700", "3", 120, { [ability]: 10, [normal]: 5 }],
  ["2152", "1040618000", "2", 120, { [ability]: 10, [charge]: 10 }],
  ["2154", "1040316900", "4", 120, { [ability]: 10, [charge]: 10 }],
  ["2161", "1040117600", "5", 120, { [charge]: 10, [normal]: 5 }],
  ["2162", "1040816100", "6", 120, { [charge]: 10, [normal]: 5 }],
] as const) {
  test(`cap skill ${id} on ${weaponId}: unlock, element, SLv and aura`, () => {
    const input = config(element, weapon(weaponId, level - 1));
    input.summons = [{ slot: 1, position: "main", level: 250, uncapLevel: 6, summonId: optimus[Number(element) - 1] }];
    const effects = () => (resolveCalculatorDeckConfig(input).deck.effectiveWeaponSkillEffects ?? [])
      .filter(e => e.sourceSkillId === id);
    assert.deepEqual(effects(), []);
    delete input.weapons[0].level;
    assert.deepEqual(effects(), []);
    input.weapons[0].level = level;
    const active = effects();
    assert.equal(active.length, Object.keys(expected).length);
    assert.deepEqual(Object.fromEntries(active.map(e => [e.kind, e.effectiveAmountPercent])), expected);
    for (const e of active) {
      assert.equal(e.elementCode, element);
      assert.deepEqual(e.appliedModifiers, []);
      assert.ok(!e.protagonistOnly && !e.exclusiveGroup);
    }
    input.weapons[0].skillLevel = 10;
    if (general in expected) {
      assert.equal(effects()[0].effectiveAmountPercent, 5.5);
      input.weapons[0].skillLevel = 1;
      assert.deepEqual(effects().map(e => e.effectiveAmountPercent), id === "1784" ? [3] : []);
      input.weapons[0].skillLevel = 14;
      assert.deepEqual(effects(), []);
      assert.ok(resolveCalculatorDeckConfig(input).issues.some(i =>
        i.code === "weapon-skill-level-unresolved" && i.message.includes(id)));
    } else {
      input.weapons[0].skillLevel = 1;
      assert.deepEqual(effects(), active);
    }
  });
}

test("Ascendancy stacks with Opus special cap separately from Zenith Strike and gamma", () => {
  const bow = weapon("1040913900");
  const axe = weapon("1040816100");
  for (const [copies, specialCap] of [[0, 5], [1, 15], [2, 25], [3, 30]]) {
    const input = request(config("6", main, opus(250), omega, axe, axe, ...Array(copies).fill(bow)));
    const caps = calculateWeaponChargeDamage(input).trace.capContributions;
    assert.equal(caps.weaponSpecialChargeCap, specialCap);
    // Each Eleventh Fang also supplies SLv15 Glory in the ordinary CA cap frame.
    assert.equal(caps.weaponChargeCap, [70, 76.8, 83.6, 90.4][copies]);
    assert.equal(caps.weaponGeneralCap, 0);
    const ally = { ...input, attacker: { characterSlot: 1, currentHpPercent: 100 } };
    assert.equal(calculateIlsaDamage(ally, "charge", 1).trace.capContributions.weaponSpecialChargeCap, specialCap);
    assert.equal(calculateIlsaDamage(ally, "ability", 1).trace.capContributions.weaponSpecialChargeCap, 0);
  }
});

test("shared 20% cap and normal-only 20% cap stack independently and respect element", () => {
  const grid = [weapon("1040112200"), weapon("1040914500"), weapon("1040914500"),
    ...Array(5).fill(weapon("1040117600")), weapon("1040515300")];
  for (const element of ["5", "6"]) {
    const input = request(element === "5" ? config(element, ...grid) : config(element, main, ...grid));
    const result = calculateNormalAttackFromRequest(input).result;
    const totals = calculateOtherWeaponSkills(resolveCalculatorDeckConfig(input.deckConfig).deck);
    assert.equal(result.bodyDamageAttenuation.normalFrameDamageCapPercent, element === "5" ? 20 : 0);
    assert.equal(result.normalAttackSkillFrames.damageCap.effectivePercent, element === "5" ? 20 : 0);
    assert.equal(totals.chargeDamageCap.effectivePercent, element === "5" ? 50 : 0);
    if (element === "6") {
      const caps = calculateWeaponChargeDamage(input).trace.capContributions;
      assert.equal(caps.weaponGeneralCap, 0);
      assert.equal(caps.weaponSpecialChargeCap, 0);
    }
  }
});

test("two Zenith Arts add both caps, while Striking Art only adds normal and ability caps", () => {
  for (const [element, weaponId, chargeCap, normalCap] of [["2", "1040618000", 20, 0], ["1", "1040713000", 0, 10]] as const) {
    const input = config(element, weapon(weaponId), weapon(weaponId));
    const totals = calculateOtherWeaponSkills(resolveCalculatorDeckConfig(input).deck);
    assert.equal(totals.abilityDamageCap.effectivePercent, 20);
    assert.equal(totals.chargeDamageCap.effectivePercent, chargeCap);
    assert.equal(calculateNormalAttackFromRequest(request(input)).result.normalAttackSkillFrames.damageCap.effectivePercent, normalCap);
  }
});

for (const [id, weaponId, kind, amount] of [
  ["473", "1040200200", "double-attack-rate-up", 12],
  ["509", "1040401100", "double-attack-rate-up", 10],
  ["559", "1040102100", "double-attack-rate-up", 12.5],
  ["546", "1040301200", "triple-attack-rate-up", 7],
  ["558", "1040600600", "triple-attack-rate-up", 7],
  ["676", "1040003600", "triple-attack-rate-up", 7],
  ["580", "1040200300", "critical-rate-up", 6.5],
  ["961", "1040203900", "double-attack-rate-up", 25],
  ["961", "1040203900", "triple-attack-rate-up", 15],
  ["1003", "1040902600", "ability-damage-up", 20],
  ["1003", "1040902600", "ability-damage-cap-up", 10],
  ["1779", "1040424100", "ability-damage-up", 20],
] as const) {
  test(`skill ${id} ${kind} enforces weapon level, position and actor scope`, () => {
    const level = id === "1779" ? 100 : 120;
    const item = weapon(weaponId, level, id === "1779" ? 10 : 15);
    const input = config("6", item);
    const active = () => {
      const { deck } = resolveCalculatorDeckConfig(input);
      const ally = prepareNormalAttackActor({ schemaVersion: 1, deck, battle: { schemaVersion: 1, enemies: [] },
        targetEnemySlot: 1, attacker: { characterSlot: 1 } }).deck;
      return [deck, ally].map(actor => (actor.effectiveWeaponSkillEffects ?? [])
        .filter(e => e.sourceSkillId === id && e.kind === kind)
        .map(e => {
          assert.deepEqual(e.appliedModifiers, []);
          assert.equal(e.elementCode, id === "1003" ? "6" : undefined);
          return e.effectiveAmountPercent;
        }));
    };
    const element = resolveCalculatorDeckConfig(input).deck.protagonist.elementCode;
    input.summons = [{ slot: 1, position: "main", level: 250, uncapLevel: 6, summonId: optimus[Number(element) - 1] }];
    assert.deepEqual(active(), [[amount], id === "1003" ? [amount] : []]);
    input.weapons[0].level = level - 1;
    assert.deepEqual(active(), [[], []]);
    delete input.weapons[0].level;
    assert.deepEqual(active(), [[], []]);
    input.weapons = config("6", main, item, item).weapons;
    const mainOnly = ["580", "961", "1003", "1779"].includes(id);
    assert.deepEqual(active(), [mainOnly ? [] : [amount, amount], []]);
  });
}

test("Vassago uses only documented levels, and protagonist rates add up to 75% per axis", () => {
  for (const [sl, ta] of [[1, .5], [10, 6], [14, 0], [15, 7]]) {
    const item = weapon("1040301200", 120, sl);
    const { deck, issues } = resolveCalculatorDeckConfig(config("6", main, item, item));
    assert.equal(calculateProtagonistMultiattackRates(deck).weaponSkillTripleAttackRatePercent, 2 * ta);
    assert.equal(issues.some(i => i.code === "weapon-skill-level-unresolved" && i.message.includes("546")), sl === 14);
  }
  const { deck } = resolveCalculatorDeckConfig(config("1", weapon("1040203900"), ...Array(5).fill(weapon("1040102100"))));
  const rates = calculateProtagonistMultiattackRates(deck);
  assert.equal(rates.uncappedWeaponSkillDoubleAttackRatePercent, 87.5);
  assert.equal(rates.weaponSkillDoubleAttackRatePercent, 75);
  assert.equal(rates.weaponSkillTripleAttackRatePercent, 15);
});

test("Brionac adds once to weapon critical on advantage, even with a spare copy", () => {
  const spear = weapon("1040200300");
  const input = request(config("1", spear, spear));
  assert.equal(calculateNormalAttackFromRequest(input).result.criticalBodyDamage, undefined);
  input.enemy.elementCode = "4";
  const crit = calculateNormalAttackFromRequest(input).result.criticalBodyDamage;
  assert.equal(crit?.weaponSkillCriticalRatePercent, 6.5);
  assert.equal(crit?.criticalDamageMultiplier, 1.5);
});

test("Fudo-Kuniyuki boosts a dark ally's skill damage and stacks with Arts, not charge damage", () => {
  const input = { ...request(config("6", weapon("1040902600"), weapon("1040008600"))),
    attacker: { characterSlot: 1, currentHpPercent: 100 } };
  const trace = calculateIlsaDamage(input, "ability", 1).trace;
  assert.equal(trace.damageContributions.weapon, 20);
  assert.equal(trace.capContributions.weaponAbilityCap, 14);
  assert.equal(calculateIlsaDamage(input, "charge", 1).trace.capContributions.weaponAbilityCap, 0);
  const { deck } = resolveCalculatorDeckConfig(input.deckConfig);
  const other = calculateOtherWeaponSkills({ ...deck, protagonist: { elementCode: "1" } });
  assert.equal(other.abilityDamage.effectivePercent, 0);
  assert.equal(other.abilityDamageCap.effectivePercent, 0);
});

for (const [id, weaponId] of [["808", "1040000300"], ["825", "1040001000"]]) {
  test(`skill ${id} warns only for an unlocked main hand and supplies no guessed rate`, () => {
    for (const [level, isMain] of [[119, true], [120, true], [150, false]] as const) {
      const item = weapon(weaponId, level);
      const { deck, issues } = resolveCalculatorDeckConfig(isMain ? config("6", item) : config("6", main, item));
      assert.equal(issues.some(i => i.code === "weapon-skill-partially-supported" && i.message.includes(id)),
        isMain && level >= 120);
      assert.ok(!deck.effectiveWeaponSkillEffects?.some(e => e.sourceSkillId === id));
    }
  });
}
