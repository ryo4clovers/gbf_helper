import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";


function config(...ids) {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    weapons: ids.map((weaponId, i) => ({ weaponId, slot: i + 1, position: i ? "grid" : "main",
      level: 150, uncapLevel: 4, skillLevel: 15, attackOverride: 2000, hpOverride: 200 })),
    characters: [], summons: [],
  };
}


import { calculateWeaponOverskills } from "../../../../packages/calculator/weapon/weaponOverskills.ts";
import { createWeaponSkillDirectory } from "../../../../packages/calculator/catalog/weaponSkillDirectory.ts";
import { measurementRequests } from "../../../../apps/web/progress/measurementRequests.ts";
const directory = createWeaponSkillDirectory();
const weapon = id => directory.find(s => s.id === String(id)).weapons[0].id;
function run(d, state, turn = 1) {
  return calculateNormalAttackFromRequest({ schemaVersion: 1, deckConfig: d, turn, weaponSkillState: state,
    enemy: { elementCode: "5", defense: 10, maxHp: 1e9, attack: 10000 } });
}
function deck(id, level = 150) {
  const d = config(weapon(id));
  Object.assign(d.weapons[0], { level, uncapLevel: level > 200 ? 6 : level > 150 ? 5 : 4 });
  return d;
}
function values(id, state, turn = 1, level = 150) {
  return Object.assign({}, ...(run(deck(id, level), state, turn).weaponEvents ?? [])
    .filter(x => x.skillId === String(id)).map(x => x.values));
}
test("the skill directory contains unreferenced IDs, selected alternatives and scoped observations", () => {
  const ids = new Set(directory.map(s => s.id));
  assert.equal(directory.length, ids.size);
  assert.ok(directory.find(s => s.id === "808").effectKinds.includes("double-attack-rate-up"));
  assert.equal(directory.find(s => s.id === "808").weapons[0].weaponKindCode, "1");
  for (const r of measurementRequests) for (const id of r.ids) assert.ok(ids.has(id), id);
  assert.deepEqual(directory.find(s => s.id === "277").observations.map(o => o.level), [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15]);
  assert.equal(directory.find(s => s.id === "2228").weapons.filter(w => w.selectable).length, 2);
  assert.equal(directory.find(s => s.id === "1215").weapons.length, 0);
  for (const id of ["611", "1009", "1557", "1558", "1827", "2589", "1663", "1820", "1830", "2353", "537", "1114", "2209", "3019", "486", "945", "1053", "1197", "1836", "2354", "1662", "1829", "1831", "1930", "2428", "2588", "1276", "1362", "1409", "1788"]) assert.equal(directory.find(s => s.id === id).connection, "connected");
  for (const id of ["1755", "2949", "3017", "497", "579", "37", "2590", "3015"]) assert.equal(directory.find(s => s.id === id).connection, "partial");
  assert.ok(directory.find(s => s.id === "277").effects[0].amounts.includes("SLv1 300"));
  const requested = new Set(measurementRequests.flatMap(r => r.ids));
  for (const skill of directory.filter(s => s.connection === "partial")) assert.ok(requested.has(skill.id), skill.id);
  assert.ok(requested.has("1788"));
  for (const id of "37 321 458 475 476 478 479 486 497 536 537 538 579 605 611 620 638 826 859 921 945 1009 1053 1060 1080 1114 1139 1197 1275 1276 1557 1558 1662 1663 1755 1820 1827 1828 1829 1830 1831 1834 1836 1930 2209 2353 2354 2428 2588 2589 2590 2654 2882 2949 3015 3017 3019 3033".split(" ")) assert.ok(requested.has(id), id);
});
test("observed action conditions resolve once with the right amount or hit count", () => {
  const end = { phase: "turn-end" }, normal = { phase: "normal" }, ta = { ...normal, attackCount: 3 };
  const cast = ability => ({ phase: "ability", ability });
  for (const [id, state, key, expected, turn, level] of [
    [458,normal,"chancePercent",10], [486,{phase:"incoming",incomingDamage:100},"damageIfTriggered",70],
    [497,{phase:"turn-start",procObserved:true,debuffs:3},"remainingDebuffs",2],
    [537,{phase:"turn-start"},"veilCharges",1], [579,{phase:"incoming",tookDamage:true,procObserved:true},"counters",1],
    [605,{...end,maxHp:8000},"recovery",200], [638,{...end,maxHp:1200},"recovery",120],
    [611,cast("healing"),"turns",7], [1009,{...cast("damage"),reusable:false},"casts",1],
    [1009,{...cast("damage"),reusable:true},"casts",2], [1053,{},"hostility",150],
    [1080,ta,"nextStacks",1], [1114,{...normal,stacks:{1114:3}},"nextDefenseDownIfLanded",30],
    [1139,{...ta,stacks:{1139:3}},"nextStacks",3], [1197,{phase:"dodge"},"recovery",500],
    [1276,cast("blade-swap"),"chargeGain",30], [1557,cast("ascetic-stance"),"counters",5], [1558,cast("mantra"),"hits",6],
    [1662,{...end,crest:5},"healingCap",1000], [1663,{...end,currentHp:800,maxHp:1000},"hits",4],
    [1755,{...end,crest:5},"partyChargeGain",10], [1820,{...end,tookDamage:false},"hits",4],
    [1827,{...cast("dispel"),maxHp:40000,currentHp:35000},"recovery",3000],
    [1829,{...end,buffCount:12,maxHp:20000,currentHp:19500},"recovery",500], [1830,end,"multiplier",3,3],
    [1831,{...end,attacked:false},"assassinPercent",100], [1836,{...normal,multistrike:true},"drainCap",1900],
    [1930,{...end,targetHits:40,stacks:{1930:1}},"nextStacks",2],
    [1930,{...end,targetHits:40,stacks:{1930:2}},"nextStacks",0],
    [2353,{...normal,maxHp:1000,currentHp:500,burn:10},"nextBurnIfLanded",10],
    [2354,{...end,burn:7,charge:96},"chargeGain",4],
    [2428,{phase:"attack-start",enemyCt:0,stacks:{2428:4}},"chargeCapPercent",25],
    [2588,{...ta,oathmarked:true},"hits",1], [2589,cast("tailoring"),"cooldown",7],
    [2949,{...end,tookDamage:false},"dispel",1], [3015,cast("first"),"abilityEchoPercent",10,1,220],
    [3019,{phase:"normal",thunderstruck:9,retribution:0},"nextRetribution",1,1,250],
    [3017,{phase:"attack-start",thunderstruck:10},"actions",2,1,240],
    [3019,{...end,retribution:10},"nextRetribution",0,1,250],
  ]) assert.equal(values(id,state,turn,level)[key],expected,String(id));
});
test("inactive phases and boundaries do not substitute unknown observations", () => {
  for (const [id, state, turn, level] of [
    [537,{phase:"turn-start"},2], [579,{phase:"incoming",tookDamage:true}],
    [1663,{phase:"turn-end",currentHp:799,maxHp:1000}], [1820,{phase:"turn-end"}],
    [1829,{phase:"turn-end",buffCount:11}], [1830,{phase:"turn-end"},2],
    [2353,{phase:"normal",currentHp:499,maxHp:1000}], [2354,{phase:"turn-end",burn:6}],
    [1930,{phase:"turn-end",targetHits:39}], [3019,{phase:"turn-end",retribution:10},1,249],
  ]) assert.deepEqual(values(id,state,turn,level),{},String(id));
  assert.equal(run(config("1040000500", weapon(2353)),{phase:"normal"}).weaponEvents,undefined);
});
test("2354 reproduces the three recorded heals with the provisional crest and job stages", () => {
  // The fourth case is a model check: a single staff never activates Panacea’s paired-staff cap bonus.
  for (const [jobId,dual,expected,rate] of [["130101",true,956,11.4],["130101",false,809,11.4],
    ["120001",true,1147,12.9],["120401",true,929,13.4]]) {
    const d = deck(2354);
    Object.assign(d.protagonist, { jobId, completedJobIds:["120001","120101","120201","120301","180301","200201","120401"],
      memorialItems:{includeExtinctionCrestInLocalResults:true,items:{"9009":{enabled:true,level:18}}} });
    if (dual) d.summons = [{summonId:"2040094000",slot:1,position:"main",level:250,uncapLevel:6,attackOverride:0,hpOverride:0}];
    const result = calculateNormalAttackFromRequest({ schemaVersion:1, deckConfig:d, supportSummon:{summonId:"2040094000"},
      enemy:{elementCode:"5",defense:10,maxHp:1e9,attack:10000}, weaponSkillState:{phase:"turn-end",burn:7,maxHp:20000,currentHp:1000} });
    const heal = result.weaponEvents.find(e => e.skillId === "2354").values;
    assert.deepEqual([heal.healingPercent,heal.healingCap,heal.recovery], [rate,expected,expected]);
  }
});

test("37 modifies only uncapped recovery once, LB modifies both, a total override replaces the cap stages", () => {
  const d = config(weapon(2354), weapon(37), weapon(37));
  for (const w of d.weapons.slice(1)) Object.assign(w,{level:100,uncapLevel:3,skillLevel:10});
  const read = (patch={}) => run(d,{phase:"turn-end",burn:7,maxHp:2000,currentHp:1,...patch})
    .weaponEvents.find(e => e.skillId === "2354").values;
  assert.equal(read().recovery,200);
  d.protagonist.jobId = "120001";
  assert.equal(read().recovery,253);
  assert.equal(read({healingType:false}).recovery,230);
  assert.equal(read().healingCap,690);
  d.protagonist.otherLimitBonusLevels = {4:3,90:2,101:1};
  assert.equal(read().recovery,297);
  assert.equal(read().healingCap,805);
  assert.equal(read({healingCapPercent:10}).healingCap,550);
  assert.equal(read({currentHp:1999}).recovery,1);
  d.protagonist.memorialItems = {includeExtinctionCrestInLocalResults:true, items:{"9009":{enabled:true,level:4}}};
  assert.equal(read().healingCap,829);
  d.protagonist.memorialItems.includeExtinctionCrestInLocalResults = false;
  assert.equal(read().healingCap,805);
});

test("1836 preview respects body damage and missing HP", () => {
  const attack = {phase:"normal",multistrike:true,maxHp:5000,currentHp:500,dealtDamage:456};
  assert.equal(values(1836,attack).recovery,456);
  assert.equal(values(1836,attack,1,100).recovery,456); // Main-hand blessing precedes the Lv150 upgrade.
  assert.equal(values(1836,{...attack,currentHp:4900}).recovery,100);
  assert.equal(values(1836,{...attack,currentHp:0}).recovery,undefined);
});

test("healing type before skill evolution and Safe Haven use only the specified conditions", () => {
  const d = deck(37, 100);
  d.weapons[0].skillLevel = 10;
  const healing = () => run(d, {healingType:true}).weaponEvents?.find(e => e.skillId === "37");
  assert.equal(healing().values.healingEffectivenessPercent, 10);
  assert.equal(run(d, {healingType:false}).weaponEvents, undefined);
  d.weapons[0].level = 101;
  assert.equal(healing(), undefined);
  d.weapons[0].level = 100;
  d.weapons[0].skillLevel = 9;
  assert.equal(healing(), undefined);
  assert.deepEqual(values(2590, {phase:"ability",ability:"safe-haven"}), {
    target:"all", debuffResistanceDownPercent:20, debuffResistanceDownSeconds:180, accuracyDownPercent:50, accuracyDownTurns:3
  });
  assert.deepEqual(values(2590, {phase:"ability",ability:"tailoring"}), {});
});
test("live stacks affect attack only once and reset when absent", () => {
  for (const id of [475,476,478,479,1080]) {
    const d = config(weapon(id),weapon(id));
    d.weapons.forEach(w => w.skillLevel = 10);
    const atk = state => run(d,state).result.attackPower.totalEffectiveNormalAttackPercent;
    assert.equal(atk({stacks:{[id]:6}})-atk(),id===1080 ? 40 : 30);
  }
  const d = deck(1828);
  assert.equal(run(d,{stacks:{1828:4}}).result.incomingDamage.weaponDefensePercent,45);
  assert.equal(run(d).result.incomingDamage.weaponDefensePercent,0);
  assert.equal(run(deck(1834),{fullMoon:true}).result.bodyDamageAttenuation.damageCapUpPercent,30);
  for (const [foes,delta] of [[1,10],[2,5],[3,0]]) {
    const power = state => run(deck(1060),state).result.attackPower.totalEffectiveNormalAttackPercent;
    assert.equal(power({foes})-power({}),delta);
  }
});
test("accuracy, main hand and overskill duration use actor and stage gates", () => {
  for (const [id,amount] of [[536,10],[620,7],[921,8]]) {
    assert.equal(run(deck(id)).result.otherWeaponSkills.debuffSuccess.effectivePercent,amount);
    assert.equal(run(deck(id,119)).result.otherWeaponSkills.debuffSuccess,undefined);
  }
  const d = deck(3033,250);
  const rate = (turn, excess) => {
    const { deck: actor } = resolveCalculatorDeckConfig(d);
    actor.effectiveWeaponSkillEffects.push({kind:"triple-attack-rate-up", effectiveAmountPercent:60 + excess});
    return calculateWeaponOverskills(actor,turn).addedHitRatePercent;
  };
  assert.equal(rate(4,0),0);
  assert.equal(rate(4,5),100);
  assert.equal(rate(5,5),3);
  d.weapons[0].level = 249;
  assert.equal(rate(1,5),3);
});
