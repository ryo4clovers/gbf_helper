import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { calculateIncomingDamagePrediction } from "../../../../packages/calculator/damage/common/incomingDamageCalculator.ts";
import { calculateWeaponChargeDamage } from "../../../../packages/calculator/weapon/weaponChargeAttack.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import { loadIncrementalWeaponCatalog } from "../../../../packages/calculator/weapon/weaponCatalog.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";

function config(...ids: string[]): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    weapons: ids.map((weaponId, index) => ({ weaponId, slot: index + 1, position: index ? "grid" : "main",
      level: 150, uncapLevel: 4, skillLevel: 15, attackOverride: 2000, hpOverride: 200 })),
    characters: [], summons: [],
  };
}

const sword = "1040028500";
const catalog = loadIncrementalWeaponCatalog();
function calc(deckConfig: CalculatorDeckConfig, hp = 100, maxHp: number | null = 1e9, support?: string) {
  return calculateNormalAttackFromRequest({
    schemaVersion: 1, deckConfig, protagonistCurrentHpPercent: hp, modifiers: {},
    enemy: { elementCode: "2", defense: 10, maxHp: maxHp ?? undefined, attack: 10000 },
    ...(support ? { supportSummon: { summonId: support } } : {}),
  }).result;
}
function boost(deck: CalculatorDeckConfig, summonId: string) {
  deck.summons = [{ slot: 1, position: "main", summonId, level: 250, uncapLevel: 6 }];
  return deck;
}

test("Bloodrage: Medium ATK and critical get Titan, the base DEF penalty never does", () => {
  for (const [skillLevel, atk, crit] of [[1, 3, 3.2], [10, 12, 5], [15, 14.5, 6.5]]) {
    for (const [summon, scale] of [["2040084000", 2.7], ["2040027000", 1]] as const) {
      const input = boost(config(sword), summon);
      Object.assign(input.weapons[0], { level: 1, skillLevel });
      const effects = resolveCalculatorDeckConfig(input).deck.effectiveWeaponSkillEffects!;
      assert.equal(effects.length, 3);
      for (const [kind, expected] of [["normal-attack-up", atk * scale], ["critical-rate-up", crit * scale], ["weapon-defense-down", 10]] as const) {
        assert.ok(Math.abs(effects.find(e => e.kind === kind)!.effectiveAmountPercent - expected) < 1e-8);
      }
    }
  }
});

test("Bloodrage scales final defense after positive DEF caps and before reduction", () => {
  for (const count of [1, 2, 3]) {
    const incoming = calc(config(...Array(count).fill(sword))).incomingDamage!;
    assert.equal(incoming.weaponDefensePercent, 0);
    assert.equal(incoming.defensePercent, -10 * count);
    assert.equal(incoming.nominalDamage, [0, 11112, 12500, 14286][count]);
  }
  const effect = resolveCalculatorDeckConfig(config(sword)).deck.effectiveWeaponSkillEffects![0];
  const result = calculateIncomingDamagePrediction(5400, 80, [10], {}, [
    { ...effect, kind: "weapon-defense-up", effectiveAmountPercent: 450 },
  ], 20, 100, 10);
  assert.equal(result.defensePercent, 440);
  assert.equal(result.nominalDamage, 900);
  const invalid = calc(config(...Array(10).fill(sword)));
  assert.equal(invalid.incomingDamage, undefined);
  assert.ok(invalid.issues.includes("weapon-base-defense-unresolved"));
  const water = calc(config("1040918400", sword));
  assert.equal(water.incomingDamage!.defensePercent, 0);
  assert.equal(water.otherWeaponSkills.criticalHit, undefined);
  assert.equal(water.pursuitDamage!.effectivePursuitPercentage, 4.5);
});

test("Deathstrike and Stratagem unlock separately. Only critical hits get amplification", () => {
  const deck = config(sword);
  deck.weapons[0].level = 119;
  assert.equal(calc(deck).pursuitDamage, undefined);
  deck.weapons[0].level = 120;
  const before = calc(deck);
  assert.equal(before.pursuitDamage!.effectivePursuitPercentage, 3);
  assert.equal(before.otherWeaponSkills.criticalHit, undefined);
  deck.weapons[0].level = 150;
  const after = calc(deck);
  assert.equal(after.otherWeaponSkills.criticalHit!.damageDealt.effectivePercent, 1.4);
  assert.equal(after.bodyDamageDistribution.minimumDamage, before.bodyDamageDistribution.minimumDamage);
  assert.ok(after.criticalBodyDamage!.nominalDamage > before.criticalBodyDamage!.nominalDamage);
  const many = calc(boost(config(...Array(4).fill(sword)), "2040084000"), 100, 1e9, "2040084000");
  assert.equal(many.pursuitDamage!.effectivePursuitPercentage, 50);
  assert.equal(many.otherWeaponSkills.criticalHit!.damageDealt.effectivePercent, 20);
});

test("Tempering checks SLv, aura group, weapon level and shared ability frame with Spectacle", () => {
  for (const [ids, rates, amounts] of [
    [["2010"], [0.7, 2.5, 3.5], [5500, 10000, 12500]],
    [["2012", "2016"], [1, 3.2, 4.5], [9600, 15000, 18000]],
    [["1644", "1646", "1648", "1649", "2338", "2340"], [1.3, 4, 5.5], [11000, 20000, 25000]],
  ] as const) {
    for (const id of ids) {
      const rows = catalog.skills.get(id)!.effects;
      assert.equal(rows.length, 6);
      assert.ok(rows.every(e => e.boostGroup === (id.startsWith("23") ? "magna" : "normal")));
      assert.deepEqual(rows.filter(e => e.amountFlat).map(e => e.amountFlat), amounts);
      assert.deepEqual(rows.filter(e => e.amountPercent).map(e => e.amountPercent), rates);
    }
  }
  const deck = config("1040408100");
  deck.weapons[0].level = 119;
  assert.equal(calc(deck).otherWeaponSkills.abilitySupplementalDamage.effectiveAmount, 0);
  deck.weapons[0].level = 120;
  assert.equal(calc(boost(deck, "2040094000")).otherWeaponSkills.abilitySupplementalDamage.effectiveAmount, 48600);
  const wind = boost(config("1040119200", "1040425400", "1040425400"), "2040020000");
  const skills = calc(wind).otherWeaponSkills;
  assert.equal(skills.abilityDamageCap.effectivePercent, 14.85);
  assert.equal(skills.abilitySupplementalDamage.uncappedAmount, 267500);
  assert.equal(skills.abilitySupplementalDamage.effectiveAmount, 200000);
  assert.equal(calc(wind, 100, 1234567).otherWeaponSkills.abilitySupplementalDamage.effectiveAmount, 12346);
});

test("Crux: observed double Agni, unboosted copies, CA cap and enemy HP limit", () => {
  const agni = "2040094000";
  const fire = boost(config("1040314900"), agni);
  const charge = () => calc(fire, 100, 1e9, agni).otherWeaponSkills.chargeSupplementalDamage;
  assert.equal(charge().effectiveAmount, 462000);
  fire.weapons[0].skillLevel = 7;
  assert.equal(charge().effectiveAmount, 286000);
  const mixed = boost(config("1040314900", "1040420400", "1040420400"), agni);
  const combined = calc(mixed, 100, 1e9, agni).otherWeaponSkills.chargeSupplementalDamage;
  assert.equal(combined.uncappedAmount, 1262000);
  assert.equal(combined.effectiveAmount, 1000000);
  assert.equal(calc(mixed, 100, 1000001).otherWeaponSkills.chargeSupplementalDamage.effectiveAmount, 50001);
});

test("HP-dependent supplements use actor HP, source-specific unlocks, shared caps and enemy max HP", () => {
  for (const [id, frame, amounts] of [
    ["1040613800", "supplementalDamage", [10000, 35000, 59500]],
    ["1040420600", "supplementalDamage", [10000, 35000, 59500]],
    ["1040217700", "supplementalDamage", [30000, 20000, 10200]],
    ["1040020300", "chargeSupplementalDamage", [600000, 350000, 105000]],
    ["1040814300", "chargeSupplementalDamage", [100000, 350000, 595000]],
    ["1040420700", "abilitySupplementalDamage", [50000, 100000, 149000]],
  ] as const) {
    const deck = config(id);
    assert.deepEqual([100, 50, 1].map(hp => calc(deck, hp).otherWeaponSkills[frame].effectiveAmount), amounts);
  }
  for (const [id, level] of [["1040315600", 150], ["1040916400", 120]] as const) {
    const deck = config(id);
    deck.weapons[0].level = level - 1;
    assert.equal(calc(deck).otherWeaponSkills.chargeSupplementalDamage.effectiveAmount, 0);
    deck.weapons[0].level = level;
    assert.equal(calc(deck).otherWeaponSkills.chargeSupplementalDamage.effectiveAmount, 600000);
  }
  const water = config("1040518100", "1040420600", "1040420600");
  const result = calc(water, 1, 1234567);
  assert.equal(result.normalAttackSkillFrames.supplementalDamage.effectiveAmount, 12346);
  assert.equal(result.otherWeaponSkills.supplementalDamage.effectiveAmount, 12346);
  assert.equal(result.bodyDamageAttenuation.supplementalDamagePerHit, 24692);
  const issue = "supplemental-damage-enemy-hp-cap-unresolved";
  assert.ok(!result.issues.includes(issue));
  assert.ok(calc(water, 1, null).issues.includes(issue));
});

test("Craft shares the global supplement cap and only changes critical CA packets", () => {
  const deckConfig = config("1040014300", "1040020300", "1040610700", "1040610700");
  const request = { schemaVersion: 1, deckConfig, enemy: { elementCode: "5", defense: 10, maxHp: 1e9 } } as const;
  const plain = calculateWeaponChargeDamage(request);
  const critical = calculateWeaponChargeDamage(request, 50);
  assert.equal(plain.trace.supplementalDamage, 600000);
  assert.equal(critical.trace.supplementalDamage, 640000);
  const capped = calc(config("1040215100", "1040215100", "1040009300"));
  assert.equal(capped.otherWeaponSkills.criticalHit!.combinedSupplemental.uncappedAmount, 120000);
  assert.equal(capped.otherWeaponSkills.criticalHit!.supplementalDamage, 100000);
});

test("Exertion and Surge use current HP for both rates and added-hit overflow", () => {
  for (const [id, full, half, low] of [
    ["1040115900", 5, 20, 34.7], ["1040315300", 20, 12.5, 5.15], ["1040517200", 20, 12.5, 5.15],
  ] as const) {
    for (const [hp, rate] of [[100, full], [50, half], [1, low]]) {
      const result = calc(boost(config(id), id === "1040115900" ? "2040084000" : "2040100000"), hp);
      assert.equal(result.multiattackRates!.weaponSkillDoubleAttackRatePercent, rate);
      assert.equal(result.multiattackRates!.weaponSkillTripleAttackRatePercent, rate);
    }
  }
  const deck = config(...Array(4).fill("1040315300"));
  assert.equal(calc(deck, 100).bodyDamageAttenuation.weaponOverskills.addedHitRatePercent, 5);
  assert.equal(calc(deck, 50).bodyDamageAttenuation.weaponOverskills.addedHitRatePercent, 0);
});

test("Clarity, Heed and Truce have a battle reaction and boost only the damage", () => {
  for (const [ids, amount] of [
    [["136", "137", "139", "935"], 16], [["142", "144", "145", "146", "147", "927", "941"], 23.5],
    [["96", "389", "946"], 30],
  ] as const) {
    for (const id of ids) {
      const skill = catalog.skills.get(id)!;
      assert.equal(skill.unsupportedEffects, undefined);
      const chance = skill.effects.find(e => e.kind === "dodge-counter-rate-up")!;
      assert.equal(chance.amountPercent, 3);
      assert.equal(chance.boostGroup, undefined);
      assert.equal(skill.effects.find(e => e.kind === "dodge-counter-damage-up" && e.skillLevel === 15)!.amountPercent, amount);
    }
  }
  const earth = boost(config("1040908900"), "2040027000");
  earth.weapons[0].level = 119;
  assert.equal(calc(earth).otherWeaponSkills.dodgeCounter, undefined);
  earth.weapons[0].level = 120;
  assert.equal(calc(earth).otherWeaponSkills.dodgeCounter!.damageUp.effectivePercent, 43.2);
  assert.equal(resolveCalculatorDeckConfig(earth).deck.effectiveWeaponSkillEffects!
    .find(e => e.sourceSkillId === "935" && e.kind === "magna-hp-up")?.effectiveAmountPercent, 37.8);
  const dark = calc(boost(config(...Array(7).fill("1040309400")), "2040046000"));
  assert.equal(dark.otherWeaponSkills.dodgeCounter!.chance.uncappedPercent, 21);
  assert.equal(dark.otherWeaponSkills.dodgeCounter!.chance.effectivePercent, 20);
  assert.equal(dark.multiattackRates!.weaponSkillDoubleAttackRatePercent, 66.15);
});
