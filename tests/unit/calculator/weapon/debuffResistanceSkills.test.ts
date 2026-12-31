import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import { calculateProtagonistHp } from "../../../../packages/calculator/protagonist/protagonistHpCalculator.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";
import { calculateOtherWeaponSkills } from "../../../../packages/calculator/weapon/otherWeaponSkillCalculator.ts";
import { loadIncrementalWeaponCatalog } from "../../../../packages/calculator/weapon/weaponCatalog.ts";

const ukon = "1040300000";
const eon = "1040709300";
const zeus = "2040080000";
const luminiera = "2040047000";

function config(...ids: string[]): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    weapons: ids.map((weaponId, i) => ({ weaponId, slot: i + 1, position: i ? "grid" : "main",
      level: weaponId === eon ? 100 : 150, skillLevel: weaponId === eon ? 10 : 15,
      uncapLevel: weaponId === eon ? 3 : 4, attackOverride: 2000, hpOverride: 200 })),
    characters: [], summons: [],
  };
}

function resolve(input: CalculatorDeckConfig, summonId?: string) {
  const { deck, issues } = resolveCalculatorDeckConfig(summonId ? { ...input,
    summons: [{ slot: 1, position: "main", summonId, level: 250, uncapLevel: 6 }] } : input);
  return { issues, ...calculateOtherWeaponSkills(deck) };
}

test("457 requires a Lv120 main hand and only applies to the MC without Zeus boosts", () => {
  for (const level of [undefined, 119, 120, 150]) {
    const input = config(ukon, ukon);
    input.weapons[0].level = level;
    const { contributions, effectivePercent } = resolve(input, zeus).debuffResistance;
    const active = (level ?? 0) >= 120;
    assert.equal(effectivePercent, active ? 10 : 0);
    assert.deepEqual(contributions.map(e => [e.sourceSkillId, e.sourceWeaponSlot, e.protagonistOnly, e.appliedModifiers]),
      active ? [["457", 1, true, []]] : []);
  }
  assert.equal(resolve(config(eon, ukon)).debuffResistance.effectivePercent, 3);
});

test("457 at SLv1 grants the reported 5% once, independently of Zeus", () => {
  const input = config(ukon, ukon);
  input.weapons[0].skillLevel = 1;
  for (const summonId of [undefined, zeus]) {
    const result = resolve(input, summonId);
    assert.equal(result.debuffResistance.effectivePercent, 5);
    assert.equal(result.incomingDebuffSuccessRateAt100Percent, 95);
    assert.ok(!result.issues.some(i => i.code === "weapon-skill-level-unresolved" && i.message.includes("457")));
  }
  input.weapons[0].level = 119;
  assert.equal(resolve(input).debuffResistance.effectivePercent, 0);
});

test("457 reports unknown skill levels only while unlocked and equipped as the main hand", () => {
  for (const skillLevel of [undefined, 2, 10, 14]) {
    const input = config(ukon);
    input.weapons[0].skillLevel = skillLevel;
    const result = resolve(input);
    assert.equal(result.debuffResistance.contributions.length, 0);
    assert.ok(result.issues.some(i => i.code === "weapon-skill-level-unresolved" && i.message.includes("457")));
    input.weapons[0].level = 119;
    assert.ok(!resolve(input).issues.some(i => i.code === "weapon-skill-level-unresolved" && i.message.includes("457")));
  }
});

test("661 uses its own draft SLv1–10 table from acquisition, distinct from verified Omega Grace", () => {
  const { skills } = loadIncrementalWeaponCatalog();
  const effects = skills.get("661")!.effects;
  assert.deepEqual(effects.map(e => e.amountPercent), [1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.6, 2.8, 3]);
  assert.ok(effects.every((e, i) => e.elementCode === "5" && e.boostGroup === "normal" && !e.protagonistOnly
    && e.skillLevel === i + 1 && e.verificationStatus === "下書き"));
  assert.deepEqual(skills.get("2378")!.effects.filter(e => e.kind === "debuff-resistance-up")
    .map(e => [e.skillLevel, e.amountPercent, e.verificationStatus]), [[15, 4, "検証済み"]]);
  const input = config(eon);
  Object.assign(input.weapons[0], { level: 1, uncapLevel: 0, skillLevel: 1 });
  assert.equal(resolve(input).debuffResistance.effectivePercent, 1.2);
  Object.assign(input.weapons[0], { level: 100, uncapLevel: 3, skillLevel: 15 });
  assert.equal(resolve(input).debuffResistance.effectivePercent, 3);
  assert.equal(resolve(config("1040014300", eon), zeus).debuffResistance.effectivePercent, 0);
});

test("661 stacks copies and only matching normal auras, 457 stays separate", () => {
  assert.equal(resolve(config(eon, eon), luminiera).debuffResistance.effectivePercent, 6);
  assert.equal(resolve(config(eon), "2040090000").debuffResistance.effectivePercent, 3);
  assert.equal(resolve(config(eon, eon), zeus).debuffResistance.effectivePercent, 16.2);
  const deckConfig = config(ukon, eon, eon);
  deckConfig.summons = [{ slot: 1, position: "main", summonId: zeus, level: 250, uncapLevel: 6 }];
  deckConfig.characters = [{ slot: 1, position: "front", characterId: "3040456000", attackOverride: 10000, hpOverride: 1000 }];
  const input = { schemaVersion: 1 as const, deckConfig, supportSummon: { summonId: zeus },
    enemy: { elementCode: "6", defense: 10, maxHp: 1e9 }, modifiers: {} };
  const result = calculateNormalAttackFromRequest(input).result.otherWeaponSkills;
  assert.deepEqual(result.debuffResistance.contributions.map(e => e.effectiveAmountPercent), [10, 13.2, 13.2]);
  assert.equal(result.debuffResistance.effectivePercent, 36.4);
  assert.equal(result.incomingDebuffSuccessRateAt100Percent, 63.6);
  const ally = calculateNormalAttackFromRequest({ ...input, attacker: { characterSlot: 1 } }).result.otherWeaponSkills;
  assert.equal(ally.debuffResistance.effectivePercent, 0);
});

test("job completion resistance is added once outside the elemental weapon cap", () => {
  const input = config(eon, eon, eon, eon);
  input.protagonist.completedJobIds = ["160401", "160401"]; // スマヒヒト
  const result = resolve(input, zeus);
  assert.equal(result.debuffResistance.weaponPercent, 30);
  assert.equal(result.debuffResistance.jobCompletionPercent, 3);
  assert.equal(result.debuffResistance.uncappedPercent, 35.4);
  assert.equal(result.debuffResistance.effectivePercent, 33);
  assert.equal(result.incomingDebuffSuccessRateAt100Percent, 67);
});

test("elemental resistance caps at 30% after aura boosts, preserving raw values and MC passives", () => {
  for (const [count, raw] of [[3, 24.3], [4, 32.4]]) {
    const result = resolve(config(...Array<string>(count).fill(eon)), zeus);
    assert.equal(result.debuffResistance.uncappedPercent, raw);
    assert.equal(result.debuffResistance.capPercent, 30);
    assert.equal(result.debuffResistance.effectivePercent, Math.min(30, raw));
  }
  assert.equal(resolve(config(...Array<string>(10).fill(eon))).debuffResistance.effectivePercent, 30);
  const mixed = resolve(config(ukon, ...Array<string>(4).fill(eon)), zeus);
  assert.equal(mixed.debuffResistance.uncappedPercent, 42.4);
  assert.equal(mixed.debuffResistance.effectivePercent, 40);
  assert.equal(mixed.incomingDebuffSuccessRateAt100Percent, 60);
  const grace = resolve(config(...Array<string>(3).fill("1040026100")), "2040034000");
  assert.equal(grace.debuffResistance.uncappedPercent, 32.4);
  assert.equal(grace.debuffResistance.effectivePercent, 30);
});

const { skills: graceSkills, weapons: catalog } = loadIncrementalWeaponCatalog();
const ark = "1040112500";
const viola = "1040422500";
const sunset = "1040419300";

for (const [id, element, primal, weapons, amounts] of [
  ["1177", "1", "2040094000", ["1040218800", "1040816400"], [2.3, 5, 6.5]],
  ["1178", "2", "2040100000", ["1040111400", "1040422100"], [2.3, 5, 6.5]],
  ["1179", "3", "2040084000", ["1040426000", "1040614900", "1040817100"], [2.3, 5, 6.5]],
  ["1180", "4", "2040098000", ["1040813500", "1040818400"], [2.3, 5, 6.5]],
  ["1181", "5", zeus, [sunset, "1040816900"], [2.3, 5, 6.5]],
  ["1182", "6", "2040090000", ["1040121000", "1040220100", "1040423600"], [2.3, 5, 6.5]],
  ["1429", "2", "2040100000", ["1040811700"], [1.2, 3, 4]],
  ["1432", "5", zeus, [ark, viola], [1.2, 3, 4]],
  ["1433", "6", "2040090000", ["1040316200"], [1.2, 3, 4]],
] as const) {
  test("Grace " + id + " applies the normal resistance table to its matching weapons", () => {
    const rows = graceSkills.get(id)!.effects.filter(e => e.kind === "debuff-resistance-up");
    assert.deepEqual(rows.filter(e => [1, 10, 15].includes(e.skillLevel!)).map(e => e.amountPercent), amounts);
    assert.ok(rows.every(e => e.elementCode === element && e.boostGroup === "normal" &&
      !e.mainWeaponOnly && !e.protagonistOnly && e.verificationStatus === "下書き"));
    const input = config(...weapons);
    for (const weapon of input.weapons) {
      const uncapLevel = catalog.get(weapon.weaponId)!.uncaps!.maximum;
      Object.assign(weapon, { level: uncapLevel === 4 ? 150 : 100, uncapLevel, skillLevel: 15 });
    }
    const { debuffResistance, issues } = resolve(input, primal);
    assert.deepEqual(debuffResistance.contributions.map(e => [e.sourceWeaponId, e.effectiveAmountPercent]),
      input.weapons.map(w => [w.weaponId, amounts[w.uncapLevel === 4 ? 2 : 1] * 27 / 10]));
    assert.ok(!issues.some(i => i.code === "weapon-skill-partially-supported" && i.message.includes(id)));
    for (const weapon of input.weapons) Object.assign(weapon, { level: 1, uncapLevel: 0, skillLevel: 1 });
    assert.deepEqual(resolve(input).debuffResistance.contributions.map(e => e.sourceWeaponId), weapons.filter(w => w !== ark));
  });
}

test("1432 gates both Grace effects on Ivory Ark without locking Nastro Viola", () => {
  const input = config(ark, viola);
  Object.assign(input.weapons[1], { level: 100, uncapLevel: 3, skillLevel: 10 });
  for (const level of [undefined, 149, 150]) {
    input.weapons[0].level = level;
    const { deck } = resolveCalculatorDeckConfig(input);
    const ids = level === 150 ? [ark, viola] : [viola];
    assert.deepEqual(calculateProtagonistHp(deck)!.appliedWeaponSkillEffects
      .filter(e => e.sourceSkillId === "1432").map(e => e.sourceWeaponId), ids);
    assert.deepEqual(calculateOtherWeaponSkills(deck).debuffResistance.contributions.map(e => e.sourceWeaponId), ids);
  }
});

test("Grace shares the 30% cap with duplicate copies, Refuge and Omega Grace after their own boosts", () => {
  const copies = config(...Array<string>(6).fill(sunset));
  for (const weapon of copies.weapons) weapon.skillLevel = 10;
  assert.equal(resolve(copies).debuffResistance.effectivePercent, 30);
  const mixed = config(ark, sunset, eon);
  assert.equal(resolve(mixed, luminiera).debuffResistance.effectivePercent, 13.5);
  const boosted = resolve(mixed, zeus);
  assert.equal(boosted.debuffResistance.uncappedPercent, 36.45);
  assert.equal(boosted.debuffResistance.effectivePercent, 30);
  assert.equal(boosted.incomingDebuffSuccessRateAt100Percent, 70);
  const fire = config("1040816400", "1040026100", "1040026100", "1040026100");
  Object.assign(fire.weapons[0], { level: 100, uncapLevel: 3, skillLevel: 10 });
  const omega = resolve(fire, "2040034000").debuffResistance;
  assert.equal(omega.uncappedPercent, 37.4);
  assert.equal(omega.effectivePercent, 30);
});

test("Grace follows the ally element and uses the intermediate SLv estimates", () => {
  const deckConfig = config(ark, sunset, "1040316200");
  deckConfig.weapons[0].skillLevel = 11;
  deckConfig.weapons[1].skillLevel = 5;
  deckConfig.characters = [{ slot: 1, position: "front", characterId: "3040456000", attackOverride: 10000, hpOverride: 1000 }];
  const input = { schemaVersion: 1 as const, deckConfig, enemy: { elementCode: "6", defense: 10 }, modifiers: {} };
  const mc = calculateNormalAttackFromRequest(input).result.otherWeaponSkills;
  assert.deepEqual(mc.debuffResistance.contributions.map(e => e.effectiveAmountPercent), [3.2, 3.5]);
  const ally = calculateNormalAttackFromRequest({ ...input, attacker: { characterSlot: 1 } }).result.otherWeaponSkills;
  assert.deepEqual(ally.debuffResistance.contributions.map(e => e.sourceSkillId), ["1433"]);
  assert.equal(ally.debuffResistance.effectivePercent, 4);
});
