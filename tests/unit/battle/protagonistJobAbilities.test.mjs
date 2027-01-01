import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createSelectableJobCatalog } from "../../../packages/calculator/catalog/jobCatalogView.ts";
import { convertDeckResponseToCalculatorDeckConfig, parseCalculatorDeckConfig } from "../../../packages/calculator/deck/calculatorDeckConfig.ts";
import { createCalculatorFormation, mergeCalculatorFormation } from "../../../packages/storage/calculatorStateStorage.ts";
import { calculateBattleTurn } from "../../../packages/battle/battleTurn.ts";
import { automaticAbilityPackets } from "../../../packages/battle/abilityPackets.ts";
import { applyStats, battleScar, braveSoulPercent, multiattackBuffs } from "../../../packages/battle/statBuffs.ts";
import { rollIncomingDamage } from "../../../packages/battle/lignoidAttack.ts";
import { incomingDispel } from "../../../packages/battle/artifactTriggers.ts";
import { applyMallet } from "../../../packages/battle/quirkTriggers.ts";
import { applyWeaponMastery } from "../../../packages/calculator/protagonist/weaponMastery.ts";
import { calculateProtagonistHp } from "../../../packages/calculator/protagonist/protagonistHpCalculator.ts";
import { bodyDamageForMultiplier } from "../../../packages/battle/battleHitDamage.ts";
import { skillHit } from "../../../packages/calculator/damage/ability/skillHit.ts";
import { finalizeNormalAttackHit } from "../../../packages/calculator/damage/normal/normalAttackRounding.ts";
import { BEAST_FANG_ATTENUATION } from "../../../packages/calculator/damage/ability/beastFangDamage.ts";
import { createInitialBattleState, applyGeneratedTurn, restoreBattleSession, serializeBattleSession } from "../../../packages/battle/battleState.ts";
import { splittingSpirit } from "../../../packages/calculator/protagonist/weaponAbilityActions.ts";
import { commandOptions } from "../../../packages/calculator/protagonist/abilityCommands.ts";
import { countActiveBuffs, mitigateHit, rhomphaiaEffects, rhomphaiaStatuses } from "../../../packages/battle/weaponBuffs.ts";
import { buildBattleTurnRequest } from "../../../apps/web/battle/battleTurnClient.ts";
import { autoAction, fullAutoOrder } from "../../../apps/web/battle/fullAuto.ts";
import { battleAbility } from "../../../apps/web/battle/abilities.ts";
import { enemyMultiattackRates, chaosStage, debuffEffects, resolveEnemyDebuffs, applySharedEnemyDebuffs, enemyAttackDown } from "../../../packages/battle/battleDebuffs.ts";
import { windExample } from "../../../apps/web/battle/windExample.ts";

const jobs = createSelectableJobCatalog().jobs;
const { weapons } = JSON.parse(readFileSync(new URL("../../../data/catalog/weapons.v1.json", import.meta.url), "utf8"));
function trial(jobId, ids = [], jobLevel = 20, weapons = [], configure = () => {}) {
  const { setup } = windExample("?example=rhomphaia-off");
  const deck = setup.request.deckConfig;
  deck.weapons = weapons;
  deck.protagonist = { jobId, jobLevel, abilityIds: ids, elementCode: "4", attackOverride: 10000, hpOverride: 10000 };
  if (jobs.find(j => j.jobId === jobId).abilities.candidates.some(a => ids.includes(a.id) && a.minimumPerfectionProofLevel))
    Object.assign(deck.protagonist, { masterLevel: 30, perfectionProofLevel: 6 });
  delete setup.request.modifiers;
  configure(deck);
  let state = createInitialBattleState(setup);
  const job = jobs.find(j => j.jobId === jobId).abilities;
  const protagonistAbilities = [...job.fixed, ...ids.map(id => job.candidates.find(a => a.id === id))];
  const order = fullAutoOrder(state.party.slice(0, 1), { deck, protagonistAbilities }).map(s => s.index);
  function step(id, settings = {}, charge = false, mode = "downside", random = () => 0.5, includeAbilities = false) {
    const action = typeof id === "object" ? id : id ? { kind: "weapon-ability", abilityId: id } : undefined;
    const request = buildBattleTurnRequest(setup, state, mode, { secondsPerTurn: 15, characters: {}, ...settings }, action, charge);
    const result = calculateBattleTurn(request, random);
    assert.equal(result.advancesTurn, !id);
    const packets = result.events.flatMap(e => includeAbilities && ["manual-ability","automatic-ability"].includes(e.kind)
      ? automaticAbilityPackets(e,mode,random) : e.kind === "effect" ? [e] : []);
    state = applyGeneratedTurn(state, result, packets);
    return result;
  }
  return { get state() { return state; }, use: (id, settings) => step(id, settings).events, step, order,
    context: { deck, protagonistAbilities }, setup };
}

test("every selectable job has a compatible main hand for a normal turn and an ougi turn", () => {
  const representatives = ["1040016100","1040108200","1040217400","1040315100","1040416800",
    "1040502500","1040612700","1040708700","1040814500","1040908800"];
  const byKind = new Map(weapons.filter(w => representatives.includes(w.weaponId)).map(w => [w.weaponKindCode, w]));
  assert.equal(byKind.size, 10);
  assert.equal(jobs.length, 81);
  const errors = [];
  for (const job of jobs) {
    try {
      const main = byKind.get(job.weaponKinds[0].code);
      const { level, uncapLevel } = main.selectionDefaults;
      const run = trial(job.jobId, [], job.maximumJobLevel,
        [{ slot: 1, position: "main", weaponId: main.weaponId, level, uncapLevel, skillLevel: 1 }]);
      run.context.deck.protagonist.elementCode = main.elementCode;
      assert.ok(run.step().events.some(e => e.kind === "normal" && e.actorPosition === 0));
      run.state.party[0].charge = 100;
      const charge = run.step(undefined, {}, true).events.find(e => e.kind === "charge-attack" && e.actorPosition === 0);
      assert.ok(charge?.damage.trace.effectiveMultiplier > 0, "奥義なし");
    } catch (error) {
      errors.push(job.name + " " + error.message.slice(0, 120));
    }
  }
  assert.deepEqual(errors, []);
});

test("all Class I–III fixed abilities have battle support in the selectable catalog", () => {
  const fixed = jobs.flatMap(job => job.abilities.fixed).filter(a => /^class[123]-/.test(a.id));
  assert.equal(fixed.length, 83);
  assert.deepEqual(fixed.filter(a => !a.battleStatus || a.battleStatus.includes("戦闘効果未実装")).map(a => a.id), []);
});

test("fixed job copies have the same effect as EX slots but check unlock level and keep their own cooldown", () => {
  for (const [job, id, ex, cooldown, effect] of [
    ["120101", "class2-cleric:fixed:2", "3021", 4, "party-clear"],
    ["120201", "class3-bishop:fixed:2", "3040", 5, "dispel"],
    ["300201", "class3-gladiator:fixed:2", "200491", 6, "manual-ability"],
  ]) {
    assert.throws(() => trial(job, [], 4).use(id), /未装備または未対応/);
    assert.throws(() => trial("110001").use(id), /未装備または未対応/);
    for (const [run, key] of [[trial(job, [], 5), id], [trial("110001", [ex]), ex]]) {
      run.state.enemy.buffs = [{ removable: false }, { name: "消去可" }];
      run.state.party[1].debuffs = [{ name: "最初" }, { name: "直近" }, { removable: false }];
      const event = run.use(key).find(e => e.effect === effect || e.kind === effect);
      assert.ok(event, key);
      if (ex === "200491") assert.equal(event.hitCount, 2);
      if (ex === "3021") assert.deepEqual(run.state.party[1].debuffs, [{ name: "最初" }, { removable: false }]);
      if (ex === "3040") assert.deepEqual(run.state.enemy.buffs, [{ removable: false }]);
      assert.equal(run.state.turn, 1);
      assert.deepEqual(run.state.actionState.weaponCasts.readyOnTurn, { [key]: 1 + cooldown });
      assert.throws(() => run.use(key), /再使用待ち/);
    }
  }
});

test("Weapon Burst fills only MC charge and only rank II grants an attack buff", () => {
  for (const [job, slug] of [["100001","class1-fighter"], ["100101","class2-warrior"], ["100201","class3-weapon-master"]]) {
    const run = trial(job);
    run.state.party[0].charge = 31;
    const before = run.state.party.slice(1).map(m => m.charge);
    const key = slug + ":fixed:1";
    run.use(key);
    assert.equal(run.state.party[0].charge, 100);
    assert.deepEqual(run.state.party.slice(1).map(m => m.charge), before);
    assert.equal(run.state.actionState.weaponCasts.readyOnTurn[key], 6);
    const buffs = run.state.actionState.statBuffs ?? [];
    assert.deepEqual(buffs.map(b => [b.slot, b.amount, b.expiresOnTurn]), job === "100201" ? [[0, 25, 2]] : []);
    assert.ok(run.order.includes(0));
  }
});

test("Phalanx I/II cut 50/70% for one phase, only II grants the solo attack boost", () => {
  for (const [job, slug, cut] of [["110001","class1-knight",50],["110101","class2-fortress",50],["110201","class3-holy-saber",70]]) {
    const run = trial(job);
    run.state.party[2].hp = 0;
    run.use(slug + ":fixed:1");
    const state = run.state.actionState;
    assert.deepEqual(Object.keys(state.allyBuffs), ["0","1","3"]);
    assert.equal(applyStats(state,0,1)?.uniqueBuffPercent ?? 0, cut === 70 ? 10 : 0);
    assert.equal(applyStats(state,1,1)?.uniqueBuffPercent ?? 0, 0);
    assert.equal(applyStats(state,0,2)?.uniqueBuffPercent ?? 0, 0);
    for (const buffs of Object.values(state.allyBuffs)) {
      assert.equal(mitigateHit(1000, buffs, 1, 0).damage, 1000 - cut * 10);
      assert.equal(mitigateHit(1000, buffs, 2, 0).damage, 1000);
      const athena = { ...buffs, "1019_0_30": { count: 1, expiresOnTurn: 2 } };
      assert.equal(mitigateHit(1000, athena, 1, 0).damage, 700 - cut * 10);
      const both = { ...buffs, "1019_0_70": { count: 1, expiresOnTurn: 2 } };
      assert.equal(mitigateHit(1000, both, 1, 0).damage, 300);
    }
    assert.ok(rhomphaiaStatuses(state, 1, 1).some(e => e.label.includes("カット" + cut + "%")));
    assert.ok(run.order.includes(0));
  }
});

test("healing uses each living recipient's max HP, caster cap and missing HP without reviving", () => {
  for (const [job, id, cap, small] of [
    ["120001","class1-priest:fixed:1",1800,345], ["120101","class2-cleric:fixed:1",1800,360],
    // Alchemist Lv20 has +10% healing. The same EX skill on Knight has no job bonus.
    ["120201","class3-bishop:fixed:1",2400,500], ["200201","ex1-alchemist:fixed:2",1500,1210],
    ["110001","3120",1500,1100],
  ]) {
    const run = trial(job, id === "3120" ? [id] : []);
    const party = run.state.party;
    party[0].hp = 100;
    Object.assign(party[1], { maxHp: id === "3120" || job === "200201" ? 2000 : 1000, hp: 100 });
    party[2].hp -= 5;
    party[3].hp = 0;
    run.use(id);
    assert.deepEqual(run.state.party.map(m => m.hp), [100 + cap, 100 + small, party[2].maxHp, 0], id);
    assert.equal(run.state.events.filter(e => e.kind === "heal").length, 3);
    assert.ok(!run.order.includes(id === "3120" ? 2 : job === "200201" ? 1 : 0));
  }
});

test("Heal All II/III/III+ give one turn of solo attack even at full HP, Medic and I do not", () => {
  for (const [job, id, ml, bonus] of [["120001","class1-priest:fixed:1",0,0],["120201","class3-bishop:fixed:1",0,10],
    ["120301","class4-sage:fixed:1",0,10],["120301","class4-sage:fixed:1",30,10],["120301","3120",30,0]]) {
    const run = trial(job, id === "3120" ? [id] : []);
    if (ml) run.context.deck.protagonist.masterLevel = ml;
    run.use(id);
    const state = run.state.actionState;
    assert.equal(applyStats(state,0,1)?.uniqueBuffPercent ?? 0, bonus);
    assert.equal(applyStats(state,1,1)?.uniqueBuffPercent ?? 0, 0);
    assert.equal(applyStats(state,0,2)?.uniqueBuffPercent ?? 0, 0);
  }
});

const healingJobs = ["120001", "120101", "120201", "120301", "180301", "200201"];
const sageId = "class4-sage:fixed:1";
function sageTrial(ml = 30) {
  const run = trial("120301", ["2043", "3120"]);
  Object.assign(run.context.deck.protagonist, {
    elementCode: "1", masterLevel: ml, completedJobIds: [...healingJobs, "120401"],
    ...(ml === 30 ? { perfectionProofLevel: 6 } : {}),
    memorialItems: { includeExtinctionCrestInLocalResults: true, items: { "9009": { enabled: true, level: 18 } } },
  });
  [11251, 4411, 3974, 3760].forEach((maxHp, i) => Object.assign(run.state.party[i], { maxHp, hp: maxHp }));
  return run;
}

test("2026-12-30 Medic: Priest distinguishes the rate and flat term, Sage reaches the same cap on three targets", () => {
  const priest = trial("120001", ["3120"]);
  priest.context.deck.protagonist.completedJobIds = healingJobs;
  Object.assign(priest.state.party[3], { maxHp: 3760, hp: 1741 });
  Object.assign(priest.state.party[2], { maxHp: 3974, hp: 1749 });
  priest.use("3120");
  assert.deepEqual(priest.state.party.slice(2).map(m => m.hp), [3295, 3273]);
  const sage = sageTrial();
  [7990, 2102, 1656, 3760].forEach((hp, i) => { sage.state.party[i].hp = hp; });
  sage.use("3120");
  assert.deepEqual(sage.state.party.map(m => m.hp), [10060, 4172, 3726, 3760]);
  assert.equal(sage.state.actionState.weaponCasts.readyOnTurn["3120"], 8);
});

test("2026-12-30 Heal All III+ matches both uncapped heals and shortens turn debuffs without cleansing", () => {
  const run = sageTrial();
  [4439, 1180, 3060, 3685].forEach((hp, i) => { run.state.party[i].hp = hp; });
  run.state.party[0].debuffs = [{ expiresOnTurn: 8 }, { expiresOnTurn: 3 }, { expiresOnTurn: 2 }, { expiresAt: 85 },
    { expiresOnTurn: 6, shortenable: false }];
  run.state.party[3].debuffs = [{ expiresOnTurn: 4 }];
  assert.equal(battleAbility(run.state, run.state.party[0], 0, run.context).label, "ヒールオールIII＋");
  assert.deepEqual(run.order, [1]);
  run.use(sageId);
  assert.deepEqual(run.state.party.map(m => m.hp), [10678, 3787, 3974, 3760]);
  assert.deepEqual(run.state.party[0].debuffs.map(d => d.expiresOnTurn), [6, 2, 2, undefined, 6]);
  assert.equal(run.state.party[3].debuffs[0].expiresOnTurn, 2);
  assert.equal(run.state.actionState.weaponCasts.readyOnTurn[sageId], 6);
  assert.throws(() => run.use(sageId), /再使用待ち/);
});

test("2026-12-30 Used Lignoid T18/T23: Heal All III+ caps at 6900 without affecting defeated allies", () => {
  for (const [hp, after] of [[4600, 11500], [3404, 10304]]) {
    const run = sageTrial();
    Object.assign(run.state.party[0], { maxHp: 15681, hp });
    Object.assign(run.state.party[1], { hp: 0, debuffs: [{ expiresOnTurn: 6 }] });
    const heal = run.use(sageId).find(e => e.effect === "party-heal");
    assert.equal(heal.value, 6900);
    assert.equal(run.state.party[0].hp, after);
    assert.equal(run.state.party[1].hp, 0);
    assert.equal(run.state.party[1].debuffs[0].expiresOnTurn, 6);
  }
});

test("Sage before ML30 uses basic Heal All III and does not shorten debuffs or revive", () => {
  const run = sageTrial(29);
  Object.assign(run.state.party[0], { maxHp: 30000, hp: 100, debuffs: [{ expiresOnTurn: 5 }] });
  run.state.party[1].hp = 0;
  assert.equal(battleAbility(run.state, run.state.party[0], 0, run.context).label, "ヒールオールIII");
  run.use(sageId);
  assert.equal(run.state.party[0].hp, 4240);
  assert.equal(run.state.party[1].hp, 0);
  assert.equal(run.state.party[0].debuffs[0].expiresOnTurn, 5);
});

test("2026-12-30 trial: Heal All scales the flat amount too, and Inner Arts heals only the caster", () => {
  const priest = trial("120001");
  priest.context.deck.protagonist.completedJobIds = healingJobs;
  Object.assign(priest.state.party[0], { maxHp: 4411, hp: 3030 });
  Object.assign(priest.state.party[3], { maxHp: 3760, hp: 1624 });
  priest.use("class1-priest:fixed:1");
  assert.equal(priest.state.party[0].hp, 4297);
  assert.equal(priest.state.party[3].hp, 2723);

  const bishop = trial("120201", ["3050"]);
  bishop.context.deck.protagonist.completedJobIds = healingJobs;
  Object.assign(bishop.state.party[0], { maxHp: 4411, hp: 1503 });
  Object.assign(bishop.state.party[2], { maxHp: 3974, hp: 482 });
  bishop.use("3050");
  assert.equal(bishop.state.party[0].hp, 2729);
  assert.equal(bishop.state.party[2].hp, 482);
  bishop.use("class3-bishop:fixed:1");
  assert.equal(bishop.state.party[0].hp, 4411);
  assert.equal(bishop.state.party[2].hp, 2071);
});

test("Kung Fu Artist's fixed self-heal uses the provisional cap and stays manual", () => {
  const run = trial("160101");
  run.state.party[0].hp = 100;
  run.use("class2-kung-fu:fixed:3");
  assert.equal(run.state.party[0].hp, 1600);
  assert.ok(!run.order.includes(2));
});

test("White Wall, Veil, Peace of Mind and Dispel Deluge use party and enemy state", () => {
  const run = trial("120201", ["752"]);
  run.state.party[1].shield = { amount: 2000, expiresOnTurn: 6 };
  run.state.party[2].hp = 0;
  run.use("752");
  assert.deepEqual(run.state.party.map(m => m.shield?.amount), [1500, 2000, undefined, 1500]);
  assert.equal(run.state.party[0].shield.expiresOnTurn, 4);
  const veil = trial("120201", ["130"]);
  veil.state.party[3].hp = 0;
  veil.use("130");
  assert.deepEqual(veil.state.party.map(m => !!m.veil), [true, true, true, false]);
  const cleanse = trial("120201", ["3219"]);
  cleanse.state.party[1].debuffs = [{ name: "残る" }, { name: "解除" }];
  cleanse.use("3219");
  assert.deepEqual(cleanse.state.party[1].debuffs, [{ name: "残る" }]);
  assert.deepEqual(cleanse.state.party[1].shield, { amount: 500, expiresOnTurn: 4 });
  const dispel = trial("120201", ["3048"]);
  dispel.state.enemy.buffs = [{ name: "解除" }, { name: "残る" }];
  dispel.use("3048");
  assert.deepEqual(dispel.state.enemy.buffs, [{ name: "残る" }]);
  assert.deepEqual(dispel.order, [1, 3]);
  assert.deepEqual(cleanse.order, [1]);
  assert.deepEqual(veil.order, [3, 1]);
});

test("Alchemist creates one potion and boosts charge only for living members, capped at 100", () => {
  const run = trial("200201");
  const before = run.state.items.curePotion;
  run.use("ex1-alchemist:fixed:1");
  assert.equal(run.state.items.curePotion, before + 1);
  for (const [index, actor] of run.state.party.entries()) actor.charge = [0, 98, 100, 20][index];
  run.state.party[3].hp = 0;
  run.use("ex1-alchemist:fixed:3");
  assert.deepEqual(run.state.party.map(m => m.charge), [10,100,100,20]);
  assert.deepEqual(run.order, [2]);
  const ex = trial("110001", ["3130"]);
  ex.state.party[0].charge = 0;
  ex.use("3130");
  assert.equal(ex.state.party[0].charge, 5);
});

test("Faust: Boost to Morale is 16% for Alchemist and Doctor, from replica through elemental",()=>{
  for(const job of ["200201","200301"]){
    const fixed=job==="200201";
    const ids=fixed?[]:["3130"];
    const skill=fixed?"ex1-alchemist:fixed:3":"3130";
    for(const w of weapons.filter(w=>w.name.startsWith("ファウスト"))){
      const r=trial(job,ids,20,[jobMain(w.weaponId)],d=>d.protagonist.elementCode=w.elementCode);
      for(const m of r.state.party)m.charge=30;
      r.state.party[3].charge=94;
      const index=r.context.protagonistAbilities.findIndex(a=>a.id===skill);
      assert.match(battleAbility(r.state,r.state.party[0],index,r.context).title,/16%/);
      r.use(skill);
      assert.deepEqual(r.state.party.map(m=>m.charge),[46,46,41,100],job+" "+w.name);
      assert.equal(r.state.actionState.weaponCasts.readyOnTurn[skill],11);
    }
    const grid=trial(job,ids,20,[jobMain("1040108200"),jobMain("1040105100",2)]);
    grid.state.party[0].charge=0;
    grid.use(skill);
    assert.equal(grid.state.party[0].charge,fixed?10:5);
  }
});

test("Alchemist's first ability still triggers Thunder God's Authority exactly once when equipped", () => {
  const run = trial("200201", [], 20, [{
    weaponId: "1040115700", slot: 1, position: "main", level: 220, uncapLevel: 6, skillLevel: 25,
    attackOverride: 2000, hpOverride: 200,
  }]);
  const before = run.state.items.curePotion;
  const events = run.use("ex1-alchemist:fixed:1");
  assert.equal(run.state.items.curePotion, before + 1);
  assert.deepEqual(events.filter(e => e.weaponSkillId === "3015").map(e => e.hitCount), [4]);
  assert.equal(run.use("ex1-alchemist:fixed:2").some(e => e.weaponSkillId === "3015"), false);
});

test("Berserker Burst III grants 1T attack and CB, with a separate one-use ML30 charge bonus", () => {
  const id = "class4-berserker:fixed:1";
  for (const ml of [29, 30]) {
    const run = trial("100301", ["9292"], 20, [{
      weaponId: "1040016100", slot: 1, position: "main", level: 150, uncapLevel: 4, skillLevel: 15,
      attackOverride: 2000, hpOverride: 200,
    }]);
    run.context.deck.protagonist.masterLevel = ml;
    assert.equal(battleAbility(run.state, run.state.party[0], 0, run.context).label, "ウェポンバーストIII" + (ml === 30 ? "＋" : ""));
    assert.deepEqual(run.order, [0, 1]);
    run.use(id);
    assert.equal(run.state.party[0].charge, 100);
    assert.deepEqual(run.state.actionState.statBuffs.map(b => [b.frame, b.amount, b.expiresOnTurn]),
      [["singleAttack", 50, 2], ["chainDamage", 30, 2]]);
    assert.equal(!!run.state.actionState.weaponCasts.burstCharge, ml === 30);
    if (ml === 30) {
      run.step();
      assert.equal(run.state.actionState.weaponCasts.burstCharge, true);
    }
    run.state.party[0].charge = run.state.party[1].charge = 100;
    const result = run.step(undefined, {}, true);
    const trace = result.events.find(e => e.kind === "charge-attack" && !e.actorPosition).damage.trace;
    assert.equal(trace.damageContributions.burstCharge, ml === 30 ? 20 : undefined);
    assert.equal(trace.capContributions.burstCharge, ml === 30 ? 10 : undefined);
    assert.equal(result.chainBurst.modifiers.damagePercent, ml === 30 ? 0 : 30);
    assert.equal(run.state.actionState.weaponCasts.burstCharge, undefined);
  }
});

test("Armor Break II replaces the weaker single-sided debuff and adds to Mist only", () => {
  const run = trial("100301", ["1000","1096","1600"]);
  const settings = { debuffSettings: { bonus: 20 } };
  run.use("1000", settings);
  const events = run.use("1096", settings);
  assert.equal(events.find(e => e.kind === "manual-ability").damage.trace.intrinsicMultiplier, 3);
  run.use("1600", settings);
  const resolved = resolveEnemyDebuffs(run.state.actionState, 1, 0);
  assert.deepEqual(resolved.shared.map(e => e.kind), ["armorDefenseII","mistAttack","mistDefense"]);
  assert.equal(applySharedEnemyDebuffs({}, resolved).enemyDefenseDownPercent, 50);
  assert.deepEqual(resolveEnemyDebuffs(run.state.actionState, 1, 180).shared, []);
});

test("Dark Fencer slows after damage, shortens cooldowns and keeps expired Gravity until the CT special", () => {
  const run = trial("150201", ["15"]);
  run.setup.request.enemy.name = "ユーズド・木人";
  assert.deepEqual(run.order, [3, 1, 2, 0]);
  const key = "class3-dark-fencer:fixed:";
  run.use(key + 3);
  assert.deepEqual(run.state.actionState.enemyCt, { current: 0, max: 4, gravity: true });
  run.state.actionState.enemyCt.current = 3;
  const events = run.use(key + 1);
  assert.equal(events.find(e => e.kind === "manual-ability").damage.trace.intrinsicMultiplier, 2);
  assert.equal(run.state.actionState.enemyCt.current, 2);
  run.use(key + 2);
  run.use("15");
  assert.deepEqual(run.state.actionState.weaponCasts.readyOnTurn,
    { [key + 1]: 5, [key + 2]: 5, [key + 3]: 9, "15": 5 });
  assert.deepEqual(run.state.actionState.weaponDebuffs.map(e => e.kind), ["gravity", "mistAttack", "mistDefense"]);
  run.state.actionState.elapsedSeconds = 180;
  run.step();
  assert.deepEqual(run.state.actionState.weaponDebuffs, []);
  assert.deepEqual(run.state.actionState.enemyCt, { current: 3, max: 4, gravity: true });
  run.step();
  run.step();
  assert.deepEqual(run.state.actionState.enemyCt, { current: 0, max: 3 });
});

function delayTrace(mode, random, job = "150201") {
  const run = trial(job);
  const request = buildBattleTurnRequest(run.setup, run.state, mode, { secondsPerTurn: 15, characters: {} },
    { kind: "weapon-ability", abilityId: run.context.protagonistAbilities[0].id }, false);
  const damage = calculateBattleTurn(request, random).events.find(e => e.kind === "manual-ability").damage;
  assert.equal(damage.attenuationEvidence.status, "候補");
  assert.match(damage.attenuationEvidence.source, /木人実測/);
  assert.ok(!damage.issues.some(issue => issue.includes("同概算上限")));
  return damage.trace;
}

test("Delay II chooses the intrinsic multiplier before the damage roll and honors simulation mode", () => {
  const low = delayTrace("downside", () => 0.99);
  assert.equal(low.intrinsicMultiplier, 2);
  assert.equal(delayTrace("upside", () => 0).intrinsicMultiplier, 2.5);
  for (const [roll, multiplier] of [[0,2], [0.5,2.25], [0.999,2.5]]) {
    const trace = delayTrace("normal", () => roll);
    assert.equal(trace.intrinsicMultiplier, multiplier);
    assert.ok(Math.abs(trace.effectiveMultiplier - multiplier - (low.effectiveMultiplier - 2)) < 1e-10);
  }
});

const trialRolls = Array.from({ length: 101 }, (_, i) => (950 + i) / 1000);
function checkTrialNormals(base, normals) {
  for (const y of normals) assert.ok(trialRolls.some(r => Math.ceil(base * r) === y), "normal " + y);
}

test("Self Reflection and Battle Scar: 2026-12-31 wind Lignoid trials reproduce each action", () => {
  const base = 13473.475; // intersection of pre-rounding intervals, not a displayed damage value
  // Rows contain the concurrent attack boost then signed hits (negative = critical, TA bonus removed).
  const actions = [
    [0,-32527], [0,20506,21706], [0,-32496,-32589,-29579], [20,23698],
    [20,-35028], [0,21251,21582], [0,21044,20175,20899], [20,-34924,-34612,-35825],
    [20,-33365,-35825], [20,23052,23167,23606], [0,20050], [0,-30603,-31814],
    [0,21002,20216], [15,-34993,-35229,-35195], [0,-30169,-31689,-29982], [0,21416],
    [0,19823,20506], [15,23441], [5,20889,21549], [0,19906,20030],
    [0,-30665], [0,-32031,-32558], [10,-32448,-31233,-33729], [10,-33565,-33203,-31528],
    [0,21664], [0,21106,19678,19823], [15,-33272,-34824], [15,21484],
    [0,-32465], [0,-31751,-31503], [0,-31689], [20,22289,23745,23190],
    [0,20319], [15,21956], [20,-35340,-34716,-34127],
    [0,-30634,-31348,-29889], [0,-30417,-30355], [0,-31938], [0,-29796,-30727],
    [0,-31131,-30479], [0,20506,20464], [15,22901,22991], [5,21741,20697,22124],
    [0,-30789], [0,-29858,-31596], [0,-32310,-30541,-29703], [20,22451,22936,22289],
    [0,-32341,-31720,-30976], [0,20071,20795], [0,-30976,-32527], [0,-31969,-31193],
    [0,-31938,-32248], [0,21478], [0,-32558,-29920,-30262], [0,21499,20340,21499],
    [15,22946,22406,22564], [0,-32217,-30603,-31038], [0,-29982,-32155,-31503], [0,21313,21044,20630],
    [0,-31100], [0,21313,21540,20878], [0,-31969], [0,-29517],
    [0,20278], [0,-30696], [0,-29889], [0,20423,19657],
    [0,-30510], [0,21126,20030], [0,21354,21147,20961], [0,-31689,-31441],
  ];
  assert.equal(actions.length, 71);
  assert.equal(actions.filter(([, first]) => first < 0).length, 39);
  for (const [attack, ...hits] of actions) {
    assert.ok(hits.every(y => Math.sign(y) === Math.sign(hits[0])));
    checkTrialNormals(base * (172 + attack) / 112 * (hits[0] < 0 ? 1.5 : 1), hits.map(Math.abs));
  }
  for (const [gauge, meditation, critical, damage] of [
    [30,0,0,32959], [30,0,0,31176], [100,0,0,60752], [100,0,0,56992],
    [85,0,0,46766], [73,0,0,45946], [56,0,0,37708], [37,0,0,38332],
    [45,1,1,85694], [0,1,0,30217], [14,1,1,71592], [60,1,0,60543],
    [70,1,0,72729], [67,1,1,109199],
    [97,0,0,45536], [45,1,1,85694], [0,1,1,42180], [100,0,0,57403], [97,0,0,44761],
    [62,0,0,38682], [65,1,1,94048], [32,0,0,31597],
  ]) {
    const before = base * (112 + meditation * 60) / 112 * 1.318 / 1.348;
    checkTrialNormals(before * (battleScar(gauge).multiplier + .46) * (critical ? 1.5 : 1), [damage]);
  }
  for (const [gauge, ...hits] of [[0,14624,13597,14765,13484],[30,15000,14706,15249,14589,15029,14413,14398],
    [56,14790,15553,15049,14790],[85,16595],[100,16724,17937,16861]])
    checkTrialNormals(base * (112 + battleScar(gauge).attack) / 112, hits);
});

test("Battle Scar uses the gauge before damage, grants stats for three turns and burns HP only once", () => {
  const fixed = "class2-dragoon:fixed:3";
  assert.throws(() => trial("190101", [], 14).use(fixed), /未対応/);
  for (const [gauge, multiplier, attack, loss] of [
    [0,1,5,176],[14,2,10,528],[30,2,10,528],[32,2,10,528],[35,2.5,15,880],[60,2.5,15,880],
    [62,2.5,15,880],[65,2.5,15,880],[67,3,20,1232],[85,3,20,1232],[97,3,20,1232],[100,4,30,1760],
  ]) {
    const id = gauge === 30 ? fixed : "4500";
    const run = id === fixed ? trial("190101", [], 15) : trial("100301", [id]);
    Object.assign(run.state.party[0], { charge: gauge, maxHp: 17600, hp: 17600 });
    const hit = run.use(id).find(e => e.kind === "manual-ability");
    assert.equal(hit.damage.trace.intrinsicMultiplier, multiplier);
    assert.equal(run.state.actionState.weaponCasts.readyOnTurn[id], 7);
    const main = run.state.party[0];
    assert.deepEqual([main.charge, main.hp, main.debuffs[0].status], [gauge,17600,"1083"]);
    const stats = turn => applyStats(run.state.actionState, 0, turn);
    assert.equal(stats(1).normalBuffPercent, attack);
    assert.equal(stats(3).defenseBuffPercent, battleScar(gauge).defense);
    assert.equal(stats(4), undefined);
    assert.equal(applyStats(run.state.actionState, 1, 1), undefined);
    run.step();
    assert.equal(run.state.party[0].hp, 17600 - loss);
    assert.equal(run.state.party[0].debuffs.length, 0);
    run.step();
    assert.equal(run.state.party[0].hp, 17600 - loss);
  }
});

test("Battle Scar: inverse defense tiers fit wind Used Lignoid at non-full HP", () => {
  for (const [gauge, normal, special] of [
    [null,[926,969,916,901,948,927,946,909],[1789,1888,1950,1821,1922,1829]],
    [0,[751],[]], [30,[853],[]], [45,[879,852,804],[]], [70,[911,837,884],[]],
    [97,[897,845,892],[]], [100,[869,880],[1751,1876]],
  ]) {
    const defense = 45 + (gauge === null ? 0 : battleScar(gauge).defense);
    const base = 2000 * .75 * .95 * .95 / (1 + defense / 100);
    checkTrialNormals(base, normal);
    checkTrialNormals(base * 2, special);
  }
});

test("Self Reflection spends 30%, clears only removable self debuffs and keeps Rampage II", () => {
  const fixed = "ex1-samurai:fixed:2";
  assert.throws(() => trial("220201", [], 4).use(fixed), /未対応/);
  const samurai = trial("220201", [], 5);
  samurai.state.party[0].charge = 30;
  samurai.use(fixed);
  assert.equal(samurai.state.party[0].charge, 0);
  const run = trial("100301", ["4500","7010","51"]);
  const slot = fullAutoOrder([run.state.party[0]], run.context).find(s => s.key === "job/7010");
  assert.deepEqual(run.order, [0,2,3,1]);
  run.state.party[0].charge = 29;
  assert.equal(autoAction(run.state, run.context, slot), undefined);
  assert.throws(() => run.use("7010"), /30%/);
  run.state.party[0].charge = 73;
  run.use("51");
  run.use("4500");
  const hp = run.state.party[0].hp;
  run.state.party[0].debuffs.push({ name:"A" }, { name:"B", removable:false });
  run.state.party[1].debuffs.push({ name:"C" });
  assert.equal(autoAction(run.state, run.context, slot).abilityId, "7010");
  run.use("7010");
  assert.deepEqual(run.state.party[0].debuffs, [{ name:"B", removable:false }]);
  assert.equal(run.state.party[1].debuffs.length, 1);
  assert.equal(run.state.party[0].charge, 43);
  const stats = applyStats(run.state.actionState, 0, 1);
  assert.deepEqual([stats.normalBuffPercent, stats.defensePenaltyPercent], [80,30]);
  assert.throws(() => run.use("7010"), /再使用待ち/);
  run.step();
  assert.equal(run.state.party[0].hp, hp);
  assert.equal(applyStats(run.state.actionState, 0, 2).normalBuffPercent, 20);
  run.use("7010");
});

test("Self Reflection rolls separately for Battle Scar and the subsequent normal action", () => {
  const sword = {weaponId:"1040017200",slot:1,position:"main",level:150,uncapLevel:4,skillLevel:15};
  for (const [first, second] of [[.499,.5],[.5,.499]]) {
    const run = trial("100301", ["7010","4500"], 20, [sword]);
    run.setup.request.enemy.elementCode = "4";
    run.state.party[0].charge = 90;
    run.use("7010");
    const hit = run.step("4500", {}, false, "normal", () => first).events.find(e => e.kind === "manual-ability");
    assert.equal(hit.damage.trace.intrinsicMultiplier, 2.5);
    assert.equal(hit.damage.criticalDamageBonusPercent ?? 0, first < .5 ? 50 : 0);
    const attack = run.step(undefined, {}, false, "normal", () => second).events.find(e => e.kind === "normal");
    assert.equal(attack.calculation.protagonistNormalAttackSupport.criticalDamageBonusPercent, second < .5 ? 50 : 0);
  }
});

test("Laser Focus multiplies intrinsic Battle Scar damage before the additive 0.46 and caps at +300%", () => {
  for (const [uses, gauge, expected, observed] of [[1,30,80,55999], [2,100,160,149504], [4,100,300,212285]]) {
    const run = trial("100301", ["160","4500"]);
    for (let i = 0; i < uses; i++) {
      if (i) for (let j = 0; j < 3; j++) run.step();
      run.use("160");
      const turn = run.state.turn;
      assert.equal(applyStats(run.state.actionState, 0, turn).defensePenaltyPercent, 10);
      assert.equal(applyStats(run.state.actionState, 0, turn + 1).defensePenaltyPercent, 0);
      assert.equal(run.state.actionState.weaponCasts.readyOnTurn["160"], turn + 3);
    }
    run.state.party[0].charge = gauge;
    const hit = run.use("4500").find(e => e.kind === "manual-ability");
    const trace = hit.damage.trace;
    assert.equal(trace.focusPercent, expected);
    assert.ok(Math.abs(trace.effectiveMultiplier - (trace.intrinsicMultiplier * (1 + expected / 100) + trace.damageUpPercent / 100)) < 1e-10);
    checkTrialNormals(13473.475 * 1.318 / 1.348 * (trace.intrinsicMultiplier * (1 + expected / 100) + .46), [observed]);
    assert.ok(!run.state.actionState.statBuffs.some(b => b.frame === "focus"));
  }
});

test("Laser Focus persists through non-damage skills, ignores allies, and affects one cast", () => {
  const run = trial("100301", ["160","4500","202071"]);
  run.use("160");
  run.use("class4-berserker:fixed:1");
  assert.equal(applyStats(run.state.actionState, 1, 1), undefined);
  assert.equal(run.use("202071").find(e => e.kind === "manual-ability").damage.trace.focusPercent, 80);
  assert.equal(run.use("4500").find(e => e.kind === "manual-ability").damage.trace.focusPercent, undefined);
  const hermit = "class3-hermit:fixed:3";
  assert.throws(() => trial("130201", [], 14).use(hermit), /未対応/);
  const fixed = trial("130201", ["4500"], 15);
  fixed.use(hermit);
  assert.equal(fixed.state.actionState.weaponCasts.readyOnTurn[hermit], 3);
  assert.equal(fixed.use("4500").find(e => e.kind === "manual-ability").damage.trace.focusPercent, 110);
});

test("Hermit: five Battle Scar casts isolate Laser Focus, skill bonuses and Anila's turn of weakness", () => {
  const base = 8412.18;
  checkTrialNormals(base, [8043,8211,8219,8320,8808,8774,8219,8665,8160,8009,8623,8194,8430,8143]);
  const focus = "class3-hermit:fixed:3";
  for (const [gauge, count, expected, observed, penalty] of [
    [30,0,0,22701,false], [100,0,0,39073,false], [100,1,110,76539,false],
    [100,2,220,108205,false], [100,3,300,118716,true],
  ]) {
    const run = trial("130201", ["4500"]);
    for (let i = 0; i < count; i++) {
      if (i) { run.step(); run.step(); }
      run.use(focus);
    }
    if (count && !penalty) run.step();
    Object.assign(run.state.party[0], { charge: gauge, hp: 4462, maxHp: 4462 });
    const hit = run.use("4500").find(e => e.kind === "manual-ability").damage.trace;
    assert.equal(hit.focusPercent ?? 0, expected);
    assert.equal(hit.damageContributions.jobLevel, 40);
    const multiplier = hit.intrinsicMultiplier * (1 + expected / 100) + .36 + hit.damageContributions.jobLevel / 100;
    checkTrialNormals(base * 1.038 / 1.068 / (penalty ? 1.10 : 1) * multiplier, [observed]);
    run.step();
    assert.equal(run.state.party[0].hp, 4462 - (gauge === 30 ? 134 : 447));
  }
});

test("Hermit: Ether Blast II and Venom sample independent multipliers without Delay's CT effect", () => {
  const key = "class3-hermit:fixed:";
  assert.throws(() => trial("130201", [], 4).use(key + 2), /未対応/);
  assert.deepEqual(trial("130201", ["4500"]).order, [2,0,1,3]);
  const base = 8412.18 * 1.038 / 1.068;
  for (const [index, minimum, step, hits] of [
    [1,4.5,.015,[44122,49137,47468,49370,52329,43590]],
    [2,2,.01,[29017,30314,27518,23588,26453]],
  ]) {
    for (const [mode, roll, n] of [["downside",1,0],["normal",.5,50],["upside",0,100]]) {
      const run = trial("130201");
      const result = run.step(key + index, {}, false, mode, () => roll);
      const trace = result.events.find(e => e.kind === "manual-ability").damage.trace;
      assert.equal(trace.intrinsicMultiplier, minimum + n * step);
      assert.equal(run.state.actionState.weaponCasts.readyOnTurn[key + index], 6);
      assert.ok(!result.events.some(e => e.name.includes("スロウ")));
    }
    for (const y of hits) assert.ok(trialRolls.some((_, i) =>
      trialRolls.some(r => Math.ceil(base * (minimum + step * i + .76) * r) === y)), String(y));
  }
  checkTrialNormals(base * (2.65 * 3.2 + .76), [75923]);
});

test("Venom: poison ticks once at turn end, respects immunity, refreshes and expires at 180s", () => {
  const run = trial("130201", ["4500"]);
  const venom = "class3-hermit:fixed:2";
  run.use(venom);
  assert.deepEqual(run.state.enemy.debuffs.map(d => d.status), ["1008"]);
  const before = run.state.enemy.hp;
  run.use("4500");
  assert.equal(run.state.enemy.hp, before);
  run.step();
  assert.equal(run.state.enemy.hp, before - 4000);
  assert.equal(run.state.events.filter(e => e.actor === "毒").length, 1);
  for (let i = 0; i < 4; i++) run.step();
  run.use(venom);
  const state = run.state.actionState;
  assert.deepEqual(state.weaponDebuffs, [{ kind:"poison", count:1, expiresAt:state.elapsedSeconds + 180 }]);
  state.elapsedSeconds += 180;
  run.step();
  assert.equal(run.state.enemy.hp, before - 20000);
  assert.deepEqual(run.state.enemy.debuffs, []);
  const other = trial("100301", ["1300"]);
  other.use("1300", { debuffSettings:{ immune:1 } });
  assert.deepEqual(other.state.enemy.debuffs, []);
  const kill = trial("100301", ["1300"]);
  kill.use("1300");
  kill.state.enemy.hp = 1;
  kill.step();
  assert.equal(kill.state.enemy.hp, 0);
});

test("Hermit save: enemy cleanse removes poison and two stored Focus stacks boost only the first damage cast", () => {
  const run = trial("130201", ["4500"]);
  const key = "class3-hermit:fixed:";
  run.use(key + 2);
  run.use(key + 3);
  run.step();
  run.step();
  run.use(key + 3);
  const save = serializeBattleSession(run.setup, run.state, [], { secondsPerTurn:15, characters:{} }, "downside");
  const restored = restoreBattleSession(save, run.setup, createInitialBattleState(run.setup));
  Object.assign(run.state, restored.state);
  assert.equal(run.state.enemy.debuffs[0].status, "1008");
  const hp = run.state.enemy.hp;
  run.state.enemy.attacks = true;
  run.step(undefined, { debuffSettings:{ clearEnemy:1 } });
  assert.equal(run.state.enemy.hp, hp);
  assert.deepEqual(run.state.enemy.debuffs, []);
  assert.equal(run.use(key + 1).find(e => e.kind === "manual-ability").damage.trace.focusPercent, 220);
  assert.equal(run.use("4500").find(e => e.kind === "manual-ability").damage.trace.focusPercent, undefined);
});

test("Vinland: Falsehood plus 70% Charge Bar Gain grants 70% on cast and at turn end",()=>{
  const r=trial("100401",["270","201631"],20,[jobMain("1040318500"),
    {...jobMain("1040310600",2),level:200,uncapLevel:5,skill3Id:"1726"}],d=>d.protagonist.elementCode="1");
  r.use("270");
  r.state.party[0].charge=0;
  r.use("201631");
  assert.equal(r.state.party[0].charge,70);
  r.state.party[0].charge=100;
  r.step(undefined,{},true);
  assert.equal(r.state.party[0].charge,70);
  r.state.actionState.statBuffs.push({slot:0,frame:"shorted",status:"",amount:1,expiresOnTurn:3});
  r.state.party[0].charge=100;
  r.step(undefined,{},true);
  assert.equal(r.state.party[0].charge,0);
  r.state.party[0].charge=100;
  r.step(undefined,{},true);
  assert.equal(r.state.party[0].charge,70);
  r.state.party[0].charge=0;
  r.step();
  assert.equal(r.state.party[0].charge,0);
  assert.equal(r.state.actionState.weaponCasts.recastCharge,true);
});

test("Vinland refills only the protagonist immediately and at two turn ends, including after charge attacks", () => {
  const sword = {weaponId:"1040016100",slot:1,position:"main",level:150,uncapLevel:4,skillLevel:15};
  const run = trial("100301", ["201631"], 20, [sword]);
  const ally = run.state.party[1].charge;
  run.use("201631");
  assert.equal(run.state.party[0].charge, 100);
  assert.equal(run.state.party[1].charge, ally);
  assert.equal(run.state.actionState.weaponCasts.readyOnTurn["201631"], 11);
  incomingDispel(run.state, run.state.party[0], "downside", () => .5);
  assert.equal(run.state.actionState.statBuffs[0].frame, "vinland");
  applyMallet(run.state, run.state.party[0], 4);
  const save = serializeBattleSession(run.setup, run.state, [], { secondsPerTurn:15, characters:{} }, "downside");
  const restored = restoreBattleSession(save, run.setup, createInitialBattleState(run.setup));
  assert.equal(restored.state.actionState.statBuffs[0].frame, "vinland");
  Object.assign(run.state, restored.state);
  run.state.party[0].charge = 100;
  for (const charge of [100,100,0]) {
    run.step(undefined, {}, true);
    assert.equal(run.state.party[0].charge, charge);
  }
});

test("Splitting Spirit: reproduce the five 2026-12-31 Sage casts and two Berserker openings", () => {
  for (const [maxHp, hp, gauge, left, charge] of [
    [11292,11292,30,5646,97], [11292,5646,51,2823,84], [11292,2823,70,1412,86],
    [11436,11436,0,5718,68], [11641,11641,30,5821,99],
    [17600,17600,30,11766,100], [25123,25123,30,19289,100],
  ]) {
    const run = trial(maxHp > 12000 ? "100301" : "120301", ["7233"]);
    const shield = { amount: 2000, expiresOnTurn: 4 };
    Object.assign(run.state.party[0], { hp, maxHp, charge: gauge, shield });
    const allies = structuredClone(run.state.party.slice(1));
    const events = run.use("7233");
    const actor = run.state.party[0];
    assert.deepEqual([actor.hp, actor.charge, actor.shield], [left, charge, shield]);
    assert.deepEqual(actor.turnSpending, { hpCost: hp - left, charge: 0, damageTaken: 0 });
    assert.deepEqual(run.state.party.slice(1), allies);
    assert.equal(events.filter(e => e.hpCost).length, 1);
    assert.equal(run.state.actionState.weaponCasts.readyOnTurn["7233"], 9);
    assert.throws(() => run.use("7233"), /再使用待ち/);
  }
});

test("Splitting Spirit: cost and gain round independently at the 1%, 70% and 100% thresholds", () => {
  assert.match(splittingSpirit(167,0).issue, /HP不足/);
  assert.deepEqual(splittingSpirit(168,0), { hpCost:84, charge:1 });
  assert.deepEqual(splittingSpirit(11667,30), { hpCost:5833, charge:99 });
  assert.deepEqual(splittingSpirit(11668,30), { hpCost:5834, charge:100 });
  assert.deepEqual(splittingSpirit(16667,0), { hpCost:8333, charge:99 });
  assert.deepEqual(splittingSpirit(16668,0), { hpCost:8334, charge:100 });
  assert.deepEqual(splittingSpirit(25000,99), { hpCost:84, charge:100 });
  assert.deepEqual(splittingSpirit(25000,70), { hpCost:2500, charge:100 });
});

test("Splitting Spirit: fixed and EX slots validate HP and full gauge before starting cooldown, including full auto", () => {
  const fixed = "ex1-kenja:fixed:3";
  assert.throws(() => trial("250201", [], 14).use(fixed), /未対応/);
  for (const [run, id] of [[trial("250201", [], 15), fixed], [trial("120301", ["7233"]), "7233"]]) {
    const main = run.state.party[0];
    const slot = fullAutoOrder([main], run.context).find(s => s.key === "job/7233");
    assert.equal(slot.category, "強化");
    main.charge = 100;
    assert.equal(autoAction(run.state, run.context, slot), undefined);
    assert.throws(() => run.use(id), /上限100%に到達/);
    main.charge = 30;
    main.hp = 1;
    assert.equal(autoAction(run.state, run.context, slot), undefined);
    assert.throws(() => run.use(id), /HP不足/);
    main.hp = 11641;
    assert.equal(autoAction(run.state, run.context, slot).abilityId, id);
    const before = structuredClone(run.state);
    run.use(id);
    const save = serializeBattleSession(run.setup, run.state, [before], { secondsPerTurn:15, characters:{} }, "downside");
    const restored = restoreBattleSession(save, run.setup, createInitialBattleState(run.setup));
    assert.deepEqual([restored.state.party[0].hp, restored.state.party[0].charge], [5821,99]);
    assert.equal(restored.state.party[0].turnSpending.hpCost, 5820);
    assert.equal(restored.state.actionState.weaponCasts.readyOnTurn[id], 9);
    assert.equal(restored.history[0].party[0].hp, 11641);
    assert.equal(autoAction(restored.state, run.context, slot), undefined);
  }
  const burst = trial("100301", ["7233"]);
  const slot = fullAutoOrder([burst.state.party[0]], burst.context).find(s => s.key === "job/7233");
  burst.use("class4-berserker:fixed:1");
  assert.equal(autoAction(burst.state, burst.context, slot), undefined);
});

test("Splitting Spirit: 200% gauge jobs also stop at the skill's 100% limit",()=>{
  for(const job of ["220201","220301","270301"]) {
    const r=trial(job,["7233"]);
    const main=r.state.party[0];
    assert.equal(main.chargeLimit,200);
    const slot=fullAutoOrder([main],r.context).find(s=>s.key==="job/7233");
    for(const gauge of [100,150,200]) {
      main.charge=gauge;
      assert.match(battleAbility(r.state,main,slot.index,r.context).title,/上限100%に到達/);
      assert.equal(autoAction(r.state,r.context,slot),undefined);
      assert.throws(()=>r.use("7233"),/上限100%に到達/);
    }
    main.charge=99;
    const hp=main.hp;
    r.step(autoAction(r.state,r.context,slot));
    assert.deepEqual([r.state.party[0].hp,r.state.party[0].charge],[hp-84,100]);
  }
});

test("Splitting Spirit: Brave Soul reevaluates HP and Fighter Origin does not spend charge", () => {
  const run = trial("100301", ["6184","7233"]);
  Object.assign(run.state.party[0], { hp:25123, maxHp:25123, charge:30 });
  run.use("6184");
  run.use("7233");
  const attack = run.step().events.find(e => e.kind === "normal" && !e.actorPosition);
  const stage = attack.calculation.baseDamage.stages.find(s => s.stage === "normal-weapon-skill");
  assert.ok(Math.abs(stage.totalPercent - 126.778251) < .00001);
  const fighter = trial("100501", ["7233"], 50);
  fighter.state.party[0].charge = 30;
  fighter.use("7233");
  assert.equal(fighter.state.actionState.fighterOrigin.level, 0);
  assert.equal(fighter.state.party[0].turnSpending.charge, 0);
});

test("Brave Soul and Power Raise: 2026-12-31 fire Berserker trials against wind Old Lignoid", () => {
  // One common base per grid. Trample's 100,000 per TA hit is already removed.
  const a = 13473.476, b = 18317.75;
  for (const [base, max, hp, plain, critical] of [
    [a,17600,0,[13070,13016,13716,12895,13770,13029,13016,13568,13245,13582,13205,12895,14094,13676,12868,12868,13285,12989],
      [19625,20595,20372,19705,20595,20413]],
    [a,17600,17600,[29441,28942,29236],[]],
    [a,17600,15100,[27516,27989,27153,27655,27488,26596,27989,27766],[]],
    [a,17600,11766,[24759,24733],[38417,37138,37758,40356,40317,38030]],
    [b,25123,0,[17769,18886,18740,17439,17970,18300,19069,19014,18410,18282,18849,18153,18593,17531,17604,18098,18630,18648,19234,18227,18428,18996,17586],
      [27285,26735]],
    [b,25123,25123,[40966,42165,43708,43279],[63248,65947,66462,62027,65562,67297,64790]],
    [b,25123,19289,[37296,40537,40381,40068,40264],[]],
  ]) {
    const bonus = hp ? braveSoulPercent(max, hp * 100 / max) : 0;
    checkTrialNormals(base * (112 + bonus) / 112, plain);
    checkTrialNormals(base * (112 + bonus) / 112 * 1.5, critical);
  }
  assert.equal(braveSoulPercent(20000,100), 150);
  assert.equal(braveSoulPercent(25123,100), 150);
  assert.ok(braveSoulPercent(19999,100) < 150);
});

test("Brave Soul reads current HP each action and stacks with Rage for the protagonist only", () => {
  const run = trial("100301", ["6184","462","15"]);
  const main = run.state.party[0];
  main.hp = main.maxHp = 17600;
  run.use("6184");
  run.use("462");
  run.use("15");
  assert.throws(() => run.use("6184"), /再使用待ち/);
  assert.deepEqual(["6184","462"].map(id => run.state.actionState.weaponCasts.readyOnTurn[id]), [8,8]);
  assert.deepEqual(run.state.actionState.statBuffs.filter(b => ["1240","1279"].includes(b.status))
    .map(b => [b.slot,b.expiresOnTurn]), [[0,4],[0,4]]);
  const stage = e => e.calculation.baseDamage.stages.find(s => s.stage === "normal-weapon-skill").totalPercent;
  for (const [hp, bonus] of [[17600,132],[15100,119.5],[11766,102.83],[11766,0]]) {
    run.state.party[0].hp = hp;
    const attacks = run.step().events.filter(e => e.kind === "normal");
    const rage = bonus ? 30 : 0;
    assert.ok(Math.abs(stage(attacks[0]) - rage - bonus) < .00001, String(stage(attacks[0])));
    assert.equal(stage(attacks[1]), rage);
  }
});

test("Power Raise rolls once per normal action, respects elements, expiry, and damage ability casts", () => {
  const sword = {weaponId:"1040017200",slot:1,position:"main",level:150,uncapLevel:4,skillLevel:15};
  const run = trial("100301", ["462","1000","51"], 20, [sword]);
  run.setup.request.enemy.elementCode = "4";
  assert.deepEqual(run.order, [0,1,3,2]);
  run.use("462");
  run.use("51");
  const cast = run.step("1000", {}, false, "upside").events.find(e => e.kind === "manual-ability");
  assert.equal(cast.damage.criticalDamageBonusPercent, 50);
  for (const [mode, roll, expected] of [["normal",.499,50],["normal",.5,0],["upside",1,50],["upside",0,0]]) {
    const attacks = run.step(undefined, {}, false, mode, () => roll).events.filter(e => e.kind === "normal");
    const support = e => e.calculation.protagonistNormalAttackSupport.criticalDamageBonusPercent;
    assert.equal(support(attacks[0]), expected);
    assert.equal(support(attacks[1]), 0);
    if (expected) assert.ok(attacks[0].calculation.guaranteedCriticalBodyDamageDistribution);
  }
  for (const [element, expected] of [["3",0],["7",50]]) {
    const other = trial("100301", ["462"], 20, [sword]);
    other.setup.request.enemy.elementCode = element;
    other.use("462");
    const attack = other.step(undefined, {}, false, "upside").events.find(e => e.kind === "normal");
    assert.equal(attack.calculation.protagonistNormalAttackSupport.criticalDamageBonusPercent, expected);
  }
});

// The attack base and account bonuses are calibrated separately from the ability profile.
function trialStages(trace, base, capPercent, bonus) {
  return { ...trace, commonPreAbilityDamage: base / 1.068, effectiveMultiplier: trace.intrinsicMultiplier + bonus,
    capPercent, amplificationPercent: 3.8, supplementalDamage: 0, enemyDamageTakenAmplificationPercent: 0 };
}

test("Hermit: 15 wind Lignoid observations cover all four attenuation bands across three skills", () => {
  const key = "class3-hermit:fixed:";
  const bands = [new Set(), new Set(), new Set()];
  // Each row has one HP-specific normal base. Casts give skill, Focus casts, roll index
  // of the intrinsic multiplier, ordinary roll in thousandths, observed hit, gauge.
  for (const [base, cap, normals, casts] of [
    [55088.74,22,[57128,57623,56742,56907,53987],[[4,1,0,1028,466892]]],
    [49194,22,[48801,49736,47178,49293,50080,47768],[[1,2,80,1050,533812],[2,3,82,1044,506331]]],
    [44422,22,[45977],[[4,3,0,978,526658]]],
    [98299.55,27,[97022,95351,96039,102330,95253,100069],
      [[1,0,19,980,482059],[2,0,94,997,352432],[4,1,0,980,554336]]],
    [83897.2,27,[87254],[[4,2,0,1024,557082]]],
    [65670.6 * 1.1,27,[69565],[[2,2,3,1000,475247],[1,0,61,983,416961]]],
    [172730.3,28,[165822,174285,171522,175494,166858],
      [[1,0,7,1017,559218],[2,1,15,1038,559250],[4,0,0,1034,540089,98]]],
    [154490.55,28,[147848,151401,152174],[[1,0,32,1033,558961],[4,0,0,994,549355]]],
  ]) {
    checkTrialNormals(base, normals);
    for (const [slot, count, index, roll, observed, gauge = 100] of casts) {
      const run = trial("130201", ["4500"]);
      for (let i = 0; i < count; i++) {
        run.use(key + 3);
        run.step();
        if (i + 1 < count) run.step();
      }
      run.state.party[0].charge = gauge;
      const result = run.step(slot === 4 ? "4500" : key + slot, {}, false, "normal", () => (index + .5) / 101);
      const trace = result.events.find(e => e.kind === "manual-ability").damage.trace;
      const stages = trialStages(trace, base, cap, .36 + trace.damageContributions.jobLevel / 100);
      stages.effectiveMultiplier += trace.intrinsicMultiplier * (trace.focusPercent ?? 0) / 100;
      assert.equal(skillHit(stages, roll / 1000, 0), observed);
      const raw = stages.commonPreAbilityDamage * stages.effectiveMultiplier * roll / 1000 / (1 + cap / 100);
      bands[slot === 4 ? 2 : slot - 1].add(stages.attenuation.lines.filter(l => raw > l.threshold).length);
    }
  }
  assert.deepEqual(bands, [new Set([1,4]), new Set([0,1,2,4]), new Set([1,2,3,4])]);
});

test("Wizard and Sorcerer: Aether Blast works without a weapon and shares Sorcerer's measured bands", () => {
  checkTrialNormals(172730.3, [177567,175840,180676,177395,169276,173940,178085,166167,171694]);
  for (const [job, key, bonus] of [["130001","class1-wizard",30],["130101","class2-sorcerer",35]]) {
    for (const [step, roll, observed] of [[12,1049,468441],[29,1026,481289]]) {
      const run = trial(job);
      const result = run.step(key + ":fixed:1", {}, false, "normal", () => (step + .5) / 101);
      const trace = result.events.find(e => e.kind === "manual-ability").damage.trace;
      assert.equal(trace.damageContributions.jobLevel, bonus);
      assert.equal(trace.intrinsicMultiplier, (200 + step) / 100);
      if (job === "130101") assert.equal(skillHit(trialStages(trace,172730.3,28,.71),roll/1000,0), observed);
    }
  }
  const run = trial("130101", ["4500"]);
  run.state.party[0].charge = 100;
  const trace = run.use("4500").find(e => e.kind === "manual-ability").damage.trace;
  for (const [base,cap,roll,hit] of [[172730.3,28,1040,558282],[16722.71,17,1009,77241]])
    assert.equal(skillHit(trialStages(trace,base,cap,.71),roll/1000,0),hit);
});

test("Fixed-element job spells use their own affinity in both fixed and free slots", () => {
  for (const [job, fixed, ex, level, enemy] of [
    ["130001","class1-wizard:fixed:2","4010",10,"4"],
    ["130101","class2-sorcerer:fixed:2","4020",5,"1"],
    ["120101","class2-cleric:fixed:3","4000",15,"6"],
  ]) {
    assert.throws(() => trial(job, [], level - 1).use(fixed), /未対応/);
    for (const [run, id] of [[trial(job, [], level),fixed],[trial("100301",[ex]),ex]]) {
      run.setup.request.enemy.elementCode = enemy;
      const hit = run.use(id).find(e => e.kind === "manual-ability");
      assert.equal(hit.damage.trace.advantageous,true, id);
      assert.equal(run.state.actionState.weaponCasts.readyOnTurn[id],6);
    }
  }
});

test("Blind: fixed and free versions share status 1032, immunity, expiry and normal misses", () => {
  const key = "class2-sorcerer:fixed:3";
  assert.throws(() => trial("130101",[],14).use(key), /未対応/);
  const run = trial("130101");
  assert.deepEqual(run.order, [2,0,1]);
  run.use(key);
  assert.deepEqual(run.state.enemy.debuffs.map(d => d.status), ["1032"]);
  const state = run.state.actionState;
  assert.deepEqual(state.weaponDebuffs, [{kind:"blind",count:1,expiresAt:state.elapsedSeconds + 180}]);
  run.state.enemy.attacks = true;
  const req = buildBattleTurnRequest(run.setup,run.state,"upside",{secondsPerTurn:15,characters:{}},undefined,false);
  const generated = calculateBattleTurn(req, () => .5);
  const next = applyGeneratedTurn(run.state, generated, [], {enemyAttack:{damage:100,note:"通常攻撃"}});
  assert.ok(next.events.some(e => e.note?.includes("暗闇・通常攻撃ミス")));
  state.elapsedSeconds += 180;
  run.step();
  assert.deepEqual(run.state.enemy.debuffs, []);
  const other = trial("100301", ["1410"]);
  other.use("1410", {debuffSettings:{immune:1}});
  assert.deepEqual(other.state.enemy.debuffs, []);
});

test("Warlock: Quick Cast starts at ML20 and only III+ at ML30 grants a crest to each living ally", () => {
  const id = "class4-warlock:fixed:1";
  for (const [masterLevel,proof,cd,bonus,cap] of [[1,0,5,44,30],[19,0,5,52,42],[20,0,4,52,42],[30,6,4,68,55]]) {
    const run = trial("130301",["160","1300"]);
    Object.assign(run.context.deck.protagonist,{masterLevel,perfectionProofLevel:proof,elementCode:"1"});
    const hit = run.use(id).find(e => e.kind === "manual-ability");
    assert.equal(hit.name,masterLevel === 30 ? "エーテルブラストIII＋" : "エーテルブラストIII");
    const tr = hit.damage.trace;
    assert.equal(tr.intrinsicMultiplier,masterLevel === 30 ? 6 : 4);
    assert.equal(tr.damageContributions.jobLevel,bonus);
    assert.equal(tr.capContributions.jobLevelCap,cap);
    const ready = () => run.state.actionState.weaponCasts.readyOnTurn;
    assert.equal(ready()[id],cd + 1);
    if (masterLevel < 30) assert.equal(run.state.actionState.allyBuffs?.[0]?.["65271"],undefined);
    else {
      const base = 7926.11;
      checkTrialNormals(base, [7839,8220,7958,7982,8180,8164,7990,8149,7736,7919,8299,7768]);
      checkTrialNormals(base * 1.088 / 1.118 * (6 + .46 + bonus/100),[53092,52706,53367]);
      for (let count = 1; count <= 3; count++) {
        if (count > 1) {
          for (let i = 0; i < 3; i++) run.step();
          assert.throws(() => run.use(id), /再使用待ち/);
          run.step();
          run.use(id);
        }
        for (const i of [0,1,2,3]) assert.equal(run.state.actionState.allyBuffs[i]["65271"].count,count);
      }
    }
    const turn = run.state.turn;
    run.use("160");
    assert.equal(ready()["160"],turn + 2);
    const venom = run.use("1300").find(e => e.kind === "manual-ability");
    assert.equal(venom.damage.trace.focusPercent,110);
    assert.equal(ready()["1300"],turn + cd);
    const blind = trial("130301",["1410","1500"]);
    blind.context.deck.protagonist.masterLevel = masterLevel;
    blind.setup.request.enemy.name = "ユーズド・木人";
    blind.use("1410");
    assert.equal(blind.state.actionState.weaponCasts.readyOnTurn["1410"],6);
    blind.step();
    assert.equal(blind.state.actionState.enemyCt.current,1);
    blind.use(id);
    assert.equal(blind.state.actionState.enemyCt.current,1);
  }
});

test("Ogre: charge boost applies before Fighting Spirit, lasts three turns and shortens only its own cooldown", () => {
  for (const [job,boost,attack,cd,gain] of [
    ["160201","class3-ogre:fixed:3","class3-ogre:fixed:2",6,40],
    ["160301","270","4100",6,40],["100301","270","4100",8,34],
  ]) {
    const run = trial(job,job === "160201" ? [] : ["270","4100"]);
    run.state.party[0].charge = 30;
    run.use(boost);
    const hit = run.use(attack).find(e => e.kind === "manual-ability");
    assert.equal(hit.damage.trace.intrinsicMultiplier,2);
    assert.equal(run.state.party[0].charge,30 + gain);
    assert.equal(run.state.actionState.weaponCasts.readyOnTurn[boost],1 + cd);
    assert.equal(run.state.actionState.weaponCasts.readyOnTurn[attack],6);
    for (let i = 0; i < 3; i++) {
      assert.ok(run.state.actionState.statBuffs.some(b => b.status === "1074" && b.expiresOnTurn === 4));
      run.state.party[0].charge = 0;
      run.step();
      assert.ok(run.state.party[0].charge >= gain / 2);
    }
    run.state.party[0].charge = 0;
    run.step();
    assert.ok(!run.state.actionState.statBuffs.some(b => b.status === "1074"));
  }
});

test("Self buffs: Rampage, Deadly Aim and Taking Chances respect training and target only the protagonist", () => {
  for (const [job,id,ta,cd] of [["100201","class3-weapon-master:fixed:2",10,6],["140201","class3-hawkeye:fixed:3",40,10],
    ["140301","190",40,10],["100301","190",25,12],["100301","50",10,6]]) {
    const run = trial(job,id.includes(":") ? [] : [id]);
    run.use(id);
    const state = run.state.actionState;
    assert.equal(multiattackBuffs(state,0,1).ta,ta);
    assert.equal(multiattackBuffs(state,0,1).da,ta === 10 ? 20 : 0);
    assert.equal(multiattackBuffs(state,1,1).ta,0);
    assert.equal(multiattackBuffs(state,0,ta === 10 ? 4 : 5).ta,0);
    assert.equal(state.weaponCasts.readyOnTurn[id],cd+1);
  }
  const run = trial("160001");
  run.use("class1-grappler:fixed:2");
  assert.equal(applyStats(run.state.actionState,0,5).normalBuffPercent,40);
  assert.equal(applyStats(run.state.actionState,0,5).defensePenaltyPercent,30);
  assert.equal(applyStats(run.state.actionState,0,6),undefined);
});

test("Archer line: Rain II debuffs after its hit, first and stronger rains do not add a second attack frame", () => {
  const run = trial("170101", ["4122"]);
  const key = "class2-marksman:fixed:";
  const damage = ev => ev.find(e => e.kind === "manual-ability").damage.trace;
  const roll = (id, n) => damage(run.step(id,{},false,"normal",() => (n+.5)/101).events);
  const down = () => enemyAttackDown(resolveEnemyDebuffs(run.state.actionState,1,0));
  const rain = roll(key+2,52);
  assert.equal(down(),10);
  const hard = damage(run.use(key+3));
  assert.equal(hard.intrinsicMultiplier,3);
  assert.ok(Math.abs(hard.commonPreAbilityDamage / rain.commonPreAbilityDamage - 1.05) < 1e-6);
  const base = 7153.9;
  checkTrialNormals(base,[7233,7390,7276]);
  checkTrialNormals(base * 1.05,[7490,7798,7520,7257,7234,7475,7647]);
  checkTrialNormals(base * 1.318/1.348 * (rain.intrinsicMultiplier+.46),[20824]);
  checkTrialNormals(base * 1.05 * 1.318/1.348 * (rain.intrinsicMultiplier+.46),[22040]);
  run.step("4122",{},false,"upside");
  assert.equal(down(),25);
  assert.deepEqual(run.state.actionState.weaponDebuffs.map(e=>e.kind),["rainAttack"]);
  const reverse = trial("170101",["4122"]);
  reverse.step("4122",{},false,"upside");
  reverse.step(key+2,{},false,"upside");
  assert.deepEqual(reverse.state.actionState.weaponDebuffs.map(e=>e.kind),["rainAttack"]);
  const bare = trial("170001",["2070"]);
  assert.equal(damage(bare.use("class1-ranger:fixed:2")).intrinsicMultiplier,1.5);
  assert.equal(damage(bare.use("2070")).intrinsicMultiplier,1);
  const side = trial("170201",["1600"]);
  side.step("1600",{},false,"upside");
  const bull = "class3-sidewinder:fixed:3";
  assert.equal(damage(side.use(bull)).intrinsicMultiplier,5);
  assert.equal(side.state.actionState.weaponCasts.readyOnTurn[bull],7);
});

test("Lightweight blocks the enemy normal and its debuff only during the turn of use", () => {
  for (const [job,slug] of [["170001","class1-ranger"],["170101","class2-marksman"],["170201","class3-sidewinder"]]) {
    const run = trial(job);
    run.use(slug+":fixed:1");
    run.state.enemy.attacks = true;
    const req = buildBattleTurnRequest(run.setup,run.state,"downside",{secondsPerTurn:15,characters:{}},undefined,false);
    const generated = calculateBattleTurn(req, () => .5);
    const next = applyGeneratedTurn(run.state, generated, [], {enemyAttack:{damage:100,note:"通常攻撃"}});
    assert.ok(next.events.some(e => e.note?.includes("ライトウェイト・完全回避")));
    assert.equal(next.party[0].hp,run.state.party[0].hp);
    assert.equal(applyStats(next.actionState,0,2),undefined);
  }
});

function jobMain(weaponId, slot = 1) {
  const {level,uncapLevel} = weapons.find(w => w.weaponId === weaponId).selectionDefaults;
  return {weaponId,level,uncapLevel,slot,position:slot === 1 ? "main" : "grid",skillLevel:1};
}

test("Robin Hood: two trial shots on turns 1 and 6, two distinct draws, one arrow per use", () => {
  const id = "class4-robin-hood:fixed:1";
  const run = trial("440301",[],20,[jobMain("1040708700")]);
  Object.assign(run.context.deck.protagonist,{masterLevel:30,elementCode:"2"});
  // 2026-12-31 Set B 6-6: 5 hits plus a separate hit. The RNG values select the observed effects only.
  for (const [turn,draws,expected] of [
    [1,[.45,0],["arrowBlind","arrowDA","arrowTA"]],
    [6,[0,.54],["arrowDA","arrowTA","arrowCharm"]],
  ]) {
    while (run.state.turn < turn) run.step();
    const result = run.step(id,{},false,"normal",()=>draws.shift() ?? .5);
    const damage = result.events.filter(e=>e.damage);
    assert.deepEqual(damage.map(e=>e.hitCount),[5,1]);
    assert.equal(damage[1].name,"フォックストロット");
    assert.deepEqual(damage.map(e=>e.damage.trace.intrinsicMultiplier),[1,2]);
    assert.equal(result.endState.weaponCasts.arrows,turn===1 ? 2 : 1);
    assert.equal(result.endState.weaponCasts.readyOnTurn[id],turn+5);
    assert.deepEqual(result.endState.weaponDebuffs.map(e=>e.kind),expected);
    assert.ok(result.endState.weaponDebuffs.every(e=>e.expiresOnTurn===turn+3));
    assert.equal(multiattackBuffs(result.endState,0,turn).ta,turn===1 ? 4 : 8);
  }
  run.state.party[0].charge=100;
  run.step(undefined,{},true);
  assert.equal(run.state.actionState.weaponCasts.arrows,3);
  const plain=trial("440301");
  plain.use(id);
  assert.equal(plain.state.actionState.weaponDebuffs.length,2);
});

test("Robin Hood: opening and replenished arrows count as the same single buff", () => {
  const r = trial("440301");
  const buffs = () => countActiveBuffs(r.state.actionState ?? {}, r.state.party[0], r.state.turn);
  assert.equal(buffs(),1);
  r.step();
  const casts = r.state.actionState.weaponCasts;
  assert.equal(casts.arrows,3);
  assert.equal(buffs(),1);
  casts.arrows=0;
  assert.equal(buffs(),0);
  casts.arrows=2;
  assert.equal(buffs(),1);
});

test("Robin Hood: Scattershot stacks with other gauge modifiers and never cancels Shorted",()=>{
  const r=trial("440301",["202801","270","201001"],20,[jobMain("1040708700")],d=>d.protagonist.elementCode="2");
  r.use({kind:"weapon-ability",abilityId:"202801",command:"拡散"});
  r.use("270");
  r.state.party[0].charge=0;
  r.use("201001");
  assert.equal(r.state.party[0].charge,35);
  r.step();
  assert.equal(r.state.party[0].charge,35+7+9+11);
  r.state.actionState.statBuffs.push({slot:0,frame:"shorted",amount:1,status:"",expiresOnTurn:3});
  r.state.party[0].charge=0;
  r.step();
  assert.equal(r.state.party[0].charge,0);
});

test("Robin Hood: Scattershot suppresses Fox Return's boost but not Acrobatic Volley's fixed charge", () => {
  for (const [id,expected] of [["200981",20],["201001",0]]) {
    const r = trial("440301",["202801",id]);
    r.state.party[0].charge = 0;
    const settings = {weaponSkillState:{enemyCtMax:2,enemyCt:1}};
    r.use({kind:"weapon-ability",abilityId:"202801",command:"拡散"},settings);
    r.step(id,settings,false,"upside");
    assert.equal(r.state.party[0].charge,expected,id);
    if (id === "201001") assert.equal(r.state.actionState.weaponCasts.readyOnTurn["202801"],undefined);
  }
});

test("Robin Hood: blue skills drain and stack, Return resets only other buttons", () => {
  const run=trial("440301",["200981","201001","1600"]);
  run.setup.request.enemy.name="ユーズド・木人";
  run.step();
  run.state.party[0].charge=0;
  const volley=run.step("200981",{},false,"upside");
  assert.deepEqual(volley.events.filter(e=>e.damage).map(e=>e.hitCount),[7,1]);
  assert.equal(volley.endState.enemyCt.current,0);
  assert.equal(run.state.party[0].charge,20);
  run.step("1600",{},false,"upside");
  assert.equal(enemyAttackDown(resolveEnemyDebuffs(run.state.actionState,2,0)),45);
  const fog=trial("440301",["200991"]);
  fog.step("200991",{},false,"upside");
  const enemy=resolveEnemyDebuffs(fog.state.actionState,1,0);
  assert.equal(applySharedEnemyDebuffs({},enemy).enemySupplementalDamage,15000);
  run.use("201001");
  assert.equal(run.state.party[0].charge,70);
  assert.deepEqual(run.state.actionState.weaponCasts.readyOnTurn,{"201001":11});
  assert.equal(run.state.actionState.weaponCasts.arrows,1);
  run.use("200981");
  assert.equal(run.state.party[0].charge,70);
  assert.equal(run.use("class4-robin-hood:fixed:1").filter(e=>e.damage).length,1);
});

test("Apsaras: count spears and axes together, second cast gains the first stack", () => {
  const id="class4-apsaras:fixed:1";
  for (const n of [0,1,2,3,4,5]) {
    const run=trial("190301",[],20,Array.from({length:n},(_,i)=>jobMain(i?"1040315100":"1040217400",i+1)));
    run.context.deck.protagonist.masterLevel=30;
    run.state.party[0].charge=0;
    const result=run.step(id);
    const damage=result.events.filter(e=>e.damage);
    assert.deepEqual(damage.map(e=>e.hitCount),n>=3 ? [3,3] : [3]);
    assert.equal(result.endState.weaponCasts.readyOnTurn[id],7);
    // Rhomphaia reduces each 20% gain by 35%.
    assert.equal(run.state.party[0].charge,n>=3 ? 26 : n===2 ? 13 : 0);
    if (n>=3) assert.equal(damage[1].damage.trace.damageContributions.abilityBuff,10);
    if (n>=4) assert.equal(damage[1].damage.trace.capContributions.jobAbilityBuffCap,5);
    if (n===5) assert.equal(applyStats(result.endState,0,1).damageCapPercent,10);
  }
});

test("Samurai and Ninja: main-hand conditions, cost, hit removal and miss rolls", () => {
  const katana=jobMain("1040908800");
  const run=trial("220201",[],20,[katana]);
  run.context.deck.protagonist.elementCode="1";
  run.state.enemy.attacks=true;
  run.use("ex1-samurai:fixed:1");
  run.state.party[0].charge=30;
  run.use("ex1-samurai:fixed:3");
  assert.equal(run.state.party[0].charge,0);
  for (let i=0;i<2;i++) {
    const g=calculateBattleTurn(buildBattleTurnRequest(run.setup,run.state,"downside",{secondsPerTurn:15,characters:{}},undefined,false));
    assert.ok(g.events.find(e=>e.kind==="normal"&&e.actorPosition===0).attackCount>=2);
    const next=applyGeneratedTurn(run.state,g,[],{enemyAttack:{damage:100}});
    assert.equal(next.actionState.statBuffs.some(b=>b.frame==="samurai"),i===0);
    Object.assign(run.state,next);
  }
  const bow=trial("220201",[],20,[jobMain("1040708700")]);
  bow.context.deck.protagonist.elementCode="2";
  bow.state.party[0].charge=30;
  bow.use("ex1-samurai:fixed:1");
  bow.use("ex1-samurai:fixed:3");
  assert.equal(multiattackBuffs(bow.state.actionState,0,1).single,true);
  assert.equal(bow.step(undefined,{},false,"upside").events.find(e=>e.kind==="normal").attackCount,1);
  const ninja=trial("210201",[],20,[katana]);
  ninja.context.deck.protagonist.elementCode="1";
  ninja.use("ex1-ninja:fixed:3");
  assert.ok(ninja.step().events.find(e=>e.kind==="normal").misses.every(Boolean));
  const fist=trial("160301",["7070","7100"],20,[jobMain("1040612700")]);
  fist.context.deck.protagonist.elementCode="1";
  fist.use("7070");
  assert.equal(applyStats(fist.state.actionState,0,1).normalBuffPercent,50);
  fist.use("7100");
  assert.equal(applyStats(fist.state.actionState,0,1).normalBuffPercent,60);
});

test("Vanish: target a living ally manually, change weights for three turns", () => {
  for (const [job,id] of [["260201","ex1-assassin:fixed:2"],["100301","7242"]]) {
    const run=trial(job,id==="7242"?[id]:[]);
    assert.throws(()=>run.use(id),/バニッシュ/);
    const g=calculateBattleTurn(buildBattleTurnRequest(run.setup,run.state,"downside",{secondsPerTurn:15,characters:{}},
      {kind:"weapon-ability",abilityId:id,characterSlot:2},false));
    Object.assign(run.state,applyGeneratedTurn(run.state,g,g.events));
    const probabilities=run.step().incomingAttack.probabilities;
    assert.ok(probabilities[0].percent<probabilities[1].percent);
    assert.equal(probabilities[2].percent,4*probabilities[1].percent);
    assert.equal(applyStats(g.endState,2,4),undefined);
  }
});

test("Shared EMP: Haze poison priority, Force Snatch, Shield Wire, Mic Performance", () => {
  const w=trial("130301",["1422","1300"]);
  w.step("1422",{},false,"upside");
  w.use("1300");
  assert.equal(w.state.actionState.weaponDebuffs.some(b=>b.kind==="poison"),false);
  w.step();
  assert.equal(w.state.events.find(e=>e.actor==="毒").amount,9999);
  const f=trial("140301",["5070"]);
  assert.ok(f.use("5070").some(e=>e.effect==="dispel"));
  assert.equal(f.step().events.find(e=>e.kind==="normal").attackCount,3);
  const s=trial("110301",["4594"]);
  s.setup.request.enemy.name="ユーズド・木人";
  s.step();
  s.use("4594");
  assert.equal(s.state.actionState.enemyCt.current,0);
  assert.equal(applyStats(s.state.actionState,0,2).defensePenaltyPercent,35);
  const m=trial("160301",["987"]);
  m.use("987");
  for(let i=1;i<=4;i++) {
    m.step();
    assert.equal(m.state.events.filter(e=>e.actor==="高揚").length,Math.min(i,3)*4);
  }
});

test("Relic Buster and Hound Dog: ML30 and HP branches", () => {
  for (const ml of [20,30]) {
    const r=trial("450301");
    r.context.deck.protagonist.masterLevel=ml;
    r.state.party[0].hp=1;
    r.use("class4-relic-buster:fixed:1");
    assert.equal(r.state.actionState.weaponCasts.cells,5);
    assert.ok(r.state.party[0].hp>1);
    assert.equal(!!r.state.actionState.statBuffs?.some(b=>b.frame==="jammed"),ml===30);
    r.step();
    assert.equal(r.state.actionState.weaponCasts.cells,4);
    const h=trial("170301");
    h.context.deck.protagonist.masterLevel=ml;
    const event=h.use("class4-hound-dog:fixed:1").find(e=>e.damage);
    assert.equal(event.damage.trace.intrinsicMultiplier,ml===30 ? 10 : 8);
    assert.equal(applyStats(h.state.actionState,0,1).normalBuffPercent,100);
    assert.equal(applyStats(h.state.actionState,0,2),undefined);
  }
});

function enemyTurn(run, settings = {}, damage = 100, plain = false) {
  run.state.enemy.attacks = true;
  const request = buildBattleTurnRequest(run.setup,run.state,"downside",{secondsPerTurn:15,characters:{},...settings},undefined,false);
  const result = calculateBattleTurn(request);
  return applyGeneratedTurn(run.state,result,[],{enemyAttack:{damage,plain}});
}

test("Relic Buster: shields, charges and one-use CA boosts depend on cells before consumption", () => {
  for (const cells of [0, 5]) {
    const run = trial("450301",["201071","201081"],20,[jobMain("1040016100")]);
    run.context.deck.protagonist.elementCode = "1";
    run.state.party[0].charge = 0;
    if (cells) run.use("class4-relic-buster:fixed:1");
    run.use("201071");
    assert.ok(run.state.party.every(m => m.shield?.amount === 2000 + cells * 500 && m.veil));
    run.use("201081");
    assert.equal(run.state.party[0].charge,25 + cells * 15);
    assert.equal(run.state.actionState.weaponCasts.cells,0);
    const effects = applyStats(run.state.actionState,1,1);
    assert.equal(effects.jobChargePercent,25 + cells * 5);
    assert.equal(effects.jobChargeCapPercent,5 + cells * 3);
    run.state.party[0].charge = 100;
    run.state.party[1].charge = 0;
    run.step(undefined,{},true);
    assert.equal(applyStats(run.state.actionState,0,2)?.jobChargePercent,undefined);
    assert.equal(applyStats(run.state.actionState,1,2).jobChargePercent,25 + cells * 5);
  }
});

test("Relic Buster: gun follow-up, sword TA and hit immunity each cost cells only when active", () => {
  for (const [id,gun] of [["1040016100",false],["1040502500",true]]) {
    const run = trial("450301",[],20,[jobMain(id)]);
    run.context.deck.protagonist.elementCode = "1";
    run.use("class4-relic-buster:fixed:1");
    assert.equal(multiattackBuffs(run.state.actionState,0,1).ta,gun ? 0 : 100);
    const next = enemyTurn(run);
    assert.equal(next.party[0].hp,run.state.party[0].hp);
    assert.equal(next.actionState.weaponCasts.cells,3);
    const g = run.step();
    assert.equal(g.events.filter(e => e.abilityId === "machine").length,gun ? 1 : 0);
    if (!gun) assert.equal(g.events.find(e=>e.kind==="normal").attackCount,3);
    run.state.actionState.weaponCasts.cells = 2;
    const last = enemyTurn(run);
    assert.equal(last.actionState.weaponCasts.cells,1);
    assert.equal(last.party[0].hp,run.state.party[0].hp-100);
  }
});

test("Cavalier: gun immunities persist, spear blocks and grants party pursuit", () => {
  for (const ml of [20,30]) {
    const gun = trial("420301",[],20,[jobMain("1040502500")]);
    Object.assign(gun.context.deck.protagonist,{elementCode:"1",masterLevel:ml});
    gun.use("class4-cavalier:fixed:1");
    const first = enemyTurn(gun);
    assert.equal(first.party[0].hp,gun.state.party[0].hp);
    Object.assign(gun.state,first);
    assert.equal(enemyTurn(gun).party[0].hp,first.party[0].hp-(ml===30 ? 0 : 100));
  }
  const spear = trial("420301",[],20,[jobMain("1040217400")]);
  spear.context.deck.protagonist.masterLevel = 30;
  spear.use("class4-cavalier:fixed:1");
  assert.equal(applyStats(spear.state.actionState,1,1).abilityNormalPursuitPercent,15);
  assert.equal(enemyTurn(spear).party[0].hp,spear.state.party[0].hp-70);
});

test("Viking: Norden Harr counts its axe echo only on the first normal attack", () => {
  for (const charge of [false,true]) {
    const r = trial("100401",[],20,[jobMain("1040016100"),jobMain("1040300500",2)],d => {
      d.protagonist.elementCode = "1";
      d.characters = [];
      d.summons = [{position:"grid",slot:2,summonId:"2040321000",level:200,uncapLevel:5}];
    });
    r.use("class5-viking:fixed:1");
    r.use({kind:"summon",slot:"deck:grid:2"});
    r.state.party[0].charge = 100;
    const attacks = r.step(undefined,{},charge).events.filter(e=>e.kind==="normal");
    assert.equal(attacks.length, charge ? 1 : 2);
    assert.deepEqual(attacks.map(e=>e.pursuitHitCount), attacks.map((e,i)=>i ? 0 : e.bodyHitCount));
    assert.deepEqual(attacks.map(e=>e.calculation.abilityPursuitDamage?.effectivePursuitPercentage),
      charge ? [30] : [30,undefined]);
  }
});

test("Viking and Chaser: party effects and weapon-specific first normal attack", () => {
  for (const [id,elementCode] of [["1040016100","1"],["1040315100","6"]]) {
    const run = trial("100401",[],20,[jobMain(id)]);
    run.context.deck.protagonist.elementCode = elementCode;
    run.use("class5-viking:fixed:1");
    assert.equal(applyStats(run.state.actionState,1,1).jobNormalAmpPercent,20);
    assert.equal(applyStats(run.state.actionState,0,1).abilityNormalPursuitPercent,elementCode==="1" ? undefined : 30);
    const g = run.step();
    if (elementCode==="1") assert.equal(g.events.find(e=>e.kind==="normal").attackCount,3);
    assert.equal(applyStats(run.state.actionState,0,2).abilityNormalPursuitPercent,undefined);
  }
  const warlock = trial("130301",["467"]);
  warlock.use("467");
  assert.equal(applyStats(warlock.state.actionState,1,3).abilityNormalPursuitPercent,20);
  assert.equal(applyStats(warlock.state.actionState,1,4),undefined);
});

test("Hound Dog: Chaff requires an actual dodge, then ML30 drains CT and dispels", () => {
  for (const ml of [20,30]) {
    const h = trial("170301");
    h.context.deck.protagonist.masterLevel = ml;
    h.setup.request.enemy.name = "ユーズド・木人";
    h.state.enemy.buffs = [{name:"test"}];
    h.use("class4-hound-dog:fixed:1");
    const after = enemyTurn(h);
    assert.equal(after.party[0].hp,h.state.party[0].hp);
    assert.equal(after.events.filter(e=>e.kind==="automatic-ability" && e.note.includes("チャフリリース")).length,1);
    assert.equal(after.enemy.buffs.length,ml===30 ? 0 : 1);
    assert.equal(after.actionState.enemyCt.current,ml===30 ? 0 : 1);
    assert.ok(after.actionState.weaponDebuffs.some(b=>b.kind==="blind"));
    h.state.enemy.attacks = false;
    h.step();
    assert.ok(!h.state.actionState.weaponDebuffs?.length);
  }
});

test("Robin Hood: Bandit Arrow follows only the protagonist's dodge and does not spend a Fleetfox Arrow", () => {
  for (const [ml, target, count] of [[19,"0",0],[20,"0",5],[30,"1",0]]) {
    const run = trial("440301");
    run.context.deck.protagonist.masterLevel = ml;
    run.use("class4-robin-hood:fixed:1");
    const next = enemyTurn(run,{reactionSettings:{target,dodge:{0:100,1:100}}});
    assert.equal(next.events.filter(e=>e.note?.includes("バンディットアロー")).length,count);
    assert.equal(next.actionState.weaponCasts.arrows,2);
  }
});

test("Relic Buster: weapon exceptions apply only in the main hand", () => {
  for (const [id,shield,remaining] of [["1040021100",4500,0],["1040513800",2000,5]]) {
    const run = trial("450301",["201071","201081"],20,[jobMain(id)]);
    run.context.deck.protagonist.elementCode = weapons.find(w=>w.weaponId===id).elementCode;
    run.use("201071");
    assert.equal(run.state.party[0].shield.amount,shield);
    run.use("class4-relic-buster:fixed:1");
    run.use("201081");
    assert.equal(run.state.actionState.weaponCasts.cells,remaining);
  }
});

test("Lumberjack: a six-hit ally ability counts once, every third button procs after its own hits", () => {
  for (const mode of ["downside","upside"]) {
    const run = trial("410301",["200851","200871"]);
    run.use("class4-lumberjack:fixed:1");
    assert.deepEqual(run.state.actionState.weaponCasts.song,{count:0,expires:4});
    run.use("200851");
    run.use("200871");
    assert.equal(run.state.actionState.weaponCasts.song.count,2);
    const request = buildBattleTurnRequest(run.setup,run.state,mode,{secondsPerTurn:15,characters:{}},
      {kind:"wind-ability",characterSlot:1,abilityId:"222311"},false);
    const result = calculateBattleTurn(request);
    const hits = result.events.filter(e=>e.damage);
    assert.equal(hits.reduce((n,e)=>n+e.hitCount,0),7);
    assert.equal(hits.at(-1).abilityId,"songSkills");
    assert.equal(hits.at(-1).damage.trace.intrinsicMultiplier,mode==="upside" ? 4 : 2);
    assert.equal(result.endState.weaponCasts.song.count,0);
    assert.ok(result.endState.weaponDebuffs.some(b=>b.kind==="chaosDefense"));
    assert.equal(applyStats(result.endState,1,1)?.jobChargePercent,mode==="upside" ? 50 : undefined);
  }
});

test("Lumberjack: ML30 duration, charge attack boost, special and real HP loss reactions", () => {
  const run = trial("410301",[],20,[jobMain("1040315100")]);
  Object.assign(run.context.deck.protagonist,{masterLevel:30,elementCode:"6"});
  run.setup.request.enemy.name = "ユーズド・木人";
  run.use("class4-lumberjack:fixed:1");
  assert.deepEqual(run.state.actionState.weaponCasts.song,{count:0,expires:5});
  run.state.party[0].charge = 100;
  const ca = run.step(undefined,{},true,"upside");
  assert.equal(ca.events.filter(e=>e.abilityId==="songCharge").length,1);
  assert.equal(applyStats(run.state.actionState,1,2).abilityNormalPursuitPercent,30);
  assert.equal(run.state.actionState.statBuffs.find(b=>b.frame==="songStrength").expiresOnTurn,5);
  run.state.party[1].hp = 1;
  run.state.actionState.enemyCt.current = 3;
  const special = enemyTurn(run);
  assert.equal(special.party[1].hp,1001);
  assert.ok(special.actionState.weaponDebuffs.some(b=>b.kind==="blind"));
  assert.equal(special.events.filter(e=>e.note?.includes("木こりのうた・特殊技後")).length,1);
  run.state.party[0].shield = {amount:100,expiresOnTurn:3};
  assert.equal(enemyTurn(run).party[1].hp,1);
  while (run.state.turn<5) run.step();
  assert.equal(enemyTurn(run).party[1].hp,1);
});

test("Lumberjack: second and third uses of Logger and Dappled Sunlight unlock different bonuses", () => {
  const run = trial("410301",["200851","200871"]);
  for (let cast=1;cast<=3;cast++) {
    while (run.state.turn < 1+(cast-1)*6) run.step();
    run.state.party[1].debuffs = [{name:"test",removable:true}];
    run.use("200851");
    run.use("200871");
    const state = run.state.actionState;
    assert.equal(!!state.allyBuffs?.[0]?.["6622"],cast>=2);
    assert.equal(applyStats(state,0,run.state.turn).damageCapPercent,cast===3 ? 15 : 0);
    assert.equal(run.state.party[1].debuffs.length,cast===1 ? 1 : 0);
    assert.equal(!!run.state.party[1].veil,cast===3);
  }
});

test("Shieldsworn: no attack, intercept, cap incoming damage, counter and amplify the next 20 hits", () => {
  const run = trial("470301");
  const id = "class4-shieldsworn:fixed:1";
  run.use(id);
  run.state.party[0].charge=100;
  run.state.enemy.attacks=true;
  const req=buildBattleTurnRequest(run.setup,run.state,"downside",{secondsPerTurn:15,characters:{},reactionSettings:{target:"2"}},undefined,true);
  const g=calculateBattleTurn(req);
  assert.equal(g.events.some(e=>e.actorPosition===0 && ["normal","charge-attack"].includes(e.kind)),false);
  assert.equal(g.incomingAttack.slot,0);
  assert.equal(g.valorHit.damage.trace.intrinsicMultiplier,11);
  const next=applyGeneratedTurn(run.state,g,[],{enemyAttack:{damage:8000}});
  assert.equal(next.party[0].hp,run.state.party[0].hp-5000+1500);
  assert.equal(next.events.filter(e=>e.note?.includes("ヴァラー・被ダメージカウンター")).length,1);
  assert.equal(next.actionState.weaponCasts.readyOnTurn[id],8);
  assert.equal(next.actionState.artifactTaken.remaining,20);
  Object.assign(run.state,next);
  const follow=run.step();
  assert.equal(follow.events.filter(e=>e.kind==="normal" && !e.actorPosition).length,2);
  const packets=Array.from({length:21},()=>({actorPosition:0,kind:"damage",damage:100}));
  const after=applyGeneratedTurn(next,follow,packets);
  assert.equal(after.actionState.artifactTaken,undefined);
  assert.equal(next.enemy.hp-after.enemy.hp,20*130+100);
});

test("Shieldsworn: undying is ML30 only and spent once, including against a multi-hit special", () => {
  for (const level of [20,30]) {
    const run=trial("470301");
    run.context.deck.protagonist.masterLevel=level;
    run.use("class4-shieldsworn:fixed:1");
    run.state.party[0].hp=100;
    const next=enemyTurn(run,{},300);
    assert.equal(next.party[0].hp,level===30 ? 1501 : 0);
    assert.equal(!!next.actionState?.artifactTaken,level===30);
  }
});

test("Shieldsworn: cover ten OD hits but only counter six, and a second lethal hit bypasses spent undying", () => {
  const run=trial("470301");
  run.setup.request.enemy.name="ユーズド・木人";
  run.setup.request.enemy.attack=1000;
  run.context.deck.protagonist.masterLevel=30;
  run.state.enemy.attacks=true;
  run.use("class4-shieldsworn:fixed:1");
  run.state.actionState.enemyCt.current=3;
  const g=calculateBattleTurn(buildBattleTurnRequest(run.setup,run.state,"downside",{secondsPerTurn:15,characters:{}},undefined,false));
  const special=()=>applyGeneratedTurn(run.state,g,[],{rollEnemyAttack:true,fixedMode:"overdrive"});
  const next=special();
  const hits=next.events.filter(e=>e.kind==="enemy-damage");
  assert.equal(hits.length,10);
  assert.ok(hits.every(e=>e.target===next.party[0].name));
  assert.equal(next.events.filter(e=>e.note?.includes("ヴァラー・被ダメージカウンター")).length,6);
  run.state.party[0].hp=1;
  const lethal=special();
  assert.equal(lethal.party[0].hp,0);
  assert.equal(lethal.events.filter(e=>e.note?.includes("不死身を消費")).length,1);
});

test("Samurai, Kengo and Rising Force keep surplus gauge, save 200% and fire a double ougi at full charge", () => {
  for (const job of ["220201","220301","270301"]) {
    const main = jobMain(job === "270301" ? "1040814500" : "1040908800");
    const run = trial(job, [], 20, [main]);
    run.context.deck.protagonist.elementCode = weapons.find(w => w.weaponId === main.weaponId).elementCode;
    for (const gauge of [150, 200]) {
      run.state.party[0].charge = gauge;
      const save = serializeBattleSession(run.setup, run.state, [], { secondsPerTurn:15, characters:{} }, "downside");
      const restored = restoreBattleSession(save, run.setup, createInitialBattleState(run.setup));
      assert.equal(restored.state.party[0].charge, gauge);
      const events = run.step(undefined, {}, true).events;
      assert.equal(events.filter(e => e.kind === "charge-attack" && !e.actorPosition).length, Math.floor(gauge / 100));
      assert.equal(run.state.party[0].charge, gauge % 100);
    }
  }
});

test("Kengo strips only the guaranteed multiattack on HP loss and earns Unyo per ougi", () => {
  const run = trial("220301",[],20,[jobMain("1040908800")]);
  Object.assign(run.context.deck.protagonist,{elementCode:"1",masterLevel:30});
  run.state.party[0].charge = 150;
  run.use("ex2-kengo:fixed:1");
  assert.equal(run.state.party[0].charge,200);
  const multi = state => multiattackBuffs(state,0,1);
  assert.equal(multi(run.state.actionState).da,100);
  assert.equal(multi(run.state.actionState).ta,30);
  const hit = enemyTurn(run);
  assert.equal(multi(hit.actionState).da,0);
  assert.ok(hit.actionState.statBuffs.some(b=>b.frame==="kengoCritical"));
  run.step(undefined,{},true);
  assert.equal(applyStats(run.state.actionState,0,2).jobChargePercent,20);
  assert.equal(multi(run.state.actionState).ta,36);
});

test("Drum Master and Rising Force share gauge transfer and elemental defense down", () => {
  for (const drum of [true, false]) {
    const run = trial(drum ? "270201":"270301",drum ? [] : ["3348","3341"],20,[jobMain("1030800000")]);
    const transfer = drum ? "ex1-drum-master:fixed:2" : "3348";
    for (const p of run.state.party) p.charge = 0;
    assert.throws(()=>run.use(transfer),/30%/);
    run.state.party[0].charge = 80;
    run.use(transfer);
    assert.deepEqual(run.state.party.map(p=>p.charge),[50,10,10,10]);
    run.use(drum ? "ex1-drum-master:fixed:3" : "3341", {debuffSettings:{bonus:10}});
    assert.equal(applyStats(run.state.actionState,1,3)?.uniqueBuffPercent ?? 0,drum?5:0);
    assert.equal(applyStats(run.state.actionState,0,3)?.defenseBuffPercent ?? 0,drum?5:0);
    assert.equal(applyStats(run.state.actionState,1,4)?.uniqueBuffPercent ?? 0,0);
    assert.equal(run.state.party[0].charge,30);
    assert.deepEqual(run.state.actionState.weaponDebuffs.map(b=>b.kind),["rhythmWind"]);
    run.use(drum ? "ex1-drum-master:fixed:1":"ex2-rising-force:fixed:1");
    assert.equal(applyStats(run.state.actionState,1,1).jobChargePercent,drum ? 20 : 30);
    run.step();
    assert.equal(applyStats(run.state.actionState,1,2)?.jobChargePercent,drum ? undefined : 30);
  }
});

test("Lancer Origin: Lv50 combines spear and axe, pursuit lasts three turns and TA is consumed per member", () => {
  for (const [level,weaponId] of [[40,"1040217400"],[40,"1040315100"],[50,"1040217400"]]) {
    const run = trial("190501",[],level,[jobMain(weaponId)]);
    const key="origin1-lancer-origin:fixed:1";
    const hit=run.use(key).find(e=>e.kind==="manual-ability");
    assert.equal(hit.hitCount,3);
    assert.equal(hit.name.endsWith("＋"),level===50);
    assert.equal(run.state.actionState.weaponCasts.readyOnTurn[key],8);
    const spear=weaponId==="1040217400";
    assert.equal(run.state.actionState.statBuffs?.filter(b=>b.frame==="onceTA").length??0,spear?4:0);
    const debuffs=run.state.actionState.weaponDebuffs ?? [];
    assert.equal(debuffs.length,level===50||!spear ? 3 : 0);
    if (level===50) {
      assert.deepEqual(debuffs.map(b=>b.kind),["leadEarth","leadDA","leadTA"]);
      const d=resolveEnemyDebuffs(run.state.actionState,1,0);
      assert.equal(debuffEffects[debuffs[0].kind].status, "1124");
      assert.equal(enemyAttackDown(d,"3"),20);
      assert.equal(enemyAttackDown(d,"4"),0);
      assert.equal(enemyAttackDown(d,"2"),0);
      for(let t=1;t<=4;t++){
        const hero=run.step().events.find(e=>e.kind==="normal" && !e.actorPosition);
        if(t===1)assert.equal(hero.attackCount,3);
        assert.equal(!!hero.calculationPatch.battleEffects.banditEcho,t<=3);
        assert.ok(!run.state.actionState.statBuffs.some(b=>b.frame==="onceTA"));
      }
    }
  }
});

test("Wizard Origin counts crests before a cast and limits the extra five to the protagonist", () => {
  const run = trial("130501",[],50,[jobMain("1040416800")]);
  const key="origin1-wizard-origin:fixed:1";
  for (const count of [0,1,2,3,4,5,6,7,8,9,10]) {
    const hit=run.use(key).find(e=>e.kind==="manual-ability");
    assert.equal(hit.hitCount,1+count);
    const state=run.state.actionState;
    assert.equal(Object.values(state.allyBuffs[1])[0].count,Math.min(5,count+1));
    assert.equal(Object.values(state.allyBuffs[0])[0].count,Math.min(10,count+1));
    assert.equal(applyStats(state,0,run.state.turn).jobAbilitySupplemental,30000);
    // Isolate cast scaling from the extra crests granted by the attack phase.
    delete state.weaponCasts.readyOnTurn[key];
  }
});

test("Ranger Origin dispels and stacks dodge after damage", () => {
  const run=trial("170501",[],50,[jobMain("1040708700")]);
  const key="origin1-ranger-origin:fixed:1";
  run.state.enemy.buffs.push({name:"消去用"});
  assert.ok(run.use(key).some(e=>e.kind==="manual-ability"&&e.hitCount===3));
  assert.equal(run.state.enemy.buffs.length,0);
  while(run.state.turn<6)run.step();
  run.use(key);
  assert.equal(run.state.actionState.statBuffs.find(b=>b.frame==="primalDodge").amount,20);
});

test("Kengo: shorted blocks flat gauge bonuses before Free Flutter schedules its next attack", () => {
  const r = trial("220301", ["200211"], 20, [jobMain("1040908800")]);
  r.state.party[0].charge = 139;
  r.use("200211");
  (r.state.actionState.statBuffs ??= []).push({ slot:0, frame:"shorted", status:"", amount:1, expiresOnTurn:2 });
  const actions = r.step(undefined, {}, true).events.filter(e => !e.actorPosition && ["normal","charge-attack"].includes(e.kind));
  assert.deepEqual(actions.map(e => e.kind), ["normal","normal","normal"]);
  assert.equal(r.state.party[0].charge, 99);
});

test("Kengo: Free Flutter spends 40% then takes three actions, Rending Flash buffs ougi only", () => {
  const run=trial("220301",["200211","200221"],20,[jobMain("1040908800")]);
  run.state.party[0].charge=200;
  run.use("200221");
  run.use("200211");
  assert.equal(run.state.party[0].charge,100);
  assert.equal(applyStats(run.state.actionState,0,1).jobChargeCapPercent,20);
  const actions=run.step(undefined,{},true).events.filter(e=>!e.actorPosition&&["normal","charge-attack"].includes(e.kind));
  assert.deepEqual(actions.map(e=>e.kind),["charge-attack","normal","normal"]);
  assert.equal(run.step().events.filter(e=>!e.actorPosition&&e.kind==="normal").length,1);
});

test("Panacea clears one debuff before shortening, Pneuma targets one living ally and Megali is once on T11", () => {
  const run=trial("120401",["201751","201761"]);
  const member=run.state.party[1];
  member.hp=100;
  member.debuffs.push({name:"先",expiresOnTurn:4},{name:"後",expiresOnTurn:5});
  assert.throws(()=>run.use("201751"),/生存中/);
  run.use({kind:"weapon-ability",abilityId:"201751",characterSlot:1});
  assert.equal(applyStats(run.state.actionState,1,1).normalBuffPercent,100);
  run.use("class5-panacea:fixed:1");
  const ally=run.state.party[1];
  assert.deepEqual(ally.debuffs.map(b=>b.expiresOnTurn),[3]);
  assert.ok(ally.hp>100);
  while(run.state.turn<10)run.step();
  assert.throws(()=>run.use("201761"),/11ターン/);
  run.step();
  run.state.party[1].hp=1;
  run.state.party[1].debuffs.push({name:"可"},{name:"不可",removable:false});
  run.use("201761");
  assert.equal(run.state.party[1].hp,run.state.party[1].maxHp);
  assert.deepEqual(run.state.party[1].debuffs.map(b=>b.name),["不可"]);
  assert.throws(()=>run.use("201761"),/再使用不可/);
});

test("Panacea consumes therapeutic stance only twice on enemy specials", () => {
  const run=trial("120401",["201741"]);
  run.setup.request.enemy.name="ユーズド・木人";
  run.use("201741");
  assert.ok(run.state.party.every(p=>p.veil));
  for (const expected of [1,0,0]){
    run.state.party[1].hp=100;
    run.state.actionState.enemyCt.current=3;
    const before=run.state.actionState.weaponCasts.therapy;
    const next=enemyTurn(run);
    assert.equal(next.actionState.weaponCasts.therapy??0,expected);
    assert.equal(next.party[1].hp>100,!!before);
    Object.assign(run.state,next);
  }
});

test("Dancer: Salsa reduces the original max HP, Linger adds an action, Principal copies the last action only", () => {
  const r=trial("280201",[],20,[jobMain("1040108200")]);
  const prefix="ex1-dancer:fixed:";
  const initial=r.state.party[0].maxHp;
  assert.throws(()=>r.use(prefix+2),/4ターン/);
  r.use(prefix+1);
  r.use(prefix+3);
  assert.equal(r.state.party[0].maxHp,Math.ceil(initial*0.9));
  assert.equal(enemyTurn(r).party[0].hp,r.state.party[0].hp);
  const restored=restoreBattleSession(serializeBattleSession(r.setup,r.state,[],{secondsPerTurn:15,characters:{}},"downside"),
    r.setup,createInitialBattleState(r.setup));
  assert.equal(restored.state.party[0].maxHp,r.state.party[0].maxHp);
  for(let t=1;t<=5;t++){
    if(t===4)r.use(prefix+2);
    const rows=r.step().events.filter(e=>e.kind==="normal");
    const mc=rows.filter(e=>!e.actorPosition);
    assert.equal(mc.length,t<5?2:1);
    if(t===1)assert.ok(mc.every(e=>e.attackCount>=2));
    if(t===4)assert.equal(rows.find(e=>e.actorPosition===1).attackCount,mc.at(-1).attackCount);
  }
  r.use(prefix+1);
  assert.equal(r.state.party[0].maxHp,Math.ceil(initial*0.8));
});

test("Masquerade: pre-cast dance count, dodge proc, TA gains and Bounce consumes all stacks", () => {
  const r=trial("280301",["201031","201021"],20,[jobMain("1040108200")]);
  r.context.deck.protagonist.masterLevel=30;
  const key="ex2-masquerade:fixed:1";
  const levels=()=>r.state.actionState.statBuffs.filter(b=>b.frame==="dance").map(b=>b.amount);
  r.use(key);
  assert.deepEqual(levels(),[1,1,1,1]);
  assert.equal(r.use("201031").find(e=>e.kind==="manual-ability").hitCount,7);
  assert.deepEqual(levels(),[2,2,2,2]);
  assert.throws(()=>r.use("201021"),/舞踏/);
  const next=enemyTurn(r);
  assert.ok(!next.actionState.statBuffs.some(b=>b.frame==="dodgeOnce"));
  assert.ok(next.events.some(e=>e.note?.includes("回避・舞踏")));
  Object.assign(r.state,next);
  while(r.state.turn<7)r.step(undefined,{},false,"upside");
  assert.deepEqual(levels(),[10,10,10,10]);
  r.use("201021");
  assert.deepEqual(levels(),[]);
  for(const member of r.state.party)member.charge=100;
  const result=r.step(undefined,{},true);
  assert.equal(result.events.filter(e=>e.kind==="charge-attack").length,0);
  assert.equal(result.events.filter(e=>e.kind==="normal"&&e.attackCount===3).length,8);
  assert.deepEqual(levels(),[4,4,4,4]);
});

test("Mystic converts 34/35% to 3/4 MP and can pay the last three before losing the stance", () => {
  for(const gauge of [34,35]) {
    const r=trial("250201");
    r.state.party[0].charge=gauge;
    r.use("ex1-kenja:fixed:1");
    r.use("ex1-kenja:fixed:2");
    assert.equal(r.state.party[0].charge,0);
    const magic=()=>r.state.actionState.weaponCasts.mystic;
    assert.equal(magic().mp,gauge===34?3:4);
    r.step();
    assert.deepEqual(magic(),{mp:gauge===34?0:2,active:gauge===35});
    assert.equal(r.state.actionState.statBuffs.some(b=>b.frame==="stanceEnd"),gauge===34);
  }
});

test("Nekomancer: MP, Moonlight, master-level stance, manual release and Tenebrae",()=>{
  const key="ex2-black-cat-sorcerer:fixed:1";
  const r=trial("250301",["200071","200081"]);
  r.context.deck.protagonist.masterLevel=30;
  r.use(key);
  const magic=()=>r.state.actionState.weaponCasts.mystic;
  assert.equal(magic().mp,15);
  assert.throws(()=>r.use("200071"),/満タン/);
  r.step();
  assert.equal(magic().mp,13);
  assert.throws(()=>r.use(key),/再使用待ち/);
  r.step();
  assert.equal(magic().mp,11);
  r.use(key);
  assert.equal(magic().active,false);
  assert.equal(r.state.actionState.statBuffs.some(b=>b.frame==="stanceEnd"),false);
  assert.throws(()=>r.use("200081"),/必要/);
  r.state.party[0].charge=60;
  r.use("200071");
  assert.equal(r.state.party[0].charge,33);
  assert.equal(magic().mp,15);
  r.step();r.step();
  r.use(key);r.use("200081");
  assert.equal(magic().active,false);
  assert.equal(r.state.actionState.weaponDebuffs.length,4);
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn[key],r.state.turn+5);
});

test("Nekomancer requires MP for Special Bomb and consumes remaining MP on ougi",()=>{
  const r=trial("250301",["200061","200071"],20,[jobMain("1040416800")]);
  assert.throws(()=>r.use("200061"),/MP3/);
  r.state.party[0].charge=41;
  r.use("200071");
  assert.equal(r.state.actionState.weaponCasts.mystic.mp,6);
  r.use("200061");
  assert.equal(r.state.actionState.weaponCasts.mystic.mp,3);
  r.state.party[0].charge=100;
  r.step(undefined,{},true);
  assert.equal(r.state.actionState.weaponCasts.mystic.mp,1);
});

test("Street King and Mariachi require matching companions, then trigger banquet and per-turn payments", () => {
  for(const [job,id,main,second] of [
    ["140401","class5-king:fixed:1","1040100800","1040500200"],
    ["180401","class5-mariachi:fixed:1","1040800500","1040801400"],
  ]){
    const no=trial(job);
    assert.throws(()=>no.use(id),/同属性/);
    const r=trial(job,[],20,[jobMain(main),jobMain(second,2)]);
    r.context.deck.protagonist.elementCode="1";
    r.state.party[0].charge=100;
    r.step(id,{},false,"upside");
    if(job==="140401"){
      assert.equal(r.state.enemy.bounty,3);
      r.step();r.step();
      assert.equal(r.state.actionState.statBuffs.find(b=>b.frame==="breakAssassin").amount,280);
      assert.ok(r.state.actionState.weaponDebuffs.some(b=>b.kind==="onslaught"));
      r.step();
      assert.ok(!r.state.actionState.statBuffs.some(b=>b.frame==="breakAssassin"));
    }else{
      const t=r.step(undefined,{},true);
      assert.ok(t.events.some(e=>e.chargeCost===30));
      assert.ok(t.events.some(e=>e.kind==="normal"&&!e.actorPosition));
      r.state.party[0].charge=29;
      assert.ok(!r.step().events.some(e=>e.chargeCost===30));
      assert.equal(r.state.actionState.weaponCasts.fatalGauge,40);
      for(let i=0;i<3;i++)r.step();
      assert.equal(r.state.actionState.weaponCasts.fatalGauge,100);
      r.use({kind:"fated-chain"});
      r.step();
      assert.equal(r.state.actionState.weaponCasts.fatalGauge,0);
    }
  }
});

test("Onmyoji: 5 talismans pay for three actions, with follow-ups per action",()=>{
  const r=trial("150401",[],20,[jobMain("1040908800")]);
  r.use("class5-onmyoji:fixed:1");
  assert.equal(r.state.actionState.weaponCasts.talismans,5);
  const first=r.step();
  assert.equal(first.events.filter(e=>e.abilityId==="talisman").length,3);
  r.state.party[0].charge=100;
  const second=r.step(undefined,{},true);
  assert.equal(second.events.filter(e=>e.abilityId==="talismanCharge").length,1);
  assert.equal(r.state.actionState.weaponCasts.talismans,6);
});

test("Boogeyman: no damage builds Infamy, upgrades to 16 hits and adds a second action",()=>{
  const key="class5-boogeyman:fixed:1";
  const r=trial("170401",[],20,[jobMain("1040502500")]);
  assert.equal(r.use(key).find(e=>e.kind==="manual-ability").hitCount,8);
  assert.equal(r.step().events.find(e=>e.abilityId==="muzzle").hitCount,3);
  while(r.state.turn<6)r.step();
  assert.equal(r.state.actionState.weaponCasts.infamy,5);
  assert.equal(r.use(key).find(e=>e.kind==="manual-ability").hitCount,16);
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn[key],14);
  assert.equal(r.step().events.filter(e=>e.abilityId==="muzzle").length,2);
});

test("Sumahihito: unarmed stance forces targeting, raises defense and counters damage",()=>{
  const r=trial("160401",[],20,[jobMain("1040612700")]);
  r.use("class5-sumahihito:fixed:1");
  assert.ok(r.state.party[0].veil);
  assert.equal(applyStats(r.state.actionState,0,1).defenseBuffPercent,150);
  const next=enemyTurn(r);
  assert.equal(next.actionState.weaponCasts.counter,undefined);
  assert.equal(next.events.filter(e=>e.note?.includes("不知火の構え・被ダメージカウンター")).length,3);
});

test("Yamato gates casts on a cancellable omen and floors the ML-dependent threshold",()=>{
  for(const ml of [29,30]){
    const r=trial("460301",[],20,[jobMain("1040908800")]);
    r.context.deck.protagonist.masterLevel=ml;
    const id="class4-yamato:fixed:1";
    assert.throws(()=>r.use(id),/予兆/);
    const result=r.use(id,{reactionSettings:{omenRequirement:21}});
    assert.ok(result.some(e=>e.name.includes("21→"+(ml===30?14:16))));
    assert.equal(r.state.actionState.weaponCasts.readyOnTurn[id],ml===30?6:7);
    assert.equal(r.state.actionState.weaponCasts.yashiori,1);
  }
});

test("Triple Zero: main call enables the protagonist's reactivation once across save and restore", () => {
  const cast = { kind:"summon",slot:"deck:main:1" };
  const sun = { kind:"summon",slot:"deck:grid:2" };
  const setup = (uncapLevel=4) => trial("290201",[],20,[jobMain("1040502500")],deck=>{
    deck.protagonist.elementCode="1";
    deck.summons=[
      {position:"main",slot:1,summonId:"2040425000",level:uncapLevel===4 ? 150 : 100,uncapLevel},
      {position:"grid",slot:2,summonId:"2040321000",level:200,uncapLevel:5},
    ];
  });
  const r=setup();
  r.use("ex1-mechanic:fixed:1");
  r.use(sun);
  assert.throws(()=>r.use(cast),/召喚待ち/);
  r.step();
  r.use(cast);
  assert.equal(r.state.party[0].charge,100);
  const save=serializeBattleSession(r.setup,r.state,[],{secondsPerTurn:15,characters:{}},"downside");
  Object.assign(r.state,restoreBattleSession(save,r.setup,createInitialBattleState(r.setup)).state);
  const t=r.step(undefined,{},true);
  assert.equal(t.events.filter(e=>e.kind==="charge-attack" && !e.actorPosition).length,2);
  assert.equal(r.state.actionState.weaponCasts.companion.energy,8);
  assert.equal(r.state.party[0].charge,0);
  assert.equal(r.state.actionState.weaponCasts.recastCharge,undefined);
  assert.throws(()=>r.use(cast),/初回/);
  const fresh=setup();
  fresh.use(cast);
  assert.throws(()=>fresh.use(sun),/召喚待ち/);
  fresh.step();
  assert.equal(fresh.state.actionState.weaponCasts.recastCharge,true);
  assert.throws(()=>setup(3).use(cast),/4凸/);
});

test("Mechanic trial: Converter triggers while upkeep is affordable, once per charge attack", () => {
  for (const [start, repeat, expected] of [[1,false,0],[2,false,2],[2,true,4],[3,false,3],[8,true,8],[10,false,8]]) {
    const run = runCompanion("assault","attack");
    const casts = run.state.actionState.weaponCasts;
    casts.companion.energy = start;
    if (repeat) casts.recastCharge = true;
    run.state.party[0].charge = 100;
    const t = run.step(undefined,{},true);
    assert.equal(t.events.filter(e=>e.kind==="charge-attack" && !e.actorPosition).length,repeat ? 2 : 1);
    assert.equal(run.state.actionState.weaponCasts.companion.energy,expected);
  }
});

test("Triple Zero: a knockout permanently removes wings even across Heavenly Call and reload", () => {
  const r = trial("120301", [], 20, [], deck => {
    deck.protagonist.masterLevel = 30;
    deck.summons = [{ position: "main", slot: 1, summonId: "2040425000", uncapLevel: 4, level: 150 }];
  });
  const after = enemyTurn(r, {}, 999999);
  assert.equal(after.party[0].hp, after.party[0].maxHp);
  assert.equal(after.actionState.tripleZeroLost, true);
  const save = serializeBattleSession(r.setup, after, [], { secondsPerTurn: 15, characters: {} }, "downside");
  Object.assign(r.state, restoreBattleSession(save, r.setup, createInitialBattleState(r.setup)).state);
  assert.throws(() => r.use({ kind: "summon", slot: "deck:main:1" }), /約束の羽/);
  const t = r.step();
  assert.equal(t.endState.tripleZeroLost, true);
  for (const e of t.events.filter(e => e.kind === "normal")) {
    assert.equal(e.calculation.summonDamageEffects.amplificationPercent, 0);
    assert.ok(!e.calculation.incomingDamage?.baseDefensePercent);
  }
});

test("Mechanic trial: The Sun gives two normal actions for one Assault upkeep", () => {
  const r = trial("290201",[],20,[jobMain("1040502500")],deck=>{
    deck.protagonist.elementCode="1";
    deck.summons=[{position:"grid",slot:2,summonId:"2040321000",level:200,uncapLevel:5}];
  });
  r.use("ex1-mechanic:fixed:1");
  for (const repeat of [false,true]) {
    if (repeat) r.use({kind:"summon",slot:"deck:grid:2"});
    const t = r.step();
    const hero = t.events.filter(e=>!e.actorPosition && (e.kind==="normal" || e.abilityId==="assault"));
    assert.equal(r.state.actionState.weaponCasts.companion.energy,repeat ? 6 : 8);
    assert.deepEqual(hero.map(e=>e.abilityId ?? e.kind),repeat ? ["normal","assault","normal","assault"] : ["normal","assault"]);
  }
});

test("Mechanic: EN is spent on commands and cannot recharge after shutdown", () => {
  const [start, arts, refill] = [1,2,3].map(i=>"ex1-mechanic:fixed:"+i);
  const run = trial("290201",[],20,[jobMain("1040502500")]);
  const en = () => run.state.actionState.weaponCasts.companion.energy;
  assert.throws(()=>run.use(arts), /起動/);
  run.use(start);
  assert.equal(en(),10);
  assert.equal(run.use(arts).find(e=>e.kind==="manual-ability").hitCount,1);
  assert.equal(en(),9);
  assert.equal(run.step().events.filter(e=>e.abilityId==="assault").length,1);
  assert.equal(en(),7);
  run.state.party[0].charge=100;
  run.step(undefined,{},true);
  assert.equal(en(),7);
  run.use(refill);
  assert.equal(en(),10);
  assert.equal(run.state.actionState.statBuffs.filter(b=>b.frame==="singleAttack" || b.frame==="singleDefense").length,8);
  for (let i=0;i<4;i++) run.step();
  assert.equal(en(),2);
  run.state.party[0].charge=100;
  run.step(undefined,{},true);
  assert.equal(en(),2);
  run.step();
  assert.equal(en(),0);
  assert.throws(()=>run.use(arts), /起動/);
});

test("Mechanic: first activation locks parts, energy maneuver uses all EN and leaves refueling inactive", () => {
  const run = trial("290201");
  const [start, arts, refill] = [1,2,3].map(i=>"ex1-mechanic:fixed:"+i);
  run.use(start,{ reactionSettings:{ energyManeuver:true,tankChips:2 } });
  assert.equal(run.state.actionState.weaponCasts.companion.energy,12);
  const effects=run.use(arts);
  assert.equal(effects.find(e=>e.effect==="party-charge").value,120);
  assert.equal(run.state.actionState.weaponCasts.readyOnTurn[arts],16);
  assert.ok(run.state.party.every(m=>m.charge===100));
  run.use(refill);
  assert.equal(run.state.actionState.weaponCasts.companion.energy,0);
  assert.equal(run.step().events.some(e=>e.abilityId==="assault"),false);
});

function commandUse(abilityId, command) { return { kind: "weapon-ability", abilityId, command }; }

test("Ninja and Runeslayer: dark commands differ, ordered input and costs are checked", () => {
  for (const [job,key,command,name] of [["210201","ex1-ninja:fixed:1","←→","呪縛"],["210301","ex2-magic-warrior:fixed:1","←↓","ダークソード"]]) {
    const run = trial(job);
    assert.throws(()=>run.use(key), /選択/);
    assert.throws(()=>run.use(commandUse(key,"xx")), /選択/);
    const hit=run.use(commandUse(key,command)).find(e=>e.kind==="manual-ability");
    assert.equal(hit.name,name);
    assert.equal(run.state.actionState.weaponCasts.readyOnTurn[key],job==="210201"?7:6);
    if(job==="210301")assert.deepEqual(run.state.actionState.weaponCasts.circles,[0,0,0,0,0,1]);
  }
  const ninja=trial("210201");
  assert.throws(()=>ninja.use(commandUse("ex1-ninja:fixed:1","↓←")),/50%/);
  ninja.use(commandUse("ex1-ninja:fixed:1","↑↓"));
  assert.equal(ninja.step().events.find(e=>e.kind==="normal").attackCount,3);
});

test("Inherited abilities: show missing Execution and circles, without claiming unavailable Ninja bonuses",()=>{
  for (const [job,id,reason] of [["260201","200641",/トーメンターで獲得/],["210201","200401",/魔法戦士で獲得/]]) {
    const r=trial(job,[id]);
    const i=r.context.protagonistAbilities.findIndex(a=>a.id===id);
    const button=battleAbility(r.state,r.state.party[0],i,r.context);
    assert.match(button.label,reason);
    assert.equal(button.action,undefined);
    assert.throws(()=>r.use(id),reason);
  }
  for (const id of ["200431","200411"]) {
    const r=trial("210201",[id]);
    r.state.party[0].charge=100;
    const i=r.context.protagonistAbilities.findIndex(a=>a.id===id);
    const button=battleAbility(r.state,r.state.party[0],i,r.context);
    assert.match(button.title,/魔法陣なし/);
    const names=r.use(id).map(e=>e.name).join("/");
    assert.match(names,/魔法陣なし/);
    assert.doesNotMatch(names,/2T短縮|追撃[1-9]/);
    assert.equal(r.state.party[0].charge,id==="200431"?70:100);
    assert.ok(!r.state.actionState.statBuffs?.some(b=>b.frame==="partyEcho"));
  }
});

test("Runeslayer: Spell Boost reports only actual additions and the remaining recast shortened",()=>{
  const r=trial("210301",["200431"]);
  r.step();
  const key="ex2-magic-warrior:fixed:1";
  r.state.party[0].charge=100;
  r.state.actionState.weaponCasts={readyOnTurn:{[key]:3},circles:[2,0,1,0,1,2]};
  const events=r.use("200431");
  assert.deepEqual(r.state.actionState.weaponCasts.circles,[2,0,2,0,2,2]);
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn[key],2);
  assert.ok(events.some(e=>e.name.includes("土・光の魔法陣を各1追加")&&e.name.includes("1T短縮")));
});

test("Runeslayer: spell boost adds one per existing circle, Dragon Break consumes all and caps at 80%", () => {
  const run=trial("210301",["200431","200411"]);
  const key="ex2-magic-warrior:fixed:1";
  run.context.deck.protagonist.masterLevel=30;
  run.state.party[0].charge=0;
  run.use(commandUse(key,"→→"));
  assert.equal(run.state.party[0].charge,30);
  assert.equal(run.state.actionState.weaponCasts.readyOnTurn[key],5);
  run.use("200431");
  assert.equal(run.state.party[0].charge,0);
  assert.deepEqual(run.state.actionState.weaponCasts.circles,[2,2,0,2,0,0]);
  assert.equal(run.state.actionState.weaponCasts.readyOnTurn[key],3);
  run.state.actionState.weaponCasts.circles.fill(2);
  run.use("200411");
  assert.deepEqual(run.state.actionState.weaponCasts.circles,[0,0,0,0,0,0]);
  assert.deepEqual(run.state.actionState.statBuffs.filter(b=>b.frame==="partyEcho").map(b=>b.amount),[80,80,80,80]);
  const minus=trial("210301",[],20,[jobMain("1040908800")]);
  minus.use(commandUse(key,"↓↑"));
  const d=resolveEnemyDebuffs(minus.state.actionState,1,0);
  assert.equal(applySharedEnemyDebuffs({},d,"1").enemyDefenseDownPercent,30);
  assert.equal(applySharedEnemyDebuffs({},d,"4").enemyDefenseDownPercent,undefined);
});

test("Secret Gear: Double Assassin refreshes shared cooldown, only a selected tool spends a charge", () => {
  const run=trial("260201");
  const key="ex1-assassin:fixed:1";
  assert.throws(()=>run.use(key), /選択/);
  run.use(commandUse(key,"smokeAll"));
  assert.equal(run.state.actionState.statBuffs.filter(b=>b.frame==="mirror"&&b.amount===2).length,4);
  assert.throws(()=>run.use(commandUse(key,"knife")),/再使用/);
  run.use("ex1-assassin:fixed:3");
  const hits=run.use(commandUse(key,"knife"));
  assert.equal(hits.find(e=>e.kind==="manual-ability").hitCount,1);
  assert.ok(hits.some(e=>e.effect==="dispel"));
  assert.deepEqual(run.state.actionState.weaponCasts.gearSpent,{smokeAll:1,knife:1});
  run.step();
  run.state.actionState.weaponCasts.gearSpent.coat=5;
  assert.throws(()=>run.use(commandUse(key,"coat")),/残数/);
});

test("Tormentor: Execution accumulates and Nightmare Reprise never exceeds the opening count", () => {
  const run=trial("260301",["200641"]);
  const key="ex2-tormentor:fixed:1";
  assert.throws(()=>run.use("200641"),/執行/);
  for(let i=0;i<10;i++){
    run.use(commandUse(key,i===0?"smoke":"morale"));
    if(i<9)run.step();
  }
  assert.equal(run.state.actionState.weaponCasts.execution,10);
  const s=run.state.actionState;
  assert.equal(multiattackBuffs(s,0,10).da,30);
  assert.equal(multiattackBuffs(s,0,10).ta,30);
  assert.equal(applyStats(s,0,10).perpetuityBuffPercent,20);
  assert.equal(applyStats(s,0,10).damageCapPercent,20);
  assert.equal(applyStats(s,1,10).perpetuityBuffPercent,0);
  assert.deepEqual(run.state.actionState.statBuffs.filter(b=>b.frame==="morale").map(b=>b.amount),[50,50,50,50]);
  run.use("200641");
  assert.equal(run.state.actionState.weaponCasts.execution,0);
  assert.deepEqual(run.state.actionState.weaponCasts.gearSpent,{smoke:0,morale:8});
  assert.equal(multiattackBuffs(run.state.actionState,0,10).ta,0);
  assert.equal(applyStats(run.state.actionState,0,10).perpetuityBuffPercent,0);
});

test("Sword Master: resonance checks energy, spends once per cast and Energize costs 30%", () => {
  const [awaken, resonate, recharge]=[1,2,3].map(i=>"ex1-sword-saint:fixed:"+i);
  const run=trial("230201",[],20,[jobMain("1040016100")]);
  assert.throws(()=>run.use(resonate),/剣気/);
  run.use(awaken);
  assert.equal(run.state.actionState.weaponCasts.bladeEnergy,15);
  assert.equal(run.state.actionState.statBuffs.filter(b=>b.frame==="lanceDA"&&b.amount===30).length,4);
  run.use(resonate);
  assert.equal(run.state.actionState.weaponCasts.bladeEnergy,12);
  assert.equal(run.state.actionState.statBuffs.find(b=>b.frame==="breakAssassin").amount,250);
  run.step();
  assert.equal(run.state.actionState.weaponCasts.bladeEnergy,11);
  run.state.party[0].charge=30;
  run.use(recharge);
  assert.equal(run.state.party[0].charge,0);
  assert.equal(run.state.actionState.weaponCasts.bladeEnergy,15);
  const other=trial("230201",[],20,[jobMain("1040908800")]);
  other.use(awaken);
  other.use(resonate);
  assert.ok(other.state.actionState.statBuffs.some(b=>b.frame==="dodgeAll"));
  for(const id of ["1040011300","1040012400"]){
    const sword=trial("230201",[],20,[jobMain(id)]);
    sword.use(awaken);
    sword.use(resonate);
    assert.equal(sword.state.party[0].charge,100);
    assert.equal(sword.state.actionState.weaponCasts.readyOnTurn[resonate],6);
    assert.equal(sword.state.actionState.weaponCasts.bladeEnergy,13);
  }
  assert.throws(()=>trial("230201").use(resonate),/未対応/);
});

test("Glorybringer: ML30 reduces Arts cooldown, toggle ends immediately, sword and katana boost Espada", () => {
  const run=trial("230301",["200041","200031"],20,[jobMain("1040016100"),jobMain("1040908800",2)]);
  run.context.deck.protagonist.masterLevel=30;
  const key="ex2-the-glory:fixed:1";
  run.use(key);
  assert.equal(run.state.actionState.weaponCasts.readyOnTurn[key],7);
  run.use("200041");
  run.use("200031");
  assert.ok(run.state.actionState.statBuffs.some(b=>b.frame==="colmillos"));
  const espada=trial("230301",["200021"],20,[jobMain("1040016100"),jobMain("1040908800",2)]);
  const hit=espada.use("200021").find(e=>e.kind==="manual-ability");
  assert.equal(hit.hitCount,1);
  assert.equal(applyStats(run.state.actionState,0,1,{}).abilityNormalPursuitPercent,30);
  run.step();
  const toggle=fullAutoOrder([run.state.party[0]],run.context).find(a=>a.key==="job/200041");
  assert.equal(autoAction(run.state,run.context,toggle),undefined);
  run.use("200041");
  assert.ok(!run.state.actionState.statBuffs.some(b=>b.frame==="colmillos"));
  assert.equal(run.state.actionState.weaponCasts.readyOnTurn["200041"],2);
});

test("Gunslinger: Trine is consumed by Early Shot, reload restores the magazine, attacks respect remaining rounds", () => {
  const run=trial("240201",[],20,[jobMain("1040502500")]);
  const [shot,trine,reload]=[1,2,3].map(i=>"ex1-gunslinger:fixed:"+i);
  run.state.party[0].charge=0;
  run.use(trine);
  const events=run.use(shot);
  assert.equal(events.find(e=>e.kind==="normal").attackCount,3);
  assert.equal(run.state.turn,1);
  assert.equal(run.state.actionState.weaponCasts.ammo.left,3);
  assert.equal(run.state.party[0].charge,37);
  assert.ok(!run.state.actionState.statBuffs.some(b=>b.frame==="onceTA"));
  run.use(reload);
  assert.equal(run.state.actionState.weaponCasts.ammo.left,6);
  run.state.actionState.weaponCasts.ammo.left=1;
  run.state.actionState.statBuffs.push({frame:"onceTA",slot:0,expiresOnTurn:9,status:"1044",amount:0});
  assert.equal(run.step().events.find(e=>e.kind==="normal"&&!e.actorPosition).attackCount,1);
  assert.equal(run.state.actionState.weaponCasts.ammo.left,0);
  delete run.state.actionState.weaponCasts.readyOnTurn[shot];
  assert.throws(()=>run.use(shot),/バレット/);
  assert.equal(run.step().events.some(e=>e.kind==="normal"&&!e.actorPosition),false);
  assert.equal(run.state.actionState.weaponCasts.ammo.left,6);
});

test("Soldier: two volleys from Full Fire, instant and regular TA, ML20 ougi and empty magazine", () => {
  const burst="ex2-soldier:fixed:1";
  for (const [left,counts] of [[4,[2,2]],[5,[2,3]],[6,[3,3]]]){
    const run=trial("240301",["200581"],20,[jobMain("1040502500")]);
    run.context.deck.protagonist.masterLevel=30;
    const first=run.use(burst);
    assert.equal(first.find(e=>e.kind==="normal").attackCount,3);
    assert.equal(run.state.actionState.weaponCasts.ammo.left,3);
    assert.equal(applyStats(run.state.actionState,0,1,{}).jobNormalAmpPercent,20);
    const regular=run.step().events.find(e=>e.kind==="normal"&&!e.actorPosition);
    assert.equal(regular.attackCount,3);
    assert.equal(run.state.actionState.weaponCasts.ammo.left,0);
    run.state.party[0].charge=100;
    run.step(undefined,{},true);
    assert.equal(run.state.actionState.weaponCasts.ammo.left,6);
    run.state.actionState.weaponCasts.ammo.left=left;
    assert.deepEqual(run.use("200581").filter(e=>e.kind==="normal").map(e=>e.attackCount),counts);
    assert.equal(run.state.actionState.weaponCasts.ammo.left,0);
  }
});

test("Warlock: Bounce counts enemy buffs and debuffs, Replication Cast includes KO staff allies and scales charge", () => {
  const run=trial("130301",["2081","200811"]);
  run.context.deck.protagonist.masterLevel=30;
  run.state.enemy.buffs.push({name:"攻撃UP"},{name:"防御UP"});
  assert.equal(run.use("2081").find(e=>e.kind==="manual-ability").damage.trace.intrinsicMultiplier,3.9);
  assert.throws(()=>run.use("200811"),/4ターン/);
  for(let i=0;i<3;i++)run.step();
  run.state.party[2].hp=0;
  const cast=run.use("200811");
  assert.equal(cast.find(e=>e.kind==="manual-ability").damage.trace.intrinsicMultiplier,6);
  assert.equal(cast.find(e=>e.effect==="party-charge").value,40);
  assert.equal(run.state.actionState.weaponCasts.readyOnTurn["200811"],15);
});

test("Mana Diver: Wild Magica checks 49/50, Overtrance waives both payments and expires after six turns", () => {
  for(const gauge of [49,50]){
    const run=trial("130401",["201851"]);
    run.state.party[0].charge=gauge;
    run.use("201851");
    assert.equal(run.state.party[0].charge,gauge===49?49:0);
    for(let i=0;i<2;i++)assert.deepEqual(run.step().events.filter(e=>e.kind==="normal"&&!e.actorPosition).map(e=>e.attackCount),gauge===49?[3]:[3,3]);
  }
  const r=trial("130401",["201871","201851"],20,[jobMain("1040416800")]);
  assert.throws(()=>r.use("201871"),/4ターン/);
  for(let i=0;i<3;i++)r.step();
  r.use("201871");
  r.use("201851");
  assert.equal(r.state.party[0].charge,100);
  assert.throws(()=>r.use("201871"),/再使用不可/);
  for(let i=0;i<6;i++){
    r.step(undefined,{},true);
    assert.equal(r.state.party[0].charge,100);
  }
  r.step(undefined,{},true);
  assert.equal(r.state.party[0].charge,0);
});

test("Chaos Ruler: shared timers, target-specific Uplift and Absorb only when the victim survives", () => {
  const r=trial("150301",["1520","7290"]);
  r.context.deck.protagonist.masterLevel=30;
  r.use("1520");
  r.use("7290");
  for(const key of ["1520","7290"])assert.equal(r.state.actionState.weaponCasts.readyOnTurn[key],5);
  assert.deepEqual(r.state.actionState.weaponDebuffs.map(b=>b.kind).filter(k=>/^(quick|random)(DA|TA)$/.test(k)).sort(),["quickTA","randomDA"]);
  assert.equal(applySharedEnemyDebuffs({},resolveEnemyDebuffs(r.state.actionState,1,0)).enemyDefenseDownPercent,25);
  const support=trial("150301",["977","200091"]);
  assert.throws(()=>support.use("977"),/選択/);
  support.use({kind:"weapon-ability",abilityId:"977",characterSlot:1});
  assert.equal(applyStats(support.state.actionState,1,1).normalBuffPercent,50);
  assert.equal(multiattackBuffs(support.state.actionState,1,1).da,35);
  assert.equal(multiattackBuffs(support.state.actionState,0,1).da,0);
  support.use("200091");
  assert.equal(enemyTurn(support).party[0].hp,support.state.party[0].hp-70);
  support.state.party[0].hp=50;
  assert.equal(enemyTurn(support).party[0].hp,0);
});

test("Apsaras: thunder checks specialties without using the robe, Higanbana consumes it and leaves Mirror intact", () => {
  const r=trial("190301",["608","200801"],20,[jobMain("1040217400")]);
  r.use("608");
  r.use("200801");
  assert.equal(r.state.actionState.weaponCasts.robe,4);
  assert.deepEqual(r.state.actionState.statBuffs.filter(b=>b.frame==="spearTA").map(b=>b.slot),[0,1,2]);
  assert.equal(applyStats(r.state.actionState,0,1).jobNormalAmpPercent,15);
  const both=trial("190301",["608","200111"],20,[jobMain("1040217400")]);
  both.use("608");
  both.use("200111");
  assert.equal(both.state.actionState.weaponCasts.robe,undefined);
  assert.equal(both.state.actionState.statBuffs.filter(b=>["higanStrength","higanEnmity"].includes(b.frame)).length,8);
  assert.deepEqual(both.state.actionState.statBuffs.filter(b=>b.frame==="higanResist").map(b=>[b.slot,b.amount]),[[0,50]]);
  assert.equal(both.state.actionState.statBuffs.find(b=>b.frame==="mirror").amount,2);
  const growth=trial("190301",["249"]);
  growth.use("249");
  growth.step();
  assert.equal(growth.state.actionState.statBuffs.find(b=>b.frame==="einherjar").amount,20);
  assert.equal(enemyTurn(growth).actionState.weaponCasts.einherjar,undefined);
});

test("Viking: Banahogg adds hits for a companion sword and applies single-sided defense only after damage", () => {
  for(const weapons of [[jobMain("1040016100")],[jobMain("1040016100"),jobMain("1040016100",2)]]){
    const v=trial("100401",["201661","51"],20,weapons);
    v.context.deck.protagonist.elementCode="1";
    v.use("51");
    assert.equal(multiattackBuffs(v.state.actionState,0,1).da,100);
    assert.equal(v.step("201661",{},false,"upside").events.find(e=>e.kind==="manual-ability").hitCount,weapons.length*2);
    assert.equal(applySharedEnemyDebuffs({},resolveEnemyDebuffs(v.state.actionState,1,0)).enemyDefenseDownPercent,25);
  }
});

test("Aether Bane: alternating casts raise levels without extending the original timer", () => {
  const run=trial("130301",["852"]);
  run.use("852");
  const first=run.state.actionState.weaponDebuffs.find(b=>b.kind==="aetherBane");
  assert.equal(first.count,1);
  run.step();
  run.use("class4-warlock:fixed:1");
  const next=run.state.actionState.weaponDebuffs.find(b=>b.kind==="aetherBane");
  assert.equal(next.count,2);
  assert.equal(next.expiresAt,first.expiresAt);
  for(let t=0;t<4;t++)run.step();
  run.use("852");
  assert.equal(run.state.actionState.weaponDebuffs.find(b=>b.kind==="aetherBane").count,3);
});

test("Paladin: Noblesse announces cover once for an all-party or random-hit special", () => {
  const r = trial("110401",["201701"]);
  Object.assign(r.setup.request.enemy, {name:"ユーズド・木人", attack:1000});
  r.state.enemy.attacks = true;
  r.use("201701");
  r.state.actionState.enemyCt.current = 3;
  const req = buildBattleTurnRequest(r.setup,r.state,"normal",{secondsPerTurn:15,characters:{}},undefined,false);
  const result = calculateBattleTurn(req, () => 0.5);
  for (const fixedMode of ["normal","overdrive"]) {
    const after = applyGeneratedTurn(r.state,result,[],{rollEnemyAttack:true,fixedMode,random:()=>0.5});
    const hits = after.events.filter(e=>e.kind==="enemy-damage");
    assert.equal(hits.length, fixedMode==="normal" ? 4 : 10);
    assert.ok(hits.every(e=>e.target===r.state.party[0].name));
    assert.equal(after.events.filter(e=>e.note==="ノブレス・プロテジー・全体かばう").length,1);
  }
});

test("Paladin: Noblesse barrier, Sacred per-hit reduction, resist prevents dispel and reflection spends a charge", () => {
  const r=trial("110401",["201701","201721"]);
  r.use("201701");
  assert.equal(r.state.party[0].shield.amount,10000);
  assert.equal(enemyTurn(r,{},500).party[0].shield.amount,9500);
  r.use("201721");
  assert.equal(enemyTurn(r,{},500).party[0].shield.amount,9500);
  const protectedHit=enemyTurn(r,{},30000);
  assert.equal(protectedHit.party[0].shield.amount,0);
  assert.equal(protectedHit.party[0].hp,r.state.party[0].hp);
  delete r.state.party[0].shield;
  assert.equal(enemyTurn(r,{},500,true).party[0].hp,r.state.party[0].hp-500);
  const resist=trial("110401",["201711","612"]);
  resist.use("201711");
  assert.match(incomingDispel(resist.state,resist.state.party[1],"downside",()=>0),/無効/);
  resist.state.party[0].charge=30;
  resist.use("612");
  assert.equal(resist.state.party[0].charge,0);
  assert.equal(applyStats(resist.state.actionState,0,1).defenseBuffPercent,70);
  const reflect=trial("110301",["90"]);
  reflect.use("90");
  const hit=enemyTurn(reflect);
  assert.equal(hit.party[0].hp,reflect.state.party[0].hp-75);
  assert.equal(hit.enemy.hp,reflect.state.enemy.hp-25);
});

test("Onmyoji commands: free recasts consume talismans exactly once and a new CA does not consume twice", () => {
  const r=trial("150401",["203435","203440"],20,[jobMain("1040908800")]);
  for(const n of [7,4,1,1]){
    r.use("203435");
    assert.equal(r.state.actionState.weaponCasts.talismans,n);
  }
  assert.equal(r.state.actionState.weaponDebuffs.find(b=>b.kind==="wyrmDefense").count,4);
  assert.throws(()=>r.use("203435"),/再使用/);
  r.use("203440");
  assert.ok(!r.state.actionState.weaponCasts.recastCharge);
  const twice=trial("150401",["203440"],20,[jobMain("1040908800")]);
  twice.use("203440");
  assert.equal(twice.state.actionState.weaponCasts.talismans,3);
  const turn=twice.step(undefined,{},true);
  assert.equal(turn.events.filter(e=>e.kind==="charge-attack"&&!e.actorPosition).length,2);
  assert.equal(turn.events.filter(e=>e.chargeCost===100&&!e.actorPosition).length,1);
  assert.equal(twice.state.actionState.weaponCasts.talismans,5);
  assert.ok(!twice.state.actionState.weaponCasts.recastCharge);
});

test("Onmyoji: realm 2 changes Execration to six hits and three dispels, then resets", () => {
  const r=trial("150401",["203443"]);
  const button=()=>battleAbility(r.state,r.state.party[0],1,r.context);
  assert.equal(button().action.abilityId,"203443");
  const hit=()=>r.use("203443").find(e=>e.kind==="manual-ability");
  assert.equal(hit().hitCount,2);
  assert.equal(r.state.actionState.weaponCasts.realm,1);
  for(let i=0;i<2;i++){
    const casts=r.state.actionState.weaponCasts;
    casts.talismans=7;
    delete casts.readyOnTurn["203443"];
    r.state.enemy.buffs=[1,2,3].map(n=>({name:"強化"+n}));
    assert.equal(hit().hitCount,i?6:2);
    assert.equal(r.state.enemy.buffs.length,i?0:2);
  }
  assert.equal(r.state.actionState.weaponCasts.realm,0);
  assert.equal(r.state.actionState.artifactTaken.remaining,18);
  assert.ok(r.state.actionState.weaponDebuffs.some(b=>b.kind==="seal"));
});

test("Bandit Tycoon: bounty controls gate echoes and is not required for onslaught", () => {
  const r=trial("140301",["200741","6009"]);
  r.state.enemy.bounty=6;
  r.step("6009",{},false,"upside");
  assert.equal(r.state.enemy.bounty,9);
  r.use("200741");
  assert.equal(applyStats(r.state.actionState,1,1).abilityNormalPursuitPercent,60);
  assert.equal(applySharedEnemyDebuffs({},resolveEnemyDebuffs(r.state.actionState,1,0)).enemyOnslaught,true);
  const smoke=trial("140301",["716"]);
  smoke.use("716");
  assert.ok(smoke.state.party.every(m=>m.veil));
  assert.equal(smoke.state.actionState.statBuffs.filter(b=>b.frame==="mirror").length,4);
});

test("Mariachi: paired harp grants Oratorio to all members and Pizzicato accumulates after normal attacks", () => {
  const r=trial("180401",["200791","203871"],20,[jobMain("1040800500"),jobMain("1040801400",2)]);
  r.context.deck.protagonist.elementCode="1";
  r.state.party[0].charge=100;
  r.use("200791");
  assert.equal(r.state.actionState.statBuffs.filter(b=>b.frame==="oratorio").length,4);
  r.use("class5-mariachi:fixed:1");
  r.use("203871");
  const turn=r.step();
  assert.equal(turn.events.filter(e=>e.abilityId==="pizzicato").length,1);
  assert.equal(r.state.actionState.weaponDebuffs.find(b=>b.kind==="tuning").count,2);
  assert.ok(r.state.events.some(e=>e.actor==="調律"&&e.amount===20000));
});

function banditTrial(ids = ["716", "6009"]) {
  return trial("140301", ids, 20, [jobMain("1040118000")], deck => {
    Object.assign(deck.protagonist, { elementCode: "1", masterLevel: 30, perfectionProofLevel: 6 });
    deck.summons = [{ position: "main", slot: 1, summonId: "2040425000", level: 150, uncapLevel: 4 },
      { position: "grid", slot: 2, summonId: "2040321000", level: 200, uncapLevel: 5 }];
  });
}

test("Bandit trial: each split action triggers one Springscape during cooldown and the TA buff precedes it", () => {
  const r = banditTrial(["203131", "203141", "6002"]);
  r.step("203131", { reactionSettings: { gambleBase: 1000 } }, false, "downside");
  assert.equal(r.state.enemy.bounty, 3);
  r.step("6002", {}, false, "upside");
  assert.equal(r.state.enemy.bounty, 6);
  const manual = r.use("203141").find(e => e.kind === "manual-ability");
  assert.equal(manual.hitCount, 7);
  assert.deepEqual(r.state.enemy.debuffs.map(b => b.status), ["1428", "1427", "1036_6"]);
  r.use({ kind: "summon", slot: "deck:grid:2" });
  const first = r.step().events.filter(e => !e.actorPosition && (e.kind === "normal" || e.abilityId === "chivalry"));
  assert.deepEqual(first.map(e => e.kind === "normal" ? e.bodyHitCount : e.hitCount), [3,7,3,7]);
  const count = () => r.state.actionState.weaponDebuffs.find(b => b.kind === "gizokuDefense").count;
  assert.equal(count(), 3);
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn["203141"], 7);
  const second = r.step().events.find(e => e.abilityId === "chivalry");
  assert.equal(count(), 4);
  const third = r.step(undefined, {}, false, "upside").events;
  assert.equal(third.find(e => e.kind === "normal").calculation.battleDamageEffects.enemySupplementalDamage, 0);
  const afterTA = third.find(e => e.abilityId === "chivalry");
  const afterSA = r.step().events.find(e => e.abilityId === "chivalry");
  assert.equal(afterTA.damage.trace.supplementalDamage - second.damage.trace.supplementalDamage, 10000);
  assert.equal(afterTA.damage.trace.supplementalDamage, afterSA.damage.trace.supplementalDamage);
  assert.equal(count(), 4);
});

test("Bandit trial: 148 Springscape hits at Lv3/5/6/7 fit a shared provisional curve within one damage", () => {
  const r = banditTrial(["203141"]);
  r.state.enemy.bounty = 5;
  const manual = r.use("203141").find(e => e.kind === "manual-ability").damage.trace;
  const auto = r.step().events.find(e => e.abilityId === "chivalry").damage.trace;
  assert.deepEqual(manual.attenuation.lines, auto.attenuation.lines);
  assert.equal(manual.intrinsicMultiplier, 1);
  assert.equal(auto.intrinsicMultiplier, 1);
  // The single-dagger normal hits after one DEF Down fix the uncapped scale independently.
  const normal = 35992.25;
  assert.deepEqual([1049,1022,974,951].map(r => Math.ceil(normal * r / 1000)), [37756,36785,35057,34229]);
  // Lv, Kerak turn (0 = two daggers only, null = main alone), DEF Down, dagger stacks, measured hits.
  for (const [lv, turn, down, stacks, hits] of [
    [3,null,0,0,[45571,44092,46957,47188]],
    [5,null,10,3,[94919,95208,97987,95671,96713,96308]],
    [5,null,20,3,[105810,106454,101296,101354,101237,105751]],
    [5,null,30,3,[110625,113908,113908,113238,113841,115248]],
    [5,null,40,3,[126894,122673,120954,124549,124315,123533]],
    [5,null,40,3,[124862,122283,122830,119156,126347,122986]],
    [5,null,40,3,[119781,123299,122361,126816,122595,122595]],
    [6,1,10,0,[94009,99551,96964,94655,96318,96780,97241]],
    [6,1,20,0,[107866,105199,107381,106007,106330,105360,109644]],
    [6,2,30,0,[116265,117100,117842,118650,118306,118518,118425]],
    [6,3,40,1,[132677,133183,132508,133062,132492,132661,132468]],
    [6,4,40,1,[132830,132781,132846,133128,132556,132749,133128]],
    [6,5,40,1,[132765,132903,132781,133008,132465,133275,132660]],
    [5,1,0,0,[92476,88277,91241,91653,90582,90994]],
    [5,1,10,0,[95926,97755,100043,98304,101420,98396]],
    [5,1,20,0,[109346,108945,105183,108305,111107,105903]],
    [5,2,30,0,[116710,118744,118744,114597,118488,115240]],
    [5,3,0,0,[90298,88886,88969,89467,88803,86063]],
    [3,0,0,0,[72278,71423,75171,70700]],
    [7,0,10,1,[99213,94106,93949,93949,98821,99606,95284,97170]],
    [7,0,20,1,[107013,106747,108162,109223,104537,103211,109930,104449]],
    [7,0,30,2,[136667,130247,135854,138211,133823,134798,133498,134229]],
    [7,0,40,2,[144553,144329,144560,144648,144715,144763,144235,144214]],
  ]) {
    // Fit the pre-cap scale separately for each grid. Search all 101 rolls, never adjust a single hit.
    const base = turn ? 92366.41823 * (100 + lv) / 106 * (237 + turn - 1 + stacks * 10 / 1.2) / 237
      : turn === 0 ? 78580 * (100 + lv) / 107 * (283 + stacks * 10) / 293
      : normal * .9 * 1.46 * 1.288 / 1.318 * (100 + lv) / 103 * (283 + stacks * 10) / 283;
    const stages = {
      commonPreAbilityDamage: base / 1.288 / 1.46 / (1 - down / 100),
      effectiveMultiplier: 1.46, fixedChargeDamage: 0, capPercent: 62,
      attenuation: auto.attenuation, amplificationPercent: 28.8,
      supplementalDamage: stacks * 10000, enemyDamageTakenAmplificationPercent: 0,
    };
    const candidates = Array.from({ length: 101 }, (_, i) => skillHit(stages, (950 + i) / 1000, 0));
    for (const hit of hits) assert.ok(candidates.some(n => Math.abs(n - hit) <= 1), String(hit));
  }
});

test("Bandit trial: Exo Maitrah Karuna stacks only after a protagonist TA and never on wind allies", () => {
  const r = banditTrial();
  const attack = mode => r.step(undefined, {}, false, mode).events.find(e => e.kind === "normal" && !e.actorPosition);
  assert.equal(attack("downside").attackCount, 1);
  assert.ok(!r.state.actionState.statBuffs?.some(b => b.frame.startsWith("mitrah")));
  for (const level of [1, 2, 3, 3]) {
    const event = attack("upside");
    assert.equal(event.attackCount, 3);
    const s = r.state.actionState;
    const bonuses = applyStats(s, 0, r.state.turn);
    assert.equal(bonuses.elementAttackPercent, level * 10);
    assert.equal(bonuses.enemySupplementalDamage, level * 10000);
    assert.ok(!s.statBuffs.some(b => b.slot !== 0 && b.frame.startsWith("mitrah")));
  }
});

test("Bandit trial: Exo Maitrah Karuna CA grants one dodge, including a double CA", () => {
  const r = banditTrial();
  r.use({ kind: "summon", slot: "deck:main:1" });
  const turn = r.step(undefined, {}, true);
  const charges = turn.events.filter(e => e.kind === "charge-attack" && !e.actorPosition);
  assert.equal(charges.length, 2);
  assert.equal(charges[0].damage.trace.intrinsicMultiplier, 5.5);
  assert.deepEqual(r.state.actionState.statBuffs.filter(b => b.frame === "dodgeOnce").map(b => b.status), ["1405_21"]);
});

test("Bandit trial: Bounty IV crossing Lv9 applies Snowball immediately and separates Surplus Bounty", () => {
  function fromEight(mode) {
    const r = banditTrial();
    for (let i = 0; i < 3; i++) r.step(undefined, {}, false, "upside");
    r.state.enemy.bounty = 8;
    const result = r.step("6009", {}, false, mode);
    return { r, result, trace: result.events.find(e => e.kind === "manual-ability").damage.trace };
  }
  const fail = fromEight("downside");
  const { r, result, trace } = fromEight("upside");
  assert.equal(fail.r.state.enemy.bounty, 8);
  assert.equal(r.state.enemy.bounty, 9);
  assert.equal(r.state.actionState.weaponCasts.surplus, 2);
  assert.deepEqual(r.state.enemy.debuffs.map(b => b.status), ["1036_9", "1036_2_2"]);
  assert.ok(result.events.some(e => e.name === "トレハンプラスLv0→2"));
  assert.equal(trace.intrinsicMultiplier, 5);
  assert.equal(trace.supplementalDamage - fail.trace.supplementalDamage, 100000);
  // Common fitted pre-Bounty normal hit from 23 Lv7 and 19 Lv8 hits, with three dagger stacks.
  for (const [run, plus, rolls, observed] of [
    [fail.r, 0, [996,1022,989], [105821,107801,105289]],
    [r, 2, [977,952], [205064,203143]],
    [r, 4, [1025,1041,1001,1008,977,1033], [208752,209981,206908,207445,205064,209366]],
    [r, 5, [976], [204987]],
  ]) {
    run.state.actionState.weaponCasts.surplus = plus;
    const mc = run.step().events.find(e => e.kind === "normal" && !e.actorPosition);
    const effects = mc.calculation.battleDamageEffects;
    const flat = effects.enemySupplementalDamage + effects.supportSkillSupplementalDamage;
    assert.equal(flat, plus ? 130000 : 30000);
    const base = 70486.5 * (1 + run.state.enemy.bounty / 100);
    assert.deepEqual(rolls.map(roll => finalizeNormalAttackHit(base * roll / 1000, 100, {
      randomTargetHitCount: 1, postAttenuationPercent: 0, supplementalDamagePerHit: flat, beforePursuitRounding: "ceil",
    })), observed);
  }
});

test("Bandit trial: the triggering TA is unchanged and The Sun's second action receives a single stack", () => {
  const r = banditTrial();
  r.use({ kind: "summon", slot: "deck:grid:2" });
  const attacks = r.step(undefined, {}, false, "upside").events.filter(e => e.kind === "normal" && !e.actorPosition);
  assert.deepEqual(attacks.map(e => e.attackCount), [3, 3]);
  const elements = attacks.map(e => e.calculation.baseDamage.stages.find(s => s.stage === "elemental-attack").totalPercent);
  assert.equal(elements[1] - elements[0], 10);
  assert.deepEqual(attacks.map(e => e.calculation.battleDamageEffects.enemySupplementalDamage), [0, 10000]);
  const next = r.step().events.find(e => e.kind === "normal" && !e.actorPosition);
  assert.equal(next.calculation.battleDamageEffects.enemySupplementalDamage, 20000);
});

function mariachiTrial(equipped) {
  return trial("180401", equipped ? ["203871"] : [], 20, [jobMain("1040805100"), jobMain("1040812000", 2)], deck => {
    Object.assign(deck.protagonist, { elementCode: "1", completedJobIds: ["250201"] });
    deck.summons = [
      { position: "main", slot: 1, summonId: "2040425000", level: 150, uncapLevel: 4 },
      { position: "grid", slot: 2, summonId: "2040321000", level: 200, uncapLevel: 5 },
    ];
  });
}

test("Mariachi trial: Sombrero spends once before two actions, Pizzicato requires a slot and ignores cooldown", () => {
  for (const equipped of [false, true]) {
    const r = mariachiTrial(equipped);
    r.state.party[0].charge = 30;
    r.use("class5-mariachi:fixed:1");
    r.use({ kind: "summon", slot: "deck:grid:2" });
    const first = r.step(undefined, {}, false, "upside");
    const hits = first.events.filter(e => !e.actorPosition && (e.kind === "normal" || e.abilityId === "pizzicato"));
    assert.deepEqual(hits.map(e => e.abilityId ?? e.kind), equipped
      ? ["normal", "pizzicato", "normal", "pizzicato"] : ["normal", "normal"]);
    assert.deepEqual(first.events.filter(e => e.chargeCost === 30).map(e => e.value), [0]);
    assert.equal(r.state.party[0].charge, 94);
    const tuning = () => r.state.actionState.weaponDebuffs?.find(b => b.kind === "tuning")?.count ?? 0;
    assert.equal(tuning(), equipped ? 2 : 0);
    assert.equal(r.state.actionState.weaponCasts.notes.hope, 0);
    if (!equipped) continue;
    r.use("203871");
    assert.equal(tuning(), 3);
    r.step();
    assert.equal(tuning(), 4);
    assert.equal(r.state.actionState.weaponCasts.notes.hope, 1);
    assert.equal(r.state.actionState.weaponCasts.readyOnTurn["203871"], 9);
    r.use({ kind: "summon", slot: "deck:main:1" });
    const third = r.step(undefined, {}, true, "upside");
    assert.deepEqual(third.events.filter(e => e.chargeCost === 30).map(e => e.value), [70]);
    assert.ok(!third.events.some(e => !e.actorPosition && e.kind === "charge-attack"));
    assert.equal(tuning(), 5);
    assert.equal(r.state.actionState.weaponCasts.recastCharge, true);
  }
});

test("Mariachi trial: after two CAs even zero gauge allows Pizzicato but not the party buff", () => {
  const r = mariachiTrial(true);
  r.use({ kind: "summon", slot: "deck:main:1" });
  const first = r.step(undefined, {}, true);
  const attacks = first.events.filter(e => e.kind === "charge-attack" && !e.actorPosition);
  assert.equal(attacks.length, 2);
  assert.ok(attacks[1].damage.trace.commonPreAbilityDamage > attacks[0].damage.trace.commonPreAbilityDamage);
  const buffs = r.state.actionState.statBuffs.filter(b => b.frame === "forgedAttack");
  assert.deepEqual(buffs.map(b => [b.slot, b.amount, b.expiresOnTurn]), [[0, 15, 5]]);
  assert.equal(r.state.party[0].charge, 0);
  r.use("class5-mariachi:fixed:1");
  const second = r.step();
  assert.ok(!second.events.some(e => e.chargeCost === 30));
  assert.equal(second.events.filter(e => e.abilityId === "pizzicato").length, 1);
  assert.equal(r.state.party[0].charge, 13);
  assert.equal(r.state.actionState.weaponDebuffs.find(b => b.kind === "tuning").count, 1);
});

test("Elysian: song defense does not stack with Mist, Abyss boosts multiattack, Revitalize only restores charge at full HP", () => {
  const r=trial("180301",["3327","1600","3335"],20,[jobMain("1040800500")]);
  r.context.deck.protagonist.elementCode="1";
  r.step("3327",{},false,"upside");
  const down=()=>applySharedEnemyDebuffs({},resolveEnemyDebuffs(r.state.actionState,1,0),"1").enemyDefenseDownPercent;
  assert.equal(down(),35);
  r.step("1600",{},false,"upside");
  assert.equal(down(),45);
  r.use("3335");
  assert.equal(multiattackBuffs(r.state.actionState,1,1).da,80);
  const regen=trial("180301",["3334"]);
  regen.state.party[1].hp-=1000;
  const before=regen.state.party[1].hp;
  regen.use("3334");
  regen.step();
  assert.equal(regen.state.party[1].hp,before+295); // Recipient ring: healing +18%.
  assert.ok(regen.state.events.some(e=>e.actor==="活性"&&e.note.includes("5%")));
});

test("Chrysaor: auxiliary charge profile switches independently of Blade Swap bonuses", () => {
  const main = jobMain("1040016100"), sub = jobMain("1040908800",2);
  const make = (paired, ids) => {
    const run = trial("300301",ids,20,paired ? [main,sub] : [main]);
    run.context.deck.protagonist.elementCode = "1";
    run.state.party[0].charge = 0;
    return run;
  };
  for (const paired of [false,true]) {
    const run = make(paired,["200511","200561"]);
    assert.equal(run.use("200561").filter(e=>e.kind==="manual-ability").length,paired ? 2 : 1);
    assert.equal(run.state.party[0].charge,paired ? 40 : 20);
    run.use("200511");
    const buffs = run.state.actionState.allyBuffs;
    assert.equal(mitigateHit(100,buffs[0],1,0).damage,paired ? 24 : 60);
    assert.equal(mitigateHit(100,buffs[1],1,0).damage,60);
    assert.equal(mitigateHit(100,buffs[0],2,0).damage,100);
    if (!paired) assert.throws(()=>make(false,["200541"]).use("200541"),/第2枠/);
  }
  const dual = make(true,["200521","200541"]);
  dual.use("200521");
  dual.use("200541");
  const attack = () => {
    dual.state.party[0].charge = 100;
    return dual.step(undefined,{},true).events.filter(e=>e.kind==="charge-attack" && !e.actorPosition);
  };
  const first = attack();
  assert.equal(first.length,2);
  assert.notEqual(first[0].name,first[1].name);
  assert.equal(first[1].damage.trace.damageContributions.bladeSwap,undefined);
  assert.equal(multiattackBuffs(dual.state.actionState,0,2).ta,100);
  dual.use("class4-chrysaor:fixed:1");
  const second = attack();
  assert.deepEqual(second.map(e=>e.name),[first[1].name,first[1].name]);
  assert.equal(second[0].damage.trace.damageContributions.bladeSwap,20);
  assert.equal(second[1].damage.trace.damageContributions.bladeSwap,undefined);
  assert.equal(applyStats(dual.state.actionState,0,3).jobSupplementalDamage,20000);
  assert.equal(attack().length,1);
  assert.equal(applyStats(dual.state.actionState,0,4)?.jobSupplementalDamage,undefined);
});

test("Glory and Soldier inherit energy, ammunition and Trine from EX I",()=>{
  const blade = trial("230301",["7211","7216"],20,[jobMain("1040016100")]);
  blade.use("ex2-the-glory:fixed:1");
  blade.use("7211");
  assert.equal(blade.state.actionState.weaponCasts.bladeEnergy,12);
  blade.state.party[0].charge=30;
  blade.use("7216");
  assert.equal(blade.state.party[0].charge,0);
  assert.equal(blade.state.actionState.weaponCasts.bladeEnergy,15);
  const gun = trial("240301",["7221","7222"],20,[jobMain("1040502500")]);
  gun.use("7221");
  assert.equal(gun.step().events.find(e=>e.kind==="normal"&&!e.actorPosition).attackCount,3);
  assert.equal(gun.state.actionState.weaponCasts.ammo.left,3);
  gun.use("7222");
  assert.equal(gun.state.actionState.weaponCasts.ammo.left,6);
});

test("Doctor: adrenaline switches after two turns, short stops gains for three turns, pills activate on T4",()=>{
  const r=trial("200301",["7200","200471"]);
  r.use("200471");
  r.use("7200");
  for(let turn=1;turn<=7;turn++){
    const action=r.state.actionState;
    assert.equal(applyStats(action,1,turn)?.normalBuffPercent ?? 0,turn>=4&&turn<=6?50:0);
    for(const m of r.state.party) m.charge=0;
    r.step();
    if(turn<3)assert.ok(r.state.party[0].charge>=20);
    else if(turn<6)assert.deepEqual(r.state.party.map(m=>m.charge),[0,0,0,0]);
    else assert.ok(r.state.party[0].charge>0);
  }
});

test("Doctor: Primary Care repeats only on the selected ally, Nutrients raises the cap",()=>{
  const r=trial("200301",["202691","200451"]);
  const care={kind:"weapon-ability",abilityId:"202691",characterSlot:1};
  assert.throws(()=>r.use({...care,characterSlot:0}),/主人公以外/);
  r.use(care);
  assert.ok(!r.order.includes(1));
  assert.equal(applyStats(r.state.actionState,1,1).defenseBuffPercent,100);
  assert.equal(multiattackBuffs(r.state.actionState,1,1).da,100);
  for(let i=0;i<10;i++)r.step();
  Object.assign(r.state.party[1],{hp:1000,maxHp:20000,debuffs:[{name:"A"},{name:"B",removable:false}]});
  r.use("200451");
  r.use(care);
  assert.equal(r.state.party[1].hp,12000);
  assert.deepEqual(r.state.party[1].debuffs.map(d=>d.name),["B"]);
});

test("Doctor: High Immunity consumes one potion, blocks multiple hits and never underflows",()=>{
  const r=trial("200301",["202711"]);
  r.state.items.curePotion=0;
  assert.throws(()=>r.use("202711"),/ポーション/);
  r.state.items.curePotion=1;
  r.use("202711");
  assert.equal(r.state.items.curePotion,0);
  assert.equal(enemyTurn(r).party[0].hp,r.state.party[0].hp);
  r.step();
  assert.ok(enemyTurn(r).party[0].hp<r.state.party[0].hp);
});

test("Tormentor: Devotion redirects a single attack for one turn with three turns of defense",()=>{
  const r=trial("260301",["200621"]);
  r.use(commandUse("ex2-tormentor:fixed:1","smoke"));
  r.use({kind:"weapon-ability",abilityId:"200621",characterSlot:2});
  assert.equal(applyStats(r.state.actionState,2,1).defenseBuffPercent,10);
  assert.ok(!r.order.includes(1));
  r.step();
  assert.equal(applyStats(r.state.actionState,2,2).defenseBuffPercent,10);
  assert.ok(!r.state.actionState.statBuffs.some(b=>b.frame==="devotion"));
});

test("Relic Buster: Blitz Raid pays before checking sword TA and gun follow-up, including the last cell",()=>{
  for(const gun of [false,true]){
    const r=trial("450301",["201101"],20,[jobMain(gun?"1040502500":"1040016100")]);
    r.context.deck.protagonist.elementCode="1";
    r.state.party[0].charge=0;
    assert.throws(()=>r.use("201101"),/マシンセル/);
    const blitz = fullAutoOrder(r.state.party.slice(0,1),r.context).filter(a=>a.index===1);
    assert.equal(blitz.length,1);
    assert.equal(autoAction(r.state,r.context,blitz[0]),undefined);
    r.use("class4-relic-buster:fixed:1");
    assert.equal(autoAction(r.state,r.context,blitz[0]).abilityId,"201101");
    for(const left of [3,1,0]){
      const result=r.step("201101");
      assert.equal(r.state.turn,1);
      assert.equal(r.state.actionState.weaponCasts.cells,left);
      const attacks=result.events.filter(e=>e.kind==="normal");
      assert.deepEqual(attacks.map(e=>e.actorPosition),[0]);
      assert.equal(result.events.filter(e=>e.abilityId==="machine").length,Number(gun&&left>0));
      if(!gun&&left>0)assert.equal(attacks[0].attackCount,3);
    }
    assert.throws(()=>r.use("201101"),/マシンセル/);
    assert.ok(r.state.party[0].charge>0);
    assert.equal(r.state.actionState.weaponCasts.readyOnTurn["201101"],1);
  }
});

test("Wrestler: Tag Team executes one normal action per living frontliner and preserves turn effects",()=>{
  const r=trial("160301",["7228"],20,[jobMain("1040612700")]);
  r.context.deck.protagonist.elementCode="1";
  r.state.party.forEach(m=>m.charge=0);
  r.use("class4-wrestler:fixed:1");
  const before=structuredClone(r.state.actionState.weaponCasts.counter);
  const result=r.step("7228");
  assert.deepEqual(result.events.filter(e=>e.kind==="normal").map(e=>e.actorPosition),[0,1,2,3]);
  assert.equal(result.events.find(e=>e.actorPosition===2&&e.kind==="normal").bodyHitCount,9);
  assert.equal(r.state.turn,1);
  assert.deepEqual(r.state.actionState.weaponCasts.counter,before);
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn["7228"],16);
  assert.ok(r.state.party[0].charge>0 && r.state.party[1].charge>0);
  assert.throws(()=>r.use("7228"),/使用/);
});

test("Ogre EX: Fighting Spirit honors 200% gauges before and after the gain modifier",()=>{
  for (const job of ["220201","220301","270301","100301"]) {
    for (const start of [90,150,195]) {
      const boost=job!=="220201"&&start===150;
      const r=trial(job,boost?["270","4100"]:["4100"]);
      const cap=job==="100301"?100:200;
      if(start>cap)continue;
      r.state.party[0].charge=start;
      if(boost)r.use("270");
      r.use("4100");
      assert.equal(r.state.party[0].charge,Math.min(cap,start+(boost?34:20)+(job==="270301"?2:0)),job+" at "+start);
    }
  }
});

test("Wrestler: a recast of Single-Line Stance leaves a valid counter state",()=>{
  const r=trial("160301",["390"]);
  r.use("class4-wrestler:fixed:1");
  r.use("390");
  const expires=r.state.actionState.weaponCasts.counter.expires;
  delete r.state.actionState.weaponCasts.readyOnTurn["390"];
  r.use("390");
  assert.equal(r.state.actionState.weaponCasts.counter.count,7);
  r.step();
  assert.equal(r.state.actionState.weaponCasts.counter.expires,expires);
});

test("Surplus Hype: Lv4 reapplication grants a separate protected 20%, only regular Hype extends",()=>{
  const r=trial("270301",[],20,[jobMain("1040814500")],d=>d.protagonist.masterLevel=30);
  r.step();
  r.state.actionState.statBuffs=[0,1].map(slot=>({frame:"hype",status:"",slot,amount:slot?3:4,expiresOnTurn:8}));
  r.use("ex2-rising-force:fixed:1");
  const rows=()=>r.state.actionState.statBuffs;
  const hype=()=>rows().find(b=>b.frame==="hype"&&!b.slot);
  const extra=()=>rows().filter(b=>b.frame==="hypePlus");
  assert.deepEqual(extra().map(b=>[b.slot,b.expiresOnTurn]),[[0,4]]);
  assert.equal(hype().expiresOnTurn,8);
  assert.equal(applyStats(r.state.actionState,0,2).uniqueBuffPercent,120);
  assert.equal(applyStats(r.state.actionState,1,2).uniqueBuffPercent,100);
  r.state.party[0].charge=100;
  r.step(undefined,{},true);
  assert.equal(hype().expiresOnTurn,10);
  assert.equal(extra()[0].expiresOnTurn,4);
  const hero=r.state.party[0];
  for (const cut of [true,false]) {
    incomingDispel(r.state,hero,"downside",()=>0.5,cut);
    assert.equal(hype().expiresOnTurn,10);
    assert.equal(extra().length,1);
  }
  checkRotation(r);
  r.step();
  assert.equal(extra().length,0);
  assert.equal(applyStats(r.state.actionState,0,4).uniqueBuffPercent,100);
  incomingDispel(r.state,r.state.party[0],"downside",()=>0.5,true);
  assert.equal(hype().expiresOnTurn,9);
});

test("Surplus Hype: Wrestler and Mad Vitality distinguish first Lv4 from reapplication",()=>{
  const r=trial("160301",["6131"]);
  r.use("6131");
  const extra=run=>run.state.actionState.statBuffs.filter(b=>b.frame==="hypePlus");
  r.step(undefined,{},false,"upside");
  assert.equal(extra(r).length,0);
  r.step();
  assert.equal(extra(r).length,1);
  r.step();
  assert.equal(extra(r).length,1);
  const d=trial("200301",["200461"]);
  const mad={kind:"weapon-ability",abilityId:"200461",characterSlot:1};
  d.step(mad,{},false,"upside");
  assert.equal(extra(d).length,0);
  for(let i=0;i<3;i++)d.step();
  d.use(mad);
  assert.deepEqual(extra(d).map(b=>[b.slot,b.expiresOnTurn]),[[1,6]]);
  assert.equal(applyStats(d.state.actionState,1,4).uniqueBuffPercent,120);
});

test("Wrestler: counter addition checks cast order and damage interrupts Hype growth",()=>{
  const first="class4-wrestler:fixed:1";
  for(const before of [true,false]){
    const r=trial("160301",["390","6131"]);
    for(const id of before?["390",first]:[first,"390"])r.use(id);
    assert.equal(r.state.actionState.weaponCasts.counter.count,before?3:5);
    r.use("6131");
    r.step();
    assert.equal(applyStats(r.state.actionState,0,2).uniqueBuffPercent,10);
    r.step();
    assert.equal(applyStats(r.state.actionState,0,3).uniqueBuffPercent,30);
    assert.ok(!enemyTurn(r).actionState.statBuffs.some(b=>b.frame==="spirit"));
  }
});

test("Sumo: Storm consumes maximum HP, rejects 25% and expires after three attacks",()=>{
  const r=trial("160401",["203531"]);
  const mc=r.state.party[0];
  mc.maxHp=10000;
  mc.hp=2500;
  assert.throws(()=>r.use("203531"),/HP/);
  mc.hp=6000;
  r.use("203531");
  assert.equal(r.state.party[0].hp,3500);
  const a=applyStats(r.state.actionState,0,3);
  assert.equal(a.jobNormalAmpPercent,20);
  assert.equal(a.damageCapPercent,20);
  assert.equal(applyStats(r.state.actionState,0,4),undefined);
});

test("Soldier: Fortitude and Rations affect separate targets, Commando checks HP strictly below 25%",()=>{
  const r=trial("240301",["200591","202571"],20,[jobMain("1040502500")]);
  r.use("200591");
  r.use("202571");
  assert.equal(applyStats(r.state.actionState,0,1).jobNormalAmpPercent,10);
  assert.equal(applyStats(r.state.actionState,1,1).jobNormalAmpPercent,undefined);
  assert.equal(applyStats(r.state.actionState,1,1).damageCapPercent,10);
  for(const ally of r.state.party)assert.equal(rhomphaiaEffects(r.state.actionState,ally.slot,1).criticalDamageBonusPercent,30);
  r.step();
  for(const hp of [251,350]){
    const s=trial("240301",["202581"],20,[jobMain("1040502500")]);
    s.use("202581");
    Object.assign(s.state.party[0],{maxHp:1000,hp});
    const next=enemyTurn(s,{},hp===251?500:100);
    assert.equal(next.party[0].hp,hp===251?1:250);
    assert.equal(next.actionState.allyBuffs?.[0]?.["6107"]?.expiresOnTurn,hp===251?4:undefined);
  }
});

test("Monk: damage before Dispel, Bulwark and Rock buffs, Fervor forces eight Mantra hits",async()=>{
  const {calculateTurnEndWeaponAbilities}=await import("../../../packages/battle/weaponAutomaticAbilities.ts");
  const r=trial("430301",["200931","200941"]);
  r.state.enemy.buffs=[{name:"A"},{name:"B"}];
  const skills=r.use("200931");
  assert.equal(skills.find(e=>e.kind==="manual-ability").hitCount,4);
  assert.ok(skills.findIndex(e=>e.effect==="dispel")>skills.findIndex(e=>e.kind==="manual-ability"));
  assert.equal(r.state.enemy.buffs.length,1);
  r.use("200941");
  assert.equal(applyStats(r.state.actionState,0,2).defenseBuffPercent,100);
  const t=trial("430301",["200951","203061"]);
  t.use("200951");
  assert.equal(applyStats(t.state.actionState,0,1).abilityNormalPursuitPercent,25);
  t.use("203061");
  assert.equal(t.state.actionState.weaponCasts.martialLevel,2);
  for(let i=0;i<3;i++){
    const req=buildBattleTurnRequest(t.setup,t.state,"downside",{secondsPerTurn:15,characters:{}},undefined,false);
    const result=t.step();
    const end=calculateTurnEndWeaponAbilities({...req.calculation,...result.weaponTurnEnd});
    assert.equal(end.events.find(e=>e.name==="武芸百般").hitCount,8);
    assert.equal(result.weaponTurnEnd.battleEffects.jobAbilitySupplemental,50000);
    assert.equal(t.state.actionState.weaponCasts.martialLevel,i+3);
  }
  assert.equal(t.step().weaponTurnEnd?.weaponSkillState?.fervor,undefined);
});

test("Monk: Revival consumes undying once, clears only red cooldowns and Diligence requires Lv5",()=>{
  const r=trial("430301",["200931","203031"]);
  r.use("200931");
  r.use("203031");
  assert.equal(r.step().events.find(e=>e.abilityId==="revival").hitCount,4);
  r.state.party[0].hp=100;
  r.state.party[0].debuffs=[{name:"A"},{name:"B",removable:false}];
  const next=enemyTurn(r,{},300);
  assert.equal(next.party[0].hp,next.party[0].maxHp);
  assert.equal(next.party[0].charge,100);
  assert.deepEqual(next.party[0].debuffs.map(b=>b.name),["B"]);
  assert.equal(next.actionState.weaponCasts.readyOnTurn["200931"],undefined);
  assert.ok(!next.actionState.statBuffs.some(b=>["revival","endure"].includes(b.frame)));
  assert.throws(()=>r.use("203031"),/再使用|使用済/);
  const d=trial("430301",["203041"]);
  assert.throws(()=>d.use("203041"),/武芸/);
  d.use("class4-monk:fixed:1");
  d.state.actionState.weaponCasts.martialLevel=5;
  d.use("203041");
  assert.equal(d.state.actionState.weaponCasts.martialLevel,5);
  assert.equal(applyStats(d.state.actionState,0,1).defenseBuffPercent,150);
  d.step();d.step();
  assert.ok(enemyTurn(d).events.some(e=>e.note?.includes("孜孜忽忽・被ダメージ")));
});

test("Lumberjack: Leaf Burning replaces a normal barrier, stops stacking when broken, keeps previous boosts",()=>{
  const r=trial("410301",["200861","202851"]);
  r.state.party[0].shield={amount:10000,expiresOnTurn:99};
  r.use("200861");
  r.use("202851");
  assert.equal(r.state.party[0].shield.amount,4000);
  Object.assign(r.state.party[1],{hp:100,maxHp:10000});
  r.step();
  assert.equal(r.state.party[1].hp,1100);
  assert.equal(applyStats(r.state.actionState,1,2).uniqueBuffPercent,4);
  const broken=enemyTurn(r,{},5000);
  assert.equal(applyStats(broken.actionState,1,3).defenseBuffPercent,4);
  r.state.enemy.attacks=false;
  while(r.state.turn<6)r.step();
  assert.equal(applyStats(r.state.actionState,1,6).defenseBuffPercent,20);
  assert.match(incomingDispel(r.state,r.state.party[1],"downside",Math.random),/ガード/);
  assert.equal(applyStats(r.state.actionState,1,6).defenseBuffPercent,20);
  assert.throws(()=>r.use("202851"),/再使用/);
});

test("Lumberjack: a Chop after each normal attack affects later allies in the same turn",()=>{
  for (const [double,ta] of [[false,94],[false,95],[true,90]]) {
    const r=trial("410301",["202861"]);
    r.use("class4-lumberjack:fixed:1");
    if(double) (r.state.actionState.statBuffs??=[]).push({slot:0,frame:"highDouble",amount:1,status:"6107",expiresOnTurn:2});
    const t=r.step(undefined,{characters:{1:{rates:{doubleAttackRatePercent:0,tripleAttackRatePercent:ta}}}});
    const stacks=double?2:1;
    assert.equal(r.state.actionState.statBuffs.find(b=>b.slot===1&&b.frame==="woodpile").amount,stacks);
    assert.equal(t.events.find(e=>e.actorPosition===1&&e.kind==="normal").attackCount,ta+5*stacks>=100?3:1);
  }
});

test("Rising Force: a new Feedback stack affects the charge caster's next attack immediately",()=>{
  const r=trial("270301",[],20,[jobMain("1040814500")]);
  r.step();
  (r.state.actionState.statBuffs??=[]).push({slot:1,frame:"highDouble",amount:1,status:"6107",expiresOnTurn:3});
  r.state.party[1].charge=100;
  const t=r.step(undefined,{characters:{1:{rates:{doubleAttackRatePercent:0,tripleAttackRatePercent:95}}}},true);
  assert.equal(t.events.filter(e=>e.kind==="charge-attack"&&e.actorPosition===1).length,1);
  assert.equal(t.events.find(e=>e.kind==="normal"&&e.actorPosition===1).attackCount,3);
  assert.equal(r.state.actionState.statBuffs.find(b=>b.frame==="feedback"&&b.slot===1).amount,1);
});

test("Lumberjack: Chop stacks on manual cast and normal follow-up, Melody adds echo then double strike",()=>{
  const r=trial("410301",["202861","202841"]);
  assert.equal(r.use("202861").find(e=>e.kind==="manual-ability").hitCount,3);
  assert.equal(multiattackBuffs(r.state.actionState,1,1).da,10);
  r.use("class4-lumberjack:fixed:1");
  for(let cast=1;cast<=3;cast++){
    while(r.state.turn<1+8*(cast-1))r.step();
    r.use("202841");
    const a=applyStats(r.state.actionState,1,r.state.turn);
    assert.equal(a.jobNormalAmpPercent,20);
    assert.equal(a.abilityNormalPursuitPercent,cast===1?undefined:20);
    const turn=r.step();
    assert.equal(turn.events.filter(e=>e.kind==="normal"&&!e.actorPosition).length,cast===3?2:1);
    assert.equal(turn.events.filter(e=>e.abilityId==="chop").length,cast===1?1:0);
  }
  assert.equal(multiattackBuffs(r.state.actionState,1,18).ta,25);
  assert.equal(applyStats(r.state.actionState,1,18).damageCapPercent,10);
});

test("Tormentor: Thousand Cuts rolls once per special, before dodge, then expires after two turns", () => {
  const r = trial("260301", ["202621"]);
  Object.assign(r.setup.request.enemy, {name:"ユーズド・木人", attack:1000});
  r.state.enemy.attacks = true;
  r.use("202621");
  const special = (fixedMode, roll) => {
    r.state.actionState.enemyCt.current = 3;
    const req = buildBattleTurnRequest(r.setup,r.state,"normal",{secondsPerTurn:15,characters:{}},undefined,false);
    const result = calculateBattleTurn(req, () => 0.5);
    let calls = 0;
    const after = applyGeneratedTurn(r.state,result,[],{rollEnemyAttack:true,fixedMode,random:() => calls++ === 0 ? roll : 0.6});
    assert.equal(after.actionState.enemyCt.current,0);
    return after.events.filter(e => e.id >= r.state.nextEventId);
  };
  for (const mode of ["normal","overdrive"]) {
    const missed = special(mode, 0.4999);
    assert.equal(missed.filter(e => e.kind === "enemy-damage").length,0);
    assert.equal(missed.filter(e => e.note?.includes("サウザンド・スライス・命中率DOWN")).length,1);
    assert.ok(!missed.some(e => e.note?.includes("回避")));
    assert.equal(special(mode, 0.5).filter(e => e.kind === "enemy-damage").length,mode === "normal" ? 4 : 10);
  }
  r.step();
  assert.equal(special("normal", 0).filter(e => e.kind === "enemy-damage").length,0);
  r.step();
  assert.equal(special("normal", 0).filter(e => e.kind === "enemy-damage").length,4);
});

test("Onmyoji, Sumo and Tormentor: limited amplification starts after the casting hits and expires by hit or by turn",()=>{
  for(const [job,id,remaining,percent,turns] of [["150401","203443",6,30,1],["160401","203521",6,30,1],["260301","202621",20,10,2]]){
    const r=trial(job,[id]);
    const snapshot=structuredClone(r.state);
    const cast=r.step(id);
    const initial=applyGeneratedTurn(snapshot,cast,[{kind:"manual-ability",actorPosition:0,damage:100}]);
    assert.equal(initial.enemy.hp,snapshot.enemy.hp-100);
    assert.equal(initial.actionState.artifactTaken.remaining,remaining);
    const turn=r.step();
    const hits=Array.from({length:remaining+1},()=>({kind:"damage",actorPosition:0,damage:100,artifactDamage:100+percent}));
    const after=applyGeneratedTurn(initial,turn,hits);
    assert.equal(after.enemy.hp,initial.enemy.hp-(100+percent)*remaining-100);
    assert.equal(after.actionState.artifactTaken,undefined);
    if(turns===2){
      assert.equal(r.state.actionState.artifactTaken.remaining,20);
      r.step();
    }
    assert.equal(r.state.actionState.artifactTaken,undefined);
    const immune=trial(job,[id]);
    immune.use(id,{debuffSettings:{immune:1}});
    assert.equal(immune.state.actionState.artifactTaken,undefined);
  }
});

test("Tormentor: Mortal Venom triggers after attacks at Execution 5, doubles at 7, and caps toxin stacks",()=>{
  const r=trial("260301",["202601"]);
  r.use(commandUse("ex2-tormentor:fixed:1","morale"));
  for(const level of [4,5,7]){
    r.state.actionState.weaponCasts.execution=level;
    delete r.state.actionState.weaponCasts.readyOnTurn["202601"];
    assert.equal(r.use("202601").filter(e=>e.kind==="manual-ability").length,level===7?2:1);
    const turn=r.step();
    assert.equal(turn.events.filter(e=>e.abilityId==="mortalVenom").length,level===4?0:level===5?1:2);
  }
  assert.equal(r.state.actionState.weaponDebuffs.find(b=>b.kind==="toxicosis").count,7);
  assert.ok(r.state.events.some(e=>e.actor==="劇毒"&&e.amount===70000));
  r.step();r.step();
  assert.equal(r.state.actionState.weaponDebuffs.find(b=>b.kind==="toxicosis").count,10);
  assert.equal(r.state.actionState.weaponDebuffs.find(b=>b.kind==="toxinDefense").count,8);
});

test("Tormentor: Barbed Wire takes a snapshot of gear uses independent of remaining stock",()=>{
  for(const [uses,cap] of [[0,1],[1,2],[5,2],[6,3],[11,4],[21,5]]){
    const r=trial("260301",["200651"]);
    if(uses){
      r.use(commandUse("ex2-tormentor:fixed:1","morale"));
      r.state.actionState.weaponCasts.gearUses=uses;
    }
    r.use("200651");
    r.state.actionState.weaponCasts.gearUses=25;
    r.step();
    assert.ok(r.state.events.some(e=>e.actor==="牢問"&&e.amount===cap*100000));
  }
});

test("Nekomancer: Catnip reports the actual MP restored after passive regeneration", () => {
  for (const mp of [8,12,15]) {
    const r=trial("250301",["202261"]);
    r.use("202261");
    r.state.actionState.weaponCasts.mystic.mp=mp;
    r.state.party[0].charge=100;
    r.step();
    const restored=Math.min(5,Math.max(0,14-mp));
    assert.equal(r.state.actionState.weaponCasts.mystic.mp,Math.min(15,mp+6));
    assert.ok(r.state.events.some(e=>e.actor==="木天蓼" && e.note.includes("MP＋"+restored+"・")));
  }
});

test("Nekomancer: MP checks, Scratch consumes one action and Catnip recovers at turn end",()=>{
  const r=trial("250301",["202251","202271"]);
  r.use("202251");
  assert.equal(r.state.actionState.weaponCasts.mystic.mp,10);
  assert.equal(r.state.party[2].shield.amount,5000);
  assert.throws(()=>r.use("202271"),/MP15/);
  const s=trial("250301",["202271","202261"]);
  s.use("202271");
  assert.equal(s.state.actionState.weaponCasts.mystic.mp,0);
  assert.equal(applyStats(s.state.actionState,3,1).abilityNormalPursuitPercent,80);
  s.use("202261");
  s.state.party[0].charge=100;
  Object.assign(s.state.party[1],{maxHp:20000,hp:1});
  const attacks=s.step().events.filter(e=>e.kind==="normal");
  assert.deepEqual(attacks.map(e=>e.attackCount),[3,3,3,3]);
  assert.equal(s.state.party[0].charge,70);
  assert.equal(s.state.actionState.weaponCasts.mystic.mp,6);
  assert.equal(s.state.party[1].hp,2001);
  assert.equal(s.state.actionState.statBuffs.some(b=>b.frame==="scratch"),false);
  assert.equal(applyStats(s.state.actionState,0,2).abilityNormalPursuitPercent,30);
});

test("Nekomancer: Scratch grants TA and 80% echo to the first normal action even after a CA", () => {
  for (const charge of [false,true]) {
    const r = trial("250301",["202271"],20,[jobMain("1040413400")],d => {
      d.protagonist.elementCode = "1";
      d.characters = [];
      d.summons = [{position:"grid",slot:2,summonId:"2040321000",level:200,uncapLevel:5}];
    });
    r.use("202271");
    r.use({kind:"summon",slot:"deck:grid:2"});
    r.state.party[0].charge = 100;
    const actions = r.step(undefined,{},charge).events.filter(e=>e.kind==="normal");
    assert.equal(actions.length,charge ? 1 : 2);
    assert.equal(actions[0].attackCount,3);
    assert.deepEqual(actions.map(e=>e.calculation.abilityPursuitDamage?.effectivePursuitPercentage),charge ? [80] : [80,undefined]);
    assert.deepEqual(actions.map(e=>e.pursuitHitCount),charge ? [3] : [3,0]);
    assert.ok(!r.state.actionState.statBuffs.some(b=>b.frame==="scratch" || b.frame==="onceTA"));
  }
});

test("Kengo: Insight can counter without a normal action, Shorted also blocks its extra 10%",()=>{
  for (const locked of [false,true]){
    const r=trial("220301",["202231"],20,[jobMain("1040908800")],d=>d.protagonist.elementCode="1");
    r.use("202231");
    if (locked) r.state.actionState.statBuffs.push({slot:0,frame:"shorted",amount:1,status:"",expiresOnTurn:2});
    r.state.party[0].charge=0;
    r.state.enemy.attacks=true;
    const request=buildBattleTurnRequest(r.setup,r.state,"upside",{secondsPerTurn:15,characters:{},reactionSettings:{target:"0",dodge:{"0":0}}},undefined,false);
    const result=calculateBattleTurn(request);
    const next=applyGeneratedTurn(r.state,result,[],{enemyAttack:{damage:300}});
    assert.ok(next.events.some(e=>e.note.includes("達眼・回避カウンター")&&e.amount>0));
    assert.equal(next.party[0].charge,locked?0:15);
  }
});

test("Kengo: bow restriction, three rounds of follow-ups, Insight allows charge attacks but stops normal actions",()=>{
  const bow=trial("220301",["202211"],20,[jobMain("1040708700")]);
  bow.state.party[0].charge=100;
  bow.use("202211");
  assert.equal(bow.state.party[0].charge,130);
  assert.throws(()=>trial("220301",["202211"]).use("202211"),/弓/);
  const r=trial("220301",["202221","202231"],20,[jobMain("1040908800")]);
  r.context.deck.protagonist.elementCode="1";
  r.use("202221");
  for(let i=0;i<4;i++) assert.equal(r.step().events.filter(e=>e.abilityId==="returning").length,i<3?1:0);
  r.use("202231");
  assert.ok(!r.step().events.some(e=>!e.actorPosition&&e.kind==="normal"));
  r.state.party[0].charge=100;
  assert.ok(r.step(undefined,{},true).events.some(e=>!e.actorPosition&&e.kind==="charge-attack"));
  r.use("202231");
  assert.ok(r.step().events.some(e=>!e.actorPosition&&e.kind==="normal"));
});

test("Rising Force: full auto skips Fury when only a fallen ally has Feedback", () => {
  const r = trial("270301", ["200701"], 20, [jobMain("1040814500")]);
  const slot = fullAutoOrder([r.state.party[0]],r.context).find(s => s.key === "job/200701");
  r.state.party[1].charge = 100;
  r.step(undefined,{},true);
  const action = () => autoAction(r.state,r.context,slot);
  assert.equal(action()?.abilityId,"200701");
  r.state.party[1].hp = 0;
  assert.equal(action(),undefined);
  assert.throws(() => r.use("200701"),/魂の解放/);
  assert.ok(r.step().advancesTurn);
});

test("Jet to Jet: absorption respects the current job's gauge limit and FA can release it next turn",()=>{
  for(const [job,limit] of [["270201",100],["270301",200]]) {
    const r=trial(job,["200691"],20,[jobMain("1040814500")]);
    r.state.party[0].charge=limit;
    for (const ally of r.state.party.slice(1)) ally.charge=50;
    const slot=fullAutoOrder(r.state.party.slice(0,1),r.context).find(s=>s.key==="job/200691");
    r.step(autoAction(r.state,r.context,slot));
    r.step();
    assert.equal(r.state.party[0].charge,limit);
    const release=autoAction(r.state,r.context,slot);
    assert.equal(release.abilityId,"200691");
    r.step(release);
    assert.equal(r.state.actionState.weaponCasts.readyOnTurn["200691"],7);
  }
});

test("Soul Echoer: a capped Drum Master can continue after the first skill",()=>{
  const r=trial("270201",[],20,[jobMain("1040810600")]);
  r.state.party[0].charge=95;
  const gain=r.use("ex1-drum-master:fixed:1").find(e=>e.effect==="charge-ready");
  assert.equal(gain.value,100);
  assert.equal(r.state.party[0].charge,100);
  assert.ok(r.step(undefined,{},true).advancesTurn);
});

test("Rising Force: double charge grants two Feedback, Fury consumes all stacks and Jet can be toggled off",()=>{
  const r=trial("270301",["200701","200691"],20,[jobMain("1040814500")]);
  assert.throws(()=>r.use("200701"),/魂の解放/);
  r.state.party[0].charge=200;
  r.step(undefined,{},true);
  assert.equal(r.state.actionState.statBuffs.find(b=>b.frame==="feedback"&&!b.slot).amount,2);
  const hit=r.use("200701").find(e=>e.kind==="manual-ability");
  assert.equal(hit.damage.trace.intrinsicMultiplier,3);
  assert.equal(r.state.actionState.statBuffs.some(b=>b.frame==="feedback"),false);
  r.use("200691");
  const turn=r.step();
  assert.ok(turn.events.find(e=>e.kind==="normal"&&!e.actorPosition).attackCount>=2);
  assert.ok(r.state.events.some(e=>e.actor==="ジェット・トゥ・ジェット"));
  r.use("200691");
  assert.ok(!r.state.actionState.statBuffs.some(b=>b.frame==="jet"));
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn["200691"],r.state.turn+5);
});

test("Rising Force trial: Triple Zero adds one CA to the natural attacks and extends party Hype each time", () => {
  for (const [gauge, count] of [[100,2],[141,2],[199,2],[200,3]]) {
    const r = trial("270301",[],20,[jobMain("1040814500")],deck=>{
      deck.protagonist.masterLevel=30;
      deck.summons=[{position:"main",slot:1,summonId:"2040425000",level:150,uncapLevel:4}];
    });
    r.state.party[0].charge=gauge;
    r.use("ex2-rising-force:fixed:1");
    r.use({kind:"summon",slot:"deck:main:1"});
    assert.equal(r.state.party[0].charge,gauge);
    const t=r.step(undefined,{},true);
    assert.equal(t.events.filter(e=>e.kind==="charge-attack" && !e.actorPosition).length,count);
    assert.equal(t.events.filter(e=>!e.actorPosition).reduce((sum,e)=>sum+(e.chargeCost??0),0),gauge);
    assert.equal(r.state.party[0].charge,0);
    assert.equal(t.endState.weaponCasts.recastCharge,undefined);
    assert.equal(t.endState.statBuffs.find(b=>b.frame==="feedback" && !b.slot).amount,count);
    for (const slot of [0,1]) {
      const hype=t.endState.statBuffs.find(b=>b.frame==="hype" && b.slot===slot);
      assert.equal(hype.expiresOnTurn-r.state.turn,2+2*count);
    }
  }
});

test("Rising Force: Seventh Sign extends live Hype per charge without reviving expired stacks", () => {
  for (const [ml,gauge,extension] of [[19,100,0],[20,100,2],[30,200,4],[30,0,0]]) {
    const r = trial("270301",[],20,[jobMain("1040814500")],d=>d.protagonist.masterLevel=ml);
    r.step();
    r.state.actionState.statBuffs = [0,1,2].map(slot=>({
      frame:"hype",slot,status:"",amount:2,expiresOnTurn:slot === 1 ? 2 : 3,
    }));
    r.state.party[0].charge = gauge;
    r.state.party[1].charge = 100;
    const result = r.step(undefined,{},true);
    const end = slot => result.endState.statBuffs.find(b=>b.frame==="hype" && b.slot===slot)?.expiresOnTurn ?? 0;
    assert.equal(end(0),3+extension);
    assert.equal(end(2),3+extension);
    assert.ok(end(1)<=2);
  }
});

test("Drum Master and Rising Force: target charge and Mosh use each recipient's modifiers", () => {
  const target = trial("270301", ["200161"]);
  target.state.party[2].charge = 0;
  target.use({kind:"weapon-ability",abilityId:"200161",characterSlot:2});
  assert.equal(target.state.party[2].charge,26);
  const r = trial("270301",["200681"],20,[jobMain("1040814500")]);
  r.use("200681");
  for (const m of r.state.party) m.charge = 0;
  (r.state.actionState.statBuffs ??= []).push({slot:3,frame:"shorted",status:"",amount:1,expiresOnTurn:2});
  const next = enemyTurn(r,{weaponSkillState:{enemyCt:2,enemyCtMax:2}});
  assert.deepEqual(next.party.slice(1).map(m => m.charge),[40,26,0]);
});

test("Chrysaor: Another Blade II and both Aurum Flow hits use charge bar gain", () => {
  const r = trial("300301",["200561"],20,[jobMain("1040016100"),jobMain("1040908800",2)],
    d => Object.assign(d.protagonist,{elementCode:"1",masterLevel:30}));
  r.step();
  (r.state.actionState.statBuffs ??= []).push({slot:0,frame:"chargeGain",amount:70,status:"1074",expiresOnTurn:4});
  r.state.party[0].charge=0;
  r.use("class4-chrysaor:fixed:1");
  assert.equal(r.state.party[0].charge,51);
  r.state.party[0].charge=0;
  r.use("200561");
  assert.equal(r.state.party[0].charge,68);
});

test("Rising Force: Mosh increments CT once even on a double charge",()=>{
  const r=trial("270301",["200681"],20,[jobMain("1040814500")]);
  r.setup.request.enemy.name="ユーズド・木人";
  r.use("200681");
  r.state.party[0].charge=200;
  r.step(undefined,{},true);
  assert.equal(r.state.actionState.enemyCt.current,2);
});

test("Cavalier: spear counts targets through barriers, High Command counts only damage, ram repeats at Lv3",()=>{
  const r=trial("420301",["200901","200911"],20,[jobMain("1040217400")]);
  r.context.deck.protagonist.masterLevel=30;
  r.use("class4-cavalier:fixed:1");
  r.use("200911");
  const amount=frame=>r.state.actionState.statBuffs.find(b=>b.frame===frame)?.amount;
  r.state.party[0].shield={amount:70,expiresOnTurn:2};
  Object.assign(r.state,enemyTurn(r));
  assert.equal(amount("command"),2);
  assert.equal(amount("mounted"),1);
  for(const n of [1,undefined]) {
    Object.assign(r.state,enemyTurn(r));
    assert.equal(amount("command"),n);
  }
  assert.equal(amount("mounted"),3);
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn["class4-cavalier:fixed:1"],7);
  assert.equal(r.use("200901").filter(e=>e.effect==="dispel").length,2);
  const heal=trial("420301",["200891"],20,[jobMain("1040217400")]);
  heal.state.party[0].hp-=2000;
  assert.equal(heal.use("200891").find(e=>e.damage)?.hitCount,5);
  assert.equal(heal.state.party[0].hp,heal.state.party[0].maxHp);
});

test("Cavalier: Attract Enmity checks the actual element of each incoming hit", () => {
  const r = trial("420301",["203401"],20,[jobMain("1040217400")]);
  r.setup.request.enemy.elementCode="7";
  r.state.enemy.attacks=true;
  r.use("203401");
  const request = buildBattleTurnRequest(r.setup,r.state,"downside",{secondsPerTurn:15,characters:{},reactionSettings:{target:"1"}},undefined,false);
  const generated = calculateBattleTurn(request);
  for (const [elementCode,plain,expected] of [["3",false,200],["2",false,1000],["3",true,1000]]) {
    const next = applyGeneratedTurn(r.state,generated,[],{enemyAttack:{elementCode,damage:1000,plain}});
    const hit = next.events.find(e => e.kind==="enemy-damage");
    assert.equal(hit.target,r.state.party[0].name);
    assert.equal(hit.amount,expected);
  }
});

test("Cavalier: gun commander, stacked CB, weapon restrictions and Valorous variants",()=>{
  const r=trial("420301",["203411","200891"],20,[jobMain("1040502500")]);
  r.context.deck.protagonist.elementCode="1";
  r.use("200891");
  r.use("203411");
  assert.deepEqual(r.state.actionState.statBuffs.filter(b => b.frame === "underCommand").map(b => b.slot),[1,2,3]);
  const val=trial("420301",["203391"],20,[jobMain("1040502500")]);
  val.context.deck.protagonist.elementCode="1";
  assert.equal(val.use("203391").find(e=>e.damage)?.hitCount,6);
  assert.equal(applyStats(val.state.actionState,0,1).normalAttackSupplementalDamage,50000);
  assert.equal(multiattackBuffs(r.state.actionState,1,1).da,100);
  assert.equal(r.state.actionState.statBuffs.find(b=>b.frame==="drag").amount,1);
  r.step(undefined,{},false,"upside");
  assert.equal(r.state.actionState.weaponDebuffs.filter(d=>d.kind.startsWith("toxin")).length,2);
  const gun=trial("420301",["203401"],20,[jobMain("1040502500")]);
  gun.context.deck.protagonist.elementCode="1";
  assert.throws(()=>gun.use("203401"),/槍/);
  const p=trial("420301",["203391","203401"],20,[jobMain("1040217400")]);
  assert.throws(()=>trial("420301",["203411"],20,[jobMain("1040217400")]).use("203411"),/銃/);
  assert.equal(p.use("203391").find(e=>e.damage)?.hitCount,1);
  p.use("203401");
  p.state.party[0].charge=100;
  assert.ok(!p.step(undefined,{},true).events.some(e=>e.kind==="charge-attack"&&!e.actorPosition));
});

test("Apsaras: Nyagrodha counts mixed weapon types, zeal excludes self",()=>{
  const r=trial("190301",["202171","9531"],20,[jobMain("1040217400"),jobMain("1040315100",2)]);
  assert.equal(r.use("202171").find(e=>e.damage)?.hitCount,7);
  r.use("9531");
  assert.equal(applyStats(r.state.actionState,1,1).defensePenaltyPercent,20);
  assert.equal(applyStats(r.state.actionState,0,1).defensePenaltyPercent,0);
});

test("Yamato: Lv8 repeats damage, stacks DA/TA down, recasts charge only with a cancellable omen",()=>{
  const r=trial("460301",["203181","203191"],20,[jobMain("1040908800")]);
  r.context.deck.protagonist.elementCode="1";
  assert.throws(()=>r.use("203181"),/予兆/);
  const options={reactionSettings:{omenRequirement:12}};
  r.use("class4-yamato:fixed:1",options);
  r.state.actionState.weaponCasts.yashiori=8;
  assert.equal(r.use("203191").filter(e=>e.damage).length,2);
  assert.equal(r.state.actionState.weaponDebuffs.find(b=>b.kind==="yashioriDA").count,2);
  r.use("203181",options);
  assert.equal(r.step(undefined,{},true).events.filter(e=>e.kind==="charge-attack"&&!e.actorPosition).length,2);
  for(const level of [4,5,8]){
    const k=trial("460301",["203211"]);
    k.use("class4-yamato:fixed:1",options);
    k.state.actionState.weaponCasts.yashiori=level;
    k.use("203211");
    const a=applyStats(k.state.actionState,1,1);
    assert.equal(a.elementAttackPercent,level>=5?20:undefined);
    assert.equal(a.abilityNormalPursuitPercent,level===8?15:undefined);
    assert.equal(multiattackBuffs(k.state.actionState,1,1).ta,50);
  }
});

test("Runeslayer: mana burst preserves circles, hex pays one per element for 14,7,3 hits and capped heal",()=>{
  const r=trial("210301",["202481","200401"]);
  assert.throws(()=>r.use("202481"),/魔法陣/);
  r.use("200401");
  assert.deepEqual(r.state.actionState.weaponCasts.circles,[1,1,0,0,0,0]);
  r.state.actionState.weaponCasts.circles=[1,2,1,2,1,2];
  const hits=r.state.actionState.protagonistHitCount;
  r.state.party[0].hp=100;
  const events=r.use("202481");
  assert.deepEqual(events.filter(e=>e.damage).map(e=>e.hitCount),[14,7,3]);
  assert.equal(r.state.actionState.protagonistHitCount-hits,24);
  assert.equal(r.state.party[0].hp,10100);
  assert.deepEqual(r.state.actionState.weaponCasts.circles,[0,1,0,1,0,1]);
});

test("Lancer Origin: Unbound Charge acts on the same turn and grants amplification before the attack only at Lv5",()=>{
  for(const n of [1,5]){
    const r=trial("190501",["204071"],50,Array.from({length:n},(_,i)=>jobMain(i?"1040315100":"1040217400",i+1)));
    const out=r.step("204071");
    assert.equal(r.state.turn,1);
    assert.deepEqual(out.events.filter(e=>e.kind==="normal").map(e=>e.actorPosition),[0]);
    assert.equal(applyStats(r.state.actionState,0,1)?.jobNormalAmpPercent,n===5?30:undefined);
  }
});

test("Nighthound, Soldier and Berserker skills: mark and gauge, party dodge, guerrilla trigger and sword/axe allies",()=>{
  const h=trial("170301",["1530","3570"],20,[jobMain("1040708700")]);
  h.state.party[0].charge=0;
  h.use("1530");
  assert.equal(h.state.party[0].charge,20);
  assert.ok(h.state.actionState.weaponDebuffs.some(b=>b.kind==="steadyAim"));
  h.use("3570");
  assert.ok(h.state.actionState.statBuffs.some(b=>b.slot===1&&b.frame==="jamming"));
  const g=trial("240301",["200601"],20,[jobMain("1040502500")]);
  g.context.deck.protagonist.elementCode="1";
  g.use("200601");
  g.state.enemy.attacks=true;
  assert.equal(g.step().onDodge.hitCount,4);
  const b=trial("100301",["202061"],20,[jobMain("1040016100")]);
  b.context.deck.protagonist.elementCode="1";
  b.use("202061");
  assert.equal(multiattackBuffs(b.state.actionState,0,1).da,30);
  assert.equal(applyStats(b.state.actionState,0,1).abilityNormalPursuitPercent,20);
});

test("Shieldsworn: each Oath level adds 20 hostility to subsequent single-target attacks", () => {
  const r = trial("470301");
  r.state.enemy.attacks = true;
  for (let i = 0; i <= 6; i++) {
    const req = buildBattleTurnRequest(r.setup, r.state, "normal", {secondsPerTurn:15, characters:{}}, undefined, false);
    const result = calculateBattleTurn(req, () => 0);
    const weight = 100 + 20 * Math.min(i, 5);
    assert.equal(result.incomingAttack.probabilities[0].percent, 100 * weight / (weight + 300));
    Object.assign(r.state, applyGeneratedTurn(r.state, result, [], {enemyAttack:{damage:100}}));
  }
  assert.equal(r.step(undefined, {reactionSettings:{target:"2"}}).incomingAttack.slot, 2);
});

test("Shieldsworn: Oath tracks targeting, weapon charge requires damage, discharge consumes five and stuns",()=>{
  const r=trial("470301",["203450","203461"]);
  r.state.party[0].shield={amount:100,expiresOnTurn:2};
  for(let i=0;i<6;i++) {
    Object.assign(r.state,enemyTurn(r));
    assert.equal(r.state.actionState.statBuffs.find(b=>b.frame==="pledge").amount,Math.min(i+1,5));
    assert.equal(r.state.actionState.weaponCasts?.weaponCharge??0,i);
  }
  r.state.party[1].hp-=4000;
  const old=r.state.party[1].hp;
  r.use("203461");
  assert.ok(r.state.party[1].hp>old+1500);
  const events=r.use("203450");
  assert.equal(events.find(e=>e.damage)?.hitCount,3);
  assert.equal(events.filter(e=>e.effect==="dispel").length,3);
  assert.equal(r.state.actionState.weaponCasts.weaponCharge,0);
  assert.equal(applyStats(r.state.actionState,0,7).abilityNormalPursuitPercent,80);
  r.step();
  assert.ok(!r.state.actionState.statBuffs.some(b=>b.frame==="armsEcho"));
});

test("Shieldsworn: a targeted special can reach Oath 5 from 3 with Fight Suppressor and trigger exactly once", () => {
  const response = (start, special, target) => {
    const r = trial("470301",[],20,[jobMain("1040317800")]);
    r.setup.request.enemy.name = "ユーズド・木人";
    r.step();
    (r.state.actionState.statBuffs ??= []).push({slot:0,frame:"pledge",amount:start,status:"",expiresOnTurn:Number.MAX_SAFE_INTEGER});
    r.state.actionState.enemyCt.current = special ? 3 : 0;
    r.state.enemy.attacks = true;
    const req = buildBattleTurnRequest(r.setup,r.state,"downside",{secondsPerTurn:15,characters:{},reactionSettings:{target}},undefined,false);
    const next = applyGeneratedTurn(r.state,calculateBattleTurn(req),[],{enemyAttack:{damage:100},random:()=>0.5});
    assert.equal(next.actionState.statBuffs.find(b => b.frame==="pledge").amount,
      Math.min(5,start + Number(special) + Number(target==="0")));
    return next.events.filter(e => e.note.includes("護りの宣誓・被ターゲット")).map(e => e.amount);
  };
  assert.deepEqual(response(3,false,"0"),[]);
  assert.deepEqual(response(4,true,"1"),[]);
  const capped = response(5,true,"0");
  assert.equal(capped.length,5);
  assert.deepEqual(response(3,true,"0"),capped);
  assert.deepEqual(response(4,false,"0"),capped);
});

test("Shieldsworn: Bolide Crush counts only the current pledge level per ougi, without estimating extra damage",()=>{
  for (const level of [0,1,3,5]) {
    const r=trial("470301",[],20,[jobMain("1040317800")],d=>{d.characters=[]});
    r.step();
    const s=r.state.actionState;
    if (level) (s.statBuffs??=[]).push({frame:"pledge",slot:0,status:"",amount:level,expiresOnTurn:100});
    s.artifactTaken={percent:30,remaining:6,source:"昇華されし戦技",expiresOnTurn:5};
    r.state.party[0].charge=100;
    const before=r.state.enemy.hp;
    const turn=r.step(undefined,{},true);
    assert.equal(turn.endState.protagonistHitCount-s.protagonistHitCount,1+level);
    assert.deepEqual(turn.events.filter(e=>e.effect==="charge-extra-hits").map(e=>e.value),level?[level]:[]);
    // This harness only applies effect packets. No damage is synthesized for the additional hits.
    assert.equal(r.state.enemy.hp,before);
    assert.equal(r.state.actionState.artifactTaken.remaining,6-level);
  }
});

test("Yamato: Kusanagi's extra hit counts toward a hit omen without adding damage or another ougi",()=>{
  for (const goal of ["hits","damage","chargeAttacks"]) {
    const r=trial("460301",[],20,[jobMain("1040914900")],d=>{d.characters=[]});
    r.state.party[0].charge=100;
    const settings={reactionSettings:{omenRequirement:2,omenGoal:goal}};
    const request=buildBattleTurnRequest(r.setup,r.state,"downside",{secondsPerTurn:15,characters:{},...settings},undefined,true);
    const turn=calculateBattleTurn(request);
    const packets=turn.events.flatMap(e=>e.kind==="charge-attack" ? [{...e,damage:1,chargeParent:true}] : e.kind==="effect"?[e]:[]);
    const next=applyGeneratedTurn(r.state,turn,packets);
    assert.equal(r.state.enemy.hp-next.enemy.hp,1);
    assert.equal(next.actionState.weaponCasts.yashiori,goal==="hits" ? 4 : 2);
    assert.equal(turn.chargeAttackActions,1);
  }
});

test("Shieldsworn: Bolide Crush boosts only the next normal attack, including a same-turn extra action", () => {
  for (const sameTurn of [false,true]) {
    const r = trial("470301",[],20,[jobMain("1040317800")]);
    r.step();
    r.state.party[0].charge = 100;
    if (sameTurn) r.state.actionState.weaponCasts = {readyOnTurn:{},defenderTurn:r.state.turn};
    const turn = r.step(undefined,{},true);
    assert.ok(turn.events.some(e=>e.kind==="charge-attack" && e.name==="ボーライドクラッシュ"));
    const pending = () => r.state.actionState.statBuffs?.some(b=>b.frame==="onceTA" && !b.slot) ?? false;
    assert.equal(pending(),!sameTurn);
    const first = sameTurn ? turn : r.step();
    const attacks = t => t.events.filter(e=>e.kind==="normal" && !e.actorPosition).map(e=>e.attackCount);
    assert.deepEqual(attacks(first),[3]);
    assert.equal(pending(),false);
    assert.deepEqual(attacks(r.step()),[1]);
  }
});

test("Shieldsworn: Regiment Wall requires an omen and grants charge only at turn end",()=>{
  const r=trial("470301",["203471"]);
  assert.throws(()=>r.use("203471"),/予兆/);
  r.use("203471",{reactionSettings:{omenRequirement:1}});
  assert.equal(applyStats(r.state.actionState,1,1).defenseBuffPercent,1000);
  assert.equal(r.state.actionState.weaponCasts.fatalGauge,0);
  assert.ok(r.state.party[0].charge<100);
  r.step();
  assert.ok(r.state.party.every(m=>m.charge>=100));
  assert.equal(r.state.actionState.weaponCasts.fatalGauge,100);
  r.use({kind:"fated-chain"});
  assert.equal(r.state.actionState.weaponCasts.fatalGauge,0);
});

test("Sage: Illuminating Path heals and charges, Cathedral holds through shielded hits",()=>{
  const r=trial("120301",["202371","202391"]);
  const m=r.state.party[0];
  m.charge=0;
  m.hp-=3000;
  r.use("202371");
  assert.equal(r.state.party[0].hp,m.hp+1200);
  assert.equal(r.state.party[0].charge,10);
  r.use("202391");
  const layers=()=>r.state.actionState.statBuffs.find(b=>b.slot===0&&b.frame==="cathedral")?.amount;
  Object.assign(r.state,enemyTurn(r));
  assert.equal(layers(),2);
  assert.equal(r.state.party[0].shield.amount,9920);
  for(const count of [1,undefined]){
    Object.assign(r.state,enemyTurn(r,{},13000));
    assert.equal(layers(),count);
  }
});

test("Spartan: Molon Labe spends current HP before shield, Hoplites and Thermopylae at low HP",()=>{
  const r=trial("110301",["202561","202551"]);
  r.state.party[0].hp=10000;
  r.use("202561");
  assert.equal(r.state.party[0].hp,6000);
  assert.equal(r.state.party[1].shield.amount,3000);
  r.use("202551");
  assert.equal(multiattackBuffs(r.state.actionState,1,1).ta,50);
  Object.assign(r.state,enemyTurn(r,{},99999));
  assert.equal(r.state.party[0].hp,1);
  const p=trial("110301",["202531"]);
  p.state.party[0].hp=100;
  assert.equal(p.use("202531").find(e=>e.damage)?.hitCount,5);
  delete p.state.party[0].shield;
  p.step();
  assert.equal(p.state.party[0].shield.amount,2000);
  assert.equal(p.state.actionState.weaponCasts.readyOnTurn["202531"],6);
});

test("Elysian: Flageolet uses pre-cast tuning; Warlock: Demons Flare requires T4 and debuffs after damage",()=>{
  const r=trial("180301",["202321"]);
  assert.equal(r.use("202321").find(e=>e.damage)?.hitCount,1);
  delete r.state.actionState.weaponCasts.readyOnTurn["202321"];
  assert.equal(r.use("202321").find(e=>e.damage)?.hitCount,2);
  const w=trial("130301",["202881"]);
  assert.throws(()=>w.use("202881"),/4ターン/);
  for(let i=0;i<3;i++)w.step();
  w.use("202881");
  assert.equal(w.state.actionState.weaponDebuffs.filter(b=>b.kind.startsWith("flare")).length,5);
});

test("Ninja: bomb is delayed five turns; Chaos Ruler: element nullification and two-turn ability lock",()=>{
  const r=trial("210201",["7110"]);
  assert.ok(!r.use("7110").some(e=>e.damage));
  for(let i=1;i<=6;i++)assert.equal(!!r.step().bomb,i===5);
  const w=trial("150301",["202311"]);
  w.use("202311");
  const id="class4-chaos-ruder:fixed:1";
  assert.throws(()=>w.use(id),/使用不可/);
  Object.assign(w.state,enemyTurn(w));
  assert.equal(w.state.party[0].hp,w.state.party[0].maxHp);
  assert.throws(()=>w.use(id),/使用不可/);
  Object.assign(w.state,enemyTurn(w));
  assert.ok(w.state.party[0].hp<w.state.party[0].maxHp);
  w.use(id);
});

test("Fighter Origin: conversion spends 100 before charge selection and Dawn reacts after actual HP loss",()=>{
  const r=trial("100501",["203941","203951"],50,[jobMain("1040016100")]);
  r.context.deck.protagonist.elementCode="1";
  r.state.party[0].charge=80;
  r.use("203951");
  assert.equal(r.state.party[0].charge,100);
  r.use("203941");
  const turn=r.step(undefined,{},true);
  assert.ok(turn.events.some(e=>e.chargeCost===100&&e.name.includes("コンバージョン")));
  assert.equal(turn.events.find(e=>e.kind==="normal").calculationPatch.battleEffects.abilityNormalPursuitPercent,80);
  assert.ok(!turn.events.some(e=>e.kind==="charge-attack"&&!e.actorPosition));
  Object.assign(r.state,enemyTurn(r));
  assert.equal(r.state.actionState.weaponCasts.dawnStacks,2);
  r.use("203941");
  assert.ok(!r.state.actionState.weaponCasts.conversion);
});

test("Lancer Origin: Spiral triggers at the 80th damaging packet across allies, not on null hits",()=>{
  const r=trial("190501",["204061"],50,[jobMain("1040217400")]);
  const entries=r.use("204061");
  assert.equal(entries.find(e=>e.damage)?.hitCount,10);
  const s=r.state;
  s.enemy.buffs=[{removable:false},{removable:true}];
  const request=buildBattleTurnRequest(r.setup,s,"downside",{secondsPerTurn:15,characters:{}},undefined,false);
  const result=calculateBattleTurn(request);
  const packets=Array.from({length:81},(_,i)=>({kind:"damage",actorPosition:i%4,damage:i===0?0:1}));
  const partial=applyGeneratedTurn(s,result,packets.slice(0,80));
  assert.equal(partial.actionState.weaponCasts.spiralHits,79);
  const next=applyGeneratedTurn(s,result,packets);
  assert.equal(next.enemy.hp,s.enemy.hp-80-2000000);
  assert.equal(next.enemy.buffs.length,1);
  assert.equal(next.actionState.weaponCasts.spiralHits,0);
});

test("Lancer Origin: Infinite consumes per member and requires spear level five",()=>{
  for(const n of [1,5]){
    const r=trial("190501",["204081"],50,Array.from({length:n},(_,i)=>jobMain(i?"1040315100":"1040217400",i+1)));
    if(n<5){assert.throws(()=>r.use("204081"),/Lv5/);continue;}
    r.use("204081");
    const x=r.step().events.find(e=>e.actorPosition===1&&e.kind==="normal");
    assert.equal(x.splitCount,2);
    assert.equal(x.swings[0].split,2);
    assert.equal(x.calculationPatch.battleEffects.abilityNormalPursuitPercent,20);
    assert.equal(r.step().events.find(e=>e.actorPosition===1&&e.kind==="normal").splitCount,1);
  }
});

test("Wizard Origin: Flash allows two free CAs at zero, High Chaser doubles all front members at ten crests",()=>{
  const r=trial("130501",["204210","204220"],50,[jobMain("1040416800")]);
  assert.throws(()=>r.use("204210"),/6ターン/);
  r.use("origin1-wizard-origin:fixed:1");
  const crest=Object.values(r.state.actionState.allyBuffs[0])[0];
  crest.count=10;
  r.use("204220");
  const turns=r.step().events;
  for(const i of [0,1,2,3])assert.equal(turns.filter(e=>e.actorPosition===i&&e.kind==="normal").length,2);
  while(r.state.turn<6)r.step();
  r.state.party[0].charge=0;
  assert.equal(r.use("204210").filter(e=>e.effect==="dispel").length,3);
  const out=r.step(undefined,{},true);
  assert.equal(out.events.filter(e=>e.kind==="charge-attack"&&!e.actorPosition).length,2);
  assert.ok(!out.events.some(e=>!e.actorPosition&&e.chargeCost));
});

test("Gunslinger: Blitz consumes all bullets and applies its bonus after a reload turn",()=>{
  const r=trial("240201",["200131"],20,[jobMain("1040502500")]);
  r.context.deck.protagonist.elementCode="1";
  r.state.party[0].charge=0;
  r.use("200131");
  assert.equal(r.state.party[0].charge,90);
  assert.equal(r.state.actionState.weaponCasts.ammo.left,0);
  assert.ok(!r.step().events.some(e=>!e.actorPosition&&e.kind==="normal"));
  assert.equal(r.step().events.find(e=>e.kind==="normal").calculationPatch.battleEffects.jobAssassinPercent,300);
});

test("Wizard Origin: Xenoglossia requires ten crests and resets red cooldowns only; echoes expire after a turn",()=>{
  const r=trial("130501",["204220","204230","202941"],50,[jobMain("1040416800")]);
  const id="origin1-wizard-origin:fixed:1";
  assert.throws(()=>r.use("204230"),/刻印/);
  assert.throws(()=>r.use("202941"),/刻印/);
  r.use(id);
  Object.values(r.state.actionState.allyBuffs[0])[0].count=10;
  r.use("204220");
  r.use("204230");
  const cooldowns=r.state.actionState.weaponCasts.readyOnTurn;
  assert.ok(cooldowns["204220"]>1);
  assert.ok(!cooldowns[id]);
  r.use("202941");
  assert.equal(multiattackBuffs(r.state.actionState,1,1).ta,100);
  assert.equal(applyStats(r.state.actionState,1,1).jobSupplementalDamage,100000);
  const p=r.use(id).find(e=>e.damage).damage.predictions[0];
  assert.equal(p.abilityEchoDamage,Math.floor(p.damage/5));
  r.step();
  assert.ok(!applyStats(r.state.actionState,1,2)?.jobAbilityEchoPercent);
  assert.throws(()=>r.use("204230"));
});

test("Runeslayer: the ougi's sixth circle applies before the extra attack and capped circles do not report a gain", () => {
  const r = trial("210301",["202451"],20,[jobMain("1040910600")],d => { d.characters = []; });
  r.use("202451");
  r.state.actionState.weaponCasts.circles = [2,1,1,0,1,1];
  (r.state.actionState.statBuffs ??= []).push({slot:0,frame:"highDouble",amount:1,status:"6107",expiresOnTurn:2});
  r.state.party[0].charge = 100;
  const turn = r.step(undefined,{},true);
  const actions = turn.events.filter(e => !e.actorPosition && ["normal","charge-attack"].includes(e.kind));
  assert.deepEqual(actions.map(e => e.kind),["charge-attack","normal"]);
  const hit = actions[1];
  assert.deepEqual([hit.attackCount,hit.splitCount,hit.bodyHitCount,hit.pursuitHitCount],[3,3,9,9]);
  assert.ok(hit.calculation.circleEcho);
  assert.equal(r.state.actionState.weaponCasts.circles[3],1);
  assert.ok(r.state.events.some(e => e.note.includes("スウェルマジック・火の魔法陣上限")));
  r.state.actionState.weaponCasts.circles.fill(2);
  while (r.state.turn <= 7) r.step();
  assert.ok(r.state.events.some(e => e.note.includes("スウェルマジック・全属性の魔法陣上限")));
});

test("Runeslayer: Swell Magic gives all circles every seventh turn; Circle Call checks and spends exactly the chosen pair",()=>{
  for(const [command,start] of [["火・水",0],["土・風",2],["光・闇",4]]){
    const r=trial("210301",["202451","202471"]);
    const choice={kind:"weapon-ability",abilityId:"202471",command};
    r.use("202451");
    assert.throws(()=>r.use(choice),/魔法陣/);
    for(let i=0;i<7;i++)r.step();
    const circles=r.state.actionState.weaponCasts.circles;
    assert.ok(circles.every(n=>n>0));
    circles.fill(2);
    const events=r.use(choice);
    assert.deepEqual(r.state.actionState.weaponCasts.circles,[2,2,2,2,2,2].fill(0,start,start+2));
    if(!start)assert.equal(events.filter(e=>e.effect==="dispel").length,2);
    if(start===2)assert.ok(r.state.party.every(m=>m.veil));
    if(start===4)assert.equal(multiattackBuffs(r.state.actionState,1,r.state.turn).ta,100);
    const attack=r.step().events.find(e=>e.kind==="normal" && !e.actorPosition);
    assert.equal(!!attack.calculation.circleEcho,start!==2);
    assert.equal(attack.pursuitHitCount,start===2?0:attack.bodyHitCount);
  }
});

test("Robin Hood: switch arrows instead of accumulating, consume seven levels separately from Fox Return",()=>{
  const r=trial("440301",["202801","202761"],20,[jobMain("1040708700")]);
  const choose=command=>r.use({kind:"weapon-ability",abilityId:"202801",command});
  assert.throws(()=>r.use("202761"),/義弓/);
  choose("拡散");
  assert.equal(r.state.actionState.weaponCasts.bowLevel,1);
  const out=r.step().events.find(e=>e.kind==="normal");
  assert.equal(out.bodyHitCount,9);
  assert.equal(out.swings[0].split,3);
  for(const key of ["重撃","病魔"]){
    delete r.state.actionState.weaponCasts.readyOnTurn["202801"];
    choose(key);
    assert.equal(r.state.actionState.weaponCasts.arrowType,key);
    assert.equal(r.step().events.find(e=>e.kind==="normal").splitCount,1);
  }
  assert.ok(r.state.actionState.weaponDebuffs.some(b=>b.kind==="toxicosis"));
  r.state.actionState.weaponCasts.bowLevel=7;
  assert.equal(r.use("202761").find(e=>e.damage)?.hitCount,20);
  assert.equal(r.state.actionState.weaponCasts.bowLevel,0);
  assert.equal(r.state.actionState.weaponDebuffs.filter(b=>b.kind.startsWith("thousand")).length,3);
});

test("Nighthound: Homing Beacon hits five times at T3 and T6; Sneak allows only charge attacks",()=>{
  const r=trial("170301",["203091","203101"],20,[jobMain("1040708700")]);
  r.use("203091");
  r.use("203101");
  r.state.party[0].charge=0;
  const turn=r.step();
  assert.ok(!turn.events.some(e=>!e.actorPosition&&e.kind==="normal"));
  assert.equal(r.state.party[0].charge,50);
  r.state.party[0].charge=100;
  assert.ok(r.step(undefined,{},true).events.some(e=>!e.actorPosition&&e.kind==="charge-attack"));
  for(let i=3;i<=6;i++){
    r.step();
    assert.equal(r.state.events.filter(e=>e.actor==="ホーミングマーク").length,i===6?10:5);
  }
});

test("Shieldsworn: Combat Shield resets other cooldowns and upgrades Valor, Hurl scales through five stacks",()=>{
  const r=trial("470301",["203681","203661"]);
  assert.throws(()=>r.use("203661"),/宣誓/);
  r.use("203681");
  assert.equal(r.state.actionState.weaponCasts.shieldHurl,1);
  for(let i=0;i<5;i++)Object.assign(r.state,enemyTurn(r));
  assert.equal(r.state.actionState.weaponCasts.shieldHurl,2);
  r.use("203661");
  assert.equal(r.state.party[0].hp,r.state.party[0].maxHp);
  assert.ok(!r.state.actionState.weaponCasts.readyOnTurn["203681"]);
  r.use("class4-shieldsworn:fixed:1");
  const next=enemyTurn(r);
  assert.equal(next.events.filter(e=>e.note?.includes("ヴァラー・被ダメージカウンター")).length,6);
  assert.equal(next.events.filter(e=>e.note?.includes("コンバット・シールド・反撃後")).length,6);
  Object.assign(r.state,next);
  r.step();
  r.step();
  assert.equal(r.state.actionState.weaponCasts.shieldHurl,5);
  assert.equal(applyStats(r.state.actionState,0,r.state.turn).jobAbilitySupplemental,50000);
});

test("Shieldsworn: Defiance replaces next turn's double attack actions with three triple-split actions",()=>{
  const r=trial("470301",["203671"]);
  r.use("203671");
  r.use("class4-shieldsworn:fixed:1");
  r.step();
  const attacks=r.step().events.filter(e=>e.kind==="normal"&&!e.actorPosition);
  assert.deepEqual(attacks.map(e=>e.splitCount),[3,3,3]);
  assert.deepEqual(attacks.map(e=>e.pursuitHitCount),attacks.map(e=>e.bodyHitCount));
});

test("Chrysaor: Astraps fires after a chain, Xiphos checks companion and only reacts to its charge attack",()=>{
  const main=jobMain("1040016100"), sub=jobMain("1040908800",2);
  const r=trial("300301",["202951","202961"],20,[main,sub]);
  r.context.deck.protagonist.elementCode="1";
  r.use("202951");
  r.use("202961");
  r.use("class4-chrysaor:fixed:1");
  for(const member of r.state.party)member.charge=100;
  const t=r.step(undefined,{},true);
  assert.equal(t.astraps.hitCount,t.chainBurst.count*2);
  assert.equal(r.state.actionState.weaponCasts.xiphosTurn,2);
  assert.equal(r.state.actionState.weaponDebuffs.find(d=>d.kind==="astrapsAttack").count,2);
  assert.deepEqual(r.step().events.filter(e=>e.kind==="normal"&&!e.actorPosition).map(e=>e.attackCount),[3,3]);
  const a=trial("300301",["202981","202951"]);
  assert.throws(()=>a.use("202951"),/第2枠/);
  a.use("202981");
  assert.ok(a.state.party.every(m=>m.veil));
});

test("Apsaras: Feast applies both effects with Helmwige or Robe and caps all-out counters at five", () => {
  for (const [weapon, robe, both] of [["1040217400",false,false],["1040315100",false,false],["1040217400",true,true],["1040210000",false,true]]) {
    const axe = weapon === "1040315100";
    const r = trial("190301", ["202201","608"], 20, [jobMain(weapon)], deck => {
      if (axe) deck.protagonist.elementCode = "6";
    });
    for (let turn = 1; turn < 7; turn++) r.step();
    if (robe) r.use("608");
    r.use("202201");
    const state = r.state.actionState;
    assert.equal(state.weaponCasts.robe, undefined);
    assert.equal(state.statBuffs.find(b => b.frame === "feast").amount, both || axe ? 5 : 1);
    for (const attackActionNumber of [1,2]) {
      assert.equal(applyStats(state, 0, 7, {attackActionNumber}).jobAssassinPercent, axe ? undefined : 50);
    }
    if (robe) continue; // Mirror is a separate avoidance effect.
    r.state.enemy.attacks = true;
    r.setup.request.enemy.attack = 1000;
    const settings = {secondsPerTurn:15,characters:{},reactionSettings:{target:"0",enemyTA:100,dodge:{"0":0}}};
    const turn = calculateBattleTurn(buildBattleTurnRequest(r.setup,r.state,"downside",settings,undefined,false));
    const next = applyGeneratedTurn(r.state,turn,[],{rollEnemyAttack:true,random:()=>.5});
    assert.equal(next.events.filter(e => e.note.includes("饗宴幻惑・回避カウンター")).length, both || axe ? 5 : 3);
  }
});

test("Apsaras: Thunder applies Swan Song to each 20% charge gain", () => {
  const r = trial("190301", ["9532"], 20, [jobMain("1040210000"),jobMain("1040315100",2),jobMain("1040315100",3)]);
  r.use("9532");
  r.state.party[0].charge = 0;
  r.use("class4-apsaras:fixed:1");
  assert.equal(r.state.party[0].charge, 44);
});

test("Apsaras: crown resets on damage; feast cannot be used until turn seven",()=>{
  const r=trial("190301",["202191","202201"],20,[jobMain("1040217400")]);
  r.use("202191");
  assert.throws(()=>r.use("202201"),/7ターン/);
  for(let n=1;n<=5;n++)r.step();
  assert.equal(applyStats(r.state.actionState,0,6).jobSupplementalDamage,150000);
  Object.assign(r.state,enemyTurn(r));
  assert.equal(r.state.actionState.weaponCasts.crownLevel,0);
  r.use("202201");
  assert.equal(enemyTurn(r).party[0].hp,r.state.party[0].hp);
});

test("Berserker: Blood Rage spends a quarter of current HP after CA and sharp is consumed on the next normal",()=>{
  const r=trial("100301",["202091"],20,[jobMain("1040016100")]);
  r.context.deck.protagonist.elementCode="1";
  r.state.party[0].hp=12001;
  r.state.party[0].charge=100;
  r.use("202091");
  r.step(undefined,{},true);
  assert.equal(r.state.party[0].hp,9001);
  assert.equal(applyStats(r.state.actionState,0,2).fallingMist,true);
  r.step();
  assert.ok(!r.state.actionState.weaponCasts.bloodSharp);
  r.use("202091");
  assert.ok(!r.state.actionState.weaponCasts.bloodRage);
});

test("Relic cells: lightning stacks after each ougi, brutal needs three matching charges",()=>{
  const r=trial("450301",["203281","203361"],20,[jobMain("1040016100")]);
  r.context.deck.protagonist.elementCode="1";
  r.use("class4-relic-buster:fixed:1");
  assert.equal(r.use("203281").find(e=>e.kind==="manual-ability").hitCount,3);
  r.use("203361");
  for(const p of r.state.party)p.charge=100;
  const t=r.step(undefined,{},true);
  assert.equal(t.events.find(e=>e.abilityId==="lightning").hitCount,3);
  assert.equal(r.state.actionState.weaponCasts.cells,4);
  assert.equal(r.state.actionState.weaponCasts.brutalCells,1);
  for(const kind of ["lightningAttack","lightningFire"])
    assert.equal(r.state.actionState.weaponDebuffs.find(d=>d.kind===kind).count,2);
  r.state.actionState.weaponCasts.brutalCells=2;
  r.state.party[0].charge=100;
  assert.equal(r.step(undefined,{},true).brutal.hitCount,1);
  assert.equal(r.state.actionState.weaponCasts.brutalCells,0);
  assert.ok(r.state.events.some(e=>e.note.includes("ブルータルセル・3消費")));
});
test("Hyper Velocity: sequential party effects, reset only on a large hit",()=>{
  for(const full of [false,true]){
    const r=trial("450301",["203301"],20,[jobMain("1040016100")]);
    r.context.deck.protagonist.elementCode="1";
    if(full)r.use("class4-relic-buster:fixed:1");
    r.use("203301");
    assert.equal(r.state.actionState.weaponCasts.cells,0);
    assert.equal(r.state.actionState.statBuffs?.filter(b=>b.frame==="velocityGuard").length??0,full?4:0);
    assert.equal(applyStats(r.state.actionState,2,1)?.elementAttackPercent??0,full?20:0);
    assert.ok(enemyTurn(r,{},100).actionState.weaponCasts.readyOnTurn["203301"]);
    if(!full) {
      const threshold=Math.ceil(r.state.party[0].maxHp/4);
      assert.ok(enemyTurn(r,{},threshold-1).actionState.weaponCasts.readyOnTurn["203301"]);
      assert.equal(enemyTurn(r,{},threshold).actionState.weaponCasts.readyOnTurn["203301"],undefined);
    }
  }
});
test("Enthusiasm: all living members pay 30, regenerate and reduce damage, ties only includes harp users",()=>{
  const r=trial("270301",["202991","203021"],20,[jobMain("1040814500")]);
  for(const p of r.state.party)p.charge=30;
  r.state.party[2].charge=29;
  assert.throws(()=>r.use("202991"),/30%/);
  r.state.party[2].charge=30;
  r.use("202991");
  assert.deepEqual(r.state.party.map(p=>p.charge),[0,0,0,0]);
  assert.throws(()=>r.use("203021"),/楽器/);
  const hp=r.state.party[0].hp;
  assert.equal(enemyTurn(r,{},2000).party[0].hp,hp);
  r.context.deck.characters[0].characterId="3040038000";
  r.use("203021");
  assert.deepEqual(r.state.actionState.statBuffs.filter(b=>b.frame==="ties").map(b=>b.slot),[0,1]);
  const stats=applyStats(r.state.actionState,1,1);
  assert.equal(stats.jobChargePercent,30);
  assert.equal(stats.jobChargeCapPercent,20);
  assert.equal(stats.damageCapPercent,10);
  assert.equal(multiattackBuffs(r.state.actionState,1,1).ta,50);
});
test("Picking Harmonics: ten buffs trigger six more hits per ougi without starting another cooldown",()=>{
  for(const count of [9,10]){
    const r=trial("270301",["203001"],20,[jobMain("1040814500")]);
    r.setup.request.battleEffects={buffCount:count};
    r.state.party[0].charge=200;
    assert.equal(r.use("203001").find(e=>e.kind==="manual-ability").hitCount,6);
    const t=r.step(undefined,{},true);
    assert.deepEqual(t.events.filter(e=>e.abilityId==="picking").map(e=>e.hitCount),count===10?[6,6]:[]);
    assert.equal(t.events.filter(e=>e.effect==="dispel").length,count===10?2:0);
  }
});
test("Viennese Waltz and Martial Choreography: no ougi, TA, 30-hit payoff and charge cost",()=>{
  const r=trial("280301",["203231","203261"],20,[jobMain("1040108200")]);
  const ball=trial("280301",["201051"],20,[jobMain("1040108200")]);
  ball.use("201051");
  assert.equal(multiattackBuffs(ball.state.actionState,1,1).ta,30);
  assert.equal(applyStats(ball.state.actionState,1,1)?.abilityNormalPursuitPercent,undefined);
  (ball.state.actionState.statBuffs??=[]).push({frame:"partyDA",slot:1,amount:20,expiresOnTurn:9});
  assert.equal(multiattackBuffs(ball.state.actionState,1,6).da,70);
  assert.equal(multiattackBuffs(ball.state.actionState,1,7).da,20);
  r.use("203231");
  r.use("203261");
  r.state.party[0].charge=100;
  const before=structuredClone(r.state);
  const t=r.step(undefined,{},true);
  assert.equal(t.events.find(e=>!e.actorPosition&&e.kind==="normal").attackCount,3);
  assert.equal(r.state.party[0].charge,70);
  assert.equal(r.state.actionState.statBuffs.filter(b=>b.frame==="waltzLevel").length,4);
  for(const n of [29,30]){
    const after=applyGeneratedTurn(before,t,Array.from({length:n},(_,i)=>({kind:"damage",actorPosition:i%4,damage:10})));
    assert.equal(after.actionState.statBuffs.some(b=>b.frame==="danceSharp"),n===30);
    if(n===30) Object.assign(r.state,after);
  }
  assert.equal(applyStats(r.state.actionState,1,2).damageCapPercent,2);
  r.state.party[0].charge=0;
  r.step();
  assert.equal(r.state.actionState.statBuffs.find(b=>b.frame==="waltzLevel").amount,1);
});
test("Actuation only buys missing cells, at 500 HP each",()=>{
  const r=trial("290201",["200181"],20,[jobMain("1040502500")]);
  assert.throws(()=>r.use("200181"),/起動/);
  r.use("ex1-mechanic:fixed:1");
  assert.throws(()=>r.use("200181"),/容量/);
  r.use("ex1-mechanic:fixed:2");
  r.state.party[0].hp=999;
  assert.throws(()=>r.use("200181"),/1000/);
  r.state.party[0].hp=10000;
  r.use("200181");
  assert.equal(r.state.party[0].hp,9500);
  assert.equal(r.state.actionState.weaponCasts.companion.energy,10);
});
test("Rational Shot applies self-element defense down after damage",()=>{
  const r=trial("170301",["200101"],20,[jobMain("1040708700")]);
  r.context.deck.protagonist.elementCode="2";
  assert.equal(r.use("200101").find(e=>e.kind==="manual-ability").damage.trace.intrinsicMultiplier,3);
  assert.equal(r.state.actionState.weaponDebuffs[0].kind,"rhythmWater");
});

test("Yamato counter raises Yashiori, Hail pays by level, Seasplitter interrupts a cancellable omen once",()=>{
  const r=trial("460301",["202111","202131"],20,[jobMain("1040908800")]);
  r.context.deck.protagonist.elementCode="1";
  r.use("202111");
  const after=enemyTurn(r);
  assert.equal(after.actionState.weaponCasts.yashiori,2);
  assert.equal(after.party[0].hp,r.state.party[0].hp);
  assert.ok(after.events.some(e=>e.note.includes("後之閃")));
  Object.assign(r.state,after);
  for(const m of r.state.party)m.charge=0;
  r.use("202131");
  assert.deepEqual(r.state.party.map(m=>m.charge),[10,10,7,10]);
  assert.equal(r.state.actionState.weaponCasts.fatalGauge,30);
  const split=trial("460301",["202141","203181"],20,[jobMain("1040908800")]);
  split.context.deck.protagonist.elementCode="1";
  const omen={reactionSettings:{omenRequirement:12}};
  assert.throws(()=>split.use("202141",omen),/Lv8/);
  split.use("class4-yamato:fixed:1",omen);
  split.state.actionState.weaponCasts.yashiori=8;
  assert.throws(()=>split.use("202141"),/予兆/);
  const hits=split.use("202141",omen).filter(e=>e.kind==="manual-ability");
  assert.equal(hits.length,3);
  assert.equal(hits.reduce((n,h)=>n+h.damage.trace.intrinsicMultiplier,0),40);
  assert.throws(()=>split.use("203181",omen),/予兆/);
});
test("Gizoku: bounty scales through eight hits and triggers the same stacks at five",()=>{
  for(const level of [0,4,5,7,9]){
    const r=trial("140301",["203141"]);
    r.setup.request.battleEffects={enemyBountyLevel:level};
    assert.equal(r.use("203141").find(e=>e.kind==="manual-ability").hitCount,Math.min(8,level+1));
    const hit=r.step().events.find(e=>e.abilityId==="chivalry");
    assert.equal(hit?.hitCount,level>=5?Math.min(8,level+1):undefined);
    assert.equal(r.state.actionState.weaponDebuffs.find(b=>b.kind==="gizokuDefense").count,level>=5?2:1);
  }
});
test("Gizoku: three-way split expires and TA drains exactly once per attack",()=>{
  const r=trial("140301",["203131","203161"]);
  r.step("203131",{},false,"upside");
  assert.equal(r.state.enemy.bounty,5);
  r.use("203161");
  for(const m of r.state.party)m.hp-=1000;
  const previous=r.state.party[0].hp;
  const attack=r.step(undefined,{},false,"upside");
  assert.equal(attack.events.find(e=>e.kind==="normal").splitCount,3);
  assert.equal(r.state.events.filter(e=>e.note.includes("義侠の神髄・無属性")&&e.amount===555555).length,1);
  assert.ok(r.state.party[0].hp>previous);
  assert.equal(r.step().events.find(e=>e.kind==="normal").splitCount,1);
});
test("Chaos flames: 12 separate effects, shared stacking on normal attacks, turn and second timers",()=>{
  for(const count of [11,12]){
    const r=trial("150301",["202291"]);
    r.setup.request.battleEffects={enemyDebuffCount:count};
    assert.equal(!!r.step().events.find(e=>e.abilityId==="bleak"),count===12);
  }
  const r=trial("150301",["202291","202301"]);
  r.use("202301");
  assert.equal(r.state.actionState.weaponDebuffs.length,12);
  assert.equal(r.state.actionState.weaponDebuffs.filter(b=>b.expiresOnTurn===7).length,4);
  assert.equal(r.state.actionState.weaponDebuffs.filter(b=>b.expiresAt===180).length,8);
  assert.equal(r.use("202291").find(e=>e.kind==="manual-ability").hitCount,2);
  const t=r.step();
  assert.equal(t.events.find(e=>e.abilityId==="bleak").hitCount,2);
  assert.equal(r.state.actionState.weaponDebuffs.find(b=>b.kind==="bleakDA").count,2);
  assert.ok(r.state.events.some(e=>e.actor==="腐敗"&&e.amount===10000));
});
test("Hiding and Choke: self and party durations differ from reuse",()=>{
  const a=trial("260301",["200151"]);
  a.use("200151");
  assert.equal(multiattackBuffs(a.state.actionState,0,1).da,20);
  assert.equal(multiattackBuffs(a.state.actionState,0,4).da,0);
  const w=trial("130301",["420"]);
  w.use("420");
  assert.equal(w.state.actionState.statBuffs.filter(b=>b.frame==="choke"&&b.expiresOnTurn===4).length,4);
});

test("Glorious Vow and double strike require blade energy and apply only to sabre/katana users",()=>{
  const r=trial("230301",["202411","202441"],20,[jobMain("1040016100")]);
  r.context.deck.protagonist.elementCode="1";
  const vow=characterSlot=>r.use({kind:"weapon-ability",abilityId:"202411",characterSlot});
  assert.throws(()=>vow(3),/剣気/);
  r.use("ex2-the-glory:fixed:1");
  assert.throws(()=>vow(2),/剣または刀/);
  vow(3);
  assert.equal(r.state.actionState.weaponCasts.bladeEnergy,7);
  assert.equal(applyStats(r.state.actionState,3,1).damageCapPercent,10);
  assert.equal(applyStats(r.state.actionState,3,1).normalBuffPercent,100);
  assert.throws(()=>r.use("202441"),/15/);
  r.state.actionState.weaponCasts.bladeEnergy=15;
  r.use("202441");
  assert.equal(r.state.actionState.weaponCasts.bladeEnergy,0);
  const t=r.step();
  assert.deepEqual(r.state.party.map(p=>t.events.filter(e=>e.kind==="normal"&&e.actorPosition===p.slot).length),[2,1,1,2]);
});
test("Gloryblade counts MC once and draws unique buffs",()=>{
  const r=trial("230301",["202421"]);
  const hit=r.step("202421",{},false,"upside").events.find(e=>e.kind==="manual-ability");
  assert.equal(hit.hitCount,2);
  for(const frame of ["strength","jobDrain"])assert.equal(r.state.actionState.statBuffs.filter(b=>b.frame===frame).length,4);
  r.step();
});
test("Sword Master guts checks quarter HP and counters only after being hit",()=>{
  for(const delta of [-1,0]){
    const r=trial("230201",["200121"],20,[jobMain("1040016100")]);
    r.context.deck.protagonist.elementCode="1";
    r.use("200121");
    const hero=r.state.party[0];
    hero.hp=Math.ceil(hero.maxHp/4)+delta;
    const after=enemyTurn(r,{},hero.maxHp);
    assert.equal(after.party[0].hp,delta===0?1:0);
    assert.equal(after.events.some(e=>e.note.includes("斬釘截鉄・被ダメージカウンター")),delta===0);
  }
});
test("Lapin Blanc: one autorevive, then TA and triple damage proc, no second revival",()=>{
  const r=trial("120301",["202381"]);
  r.use("202381");
  assert.equal(r.state.actionState.statBuffs.some(b=>b.frame==="lapinBack"),false);
  const after=enemyTurn(r,{},999999);
  assert.equal(after.party[0].hp,after.party[0].maxHp);
  Object.assign(r.state,after);
  const t=r.step();
  assert.equal(t.events.find(e=>e.kind==="normal").attackCount,3);
  assert.equal(t.events.find(e=>e.abilityId==="lapin").hitCount,3);
  assert.equal(enemyTurn(r,{},999999).party[0].hp,0);
});
test("Arcane Field: levels 1–7 cost 40–100 and end after 12 hits or insufficient charge",()=>{
  const r=trial("130301",["202891"]);
  r.use("202891");
  assert.equal(applyStats(r.state.actionState,2,1).perpetuityBuffPercent,30);
  for(let level=1;level<=7;level++){
    r.state.party[0].charge=100;
    const n=r.state.events.length;
    r.step();
    assert.equal(r.state.party[0].charge,70-level*10);
    assert.equal(r.state.events.slice(0,r.state.events.length-n).filter(e=>e.note.includes("魔術結界・ターン終了時")&&e.amount>0).length,5+level);
  }
  assert.equal(r.state.actionState.statBuffs.some(b=>b.frame==="arcane"),false);
  const low=trial("130301",["202891"]);
  low.use("202891");
  low.state.party[0].charge=0;
  low.step();
  assert.equal(low.state.actionState.statBuffs.some(b=>b.frame==="arcane"),false);
});

test("Arcane Field: a reserve receives the live level, and losing the caster ends it without another attack", () => {
  for (const slot of [0,1]) {
    const r = trial("130301",["202891","3030"],20,[],deck => {
      deck.characters.push({characterId:"3040456000",nameHint:"イルザ",slot:4,position:"back",level:80,
        hpOverride:5000,attackOverride:12000});
    });
    r.use("202891");
    r.state.party[0].charge=100;
    const next=enemyTurn(r,{reactionSettings:{target:String(slot),dodge:{0:0,1:0}}},999999);
    assert.equal(next.party[0].hp>0,slot===1);
    assert.equal(next.events.filter(e=>e.note.includes("魔術結界・ターン終了時")&&e.amount>0).length,slot===1 ? 6 : 0);
    if (slot===1) assert.ok(next.party.some(m=>m.id==="3040456000" && m.slot===4));
    assert.equal(applyStats(next.actionState,slot===1 ? 4 : 1,next.turn)?.perpetuityBuffPercent ?? 0,slot===1 ? 30 : 0);
    assert.equal(multiattackBuffs(next.actionState,slot===1 ? 4 : 1,next.turn).da,slot===1 ? 100 : 0);
    assert.equal(next.actionState.statBuffs.some(b=>b.frame==="arcane"),slot===1);
  }
});

test("Shining II always hits light, 3.5–5x, then Holy Spike caps at 5k",()=>{
  for(const mode of ["upside","downside"]){
    const r=trial("120301",["4001"]);
    r.setup.request.enemy.elementCode="6";
    const damage=r.step("4001",{},false,mode).events.find(e=>e.kind==="manual-ability").damage;
    assert.equal(damage.trace.advantageous,true);
    assert.equal(damage.trace.intrinsicMultiplier,mode==="upside"?5:3.5);
    assert.equal(r.state.actionState.weaponDebuffs[0].expiresAt,180);
    r.step();
    assert.ok(r.state.events.some(e=>e.actor==="ホーリースパイク"&&e.amount===5000));
  }
});
test("Time on Target counts each bow/gun user once, including reserves",()=>{
  const r=trial("170301",["200761"]);
  const back={...r.context.deck.characters[0],characterId:"3040456000",slot:4,position:"back"};
  r.context.deck.characters.push(back);
  const hits=r.step("200761",{},false,"upside").events.find(e=>e.kind==="manual-ability");
  assert.equal(hits.hitCount,2);
  assert.deepEqual(r.state.actionState.weaponDebuffs.map(b=>b.kind),["armorDefenseII","rainAttack"]);
});
test("Twilight Zone only boosts superior non-light/dark elements, Chaos advances by seconds",()=>{
  function damage(enemy,seconds){
    const r=trial("170301",["1148","200101"],20,[jobMain("1040708700")]);
    r.context.deck.protagonist.elementCode="2";
    r.setup.request.enemy.elementCode=enemy;
    r.use("1148");
    r.state.actionState.elapsedSeconds=seconds;
    return r.use("200101").find(e=>e.kind==="manual-ability").damage;
  }
  assert.notDeepEqual(damage("1",179),damage("1",180));
  assert.deepEqual(damage("2",179),damage("2",180));
  const r=trial("150301",["1143","1600"]);
  r.use("1143");
  assert.equal(r.state.actionState.weaponCasts.chaosUntil,180);
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn["1143"],16);
  assert.deepEqual([0,59,60,119,120,179,180].map(t=>chaosStage(180,t)),[1,1,2,2,3,3,0]);
});
test("Viking: Jomsborg cap applies to only the first attack of each ally, including double strikes and reactivated ougis",()=>{
  for (const charge of [false,true]) {
    const r=trial("100401",["201641"],20,[jobMain("1040016100")],d=>{d.protagonist.elementCode="1"});
    r.step("201641",{},false,"upside");
    const state=r.state.actionState;
    if (charge) {
      state.weaponCasts.recastCharge=true;
      r.state.party[0].charge=100;
    } else state.statBuffs.push({slot:0,frame:"highDouble",amount:1,status:"6107",expiresOnTurn:2});
    const turn=r.step(undefined,{},charge);
    const hits=turn.events.filter(e=>!e.actorPosition&&e.kind===(charge?"charge-attack":"normal"));
    const caps=hits.map(e=>charge?e.damage.trace.capContributions.battleBuffCap:e.calculation.normalAttackSupport.damageCapPercent);
    assert.equal(caps.length,2);
    assert.equal(caps[0]-caps[1],10,JSON.stringify(caps));
    assert.ok(!r.state.actionState.statBuffs.some(b=>!b.slot&&b.frame==="jomsCap"));
    assert.equal(applyStats(r.state.actionState,1,r.state.turn)?.jobChargePercent,30);
  }
});

test("Viking: Jomsborg grants the main weapon element, not a different elemental bonus to each ally",()=>{
  const r=trial("100401",["201641"],20,[jobMain("1040016100")],d=>{d.protagonist.elementCode="1"});
  r.step("201641",{},false,"normal",()=>.31);
  assert.equal(applyStats(r.state.actionState,0,1).elementAttackPercent,20);
  assert.equal(applyStats(r.state.actionState,1,1)?.elementAttackPercent??0,0);
});

test("Viking: Jomsborg extends existing shields and the last turn of multi-turn buffs before its own barrier",()=>{
  const r=trial("100401",["201641"],20,[jobMain("1040016100")],d=>{d.protagonist.elementCode="1"});
  r.step();
  const state=r.state.actionState;
  r.state.party[0].shield={amount:3000,expiresOnTurn:3};
  r.state.party[1].shield={amount:4000,expiresOnTurn:Number.MAX_SAFE_INTEGER};
  r.state.party[2].shield={amount:5000,expiresOnTurn:2};
  state.allyBuffs={0:{"6622":{count:1,expiresOnTurn:3},"1044":{count:1,expiresOnTurn:3},
    "1279":{count:1,expiresOnTurn:3,criticals:[{source:"225971",expiresOnTurn:3}]}}};
  r.use("201641");
  assert.deepEqual(r.state.party.map(m=>m.shield.expiresOnTurn),[4,Number.MAX_SAFE_INTEGER,5,5]);
  const buffs=r.state.actionState.allyBuffs[0];
  assert.equal(buffs["6622"].expiresOnTurn,4);
  assert.equal(buffs["1279"].criticals[0].expiresOnTurn,4);
  assert.equal(buffs["1044"].expiresOnTurn,3);
});

test("Jomsborg extends existing multi-turn buffs before drawing two, ignores 1-turn effects",()=>{
  const r=trial("100401",["201641","51","302"],20,[jobMain("1040016100")]);
  r.context.deck.protagonist.elementCode="1";
  r.use("51");
  r.use("302");
  const original=structuredClone(r.state.actionState.statBuffs);
  r.use("201641");
  for(const row of original) {
    const after=r.state.actionState.statBuffs.find(b=>b.frame===row.frame&&b.slot===row.slot);
    assert.equal(after.expiresOnTurn,row.expiresOnTurn+(row.frame==="selfDA"||row.frame==="selfTA"?1:0));
  }
  assert.equal(r.state.actionState.statBuffs.filter(b=>b.frame==="jomsAccuracy"&&b.expiresOnTurn===4).length,4);
  assert.equal(r.state.party[0].shield.amount,2000);
  r.step();
});

test("Mad Vitality: non-MC living target, 20% minimum, permanent max HP loss persists in saves",()=>{
  const r=trial("200301",["200461"]);
  const cast=slot=>r.use({kind:"weapon-ability",abilityId:"200461",characterSlot:slot});
  assert.throws(()=>cast(0),/主人公以外/);
  const base=r.state.party[1].maxHp;
  r.state.party[1].hp=Math.ceil(base*.2)-1;
  assert.throws(()=>cast(1),/20%/);
  r.state.party[1].hp=base;
  cast(1);
  assert.equal(r.state.party[1].maxHp,base-Math.floor(base/10));
  assert.equal(r.state.party[1].hp,r.state.party[1].maxHp);
  const save=serializeBattleSession(r.setup,r.state,[],{secondsPerTurn:15,characters:{}},"downside");
  const restored=restoreBattleSession(save,r.setup,createInitialBattleState(r.setup));
  assert.equal(restored.state.party[1].maxHp,base-Math.floor(base/10));
  const next=enemyTurn(r,{reactionSettings:{target:"1"}});
  assert.equal(next.actionState.statBuffs.find(b=>b.frame==="madCounter").amount,4);
  assert.ok(next.events.some(e=>e.note.includes("マッドバイタリティ・反撃")));
  for(let i=0;i<3;i++)r.step();
  cast(1);
  assert.equal(r.state.party[1].maxHp,base-Math.floor(base/5));
});
test("Outperform: consumes the boost on first ougi, one free reactivation, five HP ticks",()=>{
  const r=trial("200301",["202701"]);
  const hp=r.state.party[1].maxHp;
  r.state.party[1].charge=100;
  r.use({kind:"weapon-ability",abilityId:"202701",characterSlot:1});
  const before=applyStats(r.state.actionState,1,1);
  assert.equal(before.jobChargePercent,60);
  const t=r.step(undefined,{},true);
  assert.equal(t.events.filter(e=>e.actorPosition===1&&e.kind==="charge-attack").length,2);
  assert.equal(t.events.filter(e=>e.actorPosition===1&&e.chargeCost===100).length,1);
  assert.equal(r.state.actionState.statBuffs.some(b=>b.frame==="outperform"),false);
  for(let i=0;i<5;i++)r.step();
  assert.equal(r.state.party[1].hp,hp-5*Math.min(1000,Math.ceil(hp/10)));
});
test("Rupie Flip: choose simulated cost, cap per battle, plain damage only",()=>{
  const r=trial("140301",["7500"]);
  const flip=command=>r.use({kind:"weapon-ability",abilityId:"7500",command});
  assert.throws(()=>flip("9999"),/選択/);
  const start=r.state.enemy.hp;
  for(let i=0;i<10;i++)flip("10000");
  assert.equal(start-r.state.enemy.hp,100000);
  assert.equal(r.state.actionState.weaponCasts.rupies,100000);
  assert.equal(r.state.actionState.protagonistHitCount,10);
  assert.throws(()=>flip("1000"),/10万/);
});
test("Wrestler: Tag uses the next living frontline slot, including Grimnir's gauge penalty", () => {
  const check = (order, fallen) => {
    const r = trial("160301",["202491","3030"]);
    r.state.rotation = {front:order};
    r.state.reserves = [];
    if (fallen) r.state.party[1].hp = 0;
    r.use("202491");
    assert.deepEqual(r.state.actionState.statBuffs.filter(b=>b.frame==="tag").map(b=>b.slot),[0,2]);
    r.state.party[2].charge=0;
    const generated=r.step();
    const gauge = generated.events.filter(e=>e.actorPosition===2 && e.effect==="charge-ready").at(-1);
    assert.equal(r.state.party[2].charge,(gauge?.value??0)+10);
  };
  check([0,2,1,3],false);
  check([0,1,2,3],true);
});

test("Wrestler: the fifth Tag charge respects Shorted while granting reactivation", () => {
  const r = trial("160301",["202491"]);
  r.use("202491");
  for(let i=0;i<4;i++) r.step();
  r.state.party[1].charge = 10;
  r.state.actionState.statBuffs.push({slot:1,frame:"shorted",status:"",amount:1,expiresOnTurn:6});
  r.step();
  assert.equal(r.state.party[1].charge,10);
  assert.ok(r.state.actionState.statBuffs.some(b=>b.slot===1 && b.frame==="tagCharge"));
});

test("Wrestler: a knockout on either side disbands the tag before turn-end rewards", () => {
  for (const slot of [0,1]) {
    const r=trial("160301",["202491"]);
    r.use("202491");
    r.step();
    assert.equal(applyStats(r.state.actionState,1,2).jobChargePercent,10);
    const fallen=r.state.party[slot];
    fallen.hp=1; // False Finish cannot save a wrestler already at 1 HP.
    const after=enemyTurn(r,{reactionSettings:{target:String(slot)}},fallen.hp*2,true);
    assert.equal(after.party[slot].hp,0);
    assert.equal(after.actionState.weaponCasts.tagStart,undefined);
    assert.ok(!after.actionState.statBuffs?.some(b=>b.frame==="tag"));
  }
});

test("Wrestler tag pairs only the next member, triggers on fifth turn and disbands",()=>{
  const r=trial("160301",["202491"],20,[jobMain("1040612700")]);
  r.context.deck.protagonist.elementCode="1";
  r.use("202491");
  for(let i=0;i<5;i++)r.step();
  assert.equal(applyStats(r.state.actionState,1,6).jobChargePercent,50);
  assert.deepEqual(r.state.actionState.statBuffs.filter(b=>b.frame==="tagCharge").map(b=>b.slot),[0,1]);
  const turn=r.step(undefined,{},true);
  for(const pos of [0,1])assert.equal(turn.events.filter(e=>e.kind==="charge-attack"&&e.actorPosition===pos).length,2);
  r.use("202491");
  assert.equal(r.state.actionState.weaponCasts.tagStart,undefined);
  assert.equal(r.state.actionState.statBuffs.some(b=>b.frame==="tag"),false);
});
test("Fighting Song: seventh TA resets damage cooldowns and boosts the following turn",()=>{
  const r=trial("160301",["202501","1000"]);
  r.use("202501");
  for(let i=0;i<6;i++)r.step(undefined,{},false,"upside");
  r.use("1000");
  assert.ok(r.state.actionState.weaponCasts.readyOnTurn["1000"]);
  r.step(undefined,{},false,"upside");
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn["1000"],undefined);
  assert.equal(applyStats(r.state.actionState,0,8).jobAssassinPercent,50);
  r.step();
  assert.equal(applyStats(r.state.actionState,0,9)?.jobAssassinPercent,undefined);
});
test("Heel Time trial: each Sun action stacks defense down before the next hit, including the counter", () => {
  const r = trial("160301", ["202511"], 20, [jobMain("1040612700")], deck => {
    deck.protagonist.elementCode = "1";
    deck.summons = [{position:"grid",slot:2,summonId:"2040321000",level:200,uncapLevel:5}];
  });
  r.use({kind:"summon",slot:"deck:grid:2"});
  const first = r.step();
  const skills = first.events.filter(e => e.abilityId === "heelNormal");
  assert.deepEqual(skills.map(e => e.hitCount), [3,3]);
  const pre = event => event.damage.trace.commonPreAbilityDamage;
  const base = pre(skills[0]);
  const check = (event, fraction) => assert.ok(Math.abs(pre(event) * fraction / base - 1) < .001, event.name + " " + pre(event) / base);
  check(skills[1], .9);
  r.state.party[0].charge = 0;
  const t2 = r.step();
  check(t2.events.find(e => e.abilityId === "heelNormal"), .8);
  r.state.party[0].charge = 100;
  const ca = r.step().events.find(e => e.abilityId === "heelOugi");
  check(ca, .6);
  const t4 = r.step();
  check(t4.events.find(e => e.abilityId === "heelNormal"), .6);
  check(t4.heelSpecial, .5);
  assert.equal(t4.protagonistCalculation.baseDamage.defenseIgnore.defenseDownPercent, 50);
  // Fit one unattenuated normal base to the wind dummy across all stacks and triggers.
  const normal = 23125.357;
  for (const [down, normals, hits, skill] of [
    [0,[22363,22571],[30213,31903,30766],skills[0]],
    [10,[26106,26389,25207],[33330,34150,35243],skills[1]],
    [20,[29601,28763,27722],[37535,36767,36959],t2.events.find(e => e.abilityId === "heelNormal")],
    [40,[],[156501],ca],
    [40,[39545,39583,37926],[53018,52864,51686],t4.events.find(e => e.abilityId === "heelNormal")],
    [50,[45696,44632,48332],[86507,81631,82555,80033],t4.heelSpecial],
    [50,[44124,43939,47824,44309,44817,47176,47870],[62453,59441,60732,62638,60978,63621,62453,63683,62207],skills[0]],
    [50,[],[200217,190561],ca],
    [50,[46575,47130,47315,45696,47269,46066],[60609,63929,61224,63560,63990,60794,61162,59687,60917],skills[0]],
    [50,[48055],[86170,85078],t4.heelSpecial],
  ]) {
    const raw = normal / (1 - down / 100);
    checkTrialNormals(raw, normals);
    const trace = { ...trialStages(skill.damage.trace, raw, 0, .36), commonPreAbilityDamage: raw / 1.318, amplificationPercent: 28.8 };
    for (const y of hits) assert.ok(trialRolls.some(roll => skillHit(trace, roll, 0) === y), "Heel Time " + y);
  }
});

test("Heel Time: Championship Belt cannot trigger a single retaliation three times on a triple attack", () => {
  const r = trial("160301", ["202511"], 20, [jobMain("1040609400")]);
  r.state.party[0].charge = 100;
  r.state.enemy.attacks = true;
  r.setup.request.enemy.attack = 1000;
  const settings = {secondsPerTurn:15,characters:{},reactionSettings:{target:"0",enemyTA:100}};
  const t = calculateBattleTurn(buildBattleTurnRequest(r.setup, r.state, "downside", settings, undefined, false));
  const next = applyGeneratedTurn(r.state, t, [], {rollEnemyAttack:true});
  assert.equal(next.events.filter(e => e.kind === "enemy-damage").length, 3);
  assert.equal(next.events.filter(e => e.note?.includes("ヒール・タイム・反撃")).length, 1);
});

test("Heel Time: no cast, normal follow-up, forced charge only for wrestler and single counter",()=>{
  const r=trial("160301",["202511"],20,[jobMain("1040612700")]);
  r.context.deck.protagonist.elementCode="1";
  assert.throws(()=>r.use("class4-wrestler:fixed:1"),/使用不可/);
  r.state.party[0].charge=0;
  const t=r.step();
  assert.equal(t.events.find(e=>e.abilityId==="heelNormal").hitCount,3);
  assert.equal(r.state.actionState.weaponDebuffs.length,2);
  for(const p of r.state.party)p.charge=100;
  const u=r.step();
  assert.deepEqual(u.events.filter(e=>e.kind==="charge-attack").map(e=>e.actorPosition),[0]);
  assert.equal(u.events.find(e=>e.abilityId==="heelOugi").hitCount,1);
  assert.equal(applyStats(r.state.actionState,0,3).abilityNormalPursuitPercent,30);
  assert.equal(enemyTurn(r).events.filter(e=>e.note.includes("ヒール・タイム・反撃")).length,1);
});

test("Diatonic Harmony and Astrapste apply gauge bonuses on manual and automatic gains", () => {
  const boost = {slot:0,frame:"chargeGain",amount:70,status:"1074",expiresOnTurn:4};
  const song = trial("180301",["202341"],20,[jobMain("1040814500")]);
  song.use("202341");
  song.state.actionState.statBuffs.push(boost);
  song.state.party[0].charge=0;
  song.step();
  assert.equal(song.state.party[0].charge,34);
  const r = trial("300301",["202961"],20,[jobMain("1040016100")],deck => deck.protagonist.elementCode="1");
  r.step();
  (r.state.actionState.statBuffs ??= []).push(boost);
  r.state.party[0].charge=0;
  r.use("202961");
  assert.equal(r.state.party[0].charge,34);
  for (const member of r.state.party) member.charge=100;
  const t = r.step(undefined,{},true);
  assert.ok(t.chainBurst);
  assert.equal(t.astraps.gain,34);
  assert.equal(r.state.party[0].charge,34);
});

test("Diatonic Harmony: skip MC normal, allies get 2 buffs or all six on seventh, minuet resets at 10",()=>{
  const r=trial("180301",["202341","202361"],20,[jobMain("1040814500")]);
  r.use("202341");
  r.use("202361");
  const buffs=()=>r.state.actionState.statBuffs.filter(b=>b.frame.startsWith("harmony"));
  const lvl=()=>r.state.actionState.statBuffs.find(b=>b.frame==="minuet");
  r.state.party[0].charge=0;
  const t=r.step(undefined,{},false,"upside");
  assert.ok(!t.events.find(e=>e.kind==="normal"&&!e.actorPosition));
  assert.equal(r.state.party[0].charge,20);
  assert.equal(buffs().length,6);
  assert.equal(lvl().amount,t.tripleAttackActions);
  lvl().amount=9;
  const turn=r.step(undefined,{},false,"upside");
  assert.equal(turn.accelerando.hitCount,6);
  assert.equal(lvl().amount,0);
  for(let i=0;i<5;i++)r.step();
  assert.equal(buffs().length,18);
  assert.ok(buffs().every(b=>b.slot!==0));
  r.use("202341");
  assert.ok(r.step().events.some(e=>e.kind==="normal"&&!e.actorPosition));
  assert.equal(buffs().length,0);
});
test("Ultimate Ensemble: 3 Fated Chains, 2 songs, only allies receive the selected effect",()=>{
  for(const command of ["英傑","戦神"]){
    const r=trial("180401",["203891"],20,[jobMain("1040814500")]);
    const play=()=>r.use({kind:"weapon-ability",abilityId:"203891",command});
    const chain=()=>r.use({kind:"fated-chain"});
    assert.throws(play,/アルパ/);
    assert.throws(chain,/FCゲージ/);
    for(let i=0;i<3;i++){
      for(let j=1;j<=2;j++){
        for(const p of r.state.party)p.charge=100;
        r.step(undefined,{},true);
        assert.equal(r.state.actionState.weaponCasts.fatalGauge,50*j);
      }
      const hp=r.state.enemy.hp;
      chain();
      assert.equal(hp-r.state.enemy.hp,1500000);
      assert.equal(r.state.actionState.artifactTaken.remaining,30);
      assert.equal(r.state.actionState.weaponCasts.arpa,i+1);
    }
    for(const p of r.state.party)p.charge=0;
    play();
    assert.equal(r.state.actionState.weaponCasts.arpa,0);
    const t=r.step(undefined,{},true);
    assert.equal(t.events.filter(e=>e.kind==="normal"&&!e.actorPosition).length,1);
    if(command==="英傑")assert.equal(t.events.filter(e=>e.kind==="charge-attack").length,6);
    else assert.equal(t.events.filter(e=>e.kind==="normal"&&e.actorPosition&&e.attackCount===3).length,6);
  }
});
test("Fated Chain: one hero ougi contributes 10, a pair contributes 23 and Yamato gains 30 from Hail",()=>{
  const r=trial("460301",["203191","202131"],20,[jobMain("1040908800")]);
  r.context.deck.protagonist.elementCode="1";
  r.use("203191");
  r.use("202131");
  for(const p of r.state.party)p.charge=p.slot===0?100:0;
  r.step(undefined,{},true);
  assert.equal(r.state.actionState.weaponCasts.fatalGauge,40);
  for(const p of r.state.party)p.charge=p.slot<2?100:0;
  r.step(undefined,{},true);
  assert.equal(r.state.actionState.weaponCasts.fatalGauge,63);
  r.state.actionState.weaponCasts.fatalGauge=100;
  r.use({kind:"fated-chain"});
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn["203191"],undefined);
  r.step();
  assert.equal(r.state.actionState.artifactTaken,undefined);
});

function enterBout() {
  const r = trial("160401",["203541"],50,[jobMain("1040612700")]);
  assert.throws(() => r.use("203541"), /11ターン目/);
  for (let i = 0; i < 5; i++) r.step();
  assert.equal(r.state.actionState.weaponCasts.boutStandby, 6);
  r.use("203541");
  return r;
}

test("Sumo bout: standby, four temporary skills, solo, double strike and loss", () => {
  const r = enterBout();
  assert.throws(() => r.use("203541"), /専用/);
  assert.equal(battleAbility(r.state,r.state.party[0],3,r.context).label,"練気圧倒");
  assert.equal(battleAbility(r.state,r.state.party[1],0,r.context).action,undefined);
  r.state.party[0].hp = 7000;
  r.state.enemy.buffs = [{name:"test"}];
  assert.ok(r.use("bout-1").some(e => e.damage));
  assert.equal(r.state.enemy.buffs.length,0);
  r.use("bout-2");
  assert.equal(r.state.party[0].hp,8000);
  r.use("bout-3");
  r.use("bout-4");
  assert.equal(r.state.actionState.artifactTaken.remaining,6);
  assert.throws(() => r.use("bout-3"),/再使用/);
  const result = r.step();
  assert.deepEqual(result.events.filter(e => e.kind === "normal").map(e => [e.actorPosition,e.attackCount,e.pursuitHitCount]),[[0,3,3],[0,3,3]]);
  assert.equal(r.state.party[0].hp,9000);
  for (let i = 0; i < 3; i++) r.step();
  assert.equal(r.state.party[0].hp,0);
  assert.equal(r.state.actionState.weaponCasts.bout,undefined);
  assert.ok(r.step().events.some(e => e.actorPosition && e.kind === "normal"));
});

test("Sumo bout: one CA and crossing 20M grant champ at level five, restores other actors", () => {
  const r = enterBout();
  const hero = r.state.party[0];
  hero.charge = 100;
  Object.assign(r.state.actionState.weaponCasts.bout, { level: 3, damage: 19999999 });
  const request = buildBattleTurnRequest(r.setup,r.state,"downside",{secondsPerTurn:15,characters:{}},undefined,true);
  const turn = calculateBattleTurn(request);
  assert.equal(turn.events.find(e => e.kind === "charge-attack").damage.weaponId,"sumo");
  const state = applyGeneratedTurn(r.state,turn,[{kind:"damage",actorPosition:0,damage:1},...turn.events.filter(e=>e.kind==="effect")]);
  assert.equal(state.actionState.weaponCasts.champ,true);
  assert.equal(state.actionState.weaponCasts.bout,undefined);
  assert.equal(multiattackBuffs(state.actionState,0,state.turn).ta,100);
  assert.ok(state.party[0].hp);
});


function withReserve(id) {
  return trial(id === "202751" ? "140401" : "170301", [id],20,[], deck => {
    deck.characters.push({characterId:"3040456000",nameHint:"イルザ",slot:4,position:"back",level:80,
      hpOverride:5000,attackOverride:12000});
  });
}
function checkRotation(r) {
  const saved = serializeBattleSession(r.setup,r.state,[],{secondsPerTurn:15,characters:{}},"downside");
  const state = restoreBattleSession(saved,r.setup,createInitialBattleState(r.setup)).state;
  assert.deepEqual(state.rotation,r.state.rotation);
  assert.deepEqual(state.party.map(m=>m.id),r.state.party.map(m=>m.id));
}
const swapAction = (abilityId, ...exchange) => ({kind:"weapon-ability",abilityId,exchange});

test("Tactical Relocation: one reserve without stats cannot replace a lone hero",()=>{
  const r=trial("170301",["6205"],20,[],deck=>{
    deck.characters=[{characterId:"3040456000",nameHint:"イルザ",slot:4,position:"back",level:80}];
  });
  assert.ok(!battleAbility(r.state,r.state.party[0],1,r.context).action);
  assert.throws(()=>r.use(swapAction("6205",0,4)),/HP・ATK/);
});

test("Tactical Relocation: front order, MC order, self rejection, swap from reserve, restore",()=>{
  const r=withReserve("6205");
  assert.throws(()=>r.use(swapAction("6205",2,2)),/交代/);
  r.use(swapAction("6205",0,2));
  assert.deepEqual(r.step().events.filter(e=>e.kind==="normal").map(e=>e.actorPosition),[2,1,0,3]);
  checkRotation(r);
  const other=withReserve("6205");
  other.state.party[2].hp = 555;
  other.use(swapAction("6205",2,4));
  assert.equal(other.state.reserves[0].hp,555);
  assert.deepEqual(other.state.rotation.front,[0,1,4,3]);
  assert.deepEqual(other.step().events.filter(e=>e.kind==="normal").map(e=>e.actorPosition),[0,1,4,3]);
  checkRotation(other);
});

test("Tactical Relocation: only a move to the back removes buffs and debuffs, keeping charge and timers",()=>{
  for (const [slot,other] of [[0,2],[0,4],[2,4]]) {
    const r=withReserve("6205");
    r.step();
    const actor=r.state.party[slot];
    actor.charge=77;
    actor.debuffs=[{name:"test",removable:true,expiresOnTurn:10}];
    actor.shield={amount:1234,expiresOnTurn:10};
    actor.veil=true;
    r.state.actionState.statBuffs=[{slot,frame:"partyDA",amount:20,status:"1004",expiresOnTurn:5}];
    r.use(swapAction("6205",slot,other));
    const moved=[...r.state.party,...r.state.reserves].find(m=>m.slot===slot);
    assert.equal(moved.charge,77);
    assert.equal(moved.debuffs.length,Number(other!==4));
    assert.equal(!!moved.shield,other!==4);
    assert.equal(!!moved.veil,other!==4);
    assert.equal(r.state.actionState.statBuffs.some(b=>b.slot===slot&&b.frame==="partyDA"),other!==4);
    assert.equal(r.state.actionState.weaponCasts.readyOnTurn["6205"],r.state.turn+20);
  }
});

test("Tactical Relocation: moving to the second reserve still gives the original front member priority on KO",()=>{
  for(const slot of [0,2]){
    const r=trial("170301",["6205"],20,[],deck=>{
      for(const [slot,characterId] of [[4,"3040001000"],[5,"3040456000"]])
        deck.characters.push({characterId,slot,position:"back",level:80,hpOverride:5000,attackOverride:12000});
    });
    const outgoing=r.state.party[slot];
    outgoing.charge=55;
    assert.throws(()=>r.use(swapAction("6205",4,5)),/交代/);
    r.use(swapAction("6205",5,slot));
    checkRotation(r);
    r.state.party.find(m=>m.slot===1).hp=0;
    r.step();
    assert.deepEqual(r.state.rotation.front,slot?[0,2,5,3]:[5,0,2,3]);
    assert.equal(r.state.party.find(m=>m.slot===slot).charge,55);
    assert.deepEqual(r.state.reserves.map(m=>m.slot),[4]);
    checkRotation(r);
    r.step();
  }
});

test("Change swaps the MC with sub and returns on a knockout",()=>{
  const r=withReserve("6200");
  r.state.party[0].hp = 9000;
  r.use(swapAction("6200",0,4));
  checkRotation(r);
  assert.deepEqual(r.step().events.filter(e=>e.kind==="normal").map(e=>e.actorPosition),[4,1,2,3]);
  r.state.party.find(m=>m.slot===4).hp=0;
  r.step();
  assert.equal(r.state.party[0].hp,9000);
  assert.deepEqual(r.state.rotation.front,[0,1,2,3]);
  checkRotation(r);
});

test("Rearguard Relocation: starts turn four, strengthens all, only substitute gets followup, returns after five",()=>{
  const r=withReserve("203111");
  const action = swapAction("203111",0,4);
  assert.throws(()=>r.use(action),/4ターン/);
  for(let i=0;i<3;i++) r.step();
  r.use(action);
  assert.equal(r.state.actionState.statBuffs.filter(b=>b.frame.startsWith("backing")).length,4);
  for(let i=0;i<5;i++){
    checkRotation(r);
    assert.deepEqual(r.step().events.filter(e=>e.abilityId==="backing").map(e=>e.actorPosition),[4]);
  }
  assert.equal(r.state.turn,9);
  assert.equal(r.state.reserves[0].slot,4);
  assert.deepEqual(r.state.rotation.front,[0,1,2,3]);
  checkRotation(r);
  assert.throws(()=>r.use(action),/再使用/);
});

test("MC rotation: only King's feigned death triggers Ilsa and removes wings, neither revives the off-field MC",()=>{
  for (const id of ["203111","202751"]) {
    const king=id==="202751";
    const r=trial(king?"140401":"170301",[id],20,[],d=>{
      d.summons=[{summonId:"2040425000",slot:1,position:"main",level:150,uncapLevel:4}];
      d.characters[0].position="back";
      d.characters[0].slot=4;
      d.characters.push({characterId:"3040456000",nameHint:"イルザ",slot:1,position:"front",level:80,
        hpOverride:5000,attackOverride:12000});
    });
    while (r.state.turn<4) r.step();
    r.state.actionState.ilsa.readyOnTurn=[6,7,8];
    (r.state.actionState.weaponCasts??={readyOnTurn:{}}).autoRevive=true;
    r.use(swapAction(id,0,4));
    assert.equal(r.state.party[0].hp,0);
    assert.equal(r.state.actionState.ilsa.flowers,king?2:1);
    assert.deepEqual(r.state.actionState.ilsa.readyOnTurn,king?[4,4,4]:[6,7,8]);
    assert.equal(!!r.state.actionState.tripleZeroLost,king);
    r.step();
    assert.equal(r.state.actionState.ilsa.flowers,king?2:1);
    assert.equal(r.state.party[0].hp,0);
  }
});

test("Street King succession: charge is lost, KO triggers, successor leaves, MC gains permanent buffs",()=>{
  const r=withReserve("202751");
  const before = r.state.party[0].hp;
  r.state.party[0].charge=70;
  r.use(swapAction("202751",0,4));
  assert.equal(r.state.party[0].charge,0);
  assert.equal(multiattackBuffs(r.state.actionState,4,1).ta,20);
  checkRotation(r);
  r.step();
  r.state.party.find(m=>m.slot===4).hp=0;
  r.step();
  assert.equal(multiattackBuffs(r.state.actionState,0,3).da,50);
  assert.equal(multiattackBuffs(r.state.actionState,4,3).ta,0);
  assert.equal(r.state.party[0].hp,before);
  checkRotation(r);
});


test("Inherited job skills: Ulfhedinn, Diptych and Blood Oath run on the other catalog jobs",()=>{
  for(const job of ["100001","100101","100201","100401"]) {
    const r=trial(job,["200721"],job==="100401"?30:20);
    r.state.party[0].charge=100;
    r.use("200721");
    assert.equal(r.state.party[0].charge,0);
    assert.equal(r.step().events.find(e=>e.kind==="normal").attackCount,3);
  }
  const r=trial("300201",["200551"],20,[jobMain("1040016100"),jobMain("1040908800",2)]);
  r.state.party[0].charge=30;
  assert.throws(()=>r.use("200551"),/3ターン/);
  r.step(); r.step();
  r.use("200551");
  assert.equal(r.step().events.filter(e=>e.kind==="normal" && !e.actorPosition).length,2);
  for(const job of ["170001","170101","170201","170301"]) {
    const h=trial(job,["203651"],20,[],deck=>{
      deck.protagonist.elementCode="4";
      deck.characters[0].elementCode="4";
    });
    h.use({kind:"weapon-ability",abilityId:"203651",characterSlot:1});
    h.state.party[1].charge=100;
    assert.deepEqual(h.step(undefined,{},true).events.filter(e=>e.abilityId==="bloodOath").map(e=>e.actorPosition),[1]);
  }
});


test("Secret Triad: fills CT and grants 20% echo for three turns without suppressing the weapon after expiry",()=>{
  const r=trial("130401",["201861"]);
  r.setup.request.enemy.name="ユーズド・木人";
  r.use("201861");
  assert.equal(r.state.actionState.enemyCt.current,3);
  for(const m of r.state.party) {
    assert.equal(rhomphaiaEffects(r.state.actionState,m.slot,3).abilityNormalPursuitPercent,20);
    assert.equal(rhomphaiaEffects(r.state.actionState,m.slot,4).abilityNormalPursuitPercent,undefined);
  }
  const hit=r.step().events.find(e=>e.kind==="normal");
  assert.equal(hit.calculation.abilityPursuitDamage.effectivePursuitPercentage,20);
});

test("Safe Haven: paired debuffs share Mist frames, special consumes dodge and resets recast",()=>{
  const r=trial("170401",["203621"]);
  r.setup.request.enemy.name="ユーズド・木人";
  r.setup.request.enemy.attack=1000;
  r.state.enemy.attacks=true;
  r.use("203621");
  assert.deepEqual(r.state.actionState.weaponDebuffs.map(b=>b.kind),["mistAttack","mistDefense"]);
  r.state.actionState.enemyCt.current=3;
  const g=calculateBattleTurn(buildBattleTurnRequest(r.setup,r.state,"downside",{secondsPerTurn:15,characters:{}},undefined,false));
  const next=applyGeneratedTurn(r.state,g,[],{rollEnemyAttack:true,fixedMode:"normal"});
  assert.equal(next.party[0].hp,r.state.party[0].hp);
  assert.equal(next.actionState.weaponCasts.dodge,false);
  assert.equal(next.actionState.weaponCasts.readyOnTurn["203621"],undefined);
});

test("Tailoring: level five resets cooldowns, protects allies with two blocks, Veil and one dispel guard",()=>{
  const r=trial("170401",["203631"]);
  r.setup.request.enemy.attack=1000;
  r.use("203631");
  assert.ok(r.state.party[0].veil);
  assert.equal(r.state.party[1].veil,undefined);
  for(let i=0;i<5;i++) r.step();
  r.use("203631");
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn["203631"],14);
  assert.ok(r.state.party.every(m=>m.veil));
  assert.match(incomingDispel(r.state,r.state.party[2],"normal",()=>0.5),/ディスペルガード/);
  assert.equal(r.state.actionState.statBuffs.filter(b=>b.frame==="dispelGuard").length,3);
  const next=enemyTurn(r,{reactionSettings:{target:"1"}});
  assert.equal(next.actionState.statBuffs.find(b=>b.frame==="tailoring" && b.slot===1).amount,1);
  assert.equal(next.actionState.weaponCasts.protection,2);
  assert.equal(next.party[1].hp,r.state.party[1].hp);
});


test("Mizuchi: four independent random outcomes, spiral is permanent and stacks twice at Promenade 7",()=>{
  const r=trial("150401",["203435"]);
  for(const roll of [.1,.3,.6,.8]) r.step("203435",{},false,"normal",()=>roll);
  assert.deepEqual(r.state.actionState.weaponDebuffs.filter(b=>!["wyrmAttack","wyrmDefense"].includes(b.kind)).map(b=>b.kind),
    ["wyrmDA","wyrmTA","wyrmResistance","wyrmSpecial"]);
  const dancer=trial("280301",["203241"]);
  dancer.step();
  const stats=dancer.state.actionState.statBuffs ??= [];
  const dance=stats.find(s=>s.frame==="dance" && !s.slot);
  if(dance) dance.amount=7;
  else stats.push({frame:"dance",slot:0,amount:7,status:"",expiresOnTurn:Number.MAX_SAFE_INTEGER});
  dancer.use("203241");
  const stacks=dancer.state.actionState.weaponDebuffs.find(b=>b.kind==="spiralSpecial");
  assert.equal(stacks.count,2);
  assert.equal(stacks.expiresOnTurn,Number.MAX_SAFE_INTEGER);
  dancer.step();
});

test("Sleep: attack damage increases until the enemy skips its turn, a skill wakes the enemy",()=>{
  const r=trial("180301",["1910"]);
  r.step("1910",{},false,"upside");
  r.state.enemy.attacks=true;
  const turn=calculateBattleTurn(buildBattleTurnRequest(r.setup,r.state,"downside",{secondsPerTurn:15,characters:{}},undefined,false));
  const hit={kind:"damage",actorPosition:0,damage:100};
  const after=applyGeneratedTurn(r.state,turn,[hit,hit],{enemyAttack:{damage:100}});
  assert.equal(r.state.enemy.hp-after.enemy.hp,250);
  assert.equal(after.party[0].hp,r.state.party[0].hp);
  assert.ok(!after.actionState.weaponDebuffs.some(b=>b.kind==="sleep"));
  const skill=applyGeneratedTurn(r.state,{...turn,advancesTurn:false},[{...hit,kind:"manual-ability"},hit]);
  assert.equal(r.state.enemy.hp-skill.enemy.hp,225);
});

test("Potion FC: opening AF and subsequent potions combine with charge attacks exactly once",async()=>{
  const {applyItem} = await import("../../../packages/battle/battleState.ts");
  const r=trial("460301",["202131"],20,[jobMain("1040908800")]);
  r.state.party[1].af={potion:12};
  const potion={scope:"all",potion:"all",healPercent:35,name:"オール"};
  const open=applyItem(r.state,potion);
  assert.equal(open.potionGauge,12);
  open.party[0].charge=100;
  const req=buildBattleTurnRequest(r.setup,open,"downside",{secondsPerTurn:15,characters:{}},undefined,true);
  const turn=calculateBattleTurn(req);
  const state=applyGeneratedTurn(open,turn,turn.events.filter(e=>e.kind==="effect"));
  assert.equal(state.actionState.weaponCasts.fatalGauge,22);
  const again=applyItem(state,potion);
  assert.equal(again.actionState.weaponCasts.fatalGauge,34);
  again.actionState.weaponCasts.fatalGauge=95;
  const full=applyItem(again,potion);
  assert.equal(full.actionState.weaponCasts.fatalGauge,100);
  const fc=calculateBattleTurn(buildBattleTurnRequest(r.setup,full,"downside",{secondsPerTurn:15,characters:{}},{kind:"fated-chain"}));
  const result=applyGeneratedTurn(full,fc,fc.events);
  assert.equal(result.actionState.weaponCasts.fatalGauge,0);
  assert.equal(result.potionGauge,0);
});


test("Robin Hood: Rebellion Shot uses the buff count at turn end independently of manual cooldown", () => {
  const r = trial("440301",["202781"],20,[jobMain("1040708700")]);
  r.context.deck.protagonist.elementCode="2";
  const buffs = r.state.enemy.buffs;
  for (let i=0; i<6; i++) buffs.push({ name: "強化"+i, removable:i!==0 });
  r.use("202781");
  const ready = r.state.actionState.weaponCasts.readyOnTurn["202781"];
  assert.equal(r.state.enemy.buffs.length,5);
  const turn = r.step();
  assert.equal(turn.rebellion.hitCount,3);
  assert.equal(r.state.enemy.buffs.length,4);
  assert.equal(r.state.enemy.buffs[0].name,"強化0");
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn["202781"],ready);
  r.step();
  assert.equal(r.state.enemy.buffs.length,4);
});

test("Onmyoji: Supreme Duality gains charge for each use, full chain reduces cooldown, seal cuts favorable hits only", () => {
  const key = "class5-onmyoji:fixed:1";
  const r = trial("150401",["203435"],20,[jobMain("1040908800")]);
  r.state.party[0].charge=0;
  r.use("203435");
  assert.equal(r.state.party[0].charge,12);
  r.use(key);
  assert.equal(r.state.party[0].charge,24);
  r.step();
  assert.equal(r.state.actionState.weaponDebuffs.find(b=>b.kind==="lightningFire").count,3);
  for (const [n,enemy] of [[2,"4"],[4,"4"],[4,"2"],[2,"7"]]) {
    const c=trial("150401",[],20,[jobMain("1040908800")],d=>{
      if(n===4) Object.assign(d.characters[1],{characterId:"3040456000",elementCode:"6"});
    });
    c.setup.request.enemy.elementCode=enemy;
    c.state.enemy.elementCode=enemy;
    c.state.enemy.attacks=true;
    c.use(key);
    const ready=c.state.actionState.weaponCasts.readyOnTurn[key];
    for (const member of c.state.party.slice(0,n)) member.charge=100;
    const before=structuredClone(c.state);
    const t=c.step(undefined,{reactionSettings:{target:n===4?"1":"0"}},true);
    assert.equal(t.chainBurst.count,n);
    assert.equal(t.talismanGauge[0],12);
    assert.equal(c.state.actionState.weaponCasts.readyOnTurn[key],ready-(n===4?1:0));
    assert.equal(t.incomingAttack.talismanCutElement,"4");
    for(const [elementCode,plain,amount] of [["4",false,700],["2",false,1000],["4",true,1000]]){
      const next=applyGeneratedTurn(before,t,[],{enemyAttack:{damage:1000,elementCode,plain}});
      assert.equal(next.events.find(e=>e.kind==="enemy-damage").amount,amount);
    }
    assert.equal(c.step().incomingAttack.talismanCutElement,undefined);
  }
});

test("Lower jobs retain catalog skills but only Onmyoji has initial spirit seals; Ensemble gains Arpa on Bard", () => {
  for (const job of ["150001","150101","150201","150301"]) {
    const r=trial(job,["203443"]);
    const i=r.context.protagonistAbilities.findIndex(a=>a.id==="203443");
    const button=battleAbility(r.state,r.state.party[0],i,r.context);
    assert.equal(button.action,undefined);
    assert.match(button.label,/陰陽師で獲得/);
    assert.throws(()=>r.use("203443"),/霊符7枚/);
  }
  const r=trial("180001",["203891"]);
  r.step();
  for (let i=1;i<=3;i++) {
    r.state.actionState.weaponCasts.fatalGauge=100;
    r.use({kind:"fated-chain"});
    assert.equal(r.state.actionState.weaponCasts.arpa,i);
  }
  r.use(commandUse("203891","戦神"));
  assert.equal(r.state.actionState.weaponCasts.arpa,0);
});

test("Ninja: six seals advance only with a shuriken, each second seal is consumed by its own art", () => {
  const key="ex1-ninja:fixed:1";
  for(const [command,kind,mark] of [["↑↑","ninjaAttack","markFire"],["←←","mistDefense","markWater"],
      ["↓↓",null,"markEarth"],["→→","ninjaDA","markWind"],["↑→","ninjaParalysis","markLight"],["←→","blind","markDark"]]) {
    const r=trial("210201",[],20,[jobMain("1040908800")]);
    const cast=()=>r.use(commandUse(key,command));
    const find=k=>r.state.actionState.weaponDebuffs.find(b=>b.kind===k);
    cast();
    assert.equal(find(mark).count,1);
    r.use("ex1-ninja:fixed:2");
    assert.equal(find(mark).count,2);
    assert.equal(r.state.actionState.weaponCasts.readyOnTurn[key],5);
    assert.ok(r.state.actionState.weaponDebuffs.some(b=>b.kind.startsWith("break")));
    for(let i=0;i<4;i++)r.step();
    cast();
    assert.equal(find(mark),undefined);
    if(kind) assert.ok(find(kind),command);
  }
});
test("Ninja and Runeslayer: all sixteen ordered pairs can be used before an attack on each class",()=>{
  for (const [job,key] of [["210201","ex1-ninja:fixed:1"],["210301","ex2-magic-warrior:fixed:1"]]) {
    assert.equal(new Set(commandOptions[key].map(c=>c.key)).size,16);
    for (const {key:command} of commandOptions[key]) {
      const r=trial(job,[],20,[jobMain("1040908800")]);
      r.state.party[0].charge=100;
      r.use(commandUse(key,command));
      r.step();
      assert.equal(r.state.turn,2,command);
    }
  }
});

test("Runeslayer: Dark Sword's three-turn ougi buffs apply once per ally even with Reactivation",()=>{
  const r=trial("210301",[],20,[jobMain("1040908800")]);
  r.step();
  const casts=r.state.actionState.weaponCasts;
  casts.circles[5]=2;
  r.use(commandUse("ex2-magic-warrior:fixed:1","←↓"));
  r.state.actionState.weaponCasts.recastCharge=true;
  r.state.party[0].charge=100;
  const ca=r.step(undefined,{},true).events.filter(e=>e.kind==="charge-attack"&&!e.actorPosition);
  assert.deepEqual(ca.map(e=>e.damage.trace.damageContributions.jobCharge??0),[50,0]);
  assert.deepEqual(ca.map(e=>e.damage.trace.capContributions.jobCharge??0),[25,0]);
  const s=r.state.actionState;
  assert.equal(applyStats(s,1,4).jobChargeCapPercent,25);
  assert.equal(applyStats(s,1,5)?.jobChargeCapPercent??0,0);
});

test("Runeslayer: two matching circles grant a sword buff after damage, single costs and empty casts are separate", () => {
  const key="ex2-magic-warrior:fixed:1";
  const prepare=()=>{
    const r=trial("210301",[],20,[jobMain("1040908800")]);
    r.step();
    return r;
  };
  for(const [i,command] of ["↑↑","←←","↓↓","→→","↑→","←↓"].entries()) {
    const r=prepare();
    r.state.actionState.weaponCasts.circles[i]=2;
    r.use(commandUse(key,command));
    const s=r.state.actionState;
    assert.equal(s.weaponCasts.circles[i],0);
    const frame=["swordGuard","swordIce","partyTA","swordWind","mirror","limitCap"][i];
    assert.equal(s.statBuffs.filter(b=>b.frame===frame).length,4,frame);
    assert.equal(s.statBuffs.some(b=>b.frame==="swordElement"&&b.slot===0),i===0);
    if (i===1) {
      assert.equal(enemyTurn(r).party[0].hp,r.state.party[0].hp-80);
      const target=()=>calculateBattleTurn(buildBattleTurnRequest(r.setup,r.state,"downside",
        {secondsPerTurn:15,characters:{},reactionSettings:{target:"1"}},undefined,false)).incomingAttack;
      assert.deepEqual(target().elements.map(e=>e.name),["風"]);
    }
    if (i===3) assert.equal(applyStats(s,1,2).jobAbilityCapPercent,20);
    if (i===5) assert.equal(applyStats(s,1,2).jobChargeCapPercent,25);
    for(const m of r.state.party)m.charge=100;
    r.step(undefined,{},true);
    if (i===5) assert.ok(!r.state.actionState.statBuffs.some(b=>b.slot===0&&b.frame==="limitCap"));
  }
  for(const [i,command] of ["↑←","←↑","↓→","→↓"].entries()){
    for(const n of [0,2]){
      const r=prepare();
      r.state.actionState.weaponCasts.circles[i]=n;
      r.use(commandUse(key,command));
      const s=r.state.actionState;
      assert.equal(s.weaponCasts.circles[i],n?1:0);
      const frame=["flareCritical","coldcage","blackSand","uplift"][i];
      assert.equal(!!(s.statBuffs?.some(b=>b.frame===frame)||s.weaponDebuffs?.some(b=>b.kind===frame)),!!n,frame);
      r.step();
    }
  }
});
test("Runeslayer: Heat Wind makes the next turn a guaranteed TA only after an enemy special", () => {
  const r=trial("210301");
  r.state.enemy.attacks=true;
  const settings={weaponSkillState:{enemyCtMax:2}};
  r.use(commandUse("ex2-magic-warrior:fixed:1","→↑"),settings);
  r.step(undefined,settings);
  assert.equal(r.state.actionState.statBuffs.some(b=>b.frame==="onceTA"),false);
  r.state.actionState.enemyCt.current=2;
  r.step(undefined,settings);
  assert.equal(r.state.actionState.statBuffs.filter(b=>b.frame==="onceTA").length,4);
  assert.equal(r.step(undefined,settings).events.filter(e=>e.kind==="normal"&&e.attackCount===3).length,4);
});

test("Secret Gear: new items affect only the chosen slot or party, with no ninth gear or duplicate execution",()=>{
  const key="ex2-tormentor:fixed:1";
  const r=trial("260301",["202631"],20,[jobMain("1040108200")]);
  const use=(cmd,characterSlot)=>r.use({...commandUse(key,cmd),characterSlot});
  for(const member of r.state.party) member.hp=1000;
  assert.throws(()=>use("medicine"),/選択/);
  use("medicine",0);
  assert.equal(r.state.party[0].hp,3000);
  assert.equal(r.state.party[1].hp,1000);
  r.use(commandUse("202631","medicineAll"));
  assert.equal(r.state.party[0].hp,5000);
  assert.ok(r.state.party[1].hp>1000);
  assert.equal(r.state.actionState.weaponCasts.execution,2);
  r.step();
  use("nightcoat");
  assert.ok(r.state.party.every(m=>m.shield.amount===1500));
  r.step();
  r.state.enemy.hp=10000000;
  use("leiomano");
  assert.equal(r.state.enemy.hp,9500000);
  r.step();
  use("refrain");
  r.state.party[0].charge=100;
  assert.equal(r.step(undefined,{},true).events.filter(e=>e.kind==="charge-attack"&&!e.actorPosition).length,2);
  use("adrenal");
  assert.equal(r.state.party[0].charge,100);
  r.step();
  use("runners");
  assert.equal(multiattackBuffs(r.state.actionState,1,r.state.turn).da,50);
  r.step();
  use("overpower");
  assert.equal(applyStats(r.state.actionState,1,r.state.turn).damageCapPercent,20);
  r.step();
  assert.throws(()=>use("coat"),/8種類/);
  use("medicine",1);
  assert.equal(r.state.actionState.weaponCasts.gearSpent.medicine,2);
});
test("Secret Gear: Wellfall duration, knife damage, single charge bonus and self echo",()=>{
  const key="ex1-assassin:fixed:1";
  const r=trial("260201",[],20,[jobMain("1040108200")]);
  r.setup.request.enemy.name="ユーズド・木人";
  const use=cmd=>r.use(commandUse(key,cmd));
  use("wellfall");
  assert.equal(r.state.actionState.enemyCt.max,4);
  assert.equal(r.state.actionState.weaponDebuffs.find(b=>b.kind==="gravity").expiresAt,60);
  r.step();
  assert.ok(use("throwingKnife").some(e=>e.kind==="manual-ability"&&e.hitCount===1));
  r.step();
  use("assassinBlade");
  assert.equal(applyStats(r.state.actionState,0,3).abilityNormalPursuitPercent,50);
  assert.ok(!applyStats(r.state.actionState,1,3)?.abilityNormalPursuitPercent);
  r.step();
  use("apocrypha");
  assert.equal(applyStats(r.state.actionState,0,4).jobChargePercent,30);
  r.state.party[0].charge=100;
  r.step(undefined,{},true);
  assert.ok(!applyStats(r.state.actionState,0,5)?.jobChargePercent);
});

test("Relic Buster: ML20 automatic Augment uses HP after shield and before its own healing", () => {
  const fixed = "class4-relic-buster:fixed:1";
  for (const [ml,damage,buff] of [[19,2500,null],[20,2499,null],[20,2500,"strength"],
    [20,5000,"strength"],[20,5001,"none"],[30,5001,"jammed"],[30,10000,null]]) {
    const run = trial("450301", [], 20, [jobMain("1040016100")], d => {
      Object.assign(d.protagonist, { elementCode:"1", masterLevel:ml });
    });
    run.state.party[0].maxHp = run.state.party[0].hp = 10000;
    const next = enemyTurn(run, {}, damage);
    assert.equal(next.party[0].hp, 10000 - damage + (buff ? 2000 : 0));
    assert.equal(next.actionState.weaponCasts?.cells, buff ? 5 : undefined);
    assert.equal(!!next.actionState.weaponCasts?.swordCells, !!buff);
    const stats = next.actionState.statBuffs?.filter(b=>["strength","jammed"].includes(b.frame)) ?? [];
    assert.deepEqual(stats.map(b=>[b.frame,b.expiresOnTurn]), buff && buff!=="none" ? [[buff,5]] : []);
  }
  const run = trial("450301");
  run.context.deck.protagonist.masterLevel=30;
  run.state.party[0].maxHp = run.state.party[0].hp = 10000;
  run.use(fixed);
  const casts = run.state.actionState.weaponCasts;
  const ready = casts.readyOnTurn[fixed];
  assert.equal(enemyTurn(run,{},2500).party[0].hp,10000);
  casts.cells=0;
  run.state.party[0].shield={amount:1,expiresOnTurn:3};
  assert.notEqual(enemyTurn(run,{},2500).actionState.weaponCasts.cells,5);
  const next = enemyTurn(run,{},2501);
  assert.equal(next.actionState.weaponCasts.cells,5);
  assert.equal(next.actionState.weaponCasts.readyOnTurn[fixed],ready);
  assert.equal(next.actionState.statBuffs.filter(b=>b.frame==="strength").length,1);
});

test("Alchemist: blue potion recovers 42% only with a living protagonist and never grants charge", async () => {
  const { applyItem } = await import("../../../packages/battle/battleState.ts");
  const run = trial("200201");
  for (const member of run.state.party) Object.assign(member,{hp:100,maxHp:1000,charge:0});
  const blue = {potion:"all",scope:"all",healPercent:35,name:"オール"};
  const green = {inventoryKey:"curePotion",healPercent:50,name:"キュア"};
  assert.deepEqual(applyItem(run.state,blue).party.map(m=>[m.hp,m.charge]),Array(4).fill([520,0]));
  assert.equal(applyItem(run.state,green,1).party[1].hp,600);
  run.state.party[0].hp=0;
  assert.equal(applyItem(run.state,blue).party[1].hp,450);
});

test("Fighter Origin: transformed CA keeps Conversion, then two Dawn casts and one after taking damage",()=>{
  const r=trial("100501",["203941","203951","203961"],50,[jobMain("1040016100")],d=>{
    d.protagonist.elementCode="1";
    d.protagonist.completedJobIds=["250201"];
  });
  r.use("203941");
  r.state.actionState.fighterOrigin.level=5;
  r.state.party[0].charge=100;
  r.use({kind:"fighter-ability",ability:"unlimited-boost"});
  const ca=r.step();
  assert.equal(ca.events.filter(e=>e.fighterReplacement).length,1);
  assert.ok(!ca.events.some(e=>e.abilityId==="dawn"));
  assert.equal(r.state.actionState.fighterOrigin.conversionPursuit,true);
  r.state.party[0].charge=29;
  const first=r.step();
  const normals=first.events.filter(e=>!e.actorPosition&&e.kind==="normal");
  assert.deepEqual(normals.map(e=>e.calculationPatch.battleEffects.abilityNormalPursuitPercent??0),[80,0]);
  assert.equal(first.events.filter(e=>e.abilityId==="dawn").length,2);
  assert.deepEqual(first.events.filter(e=>e.effect==="charge-ready"&&!e.actorPosition).map(e=>e.value),[69,89,100,100]);
  assert.equal(r.state.actionState.fighterOrigin.conversionPursuit,undefined);
  const next=enemyTurn(r,{},3000);
  assert.equal(next.actionState.weaponCasts.dawnStacks,5);
  assert.equal(next.actionState.weaponCasts.readyOnTurn["203951"],undefined);
  assert.equal(next.actionState.fighterOrigin.toughness,1);
  assert.equal(next.party[0].charge,100);
});

test("Job counters: only HP loss counts on all-party and ten-hit specials, limited by stock",()=>{
  for(const [job,id,max] of [["430301","class4-monk:fixed:1",3],["160301","class4-wrestler:fixed:1",3],
    ["160401","class5-sumahihito:fixed:1",3],["220301","200201",2],["230201","200121",2],
    ["160201","class3-ogre:fixed:1",0]]) {
    const r=trial(job,id.includes(":")?[]:[id]);
    r.setup.request.enemy.name="ユーズド・木人";
    r.setup.request.enemy.attack=1000;
    r.state.enemy.attacks=true;
    r.use(id);
    r.state.actionState.enemyCt.current=3;
    const req=buildBattleTurnRequest(r.setup,r.state,"downside",{secondsPerTurn:15,characters:{},reactionSettings:{target:"0"}},undefined,false);
    const generated=calculateBattleTurn(req);
    const special=(fixedMode)=>applyGeneratedTurn(r.state,generated,[],{rollEnemyAttack:true,fixedMode});
    const hits=next=>next.events.filter(e=>e.kind==="damage"&&e.note?.includes("被ダメージカウンター")).length;
    assert.equal(hits(special("normal")),job==="160401"?3:Math.min(1,max),id);
    const od=special("overdrive");
    assert.equal(hits(od),max,id);
    if(max)assert.equal(od.actionState.weaponCasts.counter,undefined);
    r.state.party[0].shield={amount:100000,expiresOnTurn:2};
    assert.equal(hits(special("overdrive")),0,id);
    delete r.state.party[0].shield;
    r.state.party[0].hp=1;
    assert.equal(hits(special("overdrive")),0,id);
  }
});

test("Elysian: Elegante starts at ML20, uses each ally's count and caps at ten buffs",()=>{
  for (const level of [19,20]) {
    const r=trial("180301",[],20,[jobMain("1040814500")]);
    r.context.deck.protagonist.masterLevel=level;
    r.use("class4-elysian:fixed:1");
    r.state.party[1].shield={amount:100,expiresOnTurn:5};
    const settings={secondsPerTurn:15,characters:{}};
    const req=buildBattleTurnRequest(r.setup,r.state,"downside",settings);
    if(level===19)assert.equal(req.characters[0].buffCount,undefined);
    else {
      assert.equal(req.characters[0].buffCount,req.characters[1].buffCount+1);
      assert.equal(req.calculation.battleEffects.buffCount,5); // Heal amount/cap, element and two High Voltage effects.
      const bonus=multiattackBuffs(r.state.actionState,1,1,1,12);
      assert.deepEqual([bonus.da,bonus.ta],[30,20]);
    }
    const count=req.characters[0].buffCount??4;
    const turn=r.step(undefined,{characters:{1:{rates:{doubleAttackRatePercent:0,tripleAttackRatePercent:100-count*2}}}});
    assert.equal(turn.events.find(e=>e.kind==="normal"&&e.actorPosition===1).attackCount,level===20?3:1);
  }
});

test("Class V weapons: Ravdos removes all removable buffs and allows Megali every 12 turns",()=>{
  const r=trial("120401",["201761"],20,[jobMain("1040424400")],d=>{d.protagonist.elementCode="1"});
  r.step();
  r.state.actionState.turn=r.state.turn=11;
  r.state.enemy.buffs=[{name:"A"},{name:"B"},{name:"C",removable:false}];
  r.use("201761");
  assert.deepEqual(r.state.enemy.buffs.map(b=>b.name),["C"]);
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn["201761"],23);
  assert.throws(()=>r.use("201761"),/再使用待ち/);
  r.state.actionState.turn=r.state.turn=23;
  assert.equal(battleAbility(r.state,r.state.party[0],1,r.context).action.abilityId,"201761");
  r.use("201761");
});

test("Class V weapons: Reito only upgrades the third cast of Execration",()=>{
  const r=trial("150401",["203443"],20,[jobMain("1040917300")],d=>{d.protagonist.elementCode="1"});
  for(const count of [1,1,6]){
    const c=r.state.actionState?.weaponCasts;
    if(c){ c.talismans=7; delete c.readyOnTurn["203443"]; }
    r.state.enemy.buffs=Array.from({length:7},(_,n)=>({name:"B"+n}));
    r.step("203443",{},false,"upside");
    assert.equal(r.state.enemy.buffs.length,7-count);
    const effects=(r.state.actionState.weaponDebuffs??[]).filter(b=>["sealAccuracy","sealDA","sealTA"].includes(b.kind));
    assert.deepEqual(effects.map(b=>b.expiresOnTurn),count===6?[7,7,7]:[]);
  }
});

test("Class V weapons: Norden extends Vinland and grants one recast on entry and expiration",()=>{
  const r=trial("100401",["201631"],20,[jobMain("1040318500")],d=>{d.protagonist.elementCode="1"});
  r.use("201631");
  assert.equal(r.state.actionState.statBuffs.find(b=>b.frame==="vinland").expiresOnTurn,5);
  for(const count of [2,1,1,1,2]){
    const result=r.step(undefined,{},true);
    assert.equal(result.events.filter(e=>e.kind==="charge-attack"&&!e.actorPosition).length,count);
    assert.equal(r.state.party[0].charge,r.state.turn<=5?100:0);
  }
  const sub=trial("100401",["201631"],20,[jobMain("1040016100"),jobMain("1040318500",2)],d=>{d.protagonist.elementCode="1"});
  sub.use("201631");
  assert.equal(sub.state.actionState.statBuffs.find(b=>b.frame==="vinland").expiresOnTurn,3);
  assert.equal(sub.state.actionState.weaponCasts.recastCharge,undefined);
});

test("Class V weapons: Norden auto Banahogg at 40 positive party hits without changing manual recast",()=>{
  for (const sword of [false,true]) {
    const r=trial("100401",["201661"],20,[jobMain("1040318500"),...(sword?[jobMain("1040016100",2)]:[])],d=>{d.protagonist.elementCode="1"});
    r.use("201661");
    const g=calculateBattleTurn(buildBattleTurnRequest(r.setup,r.state,"upside",{secondsPerTurn:15,characters:{}},undefined,false));
    for(const n of [39,40]){
      const hits=Array.from({length:n+1},(_,i)=>({kind:"damage",actorPosition:i%4,damage:i?1:0,note:"test"}));
      const next=applyGeneratedTurn(r.state,g,hits);
      const procs=next.events.filter(e=>e.note?.includes("豪傑の才腕") && e.amount>0);
      assert.equal(procs.length,n===40?(sword?4:2):0);
      assert.equal(next.actionState.weaponCasts.readyOnTurn["201661"],6);
      assert.equal(next.actionState.weaponCasts.nordenHits,0);
      if(n===40) assert.ok(next.actionState.weaponDebuffs.some(b=>b.kind==="rhythmFire"));
    }
  }
});

test("Class V weapons: Norden splits Jomsborg for one turn and adds damage per CA, echo only at 5 stars",()=>{
  for (const five of [false,true]) {
    const main=jobMain("1040318500");
    if (!five) Object.assign(main,{level:150,uncapLevel:4});
    const r=trial("100401",["201631","201641"],20,[main],d=>{d.protagonist.elementCode="1"});
    r.use("201641");
    const normal=r.step().events.find(e=>e.kind==="normal"&&!e.actorPosition);
    assert.equal(normal.splitCount,3);
    r.use("201631");
    const events=r.step(undefined,{},true).events;
    assert.equal(events.filter(e=>e.abilityId==="nordenCharge").length,2);
    assert.equal(events.filter(e=>e.nordenEcho).length,five?3:0);
    assert.ok(!r.step().events.some(e=>e.nordenEcho));
  }
});

test("Class V weapons: Reito costs two seals, grants double CA at zero, refills and weakens specials",()=>{
  const r=trial("150401",["203435","203440"],20,[jobMain("1040917600")]);
  for(const count of [8,6,4,2,0]){
    r.use("203435");
    assert.equal(r.state.actionState.weaponCasts.talismans,count);
  }
  r.use("203440");
  assert.equal(r.state.actionState.weaponCasts.talismans,0);
  const events=r.step(undefined,{},true).events;
  assert.equal(events.filter(e=>!e.actorPosition&&e.kind==="charge-attack").length,2);
  assert.equal(r.state.actionState.weaponCasts.talismans,4+events.filter(e=>e.actorPosition&&e.kind==="charge-attack").length);
  assert.equal(events.filter(e=>e.name==="五相剋生・奥義ゲージUP").length,8);
  assert.deepEqual(events.filter(e=>e.name==="五相剋生・奥義ゲージUP"&&!e.actorPosition).map(e=>e.value),[12,24]);
  // Onmyoji's +20% also applies to the Uplift from 203440.
  assert.ok(r.state.events.some(e=>e.actor==="高揚" && e.target===r.state.party[0].name && e.note==="奥義ゲージ＋12%"));
  assert.equal(r.state.party[0].charge,36);
  assert.equal(r.state.actionState.weaponDebuffs.find(b=>b.kind==="reitoSpecial").expiresOnTurn,4);
});

test("Class V weapons: Ravdos combines permanent Pneuma and one-use pursuit and mitigates on CA",()=>{
  const r=trial("120401",["201741","201751"],20,[jobMain("1040424700")]);
  r.use({kind:"weapon-ability",abilityId:"201751",characterSlot:1});
  r.use("201741");
  assert.equal(r.state.actionState.weaponCasts.therapy,3);
  assert.equal(applyStats(r.state.actionState,1,1).abilityNormalPursuitPercent,30);
  assert.ok(!applyStats(r.state.actionState,1,1,{attackActionNumber:2}).abilityNormalPursuitPercent);
  const events=r.step().events;
  assert.deepEqual(events.filter(e=>e.pneumaEcho).map(e=>e.actorPosition),[1]);
  assert.ok(!r.state.actionState.statBuffs.some(b=>b.frame==="ravdosEcho"));
  r.state.party[0].charge=100;
  r.state.enemy.buffs=[{name:"A"},{name:"B"}];
  r.state.enemy.attacks=true;
  const result=calculateBattleTurn(buildBattleTurnRequest(r.setup,r.state,"downside",{secondsPerTurn:15,characters:{}},undefined,true));
  const next=applyGeneratedTurn(r.state,result,result.events.filter(e=>e.kind==="effect"),{enemyAttack:{damage:2200}});
  assert.equal(next.enemy.buffs.length,1);
  assert.equal(next.party[0].hp,r.state.party[0].hp-200);
  assert.equal(result.events.filter(e=>e.pneumaEcho).length,1);
});

test("Mystic and Nekomancer: removal weakens only the caster for one or three turns",()=>{
  for (const [job,duration] of [["250201",1],["250301",3]]){
    const r=trial(job);
    const key=job==="250201"?"ex1-kenja:fixed:1":"ex2-black-cat-sorcerer:fixed:1";
    r.context.deck.protagonist.masterLevel=job==="250301"?29:undefined;
    r.state.enemy.attacks=true;
    r.use(key);
    r.step();
    if(job==="250301"){
      r.step();
      r.use(key);
    }
    const {actionState:s, turn:t}=r.state;
    assert.equal(s.statBuffs.find(b=>b.frame==="stanceEnd").expiresOnTurn,t+duration);
    assert.equal(applyStats(s,0,t).defensePenaltyPercent,50);
    assert.ok(!applyStats(s,1,t)?.stancePenalty);
    assert.ok(!applyStats(s,0,t+duration)?.stancePenalty);
    const multi=multiattackBuffs(s,0,t);
    assert.deepEqual([multi.da,multi.ta],[-100,-100]);
    const result=r.step(undefined,{debuffSettings:{incomingChance:40},reactionSettings:{target:"0"}});
    // 黒猫道士はML28までに耐性20%を取得。解除ペナルティ100%と合算。
    assert.equal(result.incomingAttack.incomingChance,job==="250301"?72:80);
    assert.equal(result.events.find(e=>e.kind==="normal"&&!e.actorPosition).calculation.baseDamage.attackBeforeDefense,5000);
  }
});

test("Dual Impulse III snapshots the caster's buffs before adding guaranteed TA and party buffs",()=>{
  for (const [count,rate] of [[0,5],[1,7],[2,8],[3,10],[5,10]]) {
    const r=trial("190201",[],20,[jobMain("1040217400")]);
    r.state.party[0].buffs=Array.from({length:count},(_,i)=>({status:String(900+i)}));
    r.use("class3-valkyrie:fixed:2");
    r.state.party[0].buffs=[];
    assert.equal(multiattackBuffs(r.state.actionState,1,1).ta,rate);
    assert.equal(multiattackBuffs(r.state.actionState,0,2).ta,rate);
    assert.equal(multiattackBuffs(r.state.actionState,1,4).ta,0);
  }
});

test("Apsaras: Swan Song axe and spear bonuses, critical boundary, Robe spent only once",()=>{
  const create=(axe,robe)=>{
    const r=trial("190301",["608","9532","1300"],20,[jobMain(axe?"1040315100":"1040217400")],d=>{if(axe)d.protagonist.elementCode="6"});
    r.setup.request.enemy.elementCode="7";
    if(robe)r.use("608");
    r.use("9532");
    return r;
  };
  for(const [axe,robe] of [[false,false],[true,false],[true,true]]) {
    const r=create(axe,robe);
    const stats=r.state.actionState.statBuffs;
    for(const [frame,v] of [["swan",10],["swanCritical",!axe||robe?20:0],["jomsAccuracy",axe?10:0],["jobDrain",axe?800:0]]){
      const rows=stats.filter(b=>b.frame===frame);
      assert.equal(rows.length,v?4:0);
      assert.ok(rows.every(b=>b.amount===v&&b.expiresOnTurn===4));
    }
    assert.equal(r.state.actionState.weaponCasts.robe,undefined);
    r.step("1300",{debuffSettings:{enemyResistance:50}},false,"normal",()=>.52);
    assert.equal((r.state.actionState.weaponDebuffs??[]).some(b=>b.kind==="poison"),axe);
    for (const roll of [.799,.8,.1,.1]){
      const turn=r.step(undefined,{},false,"normal",()=>roll);
      const mc=turn.events.find(e=>e.kind==="normal"&&!e.actorPosition);
      assert.equal(mc.calculation.protagonistNormalAttackSupport.criticalDamageBonusPercent,(!axe||robe)&&roll<.8&&turn.turn<4?20:0);
    }
  }
});

test("Cavalier: Dragoon HP penalty and additive Normal Stamina follow the gun user's HP, not ally HP", async()=>{
  const { calculateNormalAttackFromRequest }=await import("../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts");
  const gun=trial("420301",[],20,[jobMain("1040502500")],d=>{d.protagonist.elementCode="1"});
  const spear=trial("420301",[],20,[jobMain("1040217400")]);
  const calc=r=>calculateNormalAttackFromRequest(buildBattleTurnRequest(r.setup,r.state,"downside",{secondsPerTurn:15,characters:{}},undefined,false).calculation);
  assert.equal(calc(gun).battleHp.protagonist.otherHpPercent,-15);
  assert.equal(calc(spear).battleHp.protagonist.otherHpPercent,undefined);
  assert.equal(calc(spear).result.hpDependentAttack.dragoonStaminaPercent,undefined);
  gun.state.party[0].maxHp=10000;
  gun.state.party[1].hp=1;
  for(const [hp,expected] of [[10000,15],[9500,12.7],[7500,5.8],[5000,1.5],[4999,0]]){
    gun.state.party[0].hp=hp;
    const events=gun.step().events.filter(e=>e.kind==="normal");
    for (const {calculation} of events){
      const result=calculation.hpDependentAttack;
      assert.ok(Math.abs((result.dragoonStaminaPercent??0)-expected)<.06);
      assert.ok(Math.abs(result.totalEffectiveNormalStaminaPercent-expected-result.staminaContributions.reduce((n,b)=>n+b.effectiveAmountPercent,0))<.06);
    }
  }
});

test("Cavalier: gun affinity stacks only on self and High Command grants its bonus once to everyone",()=>{
  const r=trial("420301",["200911"],20,[jobMain("1040502500")],d=>{d.protagonist.elementCode="1"});
  r.state.enemy.attacks=true;
  r.use("200911");
  for(const level of [0,1,2,3]){
    const actor=multiattackBuffs(r.state.actionState,0,r.state.turn,1,0,true);
    const ally=multiattackBuffs(r.state.actionState,1,r.state.turn,1,0,true);
    assert.deepEqual([actor.da,actor.ta,ally.da,ally.ta],[30+level*20,20+level*6,30,20]);
    const result=r.step(undefined,{characters:{1:{rates:{doubleAttackRatePercent:40,tripleAttackRatePercent:60}}},reactionSettings:{target:"1"}});
    assert.equal(result.events.find(e=>e.kind==="normal"&&e.actorPosition===1).attackCount,1);
    assert.equal(result.incomingAttack.probabilities[0].percent,100*(100-level*20)/(400-level*20));
  }
});

test("Panacea: twin staffs raise healing cap, block debuffs without Veil and revive only once",()=>{
  const pair=trial("120401",[],20,[jobMain("1040400200"),jobMain("1040404900",2)]);
  const single=trial("120401",[],20,[jobMain("1040400200")]);
  const heal=r=>r.use("class5-panacea:fixed:1").find(e=>e.effect==="party-heal").value;
  assert.equal(heal(pair)-heal(single),1000);
  const settings={reactionSettings:{target:"0"},debuffSettings:{incomingChance:100}};
  assert.equal(enemyTurn(single,settings).party[0].debuffs.length,1);
  pair.state.party[0].veil=true;
  const next=enemyTurn(pair,settings);
  assert.equal(next.party[0].debuffs.length,0);
  assert.equal(next.party[0].veil,true);
  Object.assign(pair.state,next);
  const death=enemyTurn(pair,settings,100000);
  assert.equal(death.party[0].hp,Math.ceil(death.party[0].maxHp*.6));
  assert.equal(death.actionState.weaponCasts.autoRevive,false);
  Object.assign(pair.state,death);
  assert.equal(enemyTurn(pair,settings,100000).party[0].hp,0);
});

test("Panacea: two same-element spears grant MC-only triple attack and independent echo",()=>{
  for(const [id,slot,active] of [["1040200800",2,true],["1040200800",3,false],["1040200200",2,false],["1040315100",2,false]]){
    const r=trial("120401",[],20,[jobMain("1040204000"),jobMain(id,slot)]);
    const events=r.step().events;
    assert.deepEqual(events.filter(e=>e.purgingEcho).map(e=>e.actorPosition),active?[0]:[]);
    if(active)assert.equal(events.find(e=>e.kind==="normal"&&!e.actorPosition).attackCount,3);
  }
});

test("Panacea: mixed pair either way raises everyone's rates and rolls one party cleanse only at turn start",()=>{
  for(const [first,second] of [["1040400200","1040204000"],["1040204000","1040400200"]]){
    const r=trial("120401",["201741"],20,[jobMain(first),jobMain(second,2)]);
    for(const ally of r.state.party) ally.debuffs.push({name:"可1"},{name:"可2"},{name:"不可",removable:false});
    r.use("201741");
    assert.ok(r.state.party.every(m=>m.debuffs.length===3));
    for (const slot of [0,1,2,3]){
      const rates=multiattackBuffs(r.state.actionState,slot,1);
      assert.deepEqual([rates.da,rates.ta],[20,10]);
    }
    r.step();
    assert.ok(r.state.party.every(m=>m.debuffs.length===3));
    r.step(undefined,{},false,"upside");
    for(const ally of r.state.party) assert.deepEqual(ally.debuffs.map(d=>d.name),["可1","不可"]);
  }
});

test("Spartan trial: Undauntable adds to cuts, leaves block separate and excludes plain damage",()=>{
  for (const [id,extraCut,chance,damage,cut] of [
    ["302",0,100,0,100],["302",0,0,500,50],
    ["class4-spartan:fixed:1",0,100,0,100],["class4-spartan:fixed:1",0,0,210,70],
    [undefined,30,100,200,80],[undefined,0,100,500,50],
  ]) {
    const r=trial("110301",["302"],20,[],d=>d.protagonist.masterLevel=30);
    if(id)r.use(id);
    const settings={reactionSettings:{target:"0",dodge:{0:0},undauntableChance:chance,extraCut}};
    const log=enemyTurn(r,settings,1000).events.find(e=>e.kind==="enemy-damage");
    assert.equal(log.amount,damage,id);
    assert.ok(log.note.includes("合計カット"+cut+"%"),log.note);
    const plain=enemyTurn(r,settings,1000,true).events.find(e=>e.kind==="enemy-damage");
    assert.equal(plain.amount,1000);
    assert.doesNotMatch(plain.note,/窮地への抗拒|合計カット/);
  }
});

test("Spartan: Phalanx III reduces incoming debuff chance by resistance for all allies, one turn only",()=>{
  for(const ml of [1,30]){
    const r=trial("110301",[],20,[],d=>{d.protagonist.masterLevel=ml});
    r.state.enemy.attacks=true;
    const chance=target=>calculateBattleTurn(buildBattleTurnRequest(r.setup,r.state,"downside",
      {secondsPerTurn:15,characters:{},reactionSettings:{target},debuffSettings:{incomingChance:50}},undefined,false)).incomingAttack.incomingChance;
    const before=[chance("0"),chance("1")];
    r.use("class4-spartan:fixed:1");
    assert.deepEqual([chance("0"),chance("1")],before.map(x=>x-20));
    r.step();
    assert.deepEqual([chance("0"),chance("1")],before);
  }
});

function awakenedMain(id) {
  return {...jobMain(id),level:200,uncapLevel:5,awakening:{level:15}};
}

test("Class V weapons: Sumo pays 40%, doubles Slap, grants sharp and gains double strike after CA",()=>{
  const r=trial("160401",["203521","203531"],20,[awakenedMain("1040620200")],d=>d.protagonist.elementCode="1");
  Object.assign(r.state.party[0],{hp:4000,maxHp:10000});
  assert.throws(()=>r.use("203531"),/HP/);
  r.state.party[0].hp=10000;
  r.use("203531");
  assert.equal(r.state.party[0].hp,6000);
  const bout=trial("160401",["203541"],20,[jobMain("1040620200")]);
  assert.throws(()=>bout.use("203541"),/6ターン目/);
  r.use("class5-sumahihito:fixed:1");
  assert.ok(r.state.actionState.statBuffs.some(b=>b.frame==="sumoSight"&&b.amount===50));
  assert.equal(r.use("203521").find(e=>e.kind==="manual-ability").hitCount,2);
  assert.equal(applyStats(r.state.actionState,0,1).jobAssassinPercent,100);
  r.state.party[0].charge=100;
  r.step(undefined,{},true);
  assert.equal(r.state.actionState.weaponCasts.sumoDouble,2);
  assert.equal(r.step().events.filter(e=>e.kind==="normal"&&!e.actorPosition).length,2);
  assert.equal(r.step().events.filter(e=>e.kind==="normal"&&!e.actorPosition).length,1);
});

test("Class V weapons: Cometa uses prior crest count, shares CT absorption and extends Triad",()=>{
  let r=trial("130401",["201851","201861"],20,[awakenedMain("1040121300")],d=>d.protagonist.elementCode="1");
  r.setup.request.enemy.name="ユーズド・木人";
  r.use("201861");
  assert.equal(applyStats(r.state.actionState,1,3).jobNormalAmpPercent,10);
  r.state.actionState.allyBuffs[0]["65271"].count=5;
  r.state.party[0].charge=0;
  r.use("201851");
  assert.equal(r.state.party[0].charge,0);
  const cast=r.use("class5-manadiver:fixed:1");
  assert.equal(cast.find(e=>e.kind==="manual-ability").hitCount,3);
  assert.ok(cast.some(e=>e.effect==="party-charge"&&e.value===30));
  r.state.party[0].charge=100;
  assert.equal(r.step(undefined,{},true).events.find(e=>e.abilityId==="cometaCharge").hitCount,5);
  r=trial("130401",["201871"],20,[awakenedMain("1040121300")],d=>d.protagonist.elementCode="1");
  r.step();
  r.step();r.step();
  r.use("201871");
  const stats=applyStats(r.state.actionState,0,4);
  assert.equal(stats.jobChargeCapPercent,90);
  assert.equal(stats.jobSpecialChargeCapPercent,30);
  assert.equal(stats.jobAbilityCapPercent,20);
});

test("Class V weapons: Lux starts with Infamy at awakening 15 and triggers once per sworn TA",()=>{
  const r=trial("170401",["203651","203631"],20,[awakenedMain("1040517700")]);
  r.use({kind:"weapon-ability",abilityId:"203651",characterSlot:1});
  assert.equal(r.state.actionState.weaponCasts.infamy,1);
  r.use("203631");
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn["203631"],8);
  const t=r.step(undefined,{},false,"upside");
  assert.deepEqual(t.events.filter(e=>e.abilityId==="luxOath").map(e=>e.actorPosition),[0,1]);
  r.state.party[0].charge=100;
  const before=r.state.actionState.weaponCasts.infamy;
  assert.equal(r.step(undefined,{},true).events.find(e=>e.abilityId==="luxCharge").hitCount,before);
});

test("Class V weapons: Guitarron raises FC, stacks cap and adds elemental defense down on auto Pizzicato",()=>{
  const r=trial("180401",["203881","203871"],20,[awakenedMain("1040817300"),jobMain("1040801400",2)],d=>d.protagonist.elementCode="1");
  r.use("203881");
  assert.equal(r.state.actionState.weaponCasts.fatalGauge,15);
  assert.equal(applyStats(r.state.actionState,1,1).damageCapPercent,2);
  r.use("203871");
  r.use("class5-mariachi:fixed:1");
  r.state.party[0].charge=100;
  r.step();
  assert.ok(r.state.actionState.weaponDebuffs.filter(b=>b.count===2).length>=5);
});

test("Mariachi notes: count actual buttons and TA, never auto Pizzicato, and give a note on 5 star CA",()=>{
  const r=trial("180401",["203881","203871"],20,[awakenedMain("1040817300"),jobMain("1040801400",2)],d=>d.protagonist.elementCode="1");
  r.use("203881"); r.use("203871");
  r.use({kind:"wind-ability",characterSlot:1,abilityId:"222311"});
  assert.deepEqual(r.state.actionState.weaponCasts.notes,{passion:0,triples:0,hope:2,harmony:1});
  r.state.party[0].charge=100;
  const t=r.step(undefined,{},true,"upside",()=>0.5);
  const notes=r.state.actionState.weaponCasts.notes;
  assert.equal(notes.hope,3);
  assert.equal(notes.passion*3+notes.triples,t.tripleAttackActions);
  r.use("class5-mariachi:fixed:1");
  r.state.party[0].charge=100;
  r.step();
  assert.equal(r.state.actionState.weaponCasts.notes.hope,3);
  assert.equal(r.state.actionState.weaponCasts.notes.harmony,2);
});

test("Mariachi notes: release all three independently, two full turns and no 30-hit limit",()=>{
  const r=trial("180401",[],20,[awakenedMain("1040817300"),jobMain("1040801400",2)],d=>d.protagonist.elementCode="1");
  const id="class5-mariachi:fixed:1";
  r.use(id);
  const casts=r.state.actionState.weaponCasts;
  Object.assign(casts,{fatalGauge:100,notes:{passion:7,triples:2,hope:10,harmony:8}});
  Object.assign(r.state.party[1],{hp:1000,maxHp:20000,debuffs:[{expiresOnTurn:3},{expiresOnTurn:7}]});
  const events=r.use({kind:"fated-chain"});
  assert.equal(events[0].value,4500000);
  const state=r.state.actionState;
  assert.deepEqual(state.weaponCasts.notes,{passion:0,triples:2,hope:3,harmony:1});
  assert.equal(state.weaponCasts.readyOnTurn[id],7);
  assert.equal(r.state.party[1].hp,4000);
  assert.deepEqual(r.state.party[1].debuffs.map(d=>d.expiresOnTurn),[2,5]);
  assert.ok(state.statBuffs.some(b=>b.slot===1&&b.frame==="dispelGuard"));
  assert.equal(applyStats(state,1,2).abilityNormalPursuitPercent,30);
  const first=r.step(undefined,{},false,"upside");
  assert.equal(first.events.filter(e=>e.kind==="normal"&&!e.actorPosition).length,2);
  assert.ok(first.events.filter(e=>e.kind==="normal").every(e=>e.splitCount>=2 && e.pursuitHitCount>=e.bodyHitCount));
  assert.equal(r.state.actionState.artifactTaken.source,"希望の奏");
  r.step();
  assert.equal(r.state.actionState.artifactTaken,undefined);
  assert.ok(!r.state.actionState.statBuffs.some(b=>b.frame==="passion"));
});

function diademRun(ids,paired=true,awakened=true) {
  return trial("140401",ids,20,[awakened?awakenedMain("1040120300"):jobMain("1040120300"),...(paired?[jobMain("1040500200",2)]:[])],d=>d.protagonist.elementCode="1");
}

test("Class V weapons: Diadem auto Knife during two Banquet turns only, two bounty attempts on CA",()=>{
  const r=diademRun(["202731"]);
  r.step("class5-king:fixed:1",{},false,"upside");
  for(let i=0;i<2;i++){
    const turn=r.step();
    assert.deepEqual(turn.events.filter(e=>e.abilityId==="knife"||e.abilityId==="knifeExtra").map(e=>e.hitCount),[8,2]);
    assert.ok(!r.state.actionState.weaponCasts.readyOnTurn["202731"]);
  }
  assert.ok(!r.step().events.some(e=>e.abilityId==="knife"));
  r.state.party[0].charge=100;
  const ca=r.step(undefined,{},true,"upside");
  assert.equal(r.state.enemy.bounty,5);
  assert.equal(ca.events.find(e=>e.abilityId==="diademCharge").hitCount,5);
});

test("Class V weapons: each Diadem CA raises Bounty only for its own follow-up and later actions", () => {
  for (const start of [3, 8]) {
    const r = diademRun(["202741"]);
    r.context.deck.summons = [{ position: "main", slot: 1, summonId: "2040425000", level: 150, uncapLevel: 4 }];
    r.state.enemy.bounty = start;
    r.use("202741");
    r.use({ kind: "summon", slot: "deck:main:1" });
    const turn = r.step(undefined, {}, true, "upside");
    const charges = turn.events.filter(e => e.kind === "charge-attack" && !e.actorPosition);
    const extra = turn.events.filter(e => e.abilityId === "diademCharge");
    assert.deepEqual(extra.map(e => e.hitCount), [Math.min(start + 2, 9), Math.min(start + 4, 9)]);
    assert.deepEqual(charges.map(e => e.damage.trace.capContributions.battleBuffCap), [start * 2, (start + 2) * 2]);
    assert.deepEqual(extra.map(e => e.damage.trace.capContributions.battleBuffCap), [(start + 2) * 2, (start + 4) * 2]);
    assert.equal(r.state.enemy.bounty, Math.min(start + 4, 9));
    assert.equal(r.state.actionState.weaponCasts.surplus ?? 0, Math.max(start + 4 - 9, 0));
  }
});

test("Class V weapons: Diadem rechecks Surplus Bounty for the attack following a charge in the same turn", () => {
  for (const [paired, awakened, split] of [[true,true,3],[true,false,1],[false,true,1]]) {
    const r = diademRun(["6002"], paired, awakened);
    r.context.deck.summons = [{ position: "grid", slot: 2, summonId: "2040321000", level: 200, uncapLevel: 5 }];
    r.state.enemy.bounty = 9;
    r.step("6002", {}, false, "upside");
    assert.equal(r.state.actionState.weaponCasts.surplus, 3);
    r.state.party[0].charge = 100;
    r.use({ kind: "summon", slot: "deck:grid:2" });
    const turn = r.step(undefined, {}, true, "upside");
    assert.equal(r.state.actionState.weaponCasts.surplus, 5);
    assert.deepEqual(turn.events.filter(e => !e.actorPosition && ["charge-attack","normal"].includes(e.kind))
      .map(e => e.splitCount ?? e.kind), ["charge-attack", split]);
    assert.equal(r.step().events.find(e => e.kind === "normal" && !e.actorPosition).splitCount, split);
  }
});

test("Class V weapons: Diadem snapshots duration before Bounty, current surplus for stats, flurry requires awakening and gun",()=>{
  for(const [paired,awakened] of [[true,true],[true,false],[false,true]]){
    const r=diademRun(["202741","6002"],paired,awakened);
    r.state.enemy.bounty=9;
    r.step("6002",{},false,"upside");
    assert.equal(r.state.actionState.weaponCasts.surplus,3);
    r.step("202741",{},false,"upside");
    const a=r.state.actionState;
    assert.equal(a.weaponCasts.surplus,paired?5:3);
    assert.equal(a.statBuffs.find(b=>b.frame==="parfait").expiresOnTurn,paired?10:4);
    const buffs=applyStats(a,1,1,{enemyBountyLevel:9});
    assert.equal(buffs.perpetuityBuffPercent,paired?70:45);
    assert.equal(buffs.damageCapPercent,paired?28:18);
    assert.equal(buffs.jobAbilitySupplemental,paired?50000:undefined);
    assert.equal(r.step().events.find(e=>e.kind==="normal"&&!e.actorPosition).splitCount,paired&&awakened?3:1);
  }
});

test("Street King in reserve: only every third turn, Diadem adds eight hits and two turns of supplemental damage",()=>{
  for (const paired of [false,true]) {
    const r=withReserve("202751");
    if (paired) {
      r.context.deck.weapons=[jobMain("1040120300"),jobMain("1040500200",2)];
      r.context.deck.protagonist.elementCode="1";
    }
    r.use(swapAction("202751",0,4));
    for (let t=1;t<=9;t++) {
      const result=r.step();
      assert.equal(!!result.kingsWisdom,t%3===0);
      if(t%3===0) {
        const {hit,extra}=result.kingsWisdom;
        assert.equal(hit.hitCount,2);
        assert.equal(extra?.hitCount,paired?8:undefined);
        assert.ok(r.state.events.some(e=>e.note?.includes("「王」の知恵")||e.actor==="「王」の知恵"));
        const shared=r.state.actionState.weaponDebuffs;
        const resolved={intrinsic:{},shared};
        const down=Math.min(40,t*5);
        assert.equal(enemyAttackDown(resolved),down);
        const stats=applySharedEnemyDebuffs({},resolved);
        assert.equal(stats.enemyDefenseDownPercent,down);
        assert.equal(stats.enemySupplementalDamage,paired?30000:undefined);
        checkRotation(r);
      }
    }
  }
});

test("Robin Hood: Plague arrow draws one of five effects, Corrosion ticks and Forfeit passes the normal cap",()=>{
  const types=["diseaseAttack","diseaseDefense","diseaseAccuracy","corrosion","forfeit"];
  for(const [index,type] of types.entries()){
    const r=trial("440301",["202801"],20,[jobMain("1040708700")]);
    r.use({kind:"weapon-ability",abilityId:"202801",command:"病魔"});
    r.step(undefined,{},false,"normal",()=>(index+0.5)/5);
    const shared=r.state.actionState.weaponDebuffs;
    assert.deepEqual(shared.filter(b=>types.includes(b.kind)).map(b=>[b.kind,b.expiresOnTurn]),[[type,4]]);
    assert.equal(r.state.events.some(e=>e.actor==="侵食"&&e.amount===20000),type==="corrosion");
    const effects={intrinsic:{},shared};
    assert.equal(enemyAttackDown(effects),type==="diseaseAttack"?40:type==="forfeit"?20:10);
    assert.equal(applySharedEnemyDebuffs({},effects).enemyDefenseDownPercent,type==="diseaseDefense"?40:10);
    if (type==="forfeit") {
      shared.push({kind:"flareAttack",count:1,expiresOnTurn:4});
      assert.equal(enemyAttackDown(effects),60);
      assert.equal(applySharedEnemyDebuffs({enemyDefenseDownPercent:50},effects).enemyDefenseDownBeyondCapPercent,10);
    }
  }
});

test("Robin Hood: Sherwood and Falsehood apply only the stronger passive to each Scattershot hit",async t=>{
  const {simulateTurn}=await import("../../../apps/web/battle/simulation.ts");
  t.mock.method(globalThis,"fetch",async(_url,options)=>new Response(JSON.stringify(calculateBattleTurn(JSON.parse(options.body)))));
  for(const count of [3,4,5,12]){
    const r=trial("440301",["202801"],20,[jobMain("1040710300"),
      {...jobMain("1040212500",2),level:200,uncapLevel:5,skill3Id:"1726"}],d=>d.characters=[]);
    r.use({kind:"weapon-ability",abilityId:"202801",command:"拡散"});
    r.setup.request.battleEffects={enemyDebuffCount:count};
    const before=structuredClone(r.state);
    const attack=r.step().events.find(e=>e.kind==="normal");
    assert.equal(attack.bodyHitCount,9);
    assert.equal(attack.pursuitHitCount,9);
    assert.equal(attack.sherwoodEcho,count>4?Math.min(count*5,50):undefined);
    const {next}=await simulateTurn(r.setup,before,"downside",{secondsPerTurn:15,characters:{}},undefined,false);
    const echoes=next.events.filter(e=>e.kind==="pursuit");
    assert.equal(echoes.length,9);
    assert.equal(echoes.filter(e=>e.note.includes("シャーウッド")).length,count>4?9:0);
  }
});

test("Robin Hood: a second action uses the debuffs from the first Plague Arrow",()=>{
  const r=trial("440301",["202801"],20,[jobMain("1040710300")],d=>d.characters=[]);
  r.use({kind:"weapon-ability",abilityId:"202801",command:"病魔"});
  (r.state.actionState.statBuffs??=[]).push({slot:0,frame:"highDouble",amount:1,status:"6107",expiresOnTurn:2});
  const attacks=r.step().events.filter(e=>e.kind==="normal");
  assert.equal(attacks.length,2);
  assert.equal(attacks[0].sherwoodEcho,undefined);
  assert.equal(attacks[1].sherwoodEcho,20);
  assert.equal(attacks[1].pursuitHitCount,attacks[1].bodyHitCount);
});

test("Robin Hood: Sherwood adds dodge only once per cast and counts debuffs up to ten for echoes and evasion",()=>{
  const r=trial("440301",[],20,[jobMain("1040710300")]);
  r.use("class4-robin-hood:fixed:1");
  assert.equal(r.state.actionState.statBuffs.filter(b=>b.frame==="dodgeOnce").length,1);
  const after=enemyTurn(r,{reactionSettings:{target:"0",dodge:{0:0}}});
  assert.ok(!after.actionState.statBuffs.some(b=>b.frame==="dodgeOnce"));
  r.setup.request.battleEffects={enemyDebuffCount:12};
  const t=r.step();
  assert.equal(t.events.find(e=>e.kind==="normal"&&!e.actorPosition).sherwoodEcho,50);
  assert.ok(!t.events.some(e=>e.actorPosition&&e.sherwoodEcho));
  assert.ok(t.incomingAttack.protagonistDodge>=20);
  r.state.enemy.buffs=[{name:"強化"}];
  r.state.party[0].charge=100;
  r.step(undefined,{},true);
  assert.equal(r.state.enemy.buffs.length,0);
  assert.equal(r.state.actionState.weaponDebuffs.find(b=>b.kind==="sherwood").count,1);
});

test("Nighthound: Steady Aim counts once for Kill Streak, and gauge is independent of immunity",()=>{
  for (const immune of [0,1]) {
    const r=trial("170301",["1530","2080"]);
    r.state.party[0].charge=0;
    r.use("1530",{debuffSettings:{immune}});
    assert.equal(r.state.party[0].charge,20);
    if (!immune) {
      delete r.state.actionState.weaponCasts.readyOnTurn["1530"];
      r.use("1530");
    }
    const hit=r.use("2080").find(e=>e.kind==="manual-ability");
    assert.equal(hit.damage.trace.intrinsicMultiplier,immune ? 3 : 4);
  }
});

test("Nighthound: Target adds two to Kill Streak and shortens recast",()=>{
  const r=trial("170301",["2080"]);
  r.setup.request.battleEffects={enemyDebuffCount:4};
  const hit=r.use("2080").find(e=>e.kind==="manual-ability");
  assert.equal(hit.damage.trace.intrinsicMultiplier,7);
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn["2080"],7);
});

test("Nighthound: Abrupt Shot uses front leader and requires ML20, a chain burst and MC in reserve",()=>{
  for (const [ml,away,charge] of [[19,true,true],[20,true,true],[30,true,false],[30,false,true]]){
    const r=withReserve("6205");
    r.context.deck.protagonist.masterLevel=ml;
    if (away) r.use(swapAction("6205",0,4));
    if (charge) r.state.party[1].charge=r.state.party[3].charge=100;
    const result=r.step(undefined,{},charge);
    const active=ml>=20&&away&&charge;
    assert.equal(!!result.chainBurst,charge);
    assert.equal(result.abrupt?.actorPosition,active?4:undefined);
    assert.equal(r.state.events.filter(e=>e.note?.includes("アブラプトショット")).length,Number(active));
  }
});

function manaTrial(key, element = "4", wizard = 0, ids = ["201861"]) {
  const staff=["1040401200","1040400900","1040401100","1040400200","1040400300","1040403800"][Number(element)-1];
  const r=trial(wizard?"130501":"130401",wizard?[]:ids,wizard||20,[jobMain(staff)],d=>{d.protagonist.elementCode=element;});
  const settings={reactionSettings:{manatura:key}};
  r.use(wizard?"origin1-wizard-origin:fixed:1":"201861",settings);
  return r;
}

test("Manatura: Agastia checks 12 buffs before stacking and its ten extra hits can crit",()=>{
  for (const count of [11,12]) {
    const r=trial("130401",["201861"],20,[jobMain("1040416800")],d=>d.protagonist.elementCode="1");
    r.use("201861",{reactionSettings:{manatura:"agastia"}});
    r.setup.request.enemy.elementCode="4";
    r.state.party[0].charge=100;
    const state=r.state.actionState;
    state.weaponCasts.mana.stacks=1;
    const total=()=>countActiveBuffs(state,{slot:0},1)+4;
    const buffs={specialBomb:"1279",partyDA:"1004",partyTA:"1044",partyEcho:"1383",abilityDamage:"1066",cap:"1469",selfDA:"1004"};
    for (const [frame,status] of Object.entries(buffs)) {
      if (total()>=count) break;
      (state.statBuffs??=[]).push({slot:0,frame,status,amount:30,expiresOnTurn:3});
    }
    assert.equal(total(),count);
    const hits=r.step(undefined,{},true).events.filter(e=>e.abilityId==="manatura-agastia");
    assert.deepEqual(hits.map(e=>e.hitCount),count===12?[1,10]:[1]);
    assert.deepEqual(hits.map(e=>e.damage.criticalDamageBonusPercent),hits.map(()=>30));
  }
});

test("Manatura: Agastia repeats the single hit and ten-hit support after each Triple Zero CA",()=>{
  const r=trial("130401",["201861"],20,[jobMain("1040416800")],deck=>{
    deck.protagonist.elementCode="1";
    deck.summons=[{position:"main",slot:1,summonId:"2040425000",level:150,uncapLevel:4}];
  });
  r.use("201861",{reactionSettings:{manatura:"agastia"}});
  r.use({kind:"summon",slot:"deck:main:1"});
  const state=r.state.actionState;
  const buffs={specialBomb:"1279",partyDA:"1004",partyTA:"1044",abilityDamage:"1066",cap:"1469",selfDA:"1004",selfTA:"1044",singleAttack:"1001",singleDefense:"1019",partyEcho:"1383",strength:""};
  for (const [frame,status] of Object.entries(buffs))
    (state.statBuffs??=[]).push({slot:0,frame,status,amount:30,expiresOnTurn:3});
  assert.ok(countActiveBuffs(state,{slot:0},1)>=12);
  const turn=r.step(undefined,{},true);
  const order=turn.events.filter(e=>!e.actorPosition&&(e.kind==="charge-attack"||e.abilityId==="manatura-agastia"))
    .map(e=>e.kind==="charge-attack"?"CA":e.hitCount);
  assert.deepEqual(order,["CA",1,10,"CA",1,10]);
  assert.equal(r.state.actionState.weaponCasts.mana.stacks,2);
});

test("Manadiver trial: Rose Crystal Wand applies fire DEF down before each Leviathan, including CA reactivation",()=>{
  // Set B 6-6, 2027-01-02. Without Wild Magica, both CAs of the same action proc.
  for(const wild of [false,true]) {
    const r=trial("130401",["201871","201851"],20,[{...jobMain("1040409500"),skillLevel:10}],deck=>{
      deck.protagonist.elementCode="1";
      deck.summons=[{position:"main",slot:1,summonId:"2040425000",level:150,uncapLevel:4}];
    });
    for(let i=0;i<3;i++) r.step(undefined,{reactionSettings:{manatura:"leviathan"}});
    r.use("class5-manadiver:fixed:1");
    r.use("201871");
    if(wild)r.use("201851");
    r.use({kind:"summon",slot:"deck:main:1"});
    const t=r.step(undefined,{},true,"upside");
    const main=t.events.filter(e=>!e.actorPosition&&(e.kind==="charge-attack"||e.abilityId==="manatura-leviathan"));
    assert.deepEqual(main.map(e=>e.kind==="charge-attack"?e.name:e.hitCount),
      Array(wild?3:2).fill(["ドミネイションフレア",6]).flat());
    assert.equal(main[0].damage.trace.intrinsicMultiplier,4.5);
    const base=main[0].damage.trace.commonPreAbilityDamage;
    for(const [i,e] of main.entries()){
      const trace=e.damage.trace;
      if(i) assert.ok(Math.abs(trace.commonPreAbilityDamage*.85-base)<=1);
      assert.equal(trace.supplementalDamage,i<2?0:30000);
    }
    assert.equal(r.state.party[0].charge,100);
    assert.equal(t.events.some(e=>!e.actorPosition&&e.chargeCost>0),false);
    const debuffs=r.state.actionState.weaponDebuffs;
    assert.deepEqual(debuffs.filter(d=>d.kind==="roseFire"),[{kind:"roseFire",count:1,expiresAt:225}]);
    const mixed={weaponDebuffs:[...debuffs,{kind:"fireDefense",count:1,expiresAt:250}]};
    const def=(element,seconds)=>applySharedEnemyDebuffs({},resolveEnemyDebuffs(mixed,5,seconds),element)?.enemyDefenseDownPercent??0;
    assert.equal(def("1",224),15);
    assert.equal(def("2",224),0);
    assert.equal(def("1",225),10);
  }
});

test("Manadiver trial: The Sun gives SA then DA, 87→68→62, with Submerged only on the second action",()=>{
  const r=trial("130401",[],20,[{...jobMain("1040409500"),skillLevel:10}],deck=>{
    Object.assign(deck.protagonist,{elementCode:"1",completedJobIds:["250201"]});
    deck.summons=[{position:"grid",slot:2,summonId:"2040321000",level:200,uncapLevel:5}];
  });
  r.setup.request.enemy.name="ユーズド・木人";
  r.state.party[0].charge=30;
  const leviathan=e=>e.abilityId==="manatura-leviathan";
  assert.ok(!r.step(undefined,{reactionSettings:{manatura:"leviathan"}}).events.some(leviathan));
  assert.equal(r.state.actionState.enemyCt.current,1);
  r.state.party[0].charge=57;
  r.use("class5-manadiver:fixed:1");
  assert.equal(r.state.actionState.enemyCt.current,0);
  assert.equal(r.state.party[0].charge,87);
  r.use({kind:"summon",slot:"deck:grid:2"});
  const characters=Object.fromEntries([1,2,3].map(slot=>[slot,{rates:{doubleAttackRatePercent:0,tripleAttackRatePercent:0}}]));
  const rolls=[.99,.99,.99,0];
  const t=r.step(undefined,{characters},false,"normal",()=>rolls.shift()??.99);
  const normal=t.events.filter(e=>e.kind==="normal"&&!e.actorPosition);
  assert.deepEqual(normal.map(e=>[e.attackCount,!!e.manaEcho]),[[1,false],[2,true]]);
  assert.deepEqual(t.events.filter(leviathan).map(e=>[e.hitCount,e.damage.trace.supplementalDamage]),[[6,0],[6,30000]]);
  assert.deepEqual(t.events.filter(e=>e.chargeCost===30).map(e=>e.value),[68,62]);
  assert.equal(r.state.party[0].charge,62);
  r.state.party[0].charge=18;
  assert.equal(r.step().events.some(leviathan),false);
  assert.equal(r.state.party[0].charge,29);
  r.state.party[0].charge=19;
  assert.equal(r.step().events.some(leviathan),true);
  assert.equal(r.state.party[0].charge,0);
});

test("Manatura: Overtrance plus Wild Magica triggers Leviathan after both CAs without spending charge",()=>{
  const r=trial("130401",["201871","201851"],20,[jobMain("1040416800")],d=>d.protagonist.elementCode="1");
  const settings={reactionSettings:{manatura:"leviathan"}};
  for(let i=0;i<3;i++)r.step(undefined,settings);
  r.use("201871");
  r.use("class5-manadiver:fixed:1");
  r.use("201851");
  const turn=r.step(undefined,{},true);
  assert.deepEqual(turn.events.filter(e=>!e.actorPosition&&(e.kind==="charge-attack"||e.abilityId==="manatura-leviathan"))
    .map(e=>e.kind==="charge-attack"?"CA":e.hitCount),["CA",6,"CA",6]);
  assert.equal(r.state.party[0].charge,100);
});

test("Manatura: a successful Coco trigger boosts only subsequent attacks, not the triggering attack",()=>{
  for (const [gauge,stacks,ta] of [[0,0,95],[100,0,95],[100,0,94],[100,5,74]]) {
    const r=manaTrial("coco");
    r.state.party[0].charge=gauge;
    r.state.actionState.weaponCasts.mana.stacks=stacks;
    const rates={doubleAttackRatePercent:0,tripleAttackRatePercent:ta};
    const turn=r.step(undefined,{characters:{1:{rates}}});
    const procs=turn.events.filter(e=>e.abilityId==="manatura-coco");
    assert.equal(procs.length,Number(gauge>0));
    const after=Math.min(5,stacks+procs.length);
    assert.equal(r.state.actionState.weaponCasts.mana.stacks,after);
    assert.equal(turn.events.find(e=>e.kind==="normal"&&e.actorPosition===1).attackCount,
      ta+after*5>=100?3:1,JSON.stringify({gauge,stacks,ta}));
  }
});

test("Manatura: Leviathan and Europa share a passive echo frame with Falsehood on each swing",()=>{
  for(const key of ["leviathan","europa"])for(const opus of [false,true]){
    const grid=[jobMain("1040400900")];
    if(opus)grid.push({...jobMain("1040415100",2),level:200,uncapLevel:5,skill3Id:"1726"});
    const r=trial("130401",["201861","201851"],20,grid,d=>{d.protagonist.elementCode="2";});
    r.use("201861",{reactionSettings:{manatura:key}});
    r.state.party[0].charge=100;
    r.use("201851");
    const t=r.step();
    const hero=t.events.filter(e=>e.kind==="normal"&&!e.actorPosition);
    assert.equal(hero.length,2);
    assert.deepEqual(hero.map(e=>e.calculation.pursuitDamage?.effectivePursuitPercentage??0),opus?[20,20]:[0,0]);
    assert.deepEqual(hero.map(e=>e.pursuitHitCount),opus?[6,6]:[3,6],key+" "+opus);
    assert.deepEqual(hero.map(e=>!!e.manaEcho),[false,!opus]);
  }
});

test("Manatura: Blow wins the third strike only, including the displayed echo packets",async t=>{
  const {simulateTurn}=await import("../../../apps/web/battle/simulation.ts");
  t.mock.method(globalThis,"fetch",async(_url,options)=>new Response(JSON.stringify(calculateBattleTurn(JSON.parse(options.body)))));
  const r=trial("130401",["201861","201851"],20,[jobMain("1040400900"),jobMain("1040119000",2)],d=>{
    d.protagonist.elementCode="2";
    d.characters=[];
  });
  r.use("201861",{reactionSettings:{manatura:"leviathan"}});
  r.state.party[0].charge=100;
  r.use("201851");
  const before=structuredClone(r.state);
  const t1=r.step();
  const attacks=t1.events.filter(e=>e.kind==="normal");
  assert.deepEqual(attacks.map(e=>e.swings.map(s=>s.pursuitPercent)),[[0,0,20],[0,0,20]]);
  assert.deepEqual(attacks.map(e=>e.pursuitHitCount),[4,6]);
  const {next}=await simulateTurn(r.setup,before,"downside",{secondsPerTurn:15,characters:{}},undefined,false);
  const echoes=next.events.filter(e=>e.kind==="pursuit");
  assert.equal(echoes.length,10);
  assert.equal(echoes.filter(e=>e.note.includes("マナベリ")).length,2);
});

test("Manatura: attack before crest gain check, gauge threshold, repeated attacks, Overtrance and restore",()=>{
  const r=manaTrial("leviathan","4",0,["201861","201851"]);
  const skill=e=>e.abilityId==="manatura-leviathan";
  r.state.party[0].charge=0;
  assert.ok(!r.step().events.some(skill));
  r.state.party[0].charge=100;
  r.use("201851");
  const t=r.step();
  assert.deepEqual(t.events.filter(skill).map(e=>e.hitCount),[6,6]);
  assert.equal(t.events.filter(e=>e.chargeCost===30).length,2);
  assert.ok(r.state.actionState.weaponDebuffs.some(b=>b.kind==="submerged"));
  assert.throws(()=>r.step(undefined,{reactionSettings:{manatura:"mimic"}}),/マナベリ/);
  const saved=serializeBattleSession(r.setup,r.state,[],{secondsPerTurn:15,characters:{},reactionSettings:{manatura:"leviathan"}},"downside");
  assert.equal(restoreBattleSession(saved,r.setup,createInitialBattleState(r.setup)).state.actionState.weaponCasts.mana.key,"leviathan");
  const a=manaTrial("ouroboros");
  a.state.actionState.weaponCasts.overtrance=5;
  a.state.party[0].charge=0;
  assert.ok(!a.step().events.some(e=>e.abilityId==="manatura-ouroboros"));
  a.state.party[0].charge=80;
  const free=a.step();
  assert.equal(free.events.find(e=>e.abilityId==="manatura-ouroboros").hitCount,6);
  assert.ok(!free.events.some(e=>e.chargeCost===30));
  assert.ok(a.state.actionState.weaponDebuffs.some(b=>b.kind==="chaosDefense"));
});

test("Wizard Origin trial: each crest reduces red standby, never the cooldown after use",()=>{
  const fixed="origin1-wizard-origin:fixed:1";
  const r=trial("130501",["200811","202881","204210"],50,[jobMain("1040416800")],d=>d.protagonist.elementCode="1");
  const hero=()=>r.state.party[0];
  const button=i=>battleAbility(r.state,hero(),i,r.context);
  const waits=()=>[0,1,2,3].map(i=>button(i).action ? 0 : button(i).title);
  const auto=id=>autoAction(r.state,r.context,fullAutoOrder([hero()],r.context).find(s=>s.key==="job/"+id))?.abilityId;
  hero().charge=30;
  assert.deepEqual(waits(),[0,"あと3T","あと3T","あと5T"]);
  r.use(fixed);
  assert.deepEqual(waits(),["あと6T","あと2T","あと2T","あと4T"]);
  assert.equal(auto("200811"),undefined);
  assert.throws(()=>r.use("202881"),/3ターン目/);
  r.step();
  assert.deepEqual(waits(),["あと5T",0,0,"あと2T"]);
  for (const id of ["200811","202881"]) {
    assert.equal(auto(id),id);
    r.use(id);
  }
  assert.equal(hero().charge,30);
  r.step();
  assert.deepEqual(waits(),["あと4T","あと11T","あと14T",0]);
  r.use("204210");
  assert.equal(button(3).title,"あと12T");
  r.step();
  assert.deepEqual(waits(),["あと3T","あと10T","あと13T","あと11T"]);
  assert.equal(hero().charge,30);
  assert.equal(r.step(undefined,{},true).events.some(e=>!e.actorPosition&&e.kind==="charge-attack"),false);
});

test("Wizard Origin: opening and weapon crests each count once, including a direct first attack",()=>{
  for (const withSummon of [false,true]) {
    const r=trial("130501",["204210"],50,[jobMain("1040416800")],deck=>{
      deck.protagonist.elementCode="1";
      deck.summons=withSummon ? [{position:"main",slot:1,summonId:"2040338000",level:150,uncapLevel:4}] : [];
    });
    const wait=manatura=>battleAbility(r.state,r.state.party[0],1,{...r.context,manatura}).title;
    assert.equal(wait(),withSummon?"あと4T":"あと5T");
    assert.equal(wait("hexa"),withSummon?"あと3T":"あと4T");
    r.state.party[0].charge=100;
    r.step(undefined,{},true);
    assert.equal(r.state.actionState.allyBuffs[0]["65271"].count,withSummon?3:2);
    assert.equal(r.state.actionState.weaponCasts.wizardBurst,withSummon?3:4);
    assert.equal(wait(),withSummon?"あと1T":"あと2T");
  }
  const direct=trial("130501",["204210"],50);
  direct.step(undefined,{reactionSettings:{manatura:"hexa"}});
  assert.equal(direct.state.actionState.weaponCasts.wizardBurst,4);
});

test("Wizard Origin trial: Splitting Spirit still spends HP and Flash preserves the initial gauge",()=>{
  const r=trial("130501",["7233","204210"],50,[jobMain("1040416800")],deck=>deck.protagonist.elementCode="1");
  Object.assign(r.state.party[0],{maxHp:15538,hp:15538,charge:30});
  assert.match(battleAbility(r.state,r.state.party[0],1,r.context).title,/5834消費.*30%→30%（上昇不可）/);
  const payment=r.use("7233").find(e=>e.hpCost);
  assert.equal(payment.value,30);
  assert.equal(r.state.party[0].hp,9704);
  assert.equal(r.state.party[0].charge,30);
  r.use("origin1-wizard-origin:fixed:1");
  r.step();r.step();
  r.use("204210");
  const t=r.step(undefined,{},true);
  assert.equal(t.events.filter(e=>e.kind==="charge-attack"&&!e.actorPosition).length,2);
  assert.equal(r.state.party[0].charge,30);
});

test("Wizard Origin: first-action boosts cannot bypass the passive gauge lock",()=>{
  for (const first of [true,false]) {
    const r=trial("130501",["7233"],50,[],deck=>{
      deck.summons=[{position:"main",slot:1,summonId:"2040425000",level:150,uncapLevel:4}];
    });
    r.state.party[0].charge=30;
    if (!first) r.use("origin1-wizard-origin:fixed:1");
    r.use({kind:"summon",slot:"deck:main:1"});
    assert.equal(r.state.party[0].charge,30);
    assert.equal(r.state.actionState.weaponCasts.recastCharge,true);
  }
});

test("Wizard Origin: attack start grants a crest and shortens Burst standby without granting charge",()=>{
  for(const level of [19,20,30,50]){
    const r=trial("130501",level===50?["204210"]:[],level);
    r.state.party[0].charge=0;
    const t=r.step(undefined,{reactionSettings:{manatura:"leviathan"}});
    const hit=t.events.find(e=>e.abilityId==="manatura-leviathan");
    assert.equal(hit.damage.trace.intrinsicMultiplier,level>=20?1.5:1);
    assert.equal(r.state.party[0].charge,0);
    assert.equal(r.state.actionState.weaponCasts.wizardBurst,5);
    r.step();r.step();
    if(level===50) r.use("204210");
    for(let i=0;i<4;i++) r.step();
    assert.equal(Object.values(r.state.actionState.allyBuffs[0])[0].count,level>=30?7:5);
  }
});

test("Manatura: Qilin counts only dark damage skills, resets at six and shortens only MC reds",()=>{
  for (const job of ["130401","130501"]){
    const wizard=job==="130501";
    const r=trial(job,["4100","270"],wizard?50:20,[jobMain("1040403800")],d=>{
      d.protagonist.elementCode="6";
      Object.assign(d.characters[1],{characterId:"3040456000",elementCode:"6"});
    });
    const first=wizard?"origin1-wizard-origin:fixed:1":"class5-manadiver:fixed:1";
    const casts=()=>r.state.actionState.weaponCasts;
    r.use(first,{reactionSettings:{manatura:"qilin"}});
    assert.equal(casts().mana.delta,1);
    r.use("270");
    r.use({kind:"wind-ability",characterSlot:1,abilityId:"222311"});
    assert.equal(casts().mana.delta,1);
    casts().mana.delta=5;
    const before={...casts().readyOnTurn};
    r.use({kind:"ilsa-ability",characterSlot:2,ability:2});
    assert.equal(casts().mana.delta,0);
    assert.equal(casts().readyOnTurn[first],before[first]-1);
    assert.equal(casts().readyOnTurn["270"],before["270"]);
    r.use("4100");
    assert.equal(casts().mana.delta,1);
    r.state.party[0].charge=100;
    const t=r.step();
    assert.equal(t.events.find(e=>e.abilityId==="manatura-qilin").hitCount,5);
    assert.equal(casts().mana.delta,1);
  }
});

test("Manatura: Octavia migrates a saved timer once and does not restore a dispelled effect",()=>{
  const r=trial("130401",[],20,[jobMain("1040400900")],d=>d.protagonist.elementCode="2");
  r.use("class5-manadiver:fixed:1",{reactionSettings:{manatura:"octavia"}});
  r.state.actionState.weaponCasts.mana.boostedUntil=4;
  const buffs=()=>r.state.actionState.statBuffs.filter(b=>b.frame.startsWith("octavia")&&b.expiresOnTurn>r.state.turn);
  const hero=r.state.party[0];
  const count=countActiveBuffs(r.state.actionState,hero,r.state.turn);
  r.step();
  assert.equal(buffs().length,3);
  assert.equal(countActiveBuffs(r.state.actionState,r.state.party[0],r.state.turn),count+3);
  incomingDispel(r.state,r.state.party[0],"downside",()=>.5);
  assert.equal(buffs().length,2);
  const save=serializeBattleSession(r.setup,r.state,[],{secondsPerTurn:15,characters:{}},"downside");
  const restored=restoreBattleSession(save,r.setup,createInitialBattleState(r.setup));
  Object.assign(r.state,restored.state);
  r.step();
  assert.equal(buffs().length,2);
  r.step();
  assert.equal(buffs().length,0);
});

test("Manatura: Octavia discharges at the next attack start, not between repeat actions",()=>{
  for(const wizard of [0,50]){
    const r=trial(wizard?"130501":"130401",wizard?[]:["201861"],wizard||20,[jobMain("1040405400")],d=>d.protagonist.elementCode="2");
    r.use(wizard?"origin1-wizard-origin:fixed:1":"201861",{reactionSettings:{manatura:"octavia"}});
    const mana=()=>r.state.actionState.weaponCasts.mana;
    mana().storage=2;
    mana().backup=1;
    r.state.actionState.weaponCasts.recastCharge=true;
    r.state.party[0].charge=100;
    const t=r.step(undefined,{},true);
    const hits=t.events.filter(e=>e.abilityId==="manatura-octavia");
    // Keraunos returns 20 per CA. Only the first of the two activations needs a spare battery.
    assert.equal(hits.length,2);
    assert.equal(t.events.filter(e=>e.chargeCost===40).length,wizard?0:1);
    assert.equal(t.events.filter(e=>e.name?.includes("予備電源を1消費")).length,wizard?0:1);
    assert.deepEqual([mana().storage,mana().backup,mana().boostedUntil],[3,wizard?1:0,0]);
    r.state.party[0].charge=100;
    const next=r.step();
    assert.equal(next.events.find(e=>e.abilityId==="manatura-octavia").hitCount,4);
    assert.deepEqual([mana().storage,mana().backup],[1,wizard?1:0]);
    const buffs=r.state.actionState.statBuffs.filter(b=>b.frame.startsWith("octavia"));
    assert.deepEqual(buffs.map(b=>[b.slot,b.amount,b.expiresOnTurn]),[[0,50,4],[0,30,4],[0,30,4]]);
  }
});

test("Manatura: elemental crests, enhanced hit profiles, 3 backup charges, healing and party-only barriers",()=>{
  for(const [key,element,hits,mult] of [
    ["yggdrasil","4",4,1.5],["bahamut","4",8,1.5],["europa","2",3,3],["wilnas","1",1,15],["agastia","4",1,1.5],
    ["rapture","4",1,12],["chacha","4",2,2],["perfida","4",3,3],["qilin","6",5,1.5],["coco","4",2,1.5],
    ["hexa","4",6,2],["octavia","2",4,2],
  ]){
    const r=manaTrial(key,element,50);
    const crest=Object.values(r.state.actionState.allyBuffs[0])[0];
    assert.ok(r.state.actionState.allyBuffs[0][String(65261+Number(element)*10)],JSON.stringify(r.state.actionState.allyBuffs[0])+key);
    if(key==="hexa")assert.equal(crest.count,4);
    if(key==="bahamut"||key==="coco")crest.count=3;
    const t=r.step();
    const actions=t.events.filter(e=>e.abilityId==="manatura-"+key);
    assert.equal(actions.reduce((n,h)=>n+h.hitCount,0),hits,key);
    assert.equal(actions[0].damage.trace.intrinsicMultiplier,mult,key);
    if(key==="yggdrasil"){
      assert.ok(!r.state.party[0].shield);
      assert.equal(r.state.party[1].shield.amount,2000);
    }
    if(key==="coco") assert.ok(t.events.find(e=>e.kind==="normal").splitCount>=2);
    if(key==="rapture") assert.ok(r.state.party[0].hp<r.state.party[0].maxHp);
  }
  const r=manaTrial("octavia","2");
  for(let i=0;i<4;i++){
    r.state.party[0].charge=0;
    assert.equal(r.step().events.some(e=>e.abilityId==="manatura-octavia"),i<3);
  }
  assert.equal(r.state.actionState.weaponCasts.mana.backup,0);
  assert.equal(r.state.actionState.statBuffs.find(b=>b.frame==="octaviaAmp").expiresOnTurn,6);
  const wrong=manaTrial("europa","4",50);
  assert.ok(!wrong.step().events.some(e=>e.abilityId==="manatura-europa"));
  const heal=manaTrial("luwoh","4",50);
  Object.assign(heal.state.party[1],{hp:1000,maxHp:10000,debuffs:[{name:"A"},{name:"B"}]});
  heal.step();
  assert.equal(heal.state.party[1].hp,2500);
  assert.equal(heal.state.party[1].debuffs.length,1);
});

test("ML supports: Kengo accumulates 2, 3, 4 and overchain rewards after the burst and consumes one CA",()=>{
  for (const [ml,n] of [[19,5],[20,2],[20,3],[20,4],[20,5]]) {
    const r=trial("220301",[],20,[jobMain("1040908800")],d=>{d.protagonist.masterLevel=ml;d.protagonist.elementCode="1";Object.assign(d.characters[1],{characterId:"3040456000",elementCode:"6"});});
    r.state.party[0].charge=n===5?200:100;
    for(let i=1;i<Math.min(n,4);i++) r.state.party[i].charge=100;
    if(n===3){r.state.party[2].charge=0;r.state.party[3].charge=100;}
    const t=r.step(undefined,{},true);
    const s=r.state.actionState;
    const frame=f=>s.statBuffs?.find(b=>b.frame===f&&b.slot===1);
    assert.equal(!!frame("kengoChain"),ml>=20);
    assert.equal(!!frame("kengoMulti"),ml>=20&&n>=3);
    assert.equal(!!t.kengoGauge,ml>=20&&n>=4);
    assert.equal(!!frame("kengoOver"),ml>=20&&n>=5);
    if(ml===20&&n===5){
      assert.equal(applyStats(s,1,2).jobChargeCapPercent,10);
      r.state.party[1].charge=100;
      r.step(undefined,{},true);
      assert.ok(!r.state.actionState.statBuffs.some(b=>b.slot===1&&b.frame==="kengoOver"));
    }
  }
});

test("ML supports: Chrysaor boosts burst, Lumberjack heals and Yamato adds 1.5M at ML20",()=>{
  const mods=[];
  for (const ml of [19,20]){
    for(const job of ["300301","410301","460301"]){
      const r=trial(job,job==="460301"?["202131"]:[],20,[],d=>d.protagonist.masterLevel=ml);
      r.state.party[1].charge=100;
      r.state.party[3].charge=100;
      Object.assign(r.state.party[1],{hp:2000,maxHp:12000});
      const t=r.step(undefined,{},true);
      if(job==="300301")mods.push(t.chainBurst.modifiers);
      if(job==="410301")assert.equal(r.state.party[1].hp,ml===20?3000:2000);
      if(job==="460301"){
        r.state.actionState.weaponCasts.fatalGauge=100;
        assert.equal(r.use({kind:"fated-chain"})[0].value,ml===20?3000000:1500000);
      }
    }
  }
  assert.equal(mods[1].damagePercent-mods[0].damagePercent,50);
  assert.equal(mods[1].capPercent-mods[0].capPercent,20);
});

test("ML supports: Tormentor conservation still counts the uses and the gear slots, even at zero spent",()=>{
  for(const [ml,roll,saved] of [[29,0,false],[30,.299,true],[30,.3,false]]){
    const r=trial("260301",[],20,[],d=>d.protagonist.masterLevel=ml);
    r.step(commandUse("ex2-tormentor:fixed:1","smoke"),{},false,"normal",()=>roll);
    const a=r.state.actionState.weaponCasts;
    assert.equal(a.execution,1);
    assert.equal(a.gearUses,1);
    assert.equal(a.gearSpent.smoke,saved?0:1);
  }
});

const rangerArrow="origin1-ranger-origin:fixed:1";
function rangerTrial(level=50,ids=["204601","204611","204621"]){
  return trial("170501",ids,level,[jobMain("1040708700")],d=>{d.protagonist.elementCode="2";});
}
test("Ranger: observed IDs validate on level and job, focus cannot reset a single-use mark",()=>{
  const r=rangerTrial();
  const deck=r.context.deck;
  assert.deepEqual(parseCalculatorDeckConfig(deck).protagonist.abilityIds,["204601","204611","204621"]);
  const old={...deck,protagonist:{...deck.protagonist,abilityIds:["ranger-10","ranger-30","ranger-50"]}};
  assert.deepEqual(parseCalculatorDeckConfig(old).protagonist.abilityIds,deck.protagonist.abilityIds);
  const req={schemaVersion:1,deckConfig:old};
  const saved=createCalculatorFormation(req);
  assert.deepEqual(mergeCalculatorFormation(req,saved).deckConfig.protagonist.abilityIds,deck.protagonist.abilityIds);
  old.protagonist.abilityIds=["ranger-10","204601"];
  assert.throws(()=>parseCalculatorDeckConfig(old),/重複/);
  for(const level of [10,30,50]){
    const p={...deck.protagonist,abilityIds:[({10:"204601",30:"204611",50:"204621"})[level]],jobLevel:level-1};
    assert.throws(()=>parseCalculatorDeckConfig({...deck,protagonist:p}),/Lv/);
    assert.doesNotThrow(()=>parseCalculatorDeckConfig({...deck,protagonist:{...p,jobLevel:level}}));
    assert.throws(()=>parseCalculatorDeckConfig({...deck,protagonist:{...p,jobId:"100501"}}),/装備できない/);
  }
  const h=rangerTrial(50,["203091","204621"]);
  h.use("203091");
  h.state.actionState.weaponCasts.ranger.standby=1;
  h.use("204621");
  h.step();
  assert.throws(()=>h.use("203091"),/再使用不可/);
});

test("Ranger: Sentinel responds even on missed dispel, only actual removal resets Ruthless at end",()=>{
  for(const [level,removable] of [[39,true],[40,false],[50,true]]){
    const r=rangerTrial(level,["204601"]);
    r.state.enemy.buffs.push({name:"対象",removable});
    r.use("204601");
    const a=r.use(rangerArrow);
    assert.equal(a.find(e=>e.abilityId==="sentinel").hitCount,3);
    assert.equal(r.state.actionState.statBuffs.filter(b=>b.frame==="sentinel").length,level>=40?4:0);
    assert.equal(!!r.state.actionState.weaponDebuffs?.some(b=>b.kind==="azureMark"),level===50);
    assert.equal(r.state.actionState.weaponCasts.readyOnTurn["204601"],9);
    r.step();
    assert.equal(r.state.actionState.weaponCasts.readyOnTurn["204601"],removable?undefined:9);
  }
});

test("Ranger: Singular Shot rolls 2 groups, one Sentinel, and only successful delay resets Ruthless",()=>{
  for(const n of [0,1]){
    const r=rangerTrial();
    r.use("204601");
    const settings={weaponSkillState:{enemyCtMax:2,enemyCt:n}};
    const t=r.step("204611",settings);
    assert.equal(t.events.find(e=>e.kind==="manual-ability").hitCount,5);
    assert.equal(t.events.filter(e=>e.abilityId==="sentinel").length,1);
    assert.equal(t.endState.enemyCt.current,0);
    assert.deepEqual(t.endState.weaponDebuffs.map(b=>b.kind).sort(),["singularAccuracy","singularTaken"]);
    r.step();
    assert.equal(r.state.actionState.weaponCasts.readyOnTurn["204601"],n?undefined:9);
  }
});

test("Ranger: 19/20 skill hits including allies, one-time Focus, and blue-only reset",()=>{
  const r=rangerTrial();
  const a=r.step("204611");
  const hits=Array.from({length:19},()=>({kind:"automatic-ability",actorPosition:1,damage:100}));
  const s=applyGeneratedTurn(r.state,a,hits);
  const c=s.actionState.weaponCasts;
  assert.equal(c.ranger.hits,19);
  assert.equal(c.ranger.standby,31);
  const t=applyGeneratedTurn(s,{...a,endState:s.actionState},[{kind:"manual-ability",actorPosition:0,damage:100}]);
  assert.equal(t.actionState.weaponCasts.ranger.standby,30);
  assert.equal(t.actionState.weaponCasts.ranger.hits,0);
  assert.throws(()=>r.use("204621"),/31ターン/);
  r.state.actionState.weaponCasts.ranger.standby=1;
  r.use("204621");
  r.use("204611");
  r.use("204601");
  r.step();
  assert.throws(()=>r.use("204621"),/再使用不可/);
  assert.throws(()=>r.use("204601"),/再使用待ち/);
  r.use("204611");
});

test("Ranger: Azure Arrowmark tracks critical packets, amplifies only same element and bursts at 40",()=>{
  for(const count of [39,40]){
    const r=rangerTrial();
    r.use(rangerArrow);
    const s=r.state;
    const a=r.step();
    const packets=Array.from({length:count},(_,i)=>({kind:"damage",actorPosition:i%2,damage:100,critical:true}));
    packets.push({kind:"damage",actorPosition:0,damage:100});
    const t=applyGeneratedTurn(s,a,packets);
    assert.equal(t.events.filter(e=>e.amount===120).length,20);
    assert.equal(t.events.some(e=>e.amount===3000000),count===40);
    assert.equal(t.actionState.weaponDebuffs.some(e=>e.kind==="azureAmp"),count===40);
    assert.equal(t.actionState.weaponDebuffs.some(e=>e.kind==="azureMark"),count===39);
  }
});

test("ML supports: Apsaras and Glory count both proficiencies, main hand included, only MC gets DA and echo",()=>{
  for (const [job,first,other] of [["190301","1040200800","1040315100"],["230301","1040016100","1040908800"]]) {
    for (const [ml,n] of [[19,5],[20,1],[20,2],[20,3],[20,4],[20,5]]) {
      const r=trial(job,[],20,Array.from({length:n},(_,i)=>jobMain(i?other:first,i+1)),d=>d.protagonist.masterLevel=ml);
      const t=r.step();
      const mc=t.events.find(e=>e.kind==="normal"&&e.actorPosition===0);
      const ally=t.events.find(e=>e.kind==="normal"&&e.actorPosition===1);
      assert.equal(mc.calculation.multiattackRates.guaranteedMinimumAttackCount,ml===20&&n>=2?2:1);
      assert.equal(!!mc.apsarasEcho,job==="190301"&&ml===20&&n>=5);
      assert.ok(!ally.apsarasEcho);
      if(job==="190301") assert.ok(mc.calculation.multiattackRates.doubleAttackRatePercent>=50);
      if(job==="230301"&&ml===20)assert.ok(mc.calculation.incomingDamage.defensePercent>=30);
      if(job==="230301"&&n>=4){
        r.state.party[0].charge=100;
        const ca=r.step(undefined,{},true).events.find(e=>!e.actorPosition&&e.kind==="charge-attack");
        assert.equal(ca.damage.trace.damageContributions.jobCharge??0,ml>=20?30:0);
      }
    }
  }
});

test("ML supports: Elysian gains OD mitigation, Luchador resists dispel at 20",()=>{
  for(const job of ["180301","160301"]){
    for(const ml of [19,20]){
      const r=trial(job,[],20,[],d=>d.protagonist.masterLevel=ml);
      r.state.enemy.attacks=true;
      const t=r.step(undefined,{reactionSettings:{target:"0"}});
      assert.equal(!!t.strongStyle,job==="160301"&&ml>=20);
      if(job==="180301")assert.ok(t.incomingAttack.overdriveReductionPercent>=15);
    }
  }
});

test("Manatura: remaining non-damage skills, spent charge on CA, Perfida threshold and once only",()=>{
  const b=manaTrial("burlona");
  for(let i=0;i<6;i++)b.step();
  assert.equal(b.state.actionState.weaponCasts.mana.stacks,5);
  const s=trial("130401",["201861"],20,[jobMain("1040416800")],d=>d.protagonist.elementCode="1");
  s.use("201861",{reactionSettings:{manatura:"schalk"}});
  s.state.party[0].charge=100;
  s.step(undefined,{},true);
  assert.ok(!s.state.actionState.weaponDebuffs?.some(e=>e.kind==="chaosAttack"));
  s.state.party[0].charge=20;
  s.step();
  assert.equal(s.state.actionState.weaponDebuffs.filter(e=>["chaosAttack","chaosDefense"].includes(e.kind)).length,2);
  const m=manaTrial("mimic");
  m.step(undefined,{},false,"upside");
  assert.equal(m.state.enemy.bounty,1);
  const p=manaTrial("perfida","4",50);
  Object.assign(p.state.party[1],{hp:2500,maxHp:10000});
  p.state.actionState.allyBuffs[0]["65301"].count=3;
  p.step();
  assert.equal(p.state.party[1].hp,2500);
  p.step();
  assert.equal(p.state.party[1].hp,2500);
  assert.equal(p.state.actionState.allyBuffs[0]["65301"].count,5);
  p.state.party[1].hp=2499;
  p.step();
  assert.equal(p.state.party[1].hp,10000);
  assert.equal(p.state.actionState.allyBuffs[0]["65301"].count,1); // Wizard added a sixth before spending five.
  p.state.party[1].hp=1;
  p.state.actionState.allyBuffs[0]["65301"]={count:5};
  p.step();
  assert.equal(p.state.party[1].hp,1);
});

test("Ranger: Ruthless caps at 8 while the Lv20 Hound needs ten debuffs for immunity",()=>{
  for (const [level,count] of [[19,10],[20,0],[20,7],[20,8],[20,9],[20,10],[20,12]]) {
    const r=rangerTrial(level,["204601"]);
    r.setup.request.battleEffects={enemyDebuffCount:count};
    const trace=r.use("204601").find(e=>e.kind==="manual-ability").damage.trace;
    assert.equal(trace.intrinsicMultiplier,2+Math.min(count,8));
    const t=r.step();
    assert.equal(!!t.houndImmune,level>=20&&count>=10);
    const rates=t.events.find(e=>e.kind==="normal"&&!e.actorPosition).calculation.multiattackRates;
    if(level>=20&&count>=10) assert.equal(rates.doubleAttackRatePercent,100);
  }
});

test("Growth: skill damage and cap follow each current job level independently of equipped skills",()=>{
  for(const [job,id,level,damage,cap] of [
    ["170501",rangerArrow,4,0,0],["170501",rangerArrow,5,20,10],["170501",rangerArrow,35,40,20],
    ["170501",rangerArrow,45,40,30],["130501","origin1-wizard-origin:fixed:1",1,0,10],
    ["130501","origin1-wizard-origin:fixed:1",10,20,20],["130501","origin1-wizard-origin:fixed:1",35,50,30],
    ["190501","origin1-lancer-origin:fixed:1",10,20,10],["190501","origin1-lancer-origin:fixed:1",35,40,20],
  ]){
    const r=trial(job,[],level);
    const t=r.use(id).find(e=>e.kind==="manual-ability").damage.trace;
    assert.equal(t.damageContributions.jobLevel,damage,job+" Lv"+level);
    assert.equal(t.capContributions.jobLevelCap,cap,job+" Lv"+level);
    const ally=r.step({kind:"wind-ability",characterSlot:1,abilityId:"222311"}).events.find(e=>e.kind==="manual-ability");
    assert.equal(ally.damage.trace.damageContributions.jobLevel,0);
    assert.equal(ally.damage.trace.capContributions.jobLevelCap,0);
  }
});

test("Growth: Robin Hood independently gains ML and proof bonuses on inherited EX damage",()=>{
  for(const [ml,proof,damage,cap] of [[0,0,0,0],[30,0,20,10],[30,5,32,10],[30,6,32,15]]){
    const r=trial("440301",["1300"],20,[],d=>Object.assign(d.protagonist,{masterLevel:ml,perfectionProofLevel:proof}));
    const t=r.use("1300").find(e=>e.kind==="manual-ability").damage.trace;
    assert.equal(t.damageContributions.jobLevel,damage);
    assert.equal(t.capContributions.jobLevelCap,cap);
  }
});

test("Sage: 2026-12-31 trial T4 Heavenly Call returns 5938/11292 to full once without Lapin Blanc",()=>{
  for(const ml of [19,20,30]){
    const r=trial("120301",[],20,[],d=>d.protagonist.masterLevel=ml);
    Object.assign(r.state.party[0],{hp:5938,maxHp:11292,charge:100});
    const after=enemyTurn(r,{},999999);
    assert.equal(after.party[0].hp,ml<20?0:11292);
    if(ml>=20)assert.equal(after.party[0].charge,100);
    assert.equal(after.events.find(e=>e.actor==="ヘヴンリィコール")?.amount,ml<20?undefined:11292);
    Object.assign(r.state,after);
    if(ml>=20)assert.equal(enemyTurn(r,{},999999).party[0].hp,0);
  }
});

test("Ranger: Sentinel critical on manual allied skills uses each hit's element and respects level 40",()=>{
  for(const level of [39,40]){
    const r=trial("170501",[],level,[],d=>Object.assign(d.characters[1],{characterId:"3040456000",elementCode:"6"}));
    r.setup.request.enemy.elementCode="5";
    r.use(rangerArrow);
    const hit=r.use({kind:"ilsa-ability",characterSlot:2,ability:2}).find(e=>e.damage);
    assert.equal(hit.damage.criticalDamageBonusPercent,level===40?20:0);
    const hits=r.use({kind:"wind-ability",characterSlot:1,abilityId:"222311"}).filter(e=>e.damage);
    assert.equal(hits.length,6);
    for(const h of hits)assert.equal(h.damage.criticalDamageBonusPercent,level===40&&h.elementCode==="6"?20:0,h.elementCode);
  }
});

test("Elysian: Misterioso follows Cidala's element instead of MC and respects immunity",()=>{
  for(const [target,resistance,immune,expected] of [["5",10,0,1],["5",11,0,0],["3",10,0,0],["5",0,1,0]]){
    const r=trial("180301",[],20,[],d=>Object.assign(d.characters[0],{characterId:"3040512000",elementCode:"6"}));
    r.setup.request.enemy.elementCode=target;
    const t=r.step(undefined,{debuffSettings:{enemyResistance:resistance,immune}});
    assert.ok(t.events.some(e=>e.abilityId==="mission-chocolate"));
    assert.equal(t.endState.chocolateStacks,expected,target);
  }
});


test("Sage: Cathedral converts incoming hits to MC's favorable element for mixed allies until two turns of HP loss",()=>{
  for(const [i,name] of [..."風火水土闇光"].entries()){
    const staff=["1040401200","1040400900","1040401100","1040400200","1040400300","1040403800"][i];
    const r=trial("120301",["202391"],20,[jobMain(staff)],d=>d.protagonist.elementCode=String(i+1));
    r.setup.request.enemy.name="ユーズド・木人";
    r.setup.request.enemy.elementCode="1";
    r.setup.request.enemy.attack=10000;
    r.state.enemy.attacks=true;
    r.use("202391");
    const profile=slot=>calculateBattleTurn(buildBattleTurnRequest(r.setup,r.state,"downside",
      {secondsPerTurn:15,characters:{},reactionSettings:{target:String(slot)}},undefined,false)).incomingAttack;
    const hero=profile(0),ally=profile(1);
    assert.deepEqual(hero.elements.map(e=>e.name),[name]);
    assert.deepEqual(ally.elements.map(e=>e.name),[name]);
    if(i<4)assert.equal(hero.elements[0].enemyAttack,7500);
    if(i===0){
      Object.assign(r.state,enemyTurn(r,{reactionSettings:{target:"0"}},13000));
      assert.equal(profile(0).elements[0].name,name);
      Object.assign(r.state,enemyTurn(r,{reactionSettings:{target:"0"}},100));
      assert.equal(profile(0).elements,undefined);
      assert.equal(profile(1).elements[0].name,name);
    }
  }
});


test("Growth: Lancer Origin Lv45 and Onmyoji Lv5 change only MC charge gain",()=>{
  for(const [job,level,gain] of [["190501",44,0],["190501",45,10],["150401",4,0],["150401",5,15]]){
    const r=trial(job,[],level);
    r.state.enemy.attacks=true;
    const attack=target=>calculateBattleTurn(buildBattleTurnRequest(r.setup,r.state,"downside",
      {secondsPerTurn:15,characters:{},reactionSettings:{target}},undefined,false)).incomingAttack;
    assert.equal(attack("0").gainModifier,gain);
    assert.equal(attack("1").gainModifier,0);
  }
});

test("Gizoku: ML20 bounty nine supplemental is 1% of enemy HP capped at 100000",()=>{
  for(const [ml,bounty,hp,amount] of [[19,9,5000000,0],[20,8,5000000,0],[20,9,5000000,50000],[20,10,30000000,100000]]){
    const r=trial("140301",["1300"],20,[],d=>d.protagonist.masterLevel=ml);
    r.state.enemy.hp=r.state.enemy.maxHp=hp;
    r.state.enemy.bounty=bounty;
    const dmg=r.use("1300").find(e=>e.damage).damage;
    assert.equal(dmg.trace.supplementalDamage,amount);
    const ally=r.use({kind:"wind-ability",characterSlot:1,abilityId:"222311"}).find(e=>e.damage).damage;
    assert.equal(ally.trace.supplementalDamage,20000); // Anila’s earring only.
  }
});


test("Elysian: Death's Grace is undispellable for five turns, converts reduced turn damage before Revitalize",()=>{
  const r=trial("180301",["3334"]);
  r.use("3334");
  const s=r.state;
  const member=s.party[1];
  Object.assign(member,{hp:1000,maxHp:10000,af:{turnReduction:25}});
  assert.equal(s.actionState.statBuffs.filter(b=>b.frame==="deathGrace").length,4);
  incomingDispel(s,member,"downside",()=>.5);
  assert.ok(s.actionState.statBuffs.some(b=>b.slot===1&&b.frame==="deathGrace"));
  for(let turn=1;turn<=6;turn++){
    const before=s.party[1].hp;
    const t=calculateBattleTurn(buildBattleTurnRequest(r.setup,s,"downside",{secondsPerTurn:15,characters:{}},undefined,false));
    Object.assign(s,applyGeneratedTurn(s,t,[],{artifactConditions:{turnDamage:1000}}));
    assert.equal(s.party[1].hp,before+(turn<=5?750:-750));
    assert.equal(s.party[0].hp,s.party[0].maxHp-(turn<=5?0:1000));
  }
});

test("Elysian: Clear removes Abyss gauge loss without stripping multiattack or unrelated debuffs",()=>{
  const r=trial("180301",["3335","3021"],20,[jobMain("1040800500")],d=>d.protagonist.elementCode="1");
  r.state.party[2].debuffs.push({name:"先行",expiresOnTurn:6});
  r.use("3335");
  assert.ok(r.state.party.every(m=>m.debuffs.at(-1).status==="1406"));
  r.state.party[1].debuffs.push({name:"後発",expiresOnTurn:6});
  r.use("3021");
  assert.equal(r.state.party[2].debuffs[0].name,"先行");
  assert.deepEqual(r.state.actionState.statBuffs.filter(b=>b.frame==="abyssDown").map(b=>b.slot),[1]);
  assert.equal(multiattackBuffs(r.state.actionState,0,1).da,80);
  for(let i=0;i<3;i++)r.step();
  assert.equal(r.state.party[1].debuffs.length,0);
  assert.equal(multiattackBuffs(r.state.actionState,0,4).da,0);
});


test("Ranger: first Sentinel grants the echo before damage and Focus counts 19 then 26 across turns",()=>{
  const r=rangerTrial();
  r.setup.request.enemy.elementCode="1";
  const advance=id=>r.step(id,{},false,"downside",undefined,true).events.filter(e=>e.damage);
  const [arrow,sentinel]=advance(rangerArrow);
  assert.equal(arrow.damage.predictions[0].abilityEchoPercent,undefined);
  assert.equal(sentinel.damage.predictions[0].abilityEchoPercent,20);
  assert.equal(sentinel.damage.criticalDamageBonusPercent,20);
  const tracker=()=>r.state.actionState.weaponCasts.ranger;
  assert.equal(tracker().hits,7);
  assert.equal(tracker().criticals,3);
  const total=r.state.events.filter(e=>e.kind==="automatic-ability").reduce((sum,e)=>sum+e.amount,0);
  assert.deepEqual(r.state.events.filter(e=>e.kind==="pursuit").map(e=>e.amount),[Math.floor(total/5)]);
  advance("204611");
  advance("204601");
  assert.equal(tracker().hits,19);
  assert.equal(tracker().standby,31);
  advance();
  advance({kind:"wind-ability",characterSlot:1,abilityId:"222311"});
  assert.equal(tracker().hits,6);
  assert.equal(tracker().standby,30);
});

test("Ranger: observed six-element cast and five-hit cast each round only once",()=>{
  const r=rangerTrial();
  r.use(rangerArrow);
  for(const [actor,values,expected] of [
    [1,[37763,34105,37983,106091,37559,37134],58127],
    [0,[66976,64711,67063,65017,67455],66244],
    [2,[84296,83975,83590,85613,84039,85453],101393],
  ]){
    const predictions=values.map(damage=>({damage,abilityEchoPercent:20}));
    const events=(actor===1 ? values : [0]).map((_,i)=>({
      kind:"manual-ability",name:"実測",actorPosition:actor,hitCount:actor===1?1:values.length,
      totalHits:values.length,hitOffset:i,damage:{predictions},
    }));
    let roll=0;
    const packets=events.flatMap(e=>automaticAbilityPackets(e,"normal",()=>roll++/values.length));
    const t=applyGeneratedTurn(r.state,{advancesTurn:false,endState:r.state.actionState},packets);
    assert.deepEqual(t.events.filter(e=>e.kind==="pursuit").map(e=>e.amount),[expected]);
  }
});

test("Secret Gear: cocktails hit once before stacking the shared 180s debuff, including immunity",()=>{
  for (const [job,abilityId] of [["260201","ex1-assassin:fixed:1"],["260301","ex2-tormentor:fixed:1"],["260301","202631"]]) {
    for (const [command,kind] of [["fireCocktail","singed"],["frostCocktail","glaciate"],["poisonCocktail","toxicosis"],["electricCocktail","shock"]]) {
      const r=trial(job,abilityId==="202631"?[abilityId]:[]);
      const e=r.use(commandUse(abilityId,command));
      const hit=e.find(h=>h.kind==="manual-ability");
      assert.equal(hit.hitCount,1);
      assert.equal(hit.damage.trace.intrinsicMultiplier,5);
      assert.equal(r.state.actionState.weaponCasts.gearSpent[command],1);
      assert.deepEqual(r.state.actionState.weaponDebuffs,[{kind,count:1,expiresAt:180}]);
      assert.equal(r.state.enemy.debuffs.length,1);
      r.step();
      if(kind==="singed"||kind==="toxicosis") assert.equal(r.state.events.filter(v=>v.amount===10000).length,1);
    }
  }
  const r=trial("260301");
  const key="ex2-tormentor:fixed:1";
  r.use(commandUse(key,"fireCocktail"),{debuffSettings:{immune:1}});
  assert.ok(!r.state.actionState.weaponDebuffs?.length);
  assert.equal(r.state.actionState.weaponCasts.gearSpent.fireCocktail,1);
});

test("Secret Gear: three needles stop actions and CT, sleep breaks on damage, stone lasts 30 seconds",()=>{
  for(const [key,kind,amount] of [["paralysisNeedle","needleParalysis",100],["sleepNeedle","sleep",125],["stoneNeedle","stone",220]]){
    const r=trial("260301");
    r.use(commandUse("ex2-tormentor:fixed:1",key));
    const stopped=enemyTurn(r);
    assert.ok(stopped.events.some(e=>e.note?.includes("行動不能")),key);
    const state=r.state;
    const turn=r.step();
    const out=applyGeneratedTurn(state,turn,[{kind:"damage",actorPosition:0,damage:100}]);
    assert.ok(out.events.some(e=>e.amount===amount),key);
    assert.equal(out.actionState.weaponDebuffs.some(e=>e.kind===kind),kind!=="sleep");
  }
});

test("Secret Gear: Autophagon applies four temporary debuffs and permanent 50000 damage",()=>{
  const r=trial("260301");
  r.use(commandUse("ex2-tormentor:fixed:1","autophagon"));
  const a=r.state.actionState;
  const debuffs=resolveEnemyDebuffs(a,1,0);
  assert.equal(debuffs.shared.length,5);
  assert.equal(enemyAttackDown(debuffs),50);
  assert.equal(applySharedEnemyDebuffs({},debuffs).enemyDefenseDownPercent,50);
  assert.deepEqual(resolveEnemyDebuffs(a,7,200).shared.map(e=>e.kind),["autophagon"]);
  r.step();
  assert.equal(r.state.events.filter(e=>e.actor==="自壊因子"&&e.amount===50000).length,1);
  assert.throws(()=>r.use(commandUse("ex2-tormentor:fixed:1","autophagon")),/残数/);
});

test("Secret Gear: Drachenschild, Equilibrium, Extinction and dagger mode conditions",()=>{
  const use=key=>{
    const r=trial("260301");
    r.use(commandUse("ex2-tormentor:fixed:1",key));
    return r;
  };
  for(const [key,loss] of [["drachenschild",0],["equilibrium",100]]){
    const r=use(key);
    const t=enemyTurn(r,{},10100);
    assert.equal(t.party[0].hp,r.state.party[0].hp-loss,key);
    assert.equal(r.state.actionState.statBuffs.filter(b=>b.frame===key).length,4);
  }
  const active=use("extinction");
  const a=active.state.actionState;
  assert.equal(applyStats(a,0,100).defenseBuffPercent,100);
  assert.ok(applyStats(a,0,100).perpetuityBuffPercent>=30);
  assert.ok(multiattackBuffs(a,0,100).da>=100);
  assert.ok(multiattackBuffs(a,0,100).ta>=50);
  active.step();
  const od=use("daggerOD").state.actionState;
  assert.equal(applyStats(od,0,1,{enemyInOverdrive:true}).jobAssassinPercent,280);
  assert.ok(!applyStats(od,0,1,{enemyInBreak:true}).jobAssassinPercent);
  assert.ok(!applyStats(od,0,1,{enemyInOverdrive:true,attackActionNumber:2}).jobAssassinPercent);
  const b=use("daggerBreak");
  assert.equal(b.state.actionState.statBuffs.find(v=>v.frame==="breakAssassin").amount,280);
  b.step();
});

test("Secret Gear: Agastia checks current HP five times, skips protected buffs, Spada enables FC",()=>{
  const r=trial("260301");
  r.state.enemy.hp=100000;
  r.state.enemy.buffs=[{name:"保護",removable:false},...Array.from({length:6},(_,i)=>({name:String(i)}))];
  r.use(commandUse("ex2-tormentor:fixed:1","agastia"));
  assert.deepEqual(r.state.events.filter(e=>e.kind==="damage").map(e=>e.amount).reverse(),[10000,9000,8100,7290,6561]);
  assert.deepEqual(r.state.enemy.buffs.map(b=>b.name),["保護","5"]);
  const s=trial("260201");
  const hits=s.use(commandUse("ex1-assassin:fixed:1","spada"));
  assert.equal(hits.find(e=>e.kind==="manual-ability").hitCount,10);
  assert.equal(s.state.actionState.weaponCasts.fatalGauge,100);
  s.use({kind:"fated-chain"});
  assert.equal(s.state.actionState.weaponCasts.fatalGauge,0);
});

test("Secret Gear: 46 choices, matching linen coats cut for five turns and ignore plain damage",()=>{
  const key="ex1-assassin:fixed:1";
  assert.equal(new Set(commandOptions[key].map(c=>c.key)).size,46);
  for(let i=1;i<=6;i++){
    const r=trial("260201");
    r.state.enemy.elementCode=String(i);
    r.use(commandUse(key,"linen"+i));
    assert.equal(r.state.actionState.statBuffs.filter(b=>b.expiresOnTurn===6&&b.frame==="linen"+i).length,4);
    const hp=r.state.party[0].hp;
    assert.equal(enemyTurn(r).party[0].hp,hp-75);
    assert.equal(enemyTurn(r,{},100,true).party[0].hp,hp-100);
    r.state.enemy.elementCode=String(i%6+1);
    assert.equal(enemyTurn(r).party[0].hp,hp-100);
  }
});

test("Secret Gear: Burst Soul boosts chains, Apocrypha lasts one turn, base Runner only grants DA",()=>{
  const key="ex1-assassin:fixed:1";
  const chain=cmd=>{
    const r=trial("260201",[],20,[jobMain("1040108200")]);
    if(cmd)r.use(commandUse(key,cmd));
    for(const member of r.state.party)member.charge=100;
    return r.step(undefined,{},true).chainBurst.modifiers;
  };
  const base=chain();
  for(const cmd of ["burstSoul","burstSoulPlus"]){
    const result=chain(cmd);
    assert.equal(result.damagePercent,base.damagePercent+30);
    assert.equal(result.capPercent,base.capPercent+(cmd==="burstSoulPlus"?10:0));
  }
  const a=trial("260201");
  a.use(commandUse(key,"apocryphaBase"));
  assert.equal(applyStats(a.state.actionState,1,1).jobChargePercent,30);
  assert.ok(!applyStats(a.state.actionState,1,2)?.jobChargePercent);
  a.step();
  a.use(commandUse(key,"runnerBase"));
  assert.equal(multiattackBuffs(a.state.actionState,1,4).da,50);
  assert.equal(multiattackBuffs(a.state.actionState,1,4).ta,0);
});

test("Secret Gear: Killing Dagger affects one damaging cast, retaining the separate turn-long attack boost",()=>{
  for (const [command,mode,frame] of [["daggerOD",{enemyInOverdrive:true},"daggerOD"],["daggerBreak",{enemyInBreak:true},"breakAssassin"]]) {
    const r=trial("260201",["1000"]);
    r.use(commandUse("ex1-assassin:fixed:1",command),mode);
    r.use("ex1-assassin:fixed:3",mode);
    const live=()=>r.state.actionState.statBuffs.some(b=>b.frame===frame);
    assert.ok(live());
    const attack=r.use("1000",mode).find(e=>e.kind==="manual-ability");
    assert.ok(attack);
    assert.equal(live(),false,command);
    assert.equal(applyStats(r.state.actionState,0,1).normalBuffPercent,20);
    const hit=r.step(undefined,mode).events.find(e=>e.kind==="normal"&&!e.actorPosition);
    assert.ok(!hit.calculation.baseDamage.stages.some(s=>s.stage==="assassin-attack"));
  }
});

test("Secret Gear: an off-mode damage skill preserves the dagger until the mode matches",()=>{
  for (const [command,mode] of [["daggerOD",{enemyInOverdrive:true}],["daggerBreak",{enemyInBreak:true}]]) {
    const r=trial("260201",["1000"]);
    r.use(commandUse("ex1-assassin:fixed:1",command));
    r.use("1000",{enemyInOverdrive:false,enemyInBreak:false});
    const hit=r.step(undefined,mode).events.find(e=>e.kind==="normal"&&!e.actorPosition);
    assert.equal(hit.calculation.baseDamage.stages.find(s=>s.stage==="assassin-attack")?.totalPercent,280,command);
  }
});

test("Secret Gear: Apocrypha lasts a turn while the plus version applies to one ougi per ally",()=>{
  for (const plus of [false,true]) {
    const r=trial("260301",["202631"],20,[jobMain("1040108200")]);
    r.use(commandUse("ex2-tormentor:fixed:1",plus?"apocrypha":"apocryphaBase"));
    r.use(commandUse("202631","refrain"));
    r.state.party[0].charge=100;
    const ca=r.step(undefined,{},true).events.filter(e=>e.kind==="charge-attack"&&!e.actorPosition);
    assert.deepEqual(ca.map(e=>e.damage.trace.damageContributions.jobCharge??0),plus?[30,0]:[30,30]);
    assert.deepEqual(ca.map(e=>e.damage.trace.capContributions.jobCharge??0),plus?[10,0]:[0,0]);
    assert.equal(applyStats(r.state.actionState,1,2)?.jobChargePercent??0,plus?30:0);
  }
});

test("Secret Gear: mode items respect Normal, OD and Break and clamp at gauge boundaries",()=>{
  for(const [key,mode,points,expected] of [["stimulant",1,0,1560000],["stimulant",1,7799999,7150000],["stimulant",2,100,100],
    ["blowgun",2,1000,800],["blowgun",1,1000,1000],["sedative",3,0,0]]){
    const r=trial("260201");
    r.state.enemy.modeBar={mode,points,remainingSeconds:mode===3?20:0,suppression:0};
    r.use(commandUse("ex1-assassin:fixed:1",key));
    assert.equal(r.state.enemy.modeBar.points,expected);
    if(mode===3)assert.equal(r.state.enemy.modeBar.remainingSeconds,80);
  }
});

test("Secret Gear: Garrote adds one use per tool, grants Execution and shortens cooldowns on each CA",()=>{
  for(const weaponId of ["1040111600","1040111700","1040111800","1040111900","1040112000","1040112100"]){
    const r=trial("260301",["202631"],20,[jobMain(weaponId)],d=>d.protagonist.elementCode=weapons.find(w=>w.weaponId===weaponId).elementCode);
    const key="ex2-tormentor:fixed:1";
    const e=r.use(commandUse("202631","refrain"));
    assert.ok(e.some(s=>s.name?.includes("残り2回")));
    r.use(commandUse(key,"extinction"));
    r.state.party[0].charge=100;
    const a=r.step(undefined,{},true);
    assert.equal(a.events.filter(h=>h.name==="鬼気森然"&&h.kind==="charge-attack").length,2);
    assert.equal(r.state.actionState.weaponCasts.readyOnTurn["202631"],15);
    assert.equal(r.state.actionState.weaponCasts.execution,4);
    r.use(commandUse(key,"extinction"));
    r.step();
    assert.throws(()=>r.use(commandUse(key,"extinction")),/残数/);
  }
});

test("Secret Gear: Misericorde conserves at the provisional boundary, removes Double Assassin DEF Down and restores charge",()=>{
  for(const [weaponId,random,saved] of [["1040105500",.049,true],["1040105600",.05,false],["1040105700",.99,false]]){
    const r=trial("260201",[],20,[jobMain(weaponId)],d=>d.protagonist.elementCode=weapons.find(w=>w.weaponId===weaponId).elementCode);
    const key="ex1-assassin:fixed:1";
    r.step(commandUse(key,"smoke"),{},false,"normal",()=>random);
    assert.equal(r.state.actionState.weaponCasts.gearSpent.smoke,saved?0:1);
    r.use("ex1-assassin:fixed:3");
    assert.ok(!r.state.actionState.statBuffs?.some(b=>b.frame==="defensePenalty"));
    assert.equal(r.state.actionState.weaponCasts.readyOnTurn[key],undefined);
    for(const p of r.state.party) p.charge=p.slot===0?100:0;
    const t=r.step(undefined,{},true);
    const suffix=weaponId==="1040105500"?"":weaponId==="1040105600"?"＋":"＋＋";
    assert.equal(t.events.find(e=>e.kind==="charge-attack").name,"ドゥーム"+suffix);
    assert.equal(r.state.party[0].charge,20);
  }
});

test("Garrote and Tetrastreamer: passive echoes compete with Falsehood at the active Execution level",async t=>{
  const {simulateTurn}=await import("../../../apps/web/battle/simulation.ts");
  t.mock.method(globalThis,"fetch",async(_url,options)=>new Response(JSON.stringify(calculateBattleTurn(JSON.parse(options.body)))));
  for(const level of [null,3,4,5]){
    const tetra=level===null;
    const r=trial(tetra?"210301":"260301",[],20,[
      {...jobMain(tetra?"1040910600":"1040111900"),emblem:tetra?"英勇":"魔獄"},
      {...jobMain("1040212600",2),level:200,uncapLevel:5,skill3Id:"1726"}
    ],d=>d.characters=[]);
    r.step();
    if(tetra){
      r.state.actionState.weaponCasts.circles=[0,0,0,2,0,0];
      r.use(commandUse("ex2-magic-warrior:fixed:1","→→"));
    } else (r.state.actionState.weaponCasts??={readyOnTurn:{}}).execution=level;
    const before=structuredClone(r.state);
    const hit=r.step().events.find(e=>e.kind==="normal");
    assert.equal(hit.pursuitHitCount,hit.bodyHitCount);
    assert.equal(hit.garroteEcho,level===5?25:undefined);
    assert.ok(!hit.tetraEcho);
    const {next}=await simulateTurn(r.setup,before,"downside",{secondsPerTurn:15,characters:{}},undefined,false);
    const echoes=next.events.filter(e=>e.id>=before.nextEventId&&e.kind==="pursuit");
    assert.equal(echoes.length,hit.bodyHitCount);
    assert.ok(echoes.every(e=>e.note.includes(level===5?"追撃25%":"20%")));
  }
});

test("Secret Gear: Garrote uses the newly earned Execution on a second action after a CA",()=>{
  for(const start of [0,4,9,10]){
    const r=trial("260301",["202601"],20,[{...jobMain("1040111900"),emblem:"魔獄"}]);
    r.step();
    r.state.party[0].charge=100;
    (r.state.actionState.weaponCasts??={readyOnTurn:{}}).execution=start;
    const stats=r.state.actionState.statBuffs??=[];
    stats.push({slot:0,frame:"highDouble",status:"6107",amount:1,expiresOnTurn:3});
    const baseline=r.step(undefined,{},true);
    const hit=baseline.events.find(e=>!e.actorPosition && e.kind==="normal");
    const level=Math.min(10,start+1);
    assert.equal(hit.garroteEcho,level*5);
    assert.equal(hit.pursuitHitCount,hit.bodyHitCount);
    assert.ok(hit.calculation.baseDamage.damageBeforeRandomAndCap>0);
    assert.equal(r.state.actionState.weaponCasts.execution,level);
  }
});

test("Secret Gear: Garrote emblems distinguish avoided hits, five stacks on use, and MC-only echoes",()=>{
  const testRun=(emblem)=>trial("260301",["202631"],20,[{...jobMain("1040111900"),emblem}]);
  const skill=command=>commandUse("ex2-tormentor:fixed:1",command);
  const r=testRun("英勇");
  r.step();
  assert.equal(r.state.actionState.weaponCasts.execution,1);
  assert.equal(enemyTurn(r).actionState.weaponCasts.execution,1);
  r.use(skill("drachenschild"));
  assert.equal(enemyTurn(r).actionState.weaponCasts.execution,3);
  const t=testRun("天聖");
  for(let i=1;i<=6;i++){
    t.use(skill("morale"));
    const a=resolveEnemyDebuffs(t.state.actionState,i,0);
    assert.equal(enemyAttackDown(a),Math.min(i*5,25));
    assert.equal(applySharedEnemyDebuffs({},a).enemyDefenseDownPercent,Math.min(i*5,25));
    t.step();
  }
  const m=testRun("魔獄");
  m.use(skill("morale"));
  const proc=m.step(commandUse("202631","smoke"),{},false,"upside");
  assert.equal(proc.endState.weaponCasts.gearSpent.smoke,1);
  const turn=m.step();
  assert.equal(turn.events.find(e=>e.kind==="normal"&&!e.actorPosition).garroteEcho,10);
  assert.ok(!turn.events.some(e=>e.actorPosition&&e.garroteEcho));
  assert.ok(!turn.endState.weaponDebuffs?.some(e=>e.kind.startsWith("garrote")));
});

function runCompanion(mechanicUnit, mechanicAction, tankChips = 0) {
  const r = trial("290201",[],20,[jobMain("1040502500")]);
  r.use("ex1-mechanic:fixed:1",{reactionSettings:{mechanicUnit,mechanicAction,tankChips}});
  return r;
}

test("Mechanic: power units use their own EN and attack only after a normal action",()=>{
  for(const [unit,energy,hits] of [["assault",2,1],["bomber",3,1],["tri",4,3],["charge",3,0]]){
    const r=runCompanion(unit,"burst");
    const arts="ex1-mechanic:fixed:2";
    r.use(arts);
    assert.equal(r.state.party[0].charge,100);
    const ca=r.step(undefined,{},true);
    assert.ok(!ca.events.some(e=>e.abilityId===unit));
    assert.equal(r.state.actionState.weaponCasts.companion.energy,7-energy);
    assert.equal(r.state.party[0].charge,unit==="charge"?20:0);
    r.state.actionState.weaponCasts.companion.energy=energy;
    const turn=r.step();
    assert.deepEqual(turn.events.filter(e=>e.abilityId===unit).map(e=>e.hitCount),hits?[hits]:[]);
    assert.equal(r.state.actionState.weaponCasts.companion.energy,0);
    r.state.actionState.weaponCasts.companion.energy=energy-1;
    assert.equal(r.step().mechanicUnit,undefined);
    assert.equal(r.state.actionState.weaponCasts.companion.energy,0);
  }
});

test("Mechanic: technical units stack after attacks and compatible parts enforce costs and cooldowns",()=>{
  const arts="ex1-mechanic:fixed:2";
  assert.throws(()=>runCompanion("heal","burst"),/フレーム/);
  const r=runCompanion("power","weak");
  r.use(arts);
  assert.ok(r.state.actionState.weaponDebuffs.some(d=>d.kind==="mechanicResistance"));
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn[arts],5);
  r.step(); r.step(); r.step();
  assert.equal(r.state.actionState.statBuffs.find(b=>b.frame==="mechanicPower").amount,30);
  r.state.actionState.weaponCasts.companion.energy=3;
  r.step();
  assert.throws(()=>r.use(arts),/EN3/);
  const q=runCompanion("quick","protect");
  q.use(arts);
  assert.equal(q.state.actionState.weaponCasts.companion.energy,6);
  q.step(); q.step();
  assert.equal(q.state.actionState.statBuffs.find(b=>b.frame==="mechanicTA").amount,10);
  const b=runCompanion("break","weak");
  for(let i=0;i<5;i++)b.step();
  assert.equal(b.state.actionState.weaponDebuffs.find(d=>d.kind==="mechanicDefense").count,5);
  assert.equal(runCompanion("guard","weak").step().endState.statBuffs.some(s=>s.frame==="mechanicGuard"),true);
});

test("Mechanic: support units heal, veil, clear, shield and check HP before drawing attacks",()=>{
  const arts="ex1-mechanic:fixed:2";
  const h=runCompanion("heal","aura");
  h.state.party[0].hp=100;
  h.use(arts);
  h.step();
  assert.equal(h.state.party[0].hp,1400);
  const c=runCompanion("clear","anti");
  c.use(arts);
  assert.ok(c.state.party.every(m=>m.veil));
  for(const m of c.state.party)m.debuffs=[{name:"A",expiresOnTurn:8},{name:"B",expiresOnTurn:8}];
  c.step();
  assert.ok(c.state.party.every(m=>m.debuffs.length===1));
  const s=runCompanion("shield","energy");
  s.step();
  assert.ok(s.state.party.every(m=>m.shield.amount===1000));
  for(const percent of [29,30]){
    const r=runCompanion("hate","aura");
    r.state.party[0].hp=r.state.party[0].maxHp*percent/100;
    assert.equal(!!r.step().endState.statBuffs?.some(b=>b.frame==="mechanicHate"),percent===30);
  }
});

test("Mechanic: Bomb spends all EN for one plain hit, locked action survives reload and FA order follows category",()=>{
  const r=runCompanion("charge","bomb",2);
  const save=serializeBattleSession(r.setup,r.state,[],{secondsPerTurn:15,characters:{}},"downside");
  Object.assign(r.state,restoreBattleSession(save,r.setup,createInitialBattleState(r.setup)).state);
  const before=r.state.enemy.hp;
  r.use("ex1-mechanic:fixed:2",{reactionSettings:{mechanicAction:"energy"}});
  assert.equal(before-r.state.enemy.hp,240000);
  assert.equal(r.state.actionState.weaponCasts.companion.energy,0);
  const order=key=>fullAutoOrder(r.state.party.slice(0,1),{...r.context,mechanicAction:key}).map(a=>a.index);
  assert.deepEqual(order("burst"),[0,1,2]);
  assert.deepEqual(order("weak"),[0,2,1]);
});

test("Mechanic: four chip slots check duplicates, frame, owner, upkeep and extra CA recharge",()=>{
  function pilot(mechanicUnit,mechanicChips) {
    const r=trial("290201",[],20,[jobMain("1040502500")]);
    r.use("ex1-mechanic:fixed:1",{reactionSettings:{mechanicUnit,mechanicChips}});
    return r;
  }
  assert.throws(()=>pilot("charge",["tank","tank","tank"]),/チップ/);
  assert.throws(()=>pilot("break",["power"]),/チップ/);
  const r=pilot("assault",["multi","power","power","attack"]);
  const state=r.state.actionState;
  assert.equal(applyStats(state,0,1).abilityBuffPercent,20);
  assert.equal(applyStats(state,0,1).normalBuffPercent,5);
  assert.equal(multiattackBuffs(state,0,1).ta,5);
  assert.equal(multiattackBuffs(state,1,1).ta,0);
  const s=pilot("heal",["tank","generator","eco","tough"]);
  const energy=()=>s.state.actionState.weaponCasts.companion.energy;
  assert.equal(energy(),11);
  s.step(); s.step(); s.step();
  assert.equal(energy(),5);
  s.step(undefined,{},false,"upside");
  assert.equal(energy(),5);
  s.state.party[0].charge=100;
  s.step(undefined,{},true,"upside");
  assert.equal(energy(),9);
});

test("Warlock trial: alternating Blast and Flap raise Lv, consecutive casts keep the same Lv and timer",()=>{
  const r=trial("130301",["852"]);
  r.context.deck.protagonist.masterLevel=30;
  const blast="class4-warlock:fixed:1";
  const bane=()=>r.state.actionState.weaponDebuffs.find(d=>d.kind==="aetherBane");
  r.use("852");
  const deadline=bane().expiresAt;
  r.use(blast);
  assert.equal(bane().count,2);
  for(let i=0;i<4;i++)r.step();
  r.use(blast);
  assert.equal(bane().count,2);
  assert.equal(bane().expiresAt,deadline);
  r.step();
  r.use("852");
  assert.equal(bane().count,3);
  assert.equal(bane().expiresAt,deadline);
  for(let i=0;i<3;i++)r.step();
  r.use(blast);
  assert.equal(bane().count,4);
  assert.equal(bane().expiresAt,deadline);
  const solo=trial("130301",["852"]);
  solo.use("852");
  for(let i=0;i<5;i++)solo.step();
  solo.use("852");
  const held=solo.state.actionState.weaponDebuffs.find(d=>d.kind==="aetherBane");
  assert.equal(held.count,1);
  assert.equal(held.expiresAt,180);
  assert.match(solo.state.enemy.debuffs.find(d=>d.name?.includes("フラップ")).name,/次.*ブラスト/);
});

function enemyAttackTrial(job="150301",abilities=["1520"]) {
  const r=trial(job,abilities);
  Object.assign(r.setup.request.enemy,{name:"ユーズド・木人",attack:1000});
  Object.assign(r.state.enemy,{name:"ユーズド・木人",attacks:true});
  function incoming(enemyDA=0,enemyTA=0,mode="downside",roll=.5,options={}) {
    const settings={secondsPerTurn:15,characters:{},reactionSettings:{target:"0",enemyDA,enemyTA,dodge:{"0":0}}};
    const req=buildBattleTurnRequest(r.setup,r.state,mode,settings,undefined,false);
    const g=calculateBattleTurn(req,()=>roll);
    return applyGeneratedTurn(r.state,g,[],{rollEnemyAttack:true,random:()=>roll,...options});
  }
  return {r,incoming,hits:(...args)=>incoming(...args).events.filter(e=>e.kind==="enemy-damage").length};
}

test("White Smoke trial: a party-wide special removes all images without blocking damage or consuming Veil", () => {
  const { r, incoming } = enemyAttackTrial("140301", ["716"]);
  r.use("716");
  r.state.actionState.enemyCt.current = 3;
  const images = state => state.actionState.statBuffs.filter(b => b.frame === "mirror");
  assert.deepEqual(images(r.state).map(b => b.status), Array(4).fill("1313"));
  images(r.state)[0].amount = 2;
  const after = incoming();
  assert.ok(after.party.every((member, i) => member.hp < r.state.party[i].hp && member.veil));
  assert.equal(images(after).length, 0);
  assert.equal(images(r.state).length, 4);
  assert.equal(after.actionState.weaponCasts.readyOnTurn["716"], 9);
  const saved = serializeBattleSession(r.setup, after, [], { secondsPerTurn: 15, characters: {} }, "downside");
  const restored = restoreBattleSession(saved, r.setup, createInitialBattleState(r.setup));
  assert.equal(images(restored.state).length, 0);
  assert.ok(restored.state.party.every(member => member.veil));
  assert.equal(restored.state.actionState.weaponCasts.readyOnTurn["716"], 9);
});

test("White Smoke trial: each member avoids their first Low Strike hit and takes the rest", () => {
  const { r } = enemyAttackTrial("140301", ["716"]);
  r.use("716");
  r.state.actionState.enemyCt.current = 3;
  const req = buildBattleTurnRequest(r.setup, r.state, "downside", { secondsPerTurn: 15, characters: {} }, undefined, false);
  const turn = calculateBattleTurn(req);
  const targets = [2, 1, 0, 1, 3, 0, 1, 2, 0, 1];
  Object.assign(turn.incomingAttack, {
    weighted: true, probabilities: r.state.party.map(({ slot }) => ({ slot, percent: 25 })),
  });
  const after = applyGeneratedTurn(r.state, turn, [], {
    rollEnemyAttack: true, fixedMode: "overdrive", random: () => (targets.shift() + .5) / 4,
  });
  const hits = after.events.filter(e => e.note?.includes("下段攻撃")).reverse();
  assert.deepEqual(hits.map(e => e.amount === 0), [true,true,true,false,true,false,false,false,false,false]);
  assert.equal(targets.length, 0);
  assert.ok(after.party.every(member => member.veil));
  assert.ok(!after.actionState.statBuffs.some(b => b.frame === "mirror"));
});

test("White Smoke trial: saves created before the image ID was recorded still display Mirror Image", async () => {
  const { statStatuses } = await import("../../../packages/battle/statBuffs.ts");
  const r = trial("140301", ["716"]);
  r.use("716");
  for (const row of r.state.actionState.statBuffs) if (row.frame === "mirror") row.status = "";
  const saved = serializeBattleSession(r.setup, r.state, [], { secondsPerTurn: 15, characters: {} }, "normal");
  const restored = restoreBattleSession(saved, r.setup, createInitialBattleState(r.setup));
  assert.ok(statStatuses(restored.state.actionState, 1, 1).some(b => b.status === "1313" && b.label.includes("幻影")));
});

test("White Smoke trial: single-target hits consume only the targeted member's images", () => {
  for (const special of [false, true]) {
    const { r, incoming } = enemyAttackTrial("140301", ["716"]);
    r.use("716");
    if (special) r.state.actionState.enemyCt.current = 3;
    const after = incoming(0, 100, "downside", .5, { fixedMode: "overdrive" });
    const hits = after.events.filter(e => e.kind === "enemy-damage");
    assert.equal(hits.length, special ? 9 : 2);
    assert.ok(hits.every(e => e.target === after.party[0].name));
    assert.deepEqual(after.actionState.statBuffs.filter(b => b.frame === "mirror").map(b => b.slot), [1, 2, 3]);
    assert.ok(after.party.every(member => member.veil));
    assert.equal(after.events.filter(e => e.note?.includes("幻影") && e.amount === 0).length, 1);
  }
});

test("Enemy multiattack: TA before DA, per-hit damage, hostile bounds and a single observed packet",()=>{
  const {r,hits,incoming}=enemyAttackTrial();
  assert.equal(hits(),1);
  assert.equal(hits(100),2);
  assert.equal(hits(100,100),3);
  assert.equal(hits(55,25,"normal",.3),2);
  assert.equal(hits(55,25,"normal",.1),3);
  assert.equal(hits(55,25,"normal",.9),1);
  assert.equal(hits(55,25,"upside"),1);
  assert.equal(hits(0,100,"downside",.5,{enemyAttack:{damage:5}}),1);
  const one=incoming(),three=incoming(0,100);
  assert.equal(r.state.party[0].hp-three.party[0].hp,3*(r.state.party[0].hp-one.party[0].hp));
  assert.equal(three.party[0].charge,3*one.party[0].charge-2*r.state.party[0].charge);
  assert.equal(three.actionState.enemyCt.current,one.actionState.enemyCt.current);
  r.state.party[0].hp=1;
  assert.equal(hits(100,100),1);
});

test("Enemy multiattack: Quick debuff, field expiration, cumulative effects, shock and glaciate",()=>{
  const {r,hits}=enemyAttackTrial();
  r.use("1520");
  assert.equal(hits(25,25),1);
  assert.equal(hits(26,25),2);
  assert.equal(hits(25,26),3);
  const effects=["leadDA","quickDA","impulseIII","impulseTriple","glaciate","shock","afMulti","yashioriTA"]
    .map(kind=>({kind,count:kind==="shock"?10:1}));
  assert.deepEqual(enemyMultiattackRates(effects,100,100),{da:23,ta:53});
  const field=enemyAttackTrial("280301",["201051"]);
  field.r.use("201051");
  assert.equal(field.hits(),3);
  assert.equal(field.hits(0,0,"normal",.31),2);
  field.r.state.actionState.weaponCasts.ballroomUntil=1;
  assert.equal(field.hits(),1);
});

test("Gunslinger and Soldier: immediate volleys include independent echoes and never advance enemy CT",()=>{
  for (const [job,id,volleys] of [["240201","ex1-gunslinger:fixed:1",1],["240301","ex2-soldier:fixed:1",1],["240301","200581",2]]) {
    const r=trial(job,job==="240201"?[]:["200581","7222"],20,[jobMain("1040502500")]);
    if(job==="240201")r.use("ex1-gunslinger:fixed:2");
    else r.use("7222");
    const s=r.state.actionState;
    (s.statBuffs??=[]).push({frame:"partyEcho",amount:20,slot:0,status:"1383",expiresOnTurn:4});
    const before=structuredClone(s.enemyCt);
    const shots=r.use(id).filter(e=>e.kind==="normal");
    assert.deepEqual(shots.map(e=>e.pursuitHitCount),Array(volleys).fill(3));
    assert.equal(r.state.actionState.protagonistHitCount,volleys*6);
    assert.deepEqual(r.state.actionState.enemyCt,before);
    assert.equal(r.state.turn,1);
    assert.equal(r.state.actionState.weaponCasts.ammo.left,6-volleys*3);
    assert.ok(shots.every(e=>e.calculation.abilityPursuitDamage.effectivePursuitPercentage===20));
  }
});

test("Origin supports: reject unavailable levels in saved sessions and turn requests", () => {
  for (const [job,weapon] of [["190501","1040217400"],["100501","1040016100"]]) {
    for (const level of [19,20]) {
      const r = trial(job,[],level,[jobMain(weapon)]);
      r.step();
      if (job === "190501") r.state.actionState.mythicalLancerLevel = 5;
      else r.state.actionState.fighterOrigin.toughness = 2;
      const save = serializeBattleSession(r.setup,r.state,[],{secondsPerTurn:15,characters:{}},"downside");
      const restore = () => restoreBattleSession(save,r.setup,createInitialBattleState(r.setup));
      if (level < 20) {
        assert.throws(restore,/神伝の槍手|タフネス/);
        assert.throws(() => r.step(),/神伝の槍手|タフネス/);
      } else {
        assert.doesNotThrow(restore);
        assert.doesNotThrow(() => r.step());
      }
    }
  }
});

test("Fighter Origin: Weapon Burst IV grants an extra spirit level only at job level 50", () => {
  for (const level of [1,39,40,49,50]) {
    const r = trial("100501",[],level,[jobMain("1040016100")]);
    const action = {kind:"fighter-ability",ability:"weapon-burst"};
    const cast = r.step(action);
    assert.equal(cast.events[0].name,level === 50 ? "ウェポンバーストIV＋" : "ウェポンバーストIV");
    assert.equal(r.state.party[0].charge,100);
    assert.equal(cast.endState.fighterOrigin.level,Number(level === 50));
    const save = serializeBattleSession(r.setup,r.state,[],{secondsPerTurn:15,characters:{}},"downside");
    Object.assign(r.state,restoreBattleSession(save,r.setup,createInitialBattleState(r.setup)).state);
    assert.throws(() => r.step(action),/再使用待ち/);
    for (let turn=1;turn<=5;turn++) {
      assert.equal(applyStats(r.state.actionState,0,turn)?.jobDefenseIgnorePercent,turn <= 3 ? 10 : undefined);
      r.step(undefined,{},turn===1);
    }
    assert.equal(r.state.actionState.fighterOrigin.level,level===50 ? 2 : 1);
    const second = r.step(action).endState.fighterOrigin;
    assert.equal(second.abilities.weaponBurstLevel,level===50 ? 2 : 1);
    assert.equal(second.level,level===50 ? 3 : 1);
    if (level < 50) {
      assert.throws(() => r.step({kind:"fighter-ability",ability:"unlimited-boost"}),/Lv50|装備/);
      r.state.actionState.fighterOrigin.abilities.endless = true;
      assert.throws(() => r.step(),/Lv50/);
    }
  }
});

test("Lancer Origin: starter weapon from Lv1, Mythical Arms from Lv20, both weapons at Lv40",()=>{
  for(const level of [1,19,20,39,40]){
    for(const spear of [false,true]){
      const r=trial("190501",[],level,[jobMain(spear?"1040204000":"1040315100")]);
      const t=r.step();
      const hero=t.events.find(e=>e.kind==="normal"&&!e.actorPosition);
      assert.equal(hero.splitCount,spear||level>=40?2:1);
      const armed=level>=20;
      assert.equal(t.events.filter(e=>e.abilityId==="mythical-arms").length,Number(armed));
      const rates=hero.calculation.multiattackRates.contributions.find(c=>c.sourceName.includes("神伝の槍手"));
      assert.equal(rates?.tripleAttackRatePercent??0,armed?20:0);
      assert.equal(rates?.doubleAttackRatePercent??0,armed?20:0);
      if(!armed){
        r.state.actionState.protagonistHitCount=39;
        assert.equal(r.step().endState.mythicalLancerLevel,0);
      }
    }
  }
});

test("Lancer Origin: crossing 40 hits updates defense before enemy action, reserves both effects until an eligible cast",()=>{
  const r=trial("190501",["204081"],50,Array.from({length:4},(_,i)=>jobMain(i?"1040315100":"1040217400",i+1)));
  r.step();
  const state=r.state.actionState;
  state.protagonistHitCount=39;
  const t=r.step();
  const mc=t.events.find(e=>e.kind==="normal"&&!e.actorPosition);
  assert.equal(mc.calculation.protagonistNormalAttackSupport.mythicalLancerLevel,4);
  assert.equal(mc.attackCount,3);
  assert.equal(t.endState.mythicalLancerLevel,5);
  assert.equal(t.protagonistCalculation.incomingDamage.baseDefensePercent,mc.calculation.incomingDamage.baseDefensePercent+10);
  const bound=()=>r.state.actionState.statBuffs?.filter(b=>b.frame.startsWith("boundless"))??[];
  assert.equal(bound().length,0);
  r.use("origin1-lancer-origin:fixed:1");
  r.use("204081");
  assert.equal(bound().length,8);
  assert.equal(r.state.actionState.weaponCasts.mythicalArmsSpent,true);
  assert.equal(r.step().events.find(e=>e.kind==="normal"&&!e.actorPosition).attackCount,3);
  assert.equal(bound().length,0);
});

test("Lancer Origin: Lv5 empowers a pre-upgrade Lead Drive once, including when a manual skill hits 40",()=>{
  for(const n of [4,5]){
    const r=trial("190501",["204061"],39,Array.from({length:n},(_,i)=>jobMain(i?"1040315100":"1040217400",i+1)));
    if(n===4){
      r.step();
      r.state.actionState.protagonistHitCount=39;
      r.use("204061");
    }
    r.use("origin1-lancer-origin:fixed:1");
    const s=r.state.actionState;
    assert.equal(s.mythicalLancerLevel,5);
    assert.equal(s.weaponCasts.mythicalArmsSpent,true);
    assert.ok(s.weaponDebuffs.some(b=>b.kind==="leadDA"));
    assert.ok(s.statBuffs.some(b=>b.frame==="leadEcho"));
  }
});

test("Paladin: one use of Undying, per-hit cap after barrier, plain unaffected and allies excluded",()=>{
  const r=trial("110401");
  const hit=(damage,plain=false,target="0")=>enemyTurn(r,{reactionSettings:{target}},damage,plain);
  Object.assign(r.state.party[0],{hp:30000,maxHp:30000,shield:{amount:2000,expiresOnTurn:4}});
  const first=hit(30000);
  assert.equal(first.party[0].hp,20000);
  assert.equal(first.party[0].shield.amount,0);
  assert.equal(first.actionState.weaponCasts.paladin,true);
  delete r.state.party[0].shield;
  assert.equal(hit(12000,true).party[0].hp,18000);
  Object.assign(r.state.party[1],{hp:30000,maxHp:30000});
  assert.equal(hit(12000,false,"1").party[1].hp,18000);
  r.state.party[0].hp=1;
  Object.assign(r.state,hit(1));
  assert.equal(r.state.party[0].hp,1);
  assert.equal(r.state.actionState.weaponCasts.paladin,false);
  assert.equal(hit(1).party[0].hp,0);
});

test("Paladin: Shield count is saved, capped at 10 for DA, 20 for ATK and TA, never transfers to allies",()=>{
  const check=(count,id="110401")=>{
    const r=trial(id,[],20,[],deck=>{deck.protagonist.shieldCount=count;});
    const req={schemaVersion:1,deckConfig:r.context.deck};
    const saved=createCalculatorFormation(req);
    assert.equal(mergeCalculatorFormation(req,saved).deckConfig.protagonist.shieldCount,count);
    const events=r.step().events;
    const result=slot=>events.find(e=>e.kind==="normal"&&e.actorPosition===slot).calculation;
    const mc=result(0),ally=result(1);
    const rates=mc.multiattackRates.contributions.find(c=>c.sourceName.startsWith("盾の守護"));
    return [rates?.doubleAttackRatePercent??0,rates?.tripleAttackRatePercent??0,
      mc.baseDamage.attackBeforeDefense,ally.baseDamage.attackBeforeDefense];
  };
  const [,,base,ally]=check(0);
  for(const n of [1,10,11,20,24]){
    const [da,ta,attack,other]=check(n);
    assert.deepEqual([da,ta],[Math.min(100,n*10),Math.min(100,n*5)]);
    assert.equal(attack,Math.round(base*(1+Math.min(20,n)*.05)));
    assert.equal(other,ally);
  }
  assert.deepEqual(check(20,"110301"),check(0,"110301"));
});

test("Yamato: Fated Chain without optional skills grants two stacks, +10% attack each, cap eight",()=>{
  const r=trial("460301");
  r.step();
  const s=()=>r.state.actionState;
  assert.equal(s().weaponCasts.fatalGauge,0);
  for(const expected of [2,4,6,8,8]){
    s().weaponCasts.fatalGauge=100;
    r.use({kind:"fated-chain"});
    assert.equal(s().weaponCasts.yashiori,expected);
    assert.equal(applyStats(s(),0,2).perpetuityBuffPercent,expected*10);
    assert.equal(applyStats(s(),1,2)?.perpetuityBuffPercent,undefined);
  }
  assert.equal(r.step().events.find(e=>e.kind==="normal"&&!e.actorPosition).calculation.baseDamage.attackBeforeDefense,18000);
});

test("Yamato: reduced hit omen counts positive packets, cancels once, prevents enemy action and resets each turn",()=>{
  const r=trial("460301",["203181","203191"]);
  const settings={reactionSettings:{omenRequirement:3,omenGoal:"hits",target:"0"}};
  r.state.enemy.attacks=true;
  const cast=(id,damage)=>r.step(id,settings,false,"downside",undefined,damage);
  const s=()=>r.state.actionState.weaponCasts;
  cast("class4-yamato:fixed:1",true);
  assert.deepEqual([s().omen.required,s().omen.progress,s().yashiori],[2,1,1]);
  cast("203191",true);
  assert.equal(s().yashiori,3);
  assert.equal(s().interruptedTurn,1);
  assert.throws(()=>cast("203181",false),/予兆/);
  const before=r.state.party[0].hp;
  Object.assign(r.state,enemyTurn(r,settings,500));
  assert.equal(r.state.party[0].hp,before);
  assert.equal(s().yashiori,3);
  assert.equal(s().omen,undefined);
  cast("203181",false);
  assert.equal(s().omen.progress,0);
  assert.equal(enemyTurn(r,settings,500).party[0].hp,before-500);
});

test("Yamato: each ability counts once, even with no damage, while summons and FC do not count", () => {
  const r = trial("460301", ["202131"], 20, [jobMain("1040908800")], deck => {
    deck.protagonist.masterLevel = 30;
    deck.summons = [{ position: "main", slot: 1, summonId: "2040425000", level: 150, uncapLevel: 4 }];
  });
  const settings = { reactionSettings: { omenGoal: "abilities", omenRequirement: 12 } };
  const casts = () => r.state.actionState.weaponCasts;
  r.use("class4-yamato:fixed:1", settings);
  assert.deepEqual(casts().omen, { goal: "abilities", original: 12, required: 8, progress: 1 });
  r.use("202131", settings);
  r.use({ kind: "wind-ability", characterSlot: 1, abilityId: "222311" }, settings);
  assert.equal(casts().omen.progress, 3);
  casts().fatalGauge = 100;
  r.use({ kind: "fated-chain" }, settings);
  r.use({ kind: "summon", slot: "deck:main:1" }, settings);
  assert.equal(casts().omen.progress, 3);
  assert.equal(casts().interruptedTurn, undefined);
});

test("Yamato: CA and TA omens count individual actions, including CA reactivation, never component hits", () => {
  for (const goal of ["chargeAttacks", "tripleAttacks"]) {
    for (const enough of [true, false]) {
      const r = trial("460301", [], 20, [jobMain("1040908800")], deck => {
        deck.protagonist.masterLevel = 30;
        deck.summons = [{ position: "main", slot: 1, summonId: "2040425000", level: 150, uncapLevel: 4 }];
      });
      const ca = goal === "chargeAttacks";
      const settings = { reactionSettings: { omenGoal: goal, omenRequirement: enough ? 5 : 6 } };
      r.step("class4-yamato:fixed:1", settings, false, "downside", undefined, true);
      const casts = () => r.state.actionState.weaponCasts;
      assert.equal(casts().omen.required, enough ? 3 : 4);
      assert.equal(casts().omen.progress, 0);
      if (ca) {
        r.use({ kind: "summon", slot: "deck:main:1" }, settings);
        r.state.party[1].charge = 100;
      } else {
        r.state.party[3].hp = 0;
      }
      const turn = r.step(undefined, settings, ca, "upside");
      assert.equal(ca ? turn.chargeAttackActions : turn.tripleAttackActions, 3);
      assert.equal(casts().interruptedTurn, enough ? 1 : undefined);
      assert.equal(casts().yashiori, enough ? 3 : 1);
      assert.equal(casts().omen, undefined);
    }
  }
});

test("Yamato: Fated Chain can also cancel a damage omen, only real damage advances it",()=>{
  const r=trial("460301",["202131"]);
  const opts={reactionSettings:{omenRequirement:1500000,omenGoal:"damage"}};
  r.use("202131",opts);
  const s=()=>r.state.actionState.weaponCasts;
  assert.equal(s().omen.progress,0);
  s().fatalGauge=100;
  r.use({kind:"fated-chain"},opts);
  assert.equal(s().yashiori,4);
  assert.equal(s().interruptedTurn,1);
});

test("Yamato: only an executed stance or incanted special triggers guidance, canceled omens never proc",()=>{
  const create=(type,cancel=false)=>{
    const r=trial("460301",["202131"],20,[jobMain("1040908800")]);
    r.context.deck.protagonist.elementCode="1";
    r.setup.request.enemy.name="ユーズド・木人";
    r.state.enemy.attacks=true;
    const settings={reactionSettings:{target:"0",omenType:type,omenRequirement:1,omenGoal:"hits"}};
    r.use("202131",settings);
    const s=r.state.actionState;
    s.enemyCt.current=s.enemyCt.max;
    s.weaponCasts.fatalGauge=85;
    if(cancel)s.weaponCasts.interruptedTurn=r.state.turn;
    Object.assign(r.state,enemyTurn(r,settings,100));
    return r;
  };
  for(const type of ["incanted","stance",undefined]){
    const r=create(type);
    const s=r.state.actionState.weaponCasts;
    assert.equal(s.fatalGauge,type==="incanted"?100:85);
    assert.equal(!!s.guidance,type==="stance");
    if(type==="stance"){
      const act=()=>r.step().events.find(e=>e.kind==="normal"&&!e.actorPosition).calculation;
      const first=act(),second=act();
      assert.ok(first.baseDamage.attackBeforeDefense>second.baseDamage.attackBeforeDefense);
      assert.equal(r.state.actionState.weaponCasts.guidance,undefined);
    }
    const interrupted=create(type,true).state.actionState.weaponCasts;
    assert.equal(interrupted.fatalGauge,85);
    assert.equal(interrupted.guidance,undefined);
  }
});

test("Warlock trial: one Flap icon counts once for Bounce at Lv1 and Lv3",()=>{
  const run=trial("130301",["852","2081"]);
  run.context.deck.protagonist.masterLevel=30;
  const blast="class4-warlock:fixed:1";
  const bounce=()=>run.use("2081").find(e=>e.kind==="manual-ability").damage.trace.intrinsicMultiplier;
  run.use("852");
  const initial=bounce();
  assert.equal(initial,3.2);
  run.use(blast);
  for(let i=0;i<5;i++)run.step();
  run.use("852");
  run.step();
  assert.equal(run.state.actionState.weaponDebuffs.find(d=>d.kind==="aetherBane").count,3);
  assert.equal(bounce(),initial);
});

test("V2 Guard: skips only chosen allies, reduces elemental hits, leaves plain damage intact",()=>{
  for(const plain of [true,false]){
    const run=trial("130301",[],20,[jobMain("1040108200")]);
    run.state.party[0].charge=100;
    const settings={reactionSettings:{guardSlots:[0,2],target:"0"}};
    const after=enemyTurn(run,settings,1000,plain);
    assert.equal(run.state.party[0].hp-after.party[0].hp,plain?1000:100);
    const result=run.step(undefined,settings,true);
    const attackers=result.events.filter(e=>["normal","charge-attack"].includes(e.kind)).map(e=>e.actorPosition);
    assert.deepEqual([...new Set(attackers)],[1,3]);
    assert.equal(run.state.party[0].charge,100);
    assert.ok(run.step(undefined,{},true).events.some(e=>e.kind==="charge-attack"&&e.actorPosition===0));
  }
});

test("Shieldsworn: Guard triggers Defender and only ML20 protects MC buffs from dispel",()=>{
  for (const [masterLevel,slot,protect] of [[19,0,false],[20,0,true],[20,1,false]]){
    const r=trial("470301");
    r.context.deck.protagonist.masterLevel=masterLevel;
    r.state.party[0].hp-=2000;
    const req=buildBattleTurnRequest(r.setup,r.state,"downside",{secondsPerTurn:15,characters:{},reactionSettings:{guardSlots:[slot]}},undefined,false);
    const result=calculateBattleTurn(req);
    const after=applyGeneratedTurn(r.state,result,[],{artifactConditions:{dispel:1}});
    assert.equal(after.party[0].hp-r.state.party[0].hp,slot===0?1500:0);
    assert.equal(after.events.some(e=>e.note?.includes("シールドコマンダー")),protect);
    assert.equal(after.actionState.weaponCasts?.defenderTurn,slot===0?2:undefined);
  }
});

test("Shieldsworn: Shield of Valor prevents Guard even for a stale selected slot",()=>{
  const r=trial("470301");
  r.context.deck.protagonist.masterLevel=30;
  r.use("class4-shieldsworn:fixed:1");
  const after=enemyTurn(r,{reactionSettings:{guardSlots:[0]}},2000);
  assert.equal(after.party[0].hp,r.state.party[0].hp-2000+1500);
  assert.ok(!after.events.some(e=>e.note?.includes("ガード・攻撃行動なし")));
});

test("Bounty I-IV: each attempt uses the new level, its own resistance and only Bounty bonuses",()=>{
  for (const [job,id,p] of [["140001","class1-thief:fixed:2",60],["140101","class2-raider:fixed:2",75],["140201","class3-hawkeye:fixed:2",90],["100301","6002",75]]){
    const r=trial(job,id==="6002"?[id]:[]);
    r.state.enemy.bounty=2;
    const g=r.step(id,{debuffSettings:{enemyResistance:100}},false,"normal",()=>.8);
    const attempt=g.events.find(e=>e.effect==="bounty");
    assert.ok(attempt.name.includes("（"+p+"%"),attempt.name);
    assert.equal(attempt.value,p>80?1:0);
  }
  const r=trial("100301",["6002"]);
  const rolls=[.99,.50,.6];
  r.state.enemy.bounty=2;
  const result=r.step("6002",{},false,"normal",()=>rolls.shift()??.99);
  assert.match(result.events.find(e=>e.effect==="bounty").name,/75%失敗、75%成功、45.05%失敗/);
  assert.equal(r.state.enemy.bounty,3);
  const down=trial("100301",["6002"]);
  down.use("6002");
  assert.equal(down.state.enemy.bounty,2);
  const immune=trial("140201");
  immune.step("class3-hawkeye:fixed:2",{reactionSettings:{bountyResistance:100}},false,"upside");
  assert.equal(immune.state.enemy.bounty??0,0);
});

test("Bounty IV: damage uses post-cast level and ML bonus raises accuracy",()=>{
  for(const [ml,rate] of [[0,23.4],[30,28]]){
    const r=trial("140301",["6009"]);
    r.context.deck.protagonist.masterLevel=ml;
    r.state.enemy.bounty=6;
    const cast=r.step("6009",{},false,"normal",()=>.25);
    const attempt=cast.events.find(e=>e.effect==="bounty");
    assert.ok(attempt.name.includes("（"+rate+"%"),attempt.name);
    assert.equal(attempt.value,ml===30?1:0);
    assert.equal(cast.events.find(e=>e.kind==="manual-ability").damage.trace.intrinsicMultiplier,ml===30?4:3.5);
  }
});

test("Row I-IV passives: Assault Step, Berserker, Tiger, spear and Cantabile only affect their owners",()=>{
  for(const [id,value] of [["100001",2],["100101",2],["100201",2],["100301",5]]){
    const mc=trial(id).step().events.find(e=>e.kind==="normal"&&!e.actorPosition);
    const source=mc.calculation.multiattackRates.contributions.find(c=>["アサルトステップ","闘争本能"].includes(c.sourceName));
    assert.equal(source.doubleAttackRatePercent,value);
  }
  const deck=id=>({protagonist:{job:{masterId:id},hp:10000,elementCode:"4"},weapons:[]});
  assert.equal(calculateProtagonistHp(deck("100301")).hp,11000);
  for(const id of ["160001","160101","160201","160301"])assert.equal(applyWeaponMastery(deck(id),{normalBuffPercent:3}).normalBuffPercent,8);
  for(const id of ["190001","190101","190201"]){
    const d=deck(id);
    d.weapons=[{position:"grid",weaponKindCode:"3"}];
    assert.equal(applyWeaponMastery(d),undefined);
    d.weapons[0].position="main";
    assert.equal(applyWeaponMastery(d).normalBuffPercent,5);
  }
  const r=trial("180201");
  r.state.enemy.attacks=true;
  assert.equal(r.step().incomingAttack.overdriveReductionPercent,15);
});

test("Dual Blades: same-element sword or katana in slot 2 only, third TA hit before attenuation",()=>{
  for(const [job,attack,defense] of [["300201",10,20],["300301",20,10]]){
    const d={protagonist:{job:{masterId:job},elementCode:"1"},weapons:[]};
    for(const [kind,slot,element,paired] of [["10",2,"1",true],["1",2,"1",true],["1",3,"1",false],["1",2,"4",false],["2",2,"1",false]]){
      d.weapons=[{position:"grid",slot,elementCode:element,weaponKindCode:kind}];
      const m=applyWeaponMastery(d);
      assert.equal(m?.normalBuffPercent,paired?attack:undefined);
      assert.equal(m?.defenseBuffPercent,paired?defense:undefined);
    }
    const r=trial(job,[],20,[jobMain("1040016100"),jobMain("1040908800",2)],d=>d.protagonist.elementCode="1");
    const g=r.step(undefined,{},false,"upside");
    const mc=g.events.find(e=>e.kind==="normal"&&!e.actorPosition);
    assert.deepEqual(mc.swings.map(s=>s.thirdHitPercent),[undefined,undefined,20]);
    assert.equal(mc.calculation.multiattackRates.contributions.find(c=>["二刀流","デュアルブレード"].includes(c.sourceName)).doubleAttackRatePercent,20);
    assert.ok(!g.events.find(e=>e.kind==="normal"&&e.actorPosition===1).swings?.some(s=>s.thirdHitPercent));
    const profile={...mc.calculation,thirdHitPercent:20};
    assert.equal(bodyDamageForMultiplier(profile,1,0),bodyDamageForMultiplier(mc.calculation,1.2,0));
  }
});

test("Great Shield: one provisional 15% roll covers every hit of a TA, separate from Spartan overrides",()=>{
  for(const job of ["110001","110101","110201"]) {
    const {r}=enemyAttackTrial(job,[]);
    for (const [greatShieldChance,roll,expected] of [[undefined,.1499,true],[undefined,.15,false],[0,0,false],[100,1,true]]) {
      const req=buildBattleTurnRequest(r.setup,r.state,"normal",{secondsPerTurn:15,characters:{},
        reactionSettings:{target:"0",enemyTA:100,dodge:{"0":0},greatShieldChance,undauntableChance:expected?0:100}},undefined,false);
      const generated=calculateBattleTurn(req,()=>.5);
      let draws=0;
      const next=applyGeneratedTurn(r.state,generated,[],{rollEnemyAttack:true,random:()=>{draws++;return roll;}});
      const hits=next.events.filter(e=>e.kind==="enemy-damage");
      assert.equal(hits.length,3);
      assert.ok(hits.every(e=>e.note.includes("大盾50%カット")===expected&&!e.note.includes("窮地への抗拒")),job);
      assert.equal(draws,greatShieldChance===undefined ? 4 : 3);
      assert.equal(generated.warnings.some(w=>w.includes("大盾の発動率")),greatShieldChance===undefined);
    }
  }
});

test("Great Shield: elemental cut combines with Phalanx and Aegis, no plain or other job proc",()=>{
  for (const [job,slug] of [["110001","class1-knight"],["110101","class2-fortress"],["110201","class3-holy-saber"]]){
    const settings={reactionSettings:{target:"0",greatShieldChance:100}};
    const r=trial(job);
    const initial=r.state.party[0].hp;
    assert.equal(enemyTurn(r,settings).party[0].hp,initial-50);
    assert.equal(enemyTurn(r,settings,100,true).party[0].hp,initial-100);
    assert.equal(enemyTurn(r,{reactionSettings:{target:"0"}}).party[0].hp,initial-100);
    if(job==="110201")r.use(slug+":fixed:3");
    else r.use(slug+":fixed:1");
    assert.equal(enemyTurn(r,settings).party[0].hp,initial);
  }
  const s=trial("110301");
  assert.equal(enemyTurn(s,{reactionSettings:{target:"0",greatShieldChance:100}}).party[0].hp,s.state.party[0].hp-100);
});

test("Masquerade: 29 vs 30 hits across actions, independent of Martial, stacks to 30% for living members",()=>{
  const r=trial("280301");
  const advance=(n)=>{
    const old=r.state;
    const t=r.step();
    const packets=Array.from({length:n},()=>({actorPosition:0,kind:"damage",damage:1}));
    Object.assign(r.state,applyGeneratedTurn(old,t,packets));
  };
  advance(29);
  assert.ok(!r.state.actionState.statBuffs?.some(b=>b.frame==="masquerade"));
  for(let i=1;i<=6;i++){
    if(i===1)r.state.actionState.weaponCasts.danceHits=1;
    advance(i===1?29:30);
    const expected=Math.min(i*6,30);
    assert.equal(r.state.actionState.weaponCasts.danceHits,0);
    for(const m of r.state.party){
      const buffs=applyStats(r.state.actionState,m.slot,r.state.turn);
      assert.equal(buffs.stackedBuffPercent,expected);
      assert.equal(buffs.defenseBuffPercent,expected);
    }
    assert.ok(!r.state.actionState.statBuffs.some(b=>b.frame==="danceSharp"));
  }
});

test("Gun jobs: Long Range critical needs advantage, Soldier starts at zero and caps after ten turns",()=>{
  const gun=(job,element)=>{
    const r=trial(job,[],20,[jobMain("1040502500")],d=>d.protagonist.elementCode="1");
    r.setup.request.enemy.elementCode=element;
    return r;
  };
  const mc=t=>t.events.find(e=>e.kind==="normal"&&e.actorPosition===0).calculation;
  for(const [element,expected] of [["4",30],["3",0]]){
    const t=gun("240201",element).step(undefined,{},false,"upside");
    assert.equal(mc(t).protagonistNormalAttackSupport.criticalDamageBonusPercent,expected);
  }
  const soldier=gun("240301","4");
  soldier.state.enemy.attacks=true;
  const first=soldier.step();
  const sling=gun("240201","4").step();
  assert.equal(mc(first).bodyDamageAttenuation.damageCapUpPercent-mc(sling).bodyDamageAttenuation.damageCapUpPercent,10);
  assert.equal(mc(first).incomingDamage.defensePercent-mc(sling).incomingDamage.defensePercent,20);
  const deck={protagonist:{job:{masterId:"240301"}}};
  for(let i=1;i<=11;i++){
    assert.equal(applyWeaponMastery(deck,{},i+1).normalBuffPercent,Math.min(30,i*3));
    assert.equal(soldier.step().incomingAttack.protagonistDodge-first.incomingAttack.protagonistDodge,Math.min(15,i*1.5));
  }
});

test("Rising Force: New Wave gives harp specialists 20 defense, not the other front members",()=>{
  const r=trial("270301",[],20,[jobMain("1040814500")]);
  r.state.enemy.attacks=true;
  const mc=r.step().events.find(e=>e.kind==="normal"&&e.actorPosition===0);
  assert.ok(mc.calculation.incomingDamage.defensePercent>=20);
  const member=trial("270301",[],20,[jobMain("1040814500")],d=>d.characters[0].characterId="3040038000");
  member.state.enemy.attacks=true;
  const t=member.step(undefined,{reactionSettings:{target:"1",passiveAllies:true}});
  assert.ok(t.incomingAttack.incomingDamage.defensePercent>=20);
  const other=member.step(undefined,{reactionSettings:{target:"2",passiveAllies:true}});
  assert.ok(other.incomingAttack.incomingDamage.defensePercent<20);
});

test("Blade energy: Ushumgal counters one normal hit and Tanzanite grants a mirror after damage",()=>{
  const simulate=(blade,energy,toggle=false,job="230301")=>{
    const r=trial(job,toggle?["200041"]:[],20,[jobMain(blade)],d=>d.protagonist.elementCode="1");
    r.use(job==="230301"?"ex2-the-glory:fixed:1":"ex1-sword-saint:fixed:1");
    if(toggle) r.use("200041");
    r.state.actionState.weaponCasts.bladeEnergy=energy;
    r.state.enemy.attacks=true;
    r.setup.request.enemy.attack=1000;
    const settings={secondsPerTurn:15,characters:{},reactionSettings:{target:"0",enemyTA:100,dodge:{"0":0}}};
    const turn=calculateBattleTurn(buildBattleTurnRequest(r.setup,r.state,"downside",settings,undefined,false));
    const next=applyGeneratedTurn(r.state,turn,[],{rollEnemyAttack:true,random:()=>.5});
    return {
      energy:next.actionState.weaponCasts.bladeEnergy,
      hits:next.events.filter(e=>e.kind==="enemy-damage"&&e.amount>0).length,
      counters:next.events.filter(e=>e.kind==="damage"&&e.note.includes("ウシュムガル・回避カウンター ×3")).length,
      mirror:next.actionState.statBuffs?.some(b=>b.frame==="mirror")??false
    };
  };
  const sword="1040016100", katana="1040908800";
  for(const job of ["230201","230301"]){
    assert.deepEqual(simulate(sword,15,false,job),{energy:10,hits:2,counters:1,mirror:false});
    assert.deepEqual(simulate(katana,7,false,job),{energy:0,hits:2,counters:0,mirror:true});
    assert.deepEqual(simulate(katana,4,false,job),{energy:0,hits:2,counters:0,mirror:false});
  }
  for(const id of [sword,katana]){
    assert.deepEqual(simulate(id,15,true),{energy:14,hits:3,counters:0,mirror:false});
    assert.deepEqual(simulate(id,3),{energy:2,hits:3,counters:0,mirror:false});
  }
});

test("Blade energy: recalculating a Claw multiattack does not charge the first action twice",()=>{
  for(const [job,skill] of [["230201","ex1-sword-saint:fixed:1"],["230301","ex2-the-glory:fixed:1"]]){
    const second = energy => {
      const r=trial(job,[],20,[jobMain("1040004200"),{...jobMain("1040612500",2),level:200,uncapLevel:5,skillLevel:20}],d=>{
        d.protagonist.elementCode="6";
        d.characters=[];
      });
      r.use(skill);
      r.state.actionState.weaponCasts.bladeEnergy=energy;
      (r.state.actionState.statBuffs??=[]).push({slot:0,frame:"highDouble",amount:1,status:"6107",expiresOnTurn:2});
      const attacks=r.step(undefined,{},false,"upside").events.filter(e=>e.kind==="normal");
      assert.equal(attacks.length,2);
      assert.ok(attacks[1].attackCount>=2);
      assert.equal(attacks[1].calculation.normalAttackSkillFrames.damageCap.effectivePercent,10);
      assert.equal(r.state.actionState.weaponCasts.bladeEnergy,Math.max(0,energy-2));
      return attacks[1].calculation.baseDamage.damageBeforeRandomAndCap;
    };
    const last=second(2);
    assert.equal(last,second(3));
    assert.ok(last>second(1));
  }
});

test("Blade energy: attack and DA use pre-hit energy, targeting and block use the remainder",()=>{
  for (const [job,key] of [["230201","ex1-sword-saint:fixed:1"],["230301","ex2-the-glory:fixed:1"]]){
    const glory=job==="230301";
    const simulate=n=>{
      const r=trial(job,[],20,[jobMain("1040908800")],d=>d.protagonist.elementCode="1");
      r.use(key);
      r.state.actionState.weaponCasts.bladeEnergy=n;
      const da=i=>multiattackBuffs(r.state.actionState,0,1,i,0,false,job).da;
      assert.equal(da(1)-da(2),glory&&n===1?10:0);
      r.state.enemy.attacks=true;
      const g=calculateBattleTurn(buildBattleTurnRequest(r.setup,r.state,"upside",{secondsPerTurn:15,characters:{},reactionSettings:{target:"0",dodge:{0:0}}},undefined,false));
      const mc=g.events.find(e=>e.kind==="normal"&&!e.actorPosition).calculation;
      const after=applyGeneratedTurn(r.state,g,[],{enemyAttack:{damage:1000}});
      assert.equal(r.state.party[0].hp-after.party[0].hp,glory&&n>1?800:1000);
      assert.equal(g.incomingAttack.probabilities[0].percent,n>1?40:25);
      return {mc,def:(g.protagonistCalculation??mc).incomingDamage.defensePercent};
    };
    const off=simulate(0),last=simulate(1),on=simulate(2);
    assert.equal(last.def,off.def);
    assert.equal(on.def,off.def-(glory?0:10));
    assert.equal(last.mc.incomingDamage.defensePercent,on.def);
  }
});

test("Viking support: at least two swings, each split in two, 30k on normals only",()=>{
  const r=trial("100401");
  const normals=r.step().events.filter(e=>e.kind==="normal");
  assert.equal(normals[0].attackCount,2);
  assert.equal(normals[0].calculation.protagonistNormalAttackSupport.randomTargetHitCount,2);
  assert.equal(normals[0].calculation.battleDamageEffects.normalAttackSupplementalDamageSources.support,30000);
  assert.equal(normals[0].calculation.protagonistNormalAttackSupport.supplementalDamage,0);
  assert.equal(normals[1].calculation.battleDamageEffects.normalAttackSupplementalDamageSources.support,0);
});

test("Manadiver support: both skill bonuses affect allies and MC, never charge attacks",()=>{
  const r=trial("130401",[],20,[jobMain("1040416800")]);
  for (const id of ["class5-manadiver:fixed:1",{kind:"wind-ability",characterSlot:1,abilityId:"222311"}]){
    const t=r.use(id).find(e=>e.kind==="manual-ability").damage.trace;
    assert.equal(t.damageContributions.manadiver,20);
    assert.equal(t.capContributions.manadiver,20);
  }
  r.state.party[0].charge=100;
  const ca=r.step(undefined,{},true).events.find(e=>e.kind==="charge-attack").damage.trace;
  assert.equal(ca.damageContributions.manadiver,undefined);
  assert.equal(ca.capContributions.manadiver,undefined);
});

test("King support: gun and dagger pair, Bounty boost ends on succession",()=>{
  for (const paired of [false,true]){
    const mc=diademRun([],paired,false).step().events.find(e=>e.kind==="normal").calculation;
    const buff=mc.multiattackRates.contributions.find(c=>c.sourceName==="「王」の流儀");
    assert.equal(buff?.doubleAttackRatePercent,paired?30:undefined);
    assert.equal(buff?.tripleAttackRatePercent,paired?10:undefined);
  }
  const ally=(level,reserve)=>{
    const r=withReserve("202751");
    r.state.enemy.bounty=level;
    if(reserve)r.use(swapAction("202751",0,4));
    return r.step().events.find(e=>e.kind==="normal"&&e.actorPosition===1).calculation.baseDamage.attackBeforeDefense;
  };
  assert.ok(ally(9,false)>ally(0,false));
  assert.equal(ally(9,true),ally(0,true));
});

test("Drum Master: attack penalty stays on MC, chain gauge and Fever taper by remaining duration",()=>{
  const r=trial("270201");
  const normals=r.step().events.filter(e=>e.kind==="normal");
  const base=normals[0].calculation.baseDamage;
  const stage=base.stages.find(s=>s.stage==="drum-master-attack");
  assert.equal(stage.totalPercent,-60);
  assert.equal(stage.outputDamage,stage.inputDamage*0.4);
  const control=trial("270201",[],20,[jobMain("1040814500")]);
  assert.equal(control.step().events.find(e=>e.kind==="normal").calculation.baseDamage.stages.find(s=>s.stage==="drum-master-attack").totalPercent,-60);
  assert.ok(!normals[1].calculation.baseDamage.stages.some(s=>s.stage==="drum-master-attack"));
  for (const [n,turns,gauge] of [[1,0,0],[2,1,15],[3,3,30],[4,5,50]]){
    const run=trial("270201",[],20,[jobMain("1040814500")],d=>Object.assign(d.characters[1],{characterId:"3040456000",elementCode:"6"}));
    for (let i=0;i<n;i++)run.state.party[i].charge=100;
    if(n===3){run.state.party[2].charge=0;run.state.party[3].charge=100;}
    const g=run.step(undefined,{},true);
    assert.equal(g.festival?.gauge??0,gauge);
    assert.ok(run.state.party[0].charge>=gauge);
    for(let t=2;t<=turns+2;t++){
      const left=turns+2-t;
      for (const slot of [0,1]){
        const a=applyStats(run.state.actionState,slot,t);
        const m=multiattackBuffs(run.state.actionState,slot,t);
        assert.equal(a?.normalBuffPercent??0,left?5+5*left:0);
        assert.equal(m.da,10*left);
        assert.equal(m.ta,5*left);
      }
    }
  }
});

test("Drum Master trial: non-damaging CA is excluded from Fever and the transfer is divided before capping",()=>{
  for(const [bars,gauge,duration] of [[[100,70,100,30],0,0],[[100,100,75,50],15,1],[[100,100,100,80],30,3]]){
    const r=trial("270201",[],20,[jobMain("1040814500")]);
    r.state.party.forEach(p=>p.charge=bars[p.slot]);
    const t=r.step(undefined,{},true);
    assert.equal(t.festival?.turns??0,duration);
    assert.equal(r.state.party[0].charge,gauge);
    const remaining=r.state.actionState.statBuffs?.filter(b=>b.frame==="fever").map(b=>b.expiresOnTurn-r.state.turn);
    assert.deepEqual(remaining??[],duration?[duration,duration,duration,duration]:[]);
  }
  for (const n of [1,2,3]){
    const r=trial("270201");
    r.state.party.forEach(p=>{p.charge=[55,37,100,70][p.slot];if(p.slot>n)p.hp=0;});
    r.use("ex1-drum-master:fixed:2");
    assert.equal(r.state.party[0].charge,25);
    assert.equal(r.state.party[1].charge,37+30/n);
    if(n===3)assert.deepEqual(r.state.party.map(p=>p.charge),[25,47,100,80]);
  }
});

test("Mail Break: one roll per MC multiattack, only with companion, affects later actors and caps at 20%",()=>{
  const run=(job="300301",paired=true)=>trial(job,[],20,[jobMain("1040016100"),...(paired?[jobMain("1040908800",2)]:[])],d=>d.protagonist.elementCode="1");
  const step=(r,chance,mode="upside")=>r.step(undefined,{reactionSettings:{mailBreakChance:chance}},false,mode);
  const effect=r=>r.state.actionState.weaponDebuffs?.find(b=>b.kind==="mailBreak");
  for(const [job,paired,chance,mode] of [["300301",true,undefined],["300301",false,100],["300201",true,100],["300301",true,100,"downside"]]){
    const other=run(job,paired);
    step(other,chance,mode);
    assert.equal(effect(other),undefined);
  }
  const r=run();
  const first=step(r,100),control=step(run(),0);
  const hit=(g,slot)=>bodyDamageForMultiplier(g.events.find(e=>e.kind==="normal"&&e.actorPosition===slot).calculation,1,0);
  assert.equal(hit(first,0),hit(control,0));
  assert.ok(hit(first,1)>hit(control,1));
  for(let n=1;n<=5;n++){
    if(n>1)step(r,100);
    assert.equal(effect(r).count,Math.min(n,4));
  }
});

test("Vengeance: all blue skills get the second turn of cooldown reduction, not red skills",()=>{
  for(const [id,cd,blue] of [["202301",14,true],["202311",12,true],["202291",6,false]]){
    const r=trial("150301",[id]);
    r.use(id);
    assert.equal(r.state.actionState.weaponCasts.readyOnTurn[id],cd-Number(blue),id);
  }
  const snatch=trial("140301",["1600","5070"]);
  assert.ok(snatch.order.indexOf(2)>=0&&snatch.order.indexOf(2)<snatch.order.indexOf(1));
});

test("Dancer trial: Salsa HP, two multiattacks then a real dodge, configurable rates and save/load",()=>{
  const r=trial("280201",[],20,[],d=>d.protagonist.hpOverride=4462);
  r.setup.protagonistMaxHp=4462;
  Object.assign(r.state,createInitialBattleState(r.setup));
  const key="ex1-dancer:fixed:";
  r.use(key+1);
  assert.equal(r.state.party[0].hp,4016);
  r.use(key+3);
  r.state.enemy.attacks=true;
  const settings={secondsPerTurn:15,characters:{},reactionSettings:{target:"0",dancerDA:9,dancerDodge:7}};
  const g=calculateBattleTurn(buildBattleTurnRequest(r.setup,r.state,"downside",settings,undefined,false));
  const state=applyGeneratedTurn(r.state,g,[],{enemyAttack:{damage:100}});
  const buff=f=>state.actionState.statBuffs.find(b=>b.frame===f);
  assert.equal(buff("sereneDance").amount,2);
  assert.equal(buff("ferventDance").amount,1);
  assert.equal(state.party[0].hp,4016);
  assert.ok(g.incomingAttack.dodge>=14);
  const loaded=restoreBattleSession(serializeBattleSession(r.setup,state,[],settings,"downside"),r.setup,createInitialBattleState(r.setup));
  const saved=loaded.state.actionState;
  const buffDA=(i,rate)=>multiattackBuffs(saved,i,2,1,0,false,"280201",rate).da;
  assert.equal(buffDA(0,9)-buffDA(0,0),9);
  assert.equal(buffDA(1,9),buffDA(1,0));
  Object.assign(r.state,loaded.state);
  r.state.enemy.attacks=false;
  for(let i=2;i<6;i++)r.step();
  r.state.party[0].hp=2918;
  r.use(key+1);
  assert.equal(r.state.party[0].maxHp,3570);
  assert.equal(r.state.party[0].hp,2918);
});

test("Dancer trial: Principal is one MC buff, allies copy the final double after a CA, including Narmaya",()=>{
  const r=trial("280201",[],20,[jobMain("1040108200")]);
  const key="ex1-dancer:fixed:";
  r.use(key+3);
  for(let i=1;i<4;i++)r.step();
  r.use(key+2);
  assert.deepEqual(r.state.actionState.statBuffs.filter(b=>b.frame==="principal").map(b=>b.slot),[0]);
  r.state.actionState.statBuffs.push({slot:0,frame:"selfDA",status:"1004",amount:100,expiresOnTurn:5});
  r.state.party.forEach(m=>m.charge=[100,100,100,30][m.slot]);
  const t=r.step(undefined,{},true);
  assert.deepEqual(t.events.filter(e=>e.kind==="charge-attack").map(e=>e.actorPosition),[0]);
  const rows=t.events.filter(e=>e.kind==="normal");
  assert.equal(rows.find(e=>!e.actorPosition).attackCount,2);
  assert.equal(rows.find(e=>e.actorPosition===3).attackCount,2);
  assert.equal(r.state.party[1].charge,100);
  assert.equal(r.state.party[2].charge,100);
});

const reviveAction = (characterSlot, abilityId = "3030") => ({ kind: "weapon-ability", abilityId, characterSlot });
function reviveTrial(withSub, job = "120301") {
  return trial(job, job === "120201" ? [] : ["3030"], 20, [], deck => {
    if (job === "120301") Object.assign(deck.protagonist, {
      masterLevel: 30, perfectionProofLevel: 6, completedJobIds: [...healingJobs, "120401"],
    });
    if (withSub) deck.characters.push({characterId:"3040456000", nameHint:"イルザ", slot:4, position:"back",
      level:80, hpOverride:5000, attackOverride:12000});
  });
}

test("Revive: 2026-12-31 Sage ML30 restores 3077/4443 HP in front and keeps 100% charge", () => {
  const r = reviveTrial(false);
  Object.assign(r.state.party[1], { maxHp:4443, hp:0, charge:100 });
  const packet = r.use(reviveAction(1)).find(e => e.effect === "revive");
  assert.equal(packet.healingPercent,69.25);
  assert.equal(r.state.party[1].hp,3077);
  assert.equal(r.state.party[1].charge,100);
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn["3030"],11);
});

test("Revive: a substituted ally waits in back, survives reload, then fills the next vacancy", () => {
  const r = reviveTrial(true);
  const original = r.state.party[1];
  const charge = original.charge = 86;
  original.hp = 0;
  r.step();
  assert.deepEqual(r.state.rotation.front,[0,4,2,3]);
  assert.equal(r.state.rotation.fallen[0].id,original.id);
  checkRotation(r);
  assert.throws(() => r.use(reviveAction(4)),/戦闘不能/);
  r.state.rotation.fallen[0].quirk = { noRevive:true };
  assert.throws(() => r.use(reviveAction(1)),/戦闘不能/);
  delete r.state.rotation.fallen[0].quirk;
  r.use(reviveAction(1));
  assert.deepEqual(r.state.rotation.front,[0,4,2,3]);
  assert.equal(r.state.reserves[0].hp,Math.ceil(original.maxHp*0.6925));
  assert.equal(r.state.reserves[0].charge,charge);
  checkRotation(r);
  r.state.party.find(m=>m.slot===2).hp=0;
  r.step();
  assert.deepEqual(r.state.rotation.front,[0,4,1,3]);
  assert.ok(r.step().events.some(e=>e.kind==="normal" && e.actorPosition===1));
});

test("Revive: Bishop fixed action also restores a replaced ally, respecting the 2069 HP trial boundary for Sage", () => {
  for (const job of ["120201","120301"]) {
    const r = reviveTrial(true,job);
    Object.assign(r.state.party[1],{hp:0,maxHp:2069});
    r.step();
    r.use(reviveAction(1,job==="120201" ? "class3-bishop:fixed:3" : "3030"));
    assert.equal(r.state.reserves[0].slot,1);
    if (job==="120301") assert.equal(r.state.reserves[0].hp,1433);
  }
});

test("Bounty weapons: Oliver variants and Storyteller add one roll to I-IV but not unrelated bounty skills",()=>{
  for(const [job,id,n,weapon] of [
    ["140001","class1-thief:fixed:2",2,"1030501700"],["140101","class2-raider:fixed:2",3,"1040501600"],
    ["140201","class3-hawkeye:fixed:2",4,"1040502700"],["140301","6002",4,"1040503100"],
    ["140301","6009",4,"1040508300"],["140301","203131",5,"1040508300"]
  ]){
    const r=trial(job, id.startsWith("class")?[]:[id],20,[jobMain(weapon)]);
    const e=r.step(id,{},false,"upside").events.find(e=>e.effect==="bounty");
    assert.equal(e.value,n,id);
    assert.ok(e.name.includes("トレハン"+n+"回"));
  }
  const grid=trial("140301",["6009"],20,[jobMain("1040107000"),jobMain("1040508300",2)]);
  grid.state.enemy.bounty=3;
  const e=grid.step("6009",{},false,"upside").events.find(e=>e.effect==="bounty");
  assert.equal(e.value,3);
  assert.match(e.name,/100%成功、83.5%成功、66.8%成功/);
});

test("Bounty weapons: Damascus Knife Lv150 grants +100 points and raises the cap on all six elements",()=>{
  for (const w of weapons.filter(w=>w.name==="ダマスカスナイフ")) {
    for(const level of [149,150]){
      const r=trial("140301",["6009"],20,[{...jobMain(w.weaponId),level,uncapLevel:4}],
        deck=>{deck.protagonist.elementCode=w.elementCode;});
      r.state.enemy.bounty=8;
      const e=r.step("6009",{},false,"upside").events.find(e=>e.effect==="bounty");
      assert.equal(e.value,level===150?2:1);
      assert.ok(e.name.includes(level===150?"13.36%成功":"9.36%成功"),e.name);
    }
  }
});

test("Oboro: 2026-12-31 fist penalty lasts three turns, coexists with Chi and does not affect katana",()=>{
  for (const [job,id,weapon] of [
    ["210201","ex1-ninja:fixed:3","1040612700"],["160301","7100","1040612700"],["210201","ex1-ninja:fixed:3","1040908800"]
  ]) {
    const r=trial(job,id==="7100"?[id,"3050"]:["3050"],20,[jobMain(weapon)]);
    r.context.deck.protagonist.elementCode="1";
    r.use(id);
    const fist=weapon==="1040612700";
    const state=r.state.actionState;
    assert.equal(state.weaponCasts.readyOnTurn[id],7);
    assert.equal(applyStats(state,0,3)?.defensePenaltyPercent??0,fist?20:0);
    assert.equal(applyStats(state,0,4)?.defensePenaltyPercent??0,0);
    assert.equal(applyStats(state,1,1)?.defensePenaltyPercent??0,0);
    if (!fist) continue;
    const penalty=applyStats(state,0,1).defensePenaltyPercent;
    // Inferred rolls, not recorded RNG. Only the three normal hits below full HP.
    for(const [active,roll,observed] of [[true,1040,1625],[false,984,1330],[true,960,1500]]){
      const prediction={enemyAttack:2000,defensePercent:48-(active?penalty:0),elementalDamageReductionPercents:[]};
      assert.equal(rollIncomingDamage(prediction,1,"normal",()=>(roll-949.5)/101,undefined,false,0).damage,observed);
    }
    r.use("3050",{reactionSettings:{chiDefense:60}});
    const stats=applyStats(r.state.actionState,0,1);
    assert.deepEqual([stats.defenseBuffPercent,stats.defensePenaltyPercent],[60,20]);
  }
});

test("Ninja trial: Tiger's Eye follows blind at damage time, including training blind", () => {
  const art = commandUse("ex1-ninja:fixed:1", "↓↑");
  const shuriken = "ex1-ninja:fixed:2";
  const oboro = "ex1-ninja:fixed:3";
  const begin = () => trial("210201", [], 20, [jobMain("1040908800")]);
  const attack = r => r.step().events.find(e => e.kind === "normal" && e.actorPosition === 0);
  const bonus = e => e.calculation.baseDamage.stages.find(s => s.stage === "normal-weapon-skill")?.totalPercent ?? 0;
  const before = begin();
  before.use(oboro);
  attack(before);
  before.use(art);
  const overlap = attack(before);
  assert.equal(before.state.actionState.statBuffs.find(b => b.frame === "tigerEye").status, "1001");
  const expired = attack(before);
  assert.equal(bonus(overlap) - bonus(expired), 80);
  assert.ok(!expired.misses);
  const hit = (blind, self = false) => {
    const r = begin();
    r.use(art);
    if (self) r.use(oboro);
    if (blind) r.state.party[0].debuffs = [{ name: "暗闇", status: "1032", training: true, expiresOnTurn: 2 }];
    const skill = r.use(shuriken).find(e => e.kind === "manual-ability");
    return [skill.damage.trace, attack(r)];
  };
  const [control, normal] = hit(false);
  const [blade, own] = hit(false, true);
  const [enemy, affected] = hit(true);
  assert.equal(bonus(affected) - bonus(normal), 80);
  assert.equal(bonus(own), bonus(affected));
  assert.equal(bonus(hit(true, true)[1]), bonus(own));
  assert.ok(affected.misses.every(Boolean));
  assert.ok(blade.commonPreAbilityDamage > control.commonPreAbilityDamage);
  assert.equal(enemy.commonPreAbilityDamage, blade.commonPreAbilityDamage);
  // Wind Used Lignoid, fire katana SL1. Same base across both cast orders and after blind expired.
  const base = 14217;
  const boosted = base * (1 + (bonus(own) - bonus(normal)) / 100);
  checkTrialNormals(base, [13706,14857,13933,13635,14274]);
  checkTrialNormals(boosted, [25540,26359]);
  const oboroTrace = begin().use(oboro).find(e => e.kind === "manual-ability").damage.trace;
  for (const [trace, amount, roll, expected] of [
    [oboroTrace,base,976,45562], [oboroTrace,base,984,45935], [oboroTrace,base,1044,48736],
    [control,base,959,44768], [blade,boosted,1039,87305], [blade,boosted,999,83944],
  ]) {
    const stages = { ...trialStages(trace, amount, 0, .36), commonPreAbilityDamage: amount / 1.318, amplificationPercent: 28.8 };
    assert.equal(skillHit(stages, roll / 1000, 0), expected);
  }
});

test("Ninja: 2026-12-31 seven katana hits on wind Used Lignoid including the second seal", () => {
  const base = 7399.51 * 1.068 / 1.038;
  checkTrialNormals(base, [7439,7492,7819,7302]);
  checkTrialNormals(base * 1.1, [8107,8626]);
  checkTrialNormals(base / .7, [10931,11225,11366]);
  const r = trial("210201", [], 20, [jobMain("1040908800")]);
  const key = "ex1-ninja:fixed:";
  let total = 0;
  // The extra 10% and RNG are inferred, not guaranteed effects of the skills.
  for (const [turn, slot, factor, roll, expected] of [
    [1,2,1.1,971,26556], [1,3,1.1,957,26173], [1,1,1,1032,21840],
    [7,3,1,966,24018], [7,1,1,1040,22010], [9,2,1.1,957,26173], [11,1,1/.7,999,30203],
  ]) {
    while (r.state.turn < turn) r.step();
    const event = r.use(slot === 1 ? commandUse(key + slot,"→→") : key + slot).find(e => e.kind === "manual-ability");
    const hit = skillHit(trialStages(event.damage.trace, base * factor, 0, .36), roll / 1000, 0);
    assert.equal(hit, expected);
    total += hit;
    const marks = r.state.actionState.weaponDebuffs?.filter(b=>b.kind==="markWind") ?? [];
    if (turn === 7 || turn === 9 || turn === 11)
      assert.deepEqual(marks.map(m=>m.count), turn === 11 ? [] : [turn === 9 ? 2 : 1]);
    if (turn === 9) assert.equal(r.state.actionState.weaponCasts.readyOnTurn[key+"1"], 11);
  }
  assert.equal(total, 176973);
});

test("Chi: four non-full HP hits on wind Used Lignoid match the tentative three-turn bonus", () => {
  const r = trial("210201", ["3050"], 20, [jobMain("1040908800")]);
  r.use("3050");
  const state = r.state.actionState;
  const bonus = applyStats(state,0,3).defenseBuffPercent;
  assert.equal(bonus,50);
  assert.equal(applyStats(state,0,4)?.defenseBuffPercent ?? 0,0);
  for (const [multiplier, roll, observed] of [[1,957,967],[2,969,1958],[1,1002,1013],[1,1013,1024]]) {
    const prediction = {enemyAttack:2000,defensePercent:48+bonus,elementalDamageReductionPercents:[]};
    assert.equal(rollIncomingDamage(prediction,multiplier,"normal",()=>(roll-949.5)/101,undefined,false,0).damage,observed);
  }
});


test("Ninja: six successful seals buff the MC and inflict a matching elemental weakness for three turns", () => {
  const key = "ex1-ninja:fixed:";
  for (const [command, weak, frame] of [
    ["↑↑","4","dualAttack"],["←←","1","dualDefense"],["↓↓","2",null],
    ["→→","3","selfDA"],["↑→","6","sealCritical"],["←→","5","sealSuppression"],
  ]) {
    const r = trial("210201",[],20,[jobMain("1040908800")]);
    r.use(commandUse(key+"1",command));
    const before = r.state.party[0].charge;
    r.use(key+"2");
    const hero = r.state.party[0];
    assert.deepEqual(hero.debuffs.map(d=>[d.status,d.sealElement,d.expiresOnTurn]),[["102"+weak,weak,4]]);
    assert.equal(r.state.party[1].debuffs.length,0);
    if (frame) {
      const buff = r.state.actionState.statBuffs.find(b=>b.frame===frame);
      assert.equal(buff.slot,0);
      assert.equal(buff.expiresOnTurn,frame==="sealCritical"?2:4);
    } else assert.ok(hero.charge >= before + 10);
    for (let i=0;i<3;i++) r.step();
    assert.deepEqual(r.state.party[0].debuffs,[]);
  }
});

test("Ninja: wind seal penalty follows the incoming element and can be cleansed", () => {
  const key = "ex1-ninja:fixed:";
  const r = trial("210201",["3021"],20,[jobMain("1040908800")]);
  r.setup.request.enemy.name = "ユーズド・木人";
  r.setup.request.enemy.attack = 2000;
  r.state.enemy.attacks = true;
  r.use(commandUse(key+"1","→→"));
  r.use(key+"2");
  const loss = (element, special) => {
    r.state.enemy.elementCode = r.setup.request.enemy.elementCode = element;
    r.state.actionState.enemyCt.current = special ? 3 : 0;
    const req = buildBattleTurnRequest(r.setup,r.state,"downside",{secondsPerTurn:15,characters:{},reactionSettings:{target:"0"}},undefined,false);
    const next = applyGeneratedTurn(r.state,calculateBattleTurn(req),[],{rollEnemyAttack:true,fixedMode:"normal"});
    return r.state.party[0].hp - next.party[0].hp;
  };
  const earth = loss("3",false), wind = loss("4",false), special = loss("3",true);
  r.use("3021");
  assert.deepEqual(r.state.party[0].debuffs,[]);
  assert.ok(earth > loss("3",false));
  assert.ok(special > loss("3",true));
  assert.equal(wind,loss("4",false));
  const model = {enemyAttack:2000,defensePercent:50,elementalDamageReductionPercents:[]};
  const elements = ["3","4"].map(elementCode=>({...model,elementCode}));
  const hit = mode=>rollIncomingDamage(model,1,mode,()=>0,elements,false,0,undefined,{enemyElement:"4",elements:["3"]});
  assert.equal(hit("downside").elementCode,"3");
  assert.equal(hit("upside").elementCode,"4");
});


test("Ninja EX on Sage: 2026-12-31 Fuma loses the Ninja support, Oboro keeps 3x", () => {
  const r = trial("120301",["7070","7100"],20,[jobMain("1040217400")],deck=>{
    Object.assign(deck.protagonist,{masterLevel:30,perfectionProofLevel:6});
  });
  const base = 8315.06;
  checkTrialNormals(base,[8083,8690,8274]);
  let total = 0;
  for(const [id, multiplier, roll, observed] of [["7070",1,1050,11541],["7100",3,982,26666]]) {
    const event = r.use(id).find(e=>e.kind==="manual-ability");
    assert.equal(event.damage.trace.intrinsicMultiplier,multiplier);
    const hit = skillHit(trialStages(event.damage.trace,base,0,.36),roll/1000,0);
    assert.equal(hit,observed);
    total += hit;
  }
  assert.equal(total,38207);
  assert.equal(total+25047,63254);
  assert.equal(multiattackBuffs(r.state.actionState,0,1).da,0);
  assert.deepEqual(r.state.party[0].debuffs,[]);
});


test("High Voltage: Elysian ML30 in the 2026-12-31 solo trial goes from six effects to three and back to six", () => {
  const r = trial("180301",[],20,[jobMain("1040814500")],deck=>{
    Object.assign(deck.protagonist,{masterLevel:30,perfectionProofLevel:6});
  });
  const key = "class4-elysian:fixed:1";
  const verify = (count) => {
    const req = buildBattleTurnRequest(r.setup,r.state,"downside",{secondsPerTurn:15,characters:{}});
    const state = r.state.actionState;
    assert.equal(req.calculation.battleEffects.buffCount,count);
    const ma = multiattackBuffs(state,0,r.state.turn,1,count);
    assert.deepEqual([ma.da,ma.ta],[3*count,2*count]);
    for (const member of r.state.party) {
      const stats = applyStats(state,member.slot,r.state.turn);
      const bonus = count === 6 ? 5 : 0;
      assert.equal(stats.uniqueBuffPercent ?? 0,bonus);
      assert.equal(stats.defenseBuffPercent ?? 0,bonus);
    }
  };
  r.step();
  r.use(key);
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn[key],8);
  verify(6);
  r.step(); r.step();
  verify(6);
  r.step();
  verify(3);
  r.step(); r.step(); r.step();
  r.use(key);
  verify(6);
});

test("High Voltage: Superstar, Tremor Round and Drum Master give two effects, lower classes do not", () => {
  for(const [job,id,expected] of [["180001","class1-harpist:fixed:1",0],["180101","class2-minstrel:fixed:1",0],
    ["180201","class3-superstar:fixed:1",2],["180301","702",2],["270201","ex1-drum-master:fixed:3",2]]) {
    const r = trial(job,id==="702"?[id]:[],20,[jobMain("1040814500")]);
    r.state.party[0].charge=100;
    if (id==="702") r.use("class4-elysian:fixed:1");
    r.use(id);
    for (const m of r.state.party) {
      const rows = r.state.actionState.statBuffs?.filter(b=>b.slot===m.slot && b.frame.startsWith("voltage")) ?? [];
      assert.equal(rows.length,expected,id);
      for (const b of rows) assert.deepEqual([b.amount,b.expiresOnTurn],[5,4]);
    }
  }
});


test("High Voltage: 2026-12-31 wind Used Lignoid observations constrain the net attack and defense bonuses", () => {
  const r = trial("180301",[],20,[jobMain("1040814500")]);
  r.use("class4-elysian:fixed:1");
  const bonus = applyStats(r.state.actionState,0,1).defenseBuffPercent;
  // Separate estimates for unbuffed and buffed attacks. The distinct factors have not been isolated.
  checkTrialNormals(10351.6,[10135,10042,10518,9979,10487]);
  checkTrialNormals(10351.6/1.1,[9279]);
  checkTrialNormals(11227.8*1.1,[12388,12573,11931,12475,12944]);
  checkTrialNormals(11227.8,[10813,11004,10790,11756,10734]);
  // One of two integer base defenses (81, 84) that fit all hits at +5.
  for (const [hpBonus, active, power, roll, observed] of [
    [3,true,1,1021,1081],[0,true,1,1018,1095],[0,true,2,1001,2153],
    [0,false,1,1021,1129],[0,true,2,1000,2151],[0,true,1,976,1050],[0,true,1,1004,1080],
  ]) {
    const prediction = {enemyAttack:2000,defensePercent:81+hpBonus+(active?bonus:0),elementalDamageReductionPercents:[]};
    assert.equal(rollIncomingDamage(prediction,power,"normal",()=>(roll-949.5)/101,undefined,false,0).damage,observed);
  }
});

test("Bounty settings: dedicated resistance also blocks King, Parfait, Diadem and Three-Five",()=>{
  const immune = {reactionSettings:{bountyResistance:100}};
  const king = diademRun(["202741"]);
  king.state.enemy.bounty = 9;
  for (const id of ["202741","class5-king:fixed:1"]) {
    const cast=king.step(id,immune,false,"upside");
    assert.equal(cast.events.find(e=>e.effect==="bounty").value,0);
    assert.equal(king.state.actionState.weaponCasts.surplus??0,0);
  }
  king.state.party[0].charge = 100;
  const ca=king.step(undefined,immune,true,"upside");
  assert.equal(ca.events.find(e=>e.effect==="bounty").value,0);
  assert.equal(king.state.actionState.weaponCasts.surplus??0,0);
  const bandit=trial("140301",["203131"]);
  bandit.step("203131",immune,false,"normal",()=>.55);
  assert.equal(bandit.state.enemy.bounty??0,0);
});

test("Bounty settings: King and active Parfait bonuses apply before level and resistance, never outside the class",()=>{
  const options = {reactionSettings:{kingBountyBonus:26,parfaitBonus:100,bountyResistance:50}};
  const attempt = (r,id,more={})=>{
    r.state.enemy.bounty=6;
    const turn=r.step(id,{reactionSettings:{...options.reactionSettings,...more}},false,"normal",()=>.99);
    return turn.events.find(e=>e.effect==="bounty");
  };
  const king=diademRun(["202741","6002"],false,false);
  assert.match(attempt(king,"6002").name,/10%失敗/);
  const active=diademRun(["202741","6002"],false,false);
  active.use("202741");
  assert.match(attempt(active,"6002").name,/15%失敗/);
  const expired=diademRun(["202741","6002"],false,false);
  expired.use("202741");
  for(let i=0;i<3;i++) expired.step();
  assert.match(attempt(expired,"6002").name,/10%失敗/);
  const paired=diademRun(["202741","6002"]);
  assert.match(attempt(paired,"202741",{parfaitBase:150}).name,/15%失敗、15%失敗/);
  assert.match(attempt(paired,"class5-king:fixed:1",{aperitifBase:250}).name,/20%失敗、20%失敗、20%失敗/);
  assert.match(attempt(trial("100301",["6002"]),"6002").name,/7.5%失敗/);
});

test("Runeslayer: Set B 6-6 wind circles, Enchant Spell only boosts the MC's matching buff and expires with it", () => {
  const run=trial("210301",["200431"],20,[jobMain("1040911500")],d=>{d.protagonist.masterLevel=30;});
  function rates() {
    return run.step().events.filter(e=>e.kind==="normal").map(e=>
      e.calculation.baseDamage.stages.find(s=>s.stage==="elemental-attack").totalPercent);
  }
  const before=rates();
  const casts=run.state.actionState.weaponCasts;
  casts.circles=[0,1,0,1,0,0];
  run.state.party[0].charge=70;
  run.use("200431");
  assert.equal(run.state.party[0].charge,40);
  assert.deepEqual(run.state.actionState.weaponCasts.circles,[0,2,0,2,0,0]);
  const key="ex2-magic-warrior:fixed:1";
  run.use(commandUse(key,"→→"));
  assert.equal(run.state.party[0].charge,70);
  assert.deepEqual(run.state.actionState.weaponCasts.circles,[0,2,0,0,0,0]);
  assert.equal(applyStats(run.state.actionState,0,2).elementAttackPercent,30);
  assert.equal(before.length,4);
  for(let t=2;t<=4;t++) assert.deepEqual(rates().map((v,i)=>v-before[i]),[80,30,30,30]);
  assert.deepEqual(rates(),before);
  run.use(commandUse(key,"←←"));
  assert.deepEqual(rates(),before);
  assert.deepEqual(run.state.actionState.weaponCasts.circles,[0,0,0,0,0,0]);
});

test("Runeslayer: opening circles draw two elements even for repeated rolls and upside", () => {
  for (const mode of ["normal","downside","upside"]) {
    const r=trial("210301",[],20,[jobMain("1040911500")],d=>{d.protagonist.masterLevel=30;});
    r.step(undefined,{},false,mode,()=>.5);
    const circles=r.state.actionState.weaponCasts.circles;
    assert.equal(circles.filter(n=>n===1).length,2);
    if(mode==="upside") assert.equal(circles[3],1);
  }
});

test("Rare job reactions: Berserker uses a provisional 3% rate unless overridden and spends one counter per action",()=>{
  const {r,incoming}=enemyAttackTrial("100301",[]);
  const count=next=>next.events.filter(e=>e.note?.startsWith("逆襲・回避カウンター")).length;
  assert.equal(count(incoming(0,100,"normal",.0299)),1);
  assert.equal(count(incoming(0,100,"normal",.03)),0);
  assert.equal(count(incoming(0,100,"upside")),1);
  assert.equal(count(incoming(0,100,"downside")),0);
  const req=buildBattleTurnRequest(r.setup,r.state,"upside",{secondsPerTurn:15,characters:{},
    reactionSettings:{target:"0",jobReactionChance:0,enemyTA:100,dodge:{"0":0}}},undefined,false);
  assert.equal(count(applyGeneratedTurn(r.state,calculateBattleTurn(req),[],{rollEnemyAttack:true})),0);
  for(const job of ["210201","260201"]) {
    const check=enemyAttackTrial(job,[]);
    assert.equal(check.hits(0,100,"upside"),3);
  }
});

test("Rare job reactions: Berserker counters the first normal hit, Ninja and Assassin avoid the whole action",()=>{
  for (const [job,name] of [["100301","逆襲"],["210201","隠密"],["260201","イヴェイドステップ"]]) {
    const {r}=enemyAttackTrial(job,[]);
    const settings={reactionSettings:{target:"0",jobReactionChance:100,enemyTA:100,dodge:{"0":0}}};
    const apply=()=>{
      const req=buildBattleTurnRequest(r.setup,r.state,"downside",{secondsPerTurn:15,characters:{},...settings},undefined,false);
      return applyGeneratedTurn(r.state,calculateBattleTurn(req),[],{rollEnemyAttack:true});
    };
    const first=apply();
    assert.equal(first.events.filter(e=>e.kind==="enemy-damage").length,job==="100301"?2:0,job);
    assert.equal(first.events.filter(e=>e.kind==="damage"&&e.note?.includes("逆襲・回避カウンター")&&e.amount>0).length,job==="100301"?1:0);
    assert.ok(first.events.some(e=>e.note?.startsWith(name)),job);
    assert.equal(enemyTurn(r,settings,100,true).party[0].hp,r.state.party[0].hp-100);
    assert.equal(enemyTurn(r,{reactionSettings:{target:"0",jobReactionChance:0}}).party[0].hp,r.state.party[0].hp-100);
    assert.equal(enemyTurn(r,{reactionSettings:{target:"1",jobReactionChance:100}}).party[1].hp,r.state.party[1].hp-100);
    r.step();
    r.state.actionState.enemyCt.current=3;
    const special=apply();
    assert.equal(special.party[0].hp===r.state.party[0].hp,job!=="100301",job);
    assert.equal(special.events.filter(e=>e.note?.startsWith(name+"・特殊技")).length,job==="100301"?0:1);
    assert.ok(special.party[1].hp<r.state.party[1].hp);
  }
  const s=trial("100001");
  assert.equal(enemyTurn(s,{reactionSettings:{target:"0",jobReactionChance:100}}).party[0].hp,s.state.party[0].hp-100);
});

test("Shieldsworn: Shield Commander uses actual MC guard, shield count and ML20 for incoming debuffs",()=>{
  function chance(masterLevel,shieldCount,guardSlots,target="0",resistancePerShield=2.5){
    const r=trial("470301",[],20,[],d=>Object.assign(d.protagonist,{masterLevel,shieldCount}));
    return calculateBattleTurn(buildBattleTurnRequest(r.setup,r.state,"downside",{
      secondsPerTurn:15,characters:{},reactionSettings:{guardSlots,target,resistancePerShield},
      debuffSettings:{incomingChance:80},
    },undefined,false)).incomingAttack.incomingChance;
  }
  const base=chance(20,0,[0]);
  assert.ok(base>20);
  assert.equal(chance(20,10,[0]),base-20);
  assert.equal(chance(20,10,[1]),base);
  assert.equal(chance(20,10,[0],"0",0),base);
  assert.equal(chance(20,99,[0]),0);
  assert.equal(chance(19,10,[0]),chance(19,0,[0]));
  assert.equal(chance(20,10,[0,1],"1"),chance(20,0,[1],"1"));
});

test("Break Keep: bounty scales once, two debuffs count for Kill Streak and expire on release",()=>{
  for(const [level,seconds] of [[0,15],[4,35],[9,60],[10,60]]) {
    const r=trial("140301",["5020","2080"]);
    Object.assign(r.state.enemy.modeBar,{mode:3,points:0,remainingSeconds:30});
    r.state.enemy.bounty=level;
    r.use("5020");
    assert.equal(r.state.enemy.modeBar.remainingSeconds,30+seconds);
    const bountyIcons = level ? ["1036_" + level] : [];
    assert.deepEqual(r.state.enemy.debuffs.map(d=>d.status),["1055","1056", ...bountyIcons]);
    const hit=r.use("2080").find(e=>e.kind==="manual-ability");
    assert.equal(hit.damage.trace.intrinsicMultiplier,3);
    const saved=serializeBattleSession(r.setup,r.state,[],{secondsPerTurn:15,characters:{}},"downside");
    const restored=restoreBattleSession(saved,r.setup,createInitialBattleState(r.setup));
    assert.equal(restored.state.enemy.modeBar.breakKeep,true);
    delete r.state.actionState.weaponCasts.readyOnTurn["5020"];
    r.use("5020");
    assert.equal(r.state.enemy.modeBar.remainingSeconds,30+seconds);
    r.step(undefined,{secondsPerTurn:100});
    assert.equal(r.state.enemy.modeBar.mode,1);
    assert.equal(r.state.enemy.modeBar.breakKeep,undefined);
    assert.deepEqual(r.state.enemy.debuffs.map(d=>d.status), bountyIcons);
  }
});

test("Break extension: double Lightning Strike only extends once, even after some time has elapsed",()=>{
  const r=trial("190301",[],20,[jobMain("1040217400"),jobMain("1040315100",2),jobMain("1040315100",3)]);
  Object.assign(r.state.enemy.modeBar,{mode:3,points:0,remainingSeconds:15});
  const skill="class4-apsaras:fixed:1";
  assert.equal(r.use(skill).filter(e=>e.damage).length,2);
  assert.equal(r.state.enemy.modeBar.remainingSeconds,75);
  assert.deepEqual(r.state.enemy.debuffs.map(d=>d.status),["1055"]);
  r.step();
  delete r.state.actionState.weaponCasts.readyOnTurn[skill];
  r.use(skill);
  assert.equal(r.state.enemy.modeBar.remainingSeconds,60);
});

test("Elysian: 2026-12-31 Inner Strength cap before and after four Concludere casts", () => {
  const setup = ids => trial("180301",ids,20,[{...harpGrid[0],weaponId:"1040802300",level:100,uncapLevel:3,skillLevel:1}],d=>{
    Object.assign(d.protagonist,{
      masterLevel:30, hpOverride:12503, completedJobIds:[...healingJobs,"120401"], otherLimitBonusLevels:{"4":3},
      memorialItems:{includeExtinctionCrestInLocalResults:true,items:{"9006":{enabled:true,level:25}}},
    });
  });
  const heal = (run,before,after) => {
    const mc=run.state.party[0];
    Object.assign(mc,{hp:before,maxHp:12503});
    const cap=run.use("3050").find(e=>e.effect==="self-heal").value;
    assert.equal(cap,after-before);
    assert.equal(run.state.party[0].hp,after);
  };
  const control=setup(["3050","3120"]);
  heal(control,10326,12185);
  Object.assign(control.state.party[1],{hp:2650,maxHp:5735});
  control.use("3120");
  assert.equal(control.state.party[1].hp,4181);
  const run=setup(["3050","7233"]);
  for(const [cast,turn,before,after,amount] of [
    [1,1,6669,8900,20],[7,7,3842,6166,25],[13,15,9320,11737,30],[19,20,6075,8492,30],
  ]) {
    while(run.state.turn<cast) run.step();
    run.use("class4-elysian:fixed:1");
    assert.equal(run.state.actionState.statBuffs.find(b=>b.frame==="overtureCap"&&b.slot===0).amount,amount);
    while(run.state.turn<turn) run.step();
    heal(run,before,after);
  }
});

test("Elysian: dagger cap increases five points per recast, ordinary Concludere expires", () => {
  const key="class4-elysian:fixed:1";
  for (const masterLevel of [0,30]) {
    const r=trial("180301",[],20,[jobMain("1040108200")],d=>{d.protagonist.masterLevel=masterLevel;});
    for(const expected of masterLevel ? [10,15,20,20] : [10,10]) {
      r.use(key);
      assert.equal(r.state.actionState.statBuffs.find(b=>b.frame==="overtureCap"&&b.slot===1).amount,expected);
      for(let i=0;i<(masterLevel?6:7);i++) r.step();
    }
  }
});

test("Alchemist: 2026-12-31 wind trial measures Morale Boost, Distill, self potion, Medic and Inner Arts", async () => {
  const { applyItem } = await import("../../../packages/battle/battleState.ts");
  const r = trial("200201",["3050"],20,[{...jobMain("1040105400"),level:1,skillLevel:1,uncapLevel:0}],d=>{
    Object.assign(d.protagonist,{hpOverride:5782,completedJobIds:[...healingJobs,"120401"],otherLimitBonusLevels:{"4":3},
      memorialItems:{includeExtinctionCrestInLocalResults:true,items:{"9006":{enabled:true,level:25}}}});
  });
  r.state.items.curePotion=0;
  r.state.party.forEach((p,i)=>{p.charge=[30,40,30,30][i];});
  r.use("ex1-alchemist:fixed:3");
  assert.deepEqual(r.state.party.map(p=>p.charge),[40,50,37,40]);
  r.use("ex1-alchemist:fixed:1");
  assert.equal(r.state.items.curePotion,1);
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn["ex1-alchemist:fixed:3"],11);
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn["ex1-alchemist:fixed:1"],8);
  Object.assign(r.state.party[0],{maxHp:5782,hp:1732});
  const cure={inventoryKey:"curePotion",healPercent:50,name:"キュア"};
  Object.assign(r.state.party[2],{maxHp:4009,hp:1014});
  const ally=applyItem(r.state,cure,2);
  assert.equal(ally.party[2].hp,3018);
  assert.equal(ally.party[0].hp,1732);
  assert.ok(ally.events.some(e=>e.note.includes("50%") && e.amount===2004));
  const post = applyItem(r.state,cure,0);
  assert.equal(post.party[0].hp,5201);
  assert.equal(post.items.curePotion,0);
  assert.equal(post.party[0].charge,40);
  assert.ok(post.events.some(e=>e.note.includes("60%") && e.amount===3469));
  r.state.party[0].hp=3892;
  const medic = r.use("ex1-alchemist:fixed:2").find(e=>e.effect==="party-heal");
  assert.equal(medic.healingPercent,6.45);
  assert.equal(r.state.party[0].hp,5554);
  r.state.party[0].hp=4182;
  r.use("3050");
  assert.equal(r.state.party[0].hp,5673);
});

test("Party charge: fixed transfer ignores modifiers, subsequent grants use buffs per slot and stop on Shorted", () => {
  const r=trial("270201",["3130"]);
  r.state.party.forEach((p,i)=>{p.charge=i===0?30:0;});
  r.use("ex1-drum-master:fixed:2");
  assert.deepEqual(r.state.party.map(m=>m.charge),[0,10,10,10]);
  r.state.actionState.statBuffs.push({slot:3,frame:"shorted",status:"",amount:1,expiresOnTurn:3});
  r.use("3130");
  assert.deepEqual(r.state.party.map(m=>m.charge),[5,16,15,10]);
});

test("Turn-end gauge: Revitalize and Uplift round by character, not on missing HP, with an active Abyss",()=>{
  const r=trial("180301",["3334","3335"]);
  r.use("3334");
  r.use("3335");

  for(const m of r.state.party)m.charge=0;
  r.state.party[1].hp-=1000;
  const hp=r.state.party[1].hp;
  r.step();
  const gains=(slot,actor)=>r.state.events.filter(e=>e.actor===actor&&e.target===r.state.party[slot].name).map(e=>e.note);
  assert.equal(r.state.party[1].hp,hp+295);
  assert.deepEqual(gains(1,"活性"),[]);
  assert.deepEqual(gains(2,"活性"),["奥義ゲージ＋2%"]);
  assert.deepEqual(gains(0,"活性"),["奥義ゲージ＋4%"]);
  const u=trial("160301",["987"]);
  u.use("987");
  u.step();
  assert.ok(u.state.events.some(e=>e.actor==="高揚" && e.target===u.state.party[2].name && e.note==="奥義ゲージ＋7%"));
});

test("Turn-end healing: Nutrients increases Minstrel Song cap but never its percentage",()=>{
  const r=trial("200301",["200451","152"]);
  Object.assign(r.state.party[1],{maxHp:10000,hp:3000});
  r.use("200451");
  r.use("152");
  for(let turn=1;turn<=5;turn++) {
    const before=r.state.party[1].hp;
    r.step();
    assert.equal(r.state.party[1].hp-before,turn<=3?354:177);
  }
});

test("Lumberjack: Rip Van Winkle only boosts the wielder's Minstrel Song ticks while active",()=>{
  const r=trial("410301",["152"],20,[jobMain("1040812400")]);
  for (const m of r.state.party) Object.assign(m,{hp:3000,maxHp:20000});
  r.use("152");
  r.state.party[0].charge=100;
  for (const bonus of [45,45,45,0,0]) {
    const before=r.state.party.map(m=>m.hp);
    r.step(undefined,{},true);
    assert.deepEqual(r.state.party.slice(0,2).map((m,i)=>m.hp-before[i]),[300+bonus,354]); // Anila has an 18% ring.
  }
});

test("Mariachi: Las Mañanitas applies each recipient's recovery bonuses to Revitalize",()=>{
  const r=trial("180401",["203881"],20,harpGrid,d=>{d.protagonist.otherLimitBonusLevels={"4":3};});
  for (const m of r.state.party) Object.assign(m,{hp:3000,maxHp:20000});
  r.use("203881");
  r.step();
  assert.deepEqual(r.state.party.slice(0,2).map(m=>m.hp-3000),[1113,1251]); // 1060 × 1.05 (LB) or × 1.18 (ring).
});

test("Mariachi: stackable healing cap stacks multiplicatively with the MC's healing LB",()=>{
  const r=trial("180401",["203881","3050"],20,harpGrid,d=>{d.protagonist.otherLimitBonusLevels={"4":3};});
  r.use("203881");
  const h=r.use("3050").find(e=>e.effect==="self-heal");
  assert.equal(h.value,Math.ceil(1500*105*106/10000));
});

test("MC limit bonuses: chain damage and cap are independent, suppression only applies to MC mode damage",()=>{
  const simulate=levels=>{
    const r=trial("260201",[],20,[jobMain("1040108200")],d=>{d.protagonist.otherLimitBonusLevels=levels;});
    for(const m of r.state.party)m.charge=100;
    return r.step(undefined,{},true);
  };
  const base=simulate({});
  for(const [level,boost] of [[1,2],[2,6],[3,10]]){
    const damage=simulate({"37":level,"74":level,"6":level});
    const cap=simulate({"85":level,"105":level});
    assert.equal(damage.chainBurst.modifiers.damagePercent,base.chainBurst.modifiers.damagePercent+boost);
    assert.equal(damage.chainBurst.modifiers.capPercent,base.chainBurst.modifiers.capPercent);
    assert.equal(cap.chainBurst.modifiers.damagePercent,base.chainBurst.modifiers.damagePercent);
    assert.equal(cap.chainBurst.modifiers.capPercent,base.chainBurst.modifiers.capPercent+boost);
    assert.deepEqual(damage.overdrive.suppression,{0:boost/2});
    assert.equal(cap.overdrive?.suppression,undefined);
  }
});

test("Blade energy cap: job-specific LB, Aschallon main/grid and Ridill main only",()=>{
  for (const [job,main,sub,cap] of [
    ["230201","1040006200","1040014400",18],
    ["230201","1040016100","1040006900",17],
    ["230301","1040014400","1040006300",21],
    ["230301","1040016100","1030005500",18],
  ]) {
    const isGlory=job==="230301";
    const r=trial(job,isGlory?["7216","202441"]:[],20,[jobMain(main),jobMain(sub,2)],
      deck=>deck.protagonist.otherLimitBonusLevels={"25":1,"82":3});
    r.use(isGlory?"ex2-the-glory:fixed:1":"ex1-sword-saint:fixed:1");
    assert.equal(r.state.actionState.weaponCasts.bladeEnergy,cap);
    const save=serializeBattleSession(r.setup,r.state,[],{secondsPerTurn:15,characters:{}},"downside");
    Object.assign(r.state,restoreBattleSession(save,r.setup,createInitialBattleState(r.setup)).state);
    assert.equal(r.state.actionState.weaponCasts.bladeEnergyCap,cap);
    if (isGlory) r.use("202441");
    assert.equal(r.state.actionState.weaponCasts.bladeEnergy,cap-(isGlory?15:0));
    r.step();
    assert.equal(r.state.actionState.weaponCasts.bladeEnergy,cap-(isGlory?17:1));
    r.state.party[0].charge=30;
    r.use(isGlory?"7216":"ex1-sword-saint:fixed:3");
    assert.equal(r.state.actionState.weaponCasts.bladeEnergy,cap);
  }
});

test("Monk Diligence: one tank counter for TA, all-ally or multi-hit special, none for plain, shield or defeat",()=>{
  const r=trial("430301",["203041"]);
  r.setup.request.enemy.name="ユーズド・木人";
  r.setup.request.enemy.attack=1000;
  r.state.enemy.attacks=true;
  r.use("class4-monk:fixed:1");
  const s=r.state.actionState;
  s.weaponCasts.martialLevel=5;
  r.use("203041");
  const settings={reactionSettings:{target:"0",enemyTA:100}};
  const apply=(ct,fixedMode="normal")=>{
    r.state.actionState.enemyCt.current=ct;
    const req=buildBattleTurnRequest(r.setup,r.state,"downside",{secondsPerTurn:15,characters:{},...settings},undefined,false);
    return applyGeneratedTurn(r.state,calculateBattleTurn(req),[],{rollEnemyAttack:true,fixedMode});
  };
  const counters=next=>next.events.filter(e=>e.kind==="damage"&&e.note?.includes("孜孜忽忽・被ダメージカウンター ×4")&&e.amount>0).length;
  const both=apply(3,"overdrive");
  assert.equal(counters(both),0);
  assert.equal(both.events.filter(e=>e.note?.includes("修験の構え・被ダメージカウンター")).length,3);
  delete r.state.actionState.weaponCasts.counter;
  const ta=apply(0);
  assert.equal(ta.events.filter(e=>e.kind==="enemy-damage").length,3);
  assert.equal(counters(ta),1);
  assert.equal(counters(apply(3)),1);
  assert.equal(counters(apply(3,"overdrive")),1);
  assert.equal(counters(enemyTurn(r,settings,100,true)),0);
  r.state.party[0].shield={amount:100000,expiresOnTurn:2};
  assert.equal(counters(apply(3,"overdrive")),0);
  delete r.state.party[0].shield;
  r.state.party[0].hp=1;
  assert.equal(counters(apply(3)),0);
});

test("Heel Time and Mad Vitality: tank counters include specials, respect hit limits and use the actual ally",()=>{
  for(const doctor of [false,true]){
    const r=doctor?trial("200301",["200461"]):trial("160301",["202511"],20,[jobMain("1040612700")]);
    r.setup.request.enemy.name="ユーズド・木人";
    r.setup.request.enemy.attack=1000;
    r.state.enemy.attacks=true;
    if(doctor) r.use({kind:"weapon-ability",abilityId:"200461",characterSlot:1});
    else {
      r.context.deck.protagonist.elementCode="1";
      r.step();
    }
    const slot=doctor?1:0;
    const member=r.state.party[slot];
    const counters=next=>next.events.filter(e=>e.kind==="damage"&&e.actor===member.name&&
      e.note?.includes(doctor?"マッドバイタリティ・反撃 ×3":"ヒール・タイム・反撃 ×1")&&e.amount>0);
    const apply=(ct,mode,target=slot,ougi=false)=>{
      r.state.actionState.enemyCt.current=ct;
      const settings={secondsPerTurn:15,characters:{},reactionSettings:{target:String(target),enemyTA:100}};
      const req=buildBattleTurnRequest(r.setup,r.state,"downside",settings,undefined,ougi);
      const generated=calculateBattleTurn(req);
      if(ougi)assert.ok(generated.events.some(e=>e.actorPosition===slot&&e.kind==="charge-attack"));
      return applyGeneratedTurn(r.state,generated,[],{rollEnemyAttack:true,fixedMode:mode});
    };
    const ta=apply(0,"normal");
    assert.equal(counters(ta).length,doctor?3:1);
    const od=apply(3,"overdrive");
    assert.equal(counters(od).length,doctor?5:1);
    if(doctor)assert.ok(!od.actionState.statBuffs.some(b=>b.frame==="madCounter"));
    member.charge=100;
    const special=apply(3,"normal",1-slot,doctor);
    assert.equal(counters(special).length,1);
    if(doctor)assert.equal(special.actionState.statBuffs.find(b=>b.frame==="madCounter").amount,4);
    member.shield={amount:99999,expiresOnTurn:5};
    assert.equal(counters(apply(3,"normal")).length,0);
    delete member.shield;
    assert.equal(counters(enemyTurn(r,{reactionSettings:{target:String(slot)}},100,true)).length,0);
  }
});

test("Heel Time: special applies four remaining turns of 60% blind and high-accuracy Toxicosis independently",()=>{
  const r=trial("160301",["202511"],20,[jobMain("1040612700")]);
  r.context.deck.protagonist.elementCode="1";
  r.setup.request.enemy.name="ユーズド・木人";
  r.setup.request.enemy.attack=1000;
  r.state.enemy.attacks=true;
  r.step();
  r.state.actionState.enemyCt.current=3;
  function special(debuffSettings) {
    const settings={secondsPerTurn:15,characters:{},reactionSettings:{target:"0"},debuffSettings};
    const req=buildBattleTurnRequest(r.setup,r.state,"downside",settings,undefined,false);
    const generated=calculateBattleTurn(req);
    return applyGeneratedTurn(r.state,generated,[],{rollEnemyAttack:true,fixedMode:"normal"});
  }
  const next=special({});
  const active=next.actionState.weaponDebuffs;
  assert.equal(active.find(b=>b.kind==="heelBlind").expiresOnTurn,next.turn+4);
  assert.equal(active.find(b=>b.kind==="toxicosis").count,1);
  assert.ok(!active.some(b=>b.kind==="blind"));
  assert.ok(next.enemy.debuffs.some(d=>JSON.stringify(d).includes("60%")));
  assert.ok(next.enemy.debuffs.some(d => d.status === "1032_34"));
  assert.ok(next.enemy.debuffs.some(d => d.status === "7435_1"));
  const resistant=special({enemyResistance:90}).actionState.weaponDebuffs;
  assert.ok(resistant.some(b=>b.kind==="toxicosis"));
  assert.ok(!resistant.some(b=>b.kind==="heelBlind"));
  assert.ok(!special({immune:1}).actionState.weaponDebuffs.some(b=>["toxicosis","heelBlind"].includes(b.kind)));
});

test("Wrestler False Finish: one lethal hit only, survives save and does not depend on Heel Time",()=>{
  for (const ids of [[],["202511"]]){
    const r=trial("160301",ids);
    const hero=r.state.party[0];
    assert.equal(hero.debuffs.filter(d=>d.status==="1111" && !d.removable).length,ids.length);
    const settings={reactionSettings:{target:"0"}};
    const first=enemyTurn(r,settings,1);
    assert.equal(countActiveBuffs(first.actionState,first.party[0],first.turn),ids.length?6:1);
    assert.equal(countActiveBuffs(first.actionState,first.party[1],first.turn),0);
    assert.equal(first.party[0].debuffs.length,ids.length);
    incomingDispel(first,first.party[0],"downside",()=>.5);
    Object.assign(r.state,first);
    const next=enemyTurn(r,settings,hero.maxHp);
    assert.equal(next.party[0].hp,1);
    assert.ok(next.events.some(e=>e.note==="受けの美学・ガッツを消費"));
    assert.equal(countActiveBuffs(next.actionState,next.party[0],next.turn),ids.length?5:0);
    const save=serializeBattleSession(r.setup,next,[],{secondsPerTurn:15,characters:{}},"downside");
    Object.assign(r.state,restoreBattleSession(save,r.setup,createInitialBattleState(r.setup)).state);
    r.state.party[0].hp=100;
    assert.equal(enemyTurn(r,settings,hero.maxHp).party[0].hp,0);
  }
});

test("Weapon Master Toughness: Set B trials separate +5% rounded up from Warrior and Berserker",()=>{
  const hp=(masterId,hp)=>calculateProtagonistHp({protagonist:{job:{masterId,level:20},hp,elementCode:"4"},weapons:[]});
  assert.equal(hp("100101",4475).hp,4475);
  assert.equal(hp("100201",4475).hp,4699);
  assert.equal(hp("100201",4802).hp,5043);
  assert.equal(hp("100201",4802).otherHpPercent,5);
  assert.equal(hp("100301",10000).hp,11000);
  for(const [job,slug] of [["100101","class2-warrior"],["100201","class3-weapon-master"]]){
    const r=trial(job);
    r.state.party[0].charge=30;
    const id=slug+":fixed:1";
    r.use(id);
    assert.equal(r.state.party[0].charge,100);
    assert.equal(r.state.actionState.weaponCasts.readyOnTurn[id],6);
    assert.equal(r.state.actionState.statBuffs?.length??0,job==="100201"?1:0);
    if(job==="100201"){
      r.use(slug+":fixed:2");
      assert.deepEqual(r.state.actionState.statBuffs.map(b=>b.expiresOnTurn),[2,4,4]);
    }
  }
});

test("Cantabile: OD preview and enemy hit use the same MC-only cut once, and recheck the actual mode",()=>{
  for(const job of ["180201","180301","180001","180101","180401","270201"]){
    const r=trial(job);
    const cut=["180001","180101","180201","180301"].includes(job)?15:0;
    r.setup.request.enemy.name="ユーズド・木人";
    r.setup.request.enemy.attack=10000;
    r.state.enemy.attacks=true;
    const turn=od=>calculateBattleTurn(buildBattleTurnRequest(r.setup,r.state,"downside",
      {secondsPerTurn:15,characters:{},enemyInOverdrive:od,reactionSettings:{target:"0"}},undefined,false));
    const preview=(t,slot)=>t.events.find(e=>e.kind==="normal" && e.actorPosition===slot).calculation.incomingDamage;
    const od=turn(true);
    assert.equal(od.incomingAttack.overdriveReductionPercent,cut,job);
    assert.equal(preview(od,0).overdriveReductionPercent??0,cut,job);
    assert.equal(preview(od,1)?.overdriveReductionPercent??0,0);
    assert.equal(preview(turn(false),0).overdriveReductionPercent??0,0);
    const result=fixedMode=>applyGeneratedTurn(r.state,od,[],{rollEnemyAttack:true,fixedMode});
    assert.equal(r.state.party[0].hp-result("overdrive").party[0].hp,preview(od,0).maximumDamage,job);
    assert.equal(r.state.party[0].hp-result("normal").party[0].hp,preview(turn(false),0).maximumDamage,job);
    r.setup.request.enemy.hasModeGauge=false;
    assert.equal(preview(turn(true),0).overdriveReductionPercent??0,0);
  }
});

test("Cantabile trial: fire Harpist, 12 wings and a wind dummy reproduce normal and OD damage", () => {
  const r = trial("180001", ["302"], 20, [jobMain("1040805100"), jobMain("1040812000", 2)], deck => {
    Object.assign(deck.protagonist, { elementCode: "1", completedJobIds: ["180301", "200301"] });
    deck.summons = [{ position: "main", slot: 1, summonId: "2040425000", uncapLevel: 4, level: 150 }];
  });
  Object.assign(r.setup.request.enemy, { name: "ユーズド・木人", elementCode: "4", attack: 2000 });
  r.setup.request.modifiers = { incomingDamageModifierMode: "additional", protagonistDefensePercent: 45,
    incomingElementalDamageReductionPercents: [5, 5] };
  const t = r.step(undefined, { enemyInOverdrive: true });
  const normal = slot => t.events.find(e => e.kind === "normal" && e.actorPosition === slot).calculation;
  const prediction = normal(0).incomingDamage;
  assert.equal(prediction.defenseWithoutFullHp, 105);
  assert.equal(prediction.fullHpDefensePercent, 3);
  assert.equal(t.incomingAttack.overdriveReductionPercent, 16);
  assert.equal(normal(0).summonDamageEffects.amplificationPercent, 10);
  assert.equal(normal(1).summonDamageEffects.amplificationPercent, 10);
  for (const [od, full, multiplier, hits] of [
    [false, true, 1, [636]], [false, false, 1, [671, 663]], [false, false, 2, [1260, 1282]],
    [true, true, 1, [551]], [true, false, 1, [533]],
    [true, false, .6, [347, 333, 330, 323, 325, 341, 342, 333, 324, 338, 338, 334, 333, 341]],
  ]) {
    const possible = new Set(Array.from({ length: 101 }, (_, i) => rollIncomingDamage(prediction, multiplier,
      "normal", () => (i + .5) / 101, undefined, full, od ? t.incomingAttack.overdriveReductionPercent : 0).damage));
    for (const hit of hits) assert.ok(possible.has(hit), "cannot reproduce " + hit);
  }
});

test("Volitional: main axe gives only the MC 5 defense, separate from spear attack and active buffs",()=>{
  for(const job of ["190001","190101","190201"]){
    const d={protagonist:{job:{masterId:job}},weapons:[{position:"grid",weaponKindCode:"4"}]};
    assert.equal(applyWeaponMastery(d),undefined);
    d.weapons[0].position="main";
    assert.deepEqual(applyWeaponMastery(d,{defenseBuffPercent:50}),{defenseBuffPercent:55});
    const run=trial(job,[],20,[jobMain("1040315100")]);
    Object.assign(run.setup.request.enemy,{name:"ユーズド・木人",attack:2000});
    const turn=run.step(undefined,{reactionSettings:{target:"1"}});
    const preview=slot=>turn.events.find(e=>e.kind==="normal"&&e.actorPosition===slot).calculation.incomingDamage;
    assert.equal(preview(0).defensePercent,5);
    assert.equal(turn.incomingAttack.incomingDamage.defensePercent,0);
    assert.equal(preview(1)?.defensePercent??0,0);
  }
});

test("Volitional: matched wind axe trials fit T4 at full HP and T8-10 with Inner Strength",()=>{
  const samples=[
    ["100201",[[960,2631],[1035,2146],[1043,1081],[951,986]]],
    ["190201",[[1026,2718],[1013,2047],[1001,1012],[1042,1053]]],
  ];
  for(const [masterId,hits] of samples){
    const deck={protagonist:{job:{masterId}},weapons:[{position:"main",weaponKindCode:"4"}]};
    for(const [i,[roll,expected]] of hits.entries()){
      const buffs=applyWeaponMastery(deck,{defenseBuffPercent:i===0?0:50});
      const profile={enemyAttack:2000,defensePercent:43+buffs.defenseBuffPercent,
        fullHpDefensePercent:3,elementalDamageReductionPercents:[]};
      const result=rollIncomingDamage(profile,i<2?2:1,"normal",()=>(roll-949.5)/101,undefined,i===0,0);
      assert.equal(result.damage,expected,masterId+" sample "+i);
    }
  }
});

test("Weapon Master Toughness: additive with the observed 20% Magna HP boost",()=>{
  const hp=(masterId,hp)=>calculateProtagonistHp({protagonist:{job:{masterId,level:20},hp,elementCode:"4"},
    effectiveWeaponSkillEffects:[{kind:"magna-hp-up",elementCode:"4",effectiveAmountPercent:20}],weapons:[]});
  assert.equal(hp("190201",4710).hp,5652);
  assert.equal(hp("100201",4777).hp,5972);
});

test("Training debuffs: Sage and Nighthound only negate their own status without spending Veil",()=>{
  for(const [job,incomingKind,source] of [["120301","abilitySeal","不屈の説法"],["170301","blind","闇夜の狩人"]]){
    const r=trial(job);
    const settings={reactionSettings:{target:"0"},debuffSettings:{incomingChance:100,incomingKind}};
    r.state.party[0].veil=true;
    const result=enemyTurn(r,settings);
    assert.equal(result.party[0].veil,true);
    assert.deepEqual(result.party[0].debuffs,[]);
    assert.ok(result.events.some(e=>e.note?.includes(source)));
    const other=enemyTurn(r,{...settings,debuffSettings:{incomingChance:100,incomingKind:incomingKind==="blind"?"abilitySeal":"blind"}});
    assert.ok(!other.party[0].veil);
    const ally=enemyTurn(r,{...settings,reactionSettings:{target:"1"}});
    assert.equal(ally.party[1].debuffs[0].status,incomingKind==="blind"?"1032":"1111");
  }
});

test("Training debuffs: ability seal blocks manual casts, direct requests and full auto until it expires",()=>{
  const r=trial("100301",["7010"]);
  const slot=fullAutoOrder([r.state.party[0]],r.context).find(s=>s.key==="job/7010");
  const action=()=>autoAction(r.state,r.context,slot);
  const id=action().abilityId;
  Object.assign(r.state,enemyTurn(r,{reactionSettings:{target:"0"},debuffSettings:{incomingChance:100,incomingKind:"abilitySeal"}}));
  assert.equal(r.state.party[0].debuffs[0].status,"1111");
  assert.throws(()=>r.use(id),/封印/);
  for(let i=0;i<2;i++){
    assert.equal(action(),undefined);
    assert.equal(battleAbility(r.state,r.state.party[0],0,r.context).condition,"封印中");
    r.step();
  }
  assert.equal(action().abilityId,id);
  r.use(id);
});

test("Training debuffs: blind misses only normal swings and can be removed by a cleanse",()=>{
  const r=trial("120301",["3021"],20,[jobMain("1040400200")]);
  Object.assign(r.state,enemyTurn(r,{reactionSettings:{target:"0"},debuffSettings:{incomingChance:100,incomingKind:"blind"}}));
  const mc=t=>t.events.find(e=>e.kind==="normal"&&e.actorPosition===0);
  const attack=mc(r.step());
  assert.deepEqual(attack.misses,Array(attack.attackCount).fill(true));
  r.use("3021");
  assert.equal(r.state.party[0].debuffs.length,0);
  assert.equal(mc(r.step()).misses,undefined);
});

test("Lumberjack: separate rolls for skill, CA, special and HP loss including recovery cap bonus",()=>{
  for (const [songChance,roll,rare] of [[100,.99,true],[0,0,false],[25,.249,true],[25,.25,false]]) {
    const r=trial("410301",["200851","200871"],20,[jobMain("1040315100")]);
    Object.assign(r.context.deck.protagonist,{masterLevel:30,elementCode:"6"});
    r.setup.request.enemy.name="ユーズド・木人";
    r.state.enemy.attacks=true;
    r.use("class4-lumberjack:fixed:1");
    r.use("200851");
    r.use("200871");
    const settings={reactionSettings:{songChance,target:"0"}};
    const skills=r.step({kind:"wind-ability",characterSlot:1,abilityId:"222311"},settings,false,"normal",()=>roll);
    const power=(t,id)=>t.events.find(e=>e.abilityId===id).damage.trace.intrinsicMultiplier;
    assert.equal(power(skills,"songSkills"),rare?4:2);
    r.state.party[0].charge=100;
    r.state.actionState.enemyCt.current=3;
    const ally=r.state.party[1];
    ally.hp=1; ally.maxHp=25000;
    r.state.actionState.statBuffs.push({slot:1,frame:"nutrients",status:"",amount:100,expiresOnTurn:4});
    const request=buildBattleTurnRequest(r.setup,r.state,"normal",{secondsPerTurn:15,characters:{},...settings},undefined,true);
    const turn=calculateBattleTurn(request,()=>roll);
    assert.equal(power(turn,"songCharge"),rare?4:2);
    assert.equal(turn.woodcutter.specialEnhanced,rare);
    const next=applyGeneratedTurn(r.state,turn,[],{enemyAttack:{damage:100},random:()=>rare ? .99 : 0});
    const healed=next.party[1];
    const enhancedHeal=songChance===100||songChance===25&&!rare;
    assert.equal(healed.shield?.amount??0,enhancedHeal?2000:0);
    assert.equal(healed.hp,enhancedHeal?4001:2001);
    assert.equal(!!next.actionState.weaponDebuffs.find(b=>b.kind==="arrowFear"),rare);
  }
});

function windLumberjack(ids) {
  return trial("410301",ids,20,[{...jobMain("1040300900"),skillLevel:20}],d=>Object.assign(d.protagonist,{
    hpOverride:17172,masterLevel:30,perfectionProofLevel:6,completedJobIds:[...healingJobs,"120401"],
    otherLimitBonusLevels:{"4":3,"90":3,"101":3},
    memorialItems:{includeExtinctionCrestInLocalResults:true,items:{"9006":{enabled:true,level:25}}},
  }));
}

test("Lumberjack: Forest Bathing restores four observed amounts once on a three-chain",()=>{
  const r=windLumberjack([]);
  [17172,9384,8619,8362].forEach((maxHp,i)=>Object.assign(r.state.party[i],{
    maxHp,hp:[14678,3059,4024,5466][i],charge:i<3?100:48,
  }));
  const turn=r.step(undefined,{},true);
  assert.ok(turn.chainBurst);
  assert.deepEqual(turn.forestBath,{healingPercent:18.3,healingCap:1593});
  assert.deepEqual(r.state.party.map(m=>m.hp),[16271,4652,5601,6996]);
  assert.equal(r.step().forestBath,undefined);
});

test("Lumberjack: T5 Birdsong heals at caster potency and grants the first guard after T9",()=>{
  const r=windLumberjack(["202851"]);
  const count=()=>countActiveBuffs(r.state.actionState,r.state.party[0],r.state.turn);
  const guard=()=>r.state.actionState.statBuffs?.filter(b=>b.frame==="dispelGuard").length??0;
  r.use("class4-lumberjack:fixed:1");
  assert.equal(count(),4);
  while(r.state.turn<5) r.step();
  assert.equal(count(),0);
  r.use("202851");
  assert.equal(count(),3);
  while(r.state.turn<8) {
    r.step();
    assert.equal(guard(),0);
  }
  [17172,9384,8619,8362].forEach((maxHp,i)=>Object.assign(r.state.party[i],{maxHp,hp:[14706,6200,5675,5640][i]}));
  const turn=r.step();
  assert.deepEqual(turn.birdsongHeal,{healingPercent:18.3,healingCap:1593});
  assert.deepEqual(r.state.party.map(m=>m.hp),[16299,7793,7252,7170]);
  assert.equal(guard(),0);
  r.step();
  assert.equal(guard(),4);
  r.use("class4-lumberjack:fixed:1");
  assert.equal(count(),8);
  const song=r.step().woodcutter;
  assert.deepEqual(song.heal,{healingPercent:36.6,healingCap:1593});
  assert.equal(song.rareHeal.healingCap,4781); // inferred two-step ceiling, rare proc not yet observed at cap
});


test("Tiamat Omega: stage-specific ougi, expiry and separate attack down frame for job abilities",async()=>{
  const {resolveWeaponChargeAttack}=await import("../../../packages/calculator/weapon/weaponChargeProfiles.ts");
  for(const masterId of ["1040201500","1040300900","1040502600","1040600500"]) {
    for(const [uncapLevel,multiplier] of [3.5,3.5,3.5,4,4.5,5.5].entries()){
      const profile=resolveWeaponChargeAttack({masterId,uncapLevel});
      assert.equal(profile.multiplier,multiplier);
      assert.equal(profile.chargeAttackDown,uncapLevel>=4?"cyclonePlus":"cyclone");
    }
  }
  for (const [uncapLevel,level,immune,power] of [[3,100,0,10],[4,150,0,15],[5,200,0,15],[5,200,1,0]]) {
    const r=trial("410301",["4122"],20,[{...jobMain("1040300900"),level,uncapLevel}]);
    r.use("4122");
    r.state.party[0].charge=100;
    const turn=r.step(undefined,{debuffSettings:{immune}},true);
    assert.ok(turn.events.some(e=>e.kind==="charge-attack"&&e.name.startsWith("トルネードディザスター")));
    const down=sec=>enemyAttackDown(resolveEnemyDebuffs(r.state.actionState,2,sec));
    assert.equal(down(179),25+power);
    assert.equal(down(180),0);
  }
});


test("Duration cut: Cathedral and Regiment protect allies, a single guard blocks only once",()=>{
  for(const [job,id] of [["120301","202391"],["470301","203471"],["410301",null]]){
    const r=trial(job,id?[id]:[]);
    if(id) r.use(id,{reactionSettings:{omenRequirement:1}});
    else r.use("class4-lumberjack:fixed:1");
    const m=r.state.party[1];
    const a=r.state.actionState;
    const cut=()=>incomingDispel(r.state,m,"downside",()=>0.5,true);
    const stat=(frame,expiresOnTurn)=>({slot:1,frame,status:"",amount:1,expiresOnTurn});
    const buffs=a.statBuffs??=[];
    buffs.push(stat("partyDA",5),stat("attackPenalty",4),stat("dispelGuard",Number.MAX_SAFE_INTEGER));
    const echo={count:1,expiresOnTurn:5,echoes:[{source:"222341",echoOrder:1,expiresOnTurn:3},{source:"1040217400",echoOrder:2,expiresOnTurn:5}]};
    a.allyBuffs={1:{1383:echo}};
    assert.match(cut(),id?/短縮を無効化/:/ガードを消費/);
    assert.equal(buffs.some(b=>b.slot===1&&b.frame==="dispelGuard"),!!id);
    assert.equal(echo.expiresOnTurn,5);
    assert.match(cut(),id?/短縮を無効化/:/1ターン短縮/);
    assert.deepEqual(echo.echoes.map(b=>b.expiresOnTurn),id?[3,5]:[2,4]);
    assert.equal(echo.expiresOnTurn,id?5:4);
    assert.equal(buffs.find(b=>b.frame==="partyDA").expiresOnTurn,id?5:4);
    assert.equal(buffs.find(b=>b.frame==="attackPenalty").expiresOnTurn,4);
  }
});


test("Sage: Path Illuminated and Medic share the observed cap bonuses without changing cast order",()=>{
  const setup=()=>trial("120301",["2043","3120","202371"],20,[{...jobMain("1040201500"),skillLevel:20}],d=>{
    Object.assign(d.protagonist,{masterLevel:30,perfectionProofLevel:6,completedJobIds:[...healingJobs,"120401"],
      memorialItems:{includeExtinctionCrestInLocalResults:true,items:{"9006":{enabled:true,level:25}}}});
  });
  for(const [id,hps,after] of [
    ["202371",[12628,4013,5110,4853],[13991,5429,5110,4853]],
    ["3120",[11266,660,2262,1935],[13390,2784,4386,4059]],
    ["202371",[12104,1171,4386,2597],[13520,2587,5110,4013]],
  ]){
    const r=setup();
    [13991,5583,5110,4853].forEach((maxHp,i)=>Object.assign(r.state.party[i],{maxHp,hp:hps[i],charge:[86,87,80,30][i]}));
    const events=r.use(id);
    assert.deepEqual(r.state.party.map(m=>m.hp),after);
    if(id==="3120")continue;
    assert.deepEqual(r.state.party.map(m=>m.charge),[96,97,87,40]);
    assert.equal(r.state.actionState.weaponCasts.readyOnTurn[id],6);
    const heal=events.findIndex(e=>e.effect==="party-heal");
    assert.ok(events.findIndex(e=>e.kind==="manual-ability")>=0 && events.findIndex(e=>e.kind==="manual-ability")<heal);
    assert.ok(heal<events.findIndex(e=>e.effect==="party-charge"));
  }
});

test("Sage: Path Illuminated gives 1340 HP below cap on a 3787 HP ally",()=>{
  const r=trial("120301",["2043","3120","202371"],20,[
    {weaponId:"1040218900",level:1,uncapLevel:0,slot:1,position:"main",skillLevel:1},
  ],d=>Object.assign(d.protagonist,{elementCode:"1",masterLevel:30,perfectionProofLevel:6,
    completedJobIds:[...healingJobs,"120401"],memorialItems:{includeExtinctionCrestInLocalResults:true,items:{"9009":{enabled:true,level:18}}}}));
  Object.assign(r.state.party[3],{maxHp:3787,hp:2335,charge:50});
  const heal=r.use("202371").find(e=>e.effect==="party-heal");
  assert.equal(heal.healingPercent,35.4);
  assert.equal(heal.value,1380);
  assert.equal(r.state.party[3].hp,3675);
  assert.equal(r.state.party[3].charge,60);
});


test("Relic Buster: manual and automatic Augment share caster healing and cap modifiers",()=>{
  const setup=()=>trial("450301",[],20,[jobMain("1040016100")],d=>Object.assign(d.protagonist,{
    hpOverride:20000,elementCode:"1",masterLevel:30,completedJobIds:[...healingJobs,"120401"],
    otherLimitBonusLevels:{"4":3},memorialItems:{includeExtinctionCrestInLocalResults:true,items:{"9009":{enabled:true,level:18}}}
  }));
  const auto=setup(), manual=setup();
  Object.assign(auto.state.party[0],{maxHp:20000,hp:20000});
  Object.assign(manual.state.party[0],{maxHp:20000,hp:15000});
  manual.use("class4-relic-buster:fixed:1");
  assert.equal(manual.state.party[0].hp,15000+2415);
  assert.equal(enemyTurn(auto,{},5000).party[0].hp,manual.state.party[0].hp);
});

test("Bandit trial: each TA drains after Springscape, heals to the caster cap and respects missing HP", () => {
  const r = banditTrial(["203161", "203141"]);
  Object.assign(r.context.deck.protagonist, {
    completedJobIds: [...healingJobs, "120401"], otherLimitBonusLevels: { "90": 3 },
    memorialItems: { includeExtinctionCrestInLocalResults: true, items: { "9009": { enabled: true, level: 18 } } },
  });
  r.state.enemy.bounty = 5;
  const start = [12364,6201,4213,4040];
  r.state.party.forEach((m,i) => Object.assign(m, { hp: start[i], maxHp: [14004,8738,7907,7693][i] }));
  r.use("203161");
  r.use({ kind: "summon", slot: "deck:grid:2" });
  const turn = r.step(undefined, {}, false, "upside");
  assert.deepEqual(turn.events.filter(e => !e.actorPosition && (e.kind === "normal" ||
    e.abilityId === "chivalry" || e.effect === "chivalry")).map(e => e.kind === "normal" ? e.attackCount :
      e.effect === "chivalry" ? e.value : e.hitCount), [3,6,555555,3,6,555555]);
  const attacks = turn.events.filter(e => !e.actorPosition && e.kind === "normal");
  assert.equal(r.state.actionState.protagonistHitCount,
    attacks.reduce((n,e)=>n+e.bodyHitCount+e.pursuitHitCount,0) + 2 * (6+1));
  const heals = r.state.events.filter(e => e.kind === "heal" && e.note === "義侠の神髄");
  assert.deepEqual(heals.reverse().map(e => e.amount), [1323,1323,1323,1323,317,1214,1323,1323]);
  assert.deepEqual(r.state.party.map(m => m.hp), [14004,8738,6859,6686]);
  const buff = r.state.actionState.statBuffs.find(b => b.frame === "chivalry");
  assert.equal(buff.status, "7724");
  assert.equal(buff.expiresOnTurn - r.state.turn, 4);
  const da = r.step().events;
  assert.equal(da.find(e => e.kind === "normal").attackCount, 2);
  assert.ok(da.some(e => e.abilityId === "chivalry"));
  assert.ok(!da.some(e => e.effect === "chivalry"));
});

test("Gizoku and Monk: triggered party healing scales with caster even for a low HP ally",()=>{
  const configure=d=>Object.assign(d.protagonist,{otherLimitBonusLevels:{"4":3}});
  const r=trial("140301",["203161"],20,[],configure);
  r.use("203161");
  Object.assign(r.state.party[1],{hp:1000,maxHp:5000});
  r.step(undefined,{},false,"upside");
  assert.equal(r.state.party[1].hp,2050);
  const m=trial("430301",["203041"],20,[],configure);
  m.setup.request.enemy.name="ユーズド・木人";
  m.state.enemy.attacks=true;
  m.use("class4-monk:fixed:1");
  m.state.actionState.weaponCasts.martialLevel=5;
  m.use("203041");
  m.state.actionState.enemyCt.current=3;
  Object.assign(m.state.party[1],{hp:1000,maxHp:5000});
  assert.equal(enemyTurn(m).party[1].hp,1525);
});

test("Doctor Life Saving: strictly below 25%, excluding fallen allies",()=>{
  for (const [hp,maxHp,active] of [[0,4000,false],[999,4000,true],[1000,4000,false],[1000,4001,true]]) {
    const r=trial("200301");
    Object.assign(r.state.party[1],{hp,maxHp});
    r.state.party[0].hp-=1000;
    const before=r.state.party[0].hp;
    r.step();
    assert.equal(r.state.party[0].hp>before,active);
    assert.equal(r.state.party[1].hp>hp,active);
  }
});

test("Doctor Life Saving: trial cap, floor, repeated triggers, missing HP and fallen allies",()=>{
  const run=trial("200301",[],20,[{...jobMain("1040105400"),level:1,uncapLevel:0}],d=>Object.assign(d.protagonist,{
    masterLevel:30,perfectionProofLevel:6,completedJobIds:[...healingJobs,"120401"],otherLimitBonusLevels:{"4":3,"90":3},
    memorialItems:{includeExtinctionCrestInLocalResults:true,items:{"9006":{enabled:true,level:25}}}
  }));
  const setHp=hp=>run.state.party.forEach((m,i)=>Object.assign(m,{hp:hp[i],maxHp:[18262,7750,7009,6795][i]}));
  const act=()=>{run.step();return run.state.party.map(m=>m.hp);};
  // T5 and T8 pre-heal HP for the attacked slots is reconstructed from the expected heal.
  setHp([15494,3006,2572,2638]);
  assert.deepEqual(act(),[15494,3006,2572,2638]);
  setHp([15494,3006,1136,2638]);
  assert.deepEqual(act(),[17618,4160,2180,3650]);
  // Turn 7: 819 HP was visible before healing. Turn 8: a KO doesn't block other recipients.
  setHp([17618,4160,2180,819]);
  assert.deepEqual(act(),[18262,5314,3224,1831]);
  setHp([15582,2235,268,0]);
  assert.deepEqual(act(),[17706,3389,1312,0]);
});

test("Primary Care and Secret Gear use caster modifiers on the selected target only",()=>{
  const setup=d=>Object.assign(d.protagonist,{otherLimitBonusLevels:{"4":3}});
  const r=trial("200301",["202691","200451"],20,[],setup);
  const care={kind:"weapon-ability",abilityId:"202691",characterSlot:1};
  r.use(care);
  for(let i=0;i<10;i++)r.step();
  Object.assign(r.state.party[1],{hp:1000,maxHp:20000});
  r.use("200451");
  r.use(care);
  assert.equal(r.state.party[1].hp,1000+10500+1000);
  const t=trial("260301",["202631"],20,[jobMain("1040108200")],setup);
  for(const member of t.state.party) Object.assign(member,{hp:1000,maxHp:10000});
  t.use({...commandUse("ex2-tormentor:fixed:1","medicine"),characterSlot:2});
  assert.deepEqual(t.state.party.map(m=>m.hp),[1000,1000,3100,1000]);
  t.use(commandUse("202631","medicineAll"));
  assert.deepEqual(t.state.party.map(m=>m.hp),[3100,3100,5200,3100]);
});

test("Shieldsworn trial: Attract Shout and Defender each restore 2391, only Valor gains an extra turn",()=>{
  const id="class4-shieldsworn:fixed:1";
  const r=trial("470301",["7233","3120","203461"],20,[{...jobMain("1040300900"),skillLevel:20}],
    d=>Object.assign(d.protagonist,{masterLevel:30,perfectionProofLevel:6,completedJobIds:[...healingJobs,"120401"],
      otherLimitBonusLevels:{"4":3,"90":3,"101":3},
      memorialItems:{includeExtinctionCrestInLocalResults:true,items:{"9006":{enabled:true,level:25}}}}));
  Object.assign(r.state.party[0],{hp:23652,maxHp:23652,charge:30});
  r.use("7233");
  assert.equal(r.state.party[0].hp,17818);
  r.use("203461");
  assert.equal(r.state.party[0].hp,20209);
  r.use(id);
  assert.equal(r.state.party[0].hp,20209);
  r.step();
  assert.equal(r.state.party[0].hp,22600);
  const ready=r.state.actionState.weaponCasts.readyOnTurn;
  assert.deepEqual([id,"7233","203461"].map(key=>ready[key]-r.state.turn),[6,7,5]);
  r.use("3120");
  assert.equal(r.state.party[0].hp,23652);
});

test("Shieldsworn trial: Medic and Inner Strength have the same cap, with uncapped ally heals",()=>{
  const r=trial("470301",["3050","3120"],20,[{...jobMain("1040300900"),skillLevel:20}],
    d=>Object.assign(d.protagonist,{masterLevel:30,perfectionProofLevel:6,completedJobIds:[...healingJobs,"120401"],
      otherLimitBonusLevels:{"4":3,"90":3,"101":3},
      memorialItems:{includeExtinctionCrestInLocalResults:true,items:{"9006":{enabled:true,level:25}}}}));
  [23652,9384,8619,8362].forEach((maxHp,i)=>Object.assign(r.state.party[i],{hp:[20827,0,2132,4313][i],maxHp}));
  r.use("3120");
  assert.deepEqual(r.state.party.map(m=>m.hp),[23218,0,4264,6425]);
  r.state.party[0].hp=19387;
  r.use("3050");
  assert.equal(r.state.party[0].hp,21778);
});

test("Lumberjack: a smaller special hit after Forest Bathing still triggers Woodcutter's Song",()=>{
  const r=windLumberjack([]);
  r.setup.request.enemy.name="ユーズド・木人";
  r.setup.request.enemy.attack=250;
  r.state.enemy.attacks=true;
  r.use("class4-lumberjack:fixed:1");
  r.state.actionState.enemyCt.current=3;
  r.state.party.forEach((m,i)=>Object.assign(m,{hp:5000,maxHp:17172,charge:i<3?100:0}));
  const req=buildBattleTurnRequest(r.setup,r.state,"downside",{secondsPerTurn:15,characters:{}},undefined,true);
  const turn=calculateBattleTurn(req);
  assert.ok(turn.forestBath);
  const next=applyGeneratedTurn(r.state,turn,[],{rollEnemyAttack:true,fixedMode:"normal"});
  assert.equal(next.events.filter(e=>e.note==="木こりのうた・被ダメージ時"&&e.amount===1593).length,4);
});

test("Sumo full auto: never cast a replacement by its old index, use the bout order once",()=>{
  const r=enterBout();
  const stale=fullAutoOrder(r.state.party,r.context).find(s=>s.key==="job/203541");
  assert.equal(stale.index,1);
  assert.equal(autoAction(r.state,r.context,stale),undefined);
  const slots=fullAutoOrder(r.state.party,r.context,true);
  assert.deepEqual(slots.map(s=>s.key),["job/bout-3","job/bout-4","job/bout-1"]);
  for(const slot of slots){
    const action=autoAction(r.state,r.context,slot);
    assert.equal(action.abilityId,slot.key.slice(4));
    r.use(action);
    assert.equal(autoAction(r.state,r.context,slot),undefined);
  }
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn["bout-2"],undefined);
  for(let i=0;i<4;i++)r.step();
  assert.ok(!r.state.actionState.weaponCasts.bout);
  assert.equal(autoAction(r.state,r.context,slots[0]),undefined);
});

test("Boogeyman: passive hiding before Infamy, solo fallback and full-party specials",()=>{
  function generate(solo=false,special=false,mode="downside"){
    const r=trial("170401");
    r.setup.request.enemy.name="ユーズド・木人";
    r.setup.request.enemy.attack=1000;
    r.state.enemy.attacks=true;
    if(solo) for(const m of r.state.party.slice(1))m.hp=0;
    if(special){
      r.use("class5-boogeyman:fixed:1");
      r.state.actionState.enemyCt.current=3;
    }
    const req=buildBattleTurnRequest(r.setup,r.state,mode,{secondsPerTurn:15,characters:{},
      reactionSettings:{target:mode==="normal"?"hostility":"0"}},undefined,false);
    const g=calculateBattleTurn(req,()=>0);
    const next=applyGeneratedTurn(r.state,g,[],{rollEnemyAttack:true,fixedMode:"normal",random:()=>0.9});
    return {attack:g.incomingAttack,lost:r.state.party[0].hp-next.party[0].hp,level:next.actionState.weaponCasts.infamy};
  }
  for(const mode of ["downside","normal"]){
    const normal=generate(false,false,mode);
    assert.deepEqual(normal.attack.probabilities.map(p=>p.slot),[1,2,3]);
    assert.notEqual(normal.attack.slot,0);
    assert.equal(normal.lost,0);
    assert.equal(normal.level,1);
  }
  const solo=generate(true);
  assert.equal(solo.attack.slot,0);
  assert.ok(solo.lost>0);
  const special=generate(false,true);
  assert.ok(special.lost>0);
  assert.equal(special.level,0);
});

test("Mariachi: matched main and auxiliary harps grant specialty for HP and damage without mutating profiles",async()=>{
  const {characterWeaponActor,prepareNormalAttackActor}=await import("../../../packages/calculator/character/characterNormalAttack.ts");
  const {matchesWeaponSkillActor}=await import("../../../packages/calculator/weapon/weaponSkillTarget.ts");
  const {calculateBattleHp}=await import("../../../packages/calculator/damage/common/battleHpCalculator.ts");
  const ally={slot:1,position:"front",masterId:"3040335000",attack:10000,hp:10000,elementCode:"4"};
  const main={position:"main",slot:1,elementCode:"1",weaponKindCode:"9"};
  const effect={kind:"normal-hp-up",target:{weaponKindCode:"9"},effectiveAmountPercent:20};
  for(const [job,changes,expected] of [["180401",{},true],["180401",{slot:3},false],["180401",{elementCode:"2"},false],
    ["180401",{weaponKindCode:"1"},false],["180301",{},false]]){
    const deck={protagonist:{job:{masterId:job},elementCode:"1"},summons:[],characters:[ally],
      weapons:[main,{...main,slot:2,position:"grid",...changes}],effectiveWeaponSkillEffects:[effect]};
    const actor=prepareNormalAttackActor({deck,battle:{turn:1,enemies:[]},attacker:{characterSlot:1}}).deck.protagonist;
    assert.equal(matchesWeaponSkillActor(actor,effect),expected);
    assert.equal(matchesWeaponSkillActor(actor,{...effect,protagonistOnly:true}),false);
    assert.equal(matchesWeaponSkillActor(actor,{...effect,target:{weaponKindCode:"10"}}),true);
    assert.equal(calculateBattleHp(deck).characters[0].result.weaponSkillHpPercent,expected?20:0);
    assert.deepEqual(characterWeaponActor(ally).allyTraits.weaponKinds,["10"]);
  }
});

test("Holy Saber trial: solo Phalanx II boosts full-HP normals for the cast turn only", () => {
  const r = trial("110201");
  r.use("class3-holy-saber:fixed:1");
  const stats = turn => applyStats(r.state.actionState, 0, turn)?.uniqueBuffPercent ?? 0;
  const base = 21659; // fitted from the unbuffed fire sword attacks on the wind dummy
  checkTrialNormals(base * (1 + stats(2) / 100), [20707,22699,22331,20663,22179,22483,22288,22396,20707,20728,20620]);
  checkTrialNormals(base * (1 + stats(1) / 100), [23397,22753,24469,23444,22777]);
});

test("Phalanx: only III grants resistance, only ML30 adds block and both jobs retain Aegis",()=>{
  for(const [job,fixed,ml] of [["110201","class3-holy-saber",0],["110301","class4-spartan",19],["110301","class4-spartan",30]]){
    const spartan=job==="110301";
    const r=trial(job,spartan?["302"]:[],20,[],d=>{if(ml)d.protagonist.masterLevel=ml;});
    r.use(fixed+":fixed:1");
    const effects=r.state.actionState;
    assert.equal(effects.statBuffs.filter(b=>b.frame==="phalanxResistance"&&b.amount===40).length,spartan?4:0);
    assert.equal(effects.statBuffs.filter(b=>b.frame==="phalanx"&&b.slot===0).length,1);
    assert.equal(Object.values(effects.allyBuffs).filter(b=>b["6083"]).length,ml===30?4:0);
    r.use(spartan?"302":fixed+":fixed:3");
    const hero=r.state.party[0];
    assert.equal(enemyTurn(r,{},1000).party[0].hp,hero.hp);
    assert.equal(enemyTurn(r,{},1000,true).party[0].hp,hero.hp-1000);
  }
});

test("Sumo salt: manual and end-of-turn heals use the caster's healing bonus",()=>{
  const r=enterBout();
  Object.assign(r.context.deck.protagonist,{otherLimitBonusLevels:{"4":3,"90":3,"101":3}});
  Object.assign(r.state.party[0],{maxHp:30000,hp:7000});
  r.use("bout-2");
  assert.equal(r.state.party[0].hp,8350);
  r.step();
  assert.equal(r.state.party[0].hp,9700);
});

test("Unpredictable: DA, TA and blind displace weaker effects in both orders",()=>{
  for(const [id,roll,weak,strong] of [["1520",2,"quickDA","randomDA"],["1520",2,"quickTA","randomTA"],["1410",4,"blind","randomBlind"]]){
    for(const first of [false,true]){
      const r=trial("150301",[id,"7290"]);
      if(first) r.use(id);
      r.step("7290",{},false,"normal",()=> (roll+.1)/9);
      if(!first) r.use(id);
      const active=r.state.actionState.weaponDebuffs.map(e=>e.kind);
      assert.ok(active.includes(strong),active.join(","));
      assert.ok(!active.includes(weak),active.join(","));
    }
  }
});

test("Boogeyman: repeated strikes keep hiding after the selected ally falls",async()=>{
  const {selectLowStrikeTarget}=await import("../../../packages/battle/lignoidAttack.ts");
  const slots=[1,2,3].map(slot=>({slot,percent:100/3}));
  for(const weighted of [false,true]){
    assert.equal(selectLowStrikeTarget([0,2,3],slots,1,weighted,()=>0),2);
    assert.equal(selectLowStrikeTarget([0],slots,1,weighted,()=>0),0);
  }
});

test("Unpredictable: charm overwrite is independent of action-denial chance",async()=>{
  const {planDebuffs}=await import("../../../packages/battle/weaponDebuffs.ts");
  for(const order of [["harpVoiceII","randomCharm"],["randomCharm","harpVoiceII"]]){
    const state={turn:1};
    const plan=planDebuffs({protagonist:{}},state,{enemy:{}},{},0,"upside",()=>0,new Map(),new Set());
    for(const kind of order) plan.applyJobDebuff(kind);
    assert.deepEqual(state.weaponDebuffs.map(b=>b.kind),["randomCharm"]);
  }
});

function panaceaTrial(companion, extra = false) {
  const staff = {...jobMain("1040418200"),skillLevel:20};
  const prayer = {...jobMain("1040422200",companion ? 2 : 3),skillLevel:20};
  const sword = {...jobMain("1040022000",2),skillLevel:15};
  return trial("120401",["201741"],20,companion ? [staff,prayer] : extra ? [staff,sword,prayer] : [staff,sword],
    d=>Object.assign(d.protagonist,{completedJobIds:[...healingJobs,"120401"],otherLimitBonusLevels:{"4":3,"90":3},
      memorialItems:{includeExtinctionCrestInLocalResults:true,items:{"9006":{enabled:true,level:25}}}}));
}

test("Panacea trial: only a companion staff changes the 6900 healing cap to 8050",()=>{
  for(const [paired,maxHp,before,after] of [[false,23486,15475,22375],[true,22623,11812,19862]]){
    const r=panaceaTrial(paired,true);
    Object.assign(r.state.party[0],{maxHp,hp:before});
    Object.assign(r.state.party[3],{maxHp:18655,hp:2972});
    r.use("class5-panacea:fixed:1");
    assert.equal(r.state.party[0].hp,after);
    assert.equal(r.state.party[3].hp,2972+after-before);
  }
});

test("Panacea trial: flat 150 scales with 54% healing, manual and reactive casts keep separate timers",()=>{
  const r=panaceaTrial(false);
  const id="class5-panacea:fixed:1";
  r.setup.request.enemy.name="ユーズド・木人";
  r.step();
  Object.assign(r.state.party[0],{maxHp:13668,hp:5625});
  r.use("201741");
  r.use(id);
  assert.equal(r.state.party[0].hp,12170);
  assert.equal(r.state.actionState.weaponCasts.therapy,2);
  r.step();r.step();
  r.state.actionState.enemyCt.current=3;
  Object.assign(r.state.party[0],{maxHp:13668,hp:5625});
  const next=enemyTurn(r,{},100,true);
  assert.equal(next.events.find(e=>e.note?.includes("セラプティク")&&e.kind==="heal"&&e.target===next.party[0].name)?.amount,6545);
  assert.equal(next.actionState.weaponCasts.therapy,1);
  assert.equal(next.actionState.weaponCasts.readyOnTurn[id]-next.turn,2);
});

test("Panacea trial: autorevive restores 17420 of 22623 HP and preserves full charge",()=>{
  const r=panaceaTrial(true);
  Object.assign(r.state.party[0],{maxHp:22623,hp:1182,charge:100});
  const next=enemyTurn(r,{reactionSettings:{target:"0"}},100000,true);
  assert.equal(next.party[0].hp,17420);
  assert.equal(next.party[0].charge,100);
  assert.equal(next.actionState.weaponCasts.autoRevive,false);
});

function minstrelTrial(weapon, max) {
  const r = trial("180101", [], 20, [jobMain(weapon)], d => Object.assign(d.protagonist, {
    elementCode: "1", completedJobIds: [...healingJobs, "120401"],
    memorialItems: { includeExtinctionCrestInLocalResults: true, items: {
      "9009": { enabled: true, level: 18 }, "9006": { enabled: true, level: 25 },
    } },
  }));
  r.state.party.forEach((p, i) => Object.assign(p, { hp: 1000, maxHp: max[i] }));
  r.use("class2-minstrel:fixed:3");
  const tick = () => {
    const before = r.state.party.map(p => p.hp);
    r.step();
    return r.state.party.map((p, i) => p.hp - before[i]);
  };
  return { tick, overture: () => r.use("class2-minstrel:fixed:1") };
}

test("Minstrel Song trial: Overture changes a running song, rounding each recipient after bonuses", () => {
  const { tick, overture } = minstrelTrial("1040805100", [6862, 5735, 5177, 4963]);
  assert.deepEqual(tick(), [345, 339, 259, 249]);
  overture();
  for (let turn = 2; turn <= 4; turn++) assert.deepEqual(tick(), [414, 425, 337, 323]);
  assert.deepEqual(tick(), [345, 339, 259, 249]);
  assert.deepEqual(tick(), [0, 0, 0, 0]);
});

test("Minstrel Song trial: dagger caps at two different HP totals with a healing ring and crest", () => {
  const low = minstrelTrial("1040118000", [7017, 5838, 5271, 5057]);
  assert.deepEqual(low.tick().slice(0, 2), [173, 204]);
  low.overture();
  assert.deepEqual(low.tick(), [190, 225, 174, 167]);
  const high = minstrelTrial("1040118000", [8759, 7247, 6646, 6389]);
  assert.deepEqual(high.tick(), [173, 204, 173, 173]);
  high.overture();
  assert.deepEqual(high.tick(), [190, 225, 190, 190]);
});

test("Minstrel Song trial: Warlock HP 6428 to 6959 and Sage 10014 to 10227 without caster bonuses leaking to allies",()=>{
  for(const [job,weapon,maxHp,hp,tick] of [["130301","1040105400",12262,6428,177],["120301","1040201500",13991,10014,213]]){
    const r=trial(job,["152"],20,[jobMain(weapon)],d=>Object.assign(d.protagonist,{masterLevel:30,perfectionProofLevel:6,
      completedJobIds:[...healingJobs,"120401"],memorialItems:{includeExtinctionCrestInLocalResults:true,items:{"9006":{enabled:true,level:25}}}}));
    Object.assign(r.state.party[0],{hp,maxHp});
    Object.assign(r.state.party[1],{hp:1000,maxHp:10000});
    r.use("152");
    for(let n=1;n<=6;n++){
      r.step();
      assert.equal(r.state.party[0].hp,hp+Math.min(n,5)*tick);
      assert.equal(r.state.party[1].hp,1000+Math.min(n,5)*204);
    }
  }
});

test("Warlock trial: Arcane Field attacks at zero remaining charge after an ougi, then disappears",()=>{
  const r=trial("130301",["202891"],20,[jobMain("1040105400")]);
  r.use("202891");
  r.state.party[0].charge=100;
  r.step(undefined,{},true);
  assert.equal(r.state.party[0].charge,0);
  assert.equal(r.state.events.filter(e=>e.note.includes("魔術結界・ターン終了時")&&e.amount>0).length,6);
  assert.ok(!r.state.actionState.statBuffs.some(b=>b.frame==="arcane"));
});

test("Elysian trial: Minstrel Song, Revitalize and Concludere use separate cap ceilings on each tick",()=>{
  const r=trial("180301",["152","3334","7233"],20,[{...harpGrid[0],weaponId:"1040802300",level:100,uncapLevel:3,skillLevel:1}],d=>Object.assign(d.protagonist,{
    masterLevel:30,perfectionProofLevel:6,completedJobIds:[...healingJobs,"120401"],otherLimitBonusLevels:{"4":3},
    memorialItems:{includeExtinctionCrestInLocalResults:true,items:{"9006":{enabled:true,level:25}}},
  }));
  Object.assign(r.state.party[0],{hp:8436,maxHp:14270,charge:100});
  Object.assign(r.state.party[1],{hp:1000,maxHp:10000});
  r.use("152");
  for(const [index,hp] of [8808,9491,10311,11131,11951,12324].entries()){
    if(index===1) r.use("3334");
    if(index===2) r.use("class4-elysian:fixed:1");
    r.step();
    assert.equal(r.state.party[0].hp,hp,"end of T"+(index+1));
  }
  // Ally with 18% from a ring and the same crest, without MC completion bonuses.
  assert.equal(r.state.party[1].hp,1000+408+408+340+3*(489+408)+408);
});


test("Blood Sword trial: Dark Fencer heals 590, Chaos Ruler heals 797 once per action for three turns",()=>{
  for(const boosted of [false,true]){
    const r=trial(boosted?"150301":"150201",["6220"],20,[jobMain("1040105400")],d=>Object.assign(d.protagonist,{
      ...(boosted?{masterLevel:30,otherLimitBonusLevels:{"4":3,"90":3,"101":3}}:{}),
      completedJobIds:[...healingJobs,"120401"],
      memorialItems:{includeExtinctionCrestInLocalResults:true,items:{"9006":{enabled:true,level:25}}},
    }));
    r.use("6220");
    Object.assign(r.state.party[0],boosted?{hp:6495,maxHp:12329}:{hp:3881,maxHp:4529});
    const expected=boosted?[7292,8089,8886,8886]:[4471,3697];
    for(const [n,hp] of expected.entries()){
      if(!boosted && n===1) r.state.party[0].hp=3107;
      const ca=boosted?n===0:n===1;
      r.state.party[0].charge=ca?100:0;
      const req=buildBattleTurnRequest(r.setup,r.state,"downside",{secondsPerTurn:15,characters:{}},undefined,ca);
      const g=calculateBattleTurn(req);
      const packets=Array.from({length:ca||!boosted?1:3},()=>({
        kind:ca?"charge-attack":"damage",actorPosition:0,damage:50000,
        ...(g.activeDrainSlots?.includes(0)?{drainAction:1}:{}),
      }));
      Object.assign(r.state,applyGeneratedTurn(r.state,g,packets));
      assert.equal(r.state.party[0].hp,hp);
    }
  }
});


test("Original Sin: Blood Sword, Uprising, seal immunity and CA require Chaos Ruler main hand",()=>{
  const make=(emblem,slot=1)=>trial("150301",["6220","977","1300"],20,[
    ...(slot===2?[jobMain("1040105400")]:[]),{...jobMain("1040013500",slot),emblem}]);
  const divine=make("天聖");
  divine.use("6220");
  const rows=divine.state.actionState.statBuffs;
  assert.deepEqual(rows.filter(b=>b.frame==="jobDrain").map(b=>b.amount),[1000,1000,1000,1000]);
  assert.equal(rows.filter(b=>b.frame==="bloodStrength").length,4);
  divine.state.party[0].charge=100;
  const ca=divine.step(undefined,{debuffSettings:{incomingKind:"abilitySeal"}},true);
  assert.equal(ca.trainingDebuff.immunity,"奸雄の賦性");
  assert.equal(ca.events.find(e=>e.kind==="charge-attack").name,"変幻自在");
  assert.equal(multiattackBuffs(divine.state.actionState,1,2).da,30);
  assert.equal(multiattackBuffs(divine.state.actionState,0,3).ta,20);
  assert.equal(multiattackBuffs(divine.state.actionState,0,4).ta,0);
  for(const [emblem,slot,boost] of [["魔獄",1,true],["天聖",2,false],["英勇",1,false]]){
    const r=make(emblem,slot);
    r.state.party[1].charge=10;
    r.use({kind:"weapon-ability",abilityId:"977",characterSlot:1});
    assert.equal(r.state.party[1].charge,boost?40:10);
    r.use("6220");
    assert.deepEqual(r.state.actionState.statBuffs.filter(b=>b.frame==="jobDrain").map(b=>b.amount),[500]);
    // 100 base + 24 job growth + 5 passive, at 50% resistance: 64.5% or 69.5%.
    r.step("1300",{debuffSettings:{enemyResistance:50}},false,"normal",()=>.67);
    assert.equal(!!r.state.actionState.weaponDebuffs?.some(b=>b.kind==="poison"),slot===1,emblem);
  }
  const other=trial("150201",["6220"],20,[{...jobMain("1040013500"),emblem:"天聖"}]);
  other.use("6220");
  assert.deepEqual(other.state.actionState.statBuffs.filter(b=>b.frame==="jobDrain").map(b=>b.amount),[500]);
});

test("Helmwige: both spear and axe effects, per-recipient charge boost and ally-only Dance of Zeal echo",()=>{
  const make=emblem=>trial("190301",emblem==="天聖"?["9532","200111"]:["9531"],20,[{...jobMain("1040210000"),emblem}]);
  const r=make("天聖");
  r.use("9532");
  r.use("200111");
  for(const frame of ["swanCritical","swanCharge","jobDrain","jomsAccuracy","higanStrength","higanEnmity"])
    assert.equal(r.state.actionState.statBuffs.filter(b=>b.frame===frame).length,4,frame);
  r.state.party[0].charge=100;
  for(const p of r.state.party.slice(1))p.charge=0;
  const ca=r.step(undefined,{},true);
  assert.equal(ca.events.find(e=>e.kind==="charge-attack").name,"光芒一閃");
  assert.deepEqual(r.state.actionState.statBuffs.filter(b=>b.frame==="swanCharge").map(b=>b.slot),[1,2,3]);
  assert.equal(multiattackBuffs(r.state.actionState,0,2).ta,100);
  assert.equal(multiattackBuffs(r.state.actionState,0,3).ta,0);
  r.step();
  const echo=make("魔獄");
  echo.use("9531");
  assert.deepEqual(echo.state.actionState.statBuffs.filter(b=>b.frame==="partyEcho").map(b=>[b.slot,b.amount]),[[1,30],[2,30],[3,30]]);
});

test("Wasserspeier: each element boosts Blade Swap II and unlocks Diptych only with Divinity",()=>{
  for(let element=1;element<=6;element++){
    const id="1040018"+element+"00";
    const r=trial("300301",["200551"],20,[{...jobMain(id),emblem:"天聖"},jobMain(id,2)],d=>{d.protagonist.elementCode=String(element)});
    r.state.party[0].charge=70;
    r.use("class4-chrysaor:fixed:1");
    assert.equal(r.state.party[0].charge,100,id);
    const cast=r.step(undefined,{},true).events.find(e=>e.kind==="charge-attack"&&!e.actorPosition);
    assert.equal(cast.damage.trace.damageContributions.bladeSwap,30);
    assert.equal(cast.damage.trace.capContributions.bladeSwap,15);
    r.state.party[0].charge=20;
    r.use("200551");
    assert.equal(r.state.party[0].charge,0);
  }
  const wind="1040018400";
  const r=trial("300301",["200551"],20,[jobMain(wind),{...jobMain(wind,2),emblem:"天聖"}]);
  assert.throws(()=>r.use("200551"),/3ターン/);
  for(let n=1;n<=6;n++){
    r.state.party[0].charge=100;
    r.step(undefined,{},true);
    assert.equal(applyStats(r.state.actionState,0,r.state.turn).uniqueBuffPercent,Math.min(50,n*10));
  }
});

test("Ipetam: only SSR main hand boosts Delay after rolling its job-specific multiplier",()=>{
  for(const [job,base] of [["150001",1],["150101",1],["150201",2],["150301",3]]){
    for(const [id,slot,boost] of [["1030102800",1,false],["1040104400",1,true],["1040104400",2,false]]){
      const r=trial(job,[],20,[...(slot===2?[jobMain("1040105400")]:[]),jobMain(id,slot)],d=>{
        if(id==="1030102800")d.protagonist.elementCode="6";
      });
      const e=r.use(r.context.protagonistAbilities[0].id).find(e=>e.kind==="manual-ability");
      assert.equal(e.damage.trace.intrinsicMultiplier,boost?base*11/10:base,job);
    }
  }
});


test("Hermit trial: Ether Blast II raises an existing Flap from Lv1 to Lv2 without refreshing it",()=>{
  const blast="class3-hermit:fixed:1";
  for(const flap of [false,true]){
    const r=trial("130201",["852"]);
    if(flap)r.use("852");
    const hit=r.use(blast).find(e=>e.kind==="manual-ability");
    assert.ok(hit.damage);
    const bane=r.state.actionState.weaponDebuffs?.find(d=>d.kind==="aetherBane");
    assert.equal(bane?.count,flap?2:undefined);
    if(flap){
      assert.equal(bane.expiresAt,180);
      assert.match(r.state.enemy.debuffs.find(d=>d.name?.includes("フラップ")).name,/次.*フラップ/);
    }
  }
});

test("Forged weapons: charge damage stages, gauge refund and elemental upgrades only",async()=>{
  const {resolveWeaponChargeAttack}=await import("../../../packages/calculator/weapon/weaponChargeProfiles.ts");
  for(const [job,pattern,frame] of [["150301",/^イペタム/,"ipetamAccuracy"],["120301",/^ニルヴァーナ/,"nirvanaHealing"],["250201",/^カピラヴァストゥ/,null]]){
    const series=weapons.filter(w=>pattern.test(w.name));
    assert.equal(series.length,9);
    for(const {weaponId,name,elementCode} of series){
      const replica=name.endsWith("レプリカ"), elemental=name.includes("・")&&!replica&&!name.endsWith("リビルド");
      const profile=resolveWeaponChargeAttack({masterId:weaponId});
      assert.equal(profile.multiplier,replica?3.5:name.includes("・")?5:4.5,name);
      if(elemental&&elementCode!=="4")continue;
      const r=trial(job,[],20,[jobMain(weaponId)],d=>d.protagonist.elementCode=elementCode);
      const hero=r.state.party[0];
      hero.charge=100;
      hero.hp=100;
      const t=r.step(undefined,{},true);
      assert.equal(t.events.find(e=>e.kind==="charge-attack").name,profile.name);
      assert.equal(r.state.party[0].charge,replica?0:20,name);
      if(frame){
        const buffs=(r.state.actionState.statBuffs??[]).filter(b=>b.frame===frame);
        assert.deepEqual(buffs.map(b=>[b.slot,b.amount,b.expiresOnTurn]),elemental?[[0,job==="150301"?10:25,5]]:[],name);
      }else assert.equal(r.state.party[0].hp>100,elemental,name);
    }
  }
});

test("Kapilavastu: Mystic converts all gauge, only SSR improves Splitting Spirit; grid copies do neither",()=>{
  for(const [id,slot,rate,cost] of [["1030404100",1,8,5834],["1040406000",1,8,4667],["1040406500",1,8,4667],["1040406500",2,10,5834]]){
    for(const gauge of [59,60,67,68]){
      const r=trial("250201",[],20,[...(slot===2?[jobMain("1040416800")]:[]),jobMain(id,slot)],d=>{
        d.protagonist.hpOverride=20000;
        if(slot===1)d.protagonist.elementCode=weapons.find(w=>w.weaponId===id).elementCode;
      });
      r.state.party[0].charge=gauge;
      r.use("ex1-kenja:fixed:2");
      assert.equal(r.state.party[0].charge,0);
      assert.equal(r.state.actionState.weaponCasts.mystic.mp,Math.round(gauge/rate));
      r.state.party[0].charge=30;
      const before=r.state.party[0].hp;
      r.use("ex1-kenja:fixed:3");
      assert.equal(r.state.party[0].charge,100);
      assert.equal(before-r.state.party[0].hp,cost);
    }
  }
});

test("Nirvana: Heal All gains 500 before cap modifiers. SSR grants one removable revive without stacking Heavenly Call",()=>{
  for(const [id,ml,cap,revive] of [
    ["1030401900",0,4200,false],["1040402800",0,4200,true],["1040404900",30,6600,false],["1040411900",0,4200,true],["1040411900",30,7000,false],
  ]){
    const r=trial("120301",["3120"],20,[jobMain(id)],d=>Object.assign(d.protagonist,{
      elementCode:weapons.find(w=>w.weaponId===id).elementCode,masterLevel:ml
    }));
    assert.equal(r.use("3120").find(e=>e.effect==="party-heal").value,1800);
    assert.ok(!r.state.actionState.statBuffs?.some(b=>b.frame==="reincarnation"));
    assert.equal(r.use(sageId).find(e=>e.effect==="party-heal").value,cap,id);
    assert.equal(!!r.state.actionState.statBuffs?.some(b=>b.frame==="reincarnation"),revive,id);
    const after=enemyTurn(r,{},999999);
    assert.equal(after.party[0].hp>0,revive||ml===30,id);
    assert.equal(after.events.some(e=>e.actor==="武器の自動復活"),revive);
    if(after.party[0].hp){
      Object.assign(r.state,after);
      assert.equal(enemyTurn(r,{},999999).party[0].hp,0);
    }
  }
});

test("Hallowed Pilgrimage: White Wall changes only with Divinity, charge heals then revitalize heals or charges",()=>{
  for(const emblem of ["英勇","天聖","魔獄"]){
    const r=trial("120301",["752"],20,[{...jobMain("1040411900"),emblem}]);
    r.use("752");
    assert.equal(r.state.actionState.weaponCasts.readyOnTurn["752"],emblem==="天聖"?7:8);
    assert.ok(r.state.party.every(m=>m.shield?.amount===(emblem==="天聖"?2000:1500)));
    r.state.party[0].charge=100;
    r.state.party[0].hp=1;
    const t=r.step(undefined,{},true);
    assert.equal(t.events.find(e=>e.effect==="party-heal").value,840);
    assert.equal(r.state.party[0].hp,1081);
    assert.equal(r.state.party[0].charge,0);
    assert.equal(r.state.actionState.statBuffs.filter(b=>b.frame==="revitalise"&&b.expiresOnTurn===5).length,4);
    r.state.party[0].hp=r.state.party[0].maxHp;
    r.state.party[0].charge=100;
    r.step(undefined,{},true);
    assert.equal(r.state.party[0].charge,10);
  }
});

test("Hallowed Pilgrimage: resistance is personal, Holy Spike guards the party only from elemental damage",()=>{
  const run=(emblem)=>trial("120301",["4001"],20,[{...jobMain("1040411900"),emblem}]);
  const setup=(target)=>({reactionSettings:{target},debuffSettings:{incomingChance:100}});
  const chance=(emblem,target)=>run(emblem).step(undefined,setup(target)).incomingAttack.incomingChance;
  assert.equal(chance("英勇","0"),chance("天聖","0")-25);
  assert.equal(chance("英勇","1"),chance("天聖","1"));
  for(const target of ["0","1"]){
    for(const [emblem,spike,plain,expected] of [["魔獄",true,false,900],["魔獄",false,false,1000],["英勇",true,false,1000],["魔獄",true,true,1000]]){
      const r=run(emblem);
      if(spike)r.step("4001",{},false,"upside");
      const before=r.state.party[Number(target)].hp;
      const next=enemyTurn(r,setup(target),1000,plain);
      assert.equal(before-next.party[Number(target)].hp,expected,emblem+" "+target);
    }
  }
});

test("Nirvana: enemy dispel can remove the weapon revive while Heavenly Call remains protected",()=>{
  for(const ml of [0,20]){
    const r=trial("120301",[],20,[jobMain("1040404900")],d=>d.protagonist.masterLevel=ml);
    r.use(sageId);
    r.step();
    incomingDispel(r.state,r.state.party[0],"downside",()=>0);
    assert.ok(!r.state.actionState.statBuffs.some(b=>b.frame==="reincarnation"));
    assert.equal(enemyTurn(r,{},999999).party[0].hp>0,ml===20);
  }
});

test("Full auto: mastered Charm stays active on T3 but manual cancellation still works",()=>{
  const key="ex2-black-cat-sorcerer:fixed:1";
  for(const masterLevel of [29,30]){
    const r=trial("250301",[],20,[jobMain("1040422200")],d=>d.protagonist.masterLevel=masterLevel);
    const slot=fullAutoOrder([r.state.party[0]],r.context).find(s=>s.key==="job/"+key);
    const action=()=>autoAction(r.state,r.context,slot);
    assert.equal(action()?.abilityId,key);
    r.use(key);
    r.step();
    assert.equal(action(),undefined);
    r.step();
    assert.equal(r.state.actionState.weaponCasts.mystic.mp,11);
    assert.equal(action()?.abilityId,masterLevel===30?undefined:key);
    r.use(key);
    assert.equal(r.state.actionState.weaponCasts.mystic.active,false);
    r.step();
    r.step();
    assert.equal(action()?.abilityId,key);
  }
});

test("Full auto: Kengo Insight is a zero-turn toggle even before the first activation",()=>{
  const r=trial("220301",["202231"],20,[jobMain("1040908800")]);
  const slot=fullAutoOrder([r.state.party[0]],r.context).find(s=>s.key==="job/202231");
  for(const attacks of [false,true]){
    const action=autoAction(r.state,r.context,slot);
    assert.equal(action?.abilityId,"202231");
    r.step(action);
    assert.equal(r.step().events.some(e=>!e.actorPosition&&e.kind==="normal"),attacks);
  }
});

test("Nekomancer trial: ML30 Charm has two turns of cooldown and survives an ougi until the next upkeep",()=>{
  const key="ex2-black-cat-sorcerer:fixed:1";
  const r=trial("250301",[],20,[jobMain("1040422200")],d=>d.protagonist.masterLevel=30);
  const magic=()=>r.state.actionState.weaponCasts.mystic;
  r.use(key);
  assert.deepEqual(magic(),{mp:15,active:true});
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn[key],3);
  assert.throws(()=>r.use(key),/再使用待ち/);
  r.step();
  assert.deepEqual(magic(),{mp:13,active:true});
  assert.throws(()=>r.use(key),/再使用待ち/);
  r.step();
  assert.deepEqual(magic(),{mp:11,active:true});
  for(const m of r.state.party){
    m.charge=m.slot?0:100;
    m.hp=1;
    m.debuffs=[{name:"a",expiresOnTurn:10},{name:"b",expiresOnTurn:10}];
  }
  const t=r.step(undefined,{},true);
  assert.deepEqual(t.events.filter(e=>e.kind==="effect"&&e.name.startsWith("狂風の獄")).map(e=>e.effect),
    ["party-shield","party-clear","party-heal"]);
  for(const m of r.state.party){
    assert.equal(m.shield?.amount,2000);
    assert.equal(m.shield.expiresOnTurn,6);
    assert.equal(m.debuffs.length,1);
    assert.ok(m.hp>1);
  }
  assert.deepEqual(magic(),{mp:1,active:true});
  r.step();
  assert.deepEqual(magic(),{mp:1,active:false});
  r.use(key);
  assert.deepEqual(magic(),{mp:1,active:true});
  r.step();
  assert.deepEqual(magic(),{mp:1,active:false});
  assert.ok(!r.state.actionState.statBuffs.some(b=>b.frame==="stanceEnd"));
});

test("Lunatic Broom: two MP per turn, five after ougi, bravery gauge and Charm regen",()=>{
  const key="ex2-black-cat-sorcerer:fixed:1";
  for(const emblem of ["英勇","魔獄","天聖"]){
    const r=trial("250301",[],20,[{...jobMain("1040413700"),emblem}],d=>d.protagonist.masterLevel=30);
    r.use(key);
    r.state.party[1].hp=1;
    r.step();
    assert.deepEqual(r.state.actionState.weaponCasts.mystic,{mp:14,active:true});
    assert.equal(r.state.party[1].hp,emblem==="魔獄"?178:1);
    for(const m of r.state.party)m.charge=m.slot?0:100;
    const t=r.step(undefined,{},true);
    assert.equal(t.events.find(e=>e.kind==="charge-attack").name,"乱雑無章");
    assert.equal(r.state.party[0].charge,emblem==="英勇"?26:22);
    assert.deepEqual(r.state.actionState.weaponCasts.mystic,{mp:5,active:true});
  }
});

test("Lunatic Broom: divinity counts the recipient of the ally skill and ignores the caster’s own skill",()=>{
  const r=trial("250301",[],20,[{...jobMain("1040413700"),emblem:"天聖"}]);
  r.use({kind:"wind-ability",characterSlot:1,abilityId:"222331"});
  assert.equal(r.state.actionState.weaponCasts.mystic.mp,0);
  r.use({kind:"wind-ability",characterSlot:1,abilityId:"222341",targetSlot:0});
  assert.equal(r.state.actionState.weaponCasts.mystic.mp,1);
  r.use("ex2-black-cat-sorcerer:fixed:1");
  assert.equal(r.state.actionState.weaponCasts.mystic.mp,1);
});

test("Lunatic Broom: War Eternal restores one MP only to a dark MC with Divinity", () => {
  for (const [weapon,elementCode,emblem,mp] of [["1040413900","6","天聖",1],["1040413700","4","天聖",0],["1040413900","6","魔獄",0]]) {
    const r = trial("250301",[],20,[{...jobMain(weapon),emblem}],d => {
      d.protagonist.elementCode = elementCode;
      Object.assign(d.characters[1],{characterId:"3040456000",elementCode:"6"});
    });
    const cast = ability => r.use({kind:"ilsa-ability",characterSlot:2,ability});
    cast(3);
    assert.equal(r.state.actionState.weaponCasts.mystic.mp,0);
    const events = cast(1);
    assert.equal(r.state.actionState.weaponCasts.mystic.mp,mp);
    assert.equal(events.some(e => e.name.includes("天聖 MP＋1")),mp===1);
  }
});

test("Tetrastreamer: independent end-turn circle, a two-turn seal and spell cooldown reductions",()=>{
  const key="ex2-magic-warrior:fixed:1";
  const r=trial("210301",["200431"],20,[{...jobMain("1040910600"),emblem:"魔獄"}],d=>d.protagonist.masterLevel=30);
  r.state.party[0].charge=0;
  r.use(commandUse(key,"→→"));
  const circles=()=>r.state.actionState.weaponCasts.circles;
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn[key],4);
  r.use("200431");
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn[key],2);
  assert.deepEqual(circles(),[2,2,0,2,0,0]);
  circles().fill(0);
  r.state.party[0].charge=100;
  const hit=r.step(undefined,{},true,"upside");
  assert.equal(hit.reactiveSeal.damage.trace.intrinsicMultiplier,2);
  assert.deepEqual(circles(),[1,0,0,1,0,0]);
  assert.ok(r.state.events.some(e=>e.note?.includes("リアクティブシール")));
  assert.ok(r.step().reactiveSeal);
  assert.deepEqual(circles(),[2,0,0,1,0,0]);
  assert.equal(r.step().reactiveSeal,undefined);
  assert.deepEqual(circles(),[2,0,0,1,0,0]);
});

test("Tetrastreamer: Humanity follows matching elemental buffs and Divinity scales with circle count",()=>{
  const begin=emblem=>{
    const r=trial("210301",[],20,[{...jobMain("1040910600"),emblem}]);
    r.step();
    return r;
  };
  const r=begin("英勇");
  r.state.actionState.weaponCasts.circles=[0,0,0,2,0,0];
  r.use(commandUse("ex2-magic-warrior:fixed:1","→→"));
  const echoes=()=>r.step().events.filter(e=>e.kind==="normal"&&e.tetraEcho).map(e=>e.actorPosition);
  for(let i=0;i<3;i++)assert.deepEqual(echoes(),[0,1,2,3]);
  assert.deepEqual(echoes(),[]);
  const d=begin("天聖");
  d.state.actionState.weaponCasts.circles=[2,2,2,2,2,0];
  const hero=d.step().events.find(e=>e.kind==="normal"&&!e.actorPosition);
  assert.equal(hero.attackCount,3);
  assert.ok(!hero.tetraEcho);
});

test("Avenger: Rage extends the owner's attack only and cuts cooldown from SSR onward",()=>{
  for(const [weapon,ready] of [["1030301900",6],["1040303900",5]]) {
    const r=trial("100301",["9292"],20,[jobMain(weapon)]);
    r.state.party[0].charge=30;
    r.use("9292");
    const turns=frame=>r.state.actionState.statBuffs.filter(b=>b.frame===frame).map(b=>b.expiresOnTurn);
    assert.deepEqual(turns("singleAttack"),[5,4,4,4]);
    assert.deepEqual(turns("cap"),[4,4,4,4]);
    assert.equal(r.state.actionState.weaponCasts.readyOnTurn["9292"],ready);
    r.step();
  }
});

test("Berserker Barrage: zero-cost Rage, party Power Raise and separate Burst / CA buffs",()=>{
  const begin=emblem=>trial("100301",["9292","462"],20,[{...jobMain("1040308700"),emblem}],d=>d.protagonist.masterLevel=30);
  const r=begin("魔獄");
  r.state.party[0].charge=0;
  r.use("9292");
  assert.equal(r.state.party[0].charge,0);
  const party=begin("天聖");
  party.use("462");
  assert.deepEqual(party.state.actionState.statBuffs.filter(b=>b.frame==="powerRaise").map(b=>b.slot),[0,1,2,3]);
  party.step();
  const b=begin("英勇");
  b.use("class4-berserker:fixed:1");
  assert.equal(b.state.actionState.statBuffs.find(b=>b.frame==="barrageBurst").expiresOnTurn,2);
  const trace=b.step(undefined,{},true).events.find(e=>e.kind==="charge-attack"&&!e.actorPosition).damage.trace;
  assert.equal(trace.damageContributions.burstCharge,20);
  assert.equal(trace.capContributions.burstCharge,10);
  assert.deepEqual(b.state.actionState.statBuffs.filter(b=>b.frame==="barrageCap").map(b=>b.expiresOnTurn),[5,5,5,5]);
  b.step();
});

test("Keraunos: boost before single-target correction, Focus cap and penalty removal",()=>{
  const r=trial("130201",[],20,[jobMain("1040405600")]);
  for(const amount of [130,260,300]){
    if(amount>130){r.step();r.step();}
    r.use("class3-hermit:fixed:3");
    assert.equal(r.state.actionState.statBuffs.some(b=>b.frame==="defensePenalty"),false);
    assert.equal(r.state.actionState.statBuffs.find(b=>b.frame==="focus").amount,amount);
  }
  const trace=r.use("class3-hermit:fixed:1").find(e=>e.kind==="manual-ability").damage.trace;
  assert.equal(trace.focusPercent,300);
  assert.equal(trace.intrinsicMultiplier,6);
  r.state.party[0].charge=100;
  r.step(undefined,{},true);
  assert.equal(r.state.actionState.statBuffs.find(b=>b.frame==="forgedDamage").amount,30);
});

test("Demonic Longstaff: personal superior echo, extended Chaser, defense down and party CA bonus",()=>{
  const r=trial("130301",["467"],20,[{...jobMain("1040412500"),emblem:"魔獄"}]);
  r.use("467");
  r.use("class4-warlock:fixed:1");
  assert.deepEqual(r.state.actionState.statBuffs.filter(b=>b.frame==="partyEcho").map(b=>b.expiresOnTurn),[6,6,6,6]);
  for(let i=0;i<4;i++)assert.deepEqual(r.step().events.filter(e=>e.kind==="normal"&&e.calculation.demonicEcho).map(e=>e.actorPosition),i<3?[0]:[]);
  const d=trial("130301",["2081"],20,[{...jobMain("1040412500"),emblem:"天聖"}]);
  d.step("2081",{},false,"upside");
  assert.ok(d.state.actionState.weaponDebuffs.some(e=>e.kind==="armorDefenseII"));
  d.state.party[0].charge=100;
  d.step(undefined,{},true);
  assert.deepEqual(d.state.actionState.statBuffs.filter(b=>b.frame==="demonicCap").map(b=>b.amount),[10,10,10,10]);
  d.step();
});


test("Bounty weapon ougis: Oliver one, Storyteller three, never an extra roll from the weapon itself",()=>{
  for(const [id,n,gauge] of [["1030501700",0,0],["1040501600",0,20],["1040502700",0,20],["1040503100",1,20],["1040508300",3,0]]){
    const r=trial("140301",[],20,[jobMain(id)]);
    r.state.party[0].charge=100;
    const x=r.step(undefined,{},true,"upside");
    assert.equal(r.state.enemy.bounty??0,n,id);
    assert.equal(r.state.party[0].charge,gauge,id);
    assert.equal(x.events.filter(e=>e.effect==="bounty").length,Number(n>0));
    r.step();
  }
  const immune=trial("140301",[],20,[jobMain("1040508300")]);
  immune.state.party[0].charge=100;
  immune.step(undefined,{reactionSettings:{bountyResistance:100}},true,"upside");
  assert.equal(immune.state.enemy.bounty??0,0);
});

test("Storyteller: Devilry rolls per normal action, Humanity affects break and mode bar",()=>{
  const start=emblem=>trial("140301",[],20,[{...jobMain("1040508300"),emblem}]);
  const r=start("魔獄");
  r.step(undefined,{},false,"upside");
  assert.equal(r.state.enemy.bounty,1);
  r.step();
  assert.equal(r.state.enemy.bounty,1);
  r.state.enemy.bounty=8;
  r.state.party[0].charge=100;
  r.step(undefined,{},true,"upside");
  assert.equal(r.state.enemy.bounty,9);
  assert.equal(r.state.actionState.weaponCasts.surplus,2);
  const compare=broken=>{
    const x=start("英勇").step(undefined,{enemyInBreak:broken});
    assert.equal(x.overdrive.mc,20);
    return x.events.find(e=>e.kind==="normal"&&!e.actorPosition).calculation.baseDamage;
  };
  assert.equal(compare(true).stages.find(s=>s.stage==="unique-attack-buff").totalPercent,20);
  assert.equal(compare(false).stages.some(s=>s.stage==="unique-attack-buff"),false);
});


test("Hellion Gauntlet: counter skill covers from SSR, CA dodge counter and one gauge bonus",()=>{
  for(const [weapon,cover] of [["1030602500",false],["1040601700",true],["1040603600",true]]){
    const r=trial("160201",[],20,[jobMain(weapon)]);
    r.use("class3-ogre:fixed:1");
    const n=enemyTurn(r,{reactionSettings:{target:"1"}});
    assert.equal(n.events.some(e=>e.note==="かばう"),cover);
    assert.equal(n.events.some(e=>e.note?.includes("鬼神の籠手・回避時ゲージUP")),cover);
    assert.equal(n.actionState.weaponCasts.counter.count,cover?2:3);
  }
  const r=trial("160201",[],20,[jobMain("1040603600")]);
  r.state.party[0].charge=100;
  r.step(undefined,{},true);
  assert.equal(r.state.actionState.weaponCasts.counter.rank,"gauntlet");
  r.state.enemy.attacks=true;
  const request=buildBattleTurnRequest(r.setup,r.state,"downside",{secondsPerTurn:15,characters:{},reactionSettings:{target:"0",enemyTA:100}},undefined,false);
  const n=applyGeneratedTurn(r.state,calculateBattleTurn(request),[],{rollEnemyAttack:true});
  assert.equal(n.events.filter(e=>e.note?.includes("回避カウンター ×1")).length,3);
  assert.equal(n.events.filter(e=>e.note?.includes("鬼神の籠手・回避時ゲージUP")).length,1);
  assert.equal(n.party[0].hp,r.state.party[0].hp);
});

test("Championship Belt: Knifehand covers, CA takes damage, and emblems stay separate",()=>{
  const start=emblem=>trial("160301",["987","6131"],20,[{...jobMain("1040609400"),emblem}]);
  const r=start("天聖");
  r.use("987");
  assert.deepEqual(r.state.actionState.statBuffs.filter(b=>b.frame==="micGauge").map(b=>[b.amount,b.expiresOnTurn]),Array(4).fill([15,4]));
  r.use("class4-wrestler:fixed:1");
  const n=enemyTurn(r,{reactionSettings:{target:"1"}});
  assert.ok(n.events.some(e=>e.note==="かばう"));
  assert.ok(n.events.some(e=>e.note?.includes("ナイフハンド・ストライク・被ダメージカウンター")));
  const d=start("魔獄");
  d.use("6131");
  const hit=enemyTurn(d,{reactionSettings:{target:"0"}});
  assert.equal(hit.party[0].hp,d.state.party[0].hp);
  assert.equal(hit.actionState.statBuffs.some(b=>b.frame==="centurion"),false);
  assert.ok(hit.actionState.statBuffs.some(b=>b.frame==="spirit"));
  const b=start("英勇");
  b.state.party[0].charge=100;
  b.step(undefined,{},true);
  assert.equal(applyStats(b.state.actionState,0,2).defenseBuffPercent,80);
  assert.ok(enemyTurn(b).events.some(e=>e.note?.includes("勇猛果断・被ダメージカウンター ×3.5")));
  const cap=r=>r.step().events.find(e=>e.kind==="normal"&&!e.actorPosition).calculation.bodyDamageAttenuation.damageCapUpPercent;
  assert.equal(cap(start("英勇"))-cap(start("魔獄")),10);
});


test("Bounty IV: four wind trial hits distinguish the resulting level from the starting level",()=>{
  // 2026-12-31 Old Lignoid, ML30, proof 6. Fitted normal-equivalent base at Lv3.
  for(const [before,after,roll,observed] of [[0,3,1028,34337],[3,3,1013,33836],[3,6,998,55224],[0,3,952,31799]]){
    const r=trial("140301",["6009"],20,[],d=>Object.assign(d.protagonist,{masterLevel:30,perfectionProofLevel:6}));
    r.state.enemy.bounty=before;
    const cast=r.step("6009",{},false,before===after?"downside":"upside");
    assert.equal(r.state.enemy.bounty,after);
    const trace=cast.events.find(e=>e.kind==="manual-ability").damage.trace;
    const base=13970.26*(100+after)/103;
    assert.equal(skillHit(trialStages(trace,base,0,.46),roll/1000,0),observed);
  }
  const cast=before=>{
    const r=trial("140301",["6009"],20,[],d=>d.protagonist.masterLevel=30);
    r.state.enemy.bounty=before;
    return r.step("6009",{},false,"upside").events.find(e=>e.kind==="manual-ability").damage.trace;
  };
  const a=cast(0),b=cast(3);
  assert.ok(Math.abs(b.commonPreAbilityDamage/a.commonPreAbilityDamage-106/103)<.001);
  assert.equal(cast(6).supplementalDamage-a.supplementalDamage,100000);
  const immune=trial("140301",["6009"]);
  const noBounty=immune.step("6009",{reactionSettings:{bountyResistance:100}},false,"upside");
  assert.equal(noBounty.events.find(e=>e.kind==="manual-ability").damage.trace.intrinsicMultiplier,.5);
  const knife=trial("140301",["6009"],20,[jobMain("1040107000")]);
  knife.state.enemy.bounty=9;
  const capped=knife.step("6009",{},false,"upside");
  assert.equal(capped.events.find(e=>e.kind==="manual-ability").damage.trace.intrinsicMultiplier,5.5);
});


test("Skofnung: all three Drive Burst tiers, SSR cover probability and elemental defense",()=>{
  for(const [job,ability] of [["110001","class1-knight:fixed:2"],["110101","class2-fortress:fixed:2"],["110201","class3-holy-saber:fixed:2"]]){
    const r=trial(job,[],20,[jobMain("1040005500")]);
    r.use(ability);
    assert.equal(applyStats(r.state.actionState,0,1).defenseBuffPercent,20);
    assert.equal(r.state.actionState.statBuffs.find(b=>b.frame==="singleDefense").expiresOnTurn,4);
    r.state.party[0].charge=100;
    r.step(undefined,{},true);
    assert.equal(applyStats(r.state.actionState,0,2).defenseBuffPercent,50);
  }
  for(const [weapon,chance,slot] of [["1030003300",.1,1],["1040003500",.299,0],["1040003500",.3,1]]){
    const r=trial("110201",[],20,[jobMain(weapon)]);
    r.state.enemy.attacks=true;
    const x=r.step(undefined,{reactionSettings:{target:"1"}},false,"normal",()=>chance);
    assert.equal(x.incomingAttack.slot,slot);
  }
});

test("Guardian Xiphos: one lethal hit, party CA, HP emblem, Guardian and targeted Centurion",()=>{
  const start=(emblem,job="110301")=>trial(job,["612","613"],20,[{...jobMain("1040012900"),emblem}]);
  const m=start("魔獄");
  m.use({kind:"weapon-ability",abilityId:"613",characterSlot:2});
  assert.deepEqual(m.state.party[2].shield,{amount:2000,expiresOnTurn:4});
  assert.ok(!m.state.party[0].shield);
  const first=enemyTurn(m,{reactionSettings:{target:"0"}},m.state.party[0].hp+1,true);
  assert.equal(first.party[0].hp,1);
  assert.equal(first.actionState.statBuffs.some(b=>b.frame==="xiphosGuts"),false);
  Object.assign(m.state,first);
  assert.equal(enemyTurn(m,{reactionSettings:{target:"0"}},20000,true).party[0].hp,0);
  const d=start("天聖");
  d.use("612");
  assert.ok(enemyTurn(d,{reactionSettings:{target:"1"}}).events.some(e=>e.note==="かばう"));
  const h=start("英勇");
  h.state.party[0].charge=100;
  h.step(undefined,{},true);
  assert.deepEqual(h.state.party.map(m=>m.shield?.amount),[2000,2000,2000,2000]);
  assert.deepEqual(h.state.actionState.statBuffs.filter(b=>b.frame==="xiphosStrength").map(b=>b.expiresOnTurn),[5,5,5,5]);
  h.step();
  for(const [job,hp] of [["110301",12000],["110401",12000],["110201",10000]]) {
    assert.equal(calculateProtagonistHp({protagonist:{job:{masterId:job},hp:10000,elementCode:"4"},
      weapons:[{masterId:"1040012900",position:"main",emblem:"英勇"}]}).hp,hp);
  }
});


test("Langeleik: stronger refresh replaces the 3T song, replica and non-harpist do not get both skills",()=>{
  for(const [job,key] of [["180001","class1-harpist"],["180101","class2-minstrel"],["180201","class3-superstar"],["180301","class4-elysian"]]){
    const r=trial(job,[],20,[jobMain("1040803200")]);
    r.use(key+":fixed:1");
    assert.deepEqual(r.state.actionState.statBuffs.filter(b=>b.frame==="songRegen").map(b=>[b.amount,b.expiresOnTurn]),Array(4).fill([5,4]));
    r.state.party[0].charge=100;
    r.step(undefined,{},true);
    assert.equal(r.state.actionState.statBuffs.find(b=>b.frame==="forgedTA").amount,5);
  }
  for(const weaponId of ["1030800700","1040803200"]){
    const r=trial("180301",["152"],20,[jobMain(weaponId)]);
    r.use("class4-elysian:fixed:1");
    assert.equal(r.state.actionState.statBuffs.some(b=>b.frame==="songRegen"),weaponId==="1040803200");
    r.use("152");
    assert.equal(r.state.actionState.statBuffs.filter(b=>b.frame==="refresh"&&b.amount===10).length,4);
    assert.ok(!r.state.actionState.statBuffs.some(b=>b.frame==="songRegen"));
    Object.assign(r.state.party[0],{hp:1000,maxHp:10000});
    r.step();
    assert.equal(r.state.party[0].hp,1480);
  }
});

test("Chanteuse: Concludere veil expires, Humanity removes both charge penalties, CA refreshes element attack",()=>{
  const r=trial("180301",["3335"],20,[{...jobMain("1040807900"),emblem:"天聖"}]);
  r.use("class4-elysian:fixed:1");
  r.use("3335");
  assert.ok(r.state.party.every(m=>!m.debuffs.length));
  assert.ok(!r.state.actionState.statBuffs.some(b=>b.frame==="abyssDown"));
  assert.equal(r.state.actionState.statBuffs.filter(b=>b.frame==="songRegen"&&b.amount===10).length,4);
  const settings={reactionSettings:{target:"0"},debuffSettings:{incomingChance:100}};
  Object.assign(r.state,enemyTurn(r,settings));
  assert.ok(!r.state.party[0].debuffs.length);
  assert.ok(enemyTurn(r,settings).party[0].debuffs.length);
  r.state.party[0].charge=100;
  r.step(undefined,{},true);
  assert.equal(r.state.actionState.statBuffs.find(b=>b.frame==="conclusion"&&!b.slot).expiresOnTurn,6);
});

test("Romulus: lead heals on each cast, only SSR and higher add gravity to Resonating Surge",()=>{
  for(const [job,key] of [["190001","class1-lancer"],["190101","class2-dragoon"],["190201","class3-valkyrie"],["190301","class4-apsaras"]]){
    const r=trial(job,[],20,[jobMain("1040204600")]);
    Object.assign(r.state.party[0],{hp:200,maxHp:10000,charge:100});
    r.use(key+":fixed:1");
    assert.equal(r.state.party[0].hp,950);
    r.step(undefined,{},true);
    for(const frame of ["forgedAttack","forgedDefense"]) assert.equal(r.state.actionState.statBuffs.find(b=>b.frame===frame)?.amount,10);
  }
  for(const weaponId of ["1030202800","1040204600"]){
    const r=trial("190201",[],20,[jobMain(weaponId)]);
    r.setup.request.enemy.name="ユーズド・木人";
    r.use("class3-valkyrie:fixed:3");
    assert.equal(r.state.actionState.enemyCt.max,weaponId==="1030202800"?3:4);
  }
});

test("Nighthound trial: Sneaking Type lasts five turns and restores 50 even on the ougi turn",()=>{
  const r=trial("170301",["203101"],20,[{...jobMain("1040705200"),level:1,uncapLevel:3}],
    d=>Object.assign(d.protagonist,{masterLevel:30,perfectionProofLevel:6}));
  r.state.party[0].charge=30;
  r.use("203101");
  for(const [i,gauge] of [80,100,50,100,100].entries()){
    if(i===1){
      r.use("class4-hound-dog:fixed:1");
      assert.equal(r.state.party[0].charge,80);
    }
    const result=r.step(undefined,{},i===2);
    assert.equal(result.events.filter(e=>!e.actorPosition&&e.kind==="charge-attack").length,Number(i===2));
    assert.ok(!result.events.some(e=>!e.actorPosition&&e.kind==="normal"));
    assert.equal(r.state.party[0].charge,gauge);
    assert.equal(r.state.events.filter(e=>e.kind==="automatic-ability"&&e.note.includes("スニーキングタイプ")).length,i+1);
    if(i===2) assert.equal(r.state.actionState.statBuffs.find(b=>b.frame==="forgedDamage")?.amount,40);
  }
  assert.ok(r.step().events.some(e=>!e.actorPosition&&e.kind==="normal"));
  const h=trial("170301",["203101"],20,[jobMain("1040705200")]);
  h.use("203101");
  Object.assign(h.state,enemyTurn(h,{reactionSettings:{target:"0"}}));
  assert.ok(!h.state.events.some(e=>e.kind==="automatic-ability"&&e.note.includes("スニーキングタイプ")));
  h.state.enemy.attacks=false;
  h.step();
  assert.equal(h.state.events.filter(e=>e.kind==="automatic-ability"&&e.note.includes("スニーキングタイプ")).length,1);
});

test("Rosenbogen: fixed gains per swing, self charge and CA resistance down",()=>{
  for(const [job,key] of [["170001","class1-ranger"],["170101","class2-marksman"],["170201","class3-sidewinder"],["170301","class4-hound-dog"]]){
    const r=trial(job,[],20,[jobMain("1040703000")]);
    r.state.party[0].charge=0;
    r.use(key+":fixed:1");
    r.step();
    assert.equal(r.state.party[0].charge,15);
    r.state.party[0].charge=100;
    r.step(undefined,{},true);
    assert.equal(r.state.party[0].charge,30);
    assert.ok(r.state.actionState.weaponDebuffs.some(b=>b.kind==="rosenResistance"&&b.expiresAt>170));
    r.step();
    assert.equal(r.state.party[0].charge,45);
    r.step();
    assert.equal(r.state.party[0].charge,55);
  }
});

test("Maverick: Chaff covers one ally and gives gauge on dodge, normal attacks and ougi, not on Steady Aim",()=>{
  const r=trial("170301",["1530"],20,[{...jobMain("1040707800"),emblem:"天聖"}]);
  r.state.party[0].charge=0;
  r.use("class4-hound-dog:fixed:1");
  r.use("1530");
  assert.equal(r.state.party[0].charge,20);
  const after=enemyTurn(r,{reactionSettings:{target:"2"}});
  assert.ok(after.events.some(e=>e.note==="かばう"));
  // enemyTurn omits the normal attack packets. Only the dodge adds gauge here.
  assert.equal(after.party[0].charge,25);
  const attack=r.step().events.find(e=>!e.actorPosition&&e.kind==="normal");
  assert.equal(attack.calculationPatch.battleEffects.abilityNormalPursuitPercent,20);
  assert.equal(r.state.party[0].charge,35);
  r.state.party[0].charge=100;
  r.step(undefined,{},true);
  assert.equal(r.state.party[0].charge,5);
  assert.equal(r.state.actionState.statBuffs.filter(b=>b.frame==="maverickCritical"&&b.amount===20).length,4);
});

test("Murakumo: Meditation costs 20 only from SSR, gauge gain and elemental CA bonus are distinct",()=>{
  for(const [job,id] of [["220201","ex1-samurai:fixed:2"],["220301","7010"]]){
    for(const weaponId of ["1030900300","1040900300","1040902800","1040903200"]){
      const r=trial(job,job==="220201"?[]:["7010"],20,[jobMain(weaponId)]);
      const cost=weaponId==="1030900300"?30:20;
      r.state.party[0].charge=cost-1;
      assert.throws(()=>r.use(id),new RegExp("ゲージ"+cost));
      r.state.party[0].charge=cost;
      r.use(id);
      assert.equal(r.state.party[0].charge,0);
      r.step();
      assert.equal(r.state.party[0].charge,job==="220301"?13:12);
      r.state.party[0].charge=100;
      r.step(undefined,{},true);
      assert.equal(r.state.party[0].charge,cost===30?0:24);
      r.step();
      assert.equal(r.state.party[0].charge,(cost===30?12:weaponId==="1040903200"?37:36)+Number(job==="220301"));
    }
  }
});

test("Ilsa: Heat of the Moment and Kaneshige respect ally gauge modifiers and Shorted",()=>{
  for(const locked of [false,true]){
    const r=trial("270301",["3348"],20,[],d=>{
      Object.assign(d.characters[0],{characterId:"3040456000",elementCode:"6"});
    });
    r.state.party[0].charge=100;
    r.use("3348");
    r.state.party[1].charge=0;
    if (locked) r.state.actionState.statBuffs.push({slot:1,frame:"shorted",amount:1,status:"",expiresOnTurn:2});
    r.step();
    assert.equal(r.state.party[1].charge,locked?0:31);
  }
  const r=trial("220301",[],20,[{...jobMain("1040909600"),emblem:"魔獄"}],d=>{
    Object.assign(d.characters[0],{characterId:"3040456000",elementCode:"6"});
  });
  r.step();
  (r.state.actionState.statBuffs??=[]).push({slot:1,frame:"drumGauge",status:"",amount:20,expiresOnTurn:5});
  for (const expected of [[8,32],[12,36]]) {
    r.state.party[0].charge=200;
    r.state.party[1].charge=0;
    const events=r.step(undefined,{},true).events;
    const grants=events.filter(e=>e.name.includes("五輪剣・奥義ゲージUP")&&e.actorPosition===1);
    assert.deepEqual(grants.map(e=>e.value),expected);
  }
});

test("Kengo: a non-damaging Grimnir CA does not advance the chain reward tier",()=>{
  for (const extra of [false,true]) {
    const r=trial("220301",[],20,[jobMain("1040908800")],d=>{
      Object.assign(d.protagonist,{elementCode:"1",masterLevel:20});
    });
    r.state.party.forEach((m,i)=>m.charge=(i===0||i===2||(extra&&i===1))?100:0);
    const events=r.step(undefined,{},true).events;
    assert.equal(events.filter(e=>e.kind==="charge-attack").length,extra?3:2);
    const buffs=r.state.actionState.statBuffs??[];
    assert.equal(buffs.some(b=>b.frame==="kengoChain"),extra);
    assert.ok(!buffs.some(b=>b.frame==="kengoMulti"));
  }
});

test("Kaneshige: each CA grants gauge, devil affects the next grant, humanity checks gauge before attacking",()=>{
  const start=emblem=>trial("220301",[],20,[{...jobMain("1040909600"),emblem}]);
  for(const gauge of [100,200]){
    const r=start("魔獄");
    r.state.party[0].charge=gauge;
    r.state.party[1].charge=0;
    const events=r.step(undefined,{},true).events;
    assert.equal(events.filter(e=>e.kind==="charge-attack"&&!e.actorPosition).length,gauge/100);
    assert.equal(r.state.party[0].charge,gauge===100?15:33);
    assert.deepEqual(events.filter(e=>e.name.includes("五輪剣・奥義ゲージUP")&&e.actorPosition===1).map(e=>e.value),gauge===100?[10]:[10,36]);
    assert.equal(r.state.actionState.statBuffs.filter(b=>b.frame==="kaneshigeGauge"&&b.expiresOnTurn===4).length,4);
    r.state.party[0].charge=100;
    r.step(undefined,{},true);
    assert.equal(r.state.party[0].charge,18);
  }
  for(const gauge of [99,100]){
    const r=start("天聖");
    r.state.party[0].charge=gauge;
    const attack=r.step().events.find(e=>e.kind==="normal"&&!e.actorPosition);
    assert.equal(attack.swings?.[0].pursuitPercent,gauge===100?50:undefined);
    assert.equal(r.state.party[0].charge,gauge+16);
  }
});

test("Kaneshige: reactivation takes the surplus after paid CAs and leaves the last refund",()=>{
  const r=trial("220301",[],20,[{...jobMain("1040909600"),emblem:"魔獄"}],deck=>{
    deck.summons=[{position:"main",slot:1,summonId:"2040425000",level:150,uncapLevel:4}];
  });
  r.state.party[0].charge=200;
  r.use({kind:"summon",slot:"deck:main:1"});
  const t=r.step(undefined,{},true);
  assert.equal(t.events.filter(e=>e.kind==="charge-attack"&&!e.actorPosition).length,3);
  assert.deepEqual(t.events.filter(e=>!e.actorPosition&&e.chargeCost).map(e=>e.chargeCost),[100,100,33]);
  assert.equal(r.state.party[0].charge,18);
});

test("Kengo trial: light Kaneshige Lv200, devil applies after first grant, 199% leads to a second CA",()=>{
  const r=trial("220301",[],20,[{...jobMain("1040909700"),emblem:"魔獄"}],d=>
    Object.assign(d.protagonist,{elementCode:"5",masterLevel:30,completedJobIds:["250201"]}));
  const skill="ex2-kengo:fixed:1";
  r.state.party.forEach((m,i)=>m.charge=[30,40,30,30][i]);
  r.use(skill);
  assert.equal(r.state.party[0].charge,105);
  r.step(undefined,{},true);
  assert.deepEqual(r.state.party.map(m=>m.charge),[20,76,84,53]);
  r.step();
  assert.equal(r.state.party[0].charge,64);
  r.step(undefined,{},false,"upside");
  assert.equal(r.state.party[0].charge,137);
  r.step(undefined,{},false,"upside");
  assert.deepEqual(r.state.party.map(m=>m.charge),[199,100,100,53]);
  const fifth=r.step(undefined,{},true);
  assert.deepEqual(fifth.events.filter(e=>!e.actorPosition&&e.name==="五輪剣・奥義ゲージUP").map(e=>e.value),[114,32]);
  assert.equal(fifth.events.filter(e=>e.kind==="charge-attack").length,5);
  assert.deepEqual(r.state.party.map(m=>m.charge),[50,13,10,13]);
  r.use(skill);
  assert.equal(r.state.party[0].charge,140);
});

test("Muramasa: only a real Utsusemi dodge on the MC shortens cooldowns, once per TA",()=>{
  for (const [id,target,cut] of [["1040903900","0",1],["1040903900","1",0],["1040908800","0",0]]) {
    const r=trial("210201",[],20,[jobMain(id)]);
    const art="ex1-ninja:fixed:1";
    r.use(commandUse(art,"←↑"));
    const old=r.state.actionState.weaponCasts.readyOnTurn[art];
    r.state.enemy.attacks=true;
    const request=buildBattleTurnRequest(r.setup,r.state,"downside",{secondsPerTurn:15,characters:{},reactionSettings:{target,enemyTA:100}},undefined,false);
    const n=applyGeneratedTurn(r.state,calculateBattleTurn(request),[],{rollEnemyAttack:true});
    assert.equal(n.actionState.weaponCasts.readyOnTurn[art],old-cut);
    assert.equal(n.events.filter(e=>e.note?.includes("冥暗の妖刀")).length,cut);
  }
});

test("Gun jobs: a charge reloads before the next attack and John Doe sees the old magazine",()=>{
  for (const [job,weapon,ml,left,reload] of [
    ["240301","1040510900",0,2,true],["240301","1040510900",20,0,true],
    ["240301","1040504800",20,0,true],["240301","1040504800",0,0,false],
    ["240201","1040504000",0,0,true],["240201","1040503600",0,0,false],
  ]) {
    const john = weapon === "1040510900";
    const r=trial(job,[],20,[{...jobMain(weapon),...(john?{emblem:"魔獄"}:{})}],d=>{
      d.protagonist.elementCode=weapons.find(w=>w.weaponId===weapon).elementCode;
      if(ml) d.protagonist.masterLevel=ml;
      d.characters=[];
    });
    r.step();
    r.state.party[0].charge=100;
    r.state.actionState.weaponCasts.ammo.left = left;
    (r.state.actionState.statBuffs ??= []).push({slot:0,frame:"highDouble",amount:1,status:"6107",expiresOnTurn:r.state.turn+1});
    const result=r.step(undefined,{},true);
    assert.equal(result.events.filter(e=>e.kind==="charge-attack").length,1);
    const shots=result.events.filter(e=>e.kind==="normal");
    assert.equal(shots.length,Number(reload),weapon+" ML"+ml);
    assert.equal(r.state.actionState.weaponCasts.ammo.left,6-(shots[0]?.attackCount??0));
    if(john) {
      assert.equal(shots[0].calculation.abilityPursuitDamage?.effectivePursuitPercentage??0,left*5);
      assert.equal(shots[0].pursuitHitCount,left?shots[0].bodyHitCount:0);
    }
  }
});

test("Nebuchad: Trine is spent by the first normal or dry attack within a double strike",()=>{
  for (const left of [0,6]) {
    const r=trial("240201",[],20,[jobMain("1040504000")],d=>d.characters=[]);
    r.setup.request.enemy.elementCode="3";
    r.use("ex1-gunslinger:fixed:2");
    r.state.actionState.weaponCasts.ammo.left = left;
    (r.state.actionState.statBuffs ??= []).push({slot:0,frame:"highDouble",amount:1,status:"6107",expiresOnTurn:r.state.turn+1});
    const hits=r.step().events.filter(e=>e.kind==="normal");
    assert.deepEqual(hits.map(e=>e.attackCount),left?[3,1]:[1]);
    assert.deepEqual(hits.map(e=>e.calculation.protagonistNormalAttackSupport.criticalDamageBonusPercent),left?[50,0]:[0]);
    assert.equal(r.state.actionState.weaponCasts.ammo.left,left?2:5);
  }
});

test("Nebuchad: Trine survives charge, consumes on Early Shot and only elemental CA reloads",()=>{
  for (const [id,reload] of [["1040503600",false],["1040504000",true]]) {
    const r=trial("240201",[],20,[jobMain(id)],d=>d.protagonist.elementCode=reload?"4":"6");
    const frame=key=>r.state.actionState.statBuffs.find(b=>b.frame===key);
    r.use("ex1-gunslinger:fixed:2");
    assert.equal(frame("trine").amount,40);
    assert.equal(frame("trineDown").amount,15);
    r.state.actionState.weaponCasts.ammo.left=1;
    r.state.party[0].charge=100;
    r.step(undefined,{},true);
    assert.equal(r.state.actionState.weaponCasts.ammo.left,reload?6:1);
    assert.equal(frame("trineCritical").amount,50);
    r.use("ex1-gunslinger:fixed:1");
    assert.equal(frame("trineCritical"),undefined);
    assert.equal(r.state.actionState.weaponCasts.ammo.left,reload?3:0);
  }
});

test("John Doe: devil reads pre-reload ammunition and returns 30 gauge even below ML20",()=>{
  for(const left of [0,1,6]){
    const r=trial("240301",[],20,[{...jobMain("1040510900"),emblem:"魔獄"}]);
    r.state.party[0].charge=100;
    r.use("ex2-soldier:fixed:1");
    r.state.actionState.weaponCasts.ammo.left=left;
    r.state.party[0].charge=100;
    r.step(undefined,{},true);
    assert.equal(r.state.party[0].charge,30);
    assert.equal(r.state.actionState.weaponCasts.ammo.left,6);
    const echo=r.state.actionState.statBuffs?.find(b=>b.frame==="johnEcho");
    assert.equal(echo?.amount??0,left*5);
    if(left) assert.equal(echo.expiresOnTurn,4);
  }
});

test("John Doe: hero survives once, divinity fires only on undamaged turns",()=>{
  for (const [emblem,target,proc] of [["英勇","0",false],["天聖","1",true],["天聖","0",false]]){
    const r=trial("240301",[],20,[{...jobMain("1040510900"),emblem}]);
    const n=enemyTurn(r,{reactionSettings:{target}},emblem==="英勇"?999999:100);
    if (emblem==="英勇") assert.equal(n.party[0].hp,1);
    assert.equal(n.events.some(e=>e.note?.includes("ジョン・ドゥ・天聖")),proc);
  }
});

test("Proximo: seven or fourteen hits, SSR passive and a three-turn elemental charge bonus",()=>{
  for(const [id,sub,bonus] of [["1030008500",false,0],["1040017800",true,20]]){
    const r=trial("300301",["200501"],20,[jobMain(id),...(sub?[jobMain("1040018400",2)]:[])]);
    const hit=r.use("200501").find(e=>e.kind==="manual-ability");
    assert.equal(hit.hitCount,sub?14:7);
    assert.equal(hit.damage.trace.damageContributions.abilityBuff??0,bonus);
    if (!sub) continue;
    r.state.party[0].charge=100;
    r.step(undefined,{},true);
    assert.equal(r.state.actionState.statBuffs.find(b=>b.frame==="forgedDamage")?.amount,30);
  }
});

test("Wasser: each CA adds DA20 and TA10 up to five stacks",()=>{
  const r=trial("300301",[],20,[jobMain("1040018400")]);
  for(let i=1;i<=6;i++){
    r.state.party[0].charge=100;
    r.step(undefined,{},true);
    const multi=multiattackBuffs(r.state.actionState,0,r.state.turn);
    assert.equal(multi.da,20*Math.min(5,i));
    assert.equal(multi.ta,10*Math.min(5,i));
  }
});

test("Arabesque: Salsa preserves max HP, only SSR extends Lingering Scent",()=>{
  for(const [id,turns] of [["1030108700",4],["1040113900",5]]){
    const r=trial("280201",[],20,[jobMain(id)],d=>d.protagonist.elementCode=turns===4?"2":"4");
    const hp=r.state.party[0].maxHp;
    r.use("ex1-dancer:fixed:1");
    assert.equal(r.state.party[0].maxHp,hp);
    r.use("ex1-dancer:fixed:3");
    assert.equal(r.state.actionState.statBuffs.find(b=>b.frame==="linger").expiresOnTurn,turns+1);
  }
});

test("Faust: only elemental charge restores five percent to its owner",()=>{
  const r=trial("200201",[],20,[jobMain("1040105100")]);
  r.state.party[0].charge=100;
  r.state.party[0].hp=100;
  r.state.party[1].hp=100;
  r.step(undefined,{},true);
  assert.equal(r.state.party[0].hp,100+Math.min(1000,Math.floor(r.state.party[0].maxHp*0.05)));
  assert.equal(r.state.party[1].hp,100);
});

test("Soldier trial: Freikugel Lv100 ML30 empty bullet slots, two-round burst and reload",()=>{
  const r=trial("240301",[],20,[{...jobMain("1040504800"),level:100,skillLevel:10}],d=>
    Object.assign(d.protagonist,{masterLevel:30,completedJobIds:["250201"]}));
  const burst="ex2-soldier:fixed:1";
  const check=(left,charge)=>assert.deepEqual([r.state.actionState.weaponCasts.ammo.left,r.state.party[0].charge],[left,charge]);
  r.state.party[0].charge=30;
  assert.equal(r.use(burst).find(e=>e.kind==="normal").attackCount,3);
  check(3,70);
  r.step();
  check(0,100);
  const turn=r.step(undefined,{},true);
  assert.equal(turn.events.find(e=>!e.actorPosition&&e.kind==="charge-attack").name,"命奪う弾丸＋＋");
  check(6,0);
  assert.equal(r.state.actionState.weaponDebuffs.find(b=>b.kind==="freikugel").expiresOnTurn,6);
  for(const [left,gauge] of [[4,24],[2,48]]){
    const events=r.step(undefined,{},false,"normal",()=>0.66).events;
    assert.equal(events.find(e=>e.kind==="normal"&&!e.actorPosition).attackCount,2);
    check(left,gauge);
  }
  assert.equal(r.use(burst).find(e=>e.kind==="normal").attackCount,2);
  check(0,72);
  assert.ok(!r.step().events.some(e=>e.kind==="normal"&&!e.actorPosition));
  check(6,72);
});

test("Freikugel: level 150 guarantees TA on the three turns following CA while ammunition lasts",()=>{
  const r=trial("240301",[],20,[{...jobMain("1040504800"),level:150}]);
  r.state.party[0].charge=100;
  r.step(undefined,{},true);
  for(let t=2;t<=5;t++){
    r.state.actionState.weaponCasts.ammo.left=6;
    const hit=r.step().events.find(e=>e.kind==="normal"&&!e.actorPosition);
    assert.equal(hit.attackCount,t<=4?3:1);
  }
});

test("Masquerade: each dancer's next action sees the new dance level for TA and Rudolfina echo", () => {
  const setup = () => {
    const r = trial("280301",[],20,[{...jobMain("1040114500"),emblem:"天聖"}],d=>d.protagonist.masterLevel=30);
    r.use("ex2-masquerade:fixed:1");
    for (const slot of [0,1]) r.state.actionState.statBuffs.push({slot,frame:"highDouble",amount:1,status:"6107",expiresOnTurn:2});
    return r;
  };
  const r = setup();
  r.state.actionState.statBuffs.push({slot:0,frame:"onceTA",amount:1,status:"1044",expiresOnTurn:2});
  const t = r.step(undefined,{characters:{1:{rates:{doubleAttackRatePercent:100,tripleAttackRatePercent:96}}}});
  const normals = slot => t.events.filter(e => e.kind==="normal" && e.actorPosition===slot);
  assert.deepEqual(normals(1).map(e => e.attackCount),[2,3]);
  assert.deepEqual(normals(0).map(e => e.swings[0].pursuitPercent),[2,6]);
  assert.equal(r.state.actionState.statBuffs.find(b => b.slot===1 && b.frame==="dance").amount,4);
  const ca = setup();
  ca.state.party[0].charge=100;
  const afterCharge = ca.step(undefined,{},true).events.find(e => e.kind==="normal" && !e.actorPosition);
  assert.equal(afterCharge.swings[0].pursuitPercent,4);
});

test("Rudolfina: all-party dance on CA, ballroom gauge, split echoes and dodge finisher",()=>{
  const make=emblem=>trial("280301",["201051"],20,[{...jobMain("1040114500"),emblem}],d=>d.protagonist.masterLevel=30);
  const hero=make("英勇");
  hero.use("201051");
  assert.equal(hero.state.actionState.statBuffs.filter(b=>b.frame==="ballroomGauge").length,4);
  hero.state.party[0].charge=100;
  hero.step(undefined,{},true);
  const buffs=hero.state.actionState.statBuffs;
  assert.equal(buffs.find(b=>b.frame==="dance"&&!b.slot).amount,2);
  assert.equal(buffs.filter(b=>b.frame==="rudolfinaTA"&&b.amount===20&&b.expiresOnTurn===4).length,4);
  const div=make("天聖");
  assert.equal(div.step().events.find(e=>e.kind==="normal").swings[0].pursuitPercent,2);
  const dev=make("魔獄");
  dev.use("ex2-masquerade:fixed:1");
  const result=enemyTurn(dev,{reactionSettings:{target:"0"}});
  assert.ok(result.events.some(e=>e.note?.includes("ルドルフィーナ・魔獄")));
});

test("Soul Echoer: extra gauge from Drum Master and stacking charge power after elemental CA",()=>{
  const r=trial("270201",[],20,[jobMain("1040810600")]);
  r.state.party[0].charge=80;
  r.use("ex1-drum-master:fixed:1");
  assert.equal(r.state.party[0].charge,100);
  r.step(undefined,{},true);
  assert.equal(applyStats(r.state.actionState,0,r.state.turn,{}).jobChargePercent,15);
});

test("Helmholtz: Feedback from a charge affects only later actions, including the next CA",()=>{
  const make=()=>trial("270301",[],20,[{...jobMain("1040811200"),emblem:"英勇"}],deck=>{
    deck.characters=[];
    deck.protagonist.elementCode="4";
  });
  for(const gauge of [100,200]){
    const r=make();
    r.setup.request.enemy.elementCode="3";
    r.state.party[0].charge=gauge;
    const events=r.step(undefined,{},true,"normal",()=>.25).events;
    const charges=events.filter(e=>e.kind==="charge-attack");
    assert.deepEqual(charges.map(e=>e.damage.trace.capContributions.battleBuffCap),gauge===100?[5]:[5,8]);
    assert.deepEqual(charges.map(e=>e.damage.criticalDamageBonusPercent),gauge===100?[0]:[0,50]);
  }
});

test("Helmholtz: High Tension must not shorten Hype already extended by Seventh Sign",()=>{
  for(const gauge of [100,200]){
    const r=trial("270301",[],20,[jobMain("1040811200")],d=>d.protagonist.masterLevel=30);
    r.state.party[0].charge=gauge;
    r.use("ex2-rising-force:fixed:1");
    r.step(undefined,{},true);
    const hype=slot=>r.state.actionState.statBuffs.find(b=>b.frame==="hype"&&b.slot===slot);
    assert.equal(hype(1).expiresOnTurn,4+gauge/50);
    assert.equal(hype(0).expiresOnTurn,hype(1).expiresOnTurn);
    assert.equal(hype(0).amount,2);
  }
});

test("Helmholtz: opening four souls can fuel Fury, Jet echo and direct damage ends High Tension",()=>{
  const make=emblem=>trial("270301",["200701","200691"],20,[{...jobMain("1040811200"),emblem}]);
  const hero=make("英勇");
  assert.equal(hero.use("200701").find(e=>e.kind==="manual-ability").damage.trace.intrinsicMultiplier,3.5);
  assert.ok(!hero.state.actionState.statBuffs.some(b=>b.frame==="feedback"));
  const dev=make("魔獄");
  dev.use("200691");
  assert.equal(dev.state.actionState.statBuffs.filter(b=>b.frame==="feedback").length,4);
  assert.equal(dev.step().events.find(e=>e.kind==="normal").swings[0].pursuitPercent,50);
  dev.state.party[0].charge=100;
  dev.step(undefined,{},true);
  assert.equal(dev.state.actionState.statBuffs.find(b=>b.frame==="hype"&&!b.slot)?.amount,1);
  assert.ok(dev.state.actionState.statBuffs.some(b=>b.frame==="highTension"));
  const next=enemyTurn(dev,{reactionSettings:{target:"0"}});
  assert.ok(!next.actionState.statBuffs.some(b=>b.frame==="highTension"));
});

test("Psycho Syringe: manufacturing, single and whole-party potion use are separate, buff before first turn survives",async()=>{
  const {applyItem}=await import("../../../packages/battle/battleState.ts");
  const r=trial("200301",[],20,[{...jobMain("1040510000"),emblem:"天聖"}]);
  assert.ok(r.state.party.every(m=>m.veil));
  const blue={potion:"all",scope:"all",healPercent:35,name:"オール"};
  const green={inventoryKey:"curePotion",healPercent:50,name:"キュア"};
  Object.assign(r.state,applyItem(r.state,blue));
  const rows=frame=>r.state.actionState.statBuffs.filter(b=>b.frame===frame);
  assert.deepEqual(rows("syringeAttack").map(b=>b.amount),[10,10,10,10]);
  r.use("ex2-doctor:fixed:1");
  assert.deepEqual(rows("syringeAttack").map(b=>b.amount),[10,10,10,10]);
  r.state.party[1].hp=1;
  Object.assign(r.state,applyItem(r.state,green,1));
  assert.deepEqual(rows("syringeDefense").map(b=>b.amount),[10,20,10,10]);
  for(let i=0;i<5;i++) Object.assign(r.state,applyItem(r.state,blue));
  assert.deepEqual(rows("syringeDefense").map(b=>b.amount),[50,50,50,50]);
  assert.equal(rows("revitalise").length,4);
  assert.equal(rows("syringeResist")[0].expiresOnTurn,4);
  r.step();
  assert.equal(rows("syringeAttack")[0].amount,50);
});

test("Psycho Syringe: hero raises Medic cap, devil reacts only to a green skill",()=>{
  for(const emblem of ["魔獄","英勇"]){
    const r=trial("200301",["3120"],20,[{...jobMain("1040510000"),emblem}]);
    r.use("ex2-doctor:fixed:1");
    assert.ok(!r.state.actionState.statBuffs?.some(b=>b.frame==="syringePower"));
    const heal=r.use("3120").find(e=>e.effect==="party-heal");
    assert.equal(heal.value,emblem==="英勇"?2000:1500);
    assert.equal(r.state.actionState.statBuffs?.filter(b=>b.frame==="syringePower").length??0,emblem==="魔獄"?4:0);
    if(emblem==="魔獄") assert.equal(applyStats(r.state.actionState,1,1,{}).defensePenaltyPercent,50);
  }
});

test("Psycho Syringe CA: poison precedes the next echo only, sleep breaks on the following damage, stun duration",()=>{
  const r=trial("200301",[],20,[jobMain("1040510000")]);
  function cast(random,follow=false) {
    r.state.party[0].charge=100;
    const q=buildBattleTurnRequest(r.setup,r.state,"normal",{secondsPerTurn:15,characters:{}},undefined,true);
    const result=calculateBattleTurn(q,()=>random);
    const effect=result.events.find(e=>e.effect==="syringe");
    const packets=[{actorPosition:0,kind:"charge-attack",damage:1019,chargeParent:true},effect];
    if(follow) packets.push({actorPosition:1,kind:"damage",damage:100});
    const n=applyGeneratedTurn(r.state,result,packets);
    Object.assign(r.state,n);
    return effect;
  }
  assert.equal(cast(.5).ailment,"syringePoison");
  assert.equal(r.state.events.find(e=>e.actor==="毒").amount,30000);
  const echo=()=>r.state.events.filter(e=>e.note?.includes("毒状態の敵に20%"));
  assert.equal(echo().length,0);
  assert.equal(cast(.75).ailment,"syringeBlind");
  assert.deepEqual(echo().map(e=>e.amount),[203]);
  assert.equal(cast(.85,true).ailment,"syringeSleep");
  assert.ok(!r.state.actionState.weaponDebuffs.some(b=>b.kind==="syringeSleep"));
  assert.ok(r.state.events.some(e=>e.amount===125&&e.note?.includes("睡眠")));
  assert.equal(cast(.98).ailment,"syringeStun");
  assert.ok(!r.state.actionState.weaponDebuffs.some(b=>b.kind==="syringeStun"&&b.expiresOnTurn>r.state.turn));
});

test("Misericorde: replica cannot nullify DEF Down, only the elemental CA shortens the third skill",()=>{
  for(const [id,cut] of [["1030104400",0],["1040105600",0],["1040105700",1]]){
    const r=trial("260201",[],20,[jobMain(id)],d=>d.protagonist.elementCode=weapons.find(w=>w.weaponId===id).elementCode);
    const gear="ex1-assassin:fixed:1",skill="ex1-assassin:fixed:3";
    r.use(commandUse(gear,"smoke"));
    r.use(skill);
    assert.equal(!!r.state.actionState.statBuffs?.some(b=>b.frame==="defensePenalty"),id==="1030104400");
    const before=r.state.actionState.weaponCasts.readyOnTurn[skill];
    r.state.party[0].charge=100;
    r.step(undefined,{},true);
    assert.equal(r.state.actionState.weaponCasts.readyOnTurn[skill],before-cut);
    assert.equal(r.state.party[0].charge,id==="1030104400"?0:20);
  }
});

test("Class IV fixed weapons: Tall-Tale Teller advances Logger and adds an echo during song",()=>{
  const r=trial("410301",["200851"],20,[jobMain("1040312300")]);
  r.use("class4-lumberjack:fixed:1");
  r.use("200851");
  assert.equal(r.state.actionState.allyBuffs[0]["6622"].count,1);
  assert.equal(applyStats(r.state.actionState,0,1).damageCapPercent,0);
  assert.equal(r.step().events.find(e=>e.kind==="normal").swings[0].pursuitPercent,30);
  r.state.party[0].charge=100;
  r.step(undefined,{},true);
  assert.equal(r.state.actionState.statBuffs.find(b=>b.frame==="demonicCap").amount,10);
  while(r.state.turn<7) r.step();
  r.use("200851");
  assert.equal(applyStats(r.state.actionState,0,7).damageCapPercent,15);
});

test("Class IV fixed weapons: Rip Van Winkle preserves the leaf shield, cleanses then veils",()=>{
  const r=trial("410301",["200861","200871"],20,[jobMain("1040812400")]);
  r.use("200861");
  assert.deepEqual(r.state.party.map(m=>m.shield?.amount),[4000,2500,2500,2500]);
  assert.ok(r.state.party[0].shield.leaf);
  r.state.party[1].debuffs=[{name:"test",removable:true}];
  r.use("200871");
  assert.equal(r.state.party[1].debuffs.length,0);
  assert.ok(!r.state.party[1].veil);
  r.state.party[0].charge=100;
  r.step(undefined,{},true);
  assert.equal(r.state.actionState.statBuffs.find(b=>b.frame==="ripHealing").expiresOnTurn,4);
  while(r.state.turn<7) r.step();
  r.use("200871");
  assert.ok(r.state.party[1].veil);
});

test("Class IV fixed weapons: Cavalier Draglact and charge buffs depend on the main hand",()=>{
  for(const [id,frame] of [["1040214300","vanguardStrength"],["1040512900","velocityDodge"]]){
    const r=trial("420301",["200891"],20,[jobMain(id)]);
    const before=r.state.party[1].charge;
    r.use("200891");
    if(frame==="velocityDodge") assert.equal(r.state.party[1].charge,before+20);
    else assert.equal(r.state.actionState.statBuffs.find(b=>b.frame==="jobDrain").amount,800);
    r.state.party[0].charge=100;
    r.step(undefined,{},true);
    assert.equal(r.state.actionState.statBuffs.filter(b=>b.frame===frame&&b.amount===30&&b.expiresOnTurn===4).length,4);
    r.step();
  }
});

test("Class IV fixed weapons: Kanabo on all elements and Armguards Mantra, critical HP, CA",()=>{
  for(const w of weapons.filter(w=>w.name==="金砕棒")){
    const r=trial("430301",[],20,[jobMain(w.weaponId)],d=>d.protagonist.elementCode=w.elementCode);
    r.use("class4-monk:fixed:1");
    assert.equal(r.state.actionState.weaponCasts.counter.count,5);
    r.state.party[0].charge=100;
    assert.equal(r.step(undefined,{},true).events.find(e=>e.abilityId==="kanabo").hitCount,4);
  }
  const t=trial("430301",["200931","203061"],20,[jobMain("1040613400")]);
  t.use("200931");
  assert.equal(t.state.actionState.weaponCasts.martialLevel,2);
  t.state.party[0].charge=100;
  t.step(undefined,{},true,"upside");
  assert.equal(t.state.actionState.weaponCasts.martialLevel,4);
  assert.equal(t.state.actionState.statBuffs.find(b=>b.frame==="absorption").amount,30);
  const down=()=>enemyAttackDown(resolveEnemyDebuffs(t.state.actionState,t.state.turn,0));
  assert.equal(down(),7);
  t.use("203061");
  t.state.party[0].hp=1;
  t.step(undefined,{},false,"upside");
  assert.equal(t.state.actionState.weaponCasts.martialLevel,5);
  assert.equal(down(),14);
});

test("Relic Buster: Reboot applies to the unsplit Overskill hit as well as three regular swings",async t=>{
  const {simulateTurn}=await import("../../../apps/web/battle/simulation.ts");
  t.mock.method(globalThis,"fetch",async(_url,options)=>new Response(JSON.stringify(calculateBattleTurn(JSON.parse(options.body)))));
  for(const opus of [false,true]){
    const grid=[jobMain("1040021200"),...Array.from({length:4},(_,i)=>({
      ...jobMain("1040315300",i+2),level:150,uncapLevel:4,skillLevel:15}))];
    if(opus)grid.push({...jobMain("1040415100",6),level:200,uncapLevel:5,skill3Id:"1726"});
    const r=trial("450301",[],20,grid,d=>{d.characters=[];d.protagonist.elementCode="2";});
    r.use("class4-relic-buster:fixed:1");
    const before=structuredClone(r.state);
    const hit=r.step(undefined,{},false,"upside").events.find(e=>e.kind==="normal");
    assert.equal(hit.addedHit,true);
    assert.equal(hit.bodyHitCount,4);
    assert.equal(hit.pursuitHitCount,4);
    const {next}=await simulateTurn(r.setup,before,"upside",{secondsPerTurn:15,characters:{}},undefined,false);
    const echoes=next.events.filter(e=>e.kind==="pursuit");
    assert.equal(echoes.length,4);
    assert.ok(echoes.every(e=>e.note.includes("50%")));
  }
});

test("Relic Buster: Reboot uses current cells on each strike, including cells supplied by an ougi", () => {
  const simulate = (cells, charge, lightning = false) => {
    const r = trial("450301",lightning ? ["203281"] : [],20,[jobMain("1040021400")]);
    r.use("class4-relic-buster:fixed:1");
    r.state.actionState.weaponCasts.cells = cells;
    if (charge) r.state.party[0].charge = 100;
    (r.state.actionState.statBuffs ??= []).push({slot:0,frame:"highDouble",amount:1,status:"6107",expiresOnTurn:2});
    const result = r.step(undefined, {}, charge);
    const normals = result.events.filter(e => e.kind === "normal" && !e.actorPosition);
    return [normals.map(e => [e.attackCount,e.swings?.[0]?.pursuitPercent ?? 0]),r.state.actionState.weaponCasts.cells];
  };
  assert.deepEqual(simulate(1,false), [[[3,10],[1,0]],0]);
  assert.deepEqual(simulate(5,false), [[[3,50],[3,40]],3]);
  assert.deepEqual(simulate(0,true), [[[3,20]],1]);
  assert.deepEqual(simulate(0,true,true), [[[3,10]],0]);
});

test("Class IV fixed weapons: Reboot and Selene calculate cells before and after an attack",()=>{
  const r=trial("450301",[],20,[jobMain("1040021400")]);
  r.use("class4-relic-buster:fixed:1");
  assert.equal(r.step().events.find(e=>e.kind==="normal").swings[0].pursuitPercent,50);
  r.state.party[0].charge=100;
  r.step(undefined,{},true);
  assert.equal(r.state.actionState.weaponCasts.cells,5);
  const g=trial("450301",["201081"],20,[jobMain("1040514100")]);
  g.use("class4-relic-buster:fixed:1");
  g.use("201081");
  assert.equal(g.step(undefined,{},true).events.find(e=>e.abilityId==="selene").hitCount,6);
  g.step();
  g.step();
  assert.equal(g.state.actionState.weaponCasts.cells,4);
});

test("Class IV fixed weapons: Kusanagi opens at Lv2, Suppressor cleanses only once",()=>{
  const k=trial("460301",[],20,[jobMain("1040914900")]);
  assert.throws(()=>k.use("class4-yamato:fixed:1"),/予兆/);
  k.use("class4-yamato:fixed:1",{reactionSettings:{omenRequirement:21}});
  assert.equal(k.state.actionState.weaponCasts.yashiori,3);
  const s=trial("470301",[],20,[jobMain("1040317800")]);
  s.state.party[0].hp=1;
  s.state.party[0].debuffs=[{name:"test",removable:true},{name:"test2",removable:true}];
  s.step();
  assert.equal(s.state.party[0].hp,s.state.party[0].maxHp);
  assert.equal(s.state.party[0].debuffs.length,0);
  s.state.party[0].hp=1;
  s.step();
  assert.equal(s.state.party[0].hp,1);
});

test("Soldier trial: casting Ammunition Belt on an empty gun does not reload or allow Three-Round Burst",()=>{
  const r=trial("240301",["200581","202591"],20,[{...jobMain("1040504800"),level:100,skillLevel:10}],d=>
    Object.assign(d.protagonist,{masterLevel:30,completedJobIds:["250201"]}));
  r.state.party[0].charge=30;
  const left=()=>r.state.actionState.weaponCasts.ammo.left;
  const burst="ex2-soldier:fixed:1";
  assert.deepEqual(r.use("200581").filter(e=>e.kind==="normal").map(e=>e.attackCount),[3,3]);
  assert.equal(r.state.party[0].charge,100);
  assert.equal(left(),0);
  assert.throws(()=>r.use(burst),/バレット/);
  r.use("202591");
  assert.equal(left(),0);
  assert.throws(()=>r.use(burst),/バレット/);
  assert.equal(battleAbility(r.state,r.state.party[0],0,r.context).action,undefined);
  assert.ok(!r.step().events.some(e=>e.kind==="normal"&&!e.actorPosition));
  assert.equal(left(),6);
  r.use(burst);
  assert.equal(left(),3);
  r.step();
  assert.equal(left(),6);
});

test("Soldier trial: Full Fire requires a round and the active belt reloads after the last volley",()=>{
  const r=trial("240301",["200581","202591"],20,[{...jobMain("1040504800"),level:100,skillLevel:10}],d=>
    Object.assign(d.protagonist,{masterLevel:30,completedJobIds:["250201"]}));
  r.use("ex2-soldier:fixed:1");
  r.step();
  assert.equal(r.state.actionState.weaponCasts.ammo.left,0);
  const full=fullAutoOrder([r.state.party[0]],r.context).find(a=>a.key==="job/200581");
  assert.equal(autoAction(r.state,r.context,full),undefined);
  assert.throws(()=>r.use("200581"),/バレット/);
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn["200581"],undefined);
  r.step();
  assert.equal(r.state.actionState.weaponCasts.ammo.left,6);
  r.use("202591");
  assert.equal(autoAction(r.state,r.context,full).abilityId,"200581");
  assert.deepEqual(r.use("200581").filter(e=>e.kind==="normal").map(e=>e.attackCount),[3,3]);
  assert.equal(r.state.turn,3);
  assert.equal(r.state.actionState.weaponCasts.ammo.left,6);
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn["200581"],10);
});

test("Soldier trial: Blitzburst spends six rounds for 90%, reloads under Belt and stops at one remaining round",()=>{
  const r=trial("240301",["200131","202591"],20,[{...jobMain("1040504800"),level:100,skillLevel:10}],d=>
    Object.assign(d.protagonist,{masterLevel:30,completedJobIds:["250201"]}));
  r.state.party[0].charge=30;
  const burst="ex2-soldier:fixed:1";
  r.use(burst);
  r.step();
  assert.throws(()=>r.use("200131"),/バレット/);
  r.step(undefined,{},true);
  assert.equal(r.state.party[0].charge,0);
  r.use("202591");
  r.use("200131");
  const left=()=>r.state.actionState.weaponCasts.ammo.left;
  assert.equal(left(),6);
  assert.equal(r.state.party[0].charge,90);
  // 固定乱数で観測したDAを選択。測定した連撃率ではない。
  const hit3=r.step(undefined,{},false,"normal",()=>.85).events.find(e=>e.kind==="normal");
  assert.equal(hit3.attackCount,2);
  assert.equal(hit3.calculationPatch.battleEffects.jobAssassinPercent,undefined);
  assert.equal(left(),4);
  assert.equal(r.step(undefined,{},false,"upside").events.find(e=>e.kind==="normal").calculationPatch.battleEffects.jobAssassinPercent,300);
  assert.equal(left(),1);
  assert.equal(r.use(burst).find(e=>e.kind==="normal").attackCount,1);
  assert.equal(left(),6);
});

test("Blitzburst: first immediate attack consumes it and charge gets 250% instead of 300%",()=>{
  const prepare=()=>{
    const r=trial("240301",["200131","202591"],20,[jobMain("1040504800")]);
    r.use("202591");
    r.use("200131");
    r.step();
    return r;
  };
  const r=prepare();
  assert.equal(r.use("ex2-soldier:fixed:1").find(e=>e.kind==="normal").calculationPatch.battleEffects.jobAssassinPercent,300);
  assert.equal(r.step().events.find(e=>e.kind==="normal").calculationPatch.battleEffects.jobAssassinPercent,undefined);
  const charge=boost=>{
    const g=prepare();
    if(!boost) delete g.state.actionState.weaponCasts.blitzTurn;
    g.state.party[0].charge=100;
    return g.step(undefined,{},true).events.find(e=>e.kind==="charge-attack").damage.trace;
  };
  const base=charge(false), boosted=charge(true);
  assert.ok(Math.abs(boosted.commonPreAbilityDamage/base.commonPreAbilityDamage-3.5)<.01);
  assert.equal(boosted.attenuation.lines[0].threshold-base.attenuation.lines[0].threshold,500000);
});

test("Gunslinger trial: an empty attack expends Trine, manual Bullet Reload preserves the guaranteed TA",()=>{
  for(const manual of [false,true]){
    const r=trial("240201",["200131"],20,[{...jobMain("1040504800"),level:100,skillLevel:10}]);
    const [shot,trine,reload]=[1,2,3].map(i=>"ex1-gunslinger:fixed:"+i);
    r.state.party[0].charge=30;
    r.use("200131");
    assert.throws(()=>r.use(shot),/バレット/);
    r.use(trine);
    const row=frame=>r.state.actionState.statBuffs.find(b=>b.frame===frame);
    assert.equal(row("onceTA").expiresOnTurn,7);
    if(manual) r.use(reload);
    else r.step();
    assert.equal(r.state.actionState.weaponCasts.ammo.left,6);
    assert.equal(!!row("onceTA"),manual);
    assert.equal(row("trine").expiresOnTurn,7);
    assert.equal(row("trineDown").expiresOnTurn,7);
    const hit=r.use(shot).find(e=>e.kind==="normal");
    assert.equal(hit.attackCount,manual?3:1);
    assert.equal(hit.calculationPatch.battleEffects.jobAssassinPercent,manual?undefined:300);
    assert.equal(r.state.actionState.weaponCasts.ammo.left,manual?3:5);
    if(!manual) r.use(reload);
    assert.equal(r.state.actionState.weaponCasts.readyOnTurn[reload],manual?9:10);
  }
});

test("Relic Buster: Selene retains partial cells and Falsehood blocks only Limit Burst gauge",()=>{
  for (const selene of [false,true]) for (const cells of [2,4]) for (const opus of [false,true]) {
    const weapons=[jobMain(selene?"1040514100":"1040021400")];
    if(opus) weapons.push({...jobMain("1040212500",2),level:200,uncapLevel:5,skill3Id:"1726"});
    const r=trial("450301",["201081"],20,weapons);
    r.use("class4-relic-buster:fixed:1");
    r.state.actionState.weaponCasts.cells=cells;
    for(const m of r.state.party) m.charge=0;
    r.use("201081");
    const gain=25+cells*15;
    assert.deepEqual(r.state.party.map(m=>m.charge),opus?[0,0,0,0]:[gain,gain,Math.ceil(gain*.65),gain]);
    assert.equal(r.state.actionState.weaponCasts.cells,selene?cells:0);
    for(const {slot} of r.state.party){
      const amount=frame=>r.state.actionState.statBuffs.find(b=>b.frame===frame&&b.slot===slot)?.amount;
      assert.equal(amount("limitBurst"),25+cells*5);
      assert.equal(amount("limitCap"),5+cells*3);
    }
  }
});

test("Relic trial: Blitz Raid and Limit Burst at 0, 1, 3 and 5 cells with wind Freikugel",()=>{
  for (const [shots,cells,after] of [
    [["downside","downside","normal"],0,[100,65,47,55]],
    [["upside","upside"],1,[100,80,56,70]],
    [["normal"],3,[100,100,76,100]],
    [[],5,[100,100,95,100]]
  ]) {
    const r=trial("450301",["201101","201081"],20,[{...jobMain("1040504800"),level:100,skillLevel:10}],d=>
      Object.assign(d.protagonist,{masterLevel:30,completedJobIds:["250201"]}));
    r.state.party.forEach((m,i)=>m.charge=[30,40,30,30][i]);
    r.use("class4-relic-buster:fixed:1");
    for (const [i,mode] of shots.entries()) {
      const rolls=[.99,0]; // Force DA in the two observed DA cases.
      const g=r.step("201101",{},false,mode,()=>rolls.shift()??.5,true);
      assert.equal(g.events.filter(e=>e.abilityId==="machine").length,Number(i<2));
      assert.equal(r.state.party[0].charge,({0:[41,52,76],1:[70,100],3:[54]})[cells][i]);
    }
    assert.equal(r.state.actionState.weaponCasts.cells,cells);
    if (!cells) assert.throws(()=>r.use("201101"),/マシンセル/);
    r.use("201081");
    assert.deepEqual(r.state.party.map(m=>m.charge),after);
    assert.equal(r.state.actionState.weaponCasts.cells,0);
    assert.equal(r.state.actionState.weaponCasts.readyOnTurn["201081"],13);
  }
});

test("Relic Buster: ML20 Augment checks net loss after attack healing and cumulative enemy hits",()=>{
  const r=trial("450301",[],20,[jobMain("1040504800")],d=>d.protagonist.masterLevel=20);
  Object.assign(r.state.party[0],{hp:8000,maxHp:10000});
  Object.assign(r.state.enemy,{name:"ユーズド・木人",attacks:true});
  const req=buildBattleTurnRequest(r.setup,r.state,"downside",{secondsPerTurn:15,characters:{},
    reactionSettings:{target:"0",enemyTA:100,dodge:{"0":0}}},undefined,false);
  const g=calculateBattleTurn(req);
  const heal={kind:"effect",actorPosition:0,name:"奥義回復",effect:"party-heal",healingPercent:10,value:1000};
  const result=damage=>applyGeneratedTurn(r.state,g,[heal],{enemyAttack:{damage}});
  assert.equal(result(3499).party[0].hp,5501);
  assert.equal(result(3500).party[0].hp,7500);
  const triple=()=>applyGeneratedTurn(r.state,g,[],{rollEnemyAttack:true});
  const hit=triple().events.find(e=>e.kind==="enemy-damage").amount;
  assert.ok(hit>0);
  r.state.party[0].maxHp=r.state.party[0].hp=hit*12;
  assert.equal(triple().actionState.weaponCasts.cells,5);
});

test("Relic Buster: only elemental damage spends a defensive cell", () => {
  const r=trial("450301",[],20,[jobMain("1040504800")]);
  r.use("class4-relic-buster:fixed:1");
  const before=r.state.party[0].hp;
  for (const plain of [false,true]) {
    const after=enemyTurn(r,{},100,plain);
    assert.equal(after.party[0].hp,before-(plain?100:0));
    assert.equal(after.actionState.weaponCasts.cells,plain?4:3);
  }
});

test("Relic Buster: one-hit damage immunity protects cells and cells protect the barrier",()=>{
  const r=trial("450301",["201071"],20,[jobMain("1040504800")]);
  r.use("class4-relic-buster:fixed:1");
  r.use("201071");
  r.state.actionState.statBuffs.push({slot:0,frame:"centurion",amount:0,status:"10281",expiresOnTurn:4});
  const n=enemyTurn(r);
  assert.equal(n.actionState.weaponCasts.cells,4);
  assert.equal(n.party[0].shield.amount,4500);
  assert.ok(!n.actionState.statBuffs.some(b=>b.frame==="centurion"));
});

test("Dancer: Salsa stops at one maximum HP, not one current HP, including full auto",()=>{
  const r=trial("280201",[],20,[jobMain("1040105400")]);
  const key="ex1-dancer:fixed:1";
  const select=()=>battleAbility(r.state,r.state.party[0],0,r.context);
  const first=fullAutoOrder(r.state.party.slice(0,1),r.context).find(a=>a.index===0);
  r.state.party[0].hp=1;
  assert.equal(select().action.abilityId,key);
  r.use(key);
  assert.equal(r.state.party[0].hp,1);
  for(let i=1;i<10;i++){
    r.state.actionState.turn=r.state.turn+=5;
    r.use(key);
  }
  r.state.actionState.turn=r.state.turn+=5;
  assert.equal(r.state.party[0].maxHp,1);
  assert.throws(()=>r.use(key),/最大HP/);
  assert.equal(select().action,undefined);
  assert.equal(autoAction(r.state,r.context,first),undefined);
});

test("Dancer trial: Love Eternal at level 1 lets Principal copy an ougi at 30% and retains two turns of DATA",()=>{
  const r=trial("280201",[],20,[{...jobMain("1040105400"),level:1,uncapLevel:0}]);
  r.use("ex1-dancer:fixed:1");
  for(let i=0;i<5;i++)r.step();
  r.state.party.forEach(m=>m.charge=[100,100,100,30][m.slot]);
  r.use("ex1-dancer:fixed:2");
  const t=r.step(undefined,{},true);
  const attacks=t.events.filter(e=>e.kind==="charge-attack");
  assert.deepEqual(attacks.map(e=>e.actorPosition),[0,1,2,3]);
  assert.equal(attacks[0].name,"ブルー・ローゼス");
  assert.deepEqual(r.state.party.map(m=>m.charge),[0,0,0,0]);
  assert.ok(r.state.party.every(m=>m.shield.amount===4000));
  for(const m of r.state.party) for(const turn of [7,8,9]){
    const {da,ta}=multiattackBuffs(r.state.actionState,m.slot,turn);
    assert.deepEqual([da,ta],turn<9?[15,15]:[0,0]);
  }
  const next=r.step().events.filter(e=>e.kind==="normal"&&e.actorPosition===3);
  assert.equal(next.length,2);
});

test("Wind daggers: uncaps govern ougi and level gates govern Might III and the second skill",async()=>{
  const {resolveWeaponChargeAttack}=await import("../../../packages/calculator/weapon/weaponChargeProfiles.ts");
  const {selectedWeaponSkillId}=await import("../../../packages/calculator/weapon/weaponCatalog.ts");
  for(const [masterId,second] of [["1040105400","774"],["1040108200","377"]]){
    const slots=weapons.find(w=>w.weaponId===masterId).skillSlots;
    for(const level of [1,119,120,149,150])
      assert.deepEqual(slots.map(s=>selectedWeaponSkillId(s,{level})),[level<120?"211":"629",level<150?null:second]);
    for(const uncapLevel of [0,1,2,3,4])
      assert.equal(resolveWeaponChargeAttack({masterId,level:1,uncapLevel}).multiplier,[4,4,4,4.5,5][uncapLevel]);
  }
});

test("Love Eternal: later actors roll with the new TA buff in the same attack phase",()=>{
  for(const [uncapLevel,count] of [[0,1],[4,3]]){
    const r=trial("280201",[],20,[{...jobMain("1040105400"),level:1,uncapLevel}]);
    r.state.party.forEach(m=>m.charge=m.slot?0:100);
    const t=r.step(undefined,{characters:{1:{rates:{doubleAttackRatePercent:0,tripleAttackRatePercent:0}}}},true,"normal",()=>.25);
    const ally=t.events.find(e=>e.kind==="normal"&&e.actorPosition===1);
    assert.equal(ally.attackCount,count);
  }
});

test("Reunion: the initial CA is unbuffed, later allies get Wind ATK and their own HP-based Strength",()=>{
  for(const stage of [3,4]){
    const r=trial("280201",[],20,[{...jobMain("1040108200"),level:100,uncapLevel:stage}]);
    r.state.party.forEach(m=>m.charge=m.slot?0:100);
    Object.assign(r.state.party[1],{maxHp:10000,hp:5000});
    const strike=()=>{
      const t=r.step(undefined,{},true);
      const hit=t.events.find(e=>e.kind==="normal"&&e.actorPosition===1);
      const percent=key=>hit.calculation.baseDamage.stages.find(s=>s.stage===key)?.totalPercent??0;
      return [percent("elemental-attack"),percent("unique-attack-buff"),t.events.find(e=>e.kind==="charge-attack"&&!e.actorPosition)?.damage.trace.commonPreAbilityDamage];
    };
    const [wind,strength,base]=strike();
    assert.equal(strength,stage===4?10:0);
    for(let turn=2;turn<=5;turn++){
      r.state.party[1].charge=0;
      assert.deepEqual(strike().slice(0,2),[turn<=4?wind:wind-20,stage===4&&turn<=3?10:0]);
    }
    r.state.party[0].charge=100;
    assert.equal(strike()[2],base);
    r.state.party[0].charge=100;
    assert.ok(strike()[2]>base);
  }
});

test("Maverick: the CA critical buff starts after the hit and applies to the next ally",()=>{
  const r=trial("170301",[],20,[jobMain("1040707800")]);
  r.state.party.forEach(m=>m.charge=m.slot?0:100);
  const t=r.step(undefined,{},true,"upside");
  assert.equal(t.events.find(e=>e.kind==="charge-attack").damage.criticalDamageBonusPercent,0);
  const ally=t.events.find(e=>e.kind==="normal"&&e.actorPosition===1).calculation;
  assert.equal(ally.protagonistNormalAttackSupport.criticalDamageBonusPercent,20);
});

test("Doctor trial: Modify applies passive charge modifiers on opening potions, after Refine and on restore",async()=>{
  const {applyItem}=await import("../../../packages/battle/battleState.ts");
  const {calculateNormalAttackFromRequest}=await import("../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts");
  const r=trial("200301",["200471"],20,[{...jobMain("1040105400"),level:1,uncapLevel:0}],d=>
    Object.assign(d.protagonist,{masterLevel:30,perfectionProofLevel:6,completedJobIds:["250201"]}));
  const response=calculateNormalAttackFromRequest(r.setup.request);
  r.setup.doctorChargeModifiers=response.doctorChargeModifiers;
  r.setup.protagonistMaxHp=18262;
  r.setup.characterMaxHp={1:7750,2:7009,3:6795};
  const start=createInitialBattleState(r.setup);
  const blue={potion:"all",scope:"all",healPercent:35,name:"オール"};
  const green={inventoryKey:"curePotion",healPercent:50,name:"キュア"};
  start.party.forEach(m=>m.charge=0);
  assert.deepEqual(applyItem(start,blue).party.map(m=>m.charge),[36,30,20,30]);
  Object.assign(r.state,start);
  r.use("ex2-doctor:fixed:1");
  assert.equal(applyItem(r.state,green,2),r.state);
  Object.assign(r.state.party[0],{hp:17012,charge:48});
  Object.assign(r.state.party[2],{hp:5491,charge:0});
  const mc=applyItem(r.state,green,0);
  assert.deepEqual([mc.party[0].hp,mc.party[0].charge,mc.party[2].charge],[18262,84,0]);
  const saved=serializeBattleSession(r.setup,r.state,[],{secondsPerTurn:15,characters:{}},"downside");
  const restored=restoreBattleSession(saved,r.setup,createInitialBattleState(r.setup)).state;
  const grim=applyItem(restored,green,2);
  assert.deepEqual([grim.party[2].hp,grim.party[2].charge,grim.party[0].charge],[7009,20,48]);
  restored.actionState.statBuffs.push({slot:2,frame:"shorted",amount:0,expiresOnTurn:3});
  assert.equal(applyItem(restored,green,2).party[2].charge,0);
  Object.assign(r.state.party[0],{hp:16948,charge:0});
  r.use("200471");
  const boosted=applyItem(r.state,green,0);
  assert.deepEqual([boosted.party[0].hp,boosted.party[0].charge],[18262,66]);
});

test("Doctor trial: High Immunity grants two lasting buffs, Shorted blocks gains but allows ougis",async()=>{
  const {statStatuses}=await import("../../../packages/battle/statBuffs.ts");
  const r=trial("200301",["200471","202711"],20,[{...jobMain("1040105400"),level:1,uncapLevel:0}],d=>
    Object.assign(d.protagonist,{masterLevel:30,perfectionProofLevel:6,completedJobIds:["250201"]}));
  const buffs=()=>countActiveBuffs(r.state.actionState,r.state.party[0],r.state.turn);
  const gauge=()=>r.state.party.map(m=>m.charge);
  const attack=(ca=false)=>r.step(undefined,{characters:{1:{rates:{doubleAttackRatePercent:100,tripleAttackRatePercent:0}}}},ca);
  r.state.items.curePotion=0;
  r.state.party.forEach((m,i)=>m.charge=[30,40,30,30][i]);
  assert.throws(()=>r.use("202711"),/ポーション/);
  r.use("ex2-doctor:fixed:1");
  r.use("202711");
  assert.equal(r.state.items.curePotion,0);
  assert.deepEqual(gauge(),[30,40,30,30]);
  r.use("200471");
  assert.equal(buffs(),7);
  assert.equal(statStatuses(r.state.actionState,0,1).length,7);
  attack();
  assert.deepEqual(gauge(),[53,84,92,30]);
  assert.equal(buffs(),5);
  attack();
  r.state.party[3].charge=50; // T2 被弾後
  assert.deepEqual(gauge(),[76,100,100,50]);
  assert.equal(buffs(),4);
  assert.equal(statStatuses(r.state.actionState,0,3).filter(b=>b.label.includes("ショート")).length,1);
  attack(true);
  for(let turn=4;turn<=5;turn++){
    assert.deepEqual(gauge(),[76,0,0,50]);
    attack();
  }
  assert.deepEqual(gauge(),[76,0,0,50]);
  attack();
  assert.deepEqual(gauge(),[89,22,25,50]); // T6 敵攻撃前
});

test("Doctor: Shorted does not reserve a following ougi at 99% or grant charge on hit and counter", () => {
  const doctor = () => {
    const r = trial("200301",["200471","200461"],20,[jobMain("1040612700")], d => {
      d.protagonist.elementCode = "1";
      Object.assign(d.characters[1], {characterId:"3040456000",elementCode:"6"});
    });
    r.setup.request.enemy.name = "ユーズド・木人";
    r.use("200471");
    r.step();
    r.step();
    return r;
  };
  for (const charge of [99,100]) {
    const r = doctor();
    r.state.party[0].charge = 100;
    r.state.party[2].charge = charge;
    const events = r.step(undefined,{},true).events;
    assert.ok(events.some(e => e.kind === "charge-attack" && !e.actorPosition));
    assert.ok(events.some(e => e.actorPosition === 2 && e.kind === (charge === 99 ? "normal" : "charge-attack")));
    assert.equal(r.state.party[2].charge, charge === 99 ? 99 : 0);
  }
  const r = doctor();
  r.context.deck.characters[2].limitBonuses = {supportLevel:3};
  r.use({kind:"weapon-ability",abilityId:"200461",characterSlot:3});
  r.state.party[3].charge = 30;
  const next = enemyTurn(r,{reactionSettings:{target:"3"}},1000);
  assert.ok(next.events.some(e => e.note.includes("マッドバイタリティ・反撃")));
  assert.equal(next.party[3].charge,30);
});

test("Doctor trial: Outperform loses only reactivation on non-damaging ougis, barrier absorbs 701 twice",async()=>{
  const {statStatuses}=await import("../../../packages/battle/statBuffs.ts");
  const r=trial("200301",["202701","202691"],20,[{...jobMain("1040105400"),level:1,uncapLevel:0}]);
  const count=i=>countActiveBuffs(r.state.actionState,r.state.party[i],r.state.turn);
  const grim=()=>r.state.party[2];
  Object.assign(grim(),{hp:7009,maxHp:7009});
  r.state.party.forEach(m=>m.charge=0);
  r.use({kind:"weapon-ability",abilityId:"202701",characterSlot:2});
  r.use({kind:"weapon-ability",abilityId:"202691",characterSlot:1});
  assert.deepEqual([count(1),count(2)],[5,3]);
  for(const hp of [6308,5607,4906]){
    r.step();
    assert.equal(grim().hp,hp);
  }
  r.state.party.forEach(m=>m.charge=m.slot===3?30:100);
  const t=r.step(undefined,{},true);
  assert.equal(t.events.filter(e=>e.actorPosition===2&&e.kind==="charge-attack").length,2);
  assert.equal(r.state.party[3].charge,70);
  assert.deepEqual([grim().hp,grim().shield.amount],[4906,3299]);
  assert.equal(count(2),8);
  assert.equal(statStatuses(r.state.actionState,2,5).filter(b=>b.label.includes("トランセンド")).length,3);
  assert.equal(applyStats(r.state.actionState,2,5).jobChargePercent,60);
  assert.ok(!r.state.actionState.statBuffs.some(b=>b.frame==="outperform"));
  for(let i=0;i<2;i++){
    r.step();
    assert.deepEqual([grim().hp,grim().shield.amount],[4906,2598]);
  }
  r.state.party.forEach(m=>m.charge=m.slot===2?100:0);
  assert.equal(r.step(undefined,{},true).events.filter(e=>e.actorPosition===2&&e.kind==="charge-attack").length,1);
});

test("Doctor trial: Mad Vitality rounds HP loss down, ongoing Outperform uses the current maximum",()=>{
  const r=trial("200301",["202701","200461"]);
  const member=()=>r.state.party[3];
  Object.assign(member(),{maxHp:6795,hp:6795});
  const mad=characterSlot=>r.use({kind:"weapon-ability",abilityId:"200461",characterSlot});
  r.use({kind:"weapon-ability",abilityId:"202701",characterSlot:3});
  mad(3);
  assert.deepEqual([member().maxHp,member().hp],[6116,6116]);
  assert.equal(countActiveBuffs(r.state.actionState,member(),1),6);
  for(const hp of [5504,4892,4280]){
    r.step();
    assert.equal(member().hp,hp);
  }
  mad(3);
  assert.deepEqual([member().maxHp,member().hp],[5436,4280]);
  for(const hp of [3736,3192,3192]){
    r.step();
    assert.equal(member().hp,hp);
  }
  Object.assign(r.state.party[2],{maxHp:7009,hp:7009});
  mad(2);
  assert.equal(r.state.party[2].maxHp,6309);
});

test("Lancer Origin: Feast counter then 80th-hit plain damage only during Spiral",()=>{
  const r=trial("190501",["204061","202201"],50,[jobMain("1040217400")]);
  for(let i=0;i<6;i++)r.step();
  r.use("204061");
  r.use("202201");
  r.state.enemy.buffs=[{removable:false},{removable:true}];
  const casts=r.state.actionState.weaponCasts;
  assert.equal(casts.mythicalArmsSpent,true);
  casts.spiralHits=75;
  const after=()=>enemyTurn(r,{reactionSettings:{target:"0"}});
  const withProc=after();
  assert.equal(withProc.actionState.weaponCasts.spiralHits,0);
  const proc=withProc.events.filter(e=>e.note?.includes("螺旋創・80hit"));
  assert.equal(proc.length,1);
  assert.equal(proc[0].amount,2000000);
  assert.equal(withProc.enemy.buffs.length,1);
  casts.spiralHits=74;
  const before=after();
  assert.equal(before.actionState.weaponCasts.spiralHits,79);
  assert.equal(before.enemy.hp-withProc.enemy.hp,2000000);
  casts.spiralHits=75;
  r.state.actionState.weaponDebuffs=[];
  assert.equal(after().enemy.buffs.length,2);
});

test("Doctor trial: 679.4 rounds up, turn reduction, partial barrier and Death's Grace remain separate",()=>{
  for (const mode of ["none","barrier","reduce","grace"]) {
    const r=trial("200301",["202701"],20,[{...jobMain("1040108200"),level:1,uncapLevel:0}]);
    Object.assign(r.state.party[3],{maxHp:6794,hp:6794});
    r.use({kind:"weapon-ability",abilityId:"202701",characterSlot:3});
    if(mode==="barrier") r.state.party[3].shield={amount:600,expiresOnTurn:2};
    if(mode==="reduce") r.state.party[3].af={turnReduction:50};
    if(mode==="grace"){
      r.state.party[3].hp=5000;
      r.state.actionState.statBuffs.push({frame:"deathGrace",slot:3,status:"1484",amount:1,expiresOnTurn:3});
    }
    r.step();
    assert.equal(r.state.party[3].hp,{none:6114,barrier:6714,reduce:6454,grace:5680}[mode]);
  }
});

test("Doctor trial: old saves with truncated remaining HP migrate without healing",()=>{
  const r=trial("200301",["200461"]);
  r.setup.characterMaxHp={1:7749,2:7009,3:6795};
  Object.assign(r.state,createInitialBattleState(r.setup));
  r.use({kind:"weapon-ability",abilityId:"200461",characterSlot:2});
  const restore=()=>{
    const saved=serializeBattleSession(r.setup,r.state,[],{secondsPerTurn:15,characters:{}},"downside");
    const m=restoreBattleSession(saved,r.setup,createInitialBattleState(r.setup)).state.party[2];
    return [m.hp,m.maxHp,m.madBaseHp];
  };
  assert.deepEqual(restore(),[6309,6309,7009]);
  Object.assign(r.state.party[2],{hp:6308,maxHp:6308});
  assert.deepEqual(restore(),[6308,6309,7009]);
});

test("Sage trial: Therapeutic Stance heals during cooldown and after a manual heal without extending its ATK buff", () => {
  const r = sageTrial();
  r.context.deck.protagonist.abilityIds = ["201741"];
  r.setup.request.enemy.name = "ユーズド・木人";
  const max = [12366,5378,4853,4639];
  r.state.party.forEach((m,i) => Object.assign(m, { maxHp:max[i], hp:max[i] }));
  r.use("201741");
  r.use(sageId);
  const attack = () => applyStats(r.state.actionState,0,r.state.turn)?.uniqueBuffPercent ?? 0;
  const boosted = 15849.8 * (1 + attack() / 100);
  checkTrialNormals(boosted, [17331,18220,17906,16912]);
  while (r.state.turn < 4) r.step();
  const special = (damage, left, ready) => {
    r.state.actionState.enemyCt.current = 3;
    Object.assign(r.state, enemyTurn(r, {reactionSettings:{target:"0"}}, damage));
    assert.equal(r.state.actionState.weaponCasts.therapy ?? 0, left);
    assert.equal(r.state.actionState.weaponCasts.readyOnTurn[sageId], ready);
    assert.equal(attack(), 0);
  };
  [11209,2483,2072,861].forEach((hp,i) => { r.state.party[i].hp = hp; });
  special(1146,1,6);
  assert.deepEqual(r.state.party.map(m => m.hp), [12366,5378,4853,3589]);
  checkTrialNormals(15849.8 * (1 + attack() / 100), [16437,15533,15153,16532,16342,15771,15961,16627,16025,15882]);
  while (r.state.turn < 8) r.step();
  [12366,2461,3449,3589].forEach((hp,i) => { r.state.party[i].hp = hp; });
  r.use(sageId);
  assert.equal(attack(), 10);
  assert.deepEqual(r.state.party.map(m => m.hp), max);
  special(1185,0,13);
  assert.deepEqual(r.state.party.map(m => m.hp), max);
});

test("Sage trial: Cathedral and Heavenly Call count separately through a fully shielded special",()=>{
  const r=trial("120301",["202391","201741"],20,[],deck=>{deck.protagonist.masterLevel=30;});
  r.setup.request.enemy.name="ユーズド・木人";
  const count=(slot=0)=>countActiveBuffs(r.state.actionState,r.state.party[slot],r.state.turn);
  r.use("202391");
  assert.equal(count(),3);
  assert.equal(count(1),2);
  assert.deepEqual(r.state.party.map(m=>m.shield.amount),[10000,10000,10000,10000]);
  r.use("201741");
  assert.equal(count(),6);
  assert.equal(count(1),4);
  r.state.actionState.enemyCt.current=3;
  Object.assign(r.state,enemyTurn(r,{},100));
  assert.equal(r.state.actionState.weaponCasts.therapy,1);
  assert.equal(r.state.party[0].shield.amount,9920);
  assert.equal(r.state.actionState.statBuffs.find(b=>!b.slot&&b.frame==="cathedral").amount,2);
  assert.ok(r.state.events.some(e=>e.note==="セラプティク・スタンス・ヒールオールIII＋"));
  assert.equal(count(),5);
  assert.equal(count(1),3);
});

test("Sage trial: Heavenly Call removes the remaining Stance and Veil, then Lapin grants five effects",async()=>{
  const {statStatuses}=await import("../../../packages/battle/statBuffs.ts");
  const r=trial("120301",["201741","202381"]);
  const m=()=>r.state.party[0];
  const count=()=>countActiveBuffs(r.state.actionState,m(),r.state.turn);
  r.use("202381");
  r.use("201741");
  assert.equal(count(),5);
  r.step();
  const casts=r.state.actionState.weaponCasts;
  casts.therapy=1;
  Object.assign(m(),{maxHp:13991,hp:4258,charge:100});
  Object.assign(r.state,enemyTurn(r,{},6000));
  assert.equal(m().hp,13991);
  assert.equal(m().charge,100);
  assert.equal(r.state.actionState.weaponCasts.autoRevive,false);
  assert.equal(r.state.actionState.weaponCasts.therapy,undefined);
  assert.ok(!m().veil);
  assert.ok(r.state.party[1].veil);
  assert.equal(r.state.actionState.weaponCasts.readyOnTurn["201741"],11);
  assert.equal(count(),5);
  const labels=statStatuses(r.state.actionState,0,r.state.turn).map(s=>s.label);
  assert.equal(labels.filter(s=>s.includes("ルヴニールラパン")).length,5);
  const t=r.step();
  assert.equal(t.events.find(e=>e.kind==="normal"&&!e.actorPosition).attackCount,3);
  assert.equal(t.events.find(e=>e.abilityId==="lapin").hitCount,3);
});

test("Sage trial: Extreme Lignoid excludes the crest without changing the saved formation",()=>{
  const setup=name=>{
    const r=trial("120301",["3050","201741","7233"],20,[{...jobMain("1040201500"),skillLevel:20}],deck=>{
      Object.assign(deck.protagonist,{masterLevel:30,perfectionProofLevel:6,completedJobIds:[...healingJobs,"120401"],
        memorialItems:{includeExtinctionCrestInLocalResults:true,items:{"9006":{enabled:true,level:25}}}});
    });
    Object.assign(r.setup.request.enemy,{name,elementCode:"1"});
    Object.assign(r.state.party[0],{maxHp:13991,hp:13991,charge:30});
    return r;
  };
  for(const [name,hp] of [
    ["オールド・木人",10281],["訓練用タレットα",10281],["スウォーム・木人",10011],
    ["エクストリーム・木人＋",10011],["エクストリーム・木人+",10011],
  ]){
    const r=setup(name);
    r.use("7233");
    assert.equal(r.state.party[0].hp,8157);
    r.use("3050");
    assert.equal(r.state.party[0].hp,hp,name);
    assert.equal(r.context.deck.protagonist.memorialItems.includeExtinctionCrestInLocalResults,true);
  }
  const r=setup("エクストリーム・木人＋");
  r.use("201741");
  const after=enemyTurn(r,{weaponSkillState:{enemyCtMax:3,enemyCt:3}},10467,true);
  assert.equal(after.party[0].hp,9704);
  assert.equal(after.events.find(e=>e.kind==="heal"&&e.target===after.party[0].name).amount,6180);
});

test("Special reactions: explicit full CT triggers Mosh, Diligence, Safe Haven, Heel Time and Yamato on custom enemies",()=>{
  const full={weaponSkillState:{enemyCt:2,enemyCtMax:2}};
  const mosh=trial("270301",["200681"],20,[jobMain("1040814500")]);
  mosh.use("200681");
  mosh.state.party[1].charge=0;
  const charged=enemyTurn(mosh,full);
  assert.equal(charged.actionState.enemyCt?.current,0);
  assert.equal(charged.party[1].charge,40);

  const monk=trial("430301",["203041"]);
  monk.use("class4-monk:fixed:1");
  monk.state.actionState.weaponCasts.martialLevel=5;
  monk.use("203041");
  monk.state.party[1].hp-=2000;
  assert.ok(enemyTurn(monk,full).events.some(e=>e.kind==="heal"&&e.note.includes("孜孜忽忽")));

  const king=trial("170401",["203621"]);
  king.use("203621");
  const notFull=enemyTurn(king,{weaponSkillState:{enemyCt:1,enemyCtMax:2}});
  assert.ok(notFull.actionState.weaponCasts.readyOnTurn["203621"]);
  assert.equal(enemyTurn(king,full).actionState.weaponCasts.readyOnTurn["203621"],undefined);

  const wrestler=trial("160301",["202511"],20,[jobMain("1040612700")]);
  wrestler.context.deck.protagonist.elementCode="1";
  assert.ok(enemyTurn(wrestler,full).events.some(e=>e.note?.includes("ヒール・タイム・特殊技後")));

  const yamato=trial("460301",[]);
  yamato.use("class4-yamato:fixed:1",{reactionSettings:{omenRequirement:21}});
  assert.ok(enemyTurn(yamato,{...full,reactionSettings:{omenType:"stance"}}).actionState.weaponCasts.guidance);
});

test("Spartan trial: Quick cannot extend Hoplites, which overwrites both Quick effects", () => {
  for (const quickFirst of [false, true]) {
    const r = trial("110301", ["202551","202561","220"]);
    const counts = () => r.state.party.map(m => countActiveBuffs(r.state.actionState, m, r.state.turn));
    r.use(quickFirst ? "220" : "202551");
    assert.deepEqual(counts(), Array(4).fill(quickFirst ? 2 : 5));
    r.step();
    r.use(quickFirst ? "202551" : "220");
    assert.deepEqual(counts(), [5,5,5,5]);
    for (const m of r.state.party) {
      assert.deepEqual(multiattackBuffs(r.state.actionState, m.slot, 2), {da:100, ta:50, source:"ホプリテス"});
      assert.deepEqual(r.state.actionState.statBuffs.filter(b => b.slot === m.slot).map(b => b.expiresOnTurn),
        Array(5).fill(quickFirst ? 5 : 4));
    }
    if (quickFirst) {
      r.use("class4-spartan:fixed:1");
      assert.deepEqual(counts(), [9,8,8,8]);
    } else {
      [15224,5583,5110,4853].forEach((hp,i) => Object.assign(r.state.party[i], {hp, maxHp:hp}));
      r.use("202561");
      assert.deepEqual(r.state.party.map(m => m.hp), [9135,3350,3066,2912]);
      assert.deepEqual(counts(), [9,9,9,9]);
    }
  }
});

test("Spartan trial: old combined Hoplites saves replace overlapping Quick once", () => {
  const r = trial("110301", ["202551","202561","220"]);
  r.use("220");
  for (const {slot} of r.state.party)
    r.state.actionState.statBuffs.push({frame:"hoplite", slot, amount:10, status:"", expiresOnTurn:4});
  const save = serializeBattleSession(r.setup, r.state, [], {secondsPerTurn:15, characters:{}}, "downside");
  const {state} = restoreBattleSession(save, r.setup, createInitialBattleState(r.setup));
  assert.equal(state.actionState.statBuffs.length, 20);
  assert.deepEqual(multiattackBuffs(state.actionState, 0, 1), {da:100, ta:50, source:"ホプリテス"});
  assert.equal(countActiveBuffs(state.actionState, state.party[0], 4), 0);
});

test("Spartan trial: Thermopylae uses the HP left after damage for Molon Labe and Hoplites", () => {
  const damage = (start, loss, buff = "202561") => {
    const r = trial("110301", ["202531",buff]);
    r.use(buff);
    Object.assign(r.state.party[0], { maxHp: 10000, hp: start });
    delete r.state.party[0].shield;
    const next = enemyTurn(r, {}, loss);
    assert.equal(next.party[0].hp, start - loss);
    return next.events.filter(e => e.kind === "automatic-ability" && e.note.includes("テルモピュライ")).map(e => e.amount);
  };
  const hits = damage(6000, 4000);
  assert.equal(hits.length, 5);
  assert.deepEqual(hits, damage(2100, 100));
  assert.ok(damage(6000, 5900)[0] > hits[0]);
  assert.deepEqual(damage(6000, 4000, "202551"), damage(2100, 100, "202551"));
  assert.ok(damage(6000, 5900, "202551")[0] < damage(6000, 4000, "202551")[0]);
  assert.deepEqual(damage(6000, 3500), []);
});

test("Spartan trial: serialized turn waits for periodic healing before requesting automatic damage", async () => {
  const {beginGeneratedTurn,resolveTurnEnd} = await import("../../../packages/battle/battleState.ts");
  const {calculations} = await import("../../../apps/server/routes/calculations.ts");
  const wire = value => JSON.parse(JSON.stringify(value));
  for (const hp of [6000,6200]) {
    const r = trial("110301", ["202531","202561"]);
    r.use("202561");
    Object.assign(r.state.party[0], {maxHp:10000,hp});
    delete r.state.party[0].shield;
    r.state.actionState.statBuffs.push({frame:"refresh",amount:10,slot:0,status:"1002",expiresOnTurn:3});
    r.state.enemy.attacks = true;
    const request = buildBattleTurnRequest(r.setup,r.state,"downside",{secondsPerTurn:15,characters:{}},undefined,false);
    const result = calculations.get("/api/simulate-turn")(wire(request));
    const generated = wire(result);
    assert.deepEqual(wire(structuredClone(result)),generated);
    const {next} = beginGeneratedTurn(r.state,generated,[],{enemyAttack:{damage:4000}});
    const turn = resolveTurnEnd(next,generated);
    const step = turn.next();
    assert.equal(next.party[0].hp, hp - 3600);
    assert.equal(step.done, hp === 6200);
    if (!step.done) {
      assert.equal(step.value.protagonistCurrentHpPercent,24);
      const skill = calculations.get("/api/calculate-thermopylae")(wire(step.value));
      const end = turn.next(wire(skill));
      assert.equal(end.done,true);
      assert.equal(end.value.events.filter(e => e.kind === "automatic-ability" && e.note.includes("テルモピュライ")).length,5);
    }
  }
});

test("Spartan trial: Thermopylae keeps a larger barrier and restores 2000 on consecutive red HP turns without shifting CT", () => {
  const r = trial("110301", ["202531","202561"]);
  Object.assign(r.state.party[0], {maxHp:15224, hp:15224});
  r.use("202561");
  r.step();
  r.use("202531");
  assert.equal(r.state.party[0].shield.amount, 3000);
  assert.ok(r.state.events.some(e => e.note.includes("既存バリア3000を維持")));
  for (const hp of [4568,3806,1688,146,1]) {
    r.state.party[0].hp = hp;
    delete r.state.party[0].shield;
    r.step();
    const active = hp < 3806;
    const events = r.state.events.filter(e => e.turn === r.state.turn - 1 && e.note.includes("テルモピュライ"));
    assert.equal(events.filter(e => e.kind === "automatic-ability").length, active ? 5 : 0);
    assert.equal(r.state.party[0].shield?.amount, active ? 2000 : undefined);
    assert.equal(r.state.actionState.weaponCasts.readyOnTurn["202531"], 7);
  }
});

test("Sumo trial: Shiranui and Storm give four and three buffs, counted separately for Well-Honed Body", async () => {
  const {statStatuses} = await import("../../../packages/battle/statBuffs.ts");
  const r = trial("160401", ["203531","203521"]);
  const buffs = () => countActiveBuffs(r.state.actionState, r.state.party[0], r.state.turn);
  Object.assign(r.state.party[0], {hp:12004, maxHp:12004});
  r.use("class5-sumahihito:fixed:1");
  assert.equal(buffs(), 4);
  r.use("203531");
  assert.equal(r.state.party[0].hp, 9003);
  assert.equal(buffs(), 7);
  assert.equal(statStatuses(r.state.actionState,0,1).filter(b => /風雲之志.*あと3T/.test(b.label)).length, 3);
  const before = structuredClone(r.state);
  const turn = r.step();
  const c = turn.events.find(e => e.kind === "normal").calculation;
  assert.equal(c.incomingDamage.defensePercent, 185);
  assert.equal(c.baseDamage.damageBeforeRandomAndCap, 1936); // 1000 × 1.21 × 1.60
  assert.equal(c.bodyDamageAttenuation.damageCapUpPercent, 30);
  assert.equal(c.bodyDamageAttenuation.postAttenuationPercent, 30);
  for (const dispel of [1,2]) {
    const after = applyGeneratedTurn(before,turn,[],{artifactConditions:{dispel}});
    assert.ok(after.events.some(e => e.note?.includes("研ぎ澄まされし身体")));
    assert.equal(countActiveBuffs(after.actionState, after.party[0], after.turn), 7);
  }
  r.step();
  assert.equal(buffs(), 4);
  r.step();
  assert.equal(buffs(), 1); // veil
});

test("Sumo trial: 10-stack cap, 18-buff activation, and six hits only after Combat Prowess", () => {
  for (const n of [0,3,10,17,18]) {
    const r = trial("160401");
    r.setup.request.battleEffects = {buffCount:n};
    const before = structuredClone(r.state);
    const result = r.step();
    const c = result.events.find(e => e.kind === "normal").calculation;
    assert.equal(c.incomingDamage.defensePercent, 5 * Math.min(10,n));
    assert.equal(c.baseDamage.damageBeforeRandomAndCap, 1000 + 30 * Math.min(10,n));
    assert.equal(c.bodyDamageAttenuation.damageCapUpPercent, 10);
    assert.equal(c.bodyDamageAttenuation.postAttenuationPercent, 10);
    const i = result.events.findIndex(e => e.abilityId === "combatProwess");
    assert.equal(i >= 0, n >= 18);
    if (n < 18) continue;
    assert.equal(result.events[i+1].effect, "prowess-taken");
    assert.equal(r.state.actionState.weaponDebuffs.find(b => b.kind === "slapDefense").expiresOnTurn, 3);
    const hit = {kind:"damage", actorPosition:1, damage:100};
    const next = applyGeneratedTurn(before,result,[{...hit,kind:"automatic-ability",actorPosition:0},
      result.events[i+1], ...Array(7).fill(hit)]);
    assert.equal(before.enemy.hp-next.enemy.hp, 100+6*130+100);
    assert.equal(next.actionState.artifactTaken, undefined);
  }
});

test("Sumo trial: Champ triggers on each normal attack below 18 buffs but never on a charge attack", () => {
  const r = trial("160401", ["203541"],20,[jobMain("1040612700")]);
  r.step();
  r.state.actionState.weaponCasts = {readyOnTurn:{}, champ:true, sumoDouble:2};
  r.state.actionState.statBuffs = [{frame:"champ", slot:0, amount:1, status:"", expiresOnTurn:Number.MAX_SAFE_INTEGER}];
  const result = r.step();
  assert.equal(result.events.filter(e => e.abilityId === "combatProwess" && e.name.includes("白星")).length, 2);
  r.state.party[0].charge = 100;
  assert.ok(!r.step(undefined,{},true).events.some(e => e.abilityId === "combatProwess"));
});

test("Sumo trial: negative base rates offset bonuses before the zero floor", () => {
  const r = trial("160401");
  const rates = r.step().events.find(e => e.kind === "normal").calculation.multiattackRates;
  assert.deepEqual([rates.doubleAttackRatePercent,rates.tripleAttackRatePercent], [0,0]);
  assert.deepEqual([rates.uncappedDoubleAttackRatePercent,rates.uncappedTripleAttackRatePercent], [-40,-45]);
  const rows = r.state.actionState.statBuffs ??= [];
  rows.push({frame:"partyTA", slot:0, amount:45, status:"1044", expiresOnTurn:10});
  const attack = () => r.step(undefined,{},false,"upside").events.find(e => e.kind === "normal").attackCount;
  assert.equal(attack(), 1);
  r.state.actionState.statBuffs[0].amount = 46;
  assert.equal(attack(), 3);
});

test("Forest Walker: protagonist gains attack, defense, DA and TA from turn one through turn ten", () => {
  const r = trial("410301");
  for (const turn of [1,2,5,10,11]) {
    r.state.turn = turn;
    if (r.state.actionState) r.state.actionState.turn = turn;
    const count = Math.min(turn,10);
    const rates = multiattackBuffs(r.state.actionState ?? {},0,turn,1,0,false,"410301");
    assert.deepEqual([rates.da,rates.ta], [4*count,2*count]);
    assert.equal(multiattackBuffs({},1,turn,1,0,false,"410301").da, 0);
    const c = r.step().events.find(e => e.kind === "normal").calculation;
    assert.equal(c.incomingDamage.defensePercent, 3*count);
    assert.equal(c.baseDamage.damageBeforeRandomAndCap, 1000+30*count);
  }
});

test("Spartan trial: attack-start cleanse uses the selected mode without weapon effects or a rate override", () => {
  for (const [mode, roll, expected] of [
    ["upside", 0.99, true], ["downside", 0, false], ["normal", 0.2499, true], ["normal", 0.25, false],
  ]) {
    const r = trial("110301");
    r.state.party[0].debuffs = [{name:"暗闇"}];
    const req = buildBattleTurnRequest(r.setup, r.state, mode, {secondsPerTurn:15, characters:{}}, undefined, false);
    const result = calculateBattleTurn(req, () => roll);
    const after = applyGeneratedTurn(r.state, result, [], {random: () => 1 - roll});
    assert.equal(after.party[0].debuffs.length, expected ? 0 : 1, mode + " " + roll);
    assert.equal(after.events.some(e => e.actor === "窮地への抗拒"), expected);
  }
});

test("Spartan trial: Undauntable works at job level one without Master Level or Rampart",()=>{
  const r=trial("110301",[],1);
  r.state.party[0].debuffs=[{name:"解除対象"}];
  const hp=r.state.party[0].hp;
  const next=enemyTurn(r,{reactionSettings:{target:"0",dodge:{0:0},spartanCleanse:100,undauntableChance:100}},1000);
  assert.deepEqual(next.party[0].debuffs,[]);
  assert.equal(hp-next.party[0].hp,500);
  assert.equal(next.events.filter(e=>e.actor==="窮地への抗拒").length,1);
});

test("Spartan trial: attack-start cleanse rolls separately from damage cut and never removes locked effects", () => {
  for (const [job,chance,expected] of [["110301",100,true],["110301",0,false],["110201",100,false]]) {
    const r = trial(job);
    r.state.party[0].debuffs = [{name:"古い"},{name:"新しい"},{name:"固定",removable:false}];
    r.state.party[1].debuffs = [{name:"仲間"}];
    r.step(undefined,{reactionSettings:{spartanCleanse:chance,undauntableChance:100-chance}});
    assert.deepEqual(r.state.party[0].debuffs.map(d=>d.name), expected ? ["古い","固定"] : ["古い","新しい","固定"]);
    assert.equal(r.state.party[1].debuffs.length,1);
  }
});

test("Spartan trial: cleansing charge gain down restores the same attack's gauge gain", () => {
  function gain(chance, newer) {
    const r = trial("110301");
    r.step();
    r.state.party[0].charge = 0;
    r.state.party[0].debuffs = [{status:"1406",name:"ゲージ上昇量DOWN",expiresOnTurn:5}];
    if (newer) r.state.party[0].debuffs.push({name:"暗闇"});
    (r.state.actionState.statBuffs ??= []).push({frame:"abyssDown",slot:0,amount:35,status:"",expiresOnTurn:5});
    r.step(undefined,{reactionSettings:{spartanCleanse:chance}});
    return r.state.party[0].charge;
  }
  assert.ok(gain(100,false) > gain(0,false));
  assert.equal(gain(100,true),gain(0,false));
});

test("Spartan trial: only a pre-existing blind can be cleansed before the first swing", () => {
  const r = trial("110301");
  const settings = {reactionSettings:{target:"0",spartanCleanse:100}};
  Object.assign(r.state, enemyTurn(r, {...settings,debuffSettings:{incomingChance:100,incomingKind:"blind"}}));
  assert.equal(r.state.party[0].debuffs[0]?.status, "1032");
  r.use("class4-spartan:fixed:1",settings);
  assert.equal(r.state.party[0].debuffs.length, 1);
  const result = r.step(undefined,settings);
  assert.equal(result.events.find(e => e.kind === "normal" && !e.actorPosition).misses, undefined);
  assert.equal(r.state.party[0].debuffs.length, 0);
  assert.equal(r.state.events.filter(e => e.actor === "窮地への抗拒").length, 1);
});

test("Wrestler: Knifehand takes the hit before countering and upgrades hostility at ML30", () => {
  const id = "class4-wrestler:fixed:1";
  function begin(level, hpPercent) {
    const run = trial("160301");
    run.context.deck.protagonist.masterLevel = level;
    run.state.enemy.attacks = true;
    run.state.party[0].hp = Math.ceil(run.state.party[0].maxHp * hpPercent / 100);
    run.use(id);
    assert.equal(run.state.actionState.weaponCasts.readyOnTurn[id],6);
    assert.equal(applyStats(run.state.actionState,0,1).defenseBuffPercent,30);
    assert.equal(applyStats(run.state.actionState,0,3)?.defenseBuffPercent ?? 0,0);
    assert.deepEqual(run.state.actionState.statBuffs.filter(b=>b.expiresOnTurn > 3).map(b=>b.frame),["falseFinish"]);
    const req = buildBattleTurnRequest(run.setup,run.state,"downside",{secondsPerTurn:15,characters:{}},undefined,false);
    const result = calculateBattleTurn(req, () => .5);
    assert.equal(result.incomingAttack.stance,false);
    const after = damage => applyGeneratedTurn(run.state,result,[],{enemyAttack:{damage,note:"通常攻撃"}});
    const hit = after(100);
    assert.equal(hit.party[0].hp,run.state.party[0].hp-100);
    assert.ok(hit.events.some(e => e.note?.includes("被ダメージカウンター ×3.5")));
    assert.equal(hit.actionState.weaponCasts.counter.count,2);
    assert.equal(after(0).actionState.weaponCasts.counter.count,3);
    return result;
  }
  const basic = begin(29,100);
  assert.equal(basic.incomingAttack.probabilities[0].percent,50);
  const full = begin(30,100);
  const half = begin(30,50);
  assert.deepEqual(full.incomingAttack.probabilities,[{slot:0,percent:100}]);
  const attack = result => result.events.find(e=>e.kind==="normal" && e.actorPosition===0).calculation;
  assert.equal(attack(basic).baseDamage.attackBeforeDefense,10500);
  assert.equal(attack(full).baseDamage.attackBeforeDefense,13650);
  assert.ok(Math.abs(attack(half).baseDamage.attackBeforeDefense - 16800) < 1);
});

test("Grappler line: dodge and counter for two enemy phases, independent of Monk weapons", () => {
  for (const [job,slug,rank,attack,base,normals,counters] of [
    ["160001","class1-grappler",1,10,0,[],[]],
    ["160101","class2-kung-fu",1,10,2822.1,[2698,2797,2848,2769,2947,2924,2842],[5453,5515,5560]],
    ["160201","class3-ogre",2,20,2944.68,[2913,2936,3013,2972,3089,2928,2981,2807,2986],[10018,10286]],
  ]) {
    const run = trial(job);
    run.state.enemy.attacks = true;
    run.use(slug+":fixed:1");
    assert.equal(applyStats(run.state.actionState,0,1).normalBuffPercent,attack);
    const multiplier = rank === 1 ? 2 : 3.5;
    checkTrialNormals(base,normals);
    checkTrialNormals(base * multiplier,counters);
    for (let i = 0; i < 3; i++) {
      const req = buildBattleTurnRequest(run.setup,run.state,"downside",{secondsPerTurn:15,characters:{}},undefined,false);
      const generated = calculateBattleTurn(req, () => .5);
      const hp = run.state.party[0].hp;
      const next = applyGeneratedTurn(run.state, generated, [], {enemyAttack:{damage:100,note:"通常攻撃"}});
      if (i < 2) {
        assert.equal(next.party[0].hp,hp);
        assert.deepEqual(next.actionState.weaponCasts.counter,{count:2-i,expires:3,rank});
        assert.ok(next.events.some(e => e.note?.includes("回避カウンター ×"+multiplier)));
      } else {
        assert.equal(next.party[0].hp,hp-100);
        assert.equal(next.actionState.weaponCasts.counter,undefined);
      }
      Object.assign(run.state,next);
    }
  }
});

test("Valkyrie: Resonance affects the next hit, stacks and refreshes, then expires on T12", () => {
  const run = trial("190201");
  checkTrialNormals(20386,[20529,20652,19530,19856,20468,21039,19653,19408,19714,21100,20998,21059,19816,21243,19714,21222,20325,20203,20835,20285]);
  const key = "class3-valkyrie:fixed:";
  for (const [turn,slot,index,bonus,r,y] of [
    [1,1,35,0,1032,75860],[1,3,0,0,1037,58763],[6,3,0,25,1040,64085],
    [8,1,34,50,1034,86046],[12,3,0,0,1047,59330],
  ]) {
    while (run.state.turn < turn) run.step();
    const trace = run.step(key+slot,{},false,"normal",() => (index+.5)/51).events
      .find(e => e.kind === "manual-ability").damage.trace;
    assert.equal(trace.damageContributions.abilityBuff ?? 0,bonus);
    assert.equal(skillHit(trialStages(trace,20386,22,.36+bonus/100),r/1000,0),y);
  }
  const dragoon = trial("190101");
  checkTrialNormals(20904.89,[20550,21428,19860,21658]);
  const first = dragoon.step("class2-dragoon:fixed:1",{},false,"normal",() => 8.5/51)
    .events.find(e => e.kind === "manual-ability").damage.trace;
  assert.equal(skillHit(trialStages(first,20904.89,22,.36),.996,0),49377);
});

test("Lancer line: Dual Impulse distinguishes personal and party duration, axe debuffs and spear break extension", () => {
  const spear = [{weaponId:"1040212700",slot:1,position:"main",level:150,uncapLevel:4,skillLevel:15}];
  for (const [id,key,selfDA,partyDA,ta] of [["190001","class1-lancer",100,5,0],
    ["190101","class2-dragoon",100,10,0],["190201","class3-valkyrie",0,10,5]]) {
    const run = trial(id,[],20,spear);
    run.use(key+":fixed:2");
    const rates = (i,t) => multiattackBuffs(run.state.actionState,i,t);
    assert.equal(rates(0,1).da,selfDA + partyDA);
    assert.equal(rates(0,1).ta,ta ? 105 : 0);
    assert.equal(rates(0,2).da,partyDA);
    assert.equal(rates(1,3).ta,ta);
    assert.equal(rates(1,3).da,partyDA);
    assert.equal(rates(1,4).da,0);
    Object.assign(run.state.enemy.modeBar,{mode:3,points:0,remainingSeconds:40});
    run.use(key+":fixed:1");
    assert.ok(run.state.enemy.modeBar.remainingSeconds > (ta ? 90 : 60));
  }
  const axe = trial("190201",[],20,[{weaponId:"1040315100",slot:1,position:"main",level:250,uncapLevel:6,skillLevel:1}]);
  axe.context.deck.protagonist.elementCode = "6";
  axe.step("class3-valkyrie:fixed:2",{},false,"upside");
  assert.equal(multiattackBuffs(axe.state.actionState,1,1).da,0);
  assert.deepEqual(resolveEnemyDebuffs(axe.state.actionState,1,0).shared.map(e => e.kind),["impulseIII","impulseTriple"]);
  Object.assign(axe.state.enemy.modeBar,{mode:2,points:6000000});
  // trial applies effect packets only, isolating the reduction from the damage itself.
  axe.use("class3-valkyrie:fixed:1");
  assert.equal(axe.state.enemy.modeBar.points,5700000);
});

test("Chaos Ruler: Vengeance only shortens debuff skills, ML30 Delay III stacks separately from Mist", () => {
  const id = "class4-chaos-ruder:fixed:1";
  for (const ml of [19,20,30]) {
    const run = trial("150301",["1600"]);
    run.context.deck.protagonist.masterLevel = ml;
    run.setup.request.enemy.name = "ユーズド・木人";
    run.use("1600");
    run.state.actionState.enemyCt.current = 2;
    assert.equal(run.state.actionState.weaponCasts.readyOnTurn["1600"],ml >= 20 ? 4 : 5);
    const hit = run.use(id).find(e => e.kind === "manual-ability");
    assert.equal(hit.damage.trace.intrinsicMultiplier,3);
    assert.equal(run.state.actionState.enemyCt.current,1);
    assert.equal(run.state.actionState.weaponCasts.readyOnTurn[id],5);
    const resolved = () => resolveEnemyDebuffs(run.state.actionState,run.state.turn,0);
    assert.equal(enemyAttackDown(resolved()),ml === 30 ? 35 : 25);
    assert.equal(applySharedEnemyDebuffs({},resolved()).enemyDefenseDownPercent,ml === 30 ? 35 : 25);
    if (ml < 30) continue;
    for (let i = 0; i < 3; i++) {
      for (let n = 0; n < 4; n++) run.step();
      run.use(id);
    }
    const stacks = resolved().shared.filter(e => e.kind.startsWith("chaos"));
    assert.deepEqual(stacks.map(e=>e.count),[3,3]);
    assert.equal(resolveEnemyDebuffs(run.state.actionState,13,stacks[0].expiresAt).shared.length,0);
  }
});

test("Robin Hood trial: Fleetfox Arrows refill on each protagonist charge attack up to three", () => {
  for (const [start,gauge,repeat,expected] of [[0,100,false,2],[0,100,true,3],[1,100,false,3],[0,0,false,0]]) {
    const r = trial("440301",[],20,[jobMain("1040708700")], deck => deck.protagonist.elementCode = "2");
    r.step();
    r.state.actionState.weaponCasts = {readyOnTurn:{},arrows:start,...(repeat ? {recastCharge:true} : {})};
    r.state.party[0].charge = gauge;
    r.state.party[1].charge = 100;
    const charges = r.step(undefined,{},true).events.filter(e => e.kind === "charge-attack");
    assert.equal(charges.filter(e => !e.actorPosition).length,repeat ? 2 : gauge ? 1 : 0);
    assert.ok(charges.some(e => e.actorPosition === 1));
    assert.equal(r.state.actionState.weaponCasts.arrows,expected);
  }
});

test("Job CT: suction, slow and gravity accept a custom bar without another CT skill", () => {
  for (const [job,id,weapon,current,expected] of [
    ["130401","class5-manadiver:fixed:1",null,1,0],
    ["130401","class5-manadiver:fixed:1",null,0,0],
    ["180301","1910","1040802100",1,0],
    ["420301","200901","1040502500",1,0],
    ["450301","203361","1040016100",1,0],
    ["300301","202981",null,1,1],
    ["190201","class3-valkyrie:fixed:3","1040204600",1,1],
  ]) {
    const r = trial(job,id.includes(":") ? [] : [id],20,weapon ? [jobMain(weapon)] : [],deck => {
      if (weapon) deck.protagonist.elementCode = weapons.find(w => w.weaponId === weapon).elementCode;
    });
    r.state.party[0].charge = 0;
    const settings = {weaponSkillState:{enemyCtMax:2,enemyCt:current},reactionSettings:job==="130401"?{manatura:"luwoh"}:{}};
    r.step(id,settings,false,"upside");
    const ct = r.state.actionState.enemyCt;
    assert.equal(ct?.current,expected,id);
    assert.equal(ct.max,["300301","190201"].includes(job) ? 3 : 2,id);
    if (job === "130401") assert.equal(r.state.party[0].charge,current ? 30 : 0);
  }
});

test("Kengo: Returning Blade drains observed CT before advancing the enemy action", () => {
  for (const [current,broken,immune,before,after] of [
    [2,false,0,1,2], [2,true,0,1,1], [2,false,1,2,0], [0,false,0,0,1], [1,false,0,0,1],
  ]) {
    const r = trial("220301",["202221"],20,[jobMain("1040908800")], deck => deck.protagonist.elementCode = "1");
    const settings = {weaponSkillState:{enemyCtMax:2,enemyCt:current},enemyInBreak:broken,debuffSettings:{immune}};
    r.use("202221",settings);
    const t = r.step(undefined,settings);
    assert.ok(t.events.some(e => e.abilityId === "returning"));
    assert.equal(t.enemyCtBeforeAction?.current,before);
    assert.equal(t.endState.enemyCt?.current,after);
  }
});

test("Monk trial: both charge attacks raise Martial Arts, including the reactivation", () => {
  for (const [weapon,start,repeat,expected] of [
    ["1040612700",0,false,1], ["1040612700",0,true,2], ["1040612700",9,true,10], ["1040613400",0,true,4],
  ]) {
    const r = trial("430301",[],20,[jobMain(weapon)], deck => {
      deck.protagonist.elementCode = weapons.find(w => w.weaponId === weapon).elementCode;
    });
    r.step();
    r.state.actionState.weaponCasts = {readyOnTurn:{},martialLevel:start,...(repeat ? {recastCharge:true} : {})};
    r.state.party[0].charge = 100;
    const charges = r.step(undefined,{},true).events.filter(e => !e.actorPosition && e.kind === "charge-attack");
    assert.equal(charges.length,repeat ? 2 : 1);
    assert.equal(r.state.actionState.weaponCasts.martialLevel,expected);
    if (repeat && !start) assert.ok(charges[1].damage.trace.commonPreAbilityDamage > charges[0].damage.trace.commonPreAbilityDamage);
  }
});

test("Monk: stance, damage skills, ougi and four-hit Mantra work without the special staff", async () => {
  const { calculateTurnEndWeaponAbilities } = await import("../../../packages/battle/weaponAutomaticAbilities.ts");
  for (const ml of [0,30]) {
    const run = trial("430301",["1000"],20,[{weaponId:"1040612700",slot:1,position:"main",level:150,uncapLevel:4,skillLevel:15}]);
    Object.assign(run.context.deck.protagonist,{masterLevel:ml,elementCode:"1"});
    run.use("class4-monk:fixed:1");
    const level = ml === 30 ? 2 : 1;
    assert.deepEqual(run.state.actionState.weaponCasts.counter,{count:3,expires:3,rank:"monk"});
    assert.equal(run.state.actionState.weaponCasts.martialLevel,level);
    run.use("1000");
    assert.equal(run.state.actionState.weaponCasts.martialLevel,level+1);
    run.state.party[0].charge = 100;
    const req = buildBattleTurnRequest(run.setup,run.state,"upside",{secondsPerTurn:15,characters:{}},undefined,true);
    const result = calculateBattleTurn(req);
    assert.equal(result.endState.weaponCasts.martialLevel,level+2);
    const end = calculateTurnEndWeaponAbilities({...req.calculation,...result.weaponTurnEnd});
    assert.deepEqual(end.events.map(e=>[e.name,e.hitCount,e.damage?.trace.intrinsicMultiplier]),[["武芸百般",4,2]]);
  }
});

test("Paladin: all six MC elements force the correct hit element for one turn and combine with Athena", () => {
  for (const [i,element] of [..."風火水土闇光"].entries()) {
    const weaponId = ["1040000000","1040000100","1040000300","1040001300","1040000500","1040003100"][i];
    const run = trial("110401",[],20,[{weaponId,slot:1,position:"main",level:150,uncapLevel:4,skillLevel:1}]);
    run.context.deck.protagonist.elementCode = String(i+1);
    run.setup.request.enemy.name = "ユーズド・木人";
    run.state.enemy.attacks = true;
    run.use("class5-paladin:fixed:1");
    const buffs = run.state.actionState.allyBuffs[1];
    assert.equal(mitigateHit(1000,buffs,1,0).damage,200);
    assert.equal(mitigateHit(1000,buffs,2,0).damage,1000);
    assert.equal(mitigateHit(1000,{...buffs,"1019_0_30":{count:1,expiresOnTurn:2}},1,0).damage,0);
    assert.ok(rhomphaiaStatuses(run.state.actionState,1,1).some(e => e.label.includes(element+"属性")),element+JSON.stringify(buffs));
    const attack = run.step().incomingAttack;
    assert.deepEqual(attack.elements.map(e=>e.name),[element]);
    assert.equal(run.step().incomingAttack.elements,undefined);
  }
});

test("Doctor: Vaccine acts at turn end, ML30 stacks persist, green and blue potions apply job bonuses", async () => {
  const { applyItem } = await import("../../../packages/battle/battleState.ts");
  const run = trial("200301");
  run.context.deck.protagonist.masterLevel = 30;
  Object.assign(run.state,createInitialBattleState(run.setup));
  const start = run.state.items.curePotion;
  const id = "ex2-doctor:fixed:1";
  run.state.party[1].debuffs = [{name:"A"},{name:"B",removable:false}];
  run.use(id);
  assert.equal(run.state.items.curePotion,start+1);
  assert.equal(run.state.party[1].debuffs.length,2);
  run.state.party[1].debuffs.push({name:"C"});
  Object.assign(run.state.party[1],{hp:100,maxHp:1000,charge:0});
  const cure = applyItem(run.state,{inventoryKey:"curePotion",healPercent:50,name:"キュア"},1);
  assert.deepEqual([cure.party[1].hp,cure.party[1].charge],[700,30]);
  const blue = applyItem(run.state,{potion:"all",scope:"all",healPercent:35,name:"オール"});
  assert.deepEqual([blue.party[1].hp,blue.party[1].charge],[520,30]);
  run.step();
  assert.deepEqual(run.state.party[1].debuffs.map(d=>d.name),["B"]);
  assert.equal(run.state.party[1].hp,215); // Lv20 回復力+15%
  run.state.party[1].debuffs.push({name:"D"});
  run.step();
  assert.equal(run.state.party[1].debuffs.length,2);
  for (let t=7; t<=19; t+=6) {
    while (run.state.turn < t) run.step();
    run.use(id);
    const effects = applyStats(run.state.actionState,1,100);
    assert.equal(effects.stackedBuffPercent,Math.min(30,10+(t-1)/6*10));
    assert.equal(effects.defenseBuffPercent,effects.stackedBuffPercent);
  }
});

test("Doctor: victory interrupts Vaccine and Lifesaver without changing final HP or debuffs", () => {
  const run = trial("200301");
  run.use("ex2-doctor:fixed:1");
  Object.assign(run.state.party[1],{hp:100,maxHp:1000,debuffs:[{name:"A"}]});
  const req = buildBattleTurnRequest(run.setup,run.state,"downside",{secondsPerTurn:15,characters:{}},undefined,false);
  const generated = calculateBattleTurn(req);
  const next = applyGeneratedTurn(run.state,generated,[{kind:"damage",actorPosition:0,damage:run.state.enemy.hp}]);
  assert.equal(next.enemy.hp,0);
  assert.equal(next.party[1].hp,100);
  assert.deepEqual(next.party[1].debuffs.map(d=>d.name),["A"]);
  assert.ok(!next.events.some(e=>e.actor === "ポーションリファイン" || e.note === "ライフセービング"));
});

test("Thief family: Break Assassin applies only on break, with the normal attack buff independent", () => {
  for (const [job,slug,sharp] of [["140001","class1-thief",250],["140101","class2-raider",250],
    ["140201","class3-hawkeye",400],["140301","class4-vigilante",350]]) {
    for (const broken of [false,true]) {
      const run = trial(job);
      if (job === "140301") run.context.deck.protagonist.masterLevel = 30;
      run.use(slug+":fixed:1");
      assert.equal(applyStats(run.state.actionState,0,1).normalBuffPercent,sharp === 400 ? 15 : 20);
      const hit = run.step(undefined,{enemyInBreak:broken}).events.find(e=>e.kind === "normal" && e.actorPosition === 0);
      const stage = hit.calculation.baseDamage.stages.find(s=>s.stage === "assassin-attack");
      assert.equal(stage?.totalPercent,broken ? sharp : undefined);
      assert.equal(!!hit.calculation.banditEcho,job === "140301");
      assert.equal(applyStats(run.state.actionState,0,2),undefined);
    }
  }
  const run = trial("140201",["1000"]);
  run.use("class3-hawkeye:fixed:1");
  run.use("1000",{enemyInBreak:true});
  assert.ok(!run.state.actionState.statBuffs.some(b=>b.frame === "breakAssassin"));
  assert.equal(applyStats(run.state.actionState,0,1).normalBuffPercent,15);
});

test("Bounty: separate attempts, baseline and cap, no extra damage, Trick Step only acts on OD", () => {
  for (const [job,slug,n] of [["140001","class1-thief",1],["140101","class2-raider",2],["140201","class3-hawkeye",3]]) {
    const run = trial(job);
    const result = run.step(slug+":fixed:2",{},false,"upside");
    assert.equal(run.state.enemy.bounty,n);
    assert.equal(result.events.some(e=>e.kind==="manual-ability"),false);
    assert.equal(run.state.actionState.weaponCasts.readyOnTurn[slug+":fixed:2"],4);
  }
  const ex = trial("100301",["6002","6001"]);
  ex.setup.request.battleEffects = {enemyBountyLevel:8};
  ex.step("6002",{},false,"upside");
  assert.equal(ex.state.enemy.bounty,1);
  ex.step("6001",{},false,"upside");
  assert.equal(ex.state.enemy.bounty,1);
  const step = trial("100301",["5010"]);
  Object.assign(step.state.enemy.modeBar,{mode:2,points:2000000});
  step.use("5010");
  assert.equal(step.state.enemy.modeBar.points,1600000);
  const raider = trial("140101");
  raider.state.enemy.modeBar.points = 1000000;
  raider.use("class2-raider:fixed:3");
  assert.equal(raider.state.enemy.modeBar.points,1000000);
  raider.use("class2-raider:fixed:2");
  assert.equal(raider.state.enemy.bounty,2); // Both attempts have a 100% chance even in downside mode.
});

const harpGrid = [{weaponId:"1040814500",slot:1,position:"main",level:150,uncapLevel:4,skillLevel:15}];
test("Harpist family: healing amount and cap, five refresh ticks, Grande and Pilfer by main hand", () => {
  for (const harp of [false,true]) {
    const main = harp ? harpGrid : [{...harpGrid[0],weaponId:"1040108200"}];
    const run = trial("180101",["3120"],20,main);
    const id = "class2-minstrel:fixed:";
    run.use(id+1);
    const heal = run.use("3120").find(e=>e.effect === "party-heal");
    assert.equal(heal.value,harp ? 1800 : 1650);
    assert.equal(heal.healingPercent,harp ? 6.5 : 5.5);
    run.use(id+3);
    Object.assign(run.state.party[1],{maxHp:10000,hp:100});
    for (let n=1;n<=6;n++) {
      run.step();
      const boosted = Math.min(3,n);
      const ordinary = Math.min(5,n)-boosted;
      assert.equal(run.state.party[1].hp,100+boosted*(harp ? 425 : 195)+ordinary*(harp ? 354 : 177));
    }
    const star = trial("180201",["1600"],20,main);
    const key = "class3-superstar:fixed:";
    const mainWeaponKind = harp ? "9" : "2";
    const button = battleAbility(star.state, star.state.party[0], 2, { ...star.context, mainWeaponKind });
    assert.equal(button.title, `味方全体のDA率＋${harp ? 70 : 30}ポイント（3T）`);
    const ex = trial("180001", ["266"], 20, main);
    const exButton = battleAbility(ex.state, ex.state.party[0], 2, { ...ex.context, mainWeaponKind });
    assert.equal(exButton.title, `味方全体のDA率＋${harp ? 60 : 20}ポイント（3T）`);
    star.use(key+1);
    star.step(key+2,{},false,"upside");
    star.use(key+3);
    const state = star.state.actionState;
    assert.equal(multiattackBuffs(state,1,3).da,harp ? 70 : 30);
    assert.equal(multiattackBuffs(state,1,4).da,0);
    assert.equal(state.statBuffs.find(b=>b.frame==="pilfer" && b.slot===1).amount,harp ? 30 : 5);
    star.use("1600");
    assert.equal(enemyAttackDown(resolveEnemyDebuffs(star.state.actionState,1,0)),harp ? 25 : 0);
  }
});

test("Harpist: Charm blocks full CT, protects HP, and expires without spending CT", () => {
  const run = trial("180001",[],20,harpGrid);
  run.setup.request.enemy.name = "ユーズド・木人";
  run.state.enemy.attacks = true;
  run.use("class1-harpist:fixed:1");
  run.step("class1-harpist:fixed:2",{},false,"upside");
  const s = run.state.actionState;
  assert.equal(applySharedEnemyDebuffs({},resolveEnemyDebuffs(s,1,0)).enemyCharmed,true);
  assert.equal(applySharedEnemyDebuffs({},resolveEnemyDebuffs(s,1,180)).enemyCharmed,undefined);
  s.enemyCt.current = s.enemyCt.max;
  const req = buildBattleTurnRequest(run.setup,run.state,"upside",{secondsPerTurn:15,characters:{}},undefined,false);
  const g = calculateBattleTurn(req);
  const next = applyGeneratedTurn(run.state,g,[],{enemyAttack:{damage:100}});
  assert.equal(next.actionState.enemyCt.current,s.enemyCt.max);
  assert.equal(next.party[0].hp,run.state.party[0].hp);
  assert.ok(next.events.some(e=>e.note === "魅了・行動不能"));
  assert.ok(!next.events.some(e=>e.note?.includes("CT満タン")));
});

test("Elysian: ML30 healing and resistance stacks persist, elemental boost ends after three turns", () => {
  const run = trial("180301",[],20,harpGrid);
  run.context.deck.protagonist.masterLevel = 30;
  const key = "class4-elysian:fixed:1";
  run.use(key);
  assert.equal(run.state.actionState.weaponCasts.readyOnTurn[key],7);
  assert.equal(applyStats(run.state.actionState,0,1).elementAttackPercent,20);
  assert.equal(applyStats(run.state.actionState,0,4).elementAttackPercent,undefined);
  for (let i=0;i<6;i++) run.step();
  run.use(key);
  const amount = frame=>run.state.actionState.statBuffs.find(b=>b.frame===frame && b.slot===1).amount;
  assert.equal(amount("overtureCap"),25);
  assert.equal(amount("conclusionResist"),20);
});

test("Fortress and Holy Saber: one damage nullification vs one turn of substitute and 50% cut", () => {
  for (const [job,id,loss] of [["110101","class2-fortress:fixed:3",0],["110201","class3-holy-saber:fixed:3",50]]) {
    const run = trial(job);
    run.state.enemy.attacks = true;
    run.use(id);
    if (!loss) assert.equal(applyStats(run.state.actionState,0,1).quirkPenalty,20);
    const req = buildBattleTurnRequest(run.setup,run.state,"downside",{secondsPerTurn:15,characters:{}},undefined,false);
    const g = calculateBattleTurn(req);
    if (loss) {
      assert.equal(g.incomingAttack.slot,0);
      assert.equal(g.incomingAttack.covered,undefined);
      assert.equal(g.incomingAttack.substitute,true);
    }
    const next = applyGeneratedTurn(run.state,g,[],{enemyAttack:{damage:100}});
    assert.equal(run.state.party[0].hp-next.party[0].hp,loss);
    assert.equal(applyStats(next.actionState,0,2),undefined);
  }
});

test("Revive: select only a defeated, revivable frontliner and restore it to the attack order", () => {
  for (const [job,id,ct,turn] of [["120201","class3-bishop:fixed:3",10,1],["120301","3030",10,1],
    ["100301","3030",12,99],["100301","3030",12,100]]) {
    const run = trial(job,id==="3030" ? [id] : []);
    if (turn > 1) {
      run.step();
      run.state.turn = run.state.actionState.turn = turn;
    }
    const cast = () => calculateBattleTurn(buildBattleTurnRequest(run.setup,run.state,"downside",{secondsPerTurn:15,characters:{}},
      {kind:"weapon-ability",abilityId:id,characterSlot:2},false));
    assert.throws(cast,/戦闘不能/);
    const ally = run.state.party[2];
    Object.assign(ally,{hp:0,maxHp:1001,quirk:{noRevive:true}});
    assert.throws(cast,/戦闘不能/);
    delete ally.quirk;
    const g = cast();
    const next = applyGeneratedTurn(run.state,g,g.events.filter(e=>e.kind==="effect"));
    assert.equal(next.party[2].hp,job === "120201" ? 564 : job === "120301" ? 574 : 251);
    assert.equal(next.actionState.weaponCasts.readyOnTurn[id],turn+ct);
    assert.ok(!next.actionState.defeatedPositions?.includes(2));
    Object.assign(run.state,next);
    assert.ok(run.step().events.some(e=>e.kind==="normal" && e.actorPosition===2));
  }
});

test("Gladiator and Chrysaor: Decimate and auxiliary ougi with ordinary weapons", () => {
  const main = {weaponId:"1040016100",slot:1,position:"main",level:150,uncapLevel:4,skillLevel:15};
  const sub = {...main,slot:2,position:"grid"};
  for (const [job,key] of [["300201","class3-gladiator"],["300301","class4-chrysaor"]]) {
    const ii = job === "300301";
    const decimate = ii ? "200501" : key+":fixed:3";
    const args = weapons => {
      const run = trial(job,ii ? ["200501"] : [],20,weapons);
      run.context.deck.protagonist.elementCode = "1";
      if (ii) run.context.deck.protagonist.masterLevel = 30;
      return run;
    };
    const solo = args([main]);
    assert.throws(()=>solo.use(key+":fixed:1"),/第2枠/);
    assert.equal(solo.use(decimate).find(e=>e.kind==="manual-ability").hitCount,5);
    const run = args([main,sub]);
    assert.equal(run.use(decimate).find(e=>e.kind==="manual-ability").hitCount,10);
    run.state.party[0].charge = 0;
    run.use(key+":fixed:1");
    assert.equal(run.state.party[0].charge,ii ? 30 : 0);
    run.state.party[0].charge = 100;
    const charge = run.step(undefined,{},true).events.find(e=>e.kind==="charge-attack" && !e.actorPosition);
    assert.equal(charge.damage.trace.damageContributions.bladeSwap,20);
    assert.equal(charge.damage.trace.capContributions.bladeSwap,ii ? 10 : undefined);
    assert.equal(run.state.actionState.weaponCasts.bladeSwap,undefined);
    const paused = args([main,sub]);
    paused.use(key+":fixed:1");
    paused.step();
    assert.equal(!!paused.state.actionState.weaponCasts.bladeSwap,ii);
  }
});

test("Grand mains: uncap affects charge even below Lv150, level gates affect skills only",async()=>{
  const {resolveWeaponChargeAttack}=await import("../../../packages/calculator/weapon/weaponChargeProfiles.ts");
  const {selectedWeaponSkillId}=await import("../../../packages/calculator/weapon/weaponCatalog.ts");
  for(const [masterId,base,upgrade,levelGate,second,third] of [
    ["1040502500","208","626",120,"369"],
    ["1040504300","210","628",120,"869"],
    ["1040612700","provisional:inferno-celere","1422",150,"632"],
    ["1040708700","26","1417",120,"2"],
    ["1040814500","1792",null,0,"1848","1784"]
  ]){
    const slots=weapons.find(w=>w.weaponId===masterId).skillSlots;
    for(const level of [1,119,120,149,150]){
      const expected=[upgrade&&level>=levelGate?upgrade:base,levelGate===120&&level<150?null:second];
      if(third)expected.push(level>=150?third:null);
      assert.deepEqual(slots.map(s=>selectedWeaponSkillId(s,{level})),expected);
    }
    for(const uncapLevel of [0,1,2,3,4])
      assert.equal(resolveWeaponChargeAttack({masterId,level:1,uncapLevel}).multiplier,[4,4,4,4.5,5][uncapLevel]);
    assert.ok(!resolveWeaponChargeAttack({masterId,level:150,uncapLevel:5}));
  }
});

function grandTrial(job,weaponId,stage){
  const elementCode=weapons.find(w=>w.weaponId===weaponId).elementCode;
  const r=trial(job,[],20,[{...jobMain(weaponId),level:100,uncapLevel:stage}],d=>d.protagonist.elementCode=elementCode);
  r.state.party.forEach((m,i)=>m.charge=i?0:100);
  return r;
}

test("Grand mains: Benedia boosts subsequent actors for three turns in the ougi frame",()=>{
  for(const stage of [3,4]){
    const r=grandTrial("420301","1040502500",stage);
    const t=r.step(undefined,{},true);
    const amount=stage===4?15:10;
    const ally=t.events.find(e=>e.kind==="normal"&&e.actorPosition===1);
    assert.equal(ally.calculation.baseDamage.stages.find(s=>s.stage==="normal-weapon-skill").totalPercent,amount);
    for(const m of r.state.party){
      const b=applyStats(r.state.actionState,m.slot,3);
      assert.equal(b.abilityBuffPercent,amount);
      assert.equal(b.normalBuffPercent,amount);
      assert.ok(!applyStats(r.state.actionState,m.slot,4)?.abilityBuffPercent);
    }
  }
});

test("Grand mains: AK-4A 10-second defense debuff and 4-star refund precede the next actor",()=>{
  for(const stage of [3,4]){
    const r=grandTrial("420301","1040504300",stage);
    r.state.party[1].charge=80;
    const t=r.step(undefined,{secondsPerTurn:5},true);
    assert.deepEqual(t.events.filter(e=>e.kind==="charge-attack").map(e=>e.actorPosition),stage===4?[0,1]:[0]);
    assert.equal(r.state.party[0].charge,stage===4?10:0);
    const a=r.state.actionState;
    assert.equal(applySharedEnemyDebuffs({},resolveEnemyDebuffs(a,2,9)).enemyDefenseDownPercent,stage===4?35:15);
    assert.equal(resolveEnemyDebuffs(a,2,10).shared.length,0);
  }
});

test("Grand mains: Harmonia heals living allies before CT resolution, 4-star delay respects immunity",()=>{
  for(const [stage,immune] of [[3,0],[4,0],[4,1]]){
    const r=grandTrial("180301","1040814500",stage);
    r.setup.request.enemy.name="ユーズド・木人";
    r.state.enemy.attacks=true;
    r.step();
    r.state.actionState.enemyCt.current=3;
    r.state.party.forEach((m,i)=>Object.assign(m,{charge:i?0:100,maxHp:[12000,4400,6000,2000][i],hp:[6000,2000,5900,0][i]}));
    const t=r.step(undefined,{debuffSettings:{immune}},true);
    assert.deepEqual(r.state.party.map(m=>m.hp),[7000,2440,6000,0]);
    assert.equal(t.enemyCtBeforeAction.current,stage===4&&!immune?2:3);
    assert.equal(r.state.actionState.enemyCt.current,stage===4&&!immune?3:0);
  }
});

test("Grand mains: Taisai counts independent debuffs and grants only the MC four turns of water echo",()=>{
  for(const stage of [3,4]){
    const r=grandTrial("440301","1040708700",stage);
    r.step(undefined,{},true);
    const d=resolveEnemyDebuffs(r.state.actionState,2,15);
    assert.equal(d.shared.length,stage===4?3:2);
    assert.deepEqual(enemyMultiattackRates(d.shared,80,90),{da:15,ta:25});
    assert.equal(applySharedEnemyDebuffs({},d)?.enemyDefenseDownPercent,stage===4?20:undefined);
    for(let turn=2;turn<=5;turn++){
      const events=r.step().events.filter(e=>e.kind==="normal");
      assert.deepEqual(events.filter(e=>e.taisaiEcho).map(e=>e.actorPosition),turn<=4?[0]:[]);
      const hero=events.find(e=>!e.actorPosition);
      assert.equal(hero.pursuitHitCount,turn<=4?hero.bodyHitCount:0);
    }
  }
});

test("Grand mains: Fist of Destruction caps its contribution to shared fire DEF at 30% and 4-star Keen affects only MC",()=>{
  for(const stage of [3,4]){
    const r=grandTrial("160301","1040612700",stage);
    for(let turn=1;turn<=5;turn++){
      // Keep Grimnir from granting his own party-wide Keen.
      r.state.party.forEach(m=>m.charge=m.slot?0:100);
      r.step(undefined,{},true);
      const a=r.state.actionState;
      const d=resolveEnemyDebuffs(a,turn+1,turn*15);
      assert.equal(applySharedEnemyDebuffs({},d,"1").enemyDefenseDownPercent,Math.min(30,turn*10));
      assert.equal(applySharedEnemyDebuffs({},d,"2").enemyDefenseDownPercent,undefined);
      assert.equal(rhomphaiaEffects(a,0,turn+1,6000000).criticalSupplementalDamage,stage===4?50000:undefined);
      assert.ok(!rhomphaiaEffects(a,1,turn+1,6000000).criticalSupplementalDamage);
    }
  }
});

test("2026-12-30 Dark Fencer: Delay II fits 14 hits from uncapped to above the fourth line", () => {
  const intervals = new Set();
  // One compatible (multiplier in hundredths, roll in thousandths) per observation.
  for (const [base, capPercent, normals, casts] of [
    [41013.75, 17, [41342,42737,40481,41506,40440,39415,39046],
      [[99310,219,977], [97473,212,986], [113872,246,1013]]],
    [154308.51, 27, [157087,147519,149371,161407,147057,155389,157858,147828,152920],
      [[414088,250,984], [407621,236,1012]]],
    [154308.51 / 0.75, 27, [206980,202659,203688,207185,200807,205951], [[500563,250,978]]],
    [199637.17, 28, [198041,198839,196244,199438,195645], [[450318,208,998]]],
    [199637.17 / 0.75, 28, [278960,258996,254738,257399,261126,274435,278428],
      [[544864,209,1050], [539592,208,1032], [551551,237,1037]]],
    [254882.9, 28, [249276,245708,250550,242394,244943], [[513269,210,961], [511588,209,958]]],
    [254882.9 / 0.75, 28, [324551,351059,342903,327270,349360,349700,349700,335426],
      [[559895,249,1045], [558615,217,1024]]],
  ]) {
    checkTrialNormals(base, normals);
    for (const [hit, multiplier, roll] of casts) {
      const trace = delayTrace("normal", () => (multiplier - 200 + 0.5) / 51);
      assert.equal(trace.intrinsicMultiplier, multiplier / 100);
      const stages = trialStages(trace, base, capPercent, 0.36);
      assert.equal(skillHit(stages, roll / 1000, 0), hit);
      const raw = stages.commonPreAbilityDamage * stages.effectiveMultiplier * roll / 1000 / (1 + capPercent / 100);
      intervals.add(stages.attenuation.lines.filter(line => raw > line.threshold).length);
    }
  }
  assert.deepEqual(intervals, new Set([0, 1, 2, 3, 4]));
});

test("Delay II: two T1–37 trials share one attack base and the 0.01 grid accounts for all twenty hits", () => {
  const base = 76009.02;
  checkTrialNormals(base, [78594,79202,75934,72665,77150,77834,78138,76010,78898,77378,73121,76314,
    75021,73805,73045,78822,76238,78594,72589,75401,76998,76010,72209,76466,77226,73121,75629,73957,
    76770,74641,74413,79126,77150,73805,76694]);
  checkTrialNormals(base, [76162,74413,72513,76238,73957,77910,73729,76390,76162,79278,76922,79050,73729,
    72589,75629,74109,79582,73121,79202,73577,74565,73805,74413,78898,77986,76010,78518,72513,75401,72437,
    75781,79354,74185,74185,73273,75173,73957,77302,78290,77986,73957,74717,72817]);
  const hits = [208709,196702,194204,210953,196651,174476,168965,207767,191375,208916,
    181974,173397,200335,197881,194791,169139,213673,201942,180554,181150];
  const compatible = hits.map(() => []);
  for (let step = 0; step <= 50; step++) {
    const trace = delayTrace("normal", () => (step + 0.5) / 51);
    const stages = trialStages(trace, base, 22, 0.36);
    const values = new Set(trialRolls.map(r => skillHit(stages, r, 0)));
    hits.forEach((hit, i) => {
      if (values.has(hit)) compatible[i].push(trace.intrinsicMultiplier);
    });
  }
  // Several multiplier/roll pairs can yield a single displayed damage value.
  assert.deepEqual(compatible, [[2.44],[2.30],[2.23],[2.37],[2.41],[2.05,2.09],[2.04],[2.40],[2.16,2.21,2.27],[2.44],
    [2.02,2.19],[2.04],[2.36],[2.30],[2.20],[2.02],[2.44],[2.32,2.36],[2.21],[2.03]]);
});

const focusI = "class1-enhancer:fixed:2", focusII = "class2-arcana-swordsman:fixed:2";
test("Quick Strike: fixed and EX slots grant three turns of separate DA/TA buffs and respect unlock and cooldown", () => {
  const fixed = "class2-arcana-swordsman:fixed:3";
  assert.throws(() => trial("150101", [], 14).use(fixed), /未対応/);
  for (const [run, id] of [[trial("150101", [], 15), fixed], [trial("110001", ["220"]), "220"]]) {
    const slots = fullAutoOrder([run.state.party[0]], run.context);
    const slot = slots.find(s => s.key === "job/220");
    assert.equal(slot.category, "強化");
    assert.equal(autoAction(run.state, run.context, slot).abilityId, id);
    run.use(id);
    assert.deepEqual(run.state.actionState.statBuffs.map(b => [b.slot, b.status, b.amount, b.expiresOnTurn]),
      [["1004",10], ["1044",5]].flatMap(([status, amount]) => [0,1,2,3].map(i => [i, status, amount, 4])));
    assert.equal(run.state.actionState.weaponCasts.readyOnTurn[id], 8);
    assert.equal(autoAction(run.state, run.context, slot), undefined);
    assert.throws(() => run.use(id), /再使用待ち/);
    const count = (da, ta) => run.step(undefined, { characters: {
      1: { rates: { doubleAttackRatePercent: da, tripleAttackRatePercent: ta } },
    } }).events.find(e => e.kind === "normal" && e.actorPosition === 1).attackCount;
    assert.equal(count(89, 94), 1); // The 1044 icon is not guaranteed TA.
    assert.equal(count(90, 94), 2);
    assert.equal(count(90, 95), 3);
    assert.equal(count(95, 95), 1);
  }
});

test("Rampage II: three turns on MC only, Quick keeps its own expiry in either order", () => {
  for (const [first, second] of [["51","220"],["220","51"]]) {
    const run = trial("100301", ["51", "220"]);
    const slot = fullAutoOrder([run.state.party[0]], run.context).find(s => s.key === "job/51");
    assert.equal(slot.category, "強化");
    assert.equal(autoAction(run.state,run.context,slot).abilityId, "51");
    const rates = (i = 0) => multiattackBuffs(run.state.actionState, i, run.state.turn);
    const defense = (i = 0) => applyStats(run.state.actionState, i, run.state.turn);
    run.use(first);
    const attacks = () => run.step().events.find(e => e.kind === "normal" && !e.actorPosition).attackCount;
    if (first === "51") assert.equal(attacks(), 2);
    else attacks();
    run.use(second);
    assert.equal(run.state.actionState.weaponCasts.readyOnTurn["51"], first === "51" ? 7 : 8);
    assert.equal(autoAction(run.state,run.context,slot), undefined);
    assert.deepEqual(rates(), { da:110, ta:55, source:"クイック・ランページII" });
    assert.deepEqual(rates(1), { da:10, ta:5, source:"クイック" });
    assert.equal(defense().defensePenaltyPercent, 30);
    assert.equal(defense().allyDebuffed, true);
    assert.equal(defense(1).defensePenaltyPercent, 0);
    assert.equal(attacks(), 2);
    assert.equal(attacks(), 2);
    assert.equal(rates().ta, second === "51" ? 50 : 5);
    assert.equal(defense().defensePenaltyPercent, second === "51" ? 30 : 0);
    attacks();
    assert.equal(rates().da, 0);
    assert.equal(defense(), undefined);
  }
});

test("Rampage II: Taking Chances II owns the single 1077 in both orders even with one turn left", () => {
  for (const [first, second, gap] of [["41","51",1],["51","41",1],["41","51",4]]) {
    const run = trial("100301",[first,second],20,[
      {weaponId:"1040015200",slot:1,position:"main",level:150,uncapLevel:4,skillLevel:15},
    ]);
    run.setup.request.enemy.name = "オールド・木人";
    run.setup.request.enemy.attack = 0;
    run.use(first);
    for (let i = 0; i < gap; i++) run.step();
    run.use(second);
    const expires = first === "41" ? 6 : 7;
    const rows = () => run.state.actionState.statBuffs.filter(b => b.status === "1077" && b.expiresOnTurn > run.state.turn);
    assert.deepEqual(rows().map(b => [b.amount,b.expiresOnTurn]), [[20,expires]]);
    while (run.state.turn < expires) {
      assert.equal(rows().length,1);
      run.step();
    }
    assert.equal(rows().length,0);
    if (gap === 4) {
      assert.equal(multiattackBuffs(run.state.actionState,0,6).ta,50);
      const mc = run.step().events.find(e => e.kind === "normal" && !e.actorPosition);
      assert.equal(mc.calculation.baseDamage.stages.find(s => s.stage === "job-support-attack").totalPercent,10);
    }
  }
});

test("Rampage II: fire MC loses 30 defense in battle until T4 without affecting other slots", () => {
  const fire = () => {
    const run = trial("100301", ["51"]);
    run.context.deck.protagonist.elementCode = "1";
    Object.assign(run.setup.request.enemy, { name:"ユーズド・木人", elementCode:"7", attack:2000 });
    return run;
  };
  const defense = run => {
    const turn = run.step(undefined, { reactionSettings: { target: "1" } });
    const mc = turn.events.find(e => e.kind === "normal" && !e.actorPosition);
    return [mc.calculation.incomingDamage.defensePercent, turn.incomingAttack.incomingDamage.defensePercent];
  };
  const run = fire(), control = fire();
  run.use("51");
  for (let turn = 1; turn <= 4; turn++) {
    const [mc, ally] = defense(control);
    assert.deepEqual(defense(run), [turn < 4 ? mc - 30 : mc, ally]);
  }
});

test("Rampage II: fire MC damage at Used Lignoid is compatible with -30 defense to one point", () => {
  const run = trial("100301", ["51"]);
  run.use("51");
  const penalty = applyStats(run.state.actionState,0,1).defensePenaltyPercent;
  // Rolls are inferred, not supplied by the battle. Full HP only at T4.
  for (const [turn, multiplier, roll, observed] of [
    [4,2,974,2633], [5,1,996,1374], [8,2,972,3381], [9,1,989,1721],
    [10,1,950,1311], [11,1,1036,1429], [12,2,1026,2831], [13,1,995,1731],
  ]) {
    const active = [8,9,13].includes(turn);
    const prediction = { enemyAttack:2000, defensePercent:45 - (active ? penalty : 0),
      fullHpDefensePercent:3, elementalDamageReductionPercents:[] };
    const { damage } = rollIncomingDamage(prediction,multiplier,"normal",() => (roll-949.5)/101,
      undefined,turn === 4,0);
    assert.ok(Math.abs(damage - observed) <= (turn === 9 ? 1 : 0), "T" + turn);
  }
});

test("Elemental Focus: fixed and EX slots buff the party for three turns, in front of damage on full auto", () => {
  for (const [job, id, ex, level, amount] of [["150001",focusI,"200",10,40], ["150101",focusII,"201",5,60]]) {
    assert.throws(() => trial(job, [], level-1).use(id), /未対応/);
    for (const [run, key] of [[trial(job, [], level), id], [trial("110001",[ex]), ex]]) {
      const slots = fullAutoOrder([run.state.party[0]], run.context);
      const slot = slots.find(s => s.key === "job/" + ex);
      assert.equal(slot.category, "強化");
      assert.ok(slots.indexOf(slot) < slots.findIndex(s => s.category === "ダメージ"));
      assert.equal(autoAction(run.state, run.context, slot).abilityId, key);
      run.use(key);
      assert.deepEqual(run.state.actionState.statBuffs.map(b => [b.slot,b.status,b.amount,b.expiresOnTurn]),
        [0,1,2,3].map(i => [i,"1066",amount,4]));
      assert.equal(run.state.actionState.weaponCasts.readyOnTurn[key], 6);
      assert.equal(autoAction(run.state, run.context, slot), undefined);
    }
  }
});

test("Elemental Focus: fixed 2x and varying Delay trials match additive damage, not a cap increase", () => {
  const base = 76009.02;
  checkTrialNormals(base,[75021,72817,77986,72741,77758,73881,72209,75858,78366,76998,79050,78746,79506]);
  for (const [job, id, amount, hits, delayHit, m, r] of [
    ["150001",focusI,40,[[205524,1008],[213679,1048]],149136,117,1046],
    ["150101",focusII,60,[[229163,1048]],159666,121,996],
  ]) {
    const run = trial(job, ["2043"]);
    const control = trial(job, ["2043"]).use("2043").find(e => e.damage).damage.trace;
    run.use(id);
    const trace = run.use("2043").find(e => e.damage).damage.trace;
    assert.equal(trace.damageContributions.abilityBuff, amount);
    assert.equal(trace.capPercent, control.capPercent);
    assert.ok(Math.abs(trace.effectiveMultiplier - control.effectiveMultiplier - amount/100) < 1e-10);
    for (const [hit, roll] of hits)
      assert.equal(skillHit(trialStages(trace,base,22,.36 + trace.damageContributions.abilityBuff/100), roll/1000, 0),hit);
    const request = buildBattleTurnRequest(run.setup, run.state, "normal", { secondsPerTurn:15, characters:{} },
      { kind:"weapon-ability", abilityId:run.context.protagonistAbilities[0].id }, false);
    const delay = calculateBattleTurn(request, () => (m-100+.5)/26).events.find(e => e.damage).damage.trace;
    assert.equal(skillHit(trialStages(delay,base,22,.36 + delay.damageContributions.abilityBuff/100),r/1000,0),delayHit);
    if (id === focusI) {
      while (run.state.turn < 6) run.step();
      const after = buildBattleTurnRequest(run.setup, run.state, "normal", { secondsPerTurn:15, characters:{} },
        { kind:"weapon-ability", abilityId:run.context.protagonistAbilities[0].id }, false);
      const expired = calculateBattleTurn(after, () => 4.5/26).events.find(e => e.damage).damage.trace;
      assert.equal(expired.damageContributions.abilityBuff, undefined);
      assert.equal(skillHit(trialStages(expired,base,22,.36),.951,0),98356);
    }
  }
  const off = trial("150001", ["2043"]).use("2043",{enemyInOverdrive:true}).find(e => e.damage).damage.trace;
  assert.equal(skillHit(trialStages(off,base,22,.36),1.012,0),400716);
});

test("Elemental Focus: II wins in both orders and I cannot refresh it", () => {
  for (const [first, second, expiry, hit, roll] of [[focusII,"200",4,156731,1.020], ["200",focusII,5,146283,.952]]) {
    const run = trial("150101",["200"]);
    run.use(first);
    run.step();
    run.use(second);
    assert.deepEqual(run.state.actionState.statBuffs.map(b => [b.amount,b.expiresOnTurn]), Array(4).fill([60,expiry]));
    const request = buildBattleTurnRequest(run.setup,run.state,"normal",{secondsPerTurn:15,characters:{}},
      {kind:"weapon-ability",abilityId:"class2-arcana-swordsman:fixed:1"},false);
    const trace = calculateBattleTurn(request, () => 12.5/26).events.find(e => e.damage).damage.trace;
    assert.equal(skillHit(trialStages(trace,76009.02,22,.36+trace.damageContributions.abilityBuff/100),roll,0),hit);
    while (run.state.turn < expiry) run.step();
    assert.equal(run.use("class2-arcana-swordsman:fixed:1").find(e => e.damage).damage.trace.damageContributions.abilityBuff, undefined);
  }
});

test("Elemental Focus boosts ally abilities but leaves normal attacks and charge attacks unchanged", () => {
  const armed = () => trial("150101", [], 20, [{ weaponId:"1040016100", slot:1, position:"main",
    level:150, uncapLevel:4, skillLevel:15, attackOverride:2000, hpOverride:200 }]);
  const run = armed(), control = armed();
  run.use(focusII);
  const action = { kind: "wind-ability", characterSlot: 1, abilityId: "222311" };
  const ally = t => calculateBattleTurn(buildBattleTurnRequest(t.setup,t.state,"downside",
    {secondsPerTurn:15,characters:{}},action,false)).events.find(e => e.damage).damage.trace;
  assert.equal(ally(run).damageContributions.abilityBuff,60);
  assert.equal(ally(control).damageContributions.abilityBuff,undefined);
  const nominal = t => t.step().events.find(e => e.kind === "normal").calculation.bodyDamageDistribution.preparedNominalDamage;
  assert.equal(nominal(run),nominal(control));
  const charge = t => {
    t.state.party[0].charge = 100;
    return t.step(undefined,{},true).events.find(e => e.kind === "charge-attack" && !e.actorPosition).damage.trace;
  };
  assert.equal(charge(run).effectiveMultiplier,charge(control).effectiveMultiplier);
});

test("Delay: both jobs work without a special weapon, hit before Slow and have a five-turn cooldown", () => {
  for (const job of ["150001", "150101"]) {
    const run = trial(job);
    run.setup.request.enemy.name = "ユーズド・木人";
    const key = run.context.protagonistAbilities[0].id;
    const slot = fullAutoOrder([run.state.party[0]], run.context).find(s => s.index === 0);
    assert.equal(autoAction(run.state, run.context, slot).abilityId, key);
    run.step();
    assert.equal(run.state.actionState.enemyCt.current, 1);
    const events = run.use(key);
    assert.ok(events.findIndex(e => e.name.includes("スロウ成功")) > events.findIndex(e => e.kind === "manual-ability"));
    assert.equal(run.state.actionState.enemyCt.current, 0);
    assert.equal(run.state.actionState.weaponCasts.readyOnTurn[key], 7);
    assert.equal(autoAction(run.state, run.context, slot), undefined);
    assert.equal(delayTrace("downside", () => 1, job).intrinsicMultiplier, 1);
    assert.equal(delayTrace("upside", () => 0, job).intrinsicMultiplier, 1.25);
  }
});

test("Delay: high-power trials cover all four attenuation intervals on each job", () => {
  const b = 254882.9, mid = 377698.31, high = 456283.9;
  checkTrialNormals(b / .75, [327270,325911,336786,355817,347321,326930,344262,354458,338485,340184,353438]);
  checkTrialNormals(mid, [387519,387897,380343,376943,372789,362969,363724]);
  // Normal hits at 74,644 ATK already cross the first line. Use only SA and the first hit of DA.
  for (const y of [438095,458536,425684,441380,427144,434810,426049])
    assert.ok(trialRolls.some(r => Math.ceil(high * r * .8 + 366000 * 1.068 * .2) === y));
  for (const [job, hits] of [
    ["150001", [[b,366542,106,1042],[b/.75,481651,114,1044],[mid,496339,107,1035],
      [mid/.75,549527,114,970],[mid/.75,551558,110,1025],[high,526293,100,1025],[high/.75,558677,116,959]]],
    ["150101", [[b,374645,109,1043],[b/.75,475073,125,955],[mid,510428,124,985],
      [mid/.75,555087,119,1012],[high,548145,116,1036],[high/.75,557054,102,965],[high/.75,558791,118,959]]],
  ]) {
    const intervals = new Set();
    for (const [base, y, m, r] of hits) {
      const trace = delayTrace("normal", () => (m - 100 + .5) / 26, job);
      const stages = trialStages(trace, base, 28, .36);
      assert.equal(skillHit(stages, r / 1000, 0), y);
      const raw = stages.commonPreAbilityDamage * stages.effectiveMultiplier * r / 1000;
      intervals.add(stages.attenuation.lines.filter(l => raw > l.threshold + Math.ceil(l.threshold * .28)).length);
    }
    assert.deepEqual(intervals, new Set([0,1,2,3,4]));
  }
});

test("Enhancer and Arcana Sword: unattenuated Delay observations rule out fixed 1x", () => {
  const base = 76009.03;
  // First four casts on Old Lignoid, last cast on Used Lignoid with one filled CT.
  for (const [normals, hits] of [
    [[78670,76010,78062,72589,73045,77682,74337,72969,73805,73805,73501,79354,76314,79658,72285],
      [117566,121571,114562,113936,106419]],
    [[73349,72285,75705,79810,77454,78442,76770,72361,77530,74489],
      [109366,110042,110984,113141,103748]],
  ]) {
    checkTrialNormals(base, normals);
    const damage = (multiplier, roll) => Math.ceil(base / 1.068 * (multiplier + 0.36) * roll * 1.038);
    assert.ok(hits.slice(0, 4).every(hit => hit > damage(1, 1.05)));
    const candidates = Array.from({ length: 26 }, (_, i) => (100 + i) / 100);
    const solutions = hits.map(hit => candidates.filter(m => trialRolls.some(r => damage(m, r) === hit)));
    assert.ok(solutions.every(values => values.length > 0));
    assert.ok(!candidates.some(m => solutions.every(values => values.includes(m))));
  }
});

test("Dark Fencer control: Drive Burst I agrees with the cap bonuses used for Delay II", () => {
  for (const [base, cap, overdrive, hit] of [
    [41013.75, 17, true, 125565], [154308.51, 27, true, 263581], [199637.17, 28, true, 273351],
    [254882.9, 28, true, 279900], [254882.9 / 0.75, 28, false, 270489],
  ]) {
    const run = trial("150201", ["2040"]);
    const events = run.use("2040", { enemyInOverdrive: overdrive, enemyInBreak: !overdrive });
    const trace = events.find(e => e.kind === "manual-ability").damage.trace;
    const stages = trialStages(trace, base, cap, 0.36);
    assert.ok(trialRolls.some(r => skillHit(stages, r, 0) === hit), "Drive Burst " + hit);
  }
});

test("Gravity and Delay respect immunity, missing CT, zero CT, and the EX cooldown", () => {
  const key = "class3-dark-fencer:fixed:";
  const unknown = trial("150201");
  unknown.use(key + 3);
  assert.equal(unknown.state.actionState.enemyCt, undefined);
  assert.equal(unknown.state.actionState.weaponDebuffs, undefined);
  const immune = trial("150201");
  immune.setup.request.enemy.name = "ユーズド・木人";
  immune.use(key + 3, { debuffSettings: { immune: 1 } });
  immune.state.actionState.enemyCt.current = 1;
  immune.use(key + 1, { debuffSettings: { immune: 1 } });
  assert.deepEqual(immune.state.actionState.enemyCt, { current: 1, max: 3 });
  const ex = trial("110001", ["1500"]);
  ex.setup.request.enemy.name = "ユーズド・木人";
  ex.use("1500");
  assert.equal(ex.state.actionState.weaponCasts.readyOnTurn["1500"], 10);
  assert.equal(ex.state.actionState.enemyCt.max, 4);
  const zero = trial("150201");
  zero.setup.request.enemy.name = "ユーズド・木人";
  zero.use(key + 1);
  assert.equal(zero.state.actionState.enemyCt.current, 0);
});

test("Gravity never creates an empty bar or adds twice, and only a CT special ends the expired extension", () => {
  const id = "class3-dark-fencer:fixed:3";
  const run = trial("150201");
  const ct = { weaponSkillState: { enemyCtMax: 2 } };
  run.use(id, ct);
  const action = run.state.actionState;
  action.enemyCt.current = 3;
  run.step(undefined, ct);
  assert.deepEqual(run.state.actionState.enemyCt, { current: 0, max: 3, gravity: true });
  run.state.actionState.weaponCasts.readyOnTurn[id] = 2;
  run.use(id, ct);
  assert.equal(run.state.actionState.enemyCt.max, 3);
  assert.equal(run.state.actionState.weaponDebuffs[0].expiresAt, 180);
  run.state.actionState.elapsedSeconds = 181;
  run.state.actionState.weaponCasts.readyOnTurn[id] = 2;
  run.use(id, ct);
  assert.equal(run.state.actionState.enemyCt.max, 3);
  assert.equal(run.state.actionState.weaponDebuffs[0].expiresAt, 361);
  const disabled = trial("150201");
  disabled.use(id, { weaponSkillState: { enemyCtMax: 0 } });
  assert.deepEqual(disabled.state.actionState.enemyCt, { current: 0, max: 0 });
  assert.equal(disabled.state.actionState.weaponDebuffs, undefined);
});

test("2026-12-30 Knight trial: both Drive Bursts fit the same low-damage base in all three modes", () => {
  // One compatible base and modifier set, not independent measurements of the bonuses.
  const base = 10493.78 * 1.038 / 1.068;
  for (const [turn, mode, hitI, hitII] of [
    [1, "normal", 19900, 25057], [7, "normal", 19141, 25009], [13, "normal", 19217, 23204],
    [19, "overdrive", 35880, 45224], [26, "break", 19767, 25081],
  ]) {
    const run = trial("110001", ["2041"]);
    for (const [key, hit] of [["class1-knight:fixed:2", hitI], ["2041", hitII]]) {
      const events = run.use(key, { enemyInOverdrive: mode === "overdrive", enemyInBreak: mode === "break" });
      const { intrinsicMultiplier } = events.find(e => e.kind === "manual-ability").damage.trace;
      const rolls = Array.from({ length: 101 }, (_, i) => Math.ceil(base * (intrinsicMultiplier + 0.36) * (950 + i) / 1000));
      assert.ok(rolls.includes(hit), "T" + turn + " " + key);
    }
  }
});

test("2026-12-30 Sage trial: Drive Burst III fits all five non-critical hits on Old Lignoid", () => {
  const base = 3060.56 * 1.038 / 1.068;
  for (const [turn, mode, hit] of [[1, 1, 6929], [8, 1, 7203], [16, 2, 16120], [22, 2, 16391], [30, 3, 7126]]) {
    const events = sageTrial().use("2043", { enemyInOverdrive: mode === 2, enemyInBreak: mode === 3 });
    const { intrinsicMultiplier } = events.find(e => e.kind === "manual-ability").damage.trace;
    const rolls = Array.from({ length: 101 }, (_, i) => Math.ceil(base * (intrinsicMultiplier + 0.36) * (950 + i) / 1000));
    assert.ok(rolls.includes(hit), "T" + turn);
  }
});

test("2026-12-30 Wind Old Lignoid: Drive Burst curves reproduce high-power rolls without hard cutoffs", () => {
  // Bases are constrained by the normal hits in each setup. Separate rolls for each hit.
  const intervals = new Map();
  for (const [base, capPercent, normals, casts] of [
    [137047.23, 39, [136362,138829,136088,130881,137322,140611,141570,130332],
      [["2040",1,202646], ["2041",1,326606], ["2040",2,277844], ["2041",2,541794]]],
    [177149.65, 39, [179453,169533,168293,173784,172367,168647,168824,175379],
      [["2040",1,239971], ["2041",1,418114], ["2040",3,237569], ["2041",3,402673]]],
    [281697.9, 40, [289586,288459,285924,287614,285079,288459,273811,283107,274938,271557,275219,277191,278600],
      [["2041",2,613097], ["2043",2,903682], ["2043",2,903667], ["2040",2,307434]]],
    [262664.43, 40, [275273,274747,268706], [["2043",3,591631], ["2041",3,531435]]],
    [220737.05, 40, [221841,222724,223166,213895,213453,214778], [["2043",2,901387], ["2041",2,611054]]],
    [199537.30, 40, [202930,194749,205923,202132,206123], [["2043",2,876637], ["2041",2,603479]]],
    [205568.76, 40, [205569,209475,212970], [["2043",2,888498], ["2041",2,610423]]],
    [151328.85, 39, [149665,145730,152237,148757,151481,156626], [["2043",2,790334], ["2041",2,552058]]],
    [350806.80, 40, [345896,336775,355368,360279,356420], [["2043",2,906812], ["2041",2,616550]]],
  ]) {
    checkTrialNormals(base, normals);
    for (const [id, mode, hit] of casts) {
      const run = trial("120301", [id]);
      const events = run.use(id, { enemyInOverdrive: mode === 2, enemyInBreak: mode === 3 });
      const trace = events.find(e => e.kind === "manual-ability").damage.trace;
      const stages = trialStages(trace, base, capPercent, 0.36);
      const roll = trialRolls.find(r => skillHit(stages, r, 0) === hit);
      assert.ok(roll, id + " mode " + mode + " hit " + hit);
      const input = stages.commonPreAbilityDamage * stages.effectiveMultiplier * roll / (1 + capPercent / 100);
      const interval = stages.attenuation.lines.filter(line => input > line.threshold).length;
      if (!intervals.has(id)) intervals.set(id, new Set());
      if (interval) intervals.get(id).add(interval);
    }
  }
  for (const id of ["2040", "2041", "2043"]) assert.deepEqual(intervals.get(id), new Set([1, 2, 3, 4]), id);
});

test("2026-12-30 Berserker: Armor Break II spans four intervals and Drive Burst I passes 5% above the last line", () => {
  const intervals = new Set();
  let finalDriveHits = 0;
  // Non-TA normals only. Each defense reduction takes effect after the applying hit.
  for (const [base, capPercent, normals, casts] of [
    [209295.42, 79, [203645,218924,216412], [["1096",0,694247], ["2040",0,368510]]],
    [266849, 80, [255375,255375,268184,255909,279658], [["1096",0,814833], ["2040",0,381001]]],
    [335470.35, 80, [346877,321381,321046,343858,320039,340838,329097,329432], [
      ["1096",0,880775], ["1096",0,873329], ["2040",0,395426],
      ["1096",25,923982], ["2040",25,378107,true], ["2040",25,409189],
      ["1096",50,955951], ["2040",50,453863],
    ]],
  ]) {
    checkTrialNormals(base, normals);
    if (base === 335470.35) checkTrialNormals(base / 0.75, [434323,427613,444163,432981,436112,451767]);
    for (const [id, defenseDown, y, inBreak = false] of casts) {
      const run = trial("100301", [id]);
      const events = run.use(id, { enemyInOverdrive: id === "2040" && !inBreak, enemyInBreak: inBreak });
      const trace = events.find(e => e.kind === "manual-ability").damage.trace;
      const stages = trialStages(trace, base / (1 - defenseDown / 100), capPercent, 0.46);
      const roll = trialRolls.find(r => skillHit(stages, r, 0) === y);
      assert.ok(roll, id + " hit " + y);
      const raw = stages.commonPreAbilityDamage * stages.effectiveMultiplier * roll / (1 + capPercent / 100);
      const interval = stages.attenuation.lines.filter(line => raw > line.threshold).length;
      if (id === "1096") intervals.add(interval);
      if (id === "2040" && interval === 4) finalDriveHits++;
    }
  }
  assert.deepEqual(intervals, new Set([1, 2, 3, 4]));
  assert.equal(finalDriveHits, 5);
});

test("Armor Break II: both high-power setups support 1% above the last threshold", () => {
  const trace = trial("100301", ["1096"]).use("1096").find(e => e.kind === "manual-ability").damage.trace;
  checkTrialNormals(302203, [302808,300390,290418,316407,293137,311270]);
  for (const [base, hit, roll] of [[335470.35,955951,964], [335470.35,955748,955],
    [335470.35,957756,1044], [302203,954180,983]]) {
    const stages = trialStages(trace, base / 0.5, 80, 0.46);
    assert.ok(stages.commonPreAbilityDamage * stages.effectiveMultiplier * roll / 1000 > 1800000);
    assert.equal(skillHit(stages, roll / 1000, 0), hit);
  }
});

test("Berserker Fang applies two single-sided effects and only buffs subsequent hits for two turns", () => {
  const run = trial("100301", ["202071","1096","1600"]);
  const events = run.use("202071");
  const hit = events.find(e => e.kind === "manual-ability");
  assert.equal(hit.hitCount, 1);
  assert.ok(events.findIndex(e => e.name.includes("上限UP")) > events.indexOf(hit));
  const buffs = run.state.actionState.statBuffs;
  assert.deepEqual(buffs.map(b => [b.slot,b.frame,b.amount,b.expiresOnTurn]), [[0,"cap",50,3]]);
  const settings = { debuffSettings: { bonus: 20 } };
  const armor = run.use("1096", settings).find(e => e.kind === "manual-ability");
  assert.equal(armor.damage.trace.capPercent - hit.damage.trace.capPercent, 50);
  run.use("1600", settings);
  const resolved = resolveEnemyDebuffs(run.state.actionState, 1, 0);
  assert.equal(enemyAttackDown(resolved), 50);
  assert.equal(applySharedEnemyDebuffs({}, resolved).enemyDefenseDownPercent, 50);
  assert.equal(resolved.shared.length, 4);
  assert.equal(resolveEnemyDebuffs(run.state.actionState, 1, 180).shared.length, 0);
  run.step();
  run.step();
  assert.ok(!run.state.actionState.statBuffs.some(b => b.frame === "cap" && b.expiresOnTurn > run.state.turn));
});

test("Berserker: automatic Fang with no manual cast affects later allies, respects immunity and leaves cooldown unset", () => {
  function start(ids) {
    const run = trial("100301", ids);
    assert.throws(() => run.use("200721"), /100%/);
    run.use("class4-berserker:fixed:1");
    run.use("200721");
    assert.throws(() => run.use(ids[0]), /ウールヴ/);
    return run;
  }
  const run = start(["202071","200721"]);
  const immune = start(["202071","200721"]);
  const events = run.step().events;
  const resisted = immune.step(undefined, { debuffSettings: { immune: 1 } }).events;
  const nominal = (list, slot) => list.find(e => e.actorPosition === slot && e.kind === "normal").calculation.bodyDamageDistribution.preparedNominalDamage;
  assert.equal(nominal(events, 0), nominal(resisted, 0));
  assert.ok(nominal(events, 1) > nominal(resisted, 1));
  assert.equal(run.state.actionState.weaponCasts.readyOnTurn["202071"], undefined);
  assert.equal(immune.state.actionState.weaponDebuffs?.length ?? 0, 0);
  assert.equal(immune.state.actionState.statBuffs.find(b => b.frame === "cap").amount, 50);
  const without = start(["1096","200721"]);
  assert.ok(!without.step().events.some(e => e.abilityId === "202071"));
});

test("Berserker: Ulfhedinn triggers one Fang after each normal action without resetting the manual cooldown", () => {
  const run = trial("100301", ["202071","200721"]);
  run.use("202071");
  run.use("class4-berserker:fixed:1");
  run.use("200721");
  assert.equal(run.state.party[0].charge, 0);
  const isFang = e => e.kind === "automatic-ability" && e.abilityId === "202071";
  for (let turn = 1; turn <= 4; turn++) {
    const events = run.step().events;
    const i = events.findIndex(e => e.kind === "normal" && e.actorPosition === 0);
    assert.equal(events[i].attackCount, 3);
    assert.equal(events[i].woolEcho, true);
    assert.equal(events.filter(isFang).length, 1);
    assert.ok(isFang(events[i+1]));
    assert.equal(events[i+1].damage.trace.intrinsicMultiplier, 4);
    assert.equal(run.state.actionState.weaponCasts.readyOnTurn["202071"], 8);
    assert.equal(run.state.actionState.statBuffs.find(b => b.frame === "cap").expiresOnTurn, turn + 2);
  }
  assert.ok(!run.step().events.some(isFang));
});

test("Berserker 2026-12-31: automatic Fang shares the manual multiplier, Anila frame and defense order, without Trample", () => {
  const armed = () => trial("100301", ["202071", "200721"], 20, [
    { weaponId:"1040015200", slot:1, position:"main", level:150, uncapLevel:4, skillLevel:15, attackOverride:2731, hpOverride:233 },
  ]);
  const manual = armed().use("202071").find(e => e.kind === "manual-ability").damage.trace;
  const run = armed();
  run.state.party[0].charge = 100;
  run.use("200721");
  const first = run.step().events;
  const auto = list => list.find(e => e.abilityId === "202071").damage.trace;
  const plain = auto(first);
  const down = auto(run.step().events);
  assert.equal(plain.effectiveMultiplier, manual.effectiveMultiplier);
  assert.equal(plain.supplementalDamage, manual.supplementalDamage);
  assert.equal(first.find(e => e.kind === "normal").calculation.battleDamageEffects.normalAttackSupplementalDamage, 100000);
  assert.ok(Math.abs(plain.commonPreAbilityDamage / manual.commonPreAbilityDamage - 1.6 / 1.1) < .001);
  assert.ok(Math.abs(down.commonPreAbilityDamage / plain.commonPreAbilityDamage - 1 / .75) < .001);

  const boosted = armed();
  boosted.use("class4-berserker:fixed:1");
  boosted.use("200721");
  const burstFirst = auto(boosted.step().events);
  assert.ok(Math.abs(burstFirst.commonPreAbilityDamage / plain.commonPreAbilityDamage - 1.5) < .001);
  assert.equal(auto(boosted.step().events).commonPreAbilityDamage, down.commonPreAbilityDamage);
  const base = 18877.01;
  // Remove Trample from TA bodies before fitting the common base. No echoes included.
  checkTrialNormals(base, [19255,18745,18840,19784,18406,18481,19010,18651,19161,18670,18255,18934,
    18122,18330,18538,19293,19746,19312,18009,18726,19670,19727,18160,19765,19444,18896,19802,
    19595,18538,18915,18783,19312,19444,18198,18726,18217,18594,18783,19331,19746,18764,19255,
    18292,19198,18632,18575]);
  const wool = 1.6 / 1.1;
  const burst = 2.196 / 1.696;
  for (const [trace, factor, observations] of [
    [manual, 1, [[79863,976]]], [manual, 1/.75, [[104302,956]]],
    [burstFirst, wool * burst, [[146866,953]]], [down, wool * burst / .75, [[208561,1015]]],
    [down, wool / .75, [[163138,1028],[151077,952],[165677,1044],[165836,1045],[165836,1045],
      [157584,993],[155203,978],[154251,972],[157425,992],[158060,996]]],
  ]) {
    const stages = trialStages(trace, base * factor, 69, .46);
    for (const [hit, roll] of observations) assert.equal(skillHit(stages, roll/1000, 0), hit);
  }
  // Earlier fire Sun trials had neither Anila's 10% nor an additional normal attack frame.
  const fireBase = 107870.7;
  for (const [factor, hit, roll] of [[1,108734,1008],[2.25,233972,964],[3,320053,989],
    [3,319729,988],[3,327496,1012],[2,215095,997]]) {
    assert.equal(Math.ceil(fireBase * factor * roll / 1000), hit);
  }
});

test("Berserker Trample only affects MC triple attacks from ML20, capped by enemy HP", () => {
  for (const [level, hp, expected] of [[19, 1e9, 0], [20, 1e9, 100000], [20, 5000000, 50000]]) {
    const run = trial("100301", ["200721"]);
    run.context.deck.protagonist.masterLevel = level;
    run.state.enemy.hp = run.state.enemy.maxHp = hp;
    const support = e => e.calculation.battleDamageEffects.normalAttackSupplementalDamageSources.support;
    assert.equal(support(run.step().events.find(e => e.kind === "normal")), 0);
    run.state.party[0].charge = 100;
    run.use("200721");
    const normals = run.step().events.filter(e => e.kind === "normal");
    assert.equal(support(normals[0]), expected);
    assert.equal(support(normals[2]), 0);
  }
});

test("AX import: identified effect values survive formation save per copy and do not expose private data", () => {
  const fist = { master:{id:"1040600500"}, param:{id:"private-A",level:200,skill_level:20,evolution:5} };
  const augment_skill_info = [[{skill_id:1598,effect_value:"1"}, {skill_id:1589,effect_value:"2",show_value:"+2%"}]];
  const deckConfig = convertDeckResponseToCalculatorDeckConfig({deck:{npc:{},pc:{
    param:{}, summons:{}, sub_summons:{}, weapons:{
      2:fist, 3:{...fist,param:{...fist.param,id:"private-B",augment_skill_info}},
      4:{...fist,param:{...fist.param,id:"private-C",augment_skill_info:[[{skill_id:999999,effect_value:"2"}]]}},
    },
  }}});
  const request = {schemaVersion:1,deckConfig};
  const saved = JSON.stringify(createCalculatorFormation(request));
  assert.doesNotMatch(saved,/private|augment_skill_info/);
  const restored = mergeCalculatorFormation(request,JSON.parse(saved)).deckConfig;
  assert.deepEqual(restored.weapons.map(w=>[w.axAttackPercent,w.axAbilityCapPercent]),
    [[undefined,undefined],[2,1],[undefined,undefined]]);
  assert.throws(()=>parseCalculatorDeckConfig({...restored,weapons:[{...restored.weapons[1],axAttackPercent:4}]}));
});

test("Ulfhedinn: AX attack adds to Anila, survives 1077 and affects Fang exactly once", () => {
  const sword = {weaponId:"1040015200",slot:1,position:"main",level:150,uncapLevel:4,skillLevel:15};
  const fist = {weaponId:"1040600500",slot:3,position:"grid",level:200,uncapLevel:5,skillLevel:20};
  const armed = (include, ax) => trial("100301",["202071","200721"],20,[
    sword,{...sword,weaponId:"1040022000",slot:2,position:"grid"},
    ...(include ? [{...fist,...(ax ? {axAttackPercent:2,axAbilityCapPercent:1} : {})}] : []),
  ]);
  const fang = events => events.find(e => e.kind === "manual-ability" || e.abilityId === "202071").damage.trace;
  const manual = ax => fang(armed(true,ax).use("202071"));
  const plain = manual(false), enhanced = manual(true);
  assert.equal(enhanced.capPercent - plain.capPercent,1);
  assert.ok(Math.abs(enhanced.commonPreAbilityDamage / plain.commonPreAbilityDamage - 1.12/1.10) < .0001);
  for (const [ax,base,normal,rampage,wool] of [
    [false,18877.015,[18311,18764,19312,18217,19670,18878,18764,18613,18028,19293,19727,18613,18915,18047,18104,19161,19312,19444,18575,18481,19142,19463],
      [17470,17831,16784,16921,17625,17127,16372,16801,17007,16955,17917,16870,17831,17419,16973,17419,17299,17024,17264,16475,16801,17505,17831,17556,17573,17917,17367,16492,16784,17161,16406,17436,16561],
      [26140,27925,26442,26442,27211,28337,26936,27760,28035,27678,27321,26524]],
    [true,24135.27,[24112,25053,25149,24160,23291,24063,24812,25343,23967,25125,23991,23822,23122,22953,23170,23098,23412,23243,24112,24522,25343,23798,24305,25005],
      [22794,23014,22267,20926,20904,20970,22948,21475],
      [33968,33200,36481,35853,35678,34701,33758,35504,33270,33479,35190,36516]],
  ]) {
    const run = armed(ax,ax);
    const support = events => events.find(e=>e.kind==="normal" && !e.actorPosition).calculation.baseDamage.stages
      .find(s=>s.stage==="job-support-attack")?.totalPercent ?? 0;
    const before = support(run.step().events);
    run.state.party[0].charge = 100;
    run.use("200721");
    const events = run.step().events;
    const during = support(events);
    assert.deepEqual([before,during],ax ? [12,62] : [10,60]);
    const debuffed = trial("100301",["51"],20,run.context.deck.weapons);
    debuffed.use("51");
    const penalty = support(debuffed.step().events);
    assert.equal(penalty,ax ? 2 : 0);
    const ratio = (100+during)/(100+before);
    if (ax) assert.ok(Math.abs(fang(events).commonPreAbilityDamage / enhanced.commonPreAbilityDamage - ratio) < .0001);
    checkTrialNormals(base,normal);
    checkTrialNormals(base*(100+penalty)/(100+before),rampage);
    checkTrialNormals(base*ratio,wool);
  }
});

test("Berserker 2026-12-31: auto and manual Fang cross the third and fourth lines at both cap settings", () => {
  const armed = () => trial("100301", ["202071","200721"]);
  const manual = armed().use("202071").find(e => e.kind === "manual-ability").damage.trace;
  const run = armed();
  run.state.party[0].charge = 100;
  run.use("200721");
  const auto = () => run.step().events.find(e => e.abilityId === "202071").damage.trace;
  const initial = auto(), repeat = auto();
  assert.equal(initial.capPercent, manual.capPercent);
  assert.equal(repeat.capPercent - initial.capPercent, 50);
  const wool = 1.62 / 1.12; // Fitted from normal hits after removing Trample.
  for (const [base, normals, buffed, interval, casts] of [
    [260610.64, [269993,268169,249144,256963,254617], [387510,365270,390526], 3, [
      [initial, wool, 80, [[1177819,1038]]],
      [repeat, wool/.75, 130, [[1501096,959],[1507959,1022],[1500769,956]]],
      [manual, 1/.75, 80, [[1171414,1041]]],
    ]],
    [335470.45, [337819,330439,342516,336477,337148,324400,319704], [488631,483294,507070], 4, [
      [initial, wool, 80, [[1188574,990]]],
      [repeat, wool/.75, 130, [[1519525,977],[1518992,958],[1521124,1034]]],
      [initial, wool/.75, 80, [[1194421,951]]], // T10: defense down remains, cap up expired.
      [repeat, wool/.75, 130, [[1520675,1018],[1520226,1002],[1518992,958]]],
      [manual, 1/.75, 80, [[1187934,1041]]],
    ]],
  ]) {
    checkTrialNormals(base, normals);
    checkTrialNormals(base * wool, buffed);
    for (const [trace, factor, cap, hits] of casts) {
      assert.deepEqual(trace.attenuation.lines, BEAST_FANG_ATTENUATION.lines);
      const stages = trialStages(trace, base * factor, cap, .46);
      for (const [hit, roll] of hits) {
        const raw = stages.commonPreAbilityDamage * stages.effectiveMultiplier * roll / 1000 / (1 + cap/100);
        assert.equal(stages.attenuation.lines.filter(l => raw > l.threshold).length, interval);
        assert.equal(skillHit(stages, roll/1000, 0), hit);
      }
    }
  }
});

test("Berserker manual Beast Fang observations fit the candidate curve and the following cap bonus", () => {
  const armor = trial("100301", ["1096"]).use("1096").find(e => e.kind === "manual-ability").damage.trace;
  const fang = trial("100301", ["202071"]).use("202071").find(e => e.kind === "manual-ability").damage.trace;
  assert.deepEqual(fang.attenuation.lines, BEAST_FANG_ATTENUATION.lines);
  checkTrialNormals(56289.51, [53870,54095,54883,56628,56290,56571,55952,58992,57472,57754]);
  for (const [base, cap, hit] of [[56289.51 * 0.75,69,178974], [56289.51,69,240584],
    [302203,80,1142422], [604406,80,1193609], [670940.7,80,1198084], [670940.7,80,1196921], [670940.7,80,1196339]]) {
    const stages = trialStages(fang, base, cap, 0.46);
    assert.ok(trialRolls.some(r => skillHit(stages, r, 0) === hit), "Fang " + hit);
  }
  const followUp = trialStages(armor, 670940.7, 80 + 50, 0.46);
  assert.equal(skillHit(followUp, 0.997, 0), 1203782);
  assert.ok(skillHit({ ...followUp, capPercent: 80 + 30 }, 1.05, 0) < 1203782);
});

test("Drive Burst works in normal, OD and break on fixed and free slots, including full auto", () => {
  for (const [job, fixed, id, base, overdrive] of [
    ["110001","class1-knight:fixed:2","2040",1.5,3], ["110101","class2-fortress:fixed:2","2041",2,4],
    ["110201","class3-holy-saber:fixed:2","2043",2,5],
  ]) {
    for (const mode of ["normal", "overdrive", "break"]) {
      for (const [run, key] of [[trial(job),fixed], [trial("100101",[id]),id]]) {
        const slot = fullAutoOrder([run.state.party[0]], run.context).find(s => s.key === "job/" + id);
        assert.equal(autoAction(run.state, run.context, slot).abilityId, key);
        const od = mode === "overdrive";
        const events = run.use(key, { enemyInOverdrive: od, enemyInBreak: mode === "break" });
        assert.equal(events.find(e => e.kind === "manual-ability").damage.trace.intrinsicMultiplier, od ? overdrive : base);
        assert.equal(run.state.actionState.weaponCasts.readyOnTurn[key], 7);
        assert.equal(autoAction(run.state, run.context, slot), undefined);
      }
    }
  }
});
