import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBattleTurnRequest } from "../../../apps/web/battle/battleTurnClient.js";
import { createInitialBattleState, applyGeneratedTurn } from "../../../packages/battle/battleState.js";
import { calculateBattleTurn, resolveTurnEndHpDamage } from "../../../packages/battle/battleTurn.ts";
import { weaponCoverage } from "../../../packages/calculator/catalog/catalogCoverage.ts";
import { loadIncrementalWeaponCatalog } from "../../../packages/calculator/weapon/weaponCatalog.ts";
import { resolveWeaponDamageReductions } from "../../../packages/calculator/damage/common/incomingDamageCalculator.ts";
import { calculateNormalAttackPower } from "../../../packages/calculator/damage/normal/normalAttackPowerCalculator.ts";
import { resolveCalculatorDeckConfig } from "../../../packages/calculator/deck/calculatorDeckResolver.ts";
import type { CalculatorDeckConfig } from "../../../packages/calculator/types/types.ts";

const harp = "1040813300";
function config(...ids: string[]): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { attackOverride: 10000, hpOverride: 1000 },
    weapons: ids.map((weaponId, index) => ({
      weaponId, position: index === 0 ? "main" : "grid", slot: index + 1,
      level: 200, uncapLevel: 5, skillLevel: 20, attackOverride: 2000, hpOverride: 200,
    })),
    characters: [], summons: [],
  };
}

test("1835 is active from acquisition in main hand, and from 4-star Lv150 in grid", () => {
  for (const main of [false, true]) {
    const input = main ? config(harp) : config("1040621200", harp);
    const weapon = input.weapons.at(-1)!;
    for (const [level, uncapLevel] of [[undefined, 4], [1, 0], [149, 4], [150, 3], [150, 4], [200, 5]] as const) {
      Object.assign(weapon, { level, uncapLevel, skillLevel: 10 });
      const { deck } = resolveCalculatorDeckConfig(input);
      const effects = deck.effectiveWeaponSkillEffects!.filter(e => e.sourceSkillId === "1835");
      const active = main || (level !== undefined && level >= 150 && uncapLevel >= 4);
      assert.deepEqual(effects.map(e => [e.kind, e.effectiveAmountPercent]), active ? [
        ["elemental-damage-reduction", 30], ["turn-end-hp-damage", 1], ["ex-attack-up", 18],
      ] : []);
    }
  }
});

test("1835 reports the main-hand exception and only withholds EX ATK when SLv is unknown", () => {
  const catalog = loadIncrementalWeaponCatalog();
  const coverage = weaponCoverage(catalog.weapons.get(harp)!, catalog.skills);
  const entries = coverage.effects.filter(effect => effect.name.startsWith("皇帝と審判の覚醒"));
  assert.equal(entries.length, 3);
  for (const entry of entries) assert.match(entry.scope, /メイン装備または4凸以上・武器Lv150以上/);
  const input = config(harp);
  delete input.weapons[0].skillLevel;
  const { deck, issues } = resolveCalculatorDeckConfig(input);
  assert.equal(calculateNormalAttackPower(deck).totalEffectiveExAttackPercent, 0);
  assert.ok(issues.some(issue => issue.code === "weapon-skill-level-unresolved" && issue.message.includes("1835")));
  assert.deepEqual(resolveWeaponDamageReductions(deck, "3"), [30]);
  assert.deepEqual(resolveTurnEndHpDamage(deck, []).map(loss => loss.percent), [1]);
});

test("1835 EX massive follows SLv without aura scaling, and the same harp cannot stack", () => {
  const input = config(harp, harp);
  input.summons.push({ slot: 1, position: "main", summonId: "2040098000", level: 250, uncapLevel: 6 });
  for (const [skillLevel, expected] of [[1, 9], [10, 18], [15, 23], [16, 23.5], [20, 25.5]]) {
    for (const weapon of input.weapons) weapon.skillLevel = skillLevel;
    const { deck } = resolveCalculatorDeckConfig(input);
    assert.equal(calculateNormalAttackPower(deck).totalEffectiveExAttackPercent, expected);
    assert.equal(deck.effectiveWeaponSkillEffects!.filter(e => e.sourceSkillId === "1835").length, 3);
    assert.deepEqual(resolveWeaponDamageReductions(deck, "3"), [30]);
    assert.deepEqual(resolveWeaponDamageReductions(deck, "4"), []);
    assert.deepEqual(resolveTurnEndHpDamage(deck, []).map(loss => loss.percent), [1]);
  }
});

test("1835 adds to other EX ATK and cannot exceed 30% with other earth reductions", () => {
  const { deck } = resolveCalculatorDeckConfig(config(harp, "1040621200"));
  assert.equal(calculateNormalAttackPower(deck).totalEffectiveExAttackPercent, 60.5);
  const reduction = deck.effectiveWeaponSkillEffects!.find(e => e.sourceSkillId === "1835" && e.kind === "elemental-damage-reduction")!;
  deck.effectiveWeaponSkillEffects!.push({ ...reduction, sourceSkillId: "synthetic", effectiveAmountPercent: 10 });
  assert.deepEqual(resolveWeaponDamageReductions(deck, "3"), [30]);
});

test("1835 only targets living wind frontliners regardless of enemy element", () => {
  const input = config("1040400900", harp);
  input.characters = [
    { slot: 1, position: "front", characterId: "1", elementCode: "4" },
    { slot: 2, position: "front", characterId: "2", elementCode: "2" },
    { slot: 3, position: "front", characterId: "3", elementCode: "4" },
    { slot: 4, position: "back", characterId: "4", elementCode: "4" },
  ];
  const { deck } = resolveCalculatorDeckConfig(input);
  assert.equal(calculateNormalAttackPower(deck).totalEffectiveExAttackPercent, 0);
  assert.deepEqual(resolveWeaponDamageReductions(deck, "3"), []);
  assert.deepEqual(resolveTurnEndHpDamage(deck, [3]).map(loss => loss.slot), [1]);
});

function setup() {
  const battle = { protagonistMaxHp: 100099, enemyMaxHp: 1e9, request: {
    schemaVersion: 1, deckConfig: config(harp), protagonistCurrentHpPercent: 100,
    enemy: { name: "ユーズド・木人", elementCode: "1", defense: 10 },
  } };
  const state = createInitialBattleState(battle);
  const request = (snapshot: typeof state) => buildBattleTurnRequest(battle, snapshot, "downside",
    { secondsPerTurn: 15, characters: {} }, undefined);
  return { state, request, turn: calculateBattleTurn(request(state)) };
}

test("1835 loses uncapped 1% of maximum HP once per turn, reflected in the next request", () => {
  const { state, request, turn } = setup();
  const next = applyGeneratedTurn(state, turn, []);
  assert.equal(next.party[0].hp, 99099);
  assert.equal(next.party[0].maxHp, 100099);
  assert.equal(next.events[0].amount, 1000);
  assert.equal(request(next).calculation.protagonistCurrentHpPercent, 99099 / 100099 * 100);
  assert.equal(applyGeneratedTurn(next, calculateBattleTurn(request(next)), []).party[0].hp, 98099);
  assert.equal(state.party[0].hp, 100099);
});

test("1835 uses remaining shield after retaliation and skips non-turn actions and victory", () => {
  const { state, turn } = setup();
  const barrier = { kind: "effect", actorPosition: 0, effect: "party-shield", value: 1500, expiresOnTurn: 5 };
  const next = applyGeneratedTurn(state, turn, [barrier], { enemyAttack: { damage: 800 } });
  assert.equal(next.party[0].shield.amount, 0);
  assert.equal(next.party[0].hp, 99799);
  assert.equal(next.events[0].amount, 300);
  assert.equal(applyGeneratedTurn(state, { ...turn, advancesTurn: false }, []).party[0].hp, 100099);
  assert.equal(applyGeneratedTurn(state, turn, [{ kind: "damage", actorPosition: 0, damage: 1e9 }]).party[0].hp, 100099);
});

test("1835 provisional lethal damage updates defeated slots, without hitting a fallen target again", () => {
  const { state, turn } = setup();
  state.party[0].hp = 500;
  const next = applyGeneratedTurn(state, turn, []);
  assert.equal(next.party[0].hp, 0);
  assert.deepEqual(next.actionState!.defeatedPositions, [0]);
  const defeated = applyGeneratedTurn(state, turn, [], { enemyAttack: { damage: 500 } });
  assert.deepEqual(defeated.events.map(event => event.kind), ["effect", "enemy-damage"]);
  assert.equal(defeated.events[0].note, "敵行動後のCT 1/3");
});
