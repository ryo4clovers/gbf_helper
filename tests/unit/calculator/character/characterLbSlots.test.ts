import { options as artifactOptions } from "../../../../apps/web/calculator/artifactOptions.ts";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { catalogCharacterLbLayout } from "../../../../packages/calculator/character/characterCatalogView.ts";
import { characterElementAttack, characterElementReductions, characterMultiattackLb, characterLb, sumCharacterLb } from "../../../../packages/calculator/character/characterLimitBonuses.ts";
import { extraLbKey } from "../../../../packages/calculator/character/characterLbEffects.ts";
import { characterLbField, elementalLbKind, initialLbStars, resolveCharacterLbSlots } from "../../../../packages/calculator/character/characterLbSlots.ts";
import { characterMultiattackRates, characterMultiattackMode } from "../../../../packages/calculator/character/characterMultiattack.ts";
import { importCharacterLimitBonuses } from "../../../../packages/calculator/character/characterNormalAttack.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import { applyChargeSpecialCap, calculateProfileDamage } from "../../../../packages/calculator/damage/ability/automaticAbilityDamage.ts";
import { ilsaSinProfile } from "../../../../packages/calculator/character/ilsaDamage.ts";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";

function deck(characterId: string, slotLevels: number[]) {
  return { schemaVersion: 1, format: "gbf-helper-calculator-deck", protagonist: {
    attackOverride: 10000, hpOverride: 2000, elementCode: "6", jobId: "190501", jobLevel: 50,
  }, weapons: [], summons: [], characters: [{ slot: 1, position: "front", characterId, level: 80,
    elementCode: "6", attackOverride: 1000, hpOverride: 1000, limitBonuses: { slotLevels } }] };
}

test("saved Ilsa slots resolve independently without changing the saved data or adding flat stats twice", () => {
  const input = deck("dark-ssr-ilsa-yukata", [3,1,1,1,2, 3,2,0,3,3, 3,3,3,2,3]);
  const before = structuredClone(input);
  const actor = resolveCalculatorDeckConfig(input).deck.characters[0];
  assert.equal(actor.attack, 1000);
  assert.equal(characterLb(actor).defense, 13);
  assert.equal(characterLb(actor).chargeDamage, 45);
  assert.equal(actor.limitBonuses?.supportLevel, undefined);
  const preview = calculateNormalAttackFromRequest({ schemaVersion: 1, deckConfig: input, attacker: { characterSlot: 1 },
    enemy: { elementCode: "5", defense: 10 }, random: { minimum: 1, maximum: 1, step: 1 } }).result;
  assert.deepEqual(preview.characterCriticalLevels, [1,0,3]);
  assert.ok(Math.abs(preview.baseDamage.articleTrace!.prePostCapDamage - 168) < 1e-10);
  assert.deepEqual(input, before);
});

test("Sariel resolves both ability caps, resolves DA without support and derives flat totals for auto", () => {
  const input = deck("3040611000", [3,0,3,1,1, 1,0,2,3,2, 2,3,1,3,3]);
  Object.assign(input.characters[0], { displayedStatMode: "auto" });
  const actor = resolveCalculatorDeckConfig(input).deck.characters[0];
  assert.deepEqual(actor.limitBonuses?.abilityCapLevels, [1,3]);
  assert.deepEqual(actor.limitBonuses?.criticalLevels, [1,3]);
  assert.equal(actor.limitBonuses?.attackFlatBonus, 1500);
  assert.equal(actor.limitBonuses?.hpFlatBonus, 500);
  assert.equal(actor.limitBonuses?.tripleAttackLevel, 2);
  assert.equal(actor.limitBonuses?.supportLevel, undefined);
  input.characters[0].limitBonuses.slotLevels.fill(0);
  const base = resolveCalculatorDeckConfig(input).deck.characters[0];
  assert.equal(actor.attack! - base.attack!, 1500);
  assert.equal(actor.hp! - base.hp!, 500);
});

test("Cidala slot stars and old named fields produce the same attack with no duplicate stamina or element", () => {
  const input = deck("dark-ssr-cidala-valentine", [0,0,0,0,0, 0,0,0,1,3, 3,2,1,3,3]);
  const actor = resolveCalculatorDeckConfig(input).deck.characters[0];
  assert.equal(characterLb(actor).abilityDamage, 15);
  const preview = (deckConfig: unknown) => calculateNormalAttackFromRequest({ schemaVersion: 1, deckConfig,
    attacker: { characterSlot: 1, coupledConfectionActive: false }, enemy: { elementCode: "5", defense: 10 } }).result;
  const legacy = { staminaLevel: 3, elementAttackLevels: [3] };
  const old = structuredClone(input);
  Object.assign(old.characters[0], { limitBonuses: legacy });
  Object.assign(input.characters[0].limitBonuses, legacy);
  const damage = preview(input).bodyDamageDistribution;
  assert.deepEqual(damage, preview(old).bodyDamageDistribution);
  assert.ok(damage.minimumDamage > preview(deck("3040512000", [])).bodyDamageDistribution.minimumDamage);
});

test("unknown boards, alternate styles and locked slots do not enable a different combat model", () => {
  const lb = { slotLevels: [3,2,1], attackFlatBonus: 700 };
  assert.equal(resolveCharacterLbSlots(undefined, lb), lb);
  const style = deck("water-ssr-yngwie-shift", [3,2,1]);
  assert.equal(resolveCalculatorDeckConfig(style).deck.characters[0].masterId, "water-ssr-yngwie-shift");
  assert.deepEqual(catalogCharacterLbLayout("water-ssr-yngwie-shift"), catalogCharacterLbLayout("3040088000"));
  const layout = [{ name: "背水", icon: 42 }, null, { name: "背水", icon: 42 }];
  const limitBonuses = resolveCharacterLbSlots(layout, lb);
  assert.equal(limitBonuses?.attackFlatBonus, 700);
  assert.equal(sumCharacterLb({ masterId: "test", slot: 1, position: "front", limitBonuses }, "enmityLevel", [0,1,3,6]), 7);
});

test("all catalog layouts preserve slot positions, never activating unknown or support slots", () => {
  const { layouts } = JSON.parse(readFileSync(new URL("../../../../data/catalog/character-lb-layouts.v1.json", import.meta.url), "utf8"));
  assert.ok(Object.keys(layouts).length >= 978);
  for (const id of Object.keys(layouts)) {
    const layout = catalogCharacterLbLayout(id)!;
    for (const slot of layout) {
      if (!slot || slot.icon === 62) continue;
      assert.ok(slot.values || characterLbField(slot.name) || elementalLbKind(slot.name) || extraLbKey(slot.name, slot.small), id + slot.name);
    }
    const slots = layout.map((_, i) => i % 3 + 1);
    const lb = resolveCharacterLbSlots(layout, { slotLevels: slots })!;
    assert.equal(lb.supportLevel, undefined, id);
    assert.deepEqual(initialLbStars(layout, lb), layout.map((slot, i) => slot ? slots[i] : 0), id);
    const matching = (label: string) => slots.filter((_, i) => layout[i]?.name === label);
    assert.deepEqual(lb.criticalLevels ?? [], matching("クリティカル確率"), id);
    const expected = matching("奥義ダメージ").reduce((sum, n) => sum + [0,10,15,20][n], 0);
    assert.equal(characterLb({ masterId: id, slot: 1, position: "front", limitBonuses: lb }).chargeDamage, expected, id);
  }
});

test("DA, TA and each attack/reduction element use their own table for every star", () => {
  const snapshot = resolveCalculatorDeckConfig(deck("3040611000", [])).deck;
  for (const [index, element] of Array.from("火水土風光闇").entries()) {
    const code = String(index + 1);
    for (const stars of [0,1,2,3]) {
      const names = ["ダブルアタック確率", "トリプルアタック確率", element + "属性攻撃力", element + "属性軽減"];
      const layout = names.map(name => ({ name, icon: 0 }));
      const slots = resolveCharacterLbSlots(layout, { slotLevels: names.map(() => stars) });
      const imported = importCharacterLimitBonuses({ bonus_list: names.map(name => ({ name, current_level: stars })) });
      for (const limitBonuses of [slots, imported]) {
        const actor = { ...snapshot.characters[0], limitBonuses };
        assert.deepEqual(characterMultiattackLb(actor), { da: [0,3,5,6][stars], ta: [0,2,4,5][stars] });
        for (const hit of ["1","2","3","4","5","6","7"]) {
          assert.equal(characterElementAttack(actor, hit), hit === code ? [0,5,8,10][stars] : 0);
          assert.deepEqual(characterElementReductions(snapshot, [], hit, actor), hit === code && stars ? [[0,2,4,5][stars]] : []);
        }
      }
    }
  }
});

test("Dante's fire and water nodes stay separate, Beth's generic attack follows the actor", () => {
  const dante = resolveCalculatorDeckConfig(deck("fire-r-dante-normal", [0,0,3,0,0,0,0,0,2,0,0,1,3])).deck.characters[0];
  assert.equal(characterElementAttack(dante, "1"), 5);
  assert.equal(characterElementAttack(dante, "2"), 10);
  assert.equal(characterElementAttack(dante, "6"), 0);
  assert.deepEqual(characterMultiattackLb(dante), { da: 11, ta: 0 });
  const beth = resolveCalculatorDeckConfig(deck("3030093000", [0,0,0,0,0,0,0,0,2])).deck.characters[0];
  assert.equal(characterElementAttack(beth, "6"), 8);
  assert.equal(characterElementAttack(beth, "1"), 0);
  assert.equal(characterMultiattackMode("3030093000"), "manual");
});

test("repeated nodes are added once before capping, with auto rates only for known bases", () => {
  const snapshot = resolveCalculatorDeckConfig(deck("dark-ssr-sariel-limited", [])).deck;
  const names = ["ダブルアタック確率","トリプルアタック確率","光属性軽減"];
  const layout = [...names,...names].map(name => ({ name, icon: 0 }));
  const limitBonuses = resolveCharacterLbSlots(layout, { slotLevels: [3,1,3,2,3,2] });
  const actor = { ...snapshot.characters[0], limitBonuses };
  const imported = importCharacterLimitBonuses({ bonus_list: layout.map(({ name }, i) => ({
    name, current_level: [3,1,3,2,3,2][i],
  })) });
  assert.deepEqual(characterMultiattackLb({ ...actor, limitBonuses: imported }), { da: 11, ta: 7 });
  assert.deepEqual(characterElementReductions(snapshot, [], "5", actor), [9]);
  const weapon = { weaponSkillDoubleAttackRatePercent: 0, weaponSkillTripleAttackRatePercent: 0 };
  assert.deepEqual(characterMultiattackRates(actor, weapon, {}), { doubleAttackRatePercent: 23, tripleAttackRatePercent: 13 });
  assert.deepEqual(characterMultiattackRates(actor, weapon, { extinctionCrestDoubleAttackRatePercent: 80,
    extinctionCrestTripleAttackRatePercent: 90 }), { doubleAttackRatePercent: 100, tripleAttackRatePercent: 100 });
});

test("an off-element ability uses the hit's element and ignores the caster's other elemental LB", () => {
  const config = deck("3040456000", []);
  const calculate = (levels: Record<string, number[]>) => {
    Object.assign(config.characters[0], { limitBonuses: { elementalLevels: levels } });
    return calculateProfileDamage({ schemaVersion: 1, deckConfig: config, attacker: { characterSlot: 1 },
      enemy: { elementCode: "2", defense: 10 } }, "ilsa-sin", { ...ilsaSinProfile(1), hitElementCode: "2" },
      0, "ability", 1).trace.commonPreAbilityDamage;
  };
  assert.equal(calculate({ 闇属性攻撃力: [3] }), calculate({}));
  assert.ok(calculate({ 水属性攻撃力: [3] }) > calculate({}));
  assert.equal(calculate({ 水属性攻撃力: [3], 闇属性攻撃力: [3] }), calculate({ 水属性攻撃力: [3] }));
});

test("two transcended cap nodes retain different values on screen, import and reset", () => {
  const layout = catalogCharacterLbLayout("3040036000")!;
  const stars = layout.map((_, i) => i === 15 ? 2 : i === 18 ? 1 : i === 16 || i === 19 ? 3 : 0);
  const imported = importCharacterLimitBonuses({ bonus_list: layout.map((slot,i) => ({ name: slot?.name, current_level: stars[i] })) }, layout);
  const lb = resolveCharacterLbSlots(layout, imported)!;
  const actor = { masterId: "3040036000", position: "front" as const, slot: 1, limitBonuses: lb };
  assert.deepEqual(initialLbStars(layout, { extraLevels: lb.extraLevels }), stars);
  assert.equal(characterLb(actor).cap, 9);
  assert.equal(characterLb(actor).specialChargeCap, 10);
  assert.equal(characterLb(actor).chargeSupplemental, 150000);
  assert.equal(characterLb({ ...actor, limitBonuses: resolveCharacterLbSlots(layout, { ...lb, slotLevels: [] }) }).cap, 0);
  assert.equal(applyChargeSpecialCap(7000000, 6600000, 0), 6500000);
  assert.equal(applyChargeSpecialCap(7700000, 6600000, 10), 7150000);
  assert.equal(applyChargeSpecialCap(15000000, 13100000, 0), 13100000);
});

test("tradeoff, accuracy, healing and reaction bonuses keep units and sum repeated slots", () => {
  const limitBonuses = importCharacterLimitBonuses({ bonus_list: [
    ["攻撃UP/防御DOWN",3],["防御UP/攻撃DOWN",1],["弱体成功率",2],["弱体成功率",1],["回復性能",2],
    ["回避",3],["反射",1],["カウンターの与ダメージ",3],["敵対心UP",2],["敵対心DOWN",3],
  ].map(([name,current_level]) => ({ name, current_level })) });
  const actor = { masterId: "3040456000", position: "front" as const, slot: 1, limitBonuses };
  const lb = characterLb(actor);
  assert.deepEqual([lb.attack, lb.defense, lb.accuracy, lb.healing, lb.dodge, lb.reflect, lb.counterAmp, lb.hostility],
    [600, -10, 13, 15, 3, 2, 20, 3]);
  const input = deck(actor.masterId, []);
  Object.assign(input.characters[0], { displayedStatMode: "auto", limitBonuses });
  const attack = resolveCalculatorDeckConfig(input).deck.characters[0].attack!;
  Object.assign(input.characters[0], { limitBonuses: {} });
  assert.equal(attack - resolveCalculatorDeckConfig(input).deck.characters[0].attack!, 600);
});

test("break attack, normal amplification and flat per-hit bonuses use separate damage stages", () => {
  const config = deck("3040456000", []);
  const input = { schemaVersion: 1, deckConfig: config, attacker: { characterSlot: 1 }, enemy: { elementCode: "5", defense: 10 } };
  const normal = (enemyInBreak: boolean) => calculateNormalAttackFromRequest({ ...input, battleEffects: { enemyInBreak } }).result;
  const original = normal(false);
  Object.assign(config.characters[0], { limitBonuses: { extraLevels: { ダメージ上限: [3], "対ブレイク時攻撃": [3,1],
    通常攻撃の与ダメージ: [3], アビリティの与ダメージ: [2], 奥義の与ダメージ: [1], 奥義ダメージ特殊上限: [3] } } });
  const boosted = normal(true);
  assert.ok(boosted.baseDamage.stages.some(s => s.stage === "character-break-attack"));
  assert.equal(normal(false).baseDamage.articleTrace!.prePostCapDamage, original.baseDamage.articleTrace!.prePostCapDamage);
  assert.equal(boosted.bodyDamageAttenuation.postAttenuationPercent - original.bodyDamageAttenuation.postAttenuationPercent, 10);
  assert.equal(boosted.bodyDamageAttenuation.damageCapUpPercent - original.bodyDamageAttenuation.damageCapUpPercent, 10);
  const skill = calculateProfileDamage(input, "ilsa-sin", ilsaSinProfile(1), 0, "ability", 1).trace;
  const charge = calculateProfileDamage(input, "test-charge", ilsaSinProfile(1), 0, "charge", 1).trace;
  assert.equal(skill.supplementalDamage, 30000);
  assert.equal(charge.supplementalDamage, 50000);
  assert.equal(skill.specialChargeCapPercent, undefined);
  assert.equal(charge.specialChargeCapPercent, 10);
  assert.equal(charge.capContributions.actorCap, 10);
});

test("AF奥義特殊上限はLBと最終段のみで合算し、クリティカル時上限は通常減衰だけに適用", () => {
  const config = deck("3040456000", []);
  const member = config.characters[0];
  const input = { schemaVersion: 1, deckConfig: config, attacker: { characterSlot: 1 },
    enemy: { elementCode: "5", defense: 10, specialDamageCap: 6600000 } };
  const profile = { ...ilsaSinProfile(1), fixedChargeDamage: 9_000_000, multiplier: 0,
    attenuation: { id: "test", name: "test", lines: [{ threshold: 30_000_000, passRate: .01 }] } };
  const calculate = (kind: "ability" | "charge", bonus = 0) => calculateProfileDamage(input, "test", profile, bonus, kind, 1);
  Object.assign(member, { limitBonuses: { extraLevels: { 奥義ダメージ特殊上限: [3] } } });
  const baseline = calculate("charge");
  Object.assign(member, { artifact: { skills: [
    { skillId: "0", name: "奥義ダメージ特殊上限UP", effectValue: "+4.4%" },
  ] } });
  const charge = calculate("charge");
  assert.equal(charge.trace.specialChargeCapPercent, 14.4);
  assert.equal(charge.trace.artifactSpecialChargeCap, 4.4);
  assert.equal(charge.trace.capPercent, baseline.trace.capPercent);
  assert.ok(charge.predictions[50].damage > baseline.predictions[50].damage);
  assert.equal(calculate("ability").trace.specialChargeCapPercent, undefined);
  input.enemy.specialDamageCap = 13100000;
  assert.equal(calculate("charge").predictions[50].damage, 9_000_000);
  Object.assign(member, { artifact: { skills: [
    { skillId: "0", name: "クリティカル発動時、ダメージ上限UP", effectValue: "+2.6%" },
  ] } });
  const critical = calculate("charge", 50);
  assert.equal(critical.trace.specialChargeCapPercent, 10);
  assert.equal(critical.trace.capContributions.artifactCriticalCap, 2.6);
  assert.equal(calculate("charge").trace.capContributions.artifactCriticalCap, undefined);
});

function thirdSlot(key: string, effectValue: string) {
  const name = artifactOptions.find(o => o.key === key)!.label;
  return { skills: [{ slot: 3, skillId: "0", name, effectValue }] };
}

test("AF最大HPは表示HPを維持し、久遠と合算して開始HPにも適用する", () => {
  const config = deck("3040456000", []);
  Object.assign(config.characters[0], { perpetuityRing: true, artifact: thirdSlot("hp_up_defense_down_70", "+8.8%") });
  const input = { schemaVersion: 1, deckConfig: config, enemy: { elementCode: "5", defense: 10 } };
  const hp = calculateNormalAttackFromRequest(input).battleHp.characters[0];
  assert.equal(hp.result?.baseHp, 1000);
  assert.equal(hp.artifactHpPercent, 8.8);
  assert.equal(hp.result?.hp, 1188);
  assert.equal(hp.start?.hp, 1188);
});

test("AF上限交換の3種は通常・アビ・奥義の減衰に一度ずつ反映し、奥義特殊上限は変えない", () => {
  const config = deck("3040456000", []);
  const member = config.characters[0];
  member.attackOverride = 999999;
  const input = { schemaVersion: 1, deckConfig: config, attacker: { characterSlot: 1 },
    enemy: { elementCode: "5", defense: 1, specialDamageCap: 6600000 } };
  function calculate() {
    const normal = calculateNormalAttackFromRequest(input).result;
    const ability = calculateProfileDamage(input, "ilsa-sin", ilsaSinProfile(1), 0, "ability", 1);
    const charge = calculateProfileDamage(input, "test-charge", ilsaSinProfile(1), 0, "charge", 1);
    return {
      caps: [normal.bodyDamageAttenuation.damageCapUpPercent, ability.trace.capPercent, charge.trace.capPercent],
      damage: [normal.bodyDamageDistribution.expectedDamage, ability.predictions[50].damage, charge.predictions[50].damage],
      special: charge.trace.specialChargeCapPercent,
    };
  }
  const base = calculate();
  for (const [key, amount, caps] of [
    ["normal_cap_up_other_caps_down", "+4.4%", [4.4, -80, -60]],
    ["ability_cap_up_other_caps_down", "+40%", [-20, 40, -60]],
    ["ougi_cap_up_other_caps_down", "+30%", [-20, -80, 30]],
  ] as const) {
    Object.assign(member, { artifact: thirdSlot(key, amount) });
    const result = calculate();
    assert.deepEqual(result.caps, caps);
    assert.equal(result.special, base.special);
    caps.forEach((cap, i) => assert.equal(Math.sign(result.damage[i] - base.damage[i]), Math.sign(cap), key));
  }
  Object.assign(member, { perpetuityRing: true });
  assert.deepEqual(calculate().caps, [-15, -75, 35]);
});
