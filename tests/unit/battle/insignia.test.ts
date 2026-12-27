import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBattleTurnRequest } from "../../../apps/web/battle/battleTurnClient.js";
import { applyGeneratedTurn, createInitialBattleState } from "../../../packages/battle/battleState.js";
import { calculateBattleTurn, resolveTurnEndHpDamage } from "../../../packages/battle/battleTurn.ts";
import { characterWeaponActor } from "../../../packages/calculator/character/characterNormalAttack.ts";
import { calculateNormalAttackPower } from "../../../packages/calculator/damage/normal/normalAttackPowerCalculator.ts";
import { calculateNormalAttackFromRequest } from "../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { resolveCalculatorDeckConfig } from "../../../packages/calculator/deck/calculatorDeckResolver.ts";
import type { CalculatorDeckConfig } from "../../../packages/calculator/types/types.ts";

const harp = "1040805100", fang = "1040116400", rebirth = "1040117700";
const prometheus = "1040410100", siwar = "1040620000", spoon = "1040123000", nagel = "1040619800";

function config(...ids: string[]): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { attackOverride: 10000, hpOverride: 1000 },
    weapons: ids.map((weaponId, i) => ({ weaponId, slot: i + 1, position: i ? "grid" : "main",
      level: 150, uncapLevel: 4, skillLevel: 15, attackOverride: 2000, hpOverride: 200 })),
    characters: [], summons: [],
  };
}

function addFront(input: CalculatorDeckConfig, ...elements: string[]) {
  input.characters = elements.map((elementCode, i) => ({ slot: i + 1, position: "front", elementCode,
    characterId: String(100 + i), attackOverride: 10000, hpOverride: 10000 }));
}

function calculate(deckConfig: CalculatorDeckConfig) {
  return calculateNormalAttackFromRequest({ schemaVersion: 1, deckConfig, enemy: { elementCode: "1", defense: 10 }, modifiers: {} });
}

for (const [weaponId, skillId, element, aura, stars] of [
  [prometheus, "770", "1", "2040094000", 4],
  [siwar, "770", "1", "2040094000", 4],
  [spoon, "1128", "6", "2040090000", 3],
  [nagel, "2519", "3", "2040084000", 3],
] as const) {
  test("normal Insignia " + weaponId + " boosts only ATK, from Lv1 through the registered uncap", () => {
    const input = config(weaponId);
    input.summons.push({ slot: 1, position: "main", summonId: aura, level: 250, uncapLevel: 6 });
    for (const [level, uncapLevel, skillLevel, base] of [
      [1, 0, 1, 6], [100, 3, 10, 15], [stars === 3 ? 100 : 150, stars, 15, stars === 3 ? 15 : 18],
    ]) {
      Object.assign(input.weapons[0], { level, uncapLevel, skillLevel });
      const { deck, issues } = resolveCalculatorDeckConfig(input);
      const effects = deck.effectiveWeaponSkillEffects!.filter(e => e.sourceSkillId === skillId);
      assert.equal(deck.protagonist.elementCode, element);
      assert.equal(effects.length, 2);
      const attack = effects.find(e => e.kind === "normal-attack-up")!;
      assert.equal(attack.baseAmountPercent, base);
      assert.equal(attack.effectiveAmountPercent, Number((base * 2.7).toFixed(2)));
      const damage = effects.find(e => e.kind === "turn-end-hp-damage")!;
      assert.equal(damage.effectiveAmountPercent, 5);
      assert.deepEqual(damage.appliedModifiers, []);
      assert.ok(!issues.some(i => i.code === "weapon-skill-partially-supported" && i.message.includes(skillId)));
    }
  });
}

test("770 combines both weapons with 494 only for the second position", () => {
  const input = config(prometheus, siwar, harp);
  addFront(input, "1", "1", "3");
  const { deck } = resolveCalculatorDeckConfig(input);
  const losses = resolveTurnEndHpDamage(deck, []);
  assert.deepEqual(losses.map(e => [e.slot, e.percent]), [[0, 10], [1, 15], [2, 10]]);
  assert.deepEqual(losses[1].skillIds, ["770", "494"]);
  assert.deepEqual(resolveTurnEndHpDamage(deck, [1]).map(e => e.slot), [0, 2]);
  const base = calculateNormalAttackPower(deck).totalEffectiveNormalAttackPercent;
  assert.equal(base, 18 + 18 + 18 + 14.5);
  assert.equal(calculateNormalAttackPower({ ...deck, protagonist: characterWeaponActor(deck.characters[0]) })
    .totalEffectiveNormalAttackPercent, base + 18);
});

test("2519 and 1947 add in separate attack frames but cause one rounded HP loss after shielding", () => {
  const input = config(fang, nagel);
  Object.assign(input.weapons[1], { level: 100, skillLevel: 10, uncapLevel: 3 });
  const { deck } = resolveCalculatorDeckConfig(input);
  const attack = calculateNormalAttackPower(deck);
  assert.equal(attack.totalEffectiveNormalAttackPercent, 12 + 15);
  assert.equal(attack.totalEffectiveMagnaAttackPercent, 18);
  const setup = { protagonistMaxHp: 10019, enemyMaxHp: 1e9, request: {
    schemaVersion: 1, deckConfig: input, enemy: { elementCode: "2", defense: 10 },
  } };
  const state = createInitialBattleState(setup);
  const turn = calculateBattleTurn(buildBattleTurnRequest(setup, state, "downside", { secondsPerTurn: 15, characters: {} }, undefined));
  const shield = { kind: "effect", actorPosition: 0, effect: "party-shield", value: 400, expiresOnTurn: 5 };
  const next = applyGeneratedTurn(state, turn, [shield]);
  assert.equal(next.party[0].hp, 10019 - 601);
  assert.equal(next.events[0].amount, 601);
  assert.match(next.events[0].actor, /創樹方陣・呪印III.*地裂の呪印/);
});

test("1128 hits a supported dark ally even with omitted element, never the back line", () => {
  const input = config(spoon, spoon);
  for (const w of input.weapons) Object.assign(w, { level: 100, skillLevel: 10, uncapLevel: 3 });
  input.characters = [
    { slot: 1, position: "front", characterId: "3040456000", level: 80, attackOverride: 20000, hpOverride: 1000 },
    { slot: 4, position: "back", characterId: "3040611000", elementCode: "6", level: 80 },
  ];
  const setup = { protagonistMaxHp: 10000, characterMaxHp: { 1: 20000 }, enemyMaxHp: 1e9, request: {
    schemaVersion: 1, deckConfig: input, enemy: { elementCode: "5", defense: 10 },
  } };
  const state = createInitialBattleState(setup);
  const turn = calculateBattleTurn(buildBattleTurnRequest(setup, state, "downside", { secondsPerTurn: 15, characters: {} }, undefined));
  const next = applyGeneratedTurn(state, turn, []);
  assert.deepEqual(next.party.map(p => p.hp), [9000, 18000]);
  assert.equal(next.events.length, 2);
  assert.deepEqual(resolveTurnEndHpDamage(resolveCalculatorDeckConfig(input).deck, [1]).map(e => e.slot), [0]);
});

test("only Siwar's third skill unlocks at Lv120, not its Insignia or another weapon's Enmity", () => {
  const input = config(siwar, "1040218700");
  input.weapons[1].level = 1;
  for (const level of [119, 120]) {
    input.weapons[0].level = level;
    const { deck } = resolveCalculatorDeckConfig(input);
    assert.deepEqual(resolveTurnEndHpDamage(deck, []).map(e => e.percent), [5]);
    assert.deepEqual(deck.effectiveWeaponSkillEffects!.filter(e => e.sourceSkillId === "118").map(e => e.sourceWeaponSlot),
      level === 119 ? [2] : [1, 2]);
  }
});

for (const [weaponId, skillId, kind, summonId] of [
  [harp, "494", "normal-attack-up", "2040094000"],
  [fang, "1947", "magna-attack-up", "2040027000"],
  [rebirth, "1947", "magna-attack-up", "2040027000"],
] as const) {
  test("Insignia " + weaponId + " only boosts ATK and uses the Big SLv curve", () => {
    const input = config(weaponId);
    input.summons.push({ slot: 1, position: "main", summonId, level: 250, uncapLevel: 6 });
    for (const [skillLevel, base] of [[1, 6], [10, 15], [11, 15.6], [15, 18]]) {
      input.weapons[0].skillLevel = skillLevel;
      const { deck, issues } = resolveCalculatorDeckConfig(input);
      const effects = deck.effectiveWeaponSkillEffects!.filter(e => e.sourceSkillId === skillId);
      const attack = effects.find(e => e.kind === kind)!;
      assert.equal(attack.baseAmountPercent, base);
      assert.equal(attack.effectiveAmountPercent, Number((base * 2.7).toFixed(2)));
      const damage = effects.find(e => e.kind === "turn-end-hp-damage")!;
      assert.equal(damage.effectiveAmountPercent, 5);
      assert.deepEqual(damage.appliedModifiers, []);
      assert.ok(!issues.some(issue => issue.message.includes("does not yet calculate") && issue.message.includes(skillId)));
    }
  });
}

test("494 targets the second party position, not the second fire ally or protagonist", () => {
  const input = config(harp);
  addFront(input, "1", "1", "1");
  input.characters.reverse();
  const { deck } = resolveCalculatorDeckConfig(input);
  assert.equal(calculateNormalAttackPower(deck).totalEffectiveNormalAttackPercent, 18);
  for (const ally of deck.characters) {
    const actor = { ...deck, protagonist: characterWeaponActor(ally) };
    assert.equal(calculateNormalAttackPower(actor).totalEffectiveNormalAttackPercent, ally.slot === 1 ? 36 : 18);
  }
  assert.deepEqual(resolveTurnEndHpDamage(deck, []).map(e => [e.slot, e.percent]), [[1, 5]]);
  assert.deepEqual(resolveTurnEndHpDamage(deck, [1]), []);
  const response = calculate(input);
  assert.deepEqual(response.positionWeaponEffects?.map(e => [e.target, e.effectiveAmountPercent]),
    [[{ characterSlot: 1 }, 5], [{ characterSlot: 1 }, 18]]);
  input.characters.find(c => c.slot === 1)!.elementCode = "2";
  assert.equal(calculate(input).positionWeaponEffects, undefined);
  assert.deepEqual(resolveTurnEndHpDamage(resolveCalculatorDeckConfig(input).deck, []), []);
});

test("494 works in grid from Lv1, but Zhuque's separate skill 25 starts at Lv120", () => {
  const input = config(fang, harp);
  addFront(input, "1");
  for (const [level, skillLevel, total] of [[1, 1, 6], [119, 10, 15], [120, 10, 30], [119, 15, 18], [120, 15, 36]]) {
    Object.assign(input.weapons[1], { level, skillLevel });
    const { deck } = resolveCalculatorDeckConfig(input);
    assert.equal(calculateNormalAttackPower({ ...deck, protagonist: characterWeaponActor(deck.characters[0]) }).totalEffectiveNormalAttackPercent, total);
    assert.equal(resolveTurnEndHpDamage(deck, []).find(e => e.slot === 1)?.percent, 5);
  }
});

test("duplicate Zhuque Lyrewings keeps only the earliest slot's skills", () => {
  const input = config(harp, harp);
  input.weapons[0].skillLevel = 10;
  input.weapons.reverse();
  addFront(input, "1");
  const { deck, issues } = resolveCalculatorDeckConfig(input);
  assert.equal(issues.filter(i => i.message.includes("朱雀翼弦は編成に1本")).length, 1);
  const ally = { ...deck, protagonist: characterWeaponActor(deck.characters[0]) };
  assert.equal(calculateNormalAttackPower(ally).totalEffectiveNormalAttackPercent, 30);
  assert.deepEqual(resolveTurnEndHpDamage(deck, []).map(e => e.percent), [5]);
});

test("1947 affects earth allies, stacks across base and rebirth, and stays separate from Majesty", () => {
  const input = config(harp, fang, rebirth);
  addFront(input, "3", "1", "3");
  const { deck } = resolveCalculatorDeckConfig(input);
  assert.equal(calculateNormalAttackPower(deck).totalEffectiveMagnaAttackPercent, 0);
  const earth = calculateNormalAttackPower({ ...deck, protagonist: characterWeaponActor(deck.characters[0]) });
  assert.equal(earth.totalEffectiveMagnaAttackPercent, 36);
  assert.equal(earth.totalEffectiveNormalAttackPercent, 24);
  assert.deepEqual(resolveTurnEndHpDamage(deck, []).map(e => [e.slot, e.percent]), [[1, 10], [3, 10]]);
});

test("1947 adds before rounding and consumes remaining barrier once on a completed turn", () => {
  const setup = { protagonistMaxHp: 10019, enemyMaxHp: 1e9, request: {
    schemaVersion: 1, deckConfig: config(fang, rebirth), enemy: { name: "ユーズド・木人", elementCode: "1", defense: 10 },
  } };
  const state = createInitialBattleState(setup);
  const turn = calculateBattleTurn(buildBattleTurnRequest(setup, state, "downside", { secondsPerTurn: 15, characters: {} }, undefined));
  const shield = { kind: "effect", actorPosition: 0, effect: "party-shield", value: 600, expiresOnTurn: 5 };
  const next = applyGeneratedTurn(state, turn, [shield], { enemyAttack: { damage: 200 } });
  assert.equal(next.party[0].hp, 10019 - (1001 - 400));
  assert.equal(next.party[0].shield.amount, 0);
  assert.equal(next.events.filter(e => e.actor === "創樹方陣・呪印III").length, 1);
  assert.equal(applyGeneratedTurn(state, { ...turn, advancesTurn: false }, []).party[0].hp, 10019);
});

test("unknown SLv leaves fixed Insignia damage active and never interpolates SLv16", () => {
  const input = config(fang, harp);
  addFront(input, "1");
  for (const w of input.weapons) delete w.uncapLevel;
  for (const level of [undefined, 16]) {
    for (const w of input.weapons) w.skillLevel = level;
    const { deck, issues } = resolveCalculatorDeckConfig(input);
    for (const id of ["494", "1947"]) {
      assert.ok(issues.some(i => i.code === "weapon-skill-level-unresolved" && i.message.includes(id)));
      assert.deepEqual(deck.effectiveWeaponSkillEffects!.filter(e => e.sourceSkillId === id).map(e => e.kind), ["turn-end-hp-damage"]);
    }
  }
});
