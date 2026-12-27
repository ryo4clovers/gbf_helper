import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { calculateNormalAttackPower } from "../../../../packages/calculator/damage/normal/normalAttackPowerCalculator.ts";
import { calculateProtagonistHp } from "../../../../packages/calculator/protagonist/protagonistHpCalculator.ts";
import { resolveBattleSupportSummon, loadIncrementalSummonCatalog } from "../../../../packages/calculator/summon/summonCatalog.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";
import { calculateOtherWeaponSkills } from "../../../../packages/calculator/weapon/otherWeaponSkillCalculator.ts";
import { resolveEffectiveWeaponSkillEffects } from "../../../../packages/calculator/weapon/weaponEffectResolver.ts";

const auras = {
  "2": ["2040028000", "2040100000"],
  "3": ["2040027000", "2040084000"],
  "4": ["2040020000", "2040098000"],
  "5": ["2040047000", "2040080000"],
  "6": ["2040046000", "2040090000"],
} as const;

function config(...ids: string[]): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    weapons: ids.map((weaponId, index) => ({ weaponId, slot: index + 1, position: index ? "grid" : "main",
      level: 150, uncapLevel: 4, skillLevel: 15, attackOverride: 2000, hpOverride: 200 })),
    characters: [], summons: [],
  };
}
const summons = loadIncrementalSummonCatalog();
function support(masterId: string) {
  return resolveBattleSupportSummon({ schemaVersion: 1, enemies: [], supportSummon: { masterId } }, summons)!;
}

const crit = "critical-rate-up", da = "double-attack-rate-up", ta = "triple-attack-rate-up";
const atk = "magna-attack-up", hp = "magna-hp-up", heal = "healing-cap-up";
const dodge = "dodge-counter-rate-up", counter = "dodge-counter-damage-up";
const bow = "1040708400", saber = "1040916200", rebuilt = "1040422300", gaze = "1040508900";

// Weapon / skill pairs are not one-to-one: both Saber skills and both sources of 947 matter.
for (const [id, weaponId, element, base] of [
  ["293", "1040205100", "2", { [crit]: 10 }],
  ["931", "1040708300", "2", { [atk]: 14.5, [ta]: 2 }],
  ["934", "1040309300", "3", { [crit]: 10 }],
  ["936", "1040909000", "4", { [hp]: 14, [da]: 5 }],
  ["939", "1040808300", "4", { [crit]: 10 }],
  ["942", "1040110400", "5", { [atk]: 12, [crit]: 3 }],
  ["945", bow, "5", { [crit]: 6.5, [dodge]: 3, [counter]: 23.5 }],
  ["947", rebuilt, "6", { [da]: 5, [crit]: 6.5 }],
  ["947", gaze, "6", { [da]: 5, [crit]: 6.5 }],
  ["1225", "1040020600", "3", { [da]: 7, [ta]: 7 }],
  ["1571", "1040614100", "2", { [atk]: 12, [crit]: 3 }],
  ["1574", "1040418000", "4", { [da]: 5, [crit]: 6.5 }],
  ["1575", "1040215200", "5", { [crit]: 10 }],
  ["2309", saber, "5", { [atk]: 18, [ta]: 4.2 }],
  ["2315", saber, "5", { [da]: 3.5, [ta]: 3.5 }],
  ["2389", "1040119500", "6", { [crit]: 6.5, [heal]: 10 }],
  ["2409", "1040916300", "6", { [crit]: 3 }],
  ["2430", "1040318100", "2", { [ta]: 2, [crit]: 3 }],
  ["2436", "1040916500", "2", { [hp]: 17, [ta]: 2.9 }],
  ["2455", "1040816500", "3", { [ta]: 2.9, [heal]: 10 }],
  ["2461", "1040619000", "3", { [da]: 3.5, [crit]: 3 }],
] as const) {
  test("Omega " + id + " on " + weaponId + " scales each SLv15 effect exactly once per matching aura", () => {
    const [magna, primal] = auras[element];
    const input = config(weaponId);
    input.summons = [{ slot: 1, position: "main", summonId: magna, level: 250, uncapLevel: 6 }];
    const { deck, issues } = resolveCalculatorDeckConfig(input);
    const partial = issues.filter(i => i.code === "weapon-skill-partially-supported" && i.message.includes(id));
    assert.equal(partial.length, 0);
    assert.ok(!issues.some(i => i.message.includes("方陣スキル加護")));
    for (const [main, friend, boosts] of [
      [false, undefined, 0], [true, undefined, 1], [false, magna, 1], [true, magna, 2],
      [false, primal, 0], [false, "2040034000", 0],
    ] as const) {
      const { effects } = resolveEffectiveWeaponSkillEffects(deck.weapons, main ? deck.summons : [],
        friend ? support(friend) : undefined);
      const target = effects.filter(e => e.sourceSkillId === id);
      assert.equal(target.length, Object.keys(base).length);
      for (const [kind, amount] of Object.entries(base)) {
        const effect = target.find(e => e.kind === kind)!;
        assert.equal(effect.elementCode, element);
        const count = kind === dodge ? 0 : boosts;
        assert.equal(effect.appliedModifiers.length, count);
        assert.equal(effect.effectiveAmountPercent, Number((amount * (1 + count * 1.7)).toFixed(6)));
      }
    }
  });
}

test("Lv120 gate covers all effects of 945 and rebuilt 947, leaving Abyss Gaze active", () => {
  for (const level of [undefined, 119, 120]) {
    const input = config(bow, rebuilt, gaze);
    for (const weapon of input.weapons) weapon.level = level;
    const { deck } = resolveCalculatorDeckConfig(input);
    const rows = deck.effectiveWeaponSkillEffects!;
    assert.equal(rows.filter(e => e.sourceSkillId === "945").length, level === 120 ? 3 : 0);
    assert.equal(rows.filter(e => e.sourceSkillId === "947" && e.sourceWeaponId === rebuilt).length, level === 120 ? 2 : 0);
    assert.equal(rows.filter(e => e.sourceSkillId === "947" && e.sourceWeaponId === gaze).length, 2);
  }
});

test("Resolve separates fixed dodge, boosted counter damage and missing SLv rows", () => {
  const input = config(...Array<string>(7).fill(bow));
  const result = calculateOtherWeaponSkills(resolveCalculatorDeckConfig(input, support(auras["5"][0])).deck);
  assert.equal(result.dodgeCounter!.chance.uncappedPercent, 21);
  assert.equal(result.dodgeCounter!.chance.effectivePercent, 20);
  assert.equal(result.dodgeCounter!.damageUp.effectivePercent, 444.15);
  const single = config(bow);
  for (const [level, damage] of [[1, 3.2], [10, 16], [15, 23.5]]) {
    single.weapons[0].skillLevel = level;
    const { deck } = resolveCalculatorDeckConfig(single);
    const counterStats = calculateOtherWeaponSkills(deck).dodgeCounter!;
    assert.equal(counterStats.chance.effectivePercent, 3);
    assert.equal(counterStats.damageUp.effectivePercent, damage);
  }
  single.weapons[0].skillLevel = 12;
  const { deck, issues } = resolveCalculatorDeckConfig(single);
  assert.ok(issues.some(i => i.code === "weapon-skill-level-unresolved" && i.message.includes("945")));
  const rates = calculateOtherWeaponSkills(deck).dodgeCounter!;
  assert.equal(rates.chance.effectivePercent, 3);
  assert.deepEqual(rates.damageUp.contributions, []);
  assert.equal(deck.effectiveWeaponSkillEffects!.find(e => e.sourceSkillId === "945" && e.kind === crit)!.effectiveAmountPercent, 5.6);
});

test("SLv10 uses the small Restraint and Spearhead tables, not medium DA or Trium TA", () => {
  const input = config("1040619000", "1040318100", "1040020600");
  for (const w of input.weapons) w.skillLevel = 10;
  const { deck } = resolveCalculatorDeckConfig(input);
  const rates = deck.effectiveWeaponSkillEffects!.filter(e => e.kind === da || e.kind === ta);
  assert.deepEqual(rates.map(e => [e.sourceSkillId, e.kind, e.effectiveAmountPercent]),
    [["2461", da, 2.2], ["2430", ta, 1.35], ["1225", da, 5], ["1225", ta, 5]]);
});

test("Fandango III and Trium stack on Saber in attack and multiattack outputs", () => {
  const deckConfig = config(saber);
  const summonId = auras["5"][0];
  deckConfig.summons = [{ slot: 1, position: "main", summonId, level: 250, uncapLevel: 6 }];
  assert.equal(calculateNormalAttackPower(resolveCalculatorDeckConfig(deckConfig).deck).totalEffectiveMagnaAttackPercent, 48.6);
  const { result } = calculateNormalAttackFromRequest({ schemaVersion: 1, deckConfig, supportSummon: { summonId },
    enemy: { elementCode: "6", defense: 10 }, modifiers: {} });
  assert.equal(result.multiattackRates!.weaponSkillDoubleAttackRatePercent, 15.4);
  assert.equal(result.multiattackRates!.weaponSkillTripleAttackRatePercent, 33.88);
});

test("Encouragement HP and Sapience healing use the matching element and existing frames", () => {
  const { deck } = resolveCalculatorDeckConfig(config("1040916500", "1040816500"), support(auras["2"][0]));
  assert.equal(calculateProtagonistHp(deck)!.weaponSkillHpPercent, 45.9);
  assert.equal(calculateOtherWeaponSkills(deck).healingCap.effectivePercent, 27);
  const earth = resolveCalculatorDeckConfig(config("1040816500", "1040916500"), support(auras["3"][0])).deck;
  assert.equal(calculateOtherWeaponSkills(earth).healingCap.effectivePercent, 27);
});
