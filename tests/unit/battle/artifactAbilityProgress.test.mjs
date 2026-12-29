import assert from "node:assert/strict";
import test from "node:test";
import { options } from "../../../apps/web/calculator/artifactOptions.ts";
import { windExample, exampleRates } from "../../../apps/web/battle/windExample.ts";
import { automaticAbilityPackets, buildBattleTurnRequest } from "../../../apps/web/battle/battleTurnClient.ts";
import { calculateBattleTurn } from "../../../packages/battle/battleTurn.ts";
import { applyItem, createInitialBattleState, applyGeneratedTurn, serializeBattleSession, restoreBattleSession } from "../../../packages/battle/battleState.ts";

const settings = { secondsPerTurn: 15, characters: { 1: { rates: exampleRates(1) } } };
function skill(key, effectValue) {
  const { group, label: name } = options.find(o => o.key === key);
  return { slot: group === "thirdSlot" ? 3 : 4, skillId: "0", name, effectValue };
}

function wind(slot, key, value) {
  const { setup } = windExample("?example=rhomphaia-off");
  setup.request.deckConfig.characters[slot - 1].artifact = { skills: [skill(key, value)] };
  return setup;
}
function dark(characterId, key, value) {
  return { protagonistMaxHp: 10000, characterMaxHp: { 1: 20000 }, enemyMaxHp: 1e9, request: {
    schemaVersion: 1, enemy: { name: "オールド・木人", elementCode: "5", defense: 10 },
    deckConfig: { schemaVersion: 1, format: "gbf-helper-calculator-deck",
      protagonist: { elementCode: "6", jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
      weapons: [{ slot: 1, position: "main", weaponId: "1040014300", level: 150, uncapLevel: 4, skillLevel: 15 }],
      summons: [], characters: [{ slot: 1, position: "front", characterId, level: 80, attackOverride: 20000, hpOverride: 1000,
        artifact: { skills: [skill(key, value)] } }] },
  } };
}

const cast = (characterSlot, abilityId) => ({ kind: "wind-ability", characterSlot, abilityId });
const ilsa = ability => ({ kind: "ilsa-ability", characterSlot: 1, ability });
const turn = (setup, state, action, charge = false) =>
  calculateBattleTurn(buildBattleTurnRequest(setup, state, "downside", settings, action, charge));
const normal = result => result.events.find(e => e.actorPosition === 1 && e.kind === "normal").calculation;
const packets = result => result.events.filter(e => ["manual-ability", "automatic-ability"].includes(e.kind))
  .flatMap(e => automaticAbilityPackets(e, "downside"));
const commit = (state, result) => applyGeneratedTurn(state, result, packets(result));

test("使用回数は強化と多段を各1回とし、次の行動から通常・アビ・奥義上限に反映", () => {
  const setup = wind(1, "ability_use_damage_cap_up_stacking", "1回");
  const initial = createInitialBattleState(setup);
  const buff = commit(initial, turn(setup, initial, cast(1, "222331")));
  assert.deepEqual(buff.actionState.abilityProgress[1], { uses: 1, linkUses: 0, damage: 0 });
  const first = turn(setup, buff, cast(1, "222311"));
  assert.equal(packets(first).length, 6);
  for (const e of first.events.filter(e => e.damage)) assert.equal(e.damage.trace.capContributions.artifactStackCap, 1);
  const state = commit(buff, first);
  const total = packets(first).reduce((n, hit) => n + hit.damage, 0);
  assert.deepEqual(state.actionState.abilityProgress[1], { uses: 2, linkUses: 0, damage: total });
  assert.equal(first.endState.abilityProgress[1].damage, 0);
  assert.throws(() => turn(setup, state, cast(1, "222311")), /あと/);
  const attack = turn(setup, state);
  assert.equal(normal(attack).characterArtifact.ability.capPercent, 2);
  assert.equal(attack.endState.abilityProgress[1].uses, 2);
  assert.equal(attack.events.find(e => e.kind === "normal" && e.actorPosition === 2).calculation.characterArtifact.ability.capPercent, 0);
  state.party[1].charge = 100;
  const charge = turn(setup, state, undefined, true).events.find(e => e.actorPosition === 1 && e.kind === "charge-attack");
  assert.equal(charge.damage.trace.capContributions.artifactStackCap, 2);
  const save = serializeBattleSession(setup, state, [buff], settings, "downside");
  const restored = restoreBattleSession(save, setup, initial);
  assert.deepEqual(restored.state.actionState.abilityProgress, state.actionState.abilityProgress);
  assert.deepEqual(restored.history[0].actionState.abilityProgress, buff.actionState.abilityProgress);
  assert.throws(() => restoreBattleSession(save.replace('"linkUses":0', '"linkUses":3'), setup, initial), /不正/);
});

test("累積上限のしきい値と最大5回、リンク短縮は4回ごとに共有CTに適用", () => {
  const setup = wind(2, "link_ability_cooldown_reduction", "4回");
  setup.request.deckConfig.characters[0].artifact = { skills: [skill("ability_use_damage_cap_up_stacking", "2回")] };
  let state = createInitialBattleState(setup);
  for (let i = 1; i <= 4; i++) {
    const result = turn(setup, state, cast(2, "220161"));
    state = commit(state, result);
    assert.equal(state.actionState.abilityProgress[2].linkUses, i);
    assert.equal(state.actionState.windReady.grimnir, state.turn + Number(i !== 4));
    if (i !== 4) state = commit(state, turn(setup, state));
  }
  assert.equal(turn(setup, state, cast(2, "220161")).endState.windReady.grimnir, state.turn + 1);
  for (const [uses, expected] of [[1, 0], [2, 1], [9, 4], [10, 5], [12, 5]]) {
    state.actionState.abilityProgress[1] = { uses, linkUses: 0, damage: 0 };
    assert.equal(normal(turn(setup, state)).characterArtifact.ability.capPercent, expected);
  }
  const narmaya = commit(state, turn(setup, state, cast(3, "225971")));
  assert.equal(narmaya.actionState.abilityProgress[3].linkUses, 0);
});

test("累積ダメージは採用したアビ本体のみ。境界を跨いだ次の行動から各hit最大5万、奥義は対象外", () => {
  const setup = wind(2, "ability_damage_supplemental_stacking", "2000万");
  const initial = createInitialBattleState(setup);
  const state = commit(initial, turn(setup, initial, cast(1, "222331")));
  state.actionState.abilityProgress[2] = { uses: 0, linkUses: 0, damage: 19999999 };
  const first = turn(setup, state, cast(2, "220161"));
  assert.equal(first.events[0].damage.trace.artifactStackSupplemental, undefined);
  const hits = packets(first);
  const other = ["normal", "pursuit", "charge-attack", "chain-burst"].map(kind => ({ kind, actorPosition: 2, damage: 123 }));
  const killed = applyGeneratedTurn({ ...state, enemy: { ...state.enemy, hp: 1 } }, first, hits);
  assert.equal(killed.finalAbilityProgress[2].damage, 19999999 + hits[0].damage);
  const after = applyGeneratedTurn(state, first, [...hits, ...other]);
  const expected = hits.reduce((sum, hit) => sum + hit.damage, 19999999);
  assert.equal(after.actionState.abilityProgress[2].damage, expected);
  assert.equal(after.actionState.abilityProgress[1].damage, 0);
  const next = commit(after, turn(setup, after));
  const trace = () => turn(setup, next, cast(2, "220161")).events[0].damage.trace;
  assert.equal(trace().artifactStackSupplemental, 10000);
  assert.equal(trace().supplementalDamage, first.events[0].damage.trace.supplementalDamage + 10000);
  for (const [damage, value] of [[20000000, 10000], [79999999, 30000], [130000000, 50000]]) {
    next.actionState.abilityProgress[2].damage = damage;
    assert.equal(trace().artifactStackSupplemental, value);
  }
  const anila = wind(1, "ability_damage_supplemental_stacking", "2000万");
  const start = createInitialBattleState(anila);
  const ready = commit(start, turn(anila, start, cast(1, "222331")));
  ready.party[1].charge = 100;
  ready.actionState.abilityProgress[1].damage = 20000000;
  const charge = turn(anila, ready, undefined, true).events.find(e => e.actorPosition === 1 && e.kind === "charge-attack");
  assert.equal(charge.damage.trace.artifactStackSupplemental, undefined);
});

test("自動発動は使用回数を増やさず、アビ累計と次の自動発動に反映", () => {
  const setup = dark("3040512000", "ability_damage_supplemental_stacking", "4000万");
  const initial = createInitialBattleState(setup);
  const result = turn(setup, initial);
  const hits = packets(result);
  assert.equal(hits.length, 2);
  const state = commit(initial, result);
  assert.deepEqual(state.actionState.abilityProgress[1], { uses: 0, linkUses: 0, damage: hits[0].damage + hits[1].damage });
  state.actionState.abilityProgress[1].damage = 80000000;
  const auto = turn(setup, state).events.find(e => e.kind === "automatic-ability");
  assert.equal(auto.damage.trace.artifactStackSupplemental, 20000);
});

test("浴衣イルザ1アビの使用後は同ターンのみ与ダメージUP。短いアビでは発動しない", () => {
  const setup = dark("3040456000", "long_cooldown_ability_damage_up", "+10%");
  const initial = createInitialBattleState(setup);
  const baseline = turn(setup, initial, ilsa(2));
  assert.equal(normal(turn(setup, commit(initial, baseline))).characterArtifact.ability.amplificationPercent, 0);
  const state = commit(initial, turn(setup, initial, ilsa(1)));
  const result = turn(setup, state, ilsa(2));
  assert.equal(result.events[0].damage.trace.amplificationPercent, baseline.events[0].damage.trace.amplificationPercent + 10);
  const after = commit(state, result);
  const attack = turn(setup, after);
  assert.equal(normal(attack).characterArtifact.ability.amplificationPercent, 10);
  assert.equal(normal(turn(setup, commit(after, attack))).characterArtifact.ability.amplificationPercent, 0);
});

const withEffects = (state, result) => applyGeneratedTurn(state, result, [
  ...packets(result), ...result.events.filter(e => e.kind === "effect"),
]);

test("1アビのHP消費は現在HP基準で1回。多段・リンク・非ダメージアビも同じ扱い", () => {
  const key = "first_ability_hp_cost_cooldown_reduction";
  for (const [slot, action, ready, interval] of [
    [1, cast(1, "222311"), s => s.windReady.anila, 5],
    [2, cast(2, "220161"), s => s.windReady.grimnir, 1],
    [3, cast(3, "225941"), s => s.windReady.butterfly, 5],
    [1, ilsa(1), s => s.ilsa.readyOnTurn[0], 11],
  ]) {
    const setup = action.kind === "ilsa-ability" ? dark("3040456000", key, "+6%") : wind(slot, key, "+6%");
    const initial = createInitialBattleState(setup);
    initial.party[slot].hp = 1001;
    initial.party[slot].shield = { amount: 500, expiresOnTurn: 5 };
    const next = withEffects(initial, turn(setup, initial, action));
    assert.equal(next.party[slot].hp, 941);
    assert.equal(next.party[slot].shield.amount, 500);
    assert.equal(next.party[slot].turnSpending.hpCost, 60);
    assert.equal(ready(next.actionState), 1 + interval);
    assert.throws(() => turn(setup, next, action), /あと|再使用待ち/);
    const saved = serializeBattleSession(setup, next, [initial], settings, "downside");
    const restored = restoreBattleSession(saved, setup, initial);
    assert.equal(restored.state.party[slot].turnSpending.hpCost, 60);
    assert.equal(restored.history[0].party[slot].turnSpending, undefined);
  }
  const setup = wind(1, key, "+30%");
  const initial = createInitialBattleState(setup);
  const next = withEffects(initial, turn(setup, initial, cast(1, "222331")));
  assert.equal(next.party[1].turnSpending, undefined);
  assert.equal(next.actionState.windReady.summer, 7);
});

test("HP連動の無属性ダメージは盾を除く被弾とHP消費を合算し、回復では相殺しない", () => {
  const setup = wind(1, "turn_end_hp_spent_plain_damage", "50倍");
  setup.initialHpResolved = true;
  setup.characterInitialHp = { 1: setup.characterMaxHp[1] - 500 };
  const initial = createInitialBattleState(setup);
  initial.enemy.attacks = true;
  initial.party[1].shield = { amount: 100, expiresOnTurn: 5 };
  const healed = applyItem(initial, { name: "回復", scope: "all", fullHeal: true });
  const used = withEffects(healed, turn(setup, healed, cast(1, "222331")));
  assert.equal(used.enemy.hp, initial.enemy.hp);
  const result = turn(setup, used);
  result.incomingAttack = { slot: 1, mode: "downside" };
  result.turnEndHpDamage = [{ slot: 1, percent: 1, name: "テスト" }];
  const next = applyGeneratedTurn(used, result, [], { enemyAttack: { damage: 450 } });
  const damage = (500 + 350 + Math.floor(initial.party[1].maxHp / 100)) * 50;
  assert.equal(initial.enemy.hp - next.enemy.hp, damage);
  assert.equal(next.events.find(e => e.note?.includes("AF・無属性")).amount, damage);
  assert.equal(next.party[1].turnSpending, undefined);
  assert.equal(commit(next, turn(setup, next)).enemy.hp, next.enemy.hp);
  const dead = applyGeneratedTurn(used, result, [], { enemyAttack: { damage: 999999 } });
  assert.equal(dead.enemy.hp, initial.enemy.hp);
  const killed = applyGeneratedTurn(used, result, [{ kind: "damage", actorPosition: 0, damage: initial.enemy.hp }]);
  assert.ok(!killed.events.some(e => e.note?.includes("AF・無属性")));
});

test("奥義の明示消費だけを集計し、次の1Tに通常・アビ・奥義へ適用。耳飾りと同枠最大", () => {
  const setup = wind(1, "turn_end_charge_spent_damage_up", "+25000");
  const initial = createInitialBattleState(setup);
  initial.party[1].charge = 100;
  const result = turn(setup, initial, undefined, true);
  assert.equal(result.events.find(e => e.actorPosition === 1 && e.kind === "charge-attack").damage.trace.artifactChargeSupplemental, undefined);
  const next = withEffects(initial, result);
  assert.equal(next.party[1].chargeSpentLastTurn, 100);
  const attack = turn(setup, next);
  assert.equal(normal(attack).characterArtifact.chargeSpentSupplemental, 25000);
  assert.equal(attack.events.find(e => e.actorPosition === 2 && e.kind === "normal").calculation.characterArtifact.chargeSpentSupplemental, 0);
  const castResult = turn(setup, next, cast(1, "222311"));
  const hit = castResult.events[0].damage.trace;
  const control = structuredClone(next);
  delete control.party[1].chargeSpentLastTurn;
  const before = turn(setup, control, cast(1, "222311")).events[0].damage.trace;
  assert.equal(hit.artifactChargeSupplemental, 25000);
  assert.equal(hit.supplementalDamage - before.supplementalDamage, 25000 - normal(attack).characterMastery.supplementalDamage);
  const during = withEffects(next, castResult);
  during.party[1].charge = 100;
  const charge = turn(setup, during, undefined, true).events.find(e => e.actorPosition === 1 && e.kind === "charge-attack");
  assert.equal(charge.damage.trace.artifactChargeSupplemental, 25000);
  const saved = serializeBattleSession(setup, during, [initial], settings, "downside");
  assert.equal(restoreBattleSession(saved, setup, initial).state.party[1].chargeSpentLastTurn, 100);
  const expired = withEffects(during, turn(setup, during));
  assert.equal(normal(turn(setup, expired)).characterArtifact.chargeSpentSupplemental, 0);
});

test("ゲージ消費は手動操作をまたいで累積し、再充填や単なるゲージ設定とは区別する", () => {
  const setup = wind(2, "turn_end_charge_spent_damage_up", "+15000");
  const initial = createInitialBattleState(setup);
  initial.party[2].charge = 100;
  const change = (value, chargeCost) => ({ kind: "effect", effect: "charge-ready", name: "テスト", actorPosition: 2, value, chargeCost });
  const used = applyGeneratedTurn(initial, turn(setup, initial, cast(1, "222331")), [change(80, 20), change(100), change(70, 30), change(0)]);
  assert.equal(used.party[2].turnSpending.charge, 50);
  const next = commit(used, turn(setup, used));
  assert.equal(turn(setup, next, cast(2, "220161")).events[0].damage.trace.artifactChargeSupplemental, 7500);
  const full = applyItem(next, { name: "回復", scope: "all", fullHeal: true, fullCharge: true });
  const shield = withEffects(full, turn(setup, full, undefined, true));
  assert.equal(shield.party[2].chargeSpentLastTurn, 100);
  assert.equal(turn(setup, shield, cast(2, "220161")).events[0].damage.trace.artifactChargeSupplemental, 15000);
});

test("ターン末の無属性ダメージでモードゲージが境界に達するとその場でOD・ブレイクに移行", () => {
  const setup = wind(1, "turn_end_hp_spent_plain_damage", "10倍");
  setup.request.enemy.name = "オールド・木人";
  setup.initialHpResolved = true;
  setup.characterInitialHp = { 1: setup.characterMaxHp[1] - 100 };
  for (const [mode, points] of [[1, 7799000], [2, 1000]]) {
    const state = createInitialBattleState(setup);
    state.enemy.modeBar = { mode, points, remainingSeconds: 0, suppression: 0 };
    const next = applyGeneratedTurn(state, { turn: 1, endState: { turn: 2 }, secondsPerTurn: 15 }, []);
    assert.equal(next.enemy.modeBar.mode, mode + 1);
    if (mode === 2) assert.equal(next.enemy.modeBar.remainingSeconds, 60);
    assert.equal(next.enemy.hp, state.enemy.hp - 1000);
  }
});

test("攻撃回数は採用したダメージごと。100hit到達後の通常攻撃1回だけ3分割", () => {
  const setup = wind(1, "attack_count_wild_attack_once", "100回");
  const initial = createInitialBattleState(setup);
  const result = turn(setup, initial, cast(1, "222331"));
  const hits = Array.from({ length: 99 }, (_, i) => ({
    actorPosition: 1, kind: ["damage", "pursuit", "manual-ability", "automatic-ability", "charge-attack"][i % 5], damage: 1,
  }));
  const state = applyGeneratedTurn(initial, result, [...hits, { ...hits[0], damage: 0 }, { ...hits[0], kind: "chain-burst" }]);
  assert.equal(state.actionState.actionProgress[1].hits, 99);
  assert.equal(normal(turn(setup, state)).characterArtifact.actions.split, 1);
  const kill = applyGeneratedTurn({ ...initial, enemy: { ...initial.enemy, hp: 2 } }, result, hits);
  assert.equal(kill.finalActionProgress[1].hits, 2);
  const ready = applyGeneratedTurn(initial, result, [...hits, hits[0]]);
  const attack = turn(setup, ready);
  assert.equal(normal(attack).bodyDamageAttenuation.randomTargetHitCount, 3);
  assert.equal(ready.actionState.actionProgress[1].spentFlurry, undefined);
  const after = commit(ready, attack);
  assert.equal(normal(turn(setup, after)).characterArtifact.actions.split, 1);
  const save = serializeBattleSession(setup, after, [ready], settings, "downside");
  const restored = restoreBattleSession(save, setup, initial);
  assert.equal(restored.state.actionState.actionProgress[1].spentFlurry, true);
  assert.equal(restored.history[0].actionState.actionProgress[1].spentFlurry, undefined);
  assert.throws(() => restoreBattleSession(save.replace('"hits":100', '"hits":-1'), setup, initial), /不正/);
});

test("攻撃開始時の6分割は再行動の初回TAだけ。下振れでは発動しない", () => {
  const setup = dark("3040611000", "attack_start_chance_wild_attack", "+5%");
  const state = createInitialBattleState(setup);
  const request = buildBattleTurnRequest(setup, state, "upside", settings);
  const result = calculateBattleTurn(request);
  const attacks = result.events.filter(e => e.kind === "normal" && e.actorPosition === 1);
  assert.deepEqual(attacks.map(e => e.bodyHitCount), [18, 3, 3]);
  assert.deepEqual(attacks.map(e => e.calculation.bodyDamageAttenuation.randomTargetHitCount), [6, 1, 1]);
  assert.equal(result.endState.actionProgress[1].normalActions, 3);
  assert.equal(normal(turn(setup, state)).characterArtifact.actions.split, 1);
});

test("SAの5種強化は次ターンのみ。乱撃とSAを区別し奥義でも失効する", () => {
  const setup = wind(1, "single_attack_random_buffs", "5個");
  const initial = createInitialBattleState(setup);
  const first = turn(setup, initial);
  assert.equal(normal(first).characterArtifact.actions.amp, 0);
  const state = commit(initial, first);
  assert.equal(state.actionState.actionProgress[1].single.length, 5);
  const second = turn(setup, state);
  const bonus = normal(second).characterArtifact.actions;
  assert.deepEqual([bonus.amp, bonus.cap, bonus.echo, bonus.supplemental, bonus.split], [10, 10, 20, 20000, 2]);
  assert.equal(second.endState.actionProgress[1].single.length, 5);
  state.party[1].charge = 100;
  const charge = turn(setup, state, undefined, true);
  assert.equal(charge.endState.actionProgress[1].single, undefined);
  assert.equal(charge.endState.actionProgress[1].chargeActions, 1);
  assert.equal(charge.events.find(e => e.kind === "charge-attack" && e.actorPosition === 1).damage.trace.capContributions.artifactActionCap, 10);
});

test("非攻撃は手動アビでは加算せず、実際に休んだターンごとに上限まで累積", () => {
  const setup = wind(1, "no_attack_turn_end_random_buffs", "5個");
  const initial = createInitialBattleState(setup);
  const request = (state, action) => calculateBattleTurn(buildBattleTurnRequest(setup, state, "downside",
    { ...settings, weaponSkillState: { skipAttackSlots: [1] } }, action));
  let state = commit(initial, request(initial, cast(1, "222331")));
  assert.equal(state.actionState.actionProgress?.[1]?.skippedTurns ?? 0, 0);
  for (let i = 0; i < 6; i++) {
    const result = request(state);
    assert.ok(!result.events.some(e => e.actorPosition === 1 && e.kind === "normal"));
    state = commit(state, result);
  }
  const progress = state.actionState.actionProgress[1];
  assert.deepEqual(progress.stacks, { attack: 4, defense: 4, charge: 5, ability: 5, multi: 5 });
  assert.equal(progress.skippedTurns, 6);
  assert.equal(normal(turn(setup, state)).characterArtifact.normalAttackPercent, 40);
  assert.equal(turn(setup, state, cast(1, "222311")).events[0].damage.trace.capContributions.artifactActionCap, 20);
});

test("被ターゲットは回避時も加算し、3回で得た追撃は奥義を挟んでも次の通常攻撃1回のみ", () => {
  const setup = wind(1, "targeted_repeatedly_element_echo_once", "3回");
  setup.request.enemy.name = "ユーズド・木人";
  setup.request.enemy.attack = 10000;
  let state = createInitialBattleState(setup);
  const hp = state.party[1].hp;
  for (let i = 1; i <= 3; i++) {
    const result = calculateBattleTurn(buildBattleTurnRequest(setup, state, "downside",
      { ...settings, reactionSettings: { target: "1", dodge: { 1: 100 } } }));
    assert.equal(normal(result).characterArtifact.actions.echo, 0);
    state = applyGeneratedTurn(state, result, [], { enemyAttack: { damage: 100 } });
    assert.equal(state.actionState.actionProgress[1].targetedTurns, i);
    assert.equal(state.party[1].hp, hp);
  }
  state.party[1].charge = 100;
  state = commit(state, turn(setup, state, undefined, true));
  const result = turn(setup, state);
  assert.equal(normal(result).characterArtifact.actions.echo, 20);
  assert.equal(normal(turn(setup, commit(state, result))).characterArtifact.actions.echo, 0);
});

test("OD特殊技の10hitをバリアで全吸収しても被ターゲットは1回だけ", () => {
  const setup = wind(1, "targeted_repeatedly_element_echo_once", "3回");
  setup.request.enemy.name = "ユーズド・木人";
  setup.request.enemy.attack = 10000;
  const initial = createInitialBattleState(setup);
  const state = commit(initial, turn(setup, initial, cast(1, "222331")));
  state.actionState.enemyCt = { current: 3, max: 3 };
  state.party[1].shield = { amount: 1000000, expiresOnTurn: 2 };
  const attack = calculateBattleTurn(buildBattleTurnRequest(setup, state, "downside",
    { ...settings, reactionSettings: { target: "1", dodge: { 1: 0 } } }));
  const next = applyGeneratedTurn(state, attack, [], { rollEnemyAttack: true, fixedMode: "overdrive" });
  assert.equal(next.events.filter(e => e.kind === "enemy-damage").length, 10);
  assert.ok(next.party[1].shield.amount < state.party[1].shield.amount);
  assert.equal(next.party[1].hp, state.party[1].hp);
  assert.equal(next.actionState.actionProgress[1].targetedTurns, 1);
});

test("SA後の強化は指定個数を重複なしで抽選し、DAでは更新しない", () => {
  const setup = wind(1, "single_attack_random_buffs", "3個");
  const initial = createInitialBattleState(setup);
  const result = calculateBattleTurn(buildBattleTurnRequest(setup, initial, "normal", settings), () => 0.5);
  const buffs = result.endState.actionProgress[1].single;
  assert.equal(buffs.length, 3);
  assert.equal(new Set(buffs).size, 3);
  const state = commit(initial, result);
  const da = calculateBattleTurn(buildBattleTurnRequest(setup, state, "normal",
    { ...settings, characters: { 1: { rates: exampleRates(2) } } }));
  assert.equal(da.endState.actionProgress[1].single, undefined);
});

function tempestSetup() {
  const setup = wind(2, "debuff_ability_enemy_damage_taken_up", "+20%");
  const initial = createInitialBattleState(setup);
  const state = commit(initial, turn(setup, initial, cast(1, "222331")));
  state.actionState.gale.level = 7;
  return { setup, state };
}
test("弱体アビAFは弱体付きの赤アビで発動せず、青アビの全20hitの後に2回分だけ付与", () => {
  const red = wind(1, "debuff_ability_enemy_damage_taken_up", "+20%");
  assert.equal(turn(red, createInitialBattleState(red), cast(1, "222311")).endState.artifactTaken, undefined);
  const ilsaSetup = dark("3040456000", "debuff_ability_enemy_damage_taken_up", "+20%");
  assert.equal(turn(ilsaSetup, createInitialBattleState(ilsaSetup), ilsa(2)).endState.artifactTaken, undefined);
  const { setup, state } = tempestSetup();
  const tempest = turn(setup, state, cast(2, "220181"));
  const body = packets(tempest);
  assert.equal(body.length, 20);
  const applied = applyGeneratedTurn(state, tempest, body);
  assert.equal(applied.enemy.hp, state.enemy.hp - body.reduce((n, p) => n + p.damage, 0));
  assert.deepEqual(applied.actionState.artifactTaken, { percent: 20, remaining: 2 });
  assert.equal(applied.actionState.abilityProgress[2].uses, 1);
  assert.match(applied.enemy.debuffs.find(d => d.name.startsWith("AF・")).remaining, /2回/);
  const anila = turn(setup, applied, cast(1, "222311"));
  const hits = anila.events.filter(e => e.kind === "manual-ability").flatMap(e => automaticAbilityPackets(e, "downside", Math.random, 20));
  const next = applyGeneratedTurn(applied, anila, hits);
  assert.equal(next.actionState.artifactTaken, undefined);
  assert.equal(next.enemy.hp, applied.enemy.hp - hits.reduce((n, p, i) => n + (i < 2 ? p.artifactDamage : p.damage), 0));
  assert.equal(next.events.filter(e => e.note.includes("AF被ダメージUP")).length, 2);
  assert.equal(next.enemy.debuffs.some(d => d.name.startsWith("AF・")), false);
});

test("弱体アビAFは本体の命中に依存せず、弱体無効時は付与しない。残り回数は行動間で共有", () => {
  const { setup, state } = tempestSetup();
  const request = buildBattleTurnRequest(setup, state, "downside", settings, cast(2, "220181"));
  const immune = calculateBattleTurn({ ...request, debuffSettings: { immune: 1 } });
  assert.equal(immune.endState.artifactTaken, undefined);
  const missed = calculateBattleTurn({ ...request, debuffSettings: { enemyResistance: 100 } });
  const applied = commit(state, missed);
  const after = applyGeneratedTurn(applied, turn(setup, applied), [
    { kind: "damage", actorPosition: 0, damage: 0 }, { kind: "charge-attack", actorPosition: 1, damage: 1000 },
  ]);
  assert.equal(after.actionState.artifactTaken.remaining, 1);
  assert.equal(after.enemy.hp, applied.enemy.hp - 1200);
  const next = applyGeneratedTurn(after, turn(setup, after), [
    { kind: "pursuit", actorPosition: 3, damage: 2000 }, { kind: "damage", actorPosition: 3, damage: 1000 },
  ]);
  assert.equal(next.enemy.hp, after.enemy.hp - 3400);
  assert.equal(next.actionState.artifactTaken, undefined);
});

function lennahSetup(slot = 1) {
  const setup = wind(slot, "healing_ability_next_ally_echo", "+16%");
  const actor = setup.request.deckConfig.characters[slot - 1];
  setup.request.deckConfig.characters[slot - 1] = { characterId: "wind-ssr-lena-wind", position: "front", slot,
    level: 80, attackOverride: 20000, hpOverride: 4000, nameHint: "レナ", elementCode: "4", artifact: actor.artifact };
  return setup;
}
test("回復アビAFは解除対象がなくても隣だけに付与、奥義では消費せず、次の通常1行動に適用", () => {
  const setup = lennahSetup();
  const initial = createInitialBattleState(setup);
  const result = turn(setup, initial, cast(1, "espoir"));
  const state = applyGeneratedTurn(initial, result, result.events);
  assert.deepEqual(state.actionState.healingEchoes, { 2: 16 });
  assert.equal(state.actionState.abilityProgress[1].uses, 1);
  assert.throws(() => turn(setup, state, cast(1, "espoir")), /あと3T/);
  const nextTurn = (s, charge) => calculateBattleTurn(buildBattleTurnRequest(setup, s, "downside",
    { ...settings, reactionSettings: { passiveAllies: true } }, undefined, charge));
  state.party[2].charge = 100;
  const charge = nextTurn(state, true);
  assert.deepEqual(charge.endState.healingEchoes, { 2: 16 });
  const saved = serializeBattleSession(setup, state, [initial], settings, "downside");
  assert.deepEqual(restoreBattleSession(saved, setup, initial).state.actionState.healingEchoes, { 2: 16 });
  const attack = nextTurn(commit(state, charge), false);
  assert.deepEqual(attack.events.filter(e => e.healingEcho).map(e => [e.actorPosition, e.healingEcho, e.bodyHitCount]), [[2, 16, 9]]);
  assert.equal(attack.endState.healingEchoes, undefined);
});
test("回復アビAFは隣の戦闘不能・末尾を飛ばさず、主人公や次々枠には渡さない", () => {
  for (const slot of [1, 3]) {
    const setup = lennahSetup(slot);
    const initial = createInitialBattleState(setup);
    initial.party[2].hp = 0;
    assert.equal(turn(setup, initial, cast(slot, "espoir")).endState.healingEchoes, undefined);
  }
});

test("回復アビAFは弱体を各1個解除し、被ターゲットの1回追撃と重複せず両方消費", () => {
  const setup = lennahSetup();
  setup.request.deckConfig.characters[1].artifact = { skills: [skill("targeted_repeatedly_element_echo_once", "3回")] };
  const initial = createInitialBattleState(setup);
  for (const ally of initial.party) ally.debuffs.push({ name: "毒" }, { name: "暗闇" });
  const castResult = turn(setup, initial, cast(1, "espoir"));
  const state = applyGeneratedTurn(initial, castResult, castResult.events);
  for (const ally of state.party) assert.equal(ally.debuffs.length, 1);
  assert.deepEqual(state.actionState.healingEchoes, { 2: 16 });
  state.actionState.actionProgress = { 2: { hits: 0, normalActions: 0, chargeActions: 0, skippedTurns: 0, targetedTurns: 3 } };
  const attack = calculateBattleTurn(buildBattleTurnRequest(setup, state, "downside",
    { ...settings, reactionSettings: { passiveAllies: true } }));
  const grim = attack.events.find(e => e.kind === "normal" && e.actorPosition === 2);
  assert.equal(grim.healingEcho, undefined);
  assert.equal(grim.calculation.characterArtifact.actions.echo, 20);
  assert.equal(attack.endState.actionProgress[2].spentEcho, true);
  assert.equal(attack.endState.healingEchoes, undefined);
});
