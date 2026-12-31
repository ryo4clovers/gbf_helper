import { test } from "node:test";
import assert from "node:assert/strict";
import { createSelectableJobCatalog } from "../../../../packages/calculator/catalog/jobCatalogView.ts";
import { parseCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckConfig.ts";
import { calculateBattleTurn } from "../../../../packages/battle/battleTurn.ts";
import { generateBattleActions } from "../../../../packages/battle/battleActionGenerator.ts";
import { equippedWeaponAction } from "../../../../packages/calculator/protagonist/weaponAbilityActions.js";
import { fighterAbilitiesSchema } from "../../../../packages/calculator/protagonist/fighterOriginState.ts";
import { reconcileAbilitySelection, validateAbilitySelection, fighterLoadoutFromDeck } from "../../../../packages/calculator/protagonist/protagonistAbilities.js";
import { createCalculatorFormation, serializeCalculatorFormation, parseCalculatorFormation, mergeCalculatorFormation,
  serializeCalculatorProfiles, parseCalculatorProfiles, upsertCalculatorProfile } from "../../../../packages/storage/calculatorStateStorage.js";
import { createInitialBattleState, serializeBattleSession, restoreBattleSession } from "../../../../packages/battle/battleState.js";
import { buildBattleTurnRequest, automaticAbilityPackets } from "../../../../apps/web/battle/battleTurnClient.js";

const jobs = createSelectableJobCatalog().jobs;
const job = (id: string) => jobs.find(j => j.jobId === id)!;
const fighter = job("100501");
function deck(abilityIds: (string | null)[] = []) {
  return { schemaVersion: 1 as const, format: "gbf-helper-calculator-deck" as const,
    protagonist: { jobId: "100501", jobLevel: 50, abilityIds, elementCode: "6", attackOverride: 50000, hpOverride: 1000 },
    weapons: [{ slot: 1, position: "main" as const, weaponId: "1040014300", level: 150, uncapLevel: 4, skillLevel: 15 }], summons: [], characters: [] };
}
function request(abilityIds: (string | null)[] = []) {
  return { calculation: { schemaVersion: 1, deckConfig: deck(abilityIds), enemy: { name: "敵", elementCode: "5", defense: 10 }, modifiers: {} },
    characters: [], mode: "downside", secondsPerTurn: 15, protagonistCharge: { enabled: false, gauge: 100 } };
}

test("integrated deck loadout casts Fang with its pre-cast reference and preserves explicit hit effects", () => {
  const initial = request(["202071"]);
  const input = { ...initial, calculation: { ...initial.calculation, beastFangDebuffHit: true } };
  const before = structuredClone(input);
  const cast = calculateBattleTurn({ ...input, action: { kind: "fighter-ability", ability: "beast-fang" } });
  const event = cast.events.find(e => e.kind === "fighter-ability");
  assert.ok(event && event.kind === "fighter-ability");
  assert.equal(event.ability, "beast-fang");
  assert.equal(event.debuffOutcome, "hit");
  assert.ok(event.damage?.perHit.minimum > 0, "adopted candidate attenuation generates provisional HP damage");
  assert.equal(event.preAttenuationDamage?.trace.capContributions.battleBuffCap, 0, "cast damage precedes its own cap buff");
  assert.equal(cast.endState.fighterOrigin?.abilities?.fangDebuffExpiresAt, 180);
  assert.equal(cast.endState.fighterOrigin?.abilities?.fangCapExpiresOnTurn, 3);
  assert.deepEqual(cast.endState.fighterOrigin?.abilities?.loadout, ["beast-fang"]);
  assert.equal(automaticAbilityPackets(event, "normal")[0].kind, "fighter-ability");
  assert.throws(() => calculateBattleTurn({ ...input, state: cast.endState,
    action: { kind: "fighter-ability", ability: "beast-fang" } }), /再使用/);
  assert.throws(() => calculateBattleTurn({ ...input, fighterLoadout: [],
    action: { kind: "fighter-ability", ability: "beast-fang" } }), /一致/);
  assert.deepEqual(input, before);
});

test("integrated Web and batch generation retain equipped automatic Fang reference across save and restore", () => {
  const input = request(["202071", "200721", "203961"]);
  const wool = calculateBattleTurn({ ...input, action: { kind: "fighter-ability", ability: "ulfhedinn" } });
  const setup = { request: input.calculation, protagonistMaxHp: 1000, enemyMaxHp: 1000000 };
  const state = createInitialBattleState(setup);
  state.actionState = wool.endState; state.party[0].charge = 0;
  const settings = { secondsPerTurn: 15, characters: {}, fighterLoadout: fighterLoadoutFromDeck(input.calculation.deckConfig.protagonist) };
  const restored = restoreBattleSession(serializeBattleSession(setup, state, [], settings, "downside"), setup, state);
  const fromWeb = buildBattleTurnRequest(setup, restored.state, "downside", settings);
  const out = calculateBattleTurn(fromWeb);
  const event = out.events.find(e => e.kind === "fighter-ability");
  assert.ok(event && event.kind === "fighter-ability");
  assert.equal(event.trigger, "ulfhedinn");
  assert.equal(event.debuffOutcome, "unknown", "Web does not pretend to observe debuff accuracy");
  assert.equal(event.preAttenuationDamage?.kind, "pre-attenuation-reference");
  assert.equal(out.protagonistCalculation !== undefined, true, "enemy retaliation uses the state after automatic Fang");
  assert.equal(out.endState.fighterOrigin?.abilities?.fangCapExpiresOnTurn, 3);
  assert.equal(out.endState.fighterOrigin?.abilities?.fangDebuffExpiresAt, 0);
  const batch = generateBattleActions({ schemaVersion: 1, deckConfig: input.calculation.deckConfig,
    turns: 1, secondsPerTurn: 15, chargeAttack: false, manualAbilities: false,
    multiattack: { mode: "minimum", seed: 1 }, automaticAbilityConditions: {
      enemy: { elementCode: "5", defense: 10, maxHp: 1000000 }, protagonistCurrentHpPercent: 100,
      characters: [], beastFangDebuffHit: true,
    } }, { state: wool.endState, protagonistCharge: { enabled: false, gauge: 0 } });
  const automatic = batch.turns[0].events.find(e => e.kind === "fighter-ability");
  assert.ok(automatic && automatic.kind === "fighter-ability");
  assert.equal(automatic.debuffOutcome, "hit");
  assert.equal(automatic.preAttenuationDamage?.kind, "pre-attenuation-reference");
});

test("all 81 jobs expose class-correct fixed/free slots and only catalog candidates", () => {
  assert.equal(jobs.length, 81);
  const counts: Record<string, [number, number]> = { ClassI: [2, 1], ClassII: [3, 1], ClassIII: [3, 1], ClassIV: [1, 3], ClassV: [1, 3], エクストラ: [3, 1], エクストラII: [1, 3], オリジン: [1, 3] };
  for (const j of jobs) {
    const c = j.abilities!;
    assert.deepEqual([c.fixed.length, c.freeSlots], counts[j.classTier], j.name);
    assert.equal(c.verificationStatus, "下書き");
    assert.ok(c.fixed.every(a => a.name && a.minimumJobLevel >= 1));
    assert.equal(new Set(c.candidates.map(a => a.id)).size, c.candidates.length, j.name);
    for (const a of c.candidates) {
      validateAbilitySelection({ jobLevel: 50, perfectionProofLevel: 6, abilityIds: [a.id] }, c);
      const source = { jobId: j.jobId, jobLevel: 50, abilityIds: [a.id] };
      const fighterAction = j === fighter && ["202071","200721","203961"].includes(a.id);
      assert.ok(fighterAction ? fighterLoadoutFromDeck(source)?.length : equippedWeaponAction(a.id,source), j.name + " " + a.name);
      assert.doesNotMatch(a.battleStatus, /未実装|対応メイン武器/, j.name + " " + a.name);
      if (["1000", "1096", "1600", "4122"].includes(a.id)) assert.match(a.battleStatus, /DOWN.*180秒/);
      else if (a.id === "203621") assert.match(a.battleStatus, /両面攻防25%DOWN.*特殊技/);
      else if (a.id === "201861") assert.match(a.battleStatus, /CT＋3.*20%追撃/);
      else if (a.id === "1500") assert.match(a.battleStatus, /最大CT.*180秒/);
      else if (a.id === "200" || a.id === "201") assert.match(a.battleStatus, /アビリティダメージUP.*3T/);
      else if (a.id === "220") assert.match(a.battleStatus, /DA率・TA率UP.*3T.*暫定/);
      else if (a.id === "462") assert.match(a.battleStatus, /発動率50%.*暫定.*倍率＋50%.*3T/);
      else if (a.id === "6184") assert.match(a.battleStatus, /残HP率.*通常攻刃.*150%.*3T/);
      else if (a.id === "7233") assert.match(a.battleStatus, /現在HPの最大50%.*奥義ゲージ.*100%/);
      else if (a.id === "7010") assert.match(a.battleStatus, /ゲージ30%消費.*攻撃60%.*クリティカル.*弱体/);
      else if (a.id === "4500") assert.match(a.battleStatus, /1〜4倍.*攻撃.*防御.*最大HP/);
      else if (a.id === "201631") assert.match(a.battleStatus, /ゲージ100%UP.*ターン終了時.*2T/);
      else if (a.id === "160") assert.match(a.battleStatus, /固有倍率.*80%UP.*300%.*防御/);
      else if (a.id === "1300") assert.match(a.battleStatus, /ダメージ.*毒.*180秒/);
      else if (a.id === "1410") assert.match(a.battleStatus, /暗闇.*180秒/);
      else if (a.id === "200501") assert.match(a.battleStatus, /弱点属性.*5回.*10回/);
      else if (a.id === "120") assert.match(a.battleStatus, /被ダメージ無効.*攻撃20%/);
      else if (a.id === "302") assert.match(a.battleStatus, /かばう.*全体攻撃/);
      else if (a.id === "3030") assert.match(a.battleStatus, /復活（基礎25%・回復力補正）/);
      else if (a.id === "1701" || a.id === "1702") assert.match(a.battleStatus, /魅了.*180秒/);
      else if (a.id === "266") assert.match(a.battleStatus, /DA率UP.*3T/);
      else if (a.id === "1900") assert.match(a.battleStatus, /弱体耐性DOWN.*弱体耐性UP/);
      else if (a.id === "152") assert.match(a.battleStatus, /再生.*5T/);
      else if (["6000","6001","6002"].includes(a.id)) assert.match(a.battleStatus, /トレハン.*回/);
      else if (a.id === "5010") assert.match(a.battleStatus, /OD中.*20%/);
      else if (["221","222","223"].includes(a.id)) assert.match(a.battleStatus, /1T.*槍.*斧/);
      else if (a.id === "4512") assert.match(a.battleStatus, /ダメージ.*累積.*6T/);
      else if (["40","50","190","270"].includes(a.id)) assert.match(a.battleStatus, /UP.*T/);
      else if (["2070","2080","4100","4120","4121"].includes(a.id)) assert.match(a.battleStatus, /自属性.*ダメージ/);
      else if (["4000", "4010", "4020"].includes(a.id)) assert.match(a.battleStatus, /[光火水]属性.*ダメージ/);
      else if (a.id === "51") assert.match(a.battleStatus, /DA率100・TA率50.*防御30%DOWN.*3T/);
      else if (["10","11","15","20","41","243","610","3050","9292"].includes(a.id))
        assert.match(a.battleStatus, /(攻撃|防御).*UP/);
      else if (["130", "752", "2040", "2041", "2043", "3021", "3040", "3048", "3120", "3130", "3219", "200491"].includes(a.id))
        assert.match(a.battleStatus, /回復|無効|バリア|ゲージ|ダメージ/);
      else if (j.jobId === "100301" && a.id === "202071") assert.match(a.battleStatus, /上限50%UP.*自動発動/);
      else if (j !== fighter && a.id === "200721") assert.match(a.battleStatus, /確定TA.*アビリティ使用不可/);
      else if (a.id === "200551") assert.match(a.battleStatus, /再攻撃・20%追撃/);
      else if (a.id === "203651") assert.match(a.battleStatus, /血の誓印.*奥義後追加/);
      else if (a.id === "203631") assert.match(a.battleStatus, /ディスペルガード.*全体化/);
    }
  }
  assert.deepEqual(jobs.filter(j => j.abilities!.coverage.includes("導出")).map(j => j.jobId).sort(),
    ["100001", "130001", "190001"]);
});

test("API deck validation rejects duplicates, wrong job, fixed identifiers, category caps and malformed IDs", () => {
  assert.throws(() => parseCalculatorDeckConfig(deck(["202071", "202071"])), /重複/);
  const other = deck(["203961"]); other.protagonist.jobId = "110001";
  assert.throws(() => parseCalculatorDeckConfig(other), /装備できない/);
  assert.throws(() => parseCalculatorDeckConfig(deck([fighter.abilities!.fixed[0].id])));
  const threeEx = fighter.abilities!.candidates.filter(a => a.category === "ex").slice(0, 3).map(a => a.id);
  assert.throws(() => parseCalculatorDeckConfig(deck(threeEx)), /上限/);
  assert.throws(() => parseCalculatorDeckConfig(deck(["-1"])));
  assert.throws(() => parseCalculatorDeckConfig({ ...deck(), protagonist: { jobId: "unknown", abilityIds: ["10"] } }), /未登録/);
  assert.deepEqual(parseCalculatorDeckConfig(deck([null, "202071", "203961"])).protagonist.abilityIds, [null, "202071", "203961"]);
});

test("Origin own unlocks and EM cap increases honor Fighter/Lancer Lv30 and Wizard Lv40", () => {
  assert.throws(() => validateAbilitySelection({ jobLevel: 49, abilityIds: ["203961"] }, fighter.abilities), /Lv50/);
  assert.throws(() => validateAbilitySelection({ jobLevel: 29, abilityIds: ["203951"] }, fighter.abilities), /Lv30/);
  for (const [id, boundary] of [["170501", 30], ["100501", 30], ["190501", 30], ["130501", 40]] as const) {
    const config = job(id).abilities!;
    const inherited = config.candidates.filter(a => a.category === "limit" && !a.minimumJobLevel).slice(0, 3).map(a => a.id);
    assert.equal(inherited.length, 3);
    assert.throws(() => validateAbilitySelection({ jobLevel: boundary - 1, abilityIds: inherited }, config), /上限/);
    validateAbilitySelection({ jobLevel: boundary, abilityIds: inherited }, config);
  }
});

test("own Ultimate Mastery requires stage 6 while inherited acquisition remains explicitly unknown", () => {
  const berserker = job("100301").abilities!;
  assert.throws(() => validateAbilitySelection({ jobLevel: 20, perfectionProofLevel: 5, abilityIds: ["202071"] }, berserker), /極致/);
  validateAbilitySelection({ jobLevel: 20, perfectionProofLevel: 6, abilityIds: ["202071"] }, berserker);
  validateAbilitySelection({ jobLevel: 50, abilityIds: ["202071"] }, fighter.abilities);
  assert.ok(fighter.abilities!.evidence.includes("源ジョブ"));
});

test("job and level changes remove only invalid choices while retaining valid slot order", () => {
  const ex = fighter.abilities!.candidates.find(a => a.category === "ex")!.id;
  const changed = reconcileAbilitySelection({ jobLevel: 20, abilityIds: ["203961", ex, "202071"] }, job("110301").abilities);
  assert.deepEqual(changed.selected, [null, ex, null]);
  assert.deepEqual(changed.removed, ["203961", "202071"]);
  assert.deepEqual(reconcileAbilitySelection({ jobLevel: 49, abilityIds: ["203961", ex] }, fighter.abilities).selected, [null, ex, null]);
  assert.deepEqual(reconcileAbilitySelection({ abilityIds: [ex] }).selected, []);
});

test("JSON formations, named profiles and restore retain ordered empty slots; old data migrates empty", () => {
  const current = { schemaVersion: 1, deckConfig: deck(["203961", null, "202071"]), enemy: { elementCode: "5", defense: 10 }, modifiers: {}, random: {} };
  const saved = parseCalculatorFormation(serializeCalculatorFormation(createCalculatorFormation(current)));
  assert.deepEqual(mergeCalculatorFormation(current, saved).deckConfig.protagonist.abilityIds, current.deckConfig.protagonist.abilityIds);
  const profiles = upsertCalculatorProfile([], { id: "loadout-test", name: "アビ編成", updatedAt: "2026-10-05T00:00:00Z", formation: saved });
  assert.deepEqual(parseCalculatorProfiles(serializeCalculatorProfiles(profiles))[0].formation.deckConfig.protagonist.abilityIds, current.deckConfig.protagonist.abilityIds);
  const legacy = structuredClone(current); delete (legacy.deckConfig.protagonist as any).abilityIds;
  assert.deepEqual(createCalculatorFormation(legacy).deckConfig.protagonist.abilityIds, []);
  assert.deepEqual(mergeCalculatorFormation(current, createCalculatorFormation(legacy)).deckConfig.protagonist.abilityIds, []);
});

test("API manual and automatic abilities use the deck; unequipped Fang cannot run even under Ulf", () => {
  assert.throws(() => calculateBattleTurn({ ...request(), action: { kind: "fighter-ability", ability: "beast-fang" } }), /装備していない/);
  const initial = request(["200721"]);
  const wool = calculateBattleTurn({ ...initial, action: { kind: "fighter-ability", ability: "ulfhedinn" } });
  const attack = calculateBattleTurn({ ...initial, state: wool.endState, protagonistCharge: { enabled: false, gauge: 0 } });
  assert.equal(attack.events.some(e => e.kind === "fighter-ability" && e.ability === "beast-fang"), false);
  const withFang = request(["202071", "200721"]);
  const equippedWool = calculateBattleTurn({ ...withFang, action: { kind: "fighter-ability", ability: "ulfhedinn" } });
  const equippedAttack = calculateBattleTurn({ ...withFang, state: equippedWool.endState, protagonistCharge: { enabled: false, gauge: 0 } });
  assert.equal(equippedAttack.events.filter(e => e.kind === "fighter-ability" && e.ability === "beast-fang").length, 1);
  assert.throws(() => calculateBattleTurn({ ...request(), fighterLoadout: ["beast-fang"] }), /一致/);
  assert.throws(() => calculateBattleTurn({ ...request(), state: equippedWool.endState }), /装備|変更/);
  const unsupported = request(["203951"]);
  assert.deepEqual(fighterLoadoutFromDeck(unsupported.calculation.deckConfig.protagonist), []);
  assert.equal(calculateBattleTurn(unsupported).events.some(e => e.kind === "fighter-ability" && e.name.includes("ドーン")), false);
});

test("batch generation and Web request generation use the same deck and reject stale state", () => {
  const input = request(["202071", "200721"]);
  const wool = calculateBattleTurn({ ...input, action: { kind: "fighter-ability", ability: "ulfhedinn" } });
  const setup = { request: input.calculation, protagonistMaxHp: 1000, enemyMaxHp: 1000000 };
  const state = createInitialBattleState(setup); state.actionState = wool.endState; state.party[0].charge = 0;
  const fromWeb = buildBattleTurnRequest(setup, state, "downside", { secondsPerTurn: 15, characters: {} });
  const api = calculateBattleTurn(fromWeb);
  assert.equal(api.events.filter(e => e.kind === "fighter-ability").length, 1);
  const plan = { schemaVersion: 1, deckConfig: input.calculation.deckConfig, turns: 1, secondsPerTurn: 15, chargeAttack: false, manualAbilities: false, multiattack: { mode: "minimum", seed: 1 } };
  const batch = generateBattleActions(plan, { state: wool.endState, protagonistCharge: { enabled: false, gauge: 0 } });
  assert.equal(batch.turns[0].events.filter(e => e.kind === "fighter-ability").length, 1);
  assert.throws(() => generateBattleActions({ ...plan, deckConfig: deck() }, { state: wool.endState }), /装備|変更/);
});

test("battle restore rejects forged settings and equipped action state outside the formation", () => {
  const setup = { request: request().calculation, protagonistMaxHp: 1000 };
  const state = createInitialBattleState(setup), settings = { secondsPerTurn: 15, characters: {}, fighterLoadout: [] };
  const saved = serializeBattleSession(setup, state, [], settings, "downside");
  assert.deepEqual(restoreBattleSession(saved, setup, state).settings.fighterLoadout, []);
  const forged = JSON.parse(saved); forged.settings.fighterLoadout = ["beast-fang"];
  assert.throws(() => restoreBattleSession(JSON.stringify(forged), setup, state), /一致/);
  const forgedState = JSON.parse(saved);
  forgedState.state.actionState = { fighterOrigin: { abilities: fighterAbilitiesSchema.parse({ loadout: ["beast-fang"] }) } };
  assert.throws(() => restoreBattleSession(JSON.stringify(forgedState), setup, state), /一致/);
});

test("legacy unequipped battle restores after both setup identities migrate missing abilityIds", () => {
  const legacySetup = { request: request().calculation, protagonistMaxHp: 1000 };
  delete (legacySetup.request.deckConfig.protagonist as any).abilityIds;
  const state = createInitialBattleState(legacySetup), settings = { secondsPerTurn: 15, characters: {}, fighterLoadout: [] };
  const saved = serializeBattleSession(legacySetup, state, [structuredClone(state)], settings, "downside");
  // Current battle.js performs this migration before constructing state/restoring.
  const currentSetup = structuredClone(legacySetup);
  currentSetup.request.deckConfig.protagonist.abilityIds = [];
  const currentInitial = createInitialBattleState(currentSetup);
  const restored = restoreBattleSession(saved, currentSetup, currentInitial);
  assert.deepEqual(restored.state, state);
  assert.deepEqual(restored.history, [state]);
  assert.deepEqual(restored.settings.fighterLoadout, []);
  assert.equal((legacySetup.request.deckConfig.protagonist as any).abilityIds, undefined);
  assert.deepEqual(currentSetup.request.deckConfig.protagonist.abilityIds, []);
  // Explicit null-filled slots also have equipment semantics: do not silently flatten them.
  const changedSlots = structuredClone(currentSetup); changedSlots.request.deckConfig.protagonist.abilityIds = [null];
  assert.throws(() => restoreBattleSession(saved, changedSlots, createInitialBattleState(changedSlots)), /一致/);
});

test("legacy equipped saves remain rejected against a migrated empty formation", () => {
  const legacySetup = { request: request().calculation, protagonistMaxHp: 1000 };
  delete (legacySetup.request.deckConfig.protagonist as any).abilityIds;
  const state = createInitialBattleState(legacySetup);
  state.actionState = { fighterOrigin: { level: 0, consumedGaugeRemainder: 0,
    abilities: fighterAbilitiesSchema.parse({ loadout: ["beast-fang"] }) } };
  const saved = serializeBattleSession(legacySetup, state, [], { secondsPerTurn: 15, characters: {}, fighterLoadout: ["beast-fang"] }, "downside");
  const currentSetup = structuredClone(legacySetup); currentSetup.request.deckConfig.protagonist.abilityIds = [];
  assert.throws(() => restoreBattleSession(saved, currentSetup, createInitialBattleState(currentSetup)), /装備.*一致/);
  const forged = JSON.parse(saved); forged.settings.fighterLoadout = [];
  assert.throws(() => restoreBattleSession(JSON.stringify(forged), currentSetup, createInitialBattleState(currentSetup)), /状態.*装備.*一致/);
});

test("current ordered equipment saves restore while changed job/configuration is still rejected", () => {
  const setup = { request: request(["203961", "202071", null]).calculation, protagonistMaxHp: 1000 };
  const state = createInitialBattleState(setup);
  const settings = { secondsPerTurn: 15, characters: {}, fighterLoadout: ["beast-fang", "unlimited-boost"] };
  const saved = serializeBattleSession(setup, state, [], settings, "downside");
  assert.deepEqual(restoreBattleSession(saved, setup, state).settings, settings);
  const reorderedKey = structuredClone(setup);
  const p = reorderedKey.request.deckConfig.protagonist;
  reorderedKey.request.deckConfig.protagonist = { abilityIds: p.abilityIds, jobId: p.jobId, jobLevel: p.jobLevel,
    elementCode: p.elementCode, attackOverride: p.attackOverride, hpOverride: p.hpOverride };
  assert.deepEqual(restoreBattleSession(saved, reorderedKey, state).state, state);
  const changedJob = structuredClone(setup); changedJob.request.deckConfig.protagonist.jobId = "190501";
  assert.throws(() => restoreBattleSession(saved, changedJob, state), /一致/);
  const changedLevel = structuredClone(setup); changedLevel.request.deckConfig.protagonist.jobLevel = 49;
  assert.throws(() => restoreBattleSession(saved, changedLevel, state), /一致/);
  const changedEquipment = structuredClone(setup); changedEquipment.request.deckConfig.protagonist.abilityIds = ["202071", "203961", null];
  assert.throws(() => restoreBattleSession(saved, changedEquipment, state), /一致/);
});

test("corrupt save/setup/settings/state fail rather than being repaired by migration", () => {
  const setup = { request: request().calculation, protagonistMaxHp: 1000 }, state = createInitialBattleState(setup);
  const saved = serializeBattleSession(setup, state, [], { secondsPerTurn: 15, characters: {}, fighterLoadout: [] }, "downside");
  for (const corrupt of ["not-json", "null", "[]", "{}", JSON.stringify({ ...JSON.parse(saved), setupKey: "not-json" }),
    JSON.stringify({ ...JSON.parse(saved), setupKey: "null" }), JSON.stringify({ ...JSON.parse(saved), setupKey: "{}" }),
    JSON.stringify({ ...JSON.parse(saved), state: null }), JSON.stringify({ ...JSON.parse(saved), history: [null] }),
    JSON.stringify({ ...JSON.parse(saved), settings: { secondsPerTurn: 15, characters: {}, fighterLoadout: "beast-fang" } })]) {
    assert.throws(() => restoreBattleSession(corrupt, setup, state));
  }
  const nullField = JSON.parse(saved), badSetup = structuredClone(setup);
  (badSetup.request.deckConfig.protagonist as any).abilityIds = null;
  nullField.setupKey = JSON.stringify(badSetup);
  assert.throws(() => restoreBattleSession(JSON.stringify(nullField), setup, state), /一致/);
});
