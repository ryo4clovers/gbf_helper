import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import { calculateBattleStartHp } from "../../../../packages/calculator/damage/common/battleHpCalculator.ts";
import { calculateProtagonistMultiattackRates as rates } from "../../../../packages/calculator/damage/normal/multiattackRateCalculator.ts";
import { calculateNormalAttackPower as attack } from "../../../../packages/calculator/damage/normal/normalAttackPowerCalculator.ts";
import { calculateProtagonistHp } from "../../../../packages/calculator/protagonist/protagonistHpCalculator.ts";
import { loadIncrementalSummonCatalog, resolveBattleSupportSummon } from "../../../../packages/calculator/summon/summonCatalog.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";

const cortana = "1040106400", arc = "1040713400", blade = "1040918400", shard = "1040110600";
const celeste = "2040046000", tiamat = "2040020000", varuna = "2040100000", titan = "2040084000";
const summons = loadIncrementalSummonCatalog();

function resolve(weaponId: string, copies = 1, main?: string, support = false, level = 150, skillLevel = 15) {
  const input: CalculatorDeckConfig = {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    weapons: Array.from({ length: copies }, (_, i) => ({
      weaponId, slot: i + 1, position: i ? "grid" : "main", level, skillLevel,
      uncapLevel: level >= 101 ? 4 : 3, attackOverride: 2000, hpOverride: 200,
    })),
    characters: [], summons: main ? [{ slot: 1, position: "main", summonId: main, level: 250, uncapLevel: 6 }] : [],
  };
  return resolveCalculatorDeckConfig(input, support && main
    ? resolveBattleSupportSummon({ schemaVersion: 1, enemies: [], supportSummon: { masterId: main } }, summons)
    : undefined);
}

for (const [id, weaponId, element, aura, other, kind, base] of [
  ["395", cortana, "6", celeste, "2040090000", "magna-attack-up", 18],
  ["1977", arc, "4", tiamat, "2040098000", "magna-attack-up", 18],
  ["2915", blade, "2", varuna, "2040028000", "normal-attack-up", 18],
  ["1031", shard, "3", titan, "2040027000", "normal-attack-up", 20],
] as const) {
  test("Compound ATK " + id + " stacks across main and grid with matching auras only", () => {
    for (const [main, support, factor] of [[undefined, false, 1], [other, false, 1], [aura, false, 2.7], [aura, true, 4.4]] as const) {
      const { deck, issues } = resolve(weaponId, 2, main, support);
      const rows = deck.effectiveWeaponSkillEffects!.filter(e => e.sourceSkillId === id && e.kind === kind);
      assert.equal(rows.length, 2);
      assert.ok(rows.every(e => e.elementCode === element && e.effectiveAmountPercent === Number((base * factor).toFixed(4))));
      assert.ok(!issues.some(i => i.code === "weapon-skill-partially-supported" && i.message.includes(id)));
      const power = attack(deck);
      const expected = Number(((base + (id === "1977" ? 14.5 : 0)) * 2 * factor).toFixed(4));
      assert.equal(kind === "magna-attack-up" ? power.totalEffectiveMagnaAttackPercent : power.totalEffectiveNormalAttackPercent, expected);
      deck.protagonist.elementCode = "1";
      assert.equal(attack(deck).totalEffectiveMagnaAttackPercent, 0);
      assert.equal(attack(deck).totalEffectiveNormalAttackPercent, 0);
      assert.equal(rates(deck).weaponSkillDoubleAttackRatePercent, 0);
      assert.equal(rates(deck).weaponSkillTripleAttackRatePercent, 0);
    }
    for (const [level, slv, amount] of [[1, 1, base === 20 ? 7 : 6], [100, 15, base === 20 ? 16 : 15]]) {
      const { deck } = resolve(weaponId, 1, undefined, false, level, slv);
      assert.equal(deck.effectiveWeaponSkillEffects!.find(e => e.sourceSkillId === id && e.kind === kind)?.effectiveAmountPercent, amount);
    }
  });
}

test("Tyranny cuts maximum HP up to 70% without weakening ATK or stacking above the cap", () => {
  for (const count of [1, 7, 8]) {
    const { deck } = resolve(cortana, count, celeste, true);
    const hp = calculateProtagonistHp(deck)!;
    assert.equal(hp.weaponHpReductionPercent, count * 10);
    assert.equal(hp.effectiveWeaponHpReductionPercent, Math.min(count * 10, 70));
    assert.ok(hp.appliedHpReductionEffects!.every(e => e.appliedModifiers.length === 0));
    assert.equal(attack(deck).totalEffectiveMagnaAttackPercent, count * 792 / 10);
  }
});

test("Bloodshed leaves max HP intact and caps opening damage independently of both attack skills", () => {
  for (const count of [1, 2, 3]) {
    const { deck } = resolve(arc, count, tiamat, true);
    const opening = calculateBattleStartHp(1001, "4", deck.effectiveWeaponSkillEffects)!;
    assert.equal(opening.hp, count === 1 ? 801 : 601);
    assert.equal(opening.totalPercent, count * 20);
    assert.equal(calculateProtagonistHp(deck)!.effectiveWeaponHpReductionPercent, undefined);
    assert.equal(attack(deck).totalEffectiveMagnaAttackPercent, count * 143);
  }
});

test("Fandango stacks with Spearhead only from Lv120, including TA cap", () => {
  for (const [level, expected] of [[119, 4.2], [120, 6.2], [150, 6.2]]) {
    const { deck } = resolve(blade, 1, undefined, false, level);
    assert.equal(rates(deck).weaponSkillTripleAttackRatePercent, expected);
    assert.equal(deck.effectiveWeaponSkillEffects!.filter(e => e.sourceSkillId === "2481").length, level === 119 ? 0 : 2);
  }
  const { deck } = resolve(blade, 3, varuna, true);
  assert.equal(rates(deck).uncappedWeaponSkillTripleAttackRatePercent, 81.84);
  assert.equal(rates(deck).weaponSkillTripleAttackRatePercent, 75);
});

test("Primacy II boosts DA only, independently of Lv150 Bladeshield", () => {
  for (const [level, skillLevel, percent] of [[100, 10, 7], [149, 12, 7.8], [150, 15, 9]]) {
    const { deck } = resolve(shard, 1, titan, false, level, skillLevel);
    assert.equal(rates(deck).weaponSkillDoubleAttackRatePercent, percent * 27 / 10);
    assert.equal(rates(deck).weaponSkillTripleAttackRatePercent, 0);
    assert.equal(deck.effectiveWeaponSkillEffects!.filter(e => e.sourceSkillId === "1037").length, level === 150 ? 2 : 0);
  }
  const { deck } = resolve(shard, 2, titan, true);
  assert.equal(rates(deck).uncappedWeaponSkillDoubleAttackRatePercent, 79.2);
  assert.equal(rates(deck).weaponSkillDoubleAttackRatePercent, 75);
});

test("Unknown Primacy II DA values warn without dropping the known ATK", () => {
  const { deck, issues } = resolve(shard, 1, undefined, false, 100, 9);
  assert.ok(issues.some(i => i.code === "weapon-skill-level-unresolved" && i.message.includes("1031")));
  assert.equal(attack(deck).totalEffectiveNormalAttackPercent, 15);
  assert.equal(rates(deck).weaponSkillDoubleAttackRatePercent, 0);
  assert.equal(deck.effectiveWeaponSkillEffects!.some(e => e.sourceSkillId === "1037"), false);
});
