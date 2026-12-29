import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SIMULATION_MODES,
  applyAttack,
  applyItem,
  applySummon,
  createInitialBattleState,
  resolveAttackCount,
  resolveCritical,
  resolveDamageMultiplier,
  resolveEnemyAttackDamage,
  selectPartyMember,
} from "../../../packages/battle/battleState.js";

function setup() {
  return {
    schemaVersion: 1,
    enemyMaxHp: 100_000,
    request: {
      deckConfig: {
        protagonist: {
          elementCode: "1",
          jobNameHint: "ナイト",
          hpOverride: 4_877,
          crewSupport: {
            airshipEnabled: true,
            rainbowFurnaceEnabled: true,
            copperGongEnabled: true,
            potionMakerEnabled: true,
          },
        },
        characters: [
          { slot: 1, position: "front", characterId: "a", nameHint: "アニラ", hpOverride: 3_000 },
          { slot: 4, position: "back", characterId: "b", nameHint: "サブ", hpOverride: 2_000 },
        ],
        summons: [{ slot: 1, position: "main", summonId: "agni", nameHint: "アグニス" }],
      },
      supportSummon: { summonId: "agni", nameHint: "アグニス", uncapLevel: 6, transcendenceStage: 3 },
      enemy: { name: "オールド・木人", elementCode: "4" },
    },
  };
}

test("battle uses freshly calculated protagonist HP without overwriting the base stat input", () => {
  const input = setup(), before = structuredClone(input.request);
  input.protagonistMaxHp = 4321;
  const state = createInitialBattleState(input);
  assert.equal(state.party[0].maxHp, 4321);
  assert.equal(state.party[0].hp, 4321);
  assert.deepEqual(input.request, before);
  assert.notEqual(state.party[1].maxHp, 4321);
});

test("battle starts at turn 1 with the front party and support summon", () => {
  const state = createInitialBattleState(setup());

  assert.equal(state.turn, 1);
  assert.equal(state.enemy.hp, 100_000);
  assert.deepEqual(state.party.map((member) => member.name), ["ナイト", "アニラ"]);
  assert.deepEqual(state.party.map((member) => member.charge), [30, 30]);
  assert.equal(state.items.curePotion, 2);
  assert.deepEqual(state.summons.map((summon) => summon.id), ["deck:main:1", "support"]);
  assert.equal(state.summons[1].transcendenceStage, 3);
  assert.equal(state.summons[1].uncapLevel, 6);
});

test("character combat HP is mapped by slot and drives potion healing without changing display HP", () => {
  const input = setup();
  input.request.deckConfig.characters.unshift({ slot: 3, position: "front", characterId: "c", hpOverride: 1000 });
  input.characterMaxHp = { 1: 9000, 3: 2500, 4: 5000 };
  const before = structuredClone(input), state = createInitialBattleState(input);
  assert.deepEqual(state.party.map(c => [c.slot, c.maxHp]), [[0, 4877], [1, 9000], [3, 2500]]);
  state.selectedPartyId = "a"; state.party[1].hp = 1000;
  const healed = applyItem(state, { name: "回復", scope: "single", healPercent: 50 });
  assert.equal(healed.party[1].hp, 5500);
  assert.deepEqual(input, before);
});

test("normal attack advances a turn and records body and pursuit packets", () => {
  const initial = createInitialBattleState(setup());
  const state = applyAttack(initial, [
    { kind: "damage", damage: 10_000, note: "body" },
    { kind: "pursuit", damage: 2_000, note: "pursuit" },
  ]);

  assert.equal(initial.turn, 1);
  assert.equal(state.turn, 2);
  assert.equal(state.enemy.hp, 88_000);
  assert.equal(state.party[0].charge, 40);
  assert.deepEqual(state.events.map((event) => event.amount), [2_000, 10_000]);
});

test("Used Training Dummy attacks the protagonist after surviving a player attack", () => {
  const usedDummySetup = setup();
  usedDummySetup.request.enemy.name = "ユーズド・木人";
  const initial = createInitialBattleState(usedDummySetup);
  const state = applyAttack(
    initial,
    [{ kind: "damage", damage: 10_000, note: "body" }],
    { enemyAttack: { damage: 1_300, note: "通常攻撃" } },
  );

  assert.equal(state.turn, 2);
  assert.equal(state.party[0].hp, 3_577);
  assert.deepEqual(state.events.map((event) => [event.kind, event.actor, event.target, event.amount]), [
    ["enemy-damage", "ユーズド・木人", "ナイト", 1_300],
    ["damage", "ナイト", "ユーズド・木人", 10_000],
  ]);
});

test("Old Training Dummy remains non-attacking and a defeated Used Training Dummy cannot retaliate", () => {
  const oldDummy = createInitialBattleState(setup());
  const unchangedParty = applyAttack(
    oldDummy,
    [{ kind: "damage", damage: 1_000, note: "body" }],
    { enemyAttack: { damage: 1_300, note: "通常攻撃" } },
  );
  const usedDummySetup = setup();
  usedDummySetup.request.enemy.name = "ユーズド・木人";
  const defeated = applyAttack(
    createInitialBattleState(usedDummySetup),
    [{ kind: "damage", damage: 100_000, note: "body" }],
    { enemyAttack: { damage: 1_300, note: "通常攻撃" } },
  );

  assert.equal(unchangedParty.party[0].hp, 4_877);
  assert.equal(defeated.party[0].hp, 4_877);
  assert.equal(defeated.events.some((event) => event.kind === "enemy-damage"), false);
});

test("enemy damage modes use worst, best, and random values from the predicted range", () => {
  assert.equal(resolveEnemyAttackDamage(SIMULATION_MODES.downside, 1_267, 1_400), 1_400);
  assert.equal(resolveEnemyAttackDamage(SIMULATION_MODES.upside, 1_267, 1_400), 1_267);
  assert.equal(resolveEnemyAttackDamage(SIMULATION_MODES.normal, 1_267, 1_400, () => 0), 1_267);
  assert.equal(resolveEnemyAttackDamage(SIMULATION_MODES.normal, 1_267, 1_400, () => 0.999), 1_400);
});

test("items target the selected member and elixir restores the whole party", () => {
  const initial = createInitialBattleState(setup());
  initial.party[0].hp = 1_000;
  initial.party[1].hp = 500;
  const selected = selectPartyMember(initial, "a");
  const cured = applyItem(selected, { name: "キュア", scope: "single", healPercent: 50 });
  const restored = applyItem(cured, { name: "エリクシール", scope: "all", healPercent: 100, fullHeal: true, fullCharge: true });

  assert.equal(cured.party[0].hp, 1_000);
  assert.equal(cured.party[1].hp, 2_000);
  assert.deepEqual(restored.party.map((member) => member.hp), [4_877, 3_000]);
  assert.deepEqual(restored.party.map((member) => member.charge), [100, 100]);
});

test("a cure potion heals only the chosen living, injured slot and rejects invalid targets", () => {
  const state = createInitialBattleState(setup());
  const item = { name: "キュア", scope: "single", healPercent: 50, inventoryKey: "curePotion" };
  state.party[0].hp = 500;
  assert.equal(applyItem(state, item, 1), state);
  assert.equal(applyItem(state, item, 9), state);
  state.party[1].hp = 0;
  assert.equal(applyItem(state, item, 1), state);
  state.party[1].hp = 400;
  const next = applyItem(state, item, 1);
  assert.deepEqual(next.party.map(member => member.hp), [500, 1900]);
  assert.equal(next.events[0].target, "アニラ");
  assert.equal(next.events[0].amount, 1500);
  assert.equal(next.items.curePotion, 1);
  assert.equal(state.items.curePotion, 2);
  assert.equal(state.events.length, 0);
});

test("potion maker grants two cure potions and item use consumes them", () => {
  const initial = createInitialBattleState(setup());
  initial.party[0].hp = 1;
  const item = { name: "キュア", scope: "single", healPercent: 10, inventoryKey: "curePotion" };
  const first = applyItem(initial, item);
  const second = applyItem(first, item);
  const rejected = applyItem(second, item);

  assert.equal(first.items.curePotion, 1);
  assert.equal(second.items.curePotion, 0);
  assert.equal(rejected, second);
});

test("disabled gong and potion maker start without their battle bonuses", () => {
  const disabled = setup();
  disabled.request.deckConfig.protagonist.crewSupport.copperGongEnabled = false;
  disabled.request.deckConfig.protagonist.crewSupport.potionMakerEnabled = false;
  const state = createInitialBattleState(disabled);

  assert.deepEqual(state.party.map((member) => member.charge), [0, 0]);
  assert.equal(state.items.curePotion, 0);
});

test("a summon can only be committed once", () => {
  const initial = createInitialBattleState(setup());
  const used = applySummon(initial, "support");
  const repeated = applySummon(used, "support");

  assert.equal(used.summons.find((summon) => summon.id === "support").used, true);
  assert.equal(used.events.length, 1);
  assert.equal(repeated, used);
});

test("downside mode uses minimum damage and rejects non-guaranteed procs", () => {
  assert.equal(resolveDamageMultiplier(SIMULATION_MODES.downside, 0.95, 1.05, 0.001), 0.95);
  assert.equal(resolveCritical(SIMULATION_MODES.downside, 99.9), false);
  assert.equal(resolveCritical(SIMULATION_MODES.downside, 100), true);
  assert.equal(resolveAttackCount(SIMULATION_MODES.downside, 99.9, 99.9), 1);
  assert.equal(resolveAttackCount(SIMULATION_MODES.downside, 100, 0), 2);
  assert.equal(resolveAttackCount(SIMULATION_MODES.downside, 100, 100), 3);
});

test("upside mode uses maximum damage and forces every positive proc rate", () => {
  assert.equal(resolveDamageMultiplier(SIMULATION_MODES.upside, 0.95, 1.05, 0.001), 1.05);
  assert.equal(resolveCritical(SIMULATION_MODES.upside, 0), false);
  assert.equal(resolveCritical(SIMULATION_MODES.upside, 0.1), true);
  assert.equal(resolveAttackCount(SIMULATION_MODES.upside, 0, 0), 1);
  assert.equal(resolveAttackCount(SIMULATION_MODES.upside, 0.1, 0), 2);
  assert.equal(resolveAttackCount(SIMULATION_MODES.upside, 100, 0.1), 3);
});

test("normal mode follows its random source for damage, critical, TA and DA", () => {
  assert.equal(resolveDamageMultiplier(SIMULATION_MODES.normal, 0.95, 1.05, 0.001, () => 0), 0.95);
  assert.equal(resolveDamageMultiplier(SIMULATION_MODES.normal, 0.95, 1.05, 0.001, () => 0.999), 1.05);
  assert.equal(resolveCritical(SIMULATION_MODES.normal, 20, () => 0.19), true);
  assert.equal(resolveCritical(SIMULATION_MODES.normal, 20, () => 0.2), false);
  assert.equal(resolveAttackCount(SIMULATION_MODES.normal, 20, 10, () => 0.09), 3);
  const rolls = [0.5, 0.19];
  assert.equal(resolveAttackCount(SIMULATION_MODES.normal, 20, 10, () => rolls.shift()), 2);
  const singleRolls = [0.4, 0.46];
  assert.equal(resolveAttackCount(SIMULATION_MODES.normal, 46, 40, () => singleRolls.shift()), 1);
  const doubleRolls = [0.4, 0.459];
  assert.equal(resolveAttackCount(SIMULATION_MODES.normal, 46, 40, () => doubleRolls.shift()), 2);
  assert.equal(resolveAttackCount(SIMULATION_MODES.normal, 46, 40, () => 0.399), 3);
});
