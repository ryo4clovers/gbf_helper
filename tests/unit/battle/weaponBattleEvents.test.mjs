import { calculateDamageAttenuation } from "../../../packages/calculator/damage/common/damageAttenuationCalculator.ts";
import { calculateChainBurst } from "../../../packages/calculator/damage/common/chainBurst.ts";
import { calculateNormalAttackFromRequest as calc } from "../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { simulateTurn } from "../../../apps/web/battle/simulation.ts";
import { defaultActionSeconds } from "../../../packages/battle/battleTime.ts";
import { calculations } from "../../../apps/server/routes/calculations.ts";
import { automaticAbilityPackets, buildBattleTurnRequest } from "../../../apps/web/battle/battleTurnClient.ts";
import { windExample, exampleRates } from "../../../apps/web/battle/windExample.ts";
import { createInitialBattleState, applyGeneratedTurn, serializeBattleSession, restoreBattleSession } from "../../../packages/battle/battleState.ts";
import { calculateBattleTurn } from "../../../packages/battle/battleTurn.ts";
import { bodyDamageForMultiplier } from "../../../packages/battle/battleHitDamage.ts";
import { rollCharacterCritical } from "../../../packages/battle/windAbilityCasts.ts";
import { characterMultiattackRates } from "../../../packages/calculator/character/characterMultiattack.ts";
import { importCharacterLimitBonuses } from "../../../packages/calculator/character/characterNormalAttack.ts";
import { enmityLimitBonusPercent } from "../../../packages/calculator/character/characterLimitBonuses.ts";
import { createWeaponSkillDirectory } from "../../../packages/calculator/catalog/weaponSkillDirectory.ts";

import { debuffChance, debuffRoll, activeDebuffs, cleanseLatest, debuffAmount, putDebuff, removableEnemyDebuff } from "../../../packages/battle/battleDebuffs.ts";
import { resolveCalculatorDeckConfig } from "../../../packages/calculator/deck/calculatorDeckResolver.ts";
import { calculateOtherWeaponSkills } from "../../../packages/calculator/weapon/otherWeaponSkillCalculator.ts";
import { createSelectableJobCatalog } from "../../../packages/calculator/catalog/jobCatalogView.ts";
import { planDebuffs } from "../../../packages/battle/weaponDebuffs.ts";

import { selectEnemyTarget } from "../../../packages/battle/incomingAttack.ts";
import { grantEcho, grantRhomphaia, rhomphaiaEffects, rhomphaiaStatuses, countActiveBuffs } from "../../../packages/battle/weaponBuffs.ts";
import { prepareAssassin, finishAssassin, sharpSource } from "../../../packages/battle/weaponAssassin.ts";

const directory = createWeaponSkillDirectory();
const settings = { characters: {}, secondsPerTurn: 15 };
function battle(...ids) {
  const deck = {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    weapons: ids.map((id, i) => ({
      weaponId: directory.find(s => s.id === String(id)).weapons[0].id, slot: i + 1, position: i ? "grid" : "main",
      ...([475,478,479,638].includes(id) ? {level:100,uncapLevel:3,skillLevel:10} : {level:150,uncapLevel:4,skillLevel:15}),
      attackOverride: 2000, hpOverride: 200,
    })),
    characters: [], summons: [],
  };
  const setup = { protagonistMaxHp: 10000, enemyMaxHp: 1e9, request: {schemaVersion:1,deckConfig:deck,
    enemy:{ name:"ユーズド・木人", elementCode:"5", defense:10, maxHp:1e9, attack:10000 } } };
  const state = createInitialBattleState(setup);
  state.party[0].charge = 0; // Isolate battle gains from the starting crew bonus.
  return { setup, state, deck };
}
function step(t, {mode="downside", damage=300, random=()=>0, inputs, patch}={}) {
  const request = buildBattleTurnRequest(t.setup, t.state, mode, { ...settings, weaponSkillState: inputs });
  const generated = calculateBattleTurn({ ...request, ...patch }, random);
  // Only apply effects here: isolate counter damage from player attack damage.
  t.state = applyGeneratedTurn(t.state, generated, generated.events.filter(e=>e.kind==="effect"),
    {enemyAttack:{damage}, random});
  return generated.events.filter(e=>e.kind==="normal").map(e=>e.calculation);
}
// Exercise the Web packet path with the same two local routes as the real simulation.
function localSimulation(ctx) {
  const calls = [];
  ctx.mock.method(globalThis, "fetch", async (url, options) => {
    const result = calculations.get(url)(JSON.parse(options.body));
    calls.push({ url, result });
    return new Response(JSON.stringify(result));
  });
  return async (t, weaponSkillState, mode = "downside", action, charge = false) => {
    calls.length = 0;
    t.state = (await simulateTurn(t.setup, t.state, mode, { ...settings, ...t.settings, weaponSkillState }, action, charge)).next;
    return calls.map(c => c.result);
  };
}
test("Crest Discharge and Chaser stack, with only the superior echo changing element and expiring on T4",async ctx=>{
  const run=localSimulation(ctx);
  const t=battle();
  Object.assign(t.deck.protagonist,{jobId:"130501",jobLevel:50,elementCode:"4",abilityIds:["467","202941"]});
  t.setup.request.enemy.elementCode="1";
  t.state=createInitialBattleState(t.setup);
  t.state.enemy.attacks=false;
  const cast=abilityId=>run(t,undefined,"downside",{kind:"weapon-ability",abilityId});
  await cast("origin1-wizard-origin:fixed:1");
  Object.values(t.state.actionState.allyBuffs[0])[0].count=5;
  await cast("467");
  await cast("202941");
  const first=(await run(t))[0].events.find(e=>e.kind==="normal");
  assert.equal(first.pursuitHitCount,6);
  assert.equal(first.calculation.superiorEcho?.elementCode,"2");
  const hits=note=>t.state.events.filter(e=>e.amount && e.note?.includes(note));
  assert.equal(hits("魔紋解放・弱点属性追撃").length,3);
  assert.equal(hits("自属性追撃20%").length,3);
  assert.ok(Math.abs(hits("魔紋解放・弱点属性追撃")[0].amount)>Math.abs(hits("自属性追撃20%")[0].amount));
  grantEcho(t.state.actionState.allyBuffs[0],"222341",2,1);
  const second=(await run(t))[0].events.find(e=>e.kind==="normal");
  assert.equal(second.calculation.anilaEcho,true);
  assert.equal(second.calculation.crestEcho,undefined);
  assert.equal(second.pursuitHitCount,2*second.bodyHitCount);
  const third=(await run(t))[0].events.find(e=>e.kind==="normal");
  assert.equal(third.calculation.crestEcho,true);
  assert.equal(third.calculation.anilaEcho,undefined);
  const last=(await run(t))[0].events.find(e=>e.kind==="normal");
  assert.equal(last.pursuitHitCount,0);
  assert.equal(last.calculation.superiorEcho,undefined);
});

test("Ballroom stacks independently with an existing skill echo, then expires before T7",async ctx=>{
  const run=localSimulation(ctx);
  const t=battle();
  Object.assign(t.deck.protagonist,{jobId:"280301",elementCode:"4",abilityIds:["201051"]});
  t.state=createInitialBattleState(t.setup);
  t.state.enemy.attacks=false;
  await run(t,undefined,"downside",{kind:"weapon-ability",abilityId:"201051"});
  const state=t.state.actionState;
  state.statBuffs=(state.statBuffs??[]).filter(b=>b.frame!=="partyEcho");
  (state.statBuffs??=[]).push({frame:"partyEcho",slot:0,status:"1383",amount:20,expiresOnTurn:8});
  for(let turn=1;turn<=7;turn++){
    const normal=(await run(t))[0].events.find(e=>e.kind==="normal");
    assert.equal(normal.pursuitHitCount,normal.bodyHitCount*(turn<=6?2:1));
    assert.equal(normal.calculation.abilityPursuitDamage.effectivePursuitPercentage,20);
    const hits=t.state.events.filter(e=>e.turn===turn&&e.amount&&e.note?.includes("ボールルーム"));
    assert.equal(hits.length,turn<=6?normal.bodyHitCount:0);
  }
});

test("Chaos Ruler: Demolish stacks with class and master growth only on MC, including incoming resistance",()=>{
  const t=battle();
  const input=t.setup.request;
  Object.assign(input.enemy,{name:"ユーズド・木人",attack:2000});
  for(const [jobId,level,ml,success,resistance] of [
    ["150301",1,0,13,7],["150301",20,0,29,13],["150301",20,30,53,28],
    ["110401",14,0,0,0],["110401",15,0,0,30],
  ]){
    Object.assign(t.deck.protagonist,{jobId,jobLevel:level,masterLevel:ml});
    const deck=resolveCalculatorDeckConfig(t.deck).deck;
    const plan=roll=>planDebuffs(deck,{turn:1},input,{enemyResistance:50,incomingChance:100},0,"normal",()=>roll,new Map(),new Set());
    const boundary=(80+success)/200;
    assert.equal(plan(boundary-.001).jobLands(80),true,jobId+" Lv"+level);
    assert.equal(plan(boundary).jobLands(80),false);
    assert.equal(plan(.4).landsCharacterAbility(80),false);
    assert.equal(plan(0).defense.incoming,100-resistance);
    const incoming=calculateBattleTurn(buildBattleTurnRequest(t.setup,createInitialBattleState(t.setup),"downside",{
      ...settings,reactionSettings:{target:"0"},debuffSettings:{incomingChance:100},
    })).incomingAttack;
    assert.equal(incoming.incomingChance,100-resistance);
  }
});

test("Sabotage adds only the entered bonus to the protagonist before resistance, separately from growth",()=>{
  const t=battle();
  for(const [jobId,growth,added] of [["150001",10,5],["150101",15,5],["150201",20,5],["150301",29,0],["100301",0,0]]){
    Object.assign(t.deck.protagonist,{jobId,jobLevel:20,masterLevel:0});
    const deck=resolveCalculatorDeckConfig(t.deck).deck;
    const plan=(roll,sabotage)=>planDebuffs(deck,{turn:1},t.setup.request,
      {enemyResistance:50,bonus:3,sabotage},0,"normal",()=>roll,new Map(),new Set());
    const threshold=(80+growth+3+added)/200;
    assert.equal(plan(threshold-.001,5).jobLands(80),true,jobId);
    assert.equal(plan(threshold,5).jobLands(80),false,jobId);
    assert.equal(plan(threshold-.001,undefined).jobLands(80),!added,jobId);
    assert.equal(plan(.4,5).landsCharacterAbility(80),false);
  }
});


test("MC debuff LB: applies only to the caster and defender, separate from weapon, growth and additional input",()=>{
  const t=windBuffParty();
  const input=t.setup.request;
  Object.assign(input.enemy,{name:"ユーズド・木人",attack:2000});
  const p=input.deckConfig.protagonist;
  const incoming=target=>calculateBattleTurn(buildBattleTurnRequest(t.setup,createInitialBattleState(t.setup),"downside",{
    ...settings,...t.settings,reactionSettings:{target},debuffSettings:{incomingChance:100}
  })).incomingAttack.incomingChance;
  const self=incoming("0"), ally=incoming("1");
  const plan=()=>planDebuffs(resolveCalculatorDeckConfig(input.deckConfig).deck,{turn:1},input,
    {bonus:2,enemyResistance:50},0,"normal",()=>.45,new Map(),new Set());
  const base=plan().jobDebuffChance(50);
  for(const [level,accuracy,resistance] of [[1,3,2],[2,7,6],[3,13,10],[0,0,0]]) {
    p.otherLimitBonusLevels={"8":level,"92":level,"7":level,"104":level};
    const rates=calc(input).result.otherWeaponSkills;
    assert.equal(rates.debuffSuccess?.limitBonusPercent??0,accuracy);
    assert.equal(rates.debuffResistance.limitBonusPercent??0,resistance);
    assert.equal(plan().jobDebuffChance(50),base+accuracy/2);
    assert.equal(plan().landsCharacterAbility(80),false);
    assert.equal(incoming("0"),self-resistance);
    assert.equal(incoming("1"),ally);
  }
});

const auto = result => result.events.filter(e => e.weaponSkillId);

test("normal procs run once per action, respect HP and TA, and use the actor's real job", async ctx => {
  const run = localSimulation(ctx);
  for (const hp of [4999, 5000]) {
    const t = battle(2353);
    t.state.party[0].hp = hp;
    const [result] = await run(t, undefined, "upside");
    assert.equal(auto(result).length, Number(hp === 5000));
    if (hp === 4999) continue;
    const e = result.events[1];
    assert.equal(result.events[0].attackCount, 3);
    assert.equal(e.weaponSkillId, "2353");
    assert.equal(e.hitCount, 6);
    assert.equal(e.damage.trace.damageContributions.jobLevel, 0);
    assert.equal(e.damage.trace.capContributions.jobLevelCap, 0);
    assert.equal(e.damage.attenuationEvidence.status, "候補");
    assert.equal(e.damage.predictions.length, 101);
    assert.equal(t.state.events.filter(x => x.kind === "automatic-ability").length, 6);
    assert.equal(t.state.actionState.weaponLevels.burn, 1);
  }
  const lancer = battle(2353);
  Object.assign(lancer.deck.protagonist, {jobId:"190501",jobLevel:40});
  lancer.state.enemy.attacks = false;
  await run(lancer);
  const previous = lancer.state.actionState.mythicalLancerLevel;
  lancer.state.actionState.protagonistHitCount = 36;
  await run(lancer);
  assert.equal(lancer.state.actionState.mythicalLancerLevel, previous + 1);
  for (const [oathmarked, mode, count] of [[false,"upside",0],[true,"downside",0],[true,"upside",1]]) {
    const [g] = await run(battle(2588), { oathmarked }, mode);
    assert.equal(auto(g).length, count);
    if (count) assert.equal(auto(g)[0].damage.trace.intrinsicMultiplier, 2);
  }
});

test("the seventh burn stack triggers recovery immediately. A turn-end observation overrides the estimate", async ctx => {
  const run = localSimulation(ctx);
  const t = battle(2353);
  t.state.party[0].hp = 7000;
  t.state.enemy.attacks = false;
  await run(t, {burn:6});
  assert.equal(t.state.party[0].hp, 7000);
  await run(t);
  assert.equal(t.state.actionState.weaponLevels.burn, 7);
  assert.equal(t.state.enemy.debuffs.filter(e => e.name === "火傷Lv7").length,1);
  assert.equal(t.state.actionState.weaponDebuffs.find(e=>e.kind==="singed").count,7);
  assert.equal(t.state.events.filter(e=>e.actor==="火傷" && e.amount===70000).length,1);
  assert.equal(t.state.party[0].hp, 7575);
  await run(t, {burn:10});
  await run(t);
  assert.equal(t.state.actionState.weaponLevels.burn, 10);
  await run(t,{burn:0});
  assert.ok(!t.state.actionState.weaponDebuffs.some(e=>e.kind==="singed"));
  assert.ok(!t.state.enemy.debuffs.some(e=>e.name.startsWith("火傷")));
  t.settings={debuffSettings:{immune:1}};
  await run(t);
  assert.equal(t.state.actionState.weaponLevels.burn,0);
});

test("turn-end procs check HP and actual damage after enemy attacks including shield absorption", async ctx => {
  const run = localSimulation(ctx);
  const probe = battle(1663);
  probe.setup.request.enemy.attack = 1000;
  await run(probe);
  const loss = 10000 - probe.state.party[0].hp;
  assert.ok(loss > 0 && loss <= 2000);
  for (const hp of [7999,8000]) {
    const t = battle(1663);
    t.setup.request.enemy.attack = 1000;
    t.state.party[0].hp = hp + loss;
    const [,end] = await run(t);
    assert.equal(t.state.party[0].hp, hp);
    assert.equal(auto(end)[0]?.hitCount ?? 0, hp === 8000 ? 4 : 0);
  }
  for (const id of [1820,2949]) {
    const t = battle(id);
    t.setup.request.enemy.attack = 1000;
    t.state.enemy.buffs = [{ removable:false }, {name:"first"}, {name:"second"}];
    assert.equal(auto((await run(t))[1]).length,0);
    t.state.party[0].shield = {amount:10000,expiresOnTurn:4};
    const [,end] = await run(t);
    const [e] = auto(end);
    if (id === 1820) {
      assert.equal(e.hitCount,4);
      assert.equal(e.damage.trace.intrinsicMultiplier,.8);
    } else {
      assert.equal(e.damage,null);
      assert.equal(t.state.damageCompleteness,"partial");
      assert.ok(t.state.events.some(e => e.kind === "unresolved" && e.amount === null));
      assert.deepEqual(t.state.enemy.buffs,[{removable:false},{name:"second"}]);
    }
  }
});

const sharpNormals = g => g.events.filter(e=>e.kind==="normal").map(e=>e.calculation);
const raw = r => r.baseDamage.articleTrace.prePostCapDamage;
const normalProfile = r => r.bodyDamageAttenuation.profile.id;
function lightning(level = 250, ...extra) {
  const t = battle(1930,...extra);
  Object.assign(t.deck.weapons[0],{level,uncapLevel:level>200?6:4,skillLevel:level>200?25:15});
  t.state.enemy.attacks=false;
  return t;
}

test("Rhomphaia limits buffs to living Wind frontliners and refreshes without stacking", () => {
  const state = {};
  const deck = { protagonist: { elementCode: "4" }, characters: [
    {position:"front",slot:1,elementCode:"4"}, {position:"front",slot:2,elementCode:"3"},
    {position:"front",slot:3,elementCode:"4"}, {position:"back",slot:4,elementCode:"4"},
  ] };
  grantRhomphaia(state,deck,3,1,[3]);
  assert.deepEqual(Object.keys(state.allyBuffs),["0","1"]);
  assert.deepEqual(rhomphaiaEffects(state,1,1,1e9),{abilityNormalPursuitPercent:15});
  grantRhomphaia(state,deck,4,2,[3]);
  grantRhomphaia(state,deck,5,3,[3]);
  assert.deepEqual(rhomphaiaEffects(state,1,6,240000,{abilityNormalPursuitPercent:20}), {
    abilityNormalPursuitPercent:20, criticalDamageBonusPercent:30, criticalSupplementalDamage:2400,
  });
  assert.equal(countActiveBuffs(state,{slot:1},6),3);
  assert.deepEqual(rhomphaiaStatuses(state,1,6).map(s => s.status), ["1383", "1279", "6622"]);
  assert.deepEqual(rhomphaiaEffects(state,1,7,1e9),{});
  assert.equal(rhomphaiaStatuses(state,1,7).length,0);
});

test("Rhomphaia gates Majesty per slot at Lv150 and MC defense ignore at Lv210", () => {
  for (const level of [149,150,200,209,210]) {
    const t = lightning(level);
    if (level === 200) Object.assign(t.deck.weapons[0], { uncapLevel: 5, skillLevel: 20 });
    const result = resolveCalculatorDeckConfig(t.deck);
    const effects = result.deck.effectiveWeaponSkillEffects;
    const majesty = effects.filter(e=>e.sourceSkillId==="1231");
    assert.equal(majesty.length,level >= 150 ? 2 : 0);
    assert.ok(!result.issues.some(i=>i.message.includes("終末の神器")));
    if (level === 200) assert.deepEqual(majesty.map(e=>e.baseAmountPercent),[20,20]);
    assert.equal(effects.find(e=>e.kind==="enemy-defense-ignore")?.effectiveAmountPercent ?? 0,level>=210 ? 20 : 0);
    assert.ok(!effects.some(e=>e.sourceSkillId==="3005"));
  }
});

test("Rhomphaia Lv200 reproduces 26 turns of gauge, buffs and TA packets, including restore", async ctx => {
  const run = localSimulation(ctx);
  const t = lightning(200);
  Object.assign(t.deck.weapons[0], { uncapLevel: 5, skillLevel: 20, attackOverride: 3579, hpOverride: 401 });
  Object.assign(t.deck.protagonist, { jobId: "110301", completedJobIds: ["250201"] });
  t.setup.request.enemy.elementCode = "3";
  t.state = createInitialBattleState(t.setup);
  t.state.enemy.attacks = false;
  t.state.party[0].charge = 30;
  const initial = structuredClone(t.state);
  const gauge = [58,86,100,0,28,56,84,100,0,28,56,84,100,0,28,56,84,100,0,28,56,84,100,0,28,56];
  for (let turn = 1; turn <= gauge.length; turn++) {
    const [g] = await run(t, undefined, "downside", undefined, true);
    const action = g.events.find(e => e.kind === "normal" || e.kind === "charge-attack");
    const sinceCharge = turn < 4 ? Infinity : (turn - 4) % 5;
    assert.equal(t.state.party[0].charge, gauge[turn-1], "turn " + turn);
    assert.equal(t.state.actionState.assassin.level, turn < 4 ? 1 : 2);
    assert.deepEqual(Object.keys(t.state.actionState.allyBuffs?.[0] ?? {}).sort(),
      sinceCharge <= 2 ? ["1279","1383","6622"] : []);
    if (sinceCharge === 0) {
      assert.equal(action.name, "奔霆の槍刃");
      assert.equal(action.damage.criticalDamageBonusPercent, 0);
      continue;
    }
    const enhanced = sinceCharge <= 3;
    assert.equal(action.bodyHitCount, 9);
    assert.equal(action.pursuitHitCount, enhanced ? 9 : 0);
    assert.equal(action.calculation.abilityPursuitDamage?.effectivePursuitPercentage ?? 0, enhanced ? 15 : 0);
    assert.equal(action.calculation.protagonistNormalAttackSupport.criticalDamageBonusPercent, enhanced ? 30 : 0);
    assert.equal(action.calculation.bodyDamageAttenuation.criticalHitBonus?.supplementalDamage ?? 0, enhanced ? 50000 : 0);
    assert.equal(normalProfile(action.calculation), turn === 1 ? "normal-attack-assassin" : "normal-attack-standard");
    if (turn === 5) t.state = restoreBattleSession(serializeBattleSession(t.setup,t.state,[],settings,"downside"),t.setup,initial).state;
  }
});

test("1831 skips only selected Wind slots, survives save/restore, and is spent on one normal action", async ctx => {
  const run = localSimulation(ctx);
  const t=battle(1831);
  t.state.enemy.attacks=false;
  const initial=structuredClone(t.state);
  assert.equal(sharpNormals((await run(t,{skipAttackSlots:[0]}))[0]).length,0);
  assert.deepEqual(t.state.actionState.assassin.once,[0]);
  t.state=restoreBattleSession(serializeBattleSession(t.setup,t.state,[],settings,"downside"),t.setup,initial).state;
  const [boost]=sharpNormals((await run(t))[0]);
  const [plain]=sharpNormals((await run(t))[0]);
  assert.equal(raw(boost),raw(plain)*2);
  assert.deepEqual(boost.bodyDamageAttenuation.profile.lines.map(l=>l.threshold),[1000000,1200000,1300000,1500000]);
  assert.equal(normalProfile(plain),"normal-attack-standard");
  const water=battle(1827,1831);
  assert.equal(step(water,{inputs:{attacked:false}}).length,1);
  assert.deepEqual(water.state.actionState.assassin.once,[]);
});

test("1831 main charge forces a rest, then boosts the next charge by 2/3 with a 500k threshold shift", async ctx => {
  const t=battle(1831);
  t.state.enemy.attacks=false;
  const run=localSimulation(ctx);
  const charge=async()=>{
    t.state.party[0].charge=100;
    const [g]=await run(t,undefined,"downside",undefined,true);
    return g.events.find(e=>e.kind==="charge-attack")?.damage.trace;
  };
  const first=await charge();
  assert.equal(await charge(),undefined);
  assert.equal(t.state.party[0].charge,100);
  const next=await charge();
  assert.ok(Math.abs(next.commonPreAbilityDamage/first.commonPreAbilityDamage-5/3)<1e-9);
  assert.equal(next.attenuation.lines[0].threshold-first.attenuation.lines[0].threshold,500000);
  assert.deepEqual(t.state.actionState.assassin.once,[]);
});

test("1831 survives a non-damaging cast and is consumed by a damage ability without advancing the turn",async ctx=>{
  const run=localSimulation(ctx);
  const t=withAbilities(battle(1831),"130401","201861");
  await run(t,{attacked:false});
  await run(t,undefined,"downside",use("201861"));
  assert.deepEqual(t.state.actionState.assassin.once,[0]);
  const [g]=await run(t,undefined,"downside",use("class5-manadiver:fixed:1"));
  assert.deepEqual(t.state.actionState.assassin.once,[]);
  assert.equal(t.state.turn,2);
  const [normal]=sharpNormals((await run(t))[0]);
  assert.equal(g.events.find(e=>e.kind==="manual-ability").damage.trace.commonPreAbilityDamage,2*raw(normal));
  assert.equal(normalProfile(normal),"normal-attack-standard");
});

function windParty() {
  const t = lightning(200);
  Object.assign(t.deck.weapons[0], { uncapLevel: 5, skillLevel: 20, attackOverride: 3579, hpOverride: 401 });
  for (const slot of [2, 3]) t.deck.weapons.push({ weaponId: "1040022000", position: "grid", slot, level: 150, uncapLevel: 4, skillLevel: 15 });
  t.deck.summons = [{ slot: 1, position: "main", summonId: "2040098000", level: 250, uncapLevel: 6 }];
  t.setup.request.supportSummon = { summonId: "2040098000" };
  Object.assign(t.deck.protagonist, { jobId: "110301", completedJobIds: ["250201"] });
  t.setup.request.modifiers = { chainBurstPerformancePercent: 5 };
  t.deck.protagonist.memorialItems = { includeExtinctionCrestInLocalResults: true, items: { "9016": { enabled: true } } };
  t.deck.characters = ["wind-ssr-anila-summer", "3040261000", "wind-ssr-narmaya-grand"].map((characterId, i) =>
    ({ slot: i + 1, characterId, position: "front", level: 80, uncapLevel: 4, elementCode: "4", displayedStatMode: "auto" }));
  t.setup.request.enemy.elementCode = "3";
  t.state = createInitialBattleState(t.setup);
  t.state.enemy.attacks = false;
  assert.deepEqual(t.state.party.map(m => m.charge),[30,40,30,30]);
  return t;
}

const windCast = (abilityId, characterSlot) => ({ kind: "wind-ability", abilityId, characterSlot });
function windBuffParty() {
  const { setup } = windExample("?example=rhomphaia-off");
  const state = createInitialBattleState(setup);
  return { setup, state, settings: { characters: { 1: { rates: exampleRates(1) } } } };
}

test("job completion caps replace imported totals, respect Class V and stay on the protagonist", () => {
  const { setup: { request } } = windBuffParty();
  const jobs = createSelectableJobCatalog().jobs;
  const id = name => jobs.find(j => j.name === name).jobId;
  const p = request.deckConfig.protagonist;
  const caps = attacker => {
    const result = calc({ ...request, attacker }).result;
    return [result.bodyDamageAttenuation.damageCapUpPercent, result.abilityDamage?.damageCapUpPercent];
  };
  const selected = [id("メカニック"), id("ヴァイキング"), id("メカニック")];
  for (const [job, increase] of [["スパルタ", 4], ["ヴァイキング", 1]]) {
    p.jobId = id(job);
    p.completedJobIds = [];
    const baseline = caps();
    const ally = caps({ characterSlot: 1 });
    p.completedJobIds = selected;
    const expected = baseline.map(value => value + increase);
    assert.deepEqual(caps(), expected);
    assert.deepEqual(caps({ characterSlot: 1 }), ally);
    p.masterBonusDamageCapPercent = 1;
    p.nonClassVDamageCapPercent = 3;
    assert.deepEqual(caps(), expected);
    delete p.completedJobIds;
    assert.deepEqual(caps(), expected);
    p.completedJobIds = [];
    assert.deepEqual(caps(), baseline);
    delete p.masterBonusDamageCapPercent;
    delete p.nonClassVDamageCapPercent;
  }
});

test("job completion general cap also reaches protagonist charge attacks without changing ally caps", async ctx => {
  const run = localSimulation(ctx);
  async function chargeCaps(ids) {
    const t = windBuffParty();
    t.setup.request.deckConfig.protagonist.completedJobIds = ids;
    for (const ally of t.state.party) ally.charge = 100;
    const [turn] = await run(t, undefined, "downside", undefined, true);
    return [0, 3].map(slot => turn.events.find(e => e.kind === "charge-attack" && e.actorPosition === slot)
      .damage.trace.capContributions.generalCap);
  }
  const [mc, ally] = await chargeCaps([]);
  assert.deepEqual(await chargeCaps(["100401"]), [mc + 3, ally]);
});

test("job completion accuracy and resistance follow the caster and target, including manual accuracy", () => {
  const t = windBuffParty();
  const input = t.setup.request;
  const jobs = createSelectableJobCatalog().jobs;
  const id = name => jobs.find(j => j.name === name).jobId;
  const p = input.deckConfig.protagonist;
  p.completedJobIds = [id("陰陽師"), id("スマヒヒト")];
  const skills = calc(input).result.otherWeaponSkills;
  assert.equal(skills.debuffSuccess?.effectivePercent, 3);
  assert.equal(skills.debuffResistance.jobCompletionPercent, 3);
  assert.equal(skills.debuffResistance.currentJobPercent, 20); // Spartan ML30
  assert.equal(skills.debuffResistance.effectivePercent, 23);
  assert.equal(skills.incomingDebuffSuccessRateAt100Percent, 77);
  const ally = calc({ ...input, attacker: { characterSlot: 1 } }).result.otherWeaponSkills;
  assert.equal(ally.debuffSuccess, undefined);
  assert.equal(ally.incomingDebuffSuccessRateAt100Percent, 100);
  Object.assign(input.enemy, { name: "ユーズド・木人", attack: 2000 });
  const incoming = target => calculateBattleTurn(buildBattleTurnRequest(t.setup, createInitialBattleState(t.setup), "downside", {
    ...settings, ...t.settings, reactionSettings: { target }, debuffSettings: { incomingChance: 80 },
  })).incomingAttack.incomingChance;
  assert.equal(incoming("0"), 61.6);
  assert.equal(incoming("1"), 80);
  const plan = roll => planDebuffs(resolveCalculatorDeckConfig(input.deckConfig).deck, { turn: 1 },
    input, { bonus: 2, enemyResistance: 20 }, 0, "normal", () => roll, new Map(), new Set());
  // (80 + 2 + 3) * 0.8 = 68%. Allies have neither protagonist bonus.
  assert.match(plan(0.679).applyJobDebuff("mistAttack"), /成功/);
  assert.match(plan(0.68).applyJobDebuff("mistAttack"), /失敗/);
  assert.equal(plan(0.64).landsCharacterAbility(80), false);
  assert.match(plan(0.64).applyCharacterDebuff("tempestAttack", 80), /失敗/);
  p.jobId = id("ヴァイキング");
  assert.match(plan(0.66).applyJobDebuff("mistAttack"), /失敗/);
  assert.equal(calc(input).result.otherWeaponSkills.debuffResistance.effectivePercent, 3);
});

function windWithLb(...bonuses) {
  const t = windBuffParty();
  bonuses.forEach((lb, i) => Object.assign(t.setup.request.deckConfig.characters[i].limitBonuses, lb));
  t.state = createInitialBattleState(t.setup);
  return t;
}

test("wind AF: skill and charge caps and supplemental damage follow the equipped ally", async ctx => {
  const run = localSimulation(ctx);
  async function traces(equipped) {
    const t = windBuffParty();
    const [, grimnir, narmaya] = t.setup.request.deckConfig.characters;
    if (equipped) {
      grimnir.artifact = { skills: [
        { slot: 1, skillId: "0", name: "アビリティダメージ上限", effectValue: "+12%" },
        { slot: 3, skillId: "0", name: "アビリティ与ダメージ上昇", effectValue: "+15000" },
      ] };
      narmaya.artifact = { skills: [
        { slot: 3, skillId: "0", name: "奥義ダメージ上限", effectValue: "+9%" },
        { slot: 4, skillId: "0", name: "奥義与ダメージ上昇", effectValue: "+150000" },
      ] };
    }
    const [skill] = await run(t, undefined, "downside", windCast("220161", 2));
    for (const ally of t.state.party) ally.charge = 100;
    const [turn] = await run(t, undefined, "downside", undefined, true);
    return [skill.events[0].damage.trace, turn.events.find(e => e.windCharge === "narmaya").damage.trace];
  }
  const [baseSkill, baseCharge] = await traces(false);
  const [skill, charge] = await traces(true);
  assert.equal(skill.capContributions.artifactCap, 12);
  assert.equal(skill.supplementalDamage - baseSkill.supplementalDamage, 15000);
  assert.equal(charge.capContributions.artifactCap, 9);
  assert.equal(charge.supplementalDamage - baseCharge.supplementalDamage, 150000);
});

test("wind AF: maximum HP trade lowers only the wearer's defense by 70 points at every roll", () => {
  function hit(effectValue, target = "1") {
    const t = windBuffParty();
    const ally = t.setup.request.deckConfig.characters[0];
    ally.awakening = { formCode: "3", level: 8 };
    if (effectValue) ally.artifact = { skills: [
      { slot: 3, skillId: "0", name: "最大HP上昇/防御力-70%", effectValue },
    ] };
    Object.assign(t.setup.request.enemy, { elementCode: "3", name: "ユーズド・木人", attack: 2000 });
    return calculateBattleTurn(buildBattleTurnRequest(t.setup, createInitialBattleState(t.setup), "downside", {
      ...settings, ...t.settings, reactionSettings: { target },
    })).incomingAttack.incomingDamage;
  }
  const base = hit();
  const reduced = hit("+8.8%");
  assert.equal(reduced.defensePercent, base.defensePercent - 70);
  assert.ok(reduced.nominalDamage > base.nominalDamage);
  assert.deepEqual(reduced, hit("+20%"));
  assert.deepEqual(hit("+20%", "2"), hit(undefined, "2"));
  assert.deepEqual(hit("+20"), base);
});

test("wind mastery: defense awakening, Earth earring and resistance apply only to the targeted ally", () => {
  const incoming = (level, target = "1", elementCode = "3") => {
    const t = windBuffParty();
    const ally = t.setup.request.deckConfig.characters[0];
    ally.awakening = { formCode: "3", level };
    ally.mastery.ring[3] = { name: "弱体耐性", value: 15, unit: "percent", bonusId: "0" };
    ally.mastery.earring = [{ name: "属性軽減", value: 12, unit: "percent", bonusId: "0" }];
    Object.assign(t.setup.request.enemy, { elementCode, name: "ユーズド・木人", attack: 2000 });
    const request = buildBattleTurnRequest(t.setup, createInitialBattleState(t.setup), "downside", {
      ...settings, ...t.settings, reactionSettings: { target }, debuffSettings: { incomingChance: 80 },
    });
    return calculateBattleTurn(request).incomingAttack;
  };
  assert.equal(incoming(10).incomingChance, 68);
  const hit = level => incoming(level).incomingDamage;
  assert.equal(hit(5).defensePercent - hit(4).defensePercent, 5);
  assert.equal(hit(8).defensePercent - hit(4).defensePercent, 20);
  assert.deepEqual(hit(10).elementalDamageReductionPercents.slice(-2), [5, 12]);
  assert.deepEqual(incoming(10, "1", "7").elements[2].elementalDamageReductionPercents.slice(-2), [5, 12]);
  assert.ok(!incoming(10, "1", "1").incomingDamage.elementalDamageReductionPercents.includes(12));
  assert.deepEqual(incoming(1, "2").incomingDamage, incoming(10, "2").incomingDamage);
});

test("wind mastery: ring and earring crit use independent chances and add 30 each", async ctx => {
  const run = localSimulation(ctx);
  assert.equal(rollCharacterCritical([], "normal", () => 0.3, [30, 35]), 30);
  assert.equal(rollCharacterCritical([3], "upside", Math.random, [30, 35]), 85);
  const t = windBuffParty();
  const grim = t.setup.request.deckConfig.characters[1];
  const bonus = { name: "クリティカル確率", value: 30, unit: "percent", bonusId: "0" };
  grim.mastery.ring[2] = bonus;
  grim.mastery.earring = [{ ...bonus, value: 35 }];
  const [skill] = await run(t, undefined, "upside", windCast("220161", 2));
  assert.equal(skill.events[0].lbCriticalPercent, 110);
  const [turn] = await run(t, undefined, "upside");
  assert.deepEqual(turn.events.find(e => e.kind === "normal" && e.actorPosition === 2).calculation.characterMasteryCriticalRates, [30, 35]);
});

test("wind mastery: earring counters only trigger once on the selected ally's normal incoming hit", async ctx => {
  const run = localSimulation(ctx);
  for (const kind of ["回避", "被ダメージ"]) {
    const t = windBuffParty();
    t.setup.request.deckConfig.characters[0].mastery.earring = [
      { name: "カウンター（" + kind + "）", value: 12, unit: "percent", bonusId: "0" },
    ];
    t.state.enemy.attacks = true;
    t.setup.request.enemy.attack = 10000;
    t.settings.reactionSettings = { enabled: true, target: "1" };
    await run(t, undefined, "upside");
    assert.equal(t.state.events.filter(e => e.note.includes("耳飾り・" + kind + "カウンター")).length, 1);
    assert.equal(t.state.party[1].hp === t.state.party[1].maxHp, kind === "回避");
  }
});

test("wind LB: Grimnir skill damage and Narmaya charge damage and cap stay on the matching action", async ctx => {
  const run = localSimulation(ctx);
  for (const stars of [0, 1, 2, 3]) {
    const t = windWithLb({}, { abilityDamageLevel: stars }, { chargeDamageLevel: stars, chargeCapLevel: stars });
    const damage = [0, 10, 15, 20][stars];
    const [skill] = await run(t, undefined, "downside", windCast("220161", 2));
    const trace = skill.events[0].damage.trace;
    assert.equal(trace.damageContributions.limitBonus, damage);
    assert.equal(trace.effectiveMultiplier, trace.intrinsicMultiplier + trace.damageUpPercent / 100);
    for (const ally of t.state.party) ally.charge = 100;
    const [turn] = await run(t, undefined, "downside", undefined, true);
    const ougi = turn.events.find(e => e.windCharge === "narmaya").damage.trace;
    assert.equal(ougi.damageContributions.limitBonus, damage);
    assert.equal(ougi.capContributions.limitBonusCap, [0, 5, 8, 10][stars]);
    assert.equal(ougi.effectiveMultiplier, 12.5 * (1 + ougi.damageUpPercent / 100));
    assert.equal(turn.events.find(e => e.windCharge === "anila").damage.trace.damageContributions.limitBonus, 0);
  }
});

test("wind LB: both defense nodes, earth reduction, resistance and living party support follow the actual target", () => {
  function incoming(elementCode, enabled, defeated = false, defenseLevels = [1, 2]) {
    const t = windWithLb({ defenseLevels, earthReductionLevel: 2, debuffResistanceLevel: 3 },
      { supportLevel: enabled ? 3 : 0, chargeGaugeLevel: 3 }, { earthReductionLevel: 3 });
    Object.assign(t.setup.request.enemy, { elementCode, name: "ユーズド・木人", attack: 2000 });
    t.state = createInitialBattleState(t.setup);
    if (defeated) t.state.party[2].hp = 0;
    const request = buildBattleTurnRequest(t.setup, t.state, "downside", { ...settings, ...t.settings,
      reactionSettings: { target: "1" }, debuffSettings: { incomingChance: 80 } });
    return calculateBattleTurn(request);
  }
  const earth = incoming("3", true), noSupport = incoming("3", false), ko = incoming("3", true, true);
  const hit = earth.incomingAttack;
  assert.equal(hit.incomingChance, 72);
  assert.equal(hit.incomingDamage.defensePercent - incoming("3", true, false, []).incomingAttack.incomingDamage.defensePercent, 13);
  assert.deepEqual(hit.incomingDamage.elementalDamageReductionPercents.slice(-2), [4, 5]);
  assert.deepEqual(ko.incomingAttack.incomingDamage.elementalDamageReductionPercents,
    noSupport.incomingAttack.incomingDamage.elementalDamageReductionPercents);
  const mc = result => result.protagonistCalculation.incomingDamage.elementalDamageReductionPercents;
  assert.deepEqual(mc(earth), [...mc(noSupport), 5]);
  assert.deepEqual(mc(ko), mc(noSupport));
  const mixed = incoming("7", true).incomingAttack.elements;
  assert.deepEqual(mixed[2].elementalDamageReductionPercents.slice(-2), [4, 5]);
  assert.deepEqual(mixed[1], incoming("7", false).incomingAttack.elements[1]);
});

test("wind LB: charge bar speed applies per swing and to preceding charge attacks, not split hits", async ctx => {
  const run = localSimulation(ctx);
  const t = windWithLb({ chargeGaugeLevel: 3 }, { chargeGaugeLevel: 3 });
  t.settings.characters[1].rates = exampleRates(3);
  for (const member of t.state.party) member.charge = 0;
  await run(t);
  assert.deepEqual(t.state.party.slice(1).map(m => m.charge), [11 + 14 + 17, 8 + 9 + 12, 0]);
  t.state.party[0].charge = 100;
  t.state.party[1].charge = 89;
  t.state.party[2].charge = 0;
  const [turn] = await run(t, undefined, "downside", undefined, true);
  assert.ok(turn.events.some(e => e.windCharge === "anila"));
  assert.equal(t.state.party[2].charge, 7 + 7 + 29);
});

test("wind LB: Anila's three-star cooldown proc uses a 5% threshold in normal mode", () => {
  const t = windWithLb({ supportLevel: 3 });
  const request = buildBattleTurnRequest(t.setup, t.state, "normal", { ...settings, ...t.settings });
  const cast = calculateBattleTurn({ ...request, action: windCast("222331", 1) }, () => 0.5);
  const attack = roll => calculateBattleTurn({ ...request, state: cast.endState }, () => roll);
  assert.equal(attack(0.049).endState.windReady.summer, 6);
  assert.equal(attack(0.05).endState.windReady.summer, 7);
});

test("wind LB: Anila rolls once per normal action for all of her active cooldowns, never on charge", async ctx => {
  const run = localSimulation(ctx);
  for (const [mode, stars, charge, cut] of [["downside",3,false,0],["upside",3,false,1],["upside",2,false,0],["upside",3,true,0]]) {
    const t = windWithLb({ supportLevel: stars });
    await run(t, undefined, mode, windCast("222311", 1));
    await run(t, undefined, mode, windCast("222331", 1));
    await run(t, undefined, mode, { ...windCast("222341", 1), targetSlot: 3 });
    if (charge) t.state.party[1].charge = 100;
    const [turn] = await run(t, undefined, mode, undefined, charge);
    assert.equal(turn.endState.windReady.anila, 7 - cut);
    assert.equal(turn.endState.windReady.sheep, 8 - cut);
    assert.equal(turn.endState.windReady.summer, charge ? undefined : 7 - cut);
    assert.equal(turn.events.filter(e => e.name.includes("LBサポアビ")).length, cut);
    assert.equal(turn.warnings.some(w => w.includes("★1・2")), stars === 2);
  }
});

test("wind LB: Narmaya's bonus is granted once per counter and capped at 100", async ctx => {
  const run = localSimulation(ctx);
  for (const [stars, before, after] of [[0,0,5],[1,0,6],[2,0,8],[3,0,10],[3,96,100]]) {
    const t = windWithLb({}, {}, { supportLevel: stars });
    t.state.enemy.attacks = true;
    t.setup.request.enemy.attack = 10000;
    t.state.party[3].charge = before;
    t.settings.reactionSettings = { enabled:true, target:"1" };
    await run(t, undefined, "downside", windCast("225961", 3));
    await run(t);
    assert.equal(t.state.party[3].charge, after);
  }
});

test("wind LB: OD suppression applies only to the acting ally, including a manual skill", async ctx => {
  const run = localSimulation(ctx);
  for (const mode of [1, 2]) {
    const t = windWithLb({ overdriveSuppressionLevel: 3 }, { overdriveSuppressionLevel: 1 });
    const start = mode === 1 ? 0 : 7150000;
    Object.assign(t.state.enemy.modeBar, { mode, points: start });
    const before = t.state.enemy.hp;
    await run(t, undefined, "downside", windCast("220161", 2));
    const damage = before - t.state.enemy.hp;
    assert.equal(t.state.enemy.modeBar.points, Math.round((start * 100 + damage * (mode === 1 ? 95 : -105))) / 100);
  }
});

test("wind trials: measured response interval per cast, including buffs and multi-hit abilities", async ctx => {
  const run = localSimulation(ctx);
  for (const [action, seconds] of [
    [use("class4-spartan:fixed:1"), 1.98], [use("15"), 1.93], [use("41"), 1.97],
    [windCast("222311", 1), 2.96], [windCast("222331", 1), 1.83],
    [windCast("220161", 2), 2.33], [windCast("220181", 2), 4.88],
    [windCast("225941", 3), 1.54], [windCast("225971", 3), 1.65],
    [windCast("225961", 3), 2.3],
  ]) {
    const t = windBuffParty();
    t.settings.actionSeconds = defaultActionSeconds;
    t.setup.request.deckConfig.protagonist.abilityIds = ["15", "41"];
    if (action.abilityId === "220181") {
      await run(t);
      t.state.actionState.gale.level = 7;
    }
    const before = t.state.actionState?.elapsedSeconds ?? 0;
    await run(t, undefined, "downside", action);
    assert.equal(t.state.actionState.elapsedSeconds, Number((before + seconds).toFixed(2)), action.abilityId);
  }
});

test("action clock: one cast for six elements, one animation per actor, repeats and non-damaging charge", async ctx => {
  const run = localSimulation(ctx), t = windBuffParty();
  t.settings.actionSeconds = { ...defaultActionSeconds, useCastMedians: false, ability: 1.2 };
  t.state.enemy.modeBar = { ...t.state.enemy.modeBar, mode: 3, points: 0, remainingSeconds: 2.4 };
  await run(t, undefined, "upside", windCast("222311", 1));
  assert.equal(t.state.turn, 1);
  assert.equal(t.state.enemy.modeBar.remainingSeconds, 1.2);
  assert.equal(t.state.actionState.elapsedSeconds, 1.2);
  const saved = serializeBattleSession(t.setup, t.state, [], { ...settings, ...t.settings }, "downside");
  const restored = restoreBattleSession(saved, t.setup, createInitialBattleState(t.setup));
  assert.deepEqual(restored.settings.actionSeconds, t.settings.actionSeconds);
  t.state = restored.state;
  await run(t, undefined, "downside", { ...windCast("222341", 1), targetSlot: 3 });
  assert.equal(t.state.enemy.modeBar.mode, 1);
  assert.equal(t.state.actionState.elapsedSeconds, 2.4);
  const [attack] = await run(t);
  assert.deepEqual(attack.events.filter(e => e.kind === "normal").map(e => e.attackCount), [3,1,3,3]);
  assert.equal(t.state.actionState.elapsedSeconds, 9.4);
  for (const member of t.state.party) member.charge = 100;
  const [ougi] = await run(t, undefined, "downside", undefined, true);
  assert.ok(ougi.events.some(e => e.kind === "charge-attack" && e.windCharge === "grimnir" && !e.damage));
  assert.equal(t.state.actionState.elapsedSeconds, 25.4);
  const [repeat] = await run(t);
  assert.deepEqual(repeat.events.filter(e => e.kind === "normal").map(e => e.attackCount), [3,1,3,3,3]);
  assert.equal(t.state.actionState.elapsedSeconds, 34.4);
});

test("action clock: break expires before or after enemy action, a special only counts once", async ctx => {
  const run = localSimulation(ctx);
  for (const remainingSeconds of [7, 8]) {
    const t = windBuffParty();
    t.setup.request.enemy.name = "ユーズド・木人";
    t.state = createInitialBattleState(t.setup);
    t.settings.actionSeconds = defaultActionSeconds;
    t.settings.reactionSettings = { target: "0" };
    await run(t);
    t.state.actionState.enemyCt.current = 3;
    Object.assign(t.state.enemy.modeBar, { mode: 3, points: 0, remainingSeconds });
    await run(t);
    assert.equal(t.state.actionState.elapsedSeconds, remainingSeconds === 7 ? 18.56 : 16);
    assert.equal(t.state.enemy.modeBar.mode, 1);
    assert.equal(t.state.actionState.enemyCt.current, remainingSeconds === 7 ? 0 : 3);
  }
});

test("action clock: DA, multi-hit automatic abilities, enemy response and early victory", async ctx => {
  const run = localSimulation(ctx), wind = windBuffParty();
  wind.settings.actionSeconds = defaultActionSeconds;
  wind.settings.characters[1].rates = exampleRates(2);
  await run(wind);
  assert.equal(wind.state.actionState.elapsedSeconds, 7.5);
  wind.state.enemy.hp = 1;
  await run(wind);
  assert.equal(wind.state.finishedAtSeconds, 9.5);
  for (const [id, mode, expected] of [[2353, "upside", 4], [1663, "downside", 3]]) {
    const t = battle(id);
    t.setup.request.enemy.attack = 1000;
    t.settings = { actionSeconds: defaultActionSeconds };
    const steps = await run(t, undefined, mode);
    assert.equal(steps.flatMap(auto).length, 1);
    assert.equal(t.state.actionState.elapsedSeconds, expected);
  }
});

test("Summer Anila 2: TA and Strength, charge resets the cooldown and spreads the next cast once", async ctx => {
  const run = localSimulation(ctx), t = windBuffParty();
  const cast = windCast("222331", 1);
  await run(t, undefined, "downside", cast);
  assert.equal(t.state.turn, 1);
  assert.equal(t.state.actionState.windReady.summer, 7);
  assert.deepEqual(Object.keys(t.state.actionState.allyBuffs), ["1"]);
  await assert.rejects(run(t, undefined, "downside", cast), /あと6T/);
  const [attack] = await run(t);
  const anila = attack.events.find(e => e.kind === "normal" && e.actorPosition === 1);
  assert.equal(anila.attackCount, 3);
  assert.equal(t.state.actionState.allyBuffs[1]["1044"], undefined);
  assert.equal(t.state.actionState.allyBuffs[1]["1240"].expiresOnTurn, 4);
  t.state.party[1].charge = 100;
  await run(t, undefined, "downside", undefined, true);
  assert.ok(t.state.actionState.allyBuffs[1]["6945"]);
  await run(t, undefined, "downside", cast);
  assert.equal(t.state.actionState.allyBuffs[1]["6945"], undefined);
  for (const slot of [0,1,2,3]) assert.equal(t.state.actionState.allyBuffs[slot]["1240"].expiresOnTurn, 6);
  assert.equal(t.state.actionState.windReady.summer, 9);
});

// 2026-12-28. Inferred LB procs and rolls (per mille) for the body and its echoes, then TA total.
function checkWindTa(normals, slot, stamina, samples) {
  const { attackCount, calculation: c } = normals.find(e => e.actorPosition === slot);
  assert.equal(attackCount, 3);
  assert.equal(c.baseDamage.stages.find(s => s.stage === "character-stamina").totalPercent, stamina);
  const support = c.protagonistNormalAttackSupport;
  const bonus = c.criticalBodyDamage.criticalDamageBonusPercent + support.criticalDamageBonusPercent;
  const echo = [support.wind.tripleEcho, support.wind.criticalEcho];
  assert.deepEqual(echo, [10, 10]);
  if (c.anilaEcho) echo.unshift(30);
  if (c.narmayaEcho) echo.splice(c.anilaEchoFirst ? 1 : 0, 0, 100);
  if (c.abilityPursuitDamage) echo.splice(c.abilityEchoIndex ?? 0, 0, c.abilityPursuitDamage.effectivePursuitPercentage);
  for (const [procs, rolls, expected] of samples) {
    assert.equal(rolls.length, attackCount * (1 + echo.length));
    const critical = bonus + 25 * procs;
    const total = rolls.reduce((sum, roll, i) => {
      const index = i % (echo.length + 1);
      return sum + bodyDamageForMultiplier(c, roll / 1000, critical, index === 0 ? {} : {
        pursuitPercent: echo[index - 1], finalRounding: "floor",
        attenuation: { ...c.bodyDamageAttenuation, beforePursuitRounding: "ceil" },
      });
    }, 0);
    assert.equal(total, expected);
  }
}

test("Summer Anila 2 and Narmaya's own 3 reproduce four full-HP opening TAs vs earth", async ctx => {
  const run = localSimulation(ctx), t = windBuffParty();
  await run(t, undefined, "downside", windCast("222331", 1));
  await run(t, undefined, "downside", windCast("225971", 3));
  const [turn] = await run(t);
  const normals = turn.events.filter(e => e.kind === "normal");
  assert.deepEqual(normals.map(e => e.pursuitHitCount), [18, 6, 18, 6]);
  assert.deepEqual(Object.keys(t.state.actionState.allyBuffs[1]), ["1240"]);
  assert.deepEqual(Object.keys(t.state.actionState.allyBuffs[3]).sort(), ["1279", "6622"]);

  checkWindTa(normals, 1, 38, [
    [0, [1040,979,963,1040,984,971,1040,980,1048], 798654],
    [0, [1018,1045,1048,1031,980,966,1006,958,958], 794334],
    [0, [1027,968,950,1012,981,950,1037,1033,970], 795080],
    [0, [983,1032,1039,1030,960,994,962,1003,1029], 789471],
  ]);
  checkWindTa(normals, 3, 30, [
    [1, [1022,1050,994,1050,1012,1028,1015,1022,1021], 1372465],
    [0, [1037,1025,1013,1017,968,977,1024,983,978], 1298104],
    [2, [1014,1035,1002,1029,999,951,1027,1012,1041], 1438800],
    [1, [953,1015,972,963,1032,1039,999,972,963], 1344280],
  ]);
});

test("Summer Anila 2 + 3 on Narmaya: 30% echo precedes both supports in three opening TAs", async ctx => {
  const run = localSimulation(ctx), t = windBuffParty();
  await run(t, undefined, "downside", windCast("222331", 1));
  await run(t, undefined, "downside", { ...windCast("222341", 1), targetSlot: 3 });
  const [turn] = await run(t);
  const normals = turn.events.filter(e => e.kind === "normal");
  assert.deepEqual(normals.map(e => e.pursuitHitCount), [18, 6, 18, 9]);
  assert.deepEqual(Object.keys(t.state.actionState.allyBuffs[3]).sort(), ["1383", "1405_21"]);
  const hits = t.state.events.filter(e => e.actor === "ナルメア" && ["damage", "pursuit"].includes(e.kind)).reverse();
  assert.deepEqual(hits.map(e => e.amount), Array(3).fill([114491, 62347, 47449, 47449]).flat());
  checkWindTa(normals, 1, 38, [
    [0, [966,1001,1017,982,1021,1043,986,971,995], 786552],
    [0, [1017,1023,975,1008,993,1006,955,961,1022], 789284],
    [0, [953,991,1003,1014,967,1011,996,964,995], 787757],
  ]);
  checkWindTa(normals, 3, 30, [
    [3, [950,1042,1021,964,995,988,979,987,951,990,1050,1042], 993985],
    [1, [1041,1008,951,954,958,957,958,1050,1045,1002,1033,986], 892695],
    [1, [1017,979,1011,1012,1044,1032,991,1050,1007,1031,980,1045], 898363],
  ]);
});

test("Anila 2/3 then Narmaya 1/3: four earth runs keep 100%, 30% and both 10% echoes in order", async ctx => {
  const run = localSimulation(ctx), t = windBuffParty();
  await run(t, undefined, "downside", windCast("222331", 1));
  await run(t, undefined, "downside", { ...windCast("222341", 1), targetSlot: 3 });
  await run(t, undefined, "downside", windCast("225941", 3));
  await run(t, undefined, "downside", windCast("225971", 3));
  const [turn] = await run(t);
  const normals = turn.events.filter(e => e.kind === "normal");
  assert.deepEqual(normals.map(e => e.bodyHitCount + e.pursuitHitCount), [27, 9, 27, 15]);
  assert.deepEqual(Object.keys(t.state.actionState.allyBuffs[3]).sort(),
    ["1279", "1383", "1405_21", "1410", "6622", "7122"]);
  const hits = t.state.events.filter(e => e.actor === "ナルメア" && ["damage", "pursuit"].includes(e.kind)).reverse();
  assert.deepEqual(hits.map(e => e.amount), Array(3).fill([216267, 216267, 127880, 102626, 102626]).flat());
  checkWindTa(normals, 3, 30, [
    [2, [958,1030,995,1020,1039,960,1020,953,1012,984,1007,1021,994,967,997], 2630279],
    [0, [1041,1050,968,1006,1039,1031,1015,1040,968,1028,996,1000,983,978,1034], 2364861],
    [0, [997,957,968,984,1040,985,987,1005,969,993,1022,1006,981,1009,965], 2338360],
    [0, [1044,964,998,975,952,988,1039,983,956,1032,959,1002,1034,1017,1027], 2346362],
  ]);
});

test("Narmaya 1/3 then Anila 3: 30% precedes 100% after restore and on subsequent turns", async ctx => {
  const run = localSimulation(ctx), t = windBuffParty();
  const initial = t.state;
  await run(t, undefined, "downside", windCast("225941", 3));
  await run(t, undefined, "downside", windCast("225971", 3));
  await run(t, undefined, "downside", { ...windCast("222341", 1), targetSlot: 3 });
  const saved = serializeBattleSession(t.setup, t.state, [], { ...settings, ...t.settings }, "downside");
  t.state = restoreBattleSession(saved, t.setup, initial).state;
  const legacy = structuredClone(t.state.actionState);
  legacy.allyBuffs[3]["1383"] = { count: 1, source: "222341", expiresOnTurn: 4 };
  for (const buff of Object.values(legacy.allyBuffs[3])) delete buff.echoOrder;
  const previous = rhomphaiaEffects(legacy, 3, 1, 1e9);
  assert.ok(previous.anilaEcho && previous.narmayaEcho && !previous.anilaEchoFirst);
  const [turn] = await run(t);
  const normals = turn.events.filter(e => e.kind === "normal");
  assert.deepEqual(normals.map(e => e.bodyHitCount + e.pursuitHitCount), [27, 2, 27, 15]);
  const hits = t.state.events.filter(e => e.actor === "ナルメア" && ["damage", "pursuit"].includes(e.kind)).reverse();
  assert.deepEqual(hits.map(e => e.amount), Array(3).fill([216267, 127880, 216267, 102626, 102626]).flat());
  checkWindTa(normals, 3, 30, [
    [0, [1022,1027,1050,1010,1020,1037,1038,980,1037,978,998,1044,955,1031,1031], 2358190],
    [1, [1042,989,980,1044,988,1035,981,973,1050,968,1050,973,1041,1042,1025], 2507801],
    [1, [958,967,966,1031,1025,1021,1008,1002,1027,1005,970,1002,1030,1028,991], 2482750],
    [0, [957,1049,1049,968,1047,1013,956,1015,1030,1021,962,1039,1003,1045,967], 2349496],
  ]);
  for (const number of [2, 3, 4]) {
    await run(t);
    const echoes = t.state.events.filter(e => e.turn === number && e.actor === "ナルメア" && e.kind === "pursuit").reverse();
    assert.match(echoes[0].note, number < 4 ? /羊姿玉質/ : /槿花泡影/);
    assert.equal(echoes.length, number < 4 ? 12 : 9);
  }
});

test("Anila 3 supports the MC, rejects invalid targets and consumes the dodge only on an attack", async ctx => {
  const run = localSimulation(ctx), t = windBuffParty();
  const cast = windCast("222341", 1);
  await assert.rejects(run(t, undefined, "downside", cast), /生存中/);
  t.state.enemy.attacks = true;
  t.setup.request.enemy.attack = 10000;
  t.settings.reactionSettings = { enabled:true, target:"0" };
  await run(t, undefined, "downside", { ...cast, targetSlot:0 });
  assert.equal(t.state.actionState.windReady.sheep, 8);
  assert.ok(t.state.actionState.allyBuffs[0]["1405_21"]);
  const hp = t.state.party[0].hp;
  await run(t);
  assert.equal(t.state.party[0].hp, hp);
  assert.equal(t.state.actionState.allyBuffs[0]["1405_21"], undefined);
  assert.equal(t.state.events.filter(e => e.note?.includes("羊姿玉質・弱点属性追撃")).length, 9);
  await run(t);
  assert.ok(t.state.party[0].hp < hp);
  await run(t);
  assert.equal(t.state.actionState.allyBuffs[0]["1383"], undefined);
});

test("Character enmity LB is a separate multiplier even at full HP", () => {
  assert.equal(enmityLimitBonusPercent(0, 100), 0);
  for (const stars of [1,2,3]) {
    assert.equal(enmityLimitBonusPercent(stars, 100), 1);
    assert.equal(enmityLimitBonusPercent(stars, 75), stars);
    assert.equal(enmityLimitBonusPercent(stars, 0), 3 * stars);
  }
  assert.equal(enmityLimitBonusPercent(3, 50), 3.5);
  assert.equal(enmityLimitBonusPercent(3, 25), 69 / 11);
});

test("Narmaya 1+3 vs earth: six observed TA totals by damage source with inferred LB and random rolls", async ctx => {
  const run = localSimulation(ctx), t = windBuffParty();
  await run(t, undefined, "downside", windCast("225941",3));
  await run(t, undefined, "downside", windCast("225971",3));
  // Derived 0.001-step rolls, then observed totals for body, 100% echo and two 10% echoes.
  // The two 10% sources cannot be distinguished from each other in the response.
  const samples = [
    [
      [[991,987,1029,1041,959,1040,983,986,950,1005,1020,1000], [710890,730958,316095,316019]],
      [[1014,1024,984,1006,974,1010,957,967,1042,964,950,1013], [730653,725789,313950,315395]],
      [[974,955,1035,1044,954,1022,956,966,988,980,1019,1011], [713323,719556,315760,315928]],
    ],
    [[[951,966,1022,956,979,951,1033,1023,1011,1033,1022,972], [530598,531395,297263,296147]]],
    [[[990,1040,1002,1023,1020,1013,973,974,1039,1017,1025,973], [671737,674504,309527,309132]]],
    [[[1010,1040,1001,1021,954,1004,977,1017,1039,1021,991,968], [393746,399398,147063,147401]]],
  ];
  for (const [index, turn] of samples.entries()) {
    const [attack] = await run(t);
    const event = attack.events.find(e => e.kind === "normal" && e.actorPosition === 3);
    const c = event.calculation;
    assert.equal(event.pursuitHitCount, 9);
    assert.equal(event.lbCriticalPercent, undefined);
    assert.equal(c.baseDamage.stages.find(s => s.stage === "character-enmity").totalPercent, 1);
    const rolls = [index === 1 ? .25 : .24, .5, .9];
    const lb = rollCharacterCritical(c.characterCriticalLevels, "normal", () => rolls.shift());
    assert.equal(lb, index === 1 ? 0 : 25);
    const bonus = c.criticalBodyDamage.criticalDamageBonusPercent + c.protagonistNormalAttackSupport.criticalDamageBonusPercent + lb;
    for (const [multipliers, expected] of turn) {
      const totals = [0,0,0,0];
      multipliers.forEach((roll, i) => {
        const j = i % 4;
        totals[j] += bodyDamageForMultiplier(c, roll / 1000, bonus, j ? {
          pursuitPercent: j === 1 ? 100 : 10, finalRounding: "floor",
          attenuation: { ...c.bodyDamageAttenuation, beforePursuitRounding: "ceil" },
        } : {});
      });
      assert.deepEqual(totals, expected);
    }
  }
});

test("Wind normal LB rolls cover the entire TA and respect elemental eligibility", async ctx => {
  const run = localSimulation(ctx), t = windBuffParty();
  t.setup.request.enemy.elementCode = "1";
  const [first] = await run(t, undefined, "upside");
  assert.equal(first.events.find(e => e.kind === "normal" && e.actorPosition === 3).lbCriticalPercent, undefined);
  await run(t, undefined, "downside", windCast("225941",3));
  const [second] = await run(t, undefined, "upside");
  assert.equal(second.events.find(e => e.kind === "normal" && e.actorPosition === 3).lbCriticalPercent, 75);
  assert.equal(t.state.events.filter(e => e.actor === "ナルメア" && e.note?.includes("LB＋75%")).length, 3);
});

test("Narmaya 1/3: superior hits, separate echoes, one-turn assassin and charge cooldown reduction", async ctx => {
  const run = localSimulation(ctx), t = windBuffParty();
  t.setup.request.enemy.elementCode = "1";
  await run(t, undefined, "downside", { ...windCast("222341",1), targetSlot:3 });
  await run(t, undefined, "downside", windCast("225941",3));
  await assert.rejects(run(t, undefined, "downside", windCast("225961",3)), /あと6T/);
  await run(t, undefined, "downside", windCast("225971",3));
  const [attack] = await run(t);
  const normal = attack.events.find(e => e.kind === "normal" && e.actorPosition === 3);
  assert.equal(normal.pursuitHitCount, 12);
  assert.equal(normal.calculation.protagonistNormalAttackSupport.criticalDamageBonusPercent, 20);
  assert.equal(normal.calculation.criticalBodyDamage.effectiveWeaponSkillCriticalRatePercent, 100);
  assert.equal(normal.calculation.bodyDamageAttenuation.profile.id, "normal-attack-assassin");
  assert.equal(t.state.events.filter(e => e.note?.includes("槿花泡影・弱点属性追撃")).length, 3);
  const echoes = t.state.events.filter(e => e.actor === "ナルメア" && e.kind === "pursuit").reverse();
  assert.ok(echoes.findIndex(e => e.note.includes("槿花泡影")) < echoes.findIndex(e => e.note.endsWith("追撃10%")));
  assert.equal(t.state.actionState.allyBuffs[3]["6724"], undefined);
  t.state.party[3].charge = 100;
  await run(t, undefined, "downside", undefined, true);
  assert.equal(t.state.actionState.windReady.butterfly, 5);
  assert.equal(t.state.actionState.windReady.mist, 5);
  const [double] = await run(t);
  assert.equal(double.events.filter(e => e.kind === "normal" && e.actorPosition === 3).length, 2);
  assert.equal(t.state.actionState.allyBuffs[3]["6622"], undefined);
  await run(t);
  assert.equal(t.state.actionState.allyBuffs[3]["7122"], undefined);
  await run(t, undefined, "downside", windCast("225961",3));
});

test("Rhomphaia refreshes its own critical separately from Narmaya's and shares Keen", async ctx => {
  const run = localSimulation(ctx), t = windBuffParty();
  await run(t, undefined, "downside", { ...windCast("222341",1), targetSlot:3 });
  await run(t, undefined, "downside", windCast("225971",3));
  const owner = t.state.actionState;
  grantRhomphaia(owner, t.setup.request.deckConfig, 4, 1, []);
  const count = countActiveBuffs(owner, { slot: 3 }, 1);
  assert.equal(count, 7); // two echoes, two criticals, Keen, dodge, attack boost
  grantRhomphaia(owner, t.setup.request.deckConfig, 4, 1, []);
  assert.equal(countActiveBuffs(owner, { slot: 3 }, 1), count);
  assert.equal(countActiveBuffs(owner, { slot: 3 }, 4), 4); // weapon echo, critical, Keen, dodge
  const effects = rhomphaiaEffects(owner, 3, 1, 1e9);
  assert.equal(effects.criticalDamageBonusPercent, 50);
  assert.equal(rhomphaiaEffects(owner, 3, 4, 1e9).criticalDamageBonusPercent, 30);
  assert.equal(rhomphaiaStatuses(owner, 3, 1).filter(s => s.status === "1279" && s.label.includes("クリティカル")).length, 2);
  assert.equal(effects.anilaEcho, true);
  assert.equal(effects.abilityNormalPursuitPercent, 15);
  assert.equal(effects.criticalSupplementalDamage, 50000);
  assert.ok(rhomphaiaStatuses(owner, 3, 1).some(s => s.status === "1383" && s.label.includes("風追撃15%")));
  assert.ok(rhomphaiaStatuses(owner, 3, 1).some(s => s.status === "1383" && s.label.includes("弱点追撃30%")));
  assert.equal(rhomphaiaEffects(owner, 3, 4, 1e9).anilaEcho, undefined);
  assert.equal(rhomphaiaEffects(owner, 3, 4, 1e9).abilityNormalPursuitPercent, 15);
});

test("older saves retain the source of 1279 when Narmaya or Rhomphaia grants a second critical", async ctx => {
  const run = localSimulation(ctx), t = windBuffParty();
  await run(t, undefined, "downside", windCast("225941", 3));
  t.state.actionState.allyBuffs[3]["1279"] = { count: 1, expiresOnTurn: 3 };
  await run(t, undefined, "downside", windCast("225971",3));
  const owner = t.state.actionState;
  assert.equal(rhomphaiaEffects(owner, 3, 2, 1e9).criticalDamageBonusPercent, 50);
  assert.equal(rhomphaiaEffects(owner, 3, 3, 1e9).criticalDamageBonusPercent, 20);
  owner.allyBuffs[3]["1279"] = { count: 1, source: "225971", expiresOnTurn: 4 };
  grantRhomphaia(owner, t.setup.request.deckConfig, 4, 1, []);
  assert.equal(rhomphaiaEffects(owner, 3, 3, 1e9).criticalDamageBonusPercent, 50);
});

test("Rhomphaia and Grimnir charge, Anila 3 then Narmaya 1/3: three critical boosts and a single Keen", async ctx => {
  const run = localSimulation(ctx), t = windBuffParty();
  for (const member of t.state.party) member.charge = 100;
  await run(t, undefined, "downside", undefined, true);
  await run(t, undefined, "downside", { ...windCast("222341", 1), targetSlot: 3 });
  await run(t, undefined, "downside", windCast("225941", 3));
  await run(t, undefined, "downside", windCast("225971", 3));
  const saved = serializeBattleSession(t.setup, t.state, [], { ...settings, ...t.settings }, "downside");
  t.state = restoreBattleSession(saved, t.setup, createInitialBattleState(t.setup)).state;
  const effects = rhomphaiaEffects(t.state.actionState, 3, 2, 1e9);
  assert.equal(effects.criticalDamageBonusPercent, 80);
  assert.equal(effects.criticalSupplementalDamage, 50000);
  assert.equal(rhomphaiaEffects(t.state.actionState, 1, 2, 1e9).criticalDamageBonusPercent, 60);
  // Two recordings on 2026-12-28. Each pair uses the same action with different candidate rolls.
  const samples = [
    [
      [0, [1000,1025,951,997,1050,952,996,1024,955,1018,961,1000,1019,984,1010,1040,975,983], 3045569],
      [2, [999,1031,996,1006,993,999,1048,1050,989,1023,1000,1050,978,1048,1015,1021,1016,1001], 3381743],
    ], [
      [0, [952,1012,1026,966,986,1014,999,1007,963,999,1020,1012,957,988,1012,958,1040,1013], 3025740],
      [2, [1009,999,974,991,957,1010,1037,1001,999,984,1021,987,1030,980,962,975,1047,1006], 3352318],
    ], [
      [1, [1030,1048,1017,1027,1000,966,1046,996,976,1039,1009,959,1042,1028,1036,1029,1010,1023], 3019593],
      [1, [988,976,1039,989,1029,1007,974,1018,975,1043,974,979,960,1016,994,996,1050,1028], 2974249],
    ], [
      [0, [1048,1020,1003,1039,1002,960,972,1023,1042,965,968,996,984,995,1006,1000,1010,1026], 2574069],
      [1, [1007,1007,973,1047,1033,1045,1044,978,995,967,990,1038,1049,974,1009,1008,1000,1031], 2678063],
    ],
  ];
  for (const number of [2, 3, 4, 5, 6]) {
    const [turn] = await run(t);
    const normals = turn.events.filter(e => e.kind === "normal" && e.actorPosition === 3);
    assert.equal(normals.reduce((n, e) => n + e.bodyHitCount + e.pursuitHitCount, 0), [36,18,18,12,9][number - 2]);
    if (number <= 4) {
      const echoes = t.state.events.filter(e => e.turn === number && e.actor === "ナルメア" && e.kind === "pursuit").reverse();
      assert.deepEqual(echoes.map(e => e.note.match(/追撃(\d+)%/)[1]), Array(normals.length * 3).fill(["100","30","15","10","10"]).flat());
      for (const normal of normals) checkWindTa([normal], 3, 30, samples.shift());
    }
    if (number === 4) {
      const remaining = rhomphaiaEffects(t.state.actionState, 3, 5, 1e9);
      assert.deepEqual(remaining, { narmayaEcho: true, piercingSight: true });
    }
  }
  assert.equal(samples.length, 0);
});

test("Rhomphaia then Anila 3: both 1383 echoes survive save/restore and Narmaya's double strike", async ctx => {
  const run = localSimulation(ctx), t = windBuffParty();
  for (const member of t.state.party) member.charge = 100;
  await run(t, undefined, "downside", undefined, true);
  await run(t, undefined, "downside", { ...windCast("222341", 1), targetSlot: 3 });
  const saved = serializeBattleSession(t.setup, t.state, [], { ...settings, ...t.settings }, "downside");
  t.state = restoreBattleSession(saved, t.setup, createInitialBattleState(t.setup)).state;
  // One candidate roll sequence per TA, inferred from the 2026-12-28 full-chain run.
  const samples = [
    [1, [1046,1048,1014,1031,1025,981,977,950,981,1003,1044,1037,1028,1047,1019], 1964698],
    [1, [981,963,1042,1014,1042,997,1024,953,971,1024,993,1019,1027,1013,974], 1950197],
    [0, [1022,996,1032,953,955,1004,1010,976,994,1021,1014,985,1004,1008,989], 2055826],
    [3, [1049,1003,975,989,971,955,1016,1001,1029,1039,1010,1041,1028,1019,1043], 2084950],
  ];
  for (const number of [2, 3, 4]) {
    t.settings.characters[1].rates = exampleRates(number === 3 ? 2 : 1);
    const [turn] = await run(t);
    const normals = turn.events.filter(e => e.kind === "normal");
    assert.equal(normals.reduce((n,e) => n + e.bodyHitCount + e.pursuitHitCount, 0), [105,93,90][number-2]);
    for (const normal of normals.filter(e => e.actorPosition === 3))
      checkWindTa([normal], 3, 30, [samples.shift()]);
    const echoes = t.state.events.filter(e => e.turn === number && e.actor === "ナルメア" && e.kind === "pursuit").reverse();
    assert.deepEqual(echoes.map(e => e.note.match(/追撃(\d+)%/)[1]), Array(number === 2 ? 6 : 3).fill(["30","15","10","10"]).flat());
  }
  assert.equal(t.state.actionState.allyBuffs[3]["1383"], undefined);
  assert.ok(t.state.actionState.allyBuffs[3]["1405_21"]);
  assert.equal(samples.length, 0);
});

test("Anila 3 on herself then Rhomphaia: 15% precedes 30% on both hits of a DA", async ctx => {
  const run = localSimulation(ctx), t = windBuffParty();
  for (const member of t.state.party) member.charge = 100;
  await run(t, undefined, "downside", { ...windCast("222341", 1), targetSlot: 1 });
  await run(t, undefined, "downside", undefined, true);
  t.settings.characters[1].rates = exampleRates(2);
  const [turn] = await run(t);
  const normals = turn.events.filter(e => e.kind === "normal");
  assert.deepEqual(normals.map(e => e.bodyHitCount + e.pursuitHitCount), [36,8,36,12,12]);
  const echoes = t.state.events.filter(e => e.turn === 2 && e.actor === "アニラ" && e.kind === "pursuit").reverse();
  assert.deepEqual(echoes.map(e => e.note.match(/追撃(\d+)%/)[1]), ["15","30","10","15","30","10"]);
});

test("Narmaya 2 covers the selected ally for one turn, counters and consumes reflection separately", async ctx => {
  const run = localSimulation(ctx), t = windBuffParty();
  t.state.enemy.attacks = true;
  t.setup.request.enemy.attack = 10000;
  t.settings.reactionSettings = { enabled:true, target:"1" };
  await run(t, undefined, "downside", windCast("225961",3));
  const [first] = await run(t);
  assert.equal(first.incomingAttack.slot, 3);
  assert.equal(t.state.actionState.allyBuffs[3]["1062_3"].count, 4);
  assert.equal(t.state.actionState.allyBuffs[3]["1045"].count, 5);
  assert.ok(t.state.events.some(e => e.note?.includes("寂寞無為・回避カウンター")));
  const [second] = await run(t);
  assert.equal(second.incomingAttack.slot, 1);
  // Isolate a hit that gets past the dodge counter.
  delete t.state.actionState.allyBuffs[3]["1062_3"];
  t.settings.reactionSettings.target = "3";
  await run(t);
  assert.equal(t.state.actionState.allyBuffs[3]["1045"].count, 4);
  assert.ok(t.state.events.some(e => e.note?.includes("寂寞無為・反射")));
});

test("Grimnir 3 spends ten gale levels, shares cooldown and enables field critical without elemental advantage", async ctx => {
  const run = localSimulation(ctx), t = windBuffParty();
  t.setup.request.enemy.elementCode = "1";
  const field = windCast("220191",2);
  await assert.rejects(run(t, undefined, "downside", field), /颶風Lv10/);
  for (let i = 0; i < 5; i++) {
    await run(t, undefined, "downside", windCast("220161",2));
    await run(t);
  }
  assert.equal(t.state.actionState.gale.level, 10);
  await run(t, undefined, "downside", field);
  assert.equal(t.state.actionState.gale.level, 0);
  await assert.rejects(run(t, undefined, "downside", windCast("220161",2)), /あと1T/);
  const [attack] = await run(t);
  for (const event of attack.events.filter(e => e.kind === "normal")) {
    assert.equal(event.calculation.battleDamageEffects.enemySupplementalDamage, 30000);
    assert.ok(event.calculation.criticalBodyDamage);
  }
  assert.equal(t.state.actionState.windField, "5031");
  const [flash] = await run(t, undefined, "downside", windCast("220161",2));
  assert.equal(flash.events[0].damage.trace.supplementalDamage, 92000);
});

test("Anila OD LB on turn 4 applies to both DA swings and echoes, without stacking on Rhomphaia turn 3", async ctx => {
  const run = localSimulation(ctx), t = windBuffParty();
  for (const [i, swings] of [3,1,3,2,1].entries()) {
    assert.equal(t.state.enemy.modeBar.mode, [1,1,2,2,3][i]);
    t.settings.characters[1].rates = exampleRates(swings);
    const [attack] = await run(t);
    const normals = attack.events.filter(e => e.kind === "normal");
    const c = normals.find(e => e.actorPosition === 1).calculation;
    const bonus = c.baseDamage.stages.find(s => s.stage === "character-overdrive-attack");
    assert.equal(bonus?.totalPercent, i === 3 ? 5 : undefined);
    if (i === 2) {
      assert.equal(c.baseDamage.stages.find(s => s.stage === "assassin-attack").totalPercent, 30);
      checkWindTa(normals, 1, 18, [[0, [999,983,951,984,1008,1016,1016,1049,1028], 819000]]);
    }
    if (i === 3) {
      const rolls = [990,985,988,967];
      const total = rolls.reduce((sum, r, j) => sum + bodyDamageForMultiplier(c, r / 1000,
        c.criticalBodyDamage.criticalDamageBonusPercent, j % 2 ? { pursuitPercent: 10, finalRounding: "floor",
          attenuation: { ...c.bodyDamageAttenuation, beforePursuitRounding: "ceil" } } : {}), 0);
      assert.equal(total, 375940);
    }
  }
});

test("Grimnir 3 on turn 6 persists through gale recharge and stacks with Narmaya's Keen and echoes", async ctx => {
  const run = localSimulation(ctx), t = windBuffParty();
  // Earth Old Lignoid, 2026-12-28. Include time spent casting between attacks.
  const elapsed = [8,22,12,11,12,14,13,8,8,8,8,8,17,9,7];
  const swings = [1,2,1,1,1,1,1,2,3,2,1,3,1,1,3];
  const samples = [
    [0, [976,1047,969,1002,979,1003,1012,1000,1002,978,1021,959,952,1028,1008], 2796040],
    [0, [1044,951,956,1011,1029,974,970,1005,1012,1028,998,1041,961,1037,985], 2461439],
    [2, [972,1030,1025,1011,987,1041,1045,1050,972,962,1044,1000,970,1026,1023], 2933768],
  ];
  for (let turn = 1; turn <= 15; turn++) {
    t.settings.characters[1].rates = exampleRates(swings[turn - 1]);
    t.settings.secondsPerTurn = elapsed[turn - 1];
    assert.equal(t.state.enemy.modeBar.mode, [1,1,2,2,3,3,3,3,3,3,1,1,2,3,3][turn - 1]);
    if (turn <= 5) await run(t, undefined, "downside", windCast("220161", 2));
    if (turn === 6) {
      await run(t, undefined, "downside", windCast("220191", 2));
      assert.equal(t.state.actionState.gale.level, 0);
    }
    if (turn === 13) {
      await run(t, undefined, "downside", { ...windCast("222341", 1), targetSlot: 3 });
      await run(t, undefined, "downside", windCast("225941", 3));
      await run(t, undefined, "downside", windCast("225971", 3));
    }
    const [attack] = await run(t);
    const normals = attack.events.filter(e => e.kind === "normal");
    assert.equal(t.state.actionState.gale.level, turn <= 5 ? turn * 2 : turn - 5);
    assert.equal(normals.reduce((n, e) => n + e.bodyHitCount + e.pursuitHitCount, 0),
      [65,67,65,65,65,65,65,67,72,67,65,72,71,71,78][turn - 1]);
    for (const e of normals)
      assert.equal(e.calculation.battleDamageEffects.enemySupplementalDamage, turn < 6 ? 0 : 30000);
    if (turn >= 13) checkWindTa(normals, 3, 30, [samples[turn - 13]]);
  }
  assert.equal(t.state.actionState.windField, "5031");
});

function assertWindTable(event, tableId, multiplier, thresholds, rates) {
  const { trace, attenuationEvidence } = event.damage;
  assert.equal(attenuationEvidence.tableId, tableId);
  assert.equal(trace.intrinsicMultiplier, multiplier);
  assert.deepEqual(trace.attenuation.lines.map(l => l.threshold), thresholds);
  const hit = raw => calculateDamageAttenuation(raw, trace.attenuation).damage;
  thresholds.forEach((v, i) => assert.equal(hit(v + 100) - hit(v), rates[i]));
}

test("Grimnir 1: all four opening casts match the discrete per-hit predictions with one shared LB roll per node", () => {
  const { setup } = windExample("?example=rhomphaia-on");
  const cast = (mode, rolls = []) => {
    const request = buildBattleTurnRequest(setup, createInitialBattleState(setup), mode,
      { characters: {}, secondsPerTurn: 15 }, windCast("220161", 2));
    const event = calculateBattleTurn(request, () => {
      assert.ok(rolls.length, "unexpected extra roll");
      return rolls.shift();
    }).events[0];
    assert.equal(rolls.length, 0);
    return event;
  };
  // Old Lignoid (earth), no prior actions. Check membership, not just min/max.
  const observed = [
    [0, 785575, [131008,130839,130940,130949,130911,130928]],
    [25, 789113, [131629,131575,131335,131708,131487,131379]],
    [0, 784770, [130856,130725,130974,130886,130696,130633]],
    [25, 788159, [131473,131242,131335,131414,131306,131389]],
  ];
  const candidates = [cast("downside"), cast("normal", [.25,.249]), cast("upside")];
  assert.deepEqual(candidates.map(e => e.lbCriticalPercent ?? 0), [0,25,50]);
  for (const event of candidates) {
    assert.equal(event.damage.trace.capPercent, 21);
    assert.equal(event.damage.trace.capContributions.characterAbilityCap, 10);
    assert.equal(event.damage.predictions.length, 101);
  }
  for (const [bonus, total, hits] of observed) {
    assert.equal(hits.reduce((sum, n) => sum + n, 0), total);
    for (const hit of hits) {
      const matches = candidates.filter(e => e.damage.predictions.some(p => p.damage === hit));
      assert.deepEqual(matches.map(e => e.lbCriticalPercent ?? 0), [bonus]);
    }
  }
  assert.ok(automaticAbilityPackets(candidates[1], "downside").every(hit => hit.note.includes("クリティカルLB+25%")));
  setup.request.enemy.elementCode = "1";
  assert.equal(cast("upside").damage.criticalDamageBonusPercent, 0);
});

test("Grimnir 2: replay four linked casts and attacks to reach Lv8, then spend 7 on turn 5", async ctx => {
  const run = localSimulation(ctx);
  const { setup } = windExample("?example=rhomphaia-off");
  const t = { setup, state: createInitialBattleState(setup) };
  // Anila swings, inferred number of critical LB procs, observed ability damage.
  const turns = [
    [1, 0, [130734, 130945, 130692, 130675, 130995, 130911]],
    [1, 0, [130759, 130759, 130894, 130873, 130886, 130806]],
    [2, 1, [133220, 132889, 133054, 133207, 132978, 133137]],
    [2, 0, [130603, 130717, 130768, 130713, 130894, 130709]],
    [0, 1, [155468, 156742, 158065, 156791, 155517, 154683, 154389, 158212, 156987, 154046,
      154340, 154144, 154830, 154732, 155909, 155026, 157428, 157036, 157526, 157134]],
  ];
  for (const [i, [swings, procs, observed]] of turns.entries()) {
    assert.equal(t.state.turn, i + 1);
    assert.equal(t.state.actionState?.gale?.level ?? 0, i * 2);
    assert.equal(t.state.actionState?.assassin?.fullTurn.includes(2) ?? false, i === 2);
    const action = windCast(swings ? "220161" : "220181", 2);
    const request = buildBattleTurnRequest(setup, t.state, "normal", settings, action);
    let roll = 0;
    const generated = calculateBattleTurn(request, () => roll++ < procs ? 0 : .9);
    const [hit, effect] = generated.events;
    assert.equal(hit.hitCount, observed.length);
    assert.equal(hit.lbCriticalPercent ?? 0, procs * 25);
    const predictions = hit.damage.predictions;
    const indices = observed.map(amount => predictions.findIndex(p => p.damage === amount));
    assert.ok(indices.every(index => index >= 0), "all hits must be attainable on T" + (i + 1));
    // Replay the matching rolls only after checking the independently generated candidates.
    const packets = automaticAbilityPackets(hit, "normal", () => (indices.shift() + .5) / predictions.length);
    assert.deepEqual(packets.map(p => p.damage), observed);
    const beforeHp = t.state.enemy.hp;
    t.state = applyGeneratedTurn(t.state, generated, [...packets, effect]);
    if (!swings) assert.equal(beforeHp - t.state.enemy.hp, 3119005);
    assert.equal(t.state.actionState.windReady.grimnir, i + 2);
    assert.equal(t.state.actionState.gale.level, swings ? i * 2 + 1 : 1);
    if (swings) {
      t.settings = { characters: { 1: { rates: exampleRates(swings) } } };
      await run(t);
    }
  }
  assert.equal(t.state.turn, 5);
  assert.equal(t.state.actionState.gale.hits, 20);
  assert.deepEqual(t.state.enemy.debuffs.map(d => d.status), ["1010_15", "1106_15", "1107_15", "66942_5"]);
  assert.deepEqual(t.state.actionState.weaponDebuffs.map(d => d.expiresOnTurn), [10,10,10,10]);
  await assert.rejects(run(t, undefined, "downside", windCast("220161", 2)), /あと1T/);
  for (let i = 0; i < 4; i++) await run(t);
  assert.equal(t.state.turn, 9);
  assert.equal(t.state.enemy.debuffs.length, 4);
  await run(t);
  assert.equal(t.state.enemy.debuffs.length, 0);
});

function assertElementalHits(hits, observed) {
  assert.deepEqual(hits.map(e => e.elementCode), [..."123456"]);
  for (const [loss, values] of observed) {
    assert.equal(values.reduce((sum, n) => sum + n, 0), loss);
    values.forEach((value, i) => assert.ok(hits[i].damage.predictions.some(p => p.damage === value),
      hits[i].elementCode + " missing " + value));
  }
}

test("Summer Anila 1: fire Old Lignoid, 14 opening casts, only water hits crit", () => {
  const { setup } = windExample("?example=rhomphaia-on");
  setup.request.enemy.elementCode = "1";
  const request = buildBattleTurnRequest(setup, createInitialBattleState(setup), "normal",
    { characters: {}, secondsPerTurn: 15 }, windCast("222311", 1));
  const hits = calculateBattleTurn(request, () => 0).events.filter(e => e.kind === "manual-ability");
  assert.deepEqual(hits.map(e => e.damage.trace.amplificationPercent), Array(6).fill(3.7));
  assert.deepEqual(hits.map(e => e.damage.trace.supplementalDamage), [20000,60000,20000,20000,20000,20000]);
  assert.deepEqual(hits.map(e => e.damage.criticalDamageBonusPercent), [0,53.8,0,0,0,0]);
  assertElementalHits(hits, [
    [435478, [57774, 138045, 56644, 65055, 58942, 59018]],
    [436595, [59846, 134904, 57963, 66450, 60110, 57322]],
    [434260, [56908, 137228, 59281, 64201, 57059, 59583]],
    [435059, [58000, 135678, 57661, 67305, 59394, 57021]],
    [439942, [59055, 137271, 58264, 66225, 59281, 59846]],
    [430938, [57737, 135162, 57925, 63661, 58867, 57586]],
    [435323, [58867, 138734, 57624, 65190, 56757, 58151]],
    [438641, [58829, 138562, 58000, 66495, 57172, 59583]],
    [438080, [59846, 137099, 58189, 65100, 59507, 58339]],
    [437343, [59545, 135721, 56945, 66720, 58792, 59620]],
    [435362, [56531, 135506, 59997, 67215, 59507, 56606]],
    [439122, [58565, 137529, 60072, 66315, 56644, 59997]],
    [436164, [59319, 134602, 56606, 66585, 59055, 59997]],
    [439336, [59997, 138562, 58189, 66135, 58980, 57473]],
  ]);
});

test("バレグリームニル2アビは指輪・AFの弱体成功率を敵耐性の前に加算する", () => {
  const { setup } = windExample("?example=rhomphaia-on");
  const request = buildBattleTurnRequest(setup, createInitialBattleState(setup), "normal",
    { characters: {}, secondsPerTurn: 15 }, windCast("220181", 2));
  const state = calculateBattleTurn({ ...request, action: windCast("220161", 2) }, () => .99).endState;
  state.gale.level = 7;
  delete state.windReady;
  const storm = roll => calculateBattleTurn({ ...request, state, debuffSettings: { enemyResistance: 50 } },
    () => roll).endState.weaponDebuffs.some(d => d.kind === "storm");
  assert.equal(storm(.75), false);
  const grimnir = request.calculation.deckConfig.characters[1];
  grimnir.mastery = { ring: [{ bonusId: "0", name: "弱体成功率", value: 9, unit: "percent" }], earring: [] };
  grimnir.artifact = { skills: [{ skillId: "0", name: "弱体成功率", effectValue: "+7.2%" }] };
  // (150 + 9 + 7.2) × 0.5 = 83.1%
  assert.equal(storm(.8309), true);
  assert.equal(storm(.8311), false);
});

test("Summer Anila 1: base accuracy is 85% or 100% before enemy resistance", () => {
  const { setup } = windExample("?example=rhomphaia-on");
  const request = buildBattleTurnRequest(setup, createInitialBattleState(setup), "normal",
    { characters: {}, secondsPerTurn: 15 }, windCast("222311", 1));
  const applied = (roll, enemyResistance = 0) => calculateBattleTurn(
    { ...request, debuffSettings: { enemyResistance } }, () => roll).endState.weaponDebuffs?.map(d => d.kind) ?? [];
  assert.equal(applied(.8499).length, 6);
  assert.deepEqual(applied(.85), ["windDefense"]);
  assert.deepEqual(applied(.9999), ["windDefense"]);
  assert.equal(applied(.6799, 20).length, 6);
  assert.deepEqual(applied(.68, 20), ["windDefense"]);
  assert.deepEqual(applied(.8, 20), []);
});

test("Summer Anila 1: six opening casts match each elemental hit and earth Old Lignoid HP loss", () => {
  const { setup } = windExample("?example=rhomphaia-on");
  const request = buildBattleTurnRequest(setup, createInitialBattleState(setup), "normal",
    { characters: {}, secondsPerTurn: 15 }, windCast("222311", 1));
  const cast = random => calculateBattleTurn(request, random);
  const hits = cast(() => 0).events.filter(e => e.kind === "manual-ability");
  assert.deepEqual(hits.map(e => e.damage.trace.amplificationPercent), Array(6).fill(8.7));
  assert.deepEqual(hits.map(e => e.damage.trace.supplementalDamage), [20000,20000,20000,60000,20000,20000]);
  assert.deepEqual(hits.map(e => e.damage.criticalDamageBonusPercent), [0,0,0,53.8,0,0]);
  const observed = [
    [454138, [60126, 51616, 61863, 157123, 60836, 62574]],
    [451961, [60047, 53112, 59573, 154437, 62850, 61942]],
    [457768, [60955, 52932, 61468, 156831, 62495, 63087]],
    [451529, [62929, 52962, 59889, 154787, 61389, 59573]],
    [455319, [61587, 50510, 62100, 158699, 59810, 62613]],
    [451712, [62969, 52274, 60362, 154671, 60244, 61192]],
  ];
  assertElementalHits(hits, observed);
  // Individual misses on fire and earth must not affect the cast that applies them.
  for (const missed of ["fireDefense", "earthDefense"]) {
    const rolls = [0, 0, 0, 0, 0];
    rolls[missed === "fireDefense" ? 0 : 2] = .99;
    const partial = cast(() => rolls.shift());
    assert.equal(partial.endState.weaponDebuffs.length, 5);
    assert.ok(!partial.endState.weaponDebuffs.some(d => d.kind === missed));
    assert.deepEqual(partial.events.slice(0,6).map(e => e.damage.perHit), hits.map(e => e.damage.perHit));
  }
});

test("Wind damage casts use six elements, defer defense down and share link cooldown", async ctx => {
  const run = localSimulation(ctx), t = windParty();
  const [base] = await run(windParty(), undefined, "upside", windCast("220161", 2));
  const [a] = await run(t, undefined, "upside", windCast("222311", 1));
  const hits = a.events.filter(e => e.kind === "manual-ability");
  assert.deepEqual(hits.map(e => e.elementCode), [..."123456"]);
  assert.deepEqual(hits.map(e => e.damage.trace.advantageous), [false,false,false,true,false,false]);
  assertWindTable(hits[0], "500002", 2, [50000,100000,150000,500000], [50,30,5,1]);
  assert.equal(t.state.turn, 1);
  assert.equal(t.state.actionState.gale.hits, 6);
  assert.equal(t.state.actionState.weaponDebuffs.length, 6);
  assert.deepEqual(t.state.enemy.debuffs.map(d => d.status), ["1021","1022","1023","1024","1025","1026"]);
  assert.equal(t.state.actionState.windReady.anila, 7);
  const log = t.state.events.filter(e => e.kind === "manual-ability").reverse();
  assert.match(log[3].note, /風4\/6hit/);
  assert.ok(t.state.events.some(e => e.note?.includes("本体6hit合計 " + log.reduce((s,e) => s + e.amount,0).toLocaleString("ja-JP"))));
  await assert.rejects(run(t, undefined, "upside", windCast("222311", 1)), /あと6T/);
  await assert.rejects(run(t, undefined, "upside", windCast("220181", 2)), /颶風Lv7必要/);
  const [g] = await run(t, undefined, "upside", windCast("220161", 2));
  assertWindTable(g.events[0], "200002", 1.5, [20000,40000,60000,200000], [80,60,5,1]);
  assert.equal(g.events[0].hitCount, 6);
  assert.ok(Math.abs(g.events[0].damage.trace.commonPreAbilityDamage / base.events[0].damage.trace.commonPreAbilityDamage - 1.25) < 0.001);
  assert.deepEqual(t.state.actionState.gale, { slot:2, level:1, hits:12 });
  await assert.rejects(run(t, undefined, "upside", windCast("220181", 2)), /あと1T/);
  await run(t);
  assert.equal(t.state.actionState.gale.level, 2);
  t.state.actionState.gale.level = 7;
  const [storm] = await run(t, undefined, "upside", windCast("220181", 2));
  assertWindTable(storm.events[0], "600001", 1.5, [60000,80000,100000,200000], [50,30,5,1]);
  assert.equal(storm.events[0].hitCount, 20);
  assert.deepEqual(t.state.actionState.gale, { slot:2, level:0, hits:20 });
  assert.equal(t.state.actionState.weaponDebuffs.filter(d => d.expiresOnTurn === 7).length, 4);
  await assert.rejects(run(t, undefined, "upside", windCast("220161", 2)), /あと1T/);
});

// Earth Old Lignoid, 2026-12-27/28. Damage and CB are observed. Thousandths
// and the number of Narmaya's critical LB procs are compatible rolls, not recorded RNG.
const windChargeRuns = [
  { swings: [3,1,3], rolls: [996, 985], damage: [780724, 450311], burst: 484721 },
  { swings: [1,3,1], rolls: [1042, 977], damage: [814465, 447481], burst: 496893 },
  { rolls: [1030, 957, 1045], procs: 0, damage: [805663, 424284, 1375828], burst: 1345820 },
  { rolls: [1046, 984, 1026], procs: 2, damage: [817399, 433381, 1646139], burst: 1437530, sheep: true },
  { rolls: [1014, 1046, 969], procs: 0, damage: [793927, 454270, 1283221], burst: 1322397 },
  { rolls: [971, 971, 1033], procs: 1, damage: [762387, 429001, 1508934], burst: 1375603 },
];

for (const sample of windChargeRuns) {
  test(`Wind charge attacks reproduce observed parents and CB ${sample.burst}`, async ctx => {
    const run = localSimulation(ctx), t = windBuffParty();
    if (sample.swings) {
      for (const count of sample.swings) {
        t.settings.characters[1].rates = exampleRates(count);
        await run(t);
      }
      assert.equal(t.state.enemy.modeBar.mode, 2);
    } else {
      for (const member of t.state.party) member.charge = 100;
      if (sample.sheep) await run(t, undefined, "downside", { ...windCast("222341", 1), targetSlot: 1 });
    }
    const request = buildBattleTurnRequest(t.setup, t.state, "normal", { ...settings, ...t.settings }, undefined, true);
    let draws = 0;
    const turn = calculateBattleTurn(request, () => draws++ < (sample.procs ?? 0) ? 0.1 : 0.5);
    const charges = turn.events.filter(e => e.kind === "charge-attack");
    assert.deepEqual(charges.map(e => e.actorPosition), sample.damage.length === 2 ? [0,1,2] : [0,1,2,3]);
    assert.equal(charges[2].damage, null);
    const parents = charges.filter(e => e.damage).flatMap((e, i) =>
      automaticAbilityPackets(e, "normal", () => (sample.rolls[i] - 949.5) / 101).map(hit => hit.damage));
    assert.deepEqual(parents, sample.damage);
    assert.equal(turn.chainBurst.count, parents.length);
    assert.equal(calculateChainBurst(parents, turn.chainBurst.modifiers).damage, sample.burst);
    if (sample.procs !== undefined) assert.equal(charges[3].lbCriticalPercent ?? 0, sample.procs * 25);
  });
}

test("Wind charge LB respects affinity, break and gauge-less enemies", () => {
  function charges(elementCode, mode, hasModeGauge = true) {
    const t = windBuffParty();
    Object.assign(t.setup.request.enemy, { elementCode, hasModeGauge });
    Object.assign(t.state.enemy, { elementCode, hasModeGauge });
    for (const member of t.state.party) member.charge = 100;
    const request = buildBattleTurnRequest(t.setup, t.state, "upside", {
      ...settings, enemyInOverdrive: mode === 2, enemyInBreak: mode === 3,
    }, undefined, true);
    return calculateBattleTurn(request).events.filter(e => e.kind === "charge-attack");
  }
  const earth = charges("3", 1);
  assert.equal(earth[3].lbCriticalPercent, 75);
  assert.equal(charges("7", 1)[3].lbCriticalPercent, 75);
  assert.equal(charges("1", 1)[3].lbCriticalPercent, undefined);
  const anila = events => events[1].damage.trace.commonPreAbilityDamage;
  assert.ok(Math.abs(anila(charges("3", 2)) / anila(earth) - 1.05) < 1e-10);
  assert.equal(anila(charges("3", 3)), anila(earth));
  assert.equal(anila(charges("3", 2, false)), anila(earth));
});

test("Party Lightning keeps 30% on charge, yields to a stronger buff and does not stack with OD LB", async ctx => {
  const run = localSimulation(ctx), t = windBuffParty();
  const charges = (enemyInOverdrive = false) => {
    for (const member of t.state.party) member.charge = 100;
    const request = buildBattleTurnRequest(t.setup, t.state, "downside", { ...settings, enemyInOverdrive }, undefined, true);
    return calculateBattleTurn(request).events.filter(e => e.kind === "charge-attack")
      .map(e => e.damage?.trace.commonPreAbilityDamage);
  };
  const base = charges();
  for (const member of t.state.party) member.charge = 0;
  await run(t);
  await run(t);
  assert.ok(t.state.actionState.assassin.fullTurn.includes(1));
  const boosted = charges(true);
  assert.ok(Math.abs(boosted[1] / base[1] - 1.3) < 1e-10);
  assert.ok(Math.abs(boosted[3] / base[3] - 1.3) < 1e-10);
  await run(t, undefined, "downside", windCast("225971", 3));
  assert.ok(Math.abs(charges()[3] / base[3] - (1 + 0.5 * 2 / 3)) < 1e-10);
});

test("Wind party reproduces observed CA on/off hits, gauges, echo duration and 2-chain", async ctx => {
  const run = localSimulation(ctx);
  for (const charge of [true, false]) {
    const t = windParty();
    const gauges = [[58,77,55,30],[86,87,80,30],[100,100,100,30],[0,0,0,60],
      [28,22,25,60],[56,32,50,60],[84,42,75,60],[100,52,100,60]];
    const totals = charge ? [72,65,72,12,90,87,87,65] : [72,65,65,65,65];
    for (const [i, total] of totals.entries()) {
      const ta = i === 0 || (charge && i === 2);
      t.settings = { characters: { 1: { rates: { tripleAttackRatePercent: ta ? 100 : 0,
        doubleAttackRatePercent: charge && i === 4 ? 100 : 0 } } } };
      const [g] = await run(t, undefined, "downside", undefined, charge);
      const events = t.state.events.filter(e => e.turn === i+1);
      const normals = g.events.filter(e => e.kind === "normal");
      assert.equal(events.filter(e => ["damage","pursuit"].includes(e.kind)).length, total, "normal + echo T" + (i+1));
      assert.equal(t.state.actionState.assassin.level, [2,0,1][i%3]);
      assert.equal(normals.reduce((sum,n) => sum+n.bodyHitCount+n.pursuitHitCount,0),total);
      assert.equal(t.state.actionState.gale.level, i+1 + Number(charge && i>=3));
      const off = [[58,77,55,30],[86,87,80,30],[100,97,100,30],[100,100,100,30],[100,100,100,30]];
      assert.deepEqual(t.state.party.map(m => m.charge),charge ? gauges[i] : off[i]);
      if (charge && i===3) {
        assert.deepEqual(g.events.filter(e=>e.kind==="charge-attack").map(e=>e.hitCount),[1,1,0]);
        assert.equal(g.chainBurst.count,2);
        assert.equal(calculateChainBurst([780724,450311],g.chainBurst.modifiers).damage,484721);
        assert.equal(t.state.party[3].shield.amount,4000);
        assert.equal(normals[0].calculation.protagonistNormalAttackSupport.criticalDamageBonusPercent,60);
        assert.equal(normals[0].calculation.bodyDamageAttenuation.criticalHitBonus.supplementalDamage,90000);
      } else {
        assert.deepEqual(normals.map(e=>e.splitCount),[3,1,3,1]);
        assert.equal(normals[0].calculation.abilityPursuitDamage?.effectivePursuitPercentage,charge && i>=4 && i<7 ? 15 : undefined);
      }
    }
  }
});

test("Summer Anila combines her own base, awakening, TA LB, mastery, artifact and targeted weapon rates", () => {
  const member = { masterId: "3040288000", limitBonuses: importCharacterLimitBonuses({
    bonus_list: [{ name: "トリプルアタック確率", current_level: 3 }],
  }), awakening: { formCode: "4", level: 8 },
    mastery: { ring: [{ name: "ダブルアタック確率", unit: "percent", value: 6 }] },
    artifact: { skills: [{ name: "トリプルアタック確率", effectValue: "+1.5%" }] } };
  const weapon = { weaponSkillDoubleAttackRatePercent: 8, weaponSkillTripleAttackRatePercent: 4 };
  assert.deepEqual(characterMultiattackRates(member, weapon, {}), { doubleAttackRatePercent: 29, tripleAttackRatePercent: 17.5 });
  assert.deepEqual(characterMultiattackRates({masterId:member.masterId, awakening:{formCode:"1",level:9}},weapon,{}),
    { doubleAttackRatePercent: 17, tripleAttackRatePercent: 10 });
  assert.deepEqual(characterMultiattackRates({masterId:"3040512000"},weapon,{}), { doubleAttackRatePercent: 20, tripleAttackRatePercent: 10 });
  assert.equal(characterMultiattackRates({masterId:"unknown"},weapon,{}), undefined);
});

test("Wind battle samples Anila at TA19 / DA24, respects crest scope and prioritizes guaranteed TA", () => {
  const { setup } = windExample("?example=rhomphaia-off");
  const request = buildBattleTurnRequest(setup, createInitialBattleState(setup), "normal", settings);
  const attacks = roll => calculateBattleTurn(request, () => roll).events
    .find(e => e.kind === "normal" && e.actorPosition === 1).attackCount;
  assert.deepEqual([0.189,0.19,0.239,0.24].map(attacks), [3,2,2,1]);
  request.calculation.modifiers.extinctionCrestTripleAttackRatePercent = 0;
  request.calculation.modifiers.extinctionCrestDoubleAttackRatePercent = 0;
  assert.deepEqual([0.119,0.12,0.15].map(attacks), [3,2,1]);
  request.calculation.deckConfig.weapons = []; // Mainhand would force the protagonist back to Wind.
  request.calculation.deckConfig.protagonist.elementCode = "1";
  assert.equal(attacks(0.18),3);
  request.calculation.deckConfig.protagonist.memorialItems.includeExtinctionCrestInLocalResults = false;
  assert.equal(attacks(0.18),1);
  request.state = calculateBattleTurn({ ...request, action:windCast("222331",1) }).endState;
  assert.equal(attacks(0.99),3);
});

test("Wind party Gale counts positive hits once per turn, with a 30-hit threshold and level 10 cap", () => {
  const t = windParty();
  const request = buildBattleTurnRequest(t.setup,t.state,"downside",settings);
  const generated = calculateBattleTurn(request);
  for (const [hits, level, expected] of [[29,0,0],[30,0,1],[60,0,1],[30,10,10]]) {
    generated.endState.gale.level = level;
    const packets = Array.from({length:hits+1},(_,i)=>({kind:"damage",actorPosition:0,damage:i===0 ? 0 : 1}));
    const after = applyGeneratedTurn(t.state,generated,packets);
    assert.equal(after.actionState.gale.level,expected);
    assert.equal(after.actionState.gale.hits,0);
  }
});

test("Wind party checks each recipient, defeated support, non-critical hits and the stamp book", async ctx => {
  const t = windParty(), run = localSimulation(ctx);
  const anila = () => calc({ ...t.setup.request, attacker: { characterSlot: 1, currentHpPercent: 100 } });
  const stamped = anila();
  assert.equal(stamped.result.normalAttackSupport.perpetuityAttackPercent,20);
  assert.equal(stamped.battleHp.characters[0].divineStampBookPercent,10);
  t.deck.protagonist.memorialItems.items["9016"].enabled = false;
  assert.equal(anila().result.normalAttackSupport.perpetuityAttackPercent,10);
  t.state = createInitialBattleState(t.setup);
  t.state.enemy.attacks = false;
  assert.equal(t.state.party[1].charge,30);
  t.state.party[2].debuffs.push({name:"弱体",expiresOnTurn:3});
  t.setup.request.enemy.elementCode = "1";
  const [first] = await run(t);
  const actors = first.events.filter(e=>e.kind==="normal").map(e=>e.calculation);
  assert.equal(actors[0].normalAttackSupport.perpetuityAttackPercent,10);
  assert.equal(actors[2].normalAttackSupport.perpetuityAttackPercent,0);
  assert.equal(actors[2].normalAttackSupport.wind.defense,30);
  assert.equal(actors[3].normalAttackSupport.normalAttackAmplificationPercent,20);
  assert.equal(t.state.events.filter(e=>e.kind==="pursuit").length,21);
  assert.ok(!t.state.events.some(e=>e.note?.includes("ナルメア・クリティカル")));
  t.state.party[1].hp = 0;
  t.state.party[3].hp = 0;
  const [second] = await run(t);
  assert.equal(second.events.find(e=>e.kind==="normal").calculation.normalAttackSupport.wind,undefined);
  assert.equal(t.state.events.filter(e=>e.kind==="pursuit" && e.turn===2).length,0);
  assert.equal(t.state.actionState.gale.level,1);
});

test("Wind party Narmaya double action lasts one turn and Keen only tops up earring damage", async ctx => {
  const t = windParty(), run = localSimulation(ctx);
  t.state.party[3].charge = 100;
  t.state.party[2].charge = 100;
  t.deck.characters[2].mastery = {ring:[],earring:[{ bonusId:"160008",name:"与ダメージ上昇",value:12000,unit:"flat" }]};
  const [first] = await run(t,undefined,"downside",undefined,true);
  assert.equal(first.chainBurst,undefined);
  const ca = first.events.find(e=>e.windCharge==="narmaya");
  assert.equal(ca.damage.trace.supplementalDamage,90000);
  assert.equal(ca.damage.trace.capContributions.windCriticalCap,3);
  assert.equal(t.state.party[3].charge,0);
  for (const count of [2,1]) {
    const [g] = await run(t);
    const normals = g.events.filter(e=>e.kind==="normal" && e.actorPosition===3);
    assert.equal(normals.length,count);
    const stages = normals[0].calculation.bodyDamageAttenuation;
    assert.equal(stages.criticalHitBonus.capPercent,3);
    assert.equal(stages.supplementalDamagePerHit + stages.criticalHitBonus.supplementalDamage,90000);
    assert.equal(t.state.party[3].charge,0);
  }
});

test("Wind party keeps elemental support separate from dark buffs and shields every living ally", async ctx => {
  const t = windParty(), run = localSimulation(ctx);
  Object.assign(t.deck.characters[0],{characterId:"3040456000",elementCode:"6"});
  t.state = createInitialBattleState(t.setup);
  t.state.enemy.attacks = false;
  t.state.party[2].charge = 100;
  await run(t,undefined,"downside",{kind:"ilsa-ability",ability:1,characterSlot:1});
  const [g] = await run(t,undefined,"downside",undefined,true);
  const ally = slot => g.events.find(e=>e.kind==="normal" && e.actorPosition===slot).calculation;
  assert.equal(ally(1).normalAttackSupport.wind,undefined);
  assert.equal(ally(1).abilityPursuitDamage.effectivePursuitPercentage,20);
  assert.equal(ally(3).abilityPursuitDamage,undefined);
  assert.equal(ally(3).normalAttackSupport.criticalDamageBonusPercent,30);
  assert.equal(t.state.party[1].shield.amount,4000);
  assert.equal(t.state.actionState.allyBuffs[1]?.["6622"],undefined);
});

test("1930 with CA off resets on the second and fifth turn ends of the recorded Wind party", () => {
  const t = lightning(200);
  Object.assign(t.deck.weapons[0], {uncapLevel:5, skillLevel:20});
  const deck = resolveCalculatorDeckConfig(t.deck).deck;
  // Recorded hit counts, independent of each character's attack generation.
  deck.characters = ["3040288000","3040261000","3040335000"].map((masterId,i) =>
    ({masterId,slot:i+1,elementCode:"4",position:"front"}));
  const state = {turn:1};
  for (const [turn,level] of [2,0,1,2,0].entries()) {
    const setup = prepareAssassin(deck,state,[]);
    const buff = state.assassin;
    assert.equal(sharpSource(buff,0),"1930");
    assert.equal(sharpSource(buff,1),turn===2 ? "1930" : undefined);
    buff.hits = 27 + (turn===0 ? 9 : 2) + 27 + 9;
    assert.equal(finishAssassin(buff,setup,state.turn,[]),turn===0 ? 72 : 65);
    assert.equal(buff.level,level);
    assert.deepEqual(buff.fullTurn,level===0 ? [0,1,2,3] : [0]);
    assert.equal(buff.doubleStrike,false);
    state.turn++;
  }
});

test("1930 opens once, counts actual split hits, and grants two full actions at 240 only on reset", async ctx=>{
  const run=localSimulation(ctx);
  for (const level of [239,240]) {
    const t=lightning(level);
    const [opening]=sharpNormals((await run(t))[0]);
    assert.equal(t.state.actionState.assassin.level,1);
    assert.match(t.state.events[0].note,/^9hit/);
    const [plain]=sharpNormals((await run(t,{targetHits:39}))[0]);
    assert.ok(Math.abs(raw(opening)/raw(plain)-1.3)<1e-9);
    assert.equal(t.state.actionState.assassin.level,1);
    await run(t,{targetHits:40});
    assert.equal(t.state.actionState.assassin.level,2);
    assert.equal(t.state.actionState.assassin.doubleStrike,false);
    await run(t,{targetHits:40});
    assert.equal(t.state.actionState.assassin.level,0);
    const attacks=sharpNormals((await run(t,{targetHits:0}))[0]);
    assert.equal(attacks.length,level===240?2:1);
    for(const a of attacks) assert.equal(normalProfile(a),"normal-attack-assassin");
    assert.equal(normalProfile(sharpNormals((await run(t))[0])[0]),"normal-attack-standard");
  }
});

test("1930 rolls up manual packets, echoes and a surviving hit counter at the 40-hit boundary",()=>{
  for(const level of [219,220]){
    const t=lightning(level);
    t.state.enemy.attacks=true;
    const request = () => buildBattleTurnRequest(t.setup,t.state,"downside",settings);
    const g=calculateBattleTurn(request());
    const packets=Array.from({length:39},(_,i)=>({actorPosition:0,kind:i<30?"manual-ability":"pursuit",damage:1}));
    const manual=applyGeneratedTurn(t.state,{...g,advancesTurn:false,endState:{...g.endState,turn:1}},packets.slice(0,30));
    assert.equal(manual.actionState.assassin.hits,30);
    t.state=manual;
    const next=applyGeneratedTurn(t.state,calculateBattleTurn(request()),packets.slice(30),{enemyAttack:{damage:300}});
    assert.equal(next.actionState.assassin.level,level===220?2:1);
    assert.equal(next.actionState.assassin.hits,0);
    assert.equal(next.events.filter(e=>e.note?.includes("稲妻の連撃・被ダメージカウンター")).length,level===220?1:0);
  }
});

test("1831 and 1930 use the stronger first action and keep the turn-long effect on the second",async ctx=>{
  const t=lightning(240,1831);
  const run=localSimulation(ctx);
  await run(t,{targetHits:40});
  await run(t,{attacked:false,targetHits:40});
  const [first,second]=sharpNormals((await run(t))[0]);
  assert.ok(Math.abs(raw(first)/raw(second)-2/1.3)<1e-9);
  assert.deepEqual(first.bodyDamageAttenuation.profile,second.bodyDamageAttenuation.profile);
  assert.deepEqual(t.state.actionState.assassin.once,[]);
});

test("1662 counts one opening aura, both Manadiver casts and the current charge attack, even after restore", async ctx => {
  const run = localSimulation(ctx);
  const t = withAbilities(battle(1662),"130401","201861");
  t.deck.summons = [{summonId:"2040338000",position:"main",slot:1,level:150,uncapLevel:4,attackOverride:0,hpOverride:0}];
  const initial = createInitialBattleState(t.setup);
  t.state.party[0].hp=5000;
  await run(t,undefined,"downside",use("class5-manadiver:fixed:1"));
  await run(t,undefined,"downside",use("201861"));
  assert.equal(t.state.actionState.allyBuffs[0]["65271"].count,3);
  assert.equal(t.state.party[0].charge,30);
  assert.equal(t.state.turn,1);
  for (const count of [4,5,5]) {
    t.state.party[0].charge=100;
    const [g,end]=await run(t,undefined,"downside",undefined,true);
    assert.equal(g.weaponTurnEnd.weaponSkillState.crest,count);
    assert.equal(auto(end).length,Number(count===5));
    assert.equal(t.state.actionState.allyBuffs[0]["65271"].count,count);
    const saved=serializeBattleSession(t.setup,t.state,[],settings,"downside");
    t.state=restoreBattleSession(saved,t.setup,initial).state;
  }
  assert.equal(t.state.party[0].hp,7000);
  assert.equal(auto((await run(t,{crest:0}))[1]).length,0);
  assert.equal(auto((await run(t))[1]).length,1);
  assert.equal(t.state.party[0].hp,8000);
});

test("1755 counts only Aurora crests and never invents the unresolved damage", async ctx => {
  const run=localSimulation(ctx);
  const t=battle(1755);
  t.state.enemy.attacks=false;
  t.deck.summons=[{summonId:"2040350000",position:"grid",slot:1,level:150,uncapLevel:4,attackOverride:0,hpOverride:0}];
  await run(t);
  assert.equal(t.state.actionState.allyBuffs,undefined);
  t.state.actionState.allyBuffs={0:{65271:{count:5},65311:{count:4}}};
  assert.equal(auto((await run(t))[1]).length,0);
  t.state.party[0].charge=100;
  const [g,end]=await run(t,undefined,"downside",undefined,true);
  assert.equal(g.weaponTurnEnd.weaponSkillState.crest,5);
  assert.equal(auto(end)[0].damage,null);
  assert.equal(t.state.party[0].charge,10);
  t.state.actionState.allyBuffs[0]["65311"].count=6;
  await assert.rejects(run(t));
});

test("1829 counts stacked crests once, expires timed effects and respects explicit totals", async ctx => {
  const run=localSimulation(ctx);
  const t=withAbilities(battle(1829),"130401","201861");
  t.state.party[0].hp=1000;
  await run(t,undefined,"downside",use("class5-manadiver:fixed:1"));
  await run(t,undefined,"downside",use("201861"));
  const inputs={additionalBuffs:{0:10}};
  await run(t,inputs);
  assert.equal(t.state.party[0].hp,2200);
  assert.ok(t.state.events.some(e=>e.note.includes("強化効果 12個")));
  await run(t,{...inputs,buffCount:0});
  assert.equal(t.state.party[0].hp,2200);
  await run(t,inputs);
  assert.equal(t.state.party[0].hp,3400);
  assert.equal(t.state.actionState.allyBuffs[0]["1383"],undefined);
  await run(t,inputs);
  assert.equal(t.state.party[0].hp,3400);
  assert.ok(t.state.events.some(e=>e.note.includes("強化効果 11個")));
});

test("1829 rechecks each Earth ally after barrier loss, deduplicating status IDs and excluding debuffs", () => {
  for (const shield of [300,301]) {
    const t=withDefender(battle(1829),"3040058000","3");
    t.state.party[0].hp=1000;
    t.state.party[0].shield={amount:shield,expiresOnTurn:2};
    t.state.party[0].buffs=Array.from({length:11},(_,i)=>({status_id:String(5000+i)}));
    t.state.party[0].buffs.push({status_id:"5000",count:3},{status:"6000",kind:"debuff"},{status:"6100",expiresOnTurn:1});
    t.state.party[1].hp=1000;
    step(t,{damage:300,inputs:{additionalBuffs:{1:12}},...incoming({target:"0",passiveAllies:true})});
    assert.equal(t.state.party[0].hp,shield===300?1000:2200);
    assert.equal(t.state.party[1].hp,2200);
  }
});

test("crest and periodic damage, unknown multipliers, victory and knockout gates", async ctx => {
  const run = localSimulation(ctx);
  for (const id of [1662,1755]) {
    const t = battle(id);
    t.state.enemy.attacks = false;
    t.state.party[0].hp = 8000;
    assert.equal(auto((await run(t,{crest:4}))[1]).length,0);
    const [e] = auto((await run(t,{crest:5}))[1]);
    if (id === 1662) {
      assert.equal(e.damage.trace.intrinsicMultiplier,4);
      assert.equal(t.state.party[0].hp,9000);
    } else {
      assert.equal(e.damage,null);
      assert.equal(t.state.party[0].charge,30);
    }
  }
  const t = battle(1830,1830);
  t.state.enemy.attacks = false;
  for (let i = 1; i <= 3; i++) assert.equal(auto((await run(t))[1]).length,Number(i === 3));
  const kill = battle(1662);
  kill.state.party[0].hp = 8000;
  kill.state.enemy.attacks = false;
  kill.state.enemy.hp = 2000;
  await run(kill, {crest:5});
  assert.equal(kill.state.enemy.hp,0);
  assert.ok(kill.state.events.some(e=>e.kind === "automatic-ability"));
  assert.equal(kill.state.party[0].hp,8000);
  const victory = battle(1663);
  victory.state.enemy.hp = 1;
  assert.equal((await run(victory)).length,1);
  const ko = battle(1662);
  ko.state.party[0].hp = 1;
  assert.equal((await run(ko,{crest:5})).length,1);
  assert.equal(ko.state.party[0].hp,0);
});

test("Futsunomitama counts actions not swings, starts double action on the next turn, then spends ten stacks", async ctx => {
  const run = localSimulation(ctx);
  const t = battle(3017);
  t.state.enemy.attacks = false;
  Object.assign(t.deck.weapons[0],{level:250,uncapLevel:6,skillLevel:25});
  const [first] = await run(t,{thunderstruck:9,retribution:8},"upside");
  assert.deepEqual(auto(first).map(e=>e.hitCount),[4]);
  assert.deepEqual(t.state.actionState.weaponLevels,{thunderstruck:10,retribution:9});
  const [second,end] = await run(t,undefined,"upside");
  assert.deepEqual(auto(second).map(e=>e.hitCount),[4,4]);
  assert.deepEqual(auto(end).map(e=>e.hitCount),[3]);
  assert.equal(t.state.actionState.weaponLevels.retribution,0);
  assert.ok(t.state.enemy.debuffs.some(d => d.name === "被ダメージ20%UP" && d.remaining === "1T"));
  assert.equal(debuffAmount(t.state.actionState.weaponDebuffs, "stackResistance"),30);
  const [boosted] = await run(t);
  assert.equal(boosted.events.find(e=>e.kind==="normal").calculation.battleDamageEffects.enemyDamageTakenAmplificationPercent,20);
  assert.equal(debuffAmount(t.state.actionState.weaponDebuffs, "amplify"),0);
  assert.equal(t.state.actionState.weaponLevels.retribution,2);
  const [,immediate] = await run(t,{thunderstruck:9,retribution:9});
  assert.deepEqual(auto(immediate).map(e=>e.hitCount),[3]);
});

test("weapon debuffs use post-resistance accuracy, strict random boundaries and opposite incoming scenarios", () => {
  assert.equal(debuffChance(100,10,50,20),77);
  assert.equal(debuffChance(50,0,0,20),60);
  assert.equal(debuffChance(10000,0,100),0);
  assert.equal(debuffChance(10000,0,90),100);
  assert.equal(debuffRoll("normal",10,()=>0.1),false);
  assert.equal(debuffRoll("normal",10,()=>0.099),true);
  assert.equal(debuffRoll("upside",0,Math.random),false);
  assert.equal(debuffRoll("downside",1,Math.random,true),true);
  assert.equal(debuffRoll("upside",99,Math.random,true),false);
});

test("distinct frames coexist, refresh at cap, and newest removable status is cleansed first", () => {
  const effects = [];
  putDebuff(effects,"resistance",1,0);
  for (let i=0;i<4;i++) putDebuff(effects,"stackResistance",i+1,i*10);
  putDebuff(effects,"shock",4,30,12);
  putDebuff(effects,"amplify",4,30);
  putDebuff(effects,"amplify",4,35);
  assert.deepEqual(effects.map(e=>e.count),[1,3,10,1]);
  assert.equal(activeDebuffs(effects,5,180).length,2);
  assert.equal(activeDebuffs(effects,5,210).length,0);
  assert.equal(cleanseLatest(effects,removableEnemyDebuff).kind,"stackResistance");
  assert.equal(cleanseLatest(effects,removableEnemyDebuff).kind,"resistance");
  assert.equal(cleanseLatest(effects,removableEnemyDebuff),undefined);
});

test("1114 rolls per action after damage and never refreshes on a resisted application", () => {
  const t = battle(1114);
  const [first] = step(t,{mode:"upside"});
  assert.equal(first.battleDamageEffects.standardDefenseDownPercent,0);
  assert.deepEqual(t.state.actionState.weaponDebuffs,[{kind:"defense",count:1,expiresAt:180}]);
  const [second] = step(t,{mode:"upside",patch:{debuffSettings:{enemyResistance:100}}});
  assert.equal(second.battleDamageEffects.standardDefenseDownPercent,10);
  assert.equal(t.state.actionState.weaponDebuffs[0].expiresAt,180);
  t.state.turn = t.state.actionState.turn = 12;
  t.state.actionState.elapsedSeconds = 165;
  step(t);
  assert.deepEqual(t.state.enemy.debuffs,[]);
  const grid = battle(497,1114);
  step(grid,{mode:"upside"});
  assert.deepEqual(grid.state.enemy.debuffs,[]);
});

test("537 grants one veil on first attack, 497 needs a rate and skips unremovable effects", () => {
  const t = battle(537,537,497);
  const patch = {debuffSettings:{incomingChance:100}};
  step(t,{patch});
  assert.equal(t.state.party[0].debuffs.length,0);
  assert.ok(t.state.events.some(e=>e.note==="弱体無効を消費"));
  step(t,{patch});
  assert.equal(t.state.party[0].debuffs.length,1);
  t.state.party[0].debuffs.push({name:"locked",removable:false});
  step(t,{patch:{debuffSettings:{cleanseChance:100}}});
  assert.deepEqual(t.state.party[0].debuffs,[{name:"locked",removable:false}]);
  assert.ok(t.state.events.some(e=>e.actor==="暁の結界"));
  const fire = battle(497,537);
  step(fire,{patch});
  assert.equal(fire.state.party[0].debuffs.length,1);
});

test("party clear removes the latest removable effect and full recovery keeps locked effects", () => {
  const t = battle(497);
  t.state.party[0].debuffs = [{name:"old"},{name:"new"},{name:"locked",removable:false}];
  const g = calculateBattleTurn(buildBattleTurnRequest(t.setup,t.state,"downside",settings));
  const useEffect = effect => {
    t.state = applyGeneratedTurn(t.state,{...g,advancesTurn:false},[{kind:"effect",name:effect,effect,actorPosition:0}]);
    return t.state.party[0].debuffs.map(d=>d.name);
  };
  assert.deepEqual(useEffect("party-clear"),["old","locked"]);
  assert.deepEqual(useEffect("fighter-full-heal"),["locked"]);
});

test("2209 upgrades only at 210 and 240, and its bonus feeds both independent 2590 rolls", () => {
  const t = withAbilities(battle(2590),"170401","203621");
  const key = {...t.deck.weapons[0],weaponId:"1040017100",slot:2,position:"grid",skill2Id:"2209",uncapLevel:6,skillLevel:20};
  t.deck.weapons.push(key);
  for (const [level,amount] of [[209,undefined],[210,5],[239,5],[240,10]]) {
    key.level=level;
    assert.equal(calculateOtherWeaponSkills(resolveCalculatorDeckConfig(t.deck).deck).abilityAccuracy?.effectivePercent,amount);
  }
  const action = use("203621");
  // Lv10 adds 8 points before resistance, moving the threshold from 50% to 54%.
  for (const [jobLevel, threshold] of [[9,.50],[10,.54],[20,.54]]) {
    t.deck.protagonist.jobLevel = jobLevel;
    const r = buildBattleTurnRequest(t.setup,t.state,"normal",{...settings,debuffSettings:{baseAccuracy:90,enemyResistance:50}},action);
    const rolls = [.99,.99,threshold-.001,threshold];
    const g = calculateBattleTurn(r,()=>rolls.shift());
    assert.deepEqual(g.endState.weaponDebuffs,[{kind:"resistance",count:1,expiresAt:180}]);
    assert.equal(rolls.length,0);
    assert.equal(calculateBattleTurn({...r,mode:"upside",debuffSettings:{immune:1}}).endState.weaponDebuffs,undefined);
  }
});

test("3017 shock resists cleanse, expires after 180 seconds and cannot grant stale double action", () => {
  const t = battle(3017);
  Object.assign(t.deck.weapons[0],{level:250,uncapLevel:6,skillLevel:25});
  step(t,{inputs:{thunderstruck:9},patch:{debuffSettings:{clearEnemy:1}}});
  assert.deepEqual(t.state.enemy.debuffs.map(e=>e.name),["感電Lv10","天譴Lv1"]);
  t.state.turn = t.state.actionState.turn = 13;
  t.state.actionState.elapsedSeconds = 180;
  const actions = step(t,{mode:"upside",patch:{debuffSettings:{immune:1}}});
  assert.equal(actions.length,1);
  assert.equal(t.state.actionState.weaponLevels.thunderstruck,0);
  assert.throws(()=>step(t,{patch:{debuffSettings:{incomingChance:101}}}));
  const invalid = {kind:"defense",count:4,expiresAt:300};
  assert.throws(()=>step(t,{patch:{state:{...t.state.actionState,weaponDebuffs:[invalid]}}}));
});

function withAbilities(t, jobId, ...abilityIds) {
  t.state.enemy.attacks = false;
  Object.assign(t.deck.protagonist, { jobId, abilityIds });
  return t;
}
const use = abilityId => ({ kind:"weapon-ability", abilityId });

test("Hercules repeats the damage action, not the cooldown or costs, and stops at victory", async ctx => {
  const run = localSimulation(ctx);
  const id = "class4-robin-hood:fixed:1";
  const t = withAbilities(battle(1009), "440301", "200491");
  const [g] = await run(t, undefined, "downside", use(id));
  assert.equal(t.state.turn,1);
  assert.deepEqual(g.events.filter(e=>e.damage).map(e=>e.hitCount), [5,5,1]);
  assert.equal(g.endState.weaponCasts.arrows,2);
  assert.equal(g.endState.protagonistHitCount,11);
  assert.equal(g.endState.weaponCasts.readyOnTurn[id],6);
  const saved = structuredClone(t.state);
  await assert.rejects(run(t, undefined, "downside", use(id)), /再使用待ち/);
  await assert.rejects(run(t, undefined, "downside", use("1000")), /未装備/);
  assert.deepEqual(t.state,saved);
  t.state.enemy.hp = 1;
  await run(t, undefined, "downside", use("200491"));
  assert.equal(t.state.events.filter(e=>e.kind === "manual-ability").length,11);
  const sub = withAbilities(battle(1827,1009),"110001","1000");
  const [single] = await run(sub, undefined, "downside", use("1000"));
  assert.equal(single.events.filter(e=>e.damage).length,1);
  const armor = withAbilities(battle(1009), "440301", "1000");
  const [repeated] = await run(armor, undefined, "upside", use("1000"));
  const hits = repeated.events.filter(e=>e.kind==="manual-ability" && e.damage);
  assert.equal(repeated.events.filter(e=>e.name==="フォックストロット").length,1);
  assert.equal(hits.length, 2);
  assert.ok(hits[1].damage.trace.commonPreAbilityDamage > hits[0].damage.trace.commonPreAbilityDamage);
  assert.equal(repeated.endState.weaponDebuffs.filter(d => d.kind === "armorDefense").length, 1);
});

test("healing ability use refreshes one shared prayer and the buff expires before attacks on T+7", async ctx => {
  const run = localSimulation(ctx);
  const t = withAbilities(battle(611,611),"440301","3021","3050");
  t.state.party[0].debuffs.push({removable:false},{name:"poison"});
  await run(t,undefined,"downside",use("3021"));
  assert.deepEqual(t.state.party[0].debuffs,[{removable:false}]);
  assert.deepEqual(t.state.actionState.weaponCasts.prayer,{count:1,expires:8});
  await run(t);
  await run(t,undefined,"downside",use("3050"));
  assert.deepEqual(t.state.actionState.weaponCasts.prayer,{count:2,expires:9});
  const damage = async turn => {
    t.state.turn = t.state.actionState.turn = turn;
    await run(t);
    return t.state.events.find(e=>e.kind === "damage").amount;
  };
  assert.ok(await damage(8) > await damage(9));
  assert.equal(t.state.actionState.weaponCasts.prayer,undefined);
});

test("Safe Haven dispatches dispel healing once and tracks time and turn durations separately", async ctx => {
  const run = localSimulation(ctx);
  const t = withAbilities(battle(2590,1827,1827),"170401","203621");
  t.state.party[0].hp = 8000;
  t.state.enemy.buffs = [{removable:false},{name:"one"},{name:"two"}];
  await run(t,undefined,"downside",use("203621"));
  assert.equal(t.state.party[0].hp,9000);
  assert.equal(t.state.enemy.buffs.length,2);
  assert.equal(t.state.events.filter(e=>e.kind === "manual-ability").length,6);
  assert.deepEqual(t.state.actionState.weaponDebuffs.map(d=>d.kind), ["mistAttack","mistDefense","resistance","accuracy"]);
  assert.equal(t.state.enemy.debuffs.length,4);
  t.state.enemy.attacks = true;
  await run(t);
  assert.equal(t.state.party[0].hp,9000);
  assert.equal(t.state.actionState.weaponCasts.dodge,false);
  t.state.enemy.attacks = false;
  t.state.turn = t.state.actionState.turn = 3;
  t.state.actionState.elapsedSeconds = 30;
  await run(t);
  assert.deepEqual(t.state.enemy.debuffs.map(d=>d.remaining),["135秒","135秒","135秒"]);
  assert.equal(t.state.enemy.debuffs[2].name,"弱体耐性20%DOWN");
  t.state.turn = t.state.actionState.turn = 12;
  t.state.actionState.elapsedSeconds = 165;
  await run(t);
  assert.deepEqual(t.state.enemy.debuffs,[]);
  const d = withAbilities(battle(1827),"110001","3040");
  d.state.party[0].hp = 9998;
  await run(d,undefined,"downside",use("3040"));
  assert.equal(d.state.party[0].hp,10000);
});

test("Continental Tailoring replaces 9T with 7T only in the main slot, including across save/restore", async ctx => {
  const run = localSimulation(ctx);
  for (const [ids, ready] of [[[2589],8], [[1827,2589],10]]) {
    const t = withAbilities(battle(...ids),"170401","203631");
    const initial = structuredClone(t.state);
    await run(t, undefined,"downside",use("203631"));
    const save = serializeBattleSession(t.setup,t.state,[initial],settings,"downside");
    t.state = restoreBattleSession(save,t.setup,initial).state;
    assert.equal(t.state.actionState.weaponCasts.readyOnTurn["203631"],ready);
    assert.equal(t.state.party[0].veil,true);
    t.state.enemy.attacks = true;
    await run(t);
    assert.equal(t.state.actionState.weaponCasts.protection,1);
    t.state.turn = t.state.actionState.turn = ready - 1;
    await assert.rejects(run(t,undefined,"downside",use("203631")),/再使用待ち/);
    t.state.turn = t.state.actionState.turn = ready;
    await run(t,undefined,"downside",use("203631"));
    assert.equal(t.state.actionState.weaponCasts.protection,2);
  }
});

// Observation amounts below are deliberately synthetic, not new skill tables.
test("remaining seven: OD uses matching SLv per weapon, main only for 826, and never alters HP damage", async ctx => {
  const run = localSimulation(ctx);
  const t = battle(826,321,321,826);
  t.state.enemy.attacks = false;
  const [main,a,b,sub] = t.deck.weapons;
  for (const w of [main,sub]) w.skillObservation = {skillId:"826",skillLevel:15,amountPercent:25};
  for (const w of [a,b]) Object.assign(w,{level:100,uncapLevel:3,skillLevel:10,skillObservation:{skillId:"321",skillLevel:10,amountPercent:10}});
  const capacity = 1000000;
  const [g] = await run(t,{overdriveCapacity:capacity});
  assert.deepEqual(g.overdrive,{capacity,party:20,mc:25});
  assert.equal(t.state.enemy.overdriveRemaining,capacity-Math.floor((1e9-t.state.enemy.hp)*145/100));
  b.skillLevel = 9;
  main.level = 119;
  const plan = () => calculateBattleTurn(buildBattleTurnRequest(t.setup,t.state,"downside",{...settings,weaponSkillState:{overdriveCapacity:capacity}})).overdrive;
  assert.deepEqual(plan(),{capacity,party:10,mc:0});
  main.level = 120;
  assert.equal(plan().mc,25);
  t.state.enemy.overdriveRemaining = 1;
  await run(t,{overdriveCapacity:capacity});
  assert.equal(t.state.enemy.overdriveRemaining,0);
});

test("remaining seven: targeted 538 stacks on dodge, refreshes, caps DA and expires after five turns", () => {
  const t = withDefender(battle(538));
  Object.assign(t.deck.weapons[0],{level:100,uncapLevel:3,skillLevel:10,
    feralObservation:{skillLevel:10,da:8,cap:12,hostility:150}});
  const attack = () => calculateBattleTurn(buildBattleTurnRequest(t.setup,t.state,"downside",settings));
  const da = () => attack().events.find(e=>e.kind==="normal").calculation.multiattackRates.weaponSkillDoubleAttackRatePercent;
  step(t,incoming({target:"1"}));
  assert.equal(da(),0);
  step(t,incoming({target:"0",dodge:{"0":100}}));
  assert.equal(t.state.party[0].hp,10000);
  assert.equal(da(),8);
  assert.equal(attack().incomingAttack.probabilities[0].percent,25000/350);
  step(t,incoming({target:"0"}));
  assert.equal(da(),12);
  t.state.turn = t.state.actionState.turn = 8;
  assert.equal(da(),12);
  t.state.turn = t.state.actionState.turn = 9;
  assert.equal(da(),0);
  assert.equal(attack().incomingAttack.probabilities[0].percent,50);
});

test("remaining seven: bounty needs exact level, SLv, frame, weapon position and activation level", () => {
  for (const id of [859,2882]) {
    const t = battle(id,id);
    const [main,sub] = t.deck.weapons;
    for (const w of [main,sub]) w.bountyObservation = {skillId:String(id),level:5,skillLevel:15,amountPercent:10};
    const result = level => calc({...t.setup.request,battleEffects:{enemyBountyLevel:level}});
    const count = level => (result(level).weaponEvents ?? []).filter(e=>e.skillId===String(id)).length;
    assert.equal(count(0),0);
    assert.equal(count(4),0);
    if (id===859) {
      assert.equal(result(5).result.multiattackRates.weaponSkillDoubleAttackRatePercent,10);
      main.level = 119;
      assert.equal(count(5),0);
      main.level = 120;
    } else {
      assert.equal(count(5),0);
      for (const w of [main,sub]) w.bountyObservation.frame = "normal-attack-up";
      assert.equal(count(5),2);
      assert.equal(result(5).result.baseDamage.attackBeforeDefense, result(4).result.baseDamage.attackBeforeDefense * 1.2);
      sub.skillLevel = 14;
    }
    assert.equal(count(5),1);
    main.skillLevel = 14;
    assert.equal(count(5),0);
  }
});

test("remaining seven: 1275 requires the selected emblem, checks startup, cost and companion CA", async ctx => {
  const run = localSimulation(ctx);
  const t = withAbilities(battle(1275,1275),"300301","200551");
  const main = t.deck.weapons[0];
  t.state.party[0].charge = 30;
  const cast = () => run(t,undefined,"downside",use("200551"));
  await assert.rejects(cast(),/3ターン/);
  main.emblem = "天聖";
  await cast();
  assert.equal(t.state.party[0].charge,10);
  for (const turns of [2,2,1]) {
    const [r] = await run(t);
    assert.equal(r.events.filter(e=>e.kind==="normal").length,turns);
  }
  const m = withAbilities(battle(1275,1275),"300301");
  m.deck.weapons[0].emblem = "魔獄";
  m.deck.weapons[1].weaponId = "1040016100";
  await run(m,undefined,"downside",use("class4-chrysaor:fixed:1"));
  m.state.party[0].charge = 100;
  const [g] = await run(m,undefined,"downside",undefined,true);
  assert.deepEqual(auto(g).map(e=>e.weaponSkillId),["1275"]);
  main.emblem = "英勇";
  t.setup.request.enemy.maxHp = 400000;
  const r = calc(t.setup.request);
  assert.equal(r.weaponEvents.find(e=>e.skillId==="1275").values.abilitySupplemental,20000);
  assert.equal(r.result.otherWeaponSkills.abilityDamageCap.effectivePercent,20);
});

test("remaining seven: 2654 needs a selected anklet, 280% boost and the first destroyer slot", () => {
  for (const [weaponId,summonId] of [["1040621200","2040020000"],["1040714700","2040047000"]]) {
    const t = battle(2654,2654);
    for (const w of t.deck.weapons) Object.assign(w,{weaponId,level:200,uncapLevel:5,skillLevel:1});
    const [main,sub] = t.deck.weapons;
    t.deck.summons = [{summonId,level:250,uncapLevel:6,slot:1,position:"main"}];
    const bonus = () => (calc(t.setup.request).weaponEvents ?? []).filter(e=>e.skillId==="2654").map(e=>e.values.separateSupplemental);
    sub.anklet = "神技";
    t.setup.request.supportSummon = {summonId};
    assert.deepEqual(bonus(),[]);
    main.anklet = "神技";
    main.level = 149;
    assert.deepEqual(bonus(),[]);
    main.level = 150;
    assert.deepEqual(bonus(),[30000]);
    assert.equal(calc(t.setup.request).result.otherWeaponSkills.abilityDamageCap.effectivePercent,50);
    main.level = 200;
    main.anklet = "神奥";
    assert.deepEqual(bonus(),[300000]);
    delete t.setup.request.supportSummon;
    assert.deepEqual(bonus(),[]);
  }
});

test("913 compares the measured HP with current HP at the actual CA", () => {
  const t = battle(913);
  t.deck.weapons[0].chargeDamageObservation = {skillId:"913",skillLevel:15,hpPercent:75,amountPercent:33};
  t.state.party[0].charge = 100;
  for (const [hp,bonus] of [[7500,33],[7499,0]]) {
    t.state.party[0].hp = hp;
    const result = calculateBattleTurn(buildBattleTurnRequest(t.setup,t.state,"downside",settings,undefined,true));
    const ca = result.events.find(e=>e.kind==="charge-attack").damage;
    assert.equal(ca.trace.damageContributions.weapon,bonus);
    assert.equal(ca.trace.intrinsicMultiplier,5);
  }
});

test("1788 applies once to a fire-led CB with real parents, constrained by enemy max HP", () => {
  const t = withDefender(withAbilities(battle(1276,1788,1788),"300301"));
  for (const member of t.state.party) member.charge = 100;
  for (const [hp,amount] of [[100000000,100000],[1234567,24692],[240000,4800]]) {
    t.state.enemy.maxHp = hp;
    const result = calculateBattleTurn(buildBattleTurnRequest(t.setup,t.state,"downside",settings,undefined,true));
    assert.equal(result.chainBurst.count,2);
    assert.equal(result.chainBurst.modifiers.supplementalDamage,amount);
    const parents = result.events.filter(e=>e.kind==="charge-attack");
    assert.equal(result.chainBurst.minimum,Math.ceil(parents.reduce((sum,e)=>sum+e.damage.perHit.minimum,0)/4)+amount);
  }
});

test("1276 holds through normal attacks and consumes only on the registered auxiliary CA, including ML30", async ctx => {
  const run = localSimulation(ctx);
  const t = withAbilities(battle(1276,1276),"300301");
  t.deck.protagonist.masterLevel = 30;
  t.deck.weapons[1].weaponId = "1040016100";
  await run(t,undefined,"downside",use("class4-chrysaor:fixed:1"));
  assert.equal(t.state.party[0].charge,30);
  t.state.party[0].charge = 100;
  await run(t);
  assert.equal(t.state.actionState.weaponCasts.bladeSwap,true);
  const charge = async () => {
    t.state.party[0].charge = 100;
    const [result] = await run(t,undefined,"downside",undefined,true);
    return result.events.find(e=>e.kind==="charge-attack").damage;
  };
  const first = await charge();
  assert.equal(first.weaponId,"1040016100");
  assert.equal(first.trace.damageContributions.bladeSwap,30);
  assert.equal(first.trace.capContributions.bladeSwap,15);
  assert.equal(t.state.actionState.weaponCasts.bladeSwap,undefined);
  const next = await charge();
  assert.equal(next.weaponId,"1040018100");
  assert.equal(next.trace.damageContributions.bladeSwap,undefined);
  assert.equal(next.trace.capContributions.bladeSwap,undefined);
});

test("1755 and 2949 require their own measured multiplier and preserve gauge or dispel", async ctx => {
  const run = localSimulation(ctx);
  for (const id of [1755,2949]) {
    const t = battle(id);
    t.state.enemy.attacks = false;
    t.state.enemy.buffs = [{name:"first"},{name:"second"}];
    const inputs = {crest:5,jitteMultiplierPercent:350,fanMultiplierPercent:175,fanCapPerHit:315000};
    const [,end] = await run(t,inputs);
    const [e] = auto(end);
    assert.equal(e.damage.trace.intrinsicMultiplier,id===1755?3.5:1.75);
    assert.equal(e.damage.trace.attenuation.lines[0].threshold,id===1755?500000:250000);
    assert.equal(e.hitCount,id===1755?1:2);
    assert.equal(t.state.enemy.buffs.length,id===1755?2:1);
    assert.equal(t.state.party[0].charge,id===1755?20:10);
    if (id === 2949) assert.equal(auto((await run(t,{fanMultiplierPercent:175}))[1])[0].damage,null);
  }
});

test("37, 497 and 579 accept only matching SLv observations and explicit zero overrides", () => {
  for (const [level,expected] of [[1,8],[2,undefined],[10,10]]) {
    const t=battle(37);
    Object.assign(t.deck.weapons[0],{level:100,uncapLevel:3,skillLevel:level,skillObservation:{skillId:"37",skillLevel:1,amountPercent:8}});
    const effect=resolveCalculatorDeckConfig(t.deck).deck.effectiveWeaponSkillEffects.find(e=>e.sourceSkillId==="37");
    assert.equal(effect?.effectiveAmountPercent,expected);
  }
  for (const [level,override,expected] of [[15,undefined,1],[14,undefined,0],[15,0,0]]) {
    const t=battle(579,497);
    Object.assign(t.deck.weapons[0],{skillObservation:{skillId:"579",skillLevel:level,amountPercent:100}});
    Object.assign(t.deck.weapons[1],{skillObservation:{skillId:"497",skillLevel:level,amountPercent:100}});
    t.state.party[0].debuffs=[{name:"old"}];
    step(t,{patch:{reactionSettings:{counterChance:override},debuffSettings:{cleanseChance:override}}});
    assert.equal(t.state.party[0].debuffs.length,1-expected);
    assert.equal(t.state.events.filter(e=>e.kind==="damage").length,expected);
  }
});

test("2590 and 3017 individual base chances override the shared setting without altering shock", () => {
  const t=withAbilities(battle(2590),"170401","203621");
  for(const rate of [0,100]) {
    const debuffSettings={baseAccuracy:100,havenResistance:rate,havenAccuracy:100-rate};
    const r=buildBattleTurnRequest(t.setup,t.state,"downside",{...settings,debuffSettings},use("203621"));
    assert.deepEqual(calculateBattleTurn(r).endState.weaponDebuffs.map(d=>d.kind),["mistAttack","mistDefense",rate?"resistance":"accuracy"]);
  }
  const f=battle(3017);
  Object.assign(f.deck.weapons[0],{level:250,uncapLevel:6,skillLevel:25});
  step(f,{patch:{debuffSettings:{stackResistance:0}}});
  assert.deepEqual(f.state.actionState.weaponDebuffs.map(d=>d.kind),["shock"]);
});

test("Delay and Ether Blast II keep the separate 3015 follow-up after their own single hit", async ctx => {
  const run = localSimulation(ctx);
  for (const [job, key] of [["150001","class1-enhancer"], ["150101","class2-arcana-swordsman"], ["130201","class3-hermit"]]) {
    const t = withAbilities(battle(3015), job);
    Object.assign(t.deck.weapons[0], {level:220,uncapLevel:6,skillLevel:25});
    const [result] = await run(t, undefined, "downside", use(key + ":fixed:1"));
    assert.deepEqual(result.events.filter(e => e.damage).map(e => [e.kind, e.hitCount]),
      [["manual-ability",1],["automatic-ability",4]]);
    assert.equal(t.state.actionState.protagonistHitCount, 5);
  }
});

test("The Sun: Berserker T1 has TA, Fang, TA, Fang before the next ally, regardless of the manual cast", async ctx => {
  const run = localSimulation(ctx);
  for (const manual of [false,true]) {
    const t = withAbilities(battle(), "100301", "202071", "200721");
    Object.assign(t.deck.protagonist, { elementCode:"1", masterLevel:30, perfectionProofLevel:6 });
    t.deck.summons = [{ position:"grid", slot:2, summonId:"2040321000", level:200, uncapLevel:5 },
      { position:"main", slot:1, summonId:"2040021000", level:150, uncapLevel:4 }];
    t.deck.characters = structuredClone(windExample("?example=rhomphaia-off").setup.request.deckConfig.characters);
    t.state = createInitialBattleState(t.setup);
    t.state.enemy.attacks = false;
    const initial = structuredClone(t.state);
    if (manual) await run(t,undefined,"downside",use("202071"));
    await run(t,undefined,"downside",use("class4-berserker:fixed:1"));
    await run(t,undefined,"downside",use("200721"));
    const sun = { kind:"summon", slot:"deck:grid:2" };
    await run(t,undefined,"downside",sun);
    assert.equal(t.state.actionState.allyBuffs[0]["6107"].expiresOnTurn, 2);
    assert.equal(t.state.actionState.allyBuffs[1]?.["6107"], undefined);
    await assert.rejects(run(t,undefined,"downside",{kind:"summon",slot:"deck:main:1"}), /召喚待ち/);
    delete t.state.summons[0].level;
    delete t.state.summons[0].uncapLevel;
    t.state = restoreBattleSession(serializeBattleSession(t.setup,t.state,[],settings,"downside"),t.setup,initial).state;
    assert.equal(t.state.summons[0].uncapLevel, 5);
    assert.equal(t.state.summons[0].level, 200);
    const [result] = await run(t);
    const actions = result.events.filter(e => e.kind === "normal" || e.abilityId === "202071");
    assert.deepEqual(actions.slice(0,5).map(e => [e.actorPosition,e.attackCount ?? e.abilityId]),
      [[0,3],[0,"202071"],[0,3],[0,"202071"],[1,1]]);
    const [first, fang, second, again] = actions;
    assert.equal(again.damage.trace.capPercent - fang.damage.trace.capPercent, manual ? 0 : 50);
    if (!manual) {
      assert.ok(second.calculation.bodyDamageDistribution.preparedNominalDamage > first.calculation.bodyDamageDistribution.preparedNominalDamage);
      assert.ok(again.damage.trace.commonPreAbilityDamage > fang.damage.trace.commonPreAbilityDamage);
    }
    assert.equal(t.state.actionState.weaponCasts.readyOnTurn["202071"],manual ? 8 : undefined);
    assert.equal(t.state.actionState.athenaReadyOnTurn[sun.slot],10);
    assert.equal(t.state.events.filter(e => e.kind === "automatic-ability" && e.note.includes("ビーストファング")).length,2);
    await assert.rejects(run(t,undefined,"downside",sun), /召喚待ち/);
    const [next] = await run(t);
    assert.equal(next.events.filter(e => e.abilityId === "202071").length,1);
  }
});

test("Berserker Web simulation restores Ulfhedinn, resolves three echoes and one Fang", async ctx => {
  const run = localSimulation(ctx);
  const t = withAbilities(battle(), "100301", "202071", "200721");
  Object.assign(t.deck.protagonist, { elementCode: "4", masterLevel: 30, perfectionProofLevel: 6 });
  t.state = createInitialBattleState(t.setup);
  t.state.enemy.attacks = false;
  const initial = structuredClone(t.state);
  await run(t, undefined, "downside", use("class4-berserker:fixed:1"));
  await run(t, undefined, "downside", use("200721"));
  t.state = restoreBattleSession(serializeBattleSession(t.setup,t.state,[],settings,"downside"),t.setup,initial).state;
  await run(t);
  const echoes = t.state.events.filter(e => e.kind === "pursuit" && e.note.includes("ウールヴヘジン"));
  assert.equal(echoes.length, 3);
  assert.ok(echoes.every(e => e.amount > 100000));
  assert.equal(t.state.events.filter(e => e.kind === "automatic-ability" && e.note.includes("ビーストファング") && e.amount > 0).length, 1);
  assert.equal(t.state.actionState.protagonistHitCount, 7);
});

test("3015 supports a dagger job first slot, with refresh and equipment checks", async ctx => {
  const run=localSimulation(ctx);
  const t=withAbilities(battle(3015),"260301");
  Object.assign(t.deck.weapons[0],{level:220,uncapLevel:6,skillLevel:25});
  const cast={ ...use("ex2-tormentor:fixed:1"), command: "smoke" };
  await assert.rejects(run(t,undefined,"downside",use("class4-warlock:fixed:1")));
  const [first]=await run(t,undefined,"downside",cast);
  assert.equal(auto(first)[0].hitCount,4);
  assert.equal(t.state.actionState.weaponCasts.authorityUntil,4);
  await assert.rejects(run(t,undefined,"downside",cast), /再使用/);
  await run(t);
  const [second]=await run(t,undefined,"downside",cast);
  assert.equal(auto(second)[0].damage.trace.supplementalDamage,30000);
  assert.equal(t.state.actionState.weaponCasts.authorityUntil,5);
  assert.equal(t.state.actionState.weaponLevels.thunderstruck,4);
});

test("weapon-enhanced stances require the right job and do not trigger at every hit", async ctx => {
  const run = localSimulation(ctx);
  const blade = use("class4-chrysaor:fixed:1");
  await assert.rejects(run(withAbilities(battle(1276),"300301"),undefined,"downside",blade), /第2枠/);
  const swap = withAbilities(battle(1276,1276),"300301");
  await run(swap,undefined,"downside",blade);
  assert.equal(swap.state.party[0].charge,30);
  assert.ok(swap.state.actionState.weaponCasts.bladeSwap);
  const monk = withAbilities(battle(1557),"430301","1000");
  monk.deck.protagonist.masterLevel = 30;
  monk.state.enemy.attacks = true;
  await run(monk,undefined,"downside",use("class4-monk:fixed:1"));
  await run(monk,undefined,"downside",use("1000"));
  assert.equal(monk.state.actionState.weaponCasts.martialLevel,3);
  const [,end] = await run(monk,undefined,"upside");
  assert.deepEqual(auto(end).map(e=>e.hitCount),[6]);
  assert.equal(monk.state.actionState.weaponCasts.counter.count,4);
  assert.equal(monk.state.party[0].hp,10000);
  monk.state.turn = monk.state.actionState.turn = 4;
  monk.state.enemy.attacks = false;
  assert.equal((await run(monk)).length,1);
  assert.equal(monk.state.actionState.weaponCasts.counter,undefined);
});

test("Thunder God's Authority follows the first slot once. Supplements and echoes persist for three turns", async ctx => {
  const run = localSimulation(ctx);
  const t = withAbilities(battle(3015),"130401","1000");
  Object.assign(t.deck.weapons[0],{level:250,uncapLevel:6,skillLevel:25});
  const [first] = await run(t,undefined,"downside",use("class5-manadiver:fixed:1"));
  assert.deepEqual(auto(first).map(e=>e.weaponSkillId),["3015"]);
  assert.equal(auto(first)[0].damage.predictions[0].abilityEchoDamage,undefined);
  assert.equal(t.state.actionState.weaponLevels.thunderstruck,2);
  const [ex] = await run(t,undefined,"downside",use("1000"));
  assert.equal(auto(ex).length,0);
  assert.equal(t.state.actionState.weaponLevels.thunderstruck,2);
  for (const turn of [1,3,4]) {
    t.state.turn = t.state.actionState.turn = turn;
    const [g] = await run(t);
    const hit = auto(g)[0].damage.predictions[0];
    assert.equal(hit.abilityEchoDamage,turn === 4 ? undefined : Math.floor(hit.damage/10));
  }
});

const attack = result => result.attackPower.totalEffectiveNormalAttackPercent;

test("Mutiny uses one real hit after shields, renews the duration and expires after three attacks", () => {
  for (const [id, bonus] of [[475,6],[476,10],[478,6],[479,6]]) {
    const t = battle(id, id);
    t.state.party[0].shield = { amount: 400, expiresOnTurn: 8 };
    const base = attack(step(t)[0]);
    assert.equal(t.state.actionState.weaponStacks, undefined);
    assert.equal(attack(step(t)[0]), base);
    assert.equal(t.state.party[0].hp, 9800);
    assert.equal(attack(step(t)[0]), base + bonus);
    assert.deepEqual(t.state.actionState.weaponStacks[id], {count:2, expiresOnTurn:7});
    t.state.enemy.attacks = false;
    for (const amount of [2,2,2,0]) assert.equal(attack(step(t)[0]), base + amount * bonus);
  }
});

test("explicit HP observations take precedence over dodge and never double stack with Web damage", () => {
  const t = battle(475,137);
  Object.assign(t.deck.protagonist, {jobId:"100501",jobLevel:50});
  step(t,{mode:"upside",patch:{protagonistIncoming:{hpBefore:10000,hpAfter:9700,maxHp:10000}}});
  assert.equal(t.state.party[0].hp,9700);
  assert.equal(t.state.actionState.weaponStacks["475"].count,1);
  assert.equal(t.state.enemy.hp,1e9);
  const blocked = battle(479,1128);
  blocked.state.enemy.attacks = false;
  step(blocked);
  assert.ok(blocked.state.party[0].hp < 10000);
  assert.equal(blocked.state.actionState.weaponStacks,undefined);
});

test("TA counts actions, never splits or allies, and a second TA sees the first stack", () => {
  for (const id of [1080,1139]) {
    const t = battle(id);
    Object.assign(t.deck.protagonist, {jobId:"100501", jobLevel:50});
    step(t);
    assert.equal(t.state.actionState.weaponStacks, undefined);
    const abilities = {loadout:["unlimited-boost"],endless:true,unlimitedUsed:true};
    t.state.actionState.fighterOrigin = {level:5,abilities};
    const patch = {fighterLoadout:abilities.loadout};
    const [a,b] = step(t,{mode:"upside",patch});
    if (id === 1080) assert.equal(attack(b)-attack(a),8);
    else assert.deepEqual([a,b].map(r=>r.bodyDamageAttenuation.supplementalDamagePerHit),[30000,40000]); // 闘心Lv3＋武器の累積
    assert.equal(t.state.actionState.weaponStacks[id].count,2);
    step(t,{mode:"upside",patch});
    step(t,{mode:"upside",patch});
    assert.equal(t.state.actionState.weaponStacks[id].count,id===1080 ? 5 : 3);
  }
});

test("Combat Prowess calculates following ally hits at 30% even when replacing a 20% effect", async ctx => {
  const run = localSimulation(ctx);
  const t = battle();
  Object.assign(t.deck.protagonist, {jobId:"160401", elementCode:"6"});
  t.deck.characters = [{slot:1,position:"front",characterId:"3040456000",level:80,attackOverride:20000,hpOverride:10000}];
  t.state = createInitialBattleState(t.setup);
  t.state.enemy.attacks = false;
  await run(t);
  const before = structuredClone(t.state);
  t.setup.request.battleEffects = {buffCount:18};
  const firstHits = [];
  for (const percent of [0,20,30]) {
    t.state = structuredClone(before);
    if (percent) t.state.actionState.artifactTaken = percent === 20
      ? {source:"希望の奏",percent,remaining:0,expiresOnTurn:3}
      : {source:"無双張手",percent,remaining:6,expiresOnTurn:3};
    await run(t);
    const hit = t.state.events.findLast(e => e.turn === 2 && e.actor === t.state.party[1].name && e.amount > 0);
    assert.match(hit.note, /昇華されし戦技被ダメージUP 30%/);
    firstHits.push(hit.amount);
  }
  assert.equal(new Set(firstHits).size, 1);
});

test("a guaranteed TA by Ilsa never gives the protagonist a stack", () => {
  const t = battle(1139);
  t.deck.characters = [{slot:1,position:"front",characterId:"3040456000",level:80,attackOverride:20000,hpOverride:10000}];
  t.state = createInitialBattleState(t.setup);
  const actions = step(t);
  assert.equal(actions.length,2);
  assert.equal(t.state.actionState.weaponStacks,undefined);
});

test("ally defeats stack once for surviving dark actors and persist across saves", () => {
  const t = battle(1828,1128);
  t.deck.characters = [{slot:1,position:"front",characterId:"3040456000",level:80,attackOverride:20000,hpOverride:10000}];
  const initial = createInitialBattleState(t.setup);
  t.state = structuredClone(initial);
  t.state.party[1].hp = 1;
  const [before] = step(t);
  assert.equal(t.state.party[1].hp,0);
  assert.equal(t.state.actionState.weaponStacks["1828"].count,1);
  const json = serializeBattleSession(t.setup,t.state,[initial],settings,"downside");
  t.state = restoreBattleSession(json,t.setup,initial).state;
  const [after] = step(t);
  assert.equal(after.incomingDamage.weaponDefensePercent - before.incomingDamage.weaponDefensePercent,15);
  assert.equal(t.state.actionState.weaponStacks["1828"].count,1);
});

function oathSetup() {
  const t = battle(2588);
  Object.assign(t.deck.protagonist,{jobId:"170401",elementCode:"2",abilityIds:["203651"]});
  t.deck.characters = ["3040183000","3040507000","3040456000"].map((characterId,i)=>({
    slot:i+1,elementCode:i===2?"6":"2",characterId,position:"front",level:80,hpOverride:20000,attackOverride:20000
  }));
  t.setup.request.enemy.attack=0;
  t.state=createInitialBattleState(t.setup);
  t.state.enemy.attacks=false;
  return t;
}

const oathAction = characterSlot => ({ kind:"weapon-ability", abilityId:"203651", characterSlot });
const oathOptions = { reactionSettings: { passiveAllies:true } };
const oathSlots = t => t.state.party.filter(p => t.state.actionState?.allyBuffs?.[p.slot]?.["6268_5"]).map(p => p.slot);

test("2588 uses Blood Oath from the equipped action and persists the linked slots, not a manual flag", async ctx => {
  const t = oathSetup();
  const initial = structuredClone(t.state);
  const run = localSimulation(ctx);
  t.state.party[0].shield = { amount:2000, expiresOnTurn:5 };
  t.state.party[1].hp = 7000;
  await run(t, undefined, "downside", oathAction(1));
  assert.equal(t.state.turn, 1);
  assert.deepEqual(oathSlots(t), [0,1]);
  assert.deepEqual(t.state.party.map(p => p.hp), [9000,5000,20000,20000]);
  assert.equal(t.state.party[0].shield.amount, 2000);
  assert.equal(t.state.actionState.weaponCasts.readyOnTurn["203651"], 7);
  await assert.rejects(run(t,undefined,"downside",oathAction(2)), /再使用待ち/);
  t.state = restoreBattleSession(serializeBattleSession(t.setup,t.state,[],settings,"downside"),t.setup,initial).state;
  const query = (inputs) => calculateBattleTurn(buildBattleTurnRequest(t.setup,t.state,"downside",
    {...settings,...oathOptions,weaponSkillState:inputs}));
  const turn = query();
  const normal = turn.events.find(e=>e.kind==="normal");
  assert.equal(normal.attackCount, 3);
  assert.equal(normal.calculation.multiattackRates.tripleAttackRatePercent, 100);
  assert.equal(normal.calculation.incomingDamage.defensePercent, -30);
  const extra = auto(turn).filter(e=>e.weaponSkillId==="2588");
  assert.equal(extra.length, 1);
  assert.equal(extra[0].actorPosition, 0);
  assert.equal(extra[0].hitCount, 1);
  assert.equal(extra[0].damage.trace.damageContributions.bloodOath, 40);
  assert.equal(extra[0].damage.trace.capContributions.bloodOath, 20);
  assert.equal(auto(query({oathmarked:false})).length, 0);
  assert.deepEqual(oathSlots(t), [0,1]);
  step(t,{patch:oathOptions});
  assert.deepEqual(oathSlots(t), [0,1]);
});

test("2588 resolves each already marked actor and each action independently of splits and the MC override", () => {
  const t = oathSetup();
  const req = buildBattleTurnRequest(t.setup, t.state, "downside", {...settings,...oathOptions});
  const state = calculateBattleTurn(req).endState;
  // Isolate the post-TA trigger with a supplied status on a supported split-attack actor.
  // Actual same-element target selection is covered separately with water allies.
  state.allyBuffs = {0:{"6268_5":{count:1}},3:{"6268_5":{count:1}}};
  state.ilsa.multistrikeTurn = state.turn;
  state.ilsa.multistrikeActions = 2;
  const procs = () => auto(calculateBattleTurn({...req,state})).filter(e => e.weaponSkillId === "2588");
  assert.deepEqual(procs().map(e=>e.actorPosition), [0,3,3]);
  req.calculation.weaponSkillState = { oathmarked:false };
  const ally = procs();
  assert.deepEqual(ally.map(e=>e.actorPosition), [3,3]);
  assert.ok(ally.every(e=>e.hitCount === 1 && e.damage.trace.effectiveMultiplier === 2.4));
  delete state.allyBuffs[3];
  assert.deepEqual(procs(), []);
});

test("2588 only accepts a living same-element front ally with sufficient HP and an equipped marker", () => {
  const t = oathSetup();
  const cast = (slot) => step(t,{patch:{action:oathAction(slot)}});
  assert.throws(()=>cast(undefined), /前衛を選択/);
  assert.throws(()=>cast(3), /同属性/);
  t.state.party[2].hp=0;
  assert.throws(()=>cast(2), /10%|生存/);
  t.state.party[0].hp=1000;
  assert.throws(()=>cast(1), /10%/);
  t.state.party[0].hp=10000;
  t.deck.protagonist.abilityIds=[];
  assert.throws(()=>cast(1), /未装備/);
  assert.equal(t.state.actionState, undefined);
});

test("2588 counts distinct partners, clears all at turn end and applies the provisional current-HP penalty once", () => {
  const t = oathSetup();
  const cast = characterSlot => step(t,{patch:{action:oathAction(characterSlot)}});
  cast(1);
  t.state.actionState.turn=t.state.turn=7;
  cast(1);
  step(t,{patch:oathOptions});
  assert.deepEqual(oathSlots(t), [0,1]);
  assert.equal(t.state.party[0].hp, 8000);
  t.state.actionState.turn=t.state.turn=13;
  cast(2);
  assert.deepEqual(oathSlots(t), [0,1,2]);
  assert.equal(t.state.party[0].hp, 7000);
  step(t,{patch:oathOptions});
  assert.deepEqual(oathSlots(t), []);
  assert.equal(t.state.party[0].hp, 3500);
  assert.equal(t.state.events.filter(e=>e.note?.includes("全解除")).length, 1);
  assert.equal(step(t,{patch:oathOptions})[0].multiattackRates.tripleAttackRatePercent < 100, true);
  assert.equal(t.state.party[0].hp, 3500);
});

test("2588 losing the protagonist after one Undying removes the partner's mark without triggering a second cost", () => {
  const t = oathSetup();
  step(t,{patch:{action:oathAction(1)}});
  t.state.enemy.attacks=true;
  step(t,{damage:9000,patch:oathOptions});
  assert.equal(t.state.party[0].hp,1);
  assert.deepEqual(oathSlots(t),[0,1]);
  assert.equal(t.state.actionState.weaponCasts.requiemSpent,true);
  step(t,{damage:1,patch:oathOptions});
  assert.equal(t.state.party[0].hp,0);
  assert.deepEqual(oathSlots(t),[]);
  assert.equal(t.state.party[1].hp,18000);
});

test("2428 advances the used dummy after each attack, resets only after a full CT turn and restores", () => {
  const t = battle(2428);
  const initial = structuredClone(t.state);
  const results = [];
  for (let i = 0; i < 5; i++) {
    step(t, { damage: 0 });
    const { enemyCt, weaponStacks } = t.state.actionState;
    results.push([enemyCt.current, enemyCt.max, weaponStacks["2428"].count]);
    if (i === 2) {
      const saved = serializeBattleSession(t.setup, t.state, [initial], settings, "downside");
      t.state = restoreBattleSession(saved, t.setup, initial).state;
      const invalid = JSON.parse(saved);
      invalid.state.actionState.enemyCt.current = 4;
      assert.throws(() => restoreBattleSession(JSON.stringify(invalid), t.setup, initial), /戦闘状態/);
    }
  }
  assert.deepEqual(results, [[1,3,1],[2,3,1],[3,3,1],[0,3,1],[1,3,2]]);
});

test("2428 respects unknown CT, chosen maximum, frozen diamonds, overrides, stack cap and equipment", () => {
  const t = battle(2428);
  t.setup.request.enemy.name = "敵";
  t.state = createInitialBattleState(t.setup);
  step(t);
  assert.equal(t.state.actionState.weaponStacks, undefined);
  assert.equal(t.state.actionState.enemyCt, undefined);
  const inputs = { enemyCtMax: 1 };
  step(t, { inputs });
  assert.equal(t.state.actionState.enemyCt.current, 1);
  t.setup.request.battleEffects = { enemyInBreak: true };
  step(t, { inputs });
  assert.equal(t.state.actionState.enemyCt.current, 1);
  t.setup.request.battleEffects = { enemyPetrified: true };
  step(t, { inputs });
  assert.equal(t.state.actionState.enemyCt.current, 0);
  step(t, { inputs });
  assert.equal(t.state.actionState.enemyCt.current, 0);
  assert.equal(t.state.actionState.weaponStacks["2428"].count, 2);
  assert.throws(() => step(t, { inputs: { ...inputs, enemyCt: 2 } }), /最大CT以下/);
  delete t.setup.request.battleEffects;
  step(t, { inputs: { ...inputs, enemyCt: 1 } });
  assert.equal(t.state.actionState.weaponStacks["2428"].count, 2);
  for (let i = 0; i < 4; i++) step(t, { inputs: { enemyCtMax: 0 } });
  assert.equal(t.state.actionState.weaponStacks["2428"].count, 5);
  const locked = battle(2428);
  locked.deck.weapons[0].level = 99;
  for (const other of [locked, battle(475, 2428)]) {
    step(other);
    assert.deepEqual(other.state.actionState.enemyCt, { current: 1, max: 3 });
    assert.equal(other.state.actionState.weaponStacks?.["2428"], undefined);
  }
});

test("2428 applies Manadiver CT changes before the attack, never advances on an ability or after victory", async ctx => {
  const run = localSimulation(ctx);
  const t = withAbilities(battle(2428), "130401", "201861");
  await run(t);
  t.state.party[0].charge = 0;
  await run(t, undefined, "downside", use("class5-manadiver:fixed:1"));
  assert.equal(t.state.party[0].charge, 30);
  assert.equal(t.state.turn, 2);
  assert.equal(t.state.actionState.enemyCt.current, 0);
  assert.equal(t.state.actionState.weaponStacks["2428"].count, 1);
  await run(t);
  assert.equal(t.state.actionState.weaponStacks["2428"].count, 2);
  await run(t, undefined, "downside", use("201861"));
  assert.equal(t.state.actionState.enemyCt.current, 3);
  t.state.enemy.hp = 1;
  await run(t);
  assert.equal(t.state.enemy.hp, 0);
  assert.equal(t.state.actionState.enemyCt.current, 3);
  assert.equal(t.state.finishedAtSeconds, 45);
});

test("2428 staff CA drains after the stack check, grants 30 only on success and uses the current stack", async ctx => {
  const run = localSimulation(ctx);
  const t = battle(2428);
  t.setup.request.enemy.attack = 100;
  for (const [ct, after, gauge] of [[0,1,0],[1,1,30],[3,3,30]]) {
    t.state.party[0].charge = 100;
    const [result] = await run(t, { enemyCt: ct }, "downside", undefined, true);
    const ca = result.events.find(e => e.kind === "charge-attack");
    assert.equal(ca.damage.trace.damageContributions.account, 10);
    assert.equal(ca.damage.trace.capContributions.accountAbilityCap, 5);
    assert.equal(t.state.actionState.weaponStacks["2428"].count, 1);
    assert.equal(t.state.actionState.enemyCt.current, after);
    // One positive hit adds 1% independently of the staff's CT drain.
    assert.equal(t.state.party[0].charge, gauge + 1);
  }
});

test("CT zero is distinct from unknown. Manual actions do not advance stacks or trigger regeneration", () => {
  const t = battle(2428);
  Object.assign(t.deck.protagonist, {jobId:"100501",jobLevel:50});
  step(t,{inputs:{enemyCt:0},patch:{action:{kind:"fighter-ability",ability:"weapon-burst"},fighterLoadout:[]}});
  assert.equal(t.state.turn,1);
  assert.equal(t.state.actionState.weaponStacks,undefined);
  step(t,{inputs:{enemyCt:0}});
  step(t,{inputs:{enemyCt:1}});
  step(t);
  assert.equal(t.state.actionState.weaponStacks["2428"].count,1);
});

test("turn-end recovery uses live HP and the correct threshold, never revives or runs after victory", () => {
  for (const id of [605,638]) {
    const t = battle(id);
    step(t);
    assert.equal(t.state.party[0].hp,9900);
    step(t,{damage:10000});
    assert.equal(t.state.party[0].hp,0);
    const other = battle(id);
    other.state.party[0].hp = 300;
    const g = calculateBattleTurn(buildBattleTurnRequest(other.setup, other.state, "downside", settings));
    const kill = applyGeneratedTurn(other.state,g,[{kind:"damage",actorPosition:0,damage:1e9}]);
    assert.equal(kill.party[0].hp,300);
  }
  // Phoenix's Torch itself contributes +15% to the base cap of 500 at SLv15.
  for (const [id,key,threshold,heal,gauge] of [[1829,"buffCount",12,1200,0],[1662,"crest",5,1000,0],
    [1755,"crest",5,0,10],[2354,"burn",7,575,10]]) {
    const t = battle(id);
    step(t,{damage:2000,inputs:{[key]:threshold-1}});
    assert.equal(t.state.party[0].hp,8000);
    const gain = t.state.party[0].charge;
    step(t,{damage:0,inputs:{[key]:threshold}});
    assert.equal(t.state.party[0].hp,8000+heal);
    // Only the first turn lost 20% HP, so its 10% charge gain does not repeat.
    assert.equal(t.state.party[0].charge, gain + (gain - 10) + gauge);
  }
});

test("1836 drains once per attack action, never per swing or follow-up", async ctx => {
  const run = localSimulation(ctx);
  for (const [multi,hp,expected] of [[false,500,[]],[true,500,[1900,1900]],[true,9800,[200]]]) {
    const t = battle(2354,1836);
    t.state.enemy.attacks = false;
    t.state.party[0].hp = hp;
    const [g] = await run(t,{multistrike:multi,burn:0},"upside");
    assert.equal(g.events.filter(e=>e.kind==="normal").length,multi?2:1);
    assert.deepEqual(t.state.events.filter(e=>e.kind==="heal").map(e=>e.amount),expected);
    assert.equal(t.state.party[0].hp,hp+expected.reduce((a,b)=>a+b,0));
  }
  const locked = battle(2354,1836);
  locked.deck.weapons[1].level=149;
  for (const t of [battle(1827,1836),locked]) {
    t.state.enemy.attacks=false;
    t.state.party[0].hp=100;
    const [g]=await run(t,{multistrike:true});
    assert.equal(g.drainSlots,undefined);
    assert.equal(t.state.party[0].hp,100);
  }
});

test("1836 stops counting at defeat, excludes pursuit, and caps each action separately", () => {
  const t = battle(1836);
  t.state.party[0].hp=100;
  t.state.enemy.hp=1000;
  const g = calculateBattleTurn(buildBattleTurnRequest(t.setup,t.state,"downside",{...settings,weaponSkillState:{multistrike:true}}));
  const packets = [[1,100],[1,400,"pursuit"],[1,200],[2,350],[2,100]].map(([drainAction,damage,kind="damage"]) =>
    ({kind,damage,actorPosition:0,drainAction}));
  const next = applyGeneratedTurn(t.state,g,packets);
  assert.deepEqual(next.events.filter(e=>e.kind==="heal").map(e=>e.amount),[350,300]);
  assert.equal(next.party[0].hp,750);
});

function withDefender(t, characterId = "3040456000", elementCode = "6") {
  t.deck.characters = [{slot:1,position:"front",characterId,elementCode,level:80,attackOverride:20000,hpOverride:20000}];
  t.state = createInitialBattleState(t.setup);
  return t;
}
const incoming = reactionSettings => ({patch:{reactionSettings}});

test("1053 uses 250/550 with four living allies, excludes dead slots and preserves scenario controls", () => {
  const pick = (roll, mode="normal", target="auto") => selectEnemyTarget([0,1,2,3],150,mode,target,()=>roll).slot;
  assert.equal(pick(250/550 - 1e-10),0);
  assert.equal(pick(250/550),1);
  assert.equal(pick(450/550),3);
  assert.equal(pick(.9,"downside"),0);
  assert.equal(pick(.9,"upside","hostility"),3);
  assert.equal(pick(.9,"normal","2"),2);
  assert.equal(selectEnemyTarget([1,3],150,"normal","auto",()=>.5).slot,3);
  assert.equal(selectEnemyTarget([],150,"normal"),undefined);
  assert.throws(()=>selectEnemyTarget([1],150,"normal","0"),/生存/);
  for (const [ids,level,weight] of [[[1053],120,250],[[1053],119,100],[[497,1053],150,100]]) {
    const t = withDefender(battle(...ids));
    t.deck.weapons[0].level=level;
    const r = calculateBattleTurn(buildBattleTurnRequest(t.setup,t.state,"downside",settings));
    assert.equal(r.incomingAttack.probabilities[0].percent,100*weight/(weight+100));
  }
});

test("ally attacks use their own defense, shields and HP even after protagonist KO", async ctx => {
  localSimulation(ctx);
  const t = withDefender(battle(1053));
  t.state.party[0].shield={amount:300,expiresOnTurn:3};
  t.state.party[1].shield={amount:500,expiresOnTurn:3};
  const attack = async target => {
    t.state = (await simulateTurn(t.setup,t.state,"downside",{...settings,reactionSettings:{target}},undefined,false)).next;
  };
  await attack("1");
  assert.equal(t.state.party[0].hp,10000);
  assert.equal(t.state.party[0].shield.amount,300);
  // Dark against light: 10,000 × 0.75 × 1.05, then absorb 500.
  assert.equal(t.state.party[1].hp,12625);
  assert.equal(t.state.party[1].shield.amount,0);
  t.state.party[0].hp=0;
  await attack("auto");
  assert.equal(t.state.party[1].hp,4750);
  await attack("auto");
  assert.equal(t.state.party[1].hp,0);
});

test("ally counters use only the defender's own profile and never consume the protagonist's shield", () => {
  const t=withDefender(battle(946));
  t.state.party[0].shield={amount:300,expiresOnTurn:3};
  step(t,{mode:"upside",...incoming({target:"1"})});
  assert.equal(t.state.party[0].shield.amount,300);
  assert.equal(t.state.party[1].hp,20000);
  assert.equal(t.state.party[1].charge,57);
  assert.equal(t.state.events.find(e=>e.kind==="damage").actor,t.state.party[1].name);
  assert.equal(t.state.events.filter(e=>e.kind==="damage").length,1);
});

test("1197 heals only the dodging wind target, including passive front members and counters", () => {
  for (const [id,element,expected] of [["3040058000","4",19500],["3040464000","5",19000]]) {
    const t=withDefender(battle(1197),id,element);
    t.state.party[0].hp=8000;
    t.state.party[1].hp=19000;
    assert.throws(()=>step(t),/行動効果は未対応/);
    step(t,incoming({target:"1",passiveAllies:true,dodge:{"1":100}}));
    assert.equal(t.state.party[1].hp,expected);
    assert.equal(t.state.party[0].hp,8000);
    assert.equal(t.state.events.filter(e=>e.kind==="damage").length,0);
  }
  const t=withDefender(battle(1197,139),"3040058000","4");
  t.state.party[1].hp=19999;
  step(t,{mode:"upside",...incoming({target:"1",passiveAllies:true})});
  assert.equal(t.state.party[1].hp,20000);
  assert.ok(t.state.events.some(e=>e.kind==="unresolved" && e.note.includes("反撃ダメージ未加算")));
  assert.equal(t.state.damageCompleteness,"partial");
});

test("579: a Berserker counter after a triple attack does not inherit Trample", async ctx => {
  const run = localSimulation(ctx);
  const t = withAbilities(battle(579), "100301", "200721");
  t.deck.protagonist.masterLevel = 20;
  t.state = createInitialBattleState(t.setup);
  t.state.party[0].charge = 100;
  await run(t, undefined, "downside", use("200721"));
  const [attack] = step(t, incoming({ counterChance: 100 }));
  assert.equal(attack.battleDamageEffects.normalAttackSupplementalDamage, 100000);
  const counter = t.state.events.find(e => e.kind === "damage" && e.note.includes("カウンター"));
  assert.equal(counter.amount, 2523);
});

test("579 counters once on surviving HP loss with an explicit chance, never on full absorption or a dodge", () => {
  for (const [shield,hp,chance,count] of [[0,1000,undefined,0],[0,1000,0,0],[300,1000,100,0],[299,1000,100,1],[0,300,100,0]]) {
    const t=battle(579);
    t.state.party[0].hp=hp;
    t.state.party[0].shield={amount:shield,expiresOnTurn:3};
    step(t,incoming({counterChance:chance}));
    assert.equal(t.state.events.filter(e=>e.kind==="damage").length,count);
    assert.equal(t.state.party[0].hp,Math.max(0,hp-(300-shield)));
  }
  const t=battle(579);
  step(t,incoming({counterChance:100,dodge:{"0":100}}));
  assert.equal(t.state.events.filter(e=>e.kind==="damage").length,0);
  assert.throws(()=>step(t,incoming({counterChance:101})));
});

test("486 adds only compatible cuts, rounds before shielding and clamps at 100%", () => {
  for (const [extraCut,greatShieldChance,damage] of [[20,0,150],[70,0,0],[90,0,0],[0,100,60],[20,100,0]]) {
    const t=battle(486);
    step(t,{mode:"upside",damage:301,...incoming({extraCut,greatShieldChance})});
    assert.equal(t.state.party[0].hp,10000-damage);
  }
});

test("each Clarity/Heed/Truce roll precedes barrier absorption, countering only once", () => {
  for (const id of [96,136,137,139,142,144,145,146,147,389,927,935,941,945,946]) {
    const t = battle(id);
    t.state.party[0].shield = {amount:500,expiresOnTurn:5};
    step(t,{mode:"upside"});
    assert.equal(t.state.party[0].shield.amount,500,String(id));
    assert.equal(t.state.party[0].charge,42);
    assert.ok(t.state.enemy.hp < 1e9);
    assert.equal(t.state.events.filter(e=>e.kind==="damage").length,1);
    step(t);
    assert.equal(t.state.party[0].shield.amount,200);
  }
  for (const [roll,hp] of [[.199,10000],[.2,9700]]) {
    const t = battle(...Array(7).fill(946));
    step(t,{mode:"normal",random:()=>roll});
    assert.equal(t.state.party[0].hp,hp);
  }
});

test("dodge heals on evasion, gem barrier does not double counter, and cut occurs before shielding", () => {
  const t = battle(1197,139);
  t.state.party[0].hp = 9000;
  step(t,{mode:"upside"});
  assert.equal(t.state.party[0].hp,9500);
  const gem = battle(458,137);
  step(gem,{mode:"upside"});
  assert.equal(gem.state.events.filter(e=>e.kind==="damage").length,1);
  assert.ok(gem.state.events.some(e=>e.note.includes("七宝石")));
  const cut = battle(486);
  cut.state.party[0].shield = {amount:100,expiresOnTurn:3};
  step(cut,{mode:"upside",...incoming({greatShieldChance:0})});
  assert.equal(cut.state.party[0].hp,9890);
  const kill = battle(605,146);
  kill.state.party[0].hp = 1000;
  kill.state.enemy.hp = 1;
  step(kill,{mode:"upside"});
  assert.equal(kill.state.enemy.hp,0);
  assert.equal(kill.state.party[0].hp,1000);
});

test("AFクリティカルと指輪・耳飾りは独立。水着アニラ1アビでは有利なhitにだけ適用", async ctx => {
  const run = localSimulation(ctx), t = windBuffParty();
  const member = t.setup.request.deckConfig.characters[0];
  const bonus = { name: "クリティカル確率", value: 30, unit: "percent", bonusId: "0" };
  member.limitBonuses = {};
  member.mastery = { ring: [bonus], earring: [bonus] };
  member.artifact = { skills: [
    { name: "クリティカル確率", effectValue: "+18%", skillId: "0" },
    { name: "クリティカル発動時、ダメージ上限UP", effectValue: "+3%", skillId: "0" },
  ] };
  const [cast] = await run(t, undefined, "upside", windCast("222311", 1));
  const hits = cast.events.filter(e => e.kind === "manual-ability");
  assert.deepEqual(hits.map(e => e.lbCriticalPercent ?? 0), [0,0,0,90,0,0]);
  assert.deepEqual(hits.map(e => e.damage.trace.capContributions.artifactCriticalCap ?? 0), [0,0,0,3,0,0]);
});

test("AFのクリティカル時上限は発生源を問わず本体・追撃に一度だけ加算", () => {
  const t = windParty();
  const actor = t.deck.characters[0];
  const input = { ...t.setup.request, attacker: { characterSlot: 1 } };
  const normal = () => calc(input).result;
  const before = normal();
  actor.artifact = { skills: [{ name: "クリティカル発動時、ダメージ上限UP", effectValue: "+5%", skillId: "0" }] };
  const after = normal();
  assert.equal(after.bodyDamageAttenuation.damageCapUpPercent, before.bodyDamageAttenuation.damageCapUpPercent);
  assert.equal(after.bodyDamageAttenuation.criticalHitBonus.capPercent, (before.bodyDamageAttenuation.criticalHitBonus?.capPercent ?? 0) + 5);
  for (const pursuitPercent of [100, 30]) {
    const hit = (r, bonus) => bodyDamageForMultiplier(r, 1, bonus, { rawBaseDamage: 20000000, pursuitPercent });
    assert.equal(hit(after, 0), hit(before, 0));
    assert.ok(hit(after, 50) > hit(before, 50));
  }
});

test("風キャラの奥義にもAFの抽選と特殊上限を渡す", async ctx => {
  const run = localSimulation(ctx), t = windParty();
  t.deck.characters[0].artifact = { skills: [
    { name: "クリティカル確率", effectValue: "+13.2%", skillId: "0" },
    { name: "奥義ダメージ特殊上限UP", effectValue: "+5.6%", skillId: "0" },
  ] };
  t.state.party[1].charge = 100;
  const [turn] = await run(t, undefined, "upside", undefined, true);
  const ca = turn.events.find(e => e.kind === "charge-attack" && e.actorPosition === 1);
  assert.equal(ca.lbCriticalPercent, 30);
  assert.equal(ca.damage.trace.specialChargeCapPercent, 5.6);
  assert.equal(ca.damage.trace.capContributions.artifactCap, undefined);
});
