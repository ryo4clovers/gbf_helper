import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";
import { calculateProtagonistMultiattackRates } from "../../../../packages/calculator/damage/normal/multiattackRateCalculator.ts";
import { calculateNormalAttackPower as attack } from "../../../../packages/calculator/damage/normal/normalAttackPowerCalculator.ts";
import { calculateProtagonistHp } from "../../../../packages/calculator/protagonist/protagonistHpCalculator.ts";

import { calculateNormalAttackSkillFrames } from "../../../../packages/calculator/damage/normal/normalAttackSkillFrames.ts";
import { calculateHpDependentAttack } from "../../../../packages/calculator/damage/normal/hpDependentAttackCalculator.ts";
import { calculateOtherWeaponSkills } from "../../../../packages/calculator/weapon/otherWeaponSkillCalculator.ts";

function weapon(weaponId: string, skillLevel = 15, level = 150) {
  return { weaponId, level, skillLevel, attackOverride: 2000, hpOverride: 200 };
}

function config(...items: ReturnType<typeof weapon>[]): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    weapons: items.map((item, i) => ({ ...item, slot: i + 1, position: i ? "grid" : "main" })),
    characters: [],
    summons: [],
  };
}

function resolve(input: CalculatorDeckConfig, summonId?: string) {
  return resolveCalculatorDeckConfig(summonId ? { ...input, summons: [
    { slot: 1, position: "main", summonId, level: 250, uncapLevel: 6 },
  ] } : input).deck;
}

const wind = "1040516800";
const fan = "1040117200";
const prayer = "1040418500";
const nereus = "1040416100";
const sphairai = "1040613900";
const fist = "1040616700";
const stars = [
  ["2299", "1040423100"], ["2300", "1040119700"], ["2301", "1040026300"],
  ["2302", wind], ["2303", "1040516900"], ["2304", "1040618800"],
] as const;

type Deck = ReturnType<typeof resolve>;
const effects = (deck: Deck, id: string) => deck.effectiveWeaponSkillEffects!.filter(e => e.sourceSkillId === id);
const amounts = (deck: Deck, id: string) => effects(deck, id).map(e => e.effectiveAmountPercent);
const copies = (id: string, n: number) => Array.from({ length: n }, () => weapon(id));

for (const [id, weaponId, level, expected] of [
  ["541", "1040101800", 120, [7]], ["545", "1040500700", 120, [25]],
  ["1318", prayer, 120, [1, 1]], ["1358", nereus, 150, [2]], ["1570", sphairai, 150, [1.8]],
  ["1690", "1040021800", 120, [4]], ["1697", "1040711000", 120, [4]],
  ["1995", fist, 120, [2, 1, 1, 1]], ["2034", fan, 150, [3.9]],
  ...stars.map(([id, w]) => [id, w, 120, [2, 1]] as const),
] as const) {
  test("skill " + id + " requires a known unlock level and works in either position", () => {
    for (const lv of [undefined, level - 1, level]) {
      const input = config(weapon(weaponId));
      input.weapons[0].level = lv;
      assert.deepEqual(amounts(resolve(input), id), lv === level ? expected : []);
    }
    const sub = resolve(config(weapon("1040314300"), weapon(weaponId, 15, level)));
    assert.deepEqual(amounts(sub, id), expected);
    assert.ok(effects(sub, id).every(e => e.verificationStatus === "下書き"));
  });
}

test("MC-only skills work off element without aura boosts and follow the provisional additive rule", () => {
  const deck = resolve(config(weapon("1040700700"), ...copies("1040101800", 2), ...copies("1040500700", 2)), "2040098000");
  for (const id of ["541", "545"]) {
    assert.equal(effects(deck, id).length, 2);
    assert.ok(effects(deck, id).every(e => e.protagonistOnly && !e.appliedModifiers.length));
  }
  assert.equal(calculateOtherWeaponSkills(deck).debuffResistance.effectivePercent, 50);
  for (const [hp, amount] of [[100, 0], [75, 5.25], [50, 14], [25, 26.25]]) {
    assert.equal(calculateHpDependentAttack(deck, hp).totalEffectiveNormalEnmityPercent, amount);
  }
  assert.equal(calculateHpDependentAttack(resolve(config(weapon("1040101800", 1))), 50).totalEffectiveNormalEnmityPercent, .5);
});

test("staff count includes duplicate and off-element staves but Resonance and Prophecy each apply once", () => {
  const deck = resolve(config(weapon("1040700700"), ...copies(prayer, 2), ...copies(nereus, 2)), "2040100000");
  assert.deepEqual(amounts(deck, "1318"), [4, 4]);
  assert.deepEqual(amounts(deck, "1358"), [8]);
  const rate = calculateProtagonistMultiattackRates(deck);
  assert.equal(rate.weaponSkillDoubleAttackRatePercent, 4);
  assert.equal(rate.weaponSkillTripleAttackRatePercent, 4);
  assert.equal(calculateProtagonistHp(deck)?.weaponSkillHpPercent, 26);
});

test("Pugilism applies once as normal ATK while Wrath stacks per source in the special EX frame", () => {
  const deck = resolve(config(...copies(sphairai, 2), ...copies(fist, 2)));
  assert.deepEqual(amounts(deck, "1570"), [7.2]);
  assert.deepEqual(amounts(deck, "1995"), [8, 4, 4, 4, 8, 4, 4, 4]);
  assert.equal(attack(deck).totalEffectiveNormalAttackPercent, 7.2);
  assert.equal(attack(deck).specialExAttackPercent, 16);
  assert.equal(calculateProtagonistHp(deck)?.weaponSkillHpPercent, 8);
});

test("staff and melee effects stop counting at ten weapons including extra slots", () => {
  for (const [a, b, id, second, exp, exp2] of [
    [prayer, nereus, "1318", "1358", [10, 10], [20]],
    [sphairai, fist, "1570", "1995", [18], [20, 10, 10, 10]],
  ] as const) {
    const deck = resolve(config(...copies(a, 10), weapon(b)));
    assert.deepEqual(amounts(deck, id), exp);
    assert.deepEqual(amounts(deck, second), exp2);
  }
});

test("Voltage counts swords and bows independently and shares its 80% ceiling with Wrath", () => {
  const deck = resolve(config(...copies("1040021800", 4), weapon("1040711000"), weapon("1040700700"), ...copies(fist, 3)));
  assert.deepEqual(amounts(deck, "1690"), [16, 16, 16, 16]);
  assert.deepEqual(amounts(deck, "1697"), [8]);
  assert.equal(attack(deck).specialExAttackRawPercent, 90);
  assert.equal(attack(deck).specialExAttackPercent, 80);
});

const wrathStaff = "1040425000";
const wrathAxe = "1040315600";
const wrathSword = "1040025200";
const onikiri = "1040913600";
const schrodinger = "1040915900";
const gatedKatanas = ["1040913000", "1040914000"];

for (const [id, source, filler] of [
  ["1881", onikiri, "1010900000"], ["1881", schrodinger, "1010900000"],
  ["1942", wrathAxe, "1010300000"], ["1993", wrathSword, "1010000000"],
  ["2605", wrathStaff, "1010400000"],
] as const) {
  test("Wrath " + id + " on " + source + " works at Lv1 and counts up to ten including itself", () => {
    const single = resolve(config(weapon(source, 1, 1)));
    assert.deepEqual(amounts(single, id), [2, 1, 1, 1]);
    if (source === wrathStaff) assert.deepEqual(amounts(single, "1844"), [8]);
    const deck = resolve(config(...copies(filler, 10), weapon(source)), "2040098000");
    assert.deepEqual(amounts(deck, id), [20, 10, 10, 10]);
    assert.ok(effects(deck, id).every(e => !e.appliedModifiers.length && !e.protagonistOnly &&
      e.elementCode === undefined && e.verificationStatus === "下書き"));
    assert.equal(attack(deck).specialExAttackPercent, [wrathStaff, wrathAxe].includes(source) ? 80 : 20);
  });
}

test("Blade's Wrath gates only the two third slots and counts even locked katanas", () => {
  for (const gated of gatedKatanas) {
    for (const level of [undefined, 119, 120]) {
      const input = config(weapon(gated), weapon(onikiri), weapon(schrodinger));
      input.weapons[0].level = level;
      input.weapons[1].level = undefined;
      const deck = resolve(input);
      const active = level === 120 ? [gated, onikiri, schrodinger] : [onikiri, schrodinger];
      const ex = effects(deck, "1881").filter(e => e.kind === "special-ex-attack-up");
      assert.deepEqual(ex.map(e => e.sourceWeaponId), active);
      assert.deepEqual(amounts(deck, "1881"), active.flatMap(() => [6, 3, 3, 3]));
    }
  }
  const both = resolve(config(weapon(onikiri), ...gatedKatanas.map(id => weapon(id, 1, 120))));
  assert.equal(attack(both).specialExAttackPercent, 18);
});

test("Voltage II and Wrath add per source and share 80% without limiting HP, DA or TA", () => {
  const grid = [weapon("1010000000"), ...copies(wrathStaff, 2), ...copies("1010400000", 2)];
  const atCap = resolve(config(...grid), "2040084000");
  assert.deepEqual(amounts(atCap, "1844"), [32, 32]);
  assert.deepEqual(amounts(atCap, "2605"), [8, 4, 4, 4, 8, 4, 4, 4]);
  assert.equal(attack(atCap).specialExAttackRawPercent, 80);
  const mixed = resolve(config(...grid, weapon(wrathAxe), weapon("1010300000")), "2040098000");
  assert.deepEqual(amounts(mixed, "1794"), [16]);
  assert.deepEqual(amounts(mixed, "1942"), [4, 2, 2, 2]);
  assert.equal(attack(mixed).specialExAttackRawPercent, 100);
  assert.equal(attack(mixed).specialExAttackPercent, 80);
  assert.equal(calculateProtagonistHp(mixed)?.weaponSkillHpPercent, 10);
  const rates = calculateProtagonistMultiattackRates(mixed);
  assert.equal(rates.weaponSkillDoubleAttackRatePercent, 10);
  assert.equal(rates.weaponSkillTripleAttackRatePercent, 10);
});

test("duplicate sword Wrath stacks past the EX cap up to the separate multiattack limit", () => {
  const deck = resolve(config(...copies(wrathSword, 9)));
  assert.equal(attack(deck).specialExAttackRawPercent, 162);
  assert.equal(attack(deck).specialExAttackPercent, 80);
  assert.equal(calculateProtagonistHp(deck)?.weaponSkillHpPercent, 81);
  const rates = calculateProtagonistMultiattackRates(deck);
  assert.equal(rates.weaponSkillDoubleAttackRatePercent, 75);
  assert.equal(rates.weaponSkillTripleAttackRatePercent, 75);
});

test("Demolishment uses the fan's own boost before Lv150, stacks with Zephyrus and caps at 30%", () => {
  const amplify = (deck: Deck) => calculateNormalAttackSkillFrames(deck).damageAmplification;
  const single = (lv: number) => resolve(config(weapon(fan, lv)), "2040098000");
  assert.deepEqual([1, 10, 15].map(lv => amplify(single(lv)).effectivePercent), [4.8, 7.5, 9]);
  const low = resolve(config(weapon(fan), weapon(fan, 15, 1)));
  assert.equal(amplify(low).effectivePercent, 4.8);
  assert.equal(amplify(resolve(config(weapon("1040700700"), weapon(fan)))).effectivePercent, 0);
  const capped = amplify(resolve(config(...copies(fan, 4)), "2040098000"));
  assert.deepEqual(capped.contributions.map(e => e.effectiveAmountPercent), [10.8, 10.8, 10.8, 10.8]);
  assert.equal(capped.effectivePercent, 30);
});

test("Vivification counts weapons once per matching prefix, applies to all allies and stacks to 20% cap", () => {
  const mixed = resolve(config(...stars.map(([, w]) => weapon(w)), weapon("1040500500")));
  assert.deepEqual(amounts(mixed, "2299"), [4, 2]);
  for (const [id] of stars.slice(1)) assert.deepEqual(amounts(mixed, id), [2, 1]);
  assert.equal(attack(mixed).totalEffectiveExAttackPercent, 14);
  const result = calculateNormalAttackFromRequest({
    schemaVersion: 1, deckConfig: config(weapon("1040700700"), ...copies(wind, 5)),
    enemy: { elementCode: "1", defense: 10, maxHp: 1e9 }, modifiers: {},
  }).result;
  assert.equal(result.attackPower.totalEffectiveExAttackPercent, 50);
  assert.equal(result.bodyDamageAttenuation.normalFrameDamageCapRawPercent, 25);
  assert.equal(result.bodyDamageAttenuation.normalFrameDamageCapPercent, 20);
});

test("Pact and Voltage II start at Lv1 and the third skill unlocks at Lv150", () => {
  for (const [id, pact, voltage, cap] of [
    ["1040315900", "1788", "1794", "1780"], ["1040117800", "1789", "1842", "1781"],
    ["1040618200", "1790", "1846", "1782"], ["1040116800", "1791", "1842", "1783"],
    ["1040814500", "1792", "1848", "1784"], ["1040314300", "1793", "1794", "1785"],
  ]) {
    const base = resolve(config(weapon(id, 1, 1)));
    assert.equal(effects(base, pact)[0]?.effectiveAmountFlat, 50000, id);
    assert.deepEqual(amounts(base, voltage), [8], id);
    assert.deepEqual(amounts(resolve(config(weapon(id, 15, 149))), cap), [], id);
    assert.deepEqual(amounts(resolve(config(weapon(id))), cap), [7], id);
  }
  const daggers = resolve(config(weapon("1040117800"), weapon("1040116800")));
  assert.deepEqual(amounts(daggers, "1842"), [16, 16]);
  assert.equal(calculateOtherWeaponSkills(daggers, 240_000).supplementalDamage.effectiveAmount, 2400);
});
