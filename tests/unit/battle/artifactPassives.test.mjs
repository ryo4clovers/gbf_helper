import assert from "node:assert/strict";
import test from "node:test";
import { options } from "../../../apps/web/calculator/artifactOptions.ts";
import { windExample, exampleRates } from "../../../apps/web/battle/windExample.ts";
import { buildBattleTurnRequest } from "../../../apps/web/battle/battleTurnClient.ts";
import { calculateBattleTurn } from "../../../packages/battle/battleTurn.ts";
import { createInitialBattleState, applyGeneratedTurn, serializeBattleSession, restoreBattleSession } from "../../../packages/battle/battleState.ts";
import { calculateChainBurst } from "../../../packages/calculator/damage/common/chainBurst.ts";
import { calculateNormalAttackFromRequest } from "../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { calculateProfileDamage } from "../../../packages/calculator/damage/ability/automaticAbilityDamage.ts";
import { ilsaSinProfile } from "../../../packages/calculator/character/ilsaDamage.ts";

const settings = { secondsPerTurn: 15, characters: { 1: { rates: exampleRates(1) } } };
function skill(key, effectValue) {
  const { group, label: name } = options.find(o => o.key === key);
  return { slot: group === "thirdSlot" ? 3 : 4, skillId: "0", name, effectValue };
}
function party(...skills) {
  const { setup } = windExample("?example=rhomphaia-off");
  setup.request.deckConfig.characters[0].artifact = { skills };
  Object.assign(setup.request.enemy, { name: "ユーズド・木人", attack: 2000 });
  return { setup, state: createInitialBattleState(setup) };
}
function step(state, damage = 0, advancesTurn = true, allyBuffs) {
  return applyGeneratedTurn(state, { turn: state.turn, advancesTurn, secondsPerTurn: 15,
    endState: { turn: state.turn + Number(advancesTurn), allyBuffs },
    incomingAttack: { slot: 1, mode: "downside" },
  }, [], damage ? { enemyAttack: { damage }, random: () => .5 } : {});
}

test("AF再生と敵HP半分の回復は生存中の本人に限り、発動済みフラグを保存する", () => {
  const { setup, state } = party(skill("regeneration", "+440"), skill("turn_end_low_hp_enemy_heal_once", "+2000"));
  state.party[1].hp = 1000;
  state.party[2].hp = 1000;
  state.enemy.hp = state.enemy.maxHp / 2 + 1;
  assert.equal(step(state, 0, false).party[1].hp, 1000);
  assert.equal(step(state).party[1].hp, 1440);
  state.enemy.hp--;
  const first = step(state);
  assert.equal(first.party[1].hp, 3440);
  assert.equal(first.party[2].hp, 1000);
  const save = serializeBattleSession(setup, first, [state], settings, "normal");
  const restored = restoreBattleSession(save, setup, createInitialBattleState(setup));
  assert.equal(step(restored.state).party[1].hp, 3880);
  assert.equal(step(restored.history[0]).party[1].hp, 3440);
  state.party[1].hp = 0;
  assert.equal(step(state).party[1].hp, 0);
  state.party[1].hp = state.party[1].maxHp - 20;
  assert.equal(step(state).party[1].hp, state.party[1].maxHp);
});

test("開始時と5T終了時のAFバリアは残量の大きい方を保持し、経過しない行動では再付与しない", () => {
  const { setup, state } = party(skill("battle_start_periodic_barrier", "+3000"));
  assert.equal(state.party[1].shield.amount, 3000);
  const hit = step(state, 1700);
  assert.equal(hit.party[1].hp, state.party[1].maxHp);
  assert.equal(hit.party[1].shield.amount, 1300);
  hit.turn = 5;
  assert.equal(step(hit, 0, false).party[1].shield.amount, 1300);
  const next = step(hit, 1500);
  assert.equal(next.party[1].hp, state.party[1].maxHp - 200);
  assert.equal(next.party[1].shield.amount, 3000);
  setup.initialShields = { 1: 4200 };
  const stronger = createInitialBattleState(setup);
  stronger.turn = 10;
  assert.equal(step(stronger).party[1].shield.amount, 4200);
});

test("開幕固定軽減はカット後・バリア前、2T目は適用外", () => {
  const { state } = party(skill("battle_start_one_turn_damage_reduction", "+1000"));
  const hp = state.party[1].hp;
  state.party[1].shield = { amount: 600, expiresOnTurn: 4 };
  const first = step(state, 2000, true, { 1: { "1019_0_30": { expiresOnTurn: 2 } } });
  assert.equal(first.party[1].hp, hp);
  assert.equal(first.party[1].shield.amount, 200);
  assert.equal(step(first, 2000).party[1].hp, hp - 1800);
});

test("AFブロックは攻撃開始時に弱体3個まで、既存の30%ブロックとは強い方のみ", () => {
  const { state } = party(skill("attack_start_few_debuffs_block", "+25%"));
  const hp = state.party[1].hp;
  state.enemy.debuffs = [{}, {}, {}];
  assert.equal(step(state, 1000).party[1].hp, hp - 750);
  assert.equal(step(state, 1000, true, { 1: { "6083": { expiresOnTurn: 2 } } }).party[1].hp, hp - 700);
  state.enemy.debuffs.push({});
  assert.equal(step(state, 1000).party[1].hp, hp - 1000);
});

test("AF攻撃開始時の解除は取り除ける弱体のみ、行動前に1つだけ判定", () => {
  const { setup, state } = party(skill("chance_to_clear_debuff_on_attack", "+20%"));
  state.party[1].debuffs = [{ name: "解除可" }, { name: "固定", removable: false }];
  const turn = (mode, action) => calculateBattleTurn(buildBattleTurnRequest(setup, state, mode, settings, action));
  assert.equal(turn("downside").artifactCleanses, undefined);
  assert.equal(turn("upside", { kind: "wind-ability", abilityId: "220161", characterSlot: 2 }).artifactCleanses, undefined);
  const result = turn("upside");
  assert.deepEqual(result.artifactCleanses, [1]);
  const next = applyGeneratedTurn(state, result, []);
  assert.deepEqual(next.party[1].debuffs.map(d => d.name), ["固定"]);
  assert.equal(state.party[1].debuffs.length, 2);
  state.party[1].debuffs.shift();
  assert.equal(turn("upside").artifactCleanses, undefined);
});

test("AFチェイン与ダメージは生存前衛ごとに一度、減衰後・固定加算前に反映", () => {
  const { setup, state } = party(skill("chain_supplemental_damage", "+15%"));
  for (const m of state.party) m.charge = 100;
  const chain = () => calculateBattleTurn(buildBattleTurnRequest(setup, state, "downside", settings, undefined, true)).chainBurst;
  const modifiers = chain().modifiers;
  assert.equal(modifiers.artifactAmplificationPercent, 15);
  const parents = [5000000, 5000000];
  const run = (artifactAmplificationPercent, supplementalDamage) => calculateChainBurst(parents, {
    elementCode: "4", superiorityPercent: 0, damagePercent: 0, capPercent: 0, artifactAmplificationPercent, supplementalDamage,
  });
  assert.equal(run(15, 200).raw, run(0, 0).raw);
  assert.equal(run(15, 200).damage, Math.ceil(run(0, 0).damage * 1.15) + 200);
  state.party[1].hp = 0;
  assert.equal(chain().modifiers.artifactAmplificationPercent, undefined);
});

test("開幕20%消費は武器40%と加算、4T目のみ通常・アビ・奥義上限を上げる", () => {
  const actor = { slot: 1, position: "front", characterId: "3040456000", elementCode: "6", level: 80, hpOverride: 4003,
    attackOverride: 10000, artifact: { skills: [skill("battle_start_hp_cost_delayed_damage_cap_up", "+50%")] } };
  const input = { schemaVersion: 1, enemy: { elementCode: "5", defense: 10 }, attacker: { characterSlot: 1 }, deckConfig: {
    schemaVersion: 1, format: "gbf-helper-calculator-deck", protagonist: { elementCode: "6", attackOverride: 10000, hpOverride: 5007 },
    characters: [actor], weapons: [1, 2, 3].map(slot => ({ slot, position: slot === 1 ? "main" : "grid",
      weaponId: "1040422300", level: 150, skillLevel: 15 })), summons: [],
  } };
  const hp = calculateNormalAttackFromRequest(input).battleHp.characters[0].start;
  assert.equal(hp.effectivePercent, 60);
  assert.equal(hp.hp, 1602);
  const state = createInitialBattleState({ request: input, characterMaxHp: { 1: hp.maxHp }, characterInitialHp: { 1: hp.hp } });
  assert.equal(state.party[1].hp, 1602);
  input.deckConfig.weapons = [];
  for (const turn of [3, 4, 5]) {
    const request = { ...input, turn };
    const bonus = turn === 4 ? 50 : 0;
    assert.equal(calculateNormalAttackFromRequest(request).result.bodyDamageAttenuation.damageCapUpPercent, bonus);
    for (const kind of ["ability", "charge"])
      assert.equal(calculateProfileDamage(request, "test", ilsaSinProfile(1), 0, kind, 1).trace.capPercent, bonus);
  }
});

test("AFターン終了時の全解除は生存者の最高確率で一度だけ抽選し、解除不可を残す", () => {
  const { setup } = party(skill("turn_end_chance_dispel_all", "+1%"));
  setup.request.deckConfig.characters[1].artifact = { skills: [skill("turn_end_chance_dispel_all", "+5%")] };
  const state = createInitialBattleState(setup);
  state.enemy.buffs = [{ name: "A" }, { name: "B", removable: false }, { name: "C" }];
  let rolls = 0;
  const random = () => { rolls++; return .04; };
  const run = mode => {
    const generated = calculateBattleTurn(buildBattleTurnRequest(setup, state, mode, settings));
    return applyGeneratedTurn(state, generated, [], { random });
  };
  assert.equal(run("downside").enemy.buffs.length, 3);
  assert.equal(run("upside").enemy.buffs.length, 1);
  assert.deepEqual(run("normal").enemy.buffs, [{ name: "B", removable: false }]);
  assert.equal(rolls, 1);
  state.party[2].hp = 0;
  assert.equal(run("normal").enemy.buffs.length, 3);
  assert.equal(rolls, 2);
});
