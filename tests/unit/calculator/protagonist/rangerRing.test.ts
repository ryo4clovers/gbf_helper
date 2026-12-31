import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createSelectableJobCatalog } from "../../../../packages/calculator/catalog/jobCatalogView.ts";
import { calculateJobCompletionBonuses, defaultCompletedJobIds } from "../../../../packages/calculator/protagonist/jobCompletionBonusConfig.js";
import { defaultMemorialItemSettings, calculateMemorialItemModifiers } from "../../../../packages/calculator/environment/memorialItemConfig.js";
import { resolveRingOfDeathSettings } from "../../../../packages/calculator/environment/ringOfDeath.js";
import { parseAccountBonusResponse } from "../../../../packages/calculator/parsers/accountBonusParser.ts";
import { calculateBattleHp, calculateBattleStartHp } from "../../../../packages/calculator/damage/common/battleHpCalculator.ts";
import { calculateNormalAttackFromRequest, resolveDamageCalculationRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { calculateAutomaticAbilityDamage } from "../../../../packages/calculator/damage/ability/automaticAbilityDamage.ts";
import { calculateWeaponChargeDamage } from "../../../../packages/calculator/weapon/weaponChargeAttack.ts";
import { calculateIlsaDamage } from "../../../../packages/calculator/character/ilsaDamage.ts";
import { calculateBattleTurn } from "../../../../packages/battle/battleTurn.ts";
import { parseCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckConfig.ts";
import { createCalculatorEnvironment, serializeCalculatorEnvironment, parseCalculatorEnvironment,
  createCalculatorFormation, serializeCalculatorFormation, parseCalculatorFormation, mergeCalculatorEnvironment } from "../../../../packages/storage/calculatorStateStorage.js";
import type { NormalAttackCalculationRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";

const observed = JSON.parse(readFileSync(new URL("../../../fixtures/observations/ring-of-death-observations.json", import.meta.url), "utf8"));
function request(hp = false, damage = false): NormalAttackCalculationRequest {
  return { schemaVersion: 1, deckConfig: { schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "190501", jobLevel: 50, elementCode: "6", hpOverride: 1000, attackOverride: 50000,
      completedJobIds: [], memorialItems: { includeExtinctionCrestInLocalResults: true,
        items: { "2003": { enabled: hp || damage, hpEnabled: hp, damageEnabled: damage } } } },
    weapons: [{ slot: 1, position: "main", weaponId: "1040014300", level: 150, uncapLevel: 4, skillLevel: 15 }],
    characters: [], summons: [] }, enemy: { elementCode: "5", defense: 10, maxHp: 1000000000 }, modifiers: {}, mythicalLancerLevel: 1 };
}

test("Ranger completion is explicit, additive, protagonist-only and separate from current job growth", () => {
  const jobs = createSelectableJobCatalog().jobs, ranger = jobs.find(j => j.jobId === "170501")!;
  assert.equal(ranger.maximumJobLevel, 50);
  assert.deepEqual(ranger.weaponKinds.map(w => w.code), ["8", "6"]);
  const limits = ranger.abilities!.candidates.filter(a => a.category === "limit");
  assert.equal(limits.length, 13);
  assert.deepEqual(["204601","204611","204621"].map(id => limits.find(a => a.id === id)?.minimumJobLevel), [10,30,50]);
  assert.ok(limits.some(a => a.id === "203101") && !limits.some(a => a.id === "203631"));
  assert.equal(ranger.abilities!.candidates.length, 73);
  assert.equal(ranger.abilities!.observedOn, "2026-12-31");
  assert.match(ranger.abilities!.coverage, /既存候補一覧/);
  assert.equal(defaultCompletedJobIds(jobs).includes("170501"), false);
  assert.deepEqual(calculateJobCompletionBonuses([], jobs, ranger).totals, {});
  const completion = calculateJobCompletionBonuses(["170501", "170501"], jobs, ranger).totals;
  assert.equal(completion.abilityDamage, 2); assert.equal(completion.debuffSuccess, 1);
  assert.equal(completion.attack, undefined); assert.equal(completion.hp, undefined);
  const legacyIds = defaultCompletedJobIds(jobs);
  assert.equal(calculateJobCompletionBonuses(legacyIds, jobs, ranger).totals.abilityDamage, 29);
  assert.equal(calculateJobCompletionBonuses([...legacyIds, "170501"], jobs, ranger).totals.abilityDamage, 31);
  assert.equal(calculateJobCompletionBonuses([...legacyIds, "170501"], jobs, jobs.find(j => j.name === "キング")).totals.abilityDamage, 28);
  const base = request(), active = request(); (active.deckConfig.protagonist as any).completedJobIds = ["170501"];
  const before = calculateAutomaticAbilityDamage({ abilityId: "mythical-arms", calculation: base });
  const after = calculateAutomaticAbilityDamage({ abilityId: "mythical-arms", calculation: active });
  assert.equal(after.trace.damageUpPercent - before.trace.damageUpPercent, 2);
  assert.equal(after.trace.capPercent, before.trace.capPercent);
  const character: any = { characterId: "3040611000", position: "front", slot: 1, level: 80, attackOverride: 50000, hpOverride: 1000 };
  (active.deckConfig.characters as any[]).push(character);
  const ally = calculateAutomaticAbilityDamage({ abilityId: "scythe-of-execution", calculation: { ...active, attacker: { characterSlot: 1 } } });
  assert.equal(ally.trace.damageContributions.completion, 0);
});

test("ring import honors independent action switches even when item/category flags disagree", () => {
  for (const hp of [false, true]) for (const damage of [false, true]) {
    const parsed = parseAccountBonusResponse([{ category_id: "8", is_active: false, item: [{ item_id: "2003", name: "リング・オブ・デス",
      set_flg: hp ? "1" : "0", action_list: [{ action_id: 200301, set_flg: hp ? 1 : 0 }, { action_id: 200302, set_flg: damage ? 1 : 0 }],
      ignored_account_field: "not-retained" }] }]);
    assert.deepEqual(parsed.ringOfDeath, { hpEnabled: hp, damageEnabled: damage });
    assert.equal(parsed.modifiers.length, damage ? 1 : 0);
    assert.equal(JSON.stringify(parsed).includes("not-retained"), false);
  }
  const legacy = parseAccountBonusResponse([{ item: [{ item_id: "2003", set_flg: "1" }] }]);
  assert.deepEqual(legacy.ringOfDeath, { hpEnabled: false, damageEnabled: false });
});

test("ring is opt-in and both independent settings survive formation and environment storage", () => {
  assert.deepEqual(resolveRingOfDeathSettings(defaultMemorialItemSettings()), { hpEnabled: false, damageEnabled: false });
  assert.deepEqual(resolveRingOfDeathSettings({ items: { "2003": { enabled: true } } } as any), { hpEnabled: false, damageEnabled: false });
  for (const hp of [false, true]) for (const damage of [false, true]) {
    const r: any = request(hp, damage);
    const formation = parseCalculatorFormation(serializeCalculatorFormation(createCalculatorFormation(r)));
    assert.equal(formation.deckConfig.protagonist.memorialItems, undefined, "account effects remain in environment, not portable formations");
    const environment = parseCalculatorEnvironment(serializeCalculatorEnvironment(createCalculatorEnvironment(r)));
    const restored = mergeCalculatorEnvironment(request(), environment);
    assert.deepEqual(resolveRingOfDeathSettings(restored.deckConfig.protagonist.memorialItems), { hpEnabled: hp, damageEnabled: damage });
    const ui = calculateMemorialItemModifiers(r.deckConfig.protagonist.memorialItems, "6", "5");
    assert.equal(ui.ringOfDeathHpEnabled, hp); assert.equal(ui.ringOfDeathDamageEnabled, damage);
    assert.equal(ui.targetElementDamagePercent, 5, "ring is not folded into the existing manual target total");
  }
  const malformed: any = request(); malformed.deckConfig.protagonist.memorialItems.items["2003"].hpEnabled = 1;
  assert.throws(() => parseCalculatorDeckConfig(malformed.deckConfig));
  assert.throws(() => createCalculatorEnvironment(malformed));
});

test("minimal observed HP fixture is reproduced without scaling final HP or mutating displayed HP", () => {
  const deck: any = { protagonist: { hp: observed.baseHp, elementCode: "6" }, weapons: [], summons: [], characters: [],
    effectiveWeaponSkillEffects: [{ kind: "normal-hp-up", effectiveAmountPercent: observed.candidateOtherHpPercent }] };
  const before = structuredClone(deck);
  const off = calculateBattleHp(deck, undefined, false, false).protagonist!;
  const on = calculateBattleHp(deck, undefined, false, true).protagonist!;
  assert.equal(off.hp, observed.offHp); assert.equal(on.hp, observed.onHp); assert.equal(on.otherHpPercent, 30);
  const bloodshed: any = [{ kind: "battle-start-hp-damage", effectiveAmountPercent: observed.startHpDamagePercent }];
  assert.equal(calculateBattleStartHp(off.hp, "6", bloodshed)!.hp, observed.offStartHp);
  assert.equal(calculateBattleStartHp(on.hp, "6", bloodshed)!.hp, observed.onStartHp);
  assert.deepEqual(deck, before);
  deck.protagonist.elementCode = "5";
  assert.equal(calculateBattleHp(deck, undefined, false, true).protagonist!.hp, observed.offHp);
  // Synthetic actor/stacking checks are not additional in-game observations.
  deck.characters = [{ slot: 1, masterId: "3040512000", elementCode: "6", hp: 1000, perpetuityRing: true },
    { slot: 2, masterId: "synthetic-light", elementCode: "5", hp: 1000 }];
  const allies = calculateBattleHp(deck, undefined, true, true).characters;
  assert.equal(allies[0].result!.otherHpPercent, 50);
  assert.equal(allies[1].result!.otherHpPercent, undefined);
});

test("ring HP and damage have independent API overrides, strict source/target conditions and provenance", () => {
  const original = request(), active = request(true, true), untouched = structuredClone(active);
  const off = calculateNormalAttackFromRequest(original), on = calculateNormalAttackFromRequest(active);
  assert.equal(on.battleHp.protagonist!.hp - off.battleHp.protagonist!.hp, 300);
  assert.equal(on.result.protagonistHp!.hp, on.battleHp.protagonist!.hp);
  assert.equal(on.result.baseDamage.articleTrace!.postCapDamagePercent - off.result.baseDamage.articleTrace!.postCapDamagePercent, 10);
  assert.ok(on.warnings!.some(w => w.includes("未検証")));
  assert.equal(resolveDamageCalculationRequest(active).calculationInput.accountBonuses!.modifiers.filter(m => m.sourceId === "2003:200302").length, 1);
  const explicitOff = calculateNormalAttackFromRequest({ ...active, modifiers: { ringOfDeathHpEnabled: false, ringOfDeathDamageEnabled: false } });
  assert.deepEqual(explicitOff.result.bodyDamageDistribution, off.result.bodyDamageDistribution);
  assert.equal(explicitOff.battleHp.protagonist!.hp, off.battleHp.protagonist!.hp);
  for (const [element, enemy] of [["1", "5"], ["6", "6"]]) {
    const a: any = request(false, false), b: any = request(false, true);
    a.deckConfig.protagonist.elementCode = b.deckConfig.protagonist.elementCode = element;
    if (element !== "6") a.deckConfig.weapons = b.deckConfig.weapons = [];
    a.enemy.elementCode = b.enemy.elementCode = enemy;
    assert.deepEqual(calculateNormalAttackFromRequest(a).result.bodyDamageDistribution, calculateNormalAttackFromRequest(b).result.bodyDamageDistribution);
  }
  assert.deepEqual(active, untouched);
});

test("ring uses the shared additive outgoing frame and retains existing cap/supplement semantics", () => {
  const off = request(), on = request(false, true);
  const a = calculateAutomaticAbilityDamage({ abilityId: "mythical-arms", calculation: off });
  const b = calculateAutomaticAbilityDamage({ abilityId: "mythical-arms", calculation: on });
  assert.equal(b.trace.amplificationPercent - a.trace.amplificationPercent, 10);
  assert.equal(b.trace.capPercent, a.trace.capPercent);
  assert.equal(b.trace.supplementalDamage, a.trace.supplementalDamage);
  const ca = calculateWeaponChargeDamage(off), cb = calculateWeaponChargeDamage(on);
  assert.equal(cb.trace.amplificationPercent - ca.trace.amplificationPercent, 10);
  assert.ok(cb.issues.some(w => w.includes("リング")));
  for (const r of [off, on]) (r.deckConfig.characters as any[]).push({ characterId: "3040456000", slot: 1, position: "front", level: 80, attackOverride: 50000, hpOverride: 1000 });
  const allyOff = calculateIlsaDamage({ ...off, attacker: { characterSlot: 1 } }, "ability", 1);
  const allyOn = calculateIlsaDamage({ ...on, attacker: { characterSlot: 1 } }, "ability", 1);
  assert.equal(allyOn.trace.amplificationPercent - allyOff.trace.amplificationPercent, 10);
  assert.ok(allyOn.issues.some(w => w.includes("未検証") && w.includes("リング")));
  const turn = calculateBattleTurn({ calculation: on, mode: "downside", secondsPerTurn: 15, characters: [{ characterSlot: 1, currentHpPercent: 100 }] });
  assert.ok(turn.warnings.some(w => w.includes("リング")));
  const existingNormal = observed.symbolumAmicitiaeAmountPercent + observed.candidateDragonAmplificationPercent + observed.candidateNormalOnlyCompletionPercent;
  assert.equal(existingNormal, observed.candidateExistingNormalAmplificationPercent);
  assert.equal(Math.ceil(observed.offAdvantageEstimate * (100 + existingNormal + 10) / (100 + existingNormal)), observed.onAdvantageEstimate);
});
