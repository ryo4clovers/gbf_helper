import assert from "node:assert/strict";
import test from "node:test";
import { quirks } from "../../../apps/web/calculator/artifactOptions.ts";
import { windExample, exampleRates } from "../../../apps/web/battle/windExample.ts";
import { automaticAbilityPackets, buildBattleTurnRequest } from "../../../apps/web/battle/battleTurnClient.ts";
import { calculateBattleTurn } from "../../../packages/battle/battleTurn.ts";
import { applyItem, createInitialBattleState, applyGeneratedTurn, serializeBattleSession, restoreBattleSession } from "../../../packages/battle/battleState.ts";
import { canShield, takeQuirkDamage, quirkStats, crestIds } from "../../../packages/battle/quirkTriggers.ts";
import { resolveCalculatorDeckConfig } from "../../../packages/calculator/deck/calculatorDeckResolver.ts";
import { characterWeaponActor } from "../../../packages/calculator/character/characterNormalAttack.ts";
import { matchesWeaponSkillActor } from "../../../packages/calculator/weapon/weaponSkillTarget.ts";

const settings = { secondsPerTurn: 15, characters: { 1: { rates: exampleRates(1) } } };
const first = { kind: "wind-ability", characterSlot: 1, abilityId: "222311" };
function fixture(key) {
  const { setup } = windExample("?example=rhomphaia-off");
  const q = quirks.find(q => q.key === key);
  setup.request.deckConfig.characters[0].artifact = { skills: q.effects.map((name, i) =>
    ({ name, slot: i + 1, skillId: "0", effectValue: q.name })) };
  return setup;
}
function turn(setup, state, action, artifactConditions) {
  return calculateBattleTurn(buildBattleTurnRequest(setup, state, "downside", { ...settings, artifactConditions }, action));
}
function commit(state, result) {
  const packets = result.events.flatMap(e => e.kind === "effect" ? [e] :
    ["charge-attack", "manual-ability"].includes(e.kind) ? automaticAbilityPackets(e, "downside") : []);
  return applyGeneratedTurn(state, result, packets);
}

test("quirk 犀牙・封印、通常攻撃+20、奥義OFFでも発動、HP消費と追撃", () => {
  const setup = fixture("fang");
  const state = createInitialBattleState(setup);
  const ally = state.party[1];
  assert.throws(() => turn(setup, state, first), /封印/);
  ally.charge = 0;
  const after = commit(state, turn(setup, state));
  const regular = windExample("?example=rhomphaia-off").setup;
  const control = createInitialBattleState(regular);
  control.party[1].charge = 0;
  assert.equal(after.party[1].charge, commit(control, turn(regular, control)).party[1].charge + 20);
  ally.charge = 100;
  const result = turn(setup, state);
  assert.ok(result.events.some(e => e.actorPosition === 1 && e.kind === "charge-attack"));
  const next = commit(state, result);
  assert.equal(next.party[1].hp, ally.hp - Math.floor(ally.maxHp * 0.3));
  const normal = turn(setup, next).events.find(e => e.kind === "normal" && e.actorPosition === 1);
  assert.equal(normal.fangEcho, true);
  assert.equal(normal.attackCount, 3);
});

test("quirk 玉石・開幕消費、瀕死判定、ガッツとバリア再付与は各1回", () => {
  const setup = fixture("gem");
  let state = createInitialBattleState(setup);
  const actor = state.party[1];
  assert.equal(actor.hp, actor.maxHp * 0.8);
  assert.equal(canShield(actor), false);
  assert.equal(actor.shield.amount, 10000);
  takeQuirkDamage(state, actor, actor.hp, Math.random);
  assert.equal(actor.hp, 1);
  assert.equal(canShield(actor), true);
  actor.shield.amount = 0;
  state = commit(state, turn(setup, state));
  assert.equal(state.party[1].shield.amount, 10000);
  state.party[1].shield.amount = 0;
  state = commit(state, turn(setup, state));
  assert.equal(state.party[1].shield.amount, 0);
  takeQuirkDamage(state, state.party[1], 1, Math.random);
  assert.equal(state.party[1].hp, 0);
});

test("quirk 小槌・開幕値を保存し1アビで全ゲージ消費、全10分岐", () => {
  const setup = fixture("mallet");
  const state = createInitialBattleState(setup, () => 0.8);
  const saved = serializeBattleSession(setup, state, [], settings, "downside");
  const restored = restoreBattleSession(saved, setup, createInitialBattleState(setup, () => 0)).state;
  assert.deepEqual(restored.party[1].quirk.opening, state.party[1].quirk.opening);
  for (let i = 0; i < 10; i++) {
    const result = turn(setup, state, first, { malletOutcome: i });
    const next = commit(state, result);
    const actor = next.party[1];
    assert.equal(actor.charge, i === 8 ? 100 : 0);
    assert.equal(actor.turnSpending.charge, state.party[1].charge);
    if (i === 0) assert.equal(actor.quirk.sharpTurn, 1);
    if (i === 1) assert.ok(result.mallet.hit.damage > 0);
    if (i === 2) assert.equal(next.enemy.bounty, 3);
    if (i === 3) assert.equal(commit(next, turn(setup, next)).turn, 12);
    if (i === 4) assert.equal(next.enemy.buffs.length, 0);
    if (i === 5) assert.ok(!turn(setup, next).events.some(e => e.kind === "normal" && e.actorPosition === 1));
    if (i === 6) assert.ok(next.party.every(m => m.quirk.cursed));
    if (i === 7) assert.doesNotThrow(() => turn(setup, next, first));
    if (i === 8) assert.ok(next.party.every(m => m.charge === 100));
    if (i === 9) assert.match(next.events[0].note, /効果なし/);
  }
});

test("quirk 明鉱・得意武器と種族の条件、加護低下、全体弱体の期限", () => {
  const setup = fixture("lantern");
  const deck = resolveCalculatorDeckConfig(setup.request.deckConfig).deck;
  const actor = characterWeaponActor(deck.characters[0]);
  assert.ok(matchesWeaponSkillActor(actor, { target: { weaponKindCode: "999" } }));
  assert.ok(matchesWeaponSkillActor(actor, { target: "primal-or-mc" }));
  assert.ok(matchesWeaponSkillActor(actor, { target: { characterType: "防御" } }));
  assert.ok(matchesWeaponSkillActor(actor, { target: { race: "ヒューマン" } }));
  assert.ok(!matchesWeaponSkillActor(characterWeaponActor(deck.characters[1]), { target: { characterType: "防御" } }));
  assert.ok(!matchesWeaponSkillActor(actor, { target: { characterSlot: 2 } }));
  assert.ok(!matchesWeaponSkillActor(actor, { protagonistOnly: true }));
  const state = createInitialBattleState(setup);
  for (const m of state.party) {
    assert.equal(quirkStats(m.quirk, 5).defense, -20);
    assert.equal(quirkStats(m.quirk, 6).taken, 0);
  }
  const boosted = deck.effectiveWeaponSkillEffects;
  assert.ok(boosted.some(e => e.appliedModifiers.some(m => m.sourcePassiveName === "幻麗の明鉱" && m.amountPercent === -50)));
  delete setup.request.deckConfig.characters[0].artifact;
  const control = resolveCalculatorDeckConfig(setup.request.deckConfig).deck.effectiveWeaponSkillEffects;
  assert.ok(boosted.some((e,i) => control[i].effectiveAmountPercent > e.effectiveAmountPercent));
});

test("quirk 紋章・満杯の刻印は除外し、5ターンの6属性攻撃後に復活不可", () => {
  const setup = fixture("crest");
  let state = createInitialBattleState(setup);
  state = commit(state, turn(setup, state));
  for (let n = 0; n < 30; n++) takeQuirkDamage(state, state.party[1], 1, () => 0);
  for (const id of crestIds) assert.equal(state.actionState.allyBuffs[1][id].count, 5);
  state = commit(state, turn(setup, state));
  assert.equal(state.party[1].quirk.crestStart, state.turn);
  let previous = 0;
  for (let n = 1; n <= 5; n++) {
    const result = turn(setup, state, undefined, { crestPlain: 123456 });
    assert.equal(result.crestPackets.length, n === 5 ? 7 : 6);
    assert.ok(result.crestPackets[0].damage > previous);
    previous = result.crestPackets[0].damage;
    state = commit(state, result);
  }
  assert.ok(state.events.some(e => e.amount === 123456));
  assert.equal(state.party[1].hp, 0);
  assert.equal(applyItem(state, { scope: "all", fullHeal: true }).party[1].hp, 0);
});

test("quirk 犀牙・敵特殊技後の回復と解除、奥義ダメージと上限の累積", () => {
  const setup = fixture("fang");
  const state = createInitialBattleState(setup);
  state.enemy.attacks = true;
  const ally = state.party[1];
  ally.hp = 3000;
  ally.debuffs = [{ name: "弱体", removable: true }];
  const generated = turn(setup, state);
  generated.enemyCtBeforeAction = { max: 3, current: 3 };
  generated.endState.enemyCt = { max: 3, current: 0 };
  const after = applyGeneratedTurn(state, generated, []);
  assert.equal(after.party[1].hp, 3000 + Math.floor(ally.maxHp / 10));
  assert.equal(after.party[1].debuffs.length, 0);
  assert.equal(after.party[1].quirk.stacks, 1);
  delete after.actionState.enemyCt;
  after.party[1].charge = 100;
  const ca = turn(setup, after).events.find(e => e.actorPosition === 1 && e.kind === "charge-attack");
  assert.equal(ca.damage.trace.damageContributions.fang, 10);
  assert.equal(ca.damage.trace.capContributions.fang, 5);
});

test("quirk 玉石・HP25%より上では残量を維持し、25%から吸収する", () => {
  const setup = fixture("gem");
  const state = createInitialBattleState(setup);
  state.enemy.attacks = true;
  const ally = state.party[1];
  ally.maxHp = 10000;
  function hit(hp) {
    ally.hp = hp;
    const generated = turn(setup, state);
    generated.incomingAttack = { slot: 1, mode: "downside" };
    return applyGeneratedTurn(state, generated, [], { enemyAttack: { damage: 100 } }).party[1];
  }
  const high = hit(2501), red = hit(2500);
  assert.equal(high.hp, 2401);
  assert.equal(high.shield.amount, 10000);
  assert.equal(red.hp, 2500);
  assert.equal(red.quirk.barrierUsed, true);
  ally.quirk.barrierUsed = true;
  assert.equal(hit(2500).shield.amount, 9900);
});
