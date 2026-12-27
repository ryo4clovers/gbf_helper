import { calculateChainBurst } from "../../../packages/calculator/damage/common/chainBurst.ts";
import { calculateNormalAttackFromRequest as calc } from "../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { simulateTurn } from "../../../apps/web/battle/simulation.ts";
import { calculations } from "../../../apps/server/routes/calculations.ts";
import { buildBattleTurnRequest } from "../../../apps/web/battle/battleTurnClient.ts";
import { createInitialBattleState, applyGeneratedTurn, serializeBattleSession, restoreBattleSession } from "../../../packages/battle/battleState.ts";
import { calculateBattleTurn } from "../../../packages/battle/battleTurn.ts";
import { createWeaponSkillDirectory } from "../../../packages/calculator/catalog/weaponSkillDirectory.ts";

import { debuffChance, debuffRoll, activeDebuffs, cleanseLatest, debuffAmount, putDebuff, removableEnemyDebuff } from "../../../packages/battle/battleDebuffs.ts";
import { resolveCalculatorDeckConfig } from "../../../packages/calculator/deck/calculatorDeckResolver.ts";
import { calculateOtherWeaponSkills } from "../../../packages/calculator/weapon/otherWeaponSkillCalculator.ts";

import { selectEnemyTarget } from "../../../packages/battle/incomingAttack.ts";
import { grantRhomphaia, rhomphaiaEffects, rhomphaiaLabels, countActiveBuffs } from "../../../packages/battle/weaponBuffs.ts";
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
  assert.ok(t.state.enemy.debuffs.some(e => e.name === "火傷Lv7"));
  assert.equal(t.state.party[0].hp, 7575);
  await run(t, {burn:10});
  await run(t);
  assert.equal(t.state.actionState.weaponLevels.burn, 10);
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
  assert.equal(rhomphaiaLabels(state,1,6).length,3);
  assert.deepEqual(rhomphaiaEffects(state,1,7,1e9),{});
  assert.equal(rhomphaiaLabels(state,1,7).length,0);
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
  const r = buildBattleTurnRequest(t.setup,t.state,"normal",{...settings,debuffSettings:{baseAccuracy:90,enemyResistance:50}},action);
  const rolls = [.49,.5];
  const g = calculateBattleTurn(r,()=>rolls.shift());
  assert.deepEqual(g.endState.weaponDebuffs,[{kind:"resistance",count:1,expiresAt:180}]);
  assert.equal(rolls.length,0);
  assert.equal(calculateBattleTurn({...r,mode:"upside",debuffSettings:{immune:1}}).endState.weaponDebuffs,undefined);
});

test("3017 shock resists cleanse, expires after 180 seconds and cannot grant stale double action", () => {
  const t = battle(3017);
  Object.assign(t.deck.weapons[0],{level:250,uncapLevel:6,skillLevel:25});
  step(t,{inputs:{thunderstruck:9},patch:{debuffSettings:{clearEnemy:1}}});
  assert.deepEqual(t.state.enemy.debuffs.map(e=>e.name),["感電Lv10","天譴Lv1"]);
  t.state.turn = t.state.actionState.turn = 13;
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
  assert.deepEqual(g.events.filter(e=>e.damage).map(e=>e.hitCount), [5,5]);
  assert.equal(g.endState.protagonistHitCount,10);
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
  assert.equal(t.state.enemy.debuffs.length,2);
  t.state.enemy.attacks = true;
  await run(t);
  assert.equal(t.state.party[0].hp,9000);
  assert.equal(t.state.actionState.weaponCasts.dodge,false);
  t.state.enemy.attacks = false;
  t.state.turn = t.state.actionState.turn = 3;
  await run(t);
  assert.deepEqual(t.state.enemy.debuffs,[{name:"弱体耐性20%DOWN",remaining:"135秒"}]);
  t.state.turn = t.state.actionState.turn = 12;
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
    assert.deepEqual(calculateBattleTurn(r).endState.weaponDebuffs.map(d=>d.kind),[rate?"resistance":"accuracy"]);
  }
  const f=battle(3017);
  Object.assign(f.deck.weapons[0],{level:250,uncapLevel:6,skillLevel:25});
  step(f,{patch:{debuffSettings:{stackResistance:0}}});
  assert.deepEqual(f.state.actionState.weaponDebuffs.map(d=>d.kind),["shock"]);
});

test("3015 supports a dagger job first slot, with refresh and equipment checks", async ctx => {
  const run=localSimulation(ctx);
  const t=withAbilities(battle(3015),"260301");
  Object.assign(t.deck.weapons[0],{level:220,uncapLevel:6,skillLevel:25});
  const cast=use("ex2-tormentor:fixed:1");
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
    else assert.deepEqual([a,b].map(r=>r.bodyDamageAttenuation.supplementalDamagePerHit),[0,10000]);
    assert.equal(t.state.actionState.weaponStacks[id].count,2);
    step(t,{mode:"upside",patch});
    step(t,{mode:"upside",patch});
    assert.equal(t.state.actionState.weaponStacks[id].count,id===1080 ? 5 : 3);
  }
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

test("2588 losing the protagonist removes the partner's mark without triggering a second cost", () => {
  const t = oathSetup();
  step(t,{patch:{action:oathAction(1)}});
  t.state.enemy.attacks=true;
  step(t,{damage:9000,patch:oathOptions});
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
    assert.equal(other.state.actionState.enemyCt, undefined);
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
    assert.equal(t.state.party[0].charge, gauge);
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
    assert.equal(t.state.party[0].charge,2*gain+gauge);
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
  assert.equal(t.state.party[1].hp,10000);
  assert.equal(t.state.party[1].shield.amount,0);
  t.state.party[0].hp=0;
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
  for (const [extraCut,damage] of [[20,150],[70,0],[90,0]]) {
    const t=battle(486);
    step(t,{mode:"upside",damage:301,...incoming({extraCut})});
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
  step(cut,{mode:"upside"});
  assert.equal(cut.state.party[0].hp,9890);
  const kill = battle(605,146);
  kill.state.party[0].hp = 1000;
  kill.state.enemy.hp = 1;
  step(kill,{mode:"upside"});
  assert.equal(kill.state.enemy.hp,0);
  assert.equal(kill.state.party[0].hp,1000);
});
