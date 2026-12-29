import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { importCharacterLimitBonuses } from "../../../../packages/calculator/character/characterNormalAttack.ts";

function request(characterId = "3040611000") {
  return { schemaVersion: 1, deckConfig: {
    schemaVersion: 1, format: "gbf-helper-calculator-deck", protagonist: {
      attackOverride: 10_000, hpOverride: 2_000, elementCode: "6", jobId: "190501", jobLevel: 50,
      darkAttackLimitBonusLevel: 3, masterBonusDamageCapPercent: 10,
    }, weapons: [], summons: [], characters: [{ slot: 1, position: "front", characterId,
      elementCode: "6", attackOverride: 1_000, hpOverride: 1_000 }],
  }, attacker: { characterSlot: 1 }, enemy: { elementCode: "5", defense: 10, attack: 1_000 },
    random: { minimum: 1, maximum: 1, step: 1 } };
}

test("character uses its displayed ATK without inheriting MC job attack, critical, cap, HP or abilities", () => {
  const input = request();
  const before = structuredClone(input);
  const result = calculateNormalAttackFromRequest(input).result;
  assert.equal(result.attackPower.baseAttack, 1_000);
  assert.equal(result.bodyDamageDistribution.minimumDamage, 150);
  assert.equal(result.bodyDamageAttenuation.damageCapUpPercent, 0);
  assert.equal(result.normalAttackSupport.randomTargetHitCount, 1);
  assert.equal(result.guaranteedCriticalBodyDamageDistribution, undefined);
  assert.equal(result.protagonistHp, undefined);
  assert.equal(result.multiattackRates, undefined);
  assert.equal(result.abilityDamage, undefined);
  assert.equal(result.incomingDamage, undefined);
  assert.equal(result.attacker?.characterId, "3040611000");
  assert.ok(result.attacker?.unresolvedInputs.includes("awakeningForm"));
  assert.ok(result.attacker?.unresolvedInputs.includes("awakeningLevel"));
  assert.deepEqual(input, before);
});

test("selected character elemental LB is additive, and flat ATK/HP LB is not added twice", () => {
  const input = request("3040456000");
  Object.assign(input.deckConfig.characters[0], { limitBonuses: importCharacterLimitBonuses({ bonus_list: [
    { name: "攻撃力", current_level: 3 }, { name: "HP", current_level: 3 },
    { name: "闇属性攻撃力", current_level: 3 }, { name: "闇属性攻撃力", current_level: 2 },
    { name: "クリティカル確率", current_level: 0 },
  ] }) });
  const result = calculateNormalAttackFromRequest(input).result;
  assert.equal(result.attackPower.baseAttack, 1_000);
  assert.ok(Math.abs(result.baseDamage.articleTrace!.prePostCapDamage - 168) < 1e-10);
  assert.equal(result.normalAttackSupport.randomTargetHitCount, 3);
});

test("OD attack LB applies only to the selected character in OD and keeps the normal cap", () => {
  const input = request("3040288000");
  input.deckConfig.characters[0].elementCode = "4";
  const normal = calculateNormalAttackFromRequest(input).result;
  for (const [stars, percent] of [0,5,8,10].entries()) {
    const limitBonuses = importCharacterLimitBonuses({ bonus_list: [
      { name: "対オーバードライブ時攻撃", current_level: stars },
    ] });
    Object.assign(input.deckConfig.characters[0], { limitBonuses });
    assert.equal(calculateNormalAttackFromRequest(input).result.baseDamage.articleTrace!.prePostCapDamage,
      normal.baseDamage.articleTrace!.prePostCapDamage);
    const od = calculateNormalAttackFromRequest({ ...input, battleEffects: { enemyInOverdrive: true } }).result;
    assert.ok(Math.abs(od.baseDamage.articleTrace!.prePostCapDamage -
      normal.baseDamage.articleTrace!.prePostCapDamage * (1 + percent / 100)) < 1e-8);
    assert.deepEqual(od.bodyDamageAttenuation.profile, normal.bodyDamageAttenuation.profile);
  }
});

test("Cidala requires an explicit buff state and switches splitting and support when it expires", () => {
  const input = request("3040512000");
  assert.throws(() => calculateNormalAttackFromRequest(input), /coupledConfectionActive/);
  const active = calculateNormalAttackFromRequest({ ...input, attacker: { characterSlot: 1, coupledConfectionActive: true },
    battleEffects: { supportSkillSupplementalDamage: 30_000 } }).result;
  const inactive = calculateNormalAttackFromRequest({ ...input, attacker: { characterSlot: 1, coupledConfectionActive: false },
    battleEffects: { supportSkillSupplementalDamage: 30_000 } }).result;
  assert.equal(active.normalAttackSupport.randomTargetHitCount, 2);
  assert.equal(active.bodyDamageDistribution.minimumDamage, 80_075);
  assert.equal(inactive.normalAttackSupport.randomTargetHitCount, 1);
  assert.equal(inactive.bodyDamageDistribution.minimumDamage, 30_150);
});

test("character stamina LB remains separate from weapon stamina and follows the source HP curve", () => {
  const input = request();
  Object.assign(input.deckConfig.characters[0], { limitBonuses: { staminaLevel: 3 } });
  const full = calculateNormalAttackFromRequest(input).result;
  const half = calculateNormalAttackFromRequest({ ...input, attacker: { characterSlot: 1, currentHpPercent: 50 } }).result;
  assert.equal(full.baseDamage.articleTrace?.prePostCapDamage, 159);
  assert.equal(half.baseDamage.articleTrace?.prePostCapDamage, 156);
  assert.equal(full.baseDamage.stages.find(stage => stage.stage === "character-stamina")?.totalPercent, 6);
  assert.equal(half.hpDependentAttack.totalEffectiveNormalStaminaPercent, 0);
});

test("Cidala's normal-only supplement shares the Ereshkigal maximum and adds Support Skill B separately", () => {
  const input = request("3040512000");
  for (const [active, buff, support, expected] of [
    [true, 0, 0, 50_075], [true, 50_000, 0, 50_075],
    [true, 0, 30_000, 80_075], [true, 50_000, 30_000, 80_075],
    [false, 50_000, 30_000, 80_150], [false, 0, 30_000, 30_150],
    [false, 0, 0, 150],
  ] as const) {
    const result = calculateNormalAttackFromRequest({ ...input,
      attacker: { characterSlot: 1, coupledConfectionActive: active },
      battleEffects: { normalAttackSupplementalDamage: buff, supportSkillSupplementalDamage: support },
    }).result;
    assert.equal(result.bodyDamageDistribution.minimumDamage, expected);
    assert.equal(result.normalAttackSupport.supplementalDamage, 0);
    assert.equal(result.battleDamageEffects.supportSkillSupplementalDamage, support);
    assert.deepEqual(result.battleDamageEffects.normalAttackSupplementalDamageSources, { support: active ? 50_000 : 0, buff });
  }
});

test("awakening type without a level never assumes max level; Lv9 amplification and Lv10 cap are distinct", () => {
  const input = request();
  Object.assign(input.deckConfig.characters[0], { awakening: { formCode: "4" } });
  const unknown = calculateNormalAttackFromRequest(input).result;
  Object.assign(input.deckConfig.characters[0], { awakening: { formCode: "4", level: 9 } });
  const nine = calculateNormalAttackFromRequest(input).result;
  Object.assign(input.deckConfig.characters[0], { awakening: { formCode: "4", level: 10 } });
  const ten = calculateNormalAttackFromRequest(input).result;
  assert.equal(unknown.bodyDamageAttenuation.postAttenuationPercent, 0);
  assert.equal(nine.bodyDamageAttenuation.postAttenuationPercent, 5);
  assert.equal(nine.bodyDamageAttenuation.damageCapUpPercent, 0);
  assert.equal(ten.bodyDamageAttenuation.damageCapUpPercent, 5);
});

test("unknown actors are rejected and dark critical LB stays unrolled in the damage preview", () => {
  assert.throws(() => calculateNormalAttackFromRequest(request("unknown")), /no supported/);
  const input = request();
  Object.assign(input.deckConfig.characters[0], { limitBonuses: { criticalLevels: [3] } });
  const preview = calculateNormalAttackFromRequest(input).result;
  assert.deepEqual(preview.characterCriticalLevels, [3]);
  assert.equal(preview.bodyDamageDistribution.minimumDamage, 150);
  assert.ok(preview.attacker?.unresolvedInputs.includes("character-critical-lb-non-proc"));
  assert.throws(() => calculateNormalAttackFromRequest({ ...request(), attacker: { characterSlot: 4 } }));
  assert.throws(() => importCharacterLimitBonuses({ bonus_list: [{ name: "クリティカル確率", current_level: 4 }] }));
});

test("artifact conditional amplification uses the character's current HP; flat displayed stats are not added twice", () => {
  const input = request();
  Object.assign(input.deckConfig.characters[0], { artifact: { skills: [
    { skillId: "30001", name: "攻撃力", effectValue: "+1320" },
    { skillId: "30231", name: "HPが100%の時、与ダメージUP", effectValue: "+2.2%" },
  ] } });
  const full = calculateNormalAttackFromRequest(input).result;
  const half = calculateNormalAttackFromRequest({ ...input, attacker: { characterSlot: 1, currentHpPercent: 50 } }).result;
  assert.equal(full.attackPower.baseAttack, 1000);
  assert.equal(full.bodyDamageAttenuation.postAttenuationPercent, 2.2);
  assert.equal(half.bodyDamageAttenuation.postAttenuationPercent, 0);
});

test("artifact random outcomes must be supplied and affect normal ATK and cap only while active", () => {
  const input = request();
  Object.assign(input.deckConfig.characters[0], { artifact: { skills: [
    { skillId: "50211", name: "バトル開始時に自分に一定個数ランダムな強化効果", effectValue: "4個" },
  ] } });
  assert.throws(() => calculateNormalAttackFromRequest(input), /AFの開始時ランダム強化/);
  const active = calculateNormalAttackFromRequest({ ...input, attacker: { characterSlot: 1, artifactStartBuffs: { attackUp: true, damageCapUp: true } } }).result;
  const expired = calculateNormalAttackFromRequest({ ...input, attacker: { characterSlot: 1, artifactStartBuffs: { attackUp: false, damageCapUp: false } } }).result;
  assert.equal(active.baseDamage.articleTrace?.prePostCapDamage, 225);
  assert.equal(active.baseDamage.stages.find(s => s.stage === "normal-weapon-skill")?.totalPercent, 50);
  assert.equal(active.bodyDamageAttenuation.damageCapUpPercent, 10);
  assert.equal(expired.baseDamage.articleTrace?.prePostCapDamage, 150);
  assert.equal(expired.bodyDamageAttenuation.damageCapUpPercent, 0);
});

test("artifact with all five opening buffs is automatic for turn one only", () => {
  const input = request();
  Object.assign(input.deckConfig.characters[0], { artifact: { skills: [
    { slot: 4, skillId: "50211", name: "バトル開始時に自分に一定個数ランダムな強化効果", effectValue: "5個" },
  ] } });
  const first = calculateNormalAttackFromRequest(input).result;
  const second = calculateNormalAttackFromRequest({ ...input, turn: 2 }).result;
  assert.equal(first.baseDamage.articleTrace?.prePostCapDamage, 225);
  assert.equal(first.bodyDamageAttenuation.damageCapUpPercent, 10);
  assert.equal(second.baseDamage.articleTrace?.prePostCapDamage, 150);
  assert.equal(second.bodyDamageAttenuation.damageCapUpPercent, 0);
});

test("normal artifact supplemental damage stacks per split hit; unknown skills stay unresolved", () => {
  const input = request("3040456000");
  Object.assign(input.deckConfig.characters[0], { artifact: { skills: [
    { skillId: "30161", name: "通常攻撃の与ダメージ上昇", effectValue: "+8800" },
    { skillId: "99999", name: "未対応効果", effectValue: "+10%" },
  ] } });
  const result = calculateNormalAttackFromRequest({ ...input, battleEffects: { normalAttackSupplementalDamage: 5000 } }).result;
  assert.equal(result.bodyDamageAttenuation.supplementalDamagePerHit, 13_800);
  assert.equal(result.bodyDamageDistribution.minimumDamage, 13_850);
  assert.ok(result.attacker?.unresolvedInputs.includes("artifact-skill-99999"));
});

test("Divine Stamp Book is an explicit Perpetuity-frame input for Cidala and does not change others", () => {
  const input = { ...request("3040512000"), attacker: { characterSlot: 1, coupledConfectionActive: false } };
  const withStamp = calculateNormalAttackFromRequest({ ...input, modifiers: { divineStampBookEnabled: true } }).result;
  const without = calculateNormalAttackFromRequest({ ...input, modifiers: { divineStampBookEnabled: false } }).result;
  assert.equal(withStamp.normalAttackSupport.perpetuityAttackPercent, 10);
  assert.equal(without.normalAttackSupport.perpetuityAttackPercent, 0);
  assert.equal(calculateNormalAttackFromRequest({ ...request(), modifiers: { divineStampBookEnabled: true } }).result.normalAttackSupport.perpetuityAttackPercent, 0);
});
