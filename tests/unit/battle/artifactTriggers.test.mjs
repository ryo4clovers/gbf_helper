import assert from "node:assert/strict";
import test from "node:test";
import { options } from "../../../apps/web/calculator/artifactOptions.ts";
import { windExample, exampleRates } from "../../../apps/web/battle/windExample.ts";
import { buildBattleTurnRequest } from "../../../apps/web/battle/battleTurnClient.ts";
import { calculateBattleTurn } from "../../../packages/battle/battleTurn.ts";
import { beginGeneratedTurn, finishGeneratedTurn, applyItem, createInitialBattleState, applyGeneratedTurn, serializeBattleSession, restoreBattleSession } from "../../../packages/battle/battleState.ts";

const settings = { secondsPerTurn: 15, characters: { 1: { rates: exampleRates(1) } } };
function skill(key, effectValue) {
  const { group, label: name } = options.find(o => o.key === key);
  return { slot: group === "thirdSlot" ? 3 : 4, skillId: "0", name, effectValue };
}

function fixture(...effects) {
  const { setup } = windExample("?example=rhomphaia-off");
  const characters = setup.request.deckConfig.characters;
  for (const [i, keys] of effects.entries()) {
    if (!characters[i]) characters.push({ slot: i + 1, position: "back", characterId: "wind-ssr-lena-wind",
      hpOverride: 5000, attackOverride: 20000, nameHint: "レナ", elementCode: "4", level: 80 });
    characters[i].artifact = { skills: keys.map(([key, value]) => skill(key, value)) };
  }
  return setup;
}

function step(setup, state, conditions = {}, mode = "downside", random = Math.random, opt = {}) {
  const request = buildBattleTurnRequest(setup, state, mode, { ...settings, ...opt });
  const result = calculateBattleTurn(request);
  const { next } = beginGeneratedTurn(state, result, []);
  return finishGeneratedTurn(next, result, [], random, conditions);
}

test("AF・ターンダメージの軽減は通常被弾やHP消費と別。1人ごとに消去耐性を判定", () => {
  const setup = fixture([["turn_damage_reduction", "+20%"]], [["chance_to_keep_buff", "+100%"]]);
  const state = createInitialBattleState(setup);
  state.party.forEach(m => m.veil = true);
  const next = step(setup, state, { turnDamage: 1000, dispel: 1 });
  assert.equal(state.party[1].hp - next.party[1].hp, 800);
  assert.equal(state.party[2].hp - next.party[2].hp, 1000);
  assert.equal(next.party[1].veil, undefined);
  assert.equal(next.party[2].veil, true);
  assert.ok(next.events.some(e => e.note.includes("強化消去を無効化")));
});

test("AF・ポーションの加算は生存前衛最大値だけ。無効操作・エリクシール・サブは対象外", () => {
  const key = "potion_fatal_chain_gauge_up";
  const setup = fixture([[key,"+6%"]], [[key,"+12%"]], [], [[key,"+15%"]]);
  const state = createInitialBattleState(setup);
  const cure = { scope: "one", inventoryKey: "curePotion", healPercent: 50 };
  state.items.curePotion = 1;
  assert.equal(applyItem(state, cure, 1), state);
  state.party[1].hp--;
  const next = applyItem(state, cure, 1);
  assert.equal(next.potionGauge, 12);
  assert.equal(applyItem(next, { scope: "all", fullHeal: true }).potionGauge, 12);
  next.party[2].hp = 0;
  const all = { scope: "all", potion: "all", healPercent: 35 };
  assert.equal(applyItem(next, all).potionGauge, 18);
  next.potionGauge = 98;
  assert.equal(applyItem(next, all).potionGauge, 100);
});

test("AF・KOで5種を生存者に一度だけ付与。再生・高揚の期限と保存復元", () => {
  const setup = fixture([["knockout_party_random_buffs_once", "5個"]]);
  let state = createInitialBattleState(setup);
  state.party[1].hp = 10;
  state = step(setup, state, { turnDamage: 100 });
  assert.equal(state.party[1].knockoutUsed, true);
  const hero = state.party[0];
  assert.deepEqual(hero.rescue, { block: 5, mitigation: 4, regen: 5, uplift: 5 });
  assert.equal(hero.veil, true);
  assert.equal(state.party[1].rescue, undefined);
  const saved = serializeBattleSession(setup, state, [], settings, "downside");
  state = restoreBattleSession(saved, setup, createInitialBattleState(setup)).state;
  state.party[0].charge = 0;
  const next = step(setup, state);
  assert.equal(next.party[0].hp, hero.maxHp);
  assert.equal(next.party[0].charge, 10);
  assert.equal(next.party[0].rescue.regen, 5);
  next.enemy.attacks = true;
  const damage = s => {
    const result = calculateBattleTurn(buildBattleTurnRequest(setup, s, "downside", settings));
    const after = applyGeneratedTurn(s, result, [], { enemyAttack: { damage: 5000 } });
    return after.events.find(e => e.kind === "enemy-damage").amount;
  };
  assert.equal(damage(next), 1000);
  const lastBlock = step(setup, next);
  assert.equal(damage(lastBlock), 4000);
  assert.equal(damage(step(setup, lastBlock)), 5000);
});

test("AF・経過ターンの抽選は重複せず、行動や実時間は1回だけ進む", () => {
  const key = "chance_advance_five_turns";
  const setup = fixture([[key, "+0.2%"]], [[key, "+1%"]]);
  const state = createInitialBattleState(setup);
  let rolls = 0;
  const next = step(setup, state, {}, "normal", () => { rolls++; return 0.007; });
  assert.equal(rolls, 1);
  assert.equal(next.turn, 6);
  assert.equal(next.actionState.turn, 6);
  assert.equal(next.actionState.elapsedSeconds, 15);
  assert.equal(step(setup, next).turn, 7);
});

test("AF・サブ周期弱体は最短間隔で一度、180秒、弱体無効時は付与なし", () => {
  const key = "sub_member_periodic_random_debuff";
  const setup = fixture([], [], [], [[key, "3T"]], [[key, "6T"]]);
  setup.request.deckConfig.characters[4].characterId = "3040456000";
  let state = createInitialBattleState(setup);
  for (let i = 0; i < 2; i++) state = step(setup, state);
  assert.ok(!state.actionState.weaponDebuffs?.length);
  const immune = step(setup, state, {}, "upside", Math.random, { debuffSettings: { immune: 1 } });
  assert.ok(!immune.actionState.weaponDebuffs?.length);
  for (let i = 0; i < 4; i++) state = step(setup, state, {}, "upside");
  assert.deepEqual(state.actionState.weaponDebuffs, [{ kind: "afAttack", count: 2, expiresAt: 270 }]);
  assert.match(state.enemy.debuffs[0].name, /攻撃10%DOWN/);
});

test("AF・サブ登場時から2Tだけ与ダメージUP。初期前衛には発動しない", () => {
  const key = "battle_entry_damage_up_once";
  const setup = fixture([[key,"+15%"]], [], [], [[key,"+15%"]]);
  const characters = setup.request.deckConfig.characters;
  const original = characters[2];
  characters[2] = { ...characters[3], slot: 3, position: "front", artifact: undefined };
  characters[3] = { ...original, slot: 4, position: "back", artifact: characters[3].artifact };
  const initial = createInitialBattleState(setup);
  assert.equal(initial.party[1].entryUntil, undefined);
  initial.party[3].hp = 1;
  const swapped = step(setup, initial, { turnDamage: 10 }, "downside", Math.random, { reactionSettings: { passiveAllies: true } });
  assert.equal(swapped.party[3].id, original.characterId);
  assert.equal(swapped.party[3].entryUntil, 4);
  assert.equal(swapped.reserves.length, 0);
  const saved = serializeBattleSession(setup, swapped, [initial], settings, "downside");
  let state = restoreBattleSession(saved, setup, initial).state;
  for (const expected of [15, 15, 0]) {
    const turn = calculateBattleTurn(buildBattleTurnRequest(setup, state, "downside", settings));
    const normal = turn.events.find(e => e.kind === "normal" && e.actorPosition === 3);
    assert.equal(normal.calculation.characterArtifact.entryAmplification, expected);
    state = applyGeneratedTurn(state, turn, []);
  }
});

test("AF・討伐報酬は前衛・サブの最大値を使い、耳飾りは確率未指定なら抽選しない", () => {
  const key = "experience_gain_up";
  const setup = fixture([[key,"+3%"]], [["item_drop_rate_up","+2.5%"]], [[key,"+5%"]], [["random_earring_drop","Lv4"]]);
  const initial = createInitialBattleState(setup);
  initial.party[3].hp = 0;
  assert.deepEqual(initial.rewardRules, { exp: 5, drop: 2.5, earring: 4 });
  const win = (conditions, random) => {
    const state = structuredClone(initial);
    state.enemy.hp = 0;
    return finishGeneratedTurn(state, { advancesTurn: false }, [], random, conditions);
  };
  const noDraw = () => assert.fail("確率未指定で抽選");
  const state = win({ baseExp: 1000, baseDrop: 20 }, noDraw);
  assert.deepEqual(state.rewards, { exp: 1050, drop: 20.5, earring: "確率未指定" });
  assert.equal(win({ earringRate: 100 }, () => 0).rewards.earring, "火");
  assert.equal(win({ earringRate: 0 }, noDraw).rewards.earring, "なし");
  assert.equal(step(setup, initial).rewards, undefined);
});
