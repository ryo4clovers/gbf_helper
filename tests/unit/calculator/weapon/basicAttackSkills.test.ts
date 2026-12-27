import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { convertDeckResponseToCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckConfig.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";
import { loadIncrementalWeaponCatalog } from "../../../../packages/calculator/weapon/weaponCatalog.ts";
import { calculateProtagonistMultiattackRates } from "../../../../packages/calculator/damage/normal/multiattackRateCalculator.ts";
import { calculateWeaponOverskills } from "../../../../packages/calculator/weapon/weaponOverskills.ts";
import { calculateNormalAttackPower as attack } from "../../../../packages/calculator/damage/normal/normalAttackPowerCalculator.ts";
import { calculateBattleHp } from "../../../../packages/calculator/damage/common/battleHpCalculator.ts";
import { calculateProtagonistHp } from "../../../../packages/calculator/protagonist/protagonistHpCalculator.ts";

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

const catalog = loadIncrementalWeaponCatalog();

for (const [ids, kind, amounts, group] of [
  [["41", "64", "92", "114", "937"], "magna-attack-up", [3, 12, 14.5, 16], "magna"],
  [["43", "66", "71", "94", "926", "930"], "magna-attack-up", [6, 15, 18, 20], "magna"],
  [["306", "1573"], "magna-attack-up", [1, 10, 12, 12.5], "magna"],
  [["948"], "magna-attack-up", [3, 12, 14.5, 15.5], "magna"],
  [["1254", "1255", "1256", "1257"], "normal-attack-up", [3, 12, 14.5, 16], "normal"],
  [["1472", "1473", "1474", "1475", "1476", "1477"], "ex-attack-up", [12, 25, 33, 37], undefined],
  [["539", "1586"], "ex-attack-up", [6, 15], undefined],
  [["1760"], "ex-attack-up", [3, 12, 14.5], undefined],
  [["2801"], "evil-attack-up", [9.6, 20.4, 24], "evil"],
] as const) {
  for (const id of ids) test(id + " uses the matching attack frame, aura family and SLv", () => {
    const skill = catalog.skills.get(id)!;
    for (const [i, expected] of amounts.entries()) {
      const rows = skill.effects.filter(e => e.skillLevel === [1, 10, 15, 20][i]);
      const effects = rows.filter(e => e.kind === kind);
      assert.equal(effects.length, 1);
      assert.equal(effects[0].boostGroup, group);
      assert.equal(effects[0].amountPercent, expected);
      if (skill.name.includes("神威")) {
        const hp = rows.find(e => e.kind.endsWith("-hp-up"))!;
        assert.equal(hp.amountPercent, expected);
        assert.equal(hp.boostGroup, group);
      }
    }
  });
}

test("Magna II adds across slots and III, multiplies normal, and does not accept Optimus", () => {
  const gun = weapon("1040502600", 20, 200);
  const grid = config(gun, gun, weapon("1040600500", 20, 200), weapon("1040604300"));
  for (const [aura, expected] of [[undefined, 52], ["2040020000", 140.4], ["2040034000", 52]] as const) {
    const result = attack(resolve(grid, aura));
    assert.equal(result.totalEffectiveMagnaAttackPercent, expected);
    assert.equal(result.magnaAttackContributions.length, 3);
    assert.equal(result.totalEffectiveNormalAttackPercent, 0);
  }
  const dark = attack(resolve(config(weapon("1040604300", 20, 200)), "2040046000"));
  assert.equal(dark.totalEffectiveMagnaAttackPercent, 43.2);
  const fire = resolve(config(weapon("1040210400"), weapon("1040015000"), weapon("1040401500")));
  assert.equal(attack(fire).totalEffectiveMagnaAttackPercent, 47);
  assert.equal(attack(fire).totalEffectiveNormalAttackPercent, 0);
});

test("Chevalier Sword's Majesty remains active below the Lv120 normal skill threshold", () => {
  for (const level of [119, 120]) {
    const deck = resolve(config(weapon("1040007200", 10, level)), "2040047000");
    const result = attack(deck);
    assert.equal(result.totalEffectiveMagnaAttackPercent, 27);
    assert.equal(calculateProtagonistHp(deck)?.weaponSkillHpPercent, 27);
    assert.equal(result.totalEffectiveNormalAttackPercent, level === 119 ? 0 : 10);
    assert.equal(result.magnaSkillAdjustedAttack, level === 119 ? 12700 : 13970);
  }
});

test("specialty checks both job proficiencies and uses the ally's own traits", () => {
  for (const [id, code] of [["1040609800", "7"], ["1040414100", "5"]]) {
    const deck = resolve(config(weapon(id)));
    deck.protagonist.job!.weaponKindCodes = ["1"];
    assert.equal(attack(deck).totalEffectiveMagnaAttackPercent, 0);
    deck.protagonist.job!.weaponKindCodes.push(code);
    assert.equal(attack(deck).totalEffectiveMagnaAttackPercent, 18);
    deck.protagonist.allyTraits = { weaponKinds: ["1"], isPrimal: true };
    assert.equal(attack(deck).totalEffectiveMagnaAttackPercent, 0);
    deck.protagonist.allyTraits.weaponKinds.push(code);
    assert.equal(attack(deck).totalEffectiveMagnaAttackPercent, 18);
  }
});

test("Essence applies to MC and primals only, with separate Normal and Omega boosts", () => {
  const deck = resolve(config(weapon("1040909000"), weapon("1040216500")), "2040020000");
  for (const primal of [undefined, false, true]) {
    deck.protagonist.allyTraits = primal === undefined ? undefined : { weaponKinds: [], isPrimal: primal };
    const result = attack(deck);
    assert.equal(result.totalEffectiveMagnaAttackPercent, primal === false ? 0 : 39.15);
    assert.equal(result.contributions.some(e => e.sourceSkillId === "1257"), primal !== false);
  }
});

test("EX unlocks, stacking and unsupported intermediate Sovereign levels", () => {
  for (const [id, threshold, expected] of [["1040606200", 100, 15], ["1040115100", 120, 12]] as const) {
    for (const level of [threshold - 1, threshold]) {
      const result = attack(resolve(config(weapon(id, 10, level)), "2040034000"));
      assert.equal(result.totalEffectiveExAttackPercent, level < threshold ? 0 : expected);
    }
  }
  const deck = resolve(config(weapon("1040311800", 20, 200), weapon("1040606200", 10, 100)), "2040034000");
  assert.equal(attack(deck).totalEffectiveExAttackPercent, 52);
  assert.ok(resolveCalculatorDeckConfig(config(weapon("1040311800", 11))).issues.some(i =>
    i.code === "weapon-skill-level-unresolved" && i.message.includes("1472")));
});

test("Friday activation uses Japan time and is independent of the server timezone", () => {
  for (const [battleAt, expected] of [
    ["2026-12-25T05:59:59Z", 0], ["2026-12-25T06:00:00Z", 15],
    ["2026-12-25T23:59:59+09:00", 15], ["2026-12-26T00:00:00+09:00", 0],
    ["2026-12-24T15:00:00+09:00", 0],
  ] as const) {
    const deck = resolve({ ...config(weapon("1040218200", 10, 100)), battleAt });
    assert.equal(attack(deck).totalEffectiveExAttackPercent, expected);
    assert.equal(attack(deck).totalEffectiveNormalAttackPercent, 15);
  }
});

const spear = weapon("1040220800");
test("Belmervolk scales each Majesty component once per weapon, capped at 20 total exorcism levels", () => {
  for (const [uncapLevel, base] of [40, 40, 40, 80, 100, 120].entries()) {
    for (const copies of [1, 4, 5]) {
      const input = config(...Array(copies).fill(spear));
      for (const w of input.weapons) { w.exorcisionLevel = 5; w.uncapLevel = 4; }
      input.summons = [{ slot: 1, position: "main", summonId: "2040446000", uncapLevel }];
      const deck = resolve(input);
      const expected = Number((24 * copies * (1 + base * (1 + Math.min(20, copies * 5) / 40) / 100)).toFixed(6));
      assert.equal(attack(deck).totalEffectiveEvilAttackPercent, expected);
      assert.equal(calculateProtagonistHp(deck)?.weaponSkillHpPercent, expected);
    }
  }
});

for (const calculationModel of ["article-2026-07", "defense-first-provisional"]) {
  test(calculationModel + " keeps K, EX and Magna attack multiplicative", () => {
    const deckConfig = config(spear, weapon("1040401500"), weapon("1040311800"));
    deckConfig.summons = [{ slot: 1, position: "main", summonId: "2040034000", level: 250, uncapLevel: 6 }];
    const { result } = calculateNormalAttackFromRequest({ schemaVersion: 1, calculationModel, deckConfig,
      enemy: { elementCode: "4", defense: 10, maxHp: 1e9 }, modifiers: {} });
    const stage = result.baseDamage.stages.find(s => s.stage === "evil-weapon-skill")!;
    assert.equal(stage.totalPercent, 24);
    assert.equal(stage.rawOutputDamage, stage.inputDamage * 1.24);
    assert.equal(result.attackPower.totalEffectiveMagnaAttackPercent, 48.6);
    assert.equal(result.attackPower.totalEffectiveExAttackPercent, 33);
  });
}

test("Lv120 specialty TA uses the acting ally or job, including overskill calculations", () => {
  for (const [id, code, skill] of [["1040311400", "4", "1362"], ["1040019400", "1", "1409"]]) {
    const input = config(weapon("1040502600"), weapon(id, 15, 119));
    const warning = () => resolveCalculatorDeckConfig(input).issues.some(i =>
      i.code === "weapon-skill-partially-supported" && i.message.includes(skill));
    assert.equal(warning(), false);
    assert.ok(!resolve(input).effectiveWeaponSkillEffects!.some(e => e.sourceSkillId === skill));
    input.weapons[1].level = 120;
    assert.equal(warning(), false);
    const deck = resolve(input);
    deck.protagonist.job!.weaponKindCodes = [code];
    const bonus = () => attack(deck).contributions.find(e => e.sourceSkillId === skill)?.effectiveAmountPercent;
    assert.equal(bonus(), 10);
    const ta = () => calculateProtagonistMultiattackRates(deck).weaponSkillTripleAttackRatePercent;
    assert.equal(ta(), 5);
    deck.protagonist.allyTraits = { weaponKinds: ["8"], isPrimal: false };
    assert.equal(ta(), 0);
    assert.equal(bonus(), undefined);
    const effect = deck.effectiveWeaponSkillEffects!.find(e => e.sourceSkillId === skill)!;
    deck.effectiveWeaponSkillEffects!.push({ ...effect, target: undefined, effectiveAmountPercent: 75 });
    assert.equal(calculateWeaponOverskills(deck).addedHitRatePercent, 0);
    deck.protagonist.allyTraits.weaponKinds.push(code);
    assert.equal(bonus(), 10);
    assert.equal(calculateWeaponOverskills(deck).addedHitRatePercent, 3);
    assert.equal(ta(), 75);
  }
});

function marksman(level = 150, skillLevel = 1) {
  const input = config(weapon("1040709400", skillLevel, level));
  input.protagonist.jobId = "170101";
  input.protagonist.hpOverride = 2782;
  return input;
}

test("Iridescent Bow reproduces the observed SLv1 main-hand attack and HP on Marksman", () => {
  const deck = resolve(marksman());
  const result = attack(deck);
  assert.equal(result.totalEffectiveNormalAttackPercent, 15);
  assert.equal(result.totalEffectiveExAttackPercent, 0);
  assert.equal(result.totalEffectiveMagnaAttackPercent, 0);
  assert.equal(result.contributions[0].sourceSkillId, "1369");
  assert.equal(calculateProtagonistHp(deck)?.weaponSkillHpPercent, 7);
  assert.equal(calculateProtagonistHp(deck)?.hp, 2977);
});

test("Iridescent Bow gates both effects by level, main-hand position and bow specialty", () => {
  const sub = config(weapon("1040703400"), weapon("1040709400", 1, 150));
  sub.protagonist.jobId = "170101";
  const missing = marksman();
  delete missing.weapons[0].level;
  for (const input of [missing, marksman(119), sub, marksman(120)]) {
    const deck = resolve(input);
    const expected = input.weapons[0].level === 120;
    assert.equal(attack(deck).contributions.some(e => e.sourceSkillId === "1369"), expected);
    assert.equal(calculateProtagonistHp(deck)?.appliedWeaponSkillEffects.some(e => e.sourceSkillId === "1369"), expected);
  }
  const deck = resolve(marksman());
  deck.protagonist.job!.weaponKindCodes = ["6"];
  assert.equal(attack(deck).totalEffectiveNormalAttackPercent, 0);
  assert.equal(calculateProtagonistHp(deck)?.weaponSkillHpPercent, 0);
  const unknown = resolveCalculatorDeckConfig(marksman(150, 15));
  assert.ok(unknown.issues.some(i => i.code === "weapon-skill-level-unresolved" && i.message.includes("1369")));
  assert.ok(!unknown.deck.effectiveWeaponSkillEffects!.some(e => e.sourceSkillId === "1369"));
});

test("Iridescent Bow HP applies per ally across elements and independently of the job", () => {
  const input = marksman();
  input.characters = ["3040456000", "3040611000"].map((characterId, index) => ({
    characterId, slot: index + 1, position: "front", level: 80, hpOverride: 1000, attackOverride: 10000, elementCode: "6",
  }));
  const deck = resolve(input);
  const hp = calculateBattleHp(deck);
  assert.deepEqual(hp.characters.map(c => c.result?.weaponSkillHpPercent), [7, 0]);
  for (const [slot, expected] of [[1, 15], [2, 0]]) {
    const { result } = calculateNormalAttackFromRequest({ schemaVersion: 1, deckConfig: input,
      attacker: { characterSlot: slot }, enemy: { elementCode: "5", defense: 10, maxHp: 1e9 }, modifiers: {} });
    assert.equal(result.attackPower.contributions.find(e => e.sourceSkillId === "1369")?.effectiveAmountPercent ?? 0, expected);
  }
});

test("K uses both auras, no sub aura, defaults exorcism to one and rejects out-of-range levels", () => {
  const input = config(spear);
  input.summons = [{ slot: 1, position: "main", summonId: "2040446000", level: 150, uncapLevel: 4 }];
  const resolution = resolveCalculatorDeckConfig(input);
  assert.ok(resolution.issues.some(i => i.code === "exorcism-level-assumed"));
  assert.equal(attack(resolution.deck).totalEffectiveEvilAttackPercent, 48.6);
  const { result } = calculateNormalAttackFromRequest({ schemaVersion: 1, deckConfig: input,
    supportSummon: { summonId: "2040446000" },
    enemy: { elementCode: "4", defense: 10, maxHp: 1e9 }, modifiers: {} });
  assert.equal(result.attackPower.totalEffectiveEvilAttackPercent, 73.2);
  assert.equal(result.protagonistHp?.weaponSkillHpPercent, 73.2);
  input.summons[0].position = "sub";
  assert.equal(attack(resolve(input)).totalEffectiveEvilAttackPercent, 24);
  input.weapons[0].exorcisionLevel = 6;
  assert.throws(() => resolve(input));
});

test("deck import keeps only the official exorcision level from odiant weapon data", () => {
  const input = convertDeckResponseToCalculatorDeckConfig({ deck: { npc: {}, pc: {
    param: {}, summons: {}, sub_summons: {}, weapons: {
      1: { master: { id: "1040220800" }, param: { id: "private", evolution: 4, skill_level: 15,
        odiant: { is_odiant_weapon: true, exorcision_level: "4", reduction_effect_value: 2.4 } } },
    },
  } } });
  assert.equal(input.weapons[0].exorcisionLevel, 4);
  assert.ok(!JSON.stringify(input).includes("reduction_effect_value"));
});
