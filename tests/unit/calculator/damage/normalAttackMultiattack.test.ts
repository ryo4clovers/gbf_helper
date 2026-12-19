import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { agniRequest } from "./normalAttackRequests.ts";

test("resolves protagonist DA and TA rates from the selected job", () => {
  const response = calculateNormalAttackFromRequest(agniRequest());

  assert.equal(response.result.multiattackRates.doubleAttackRatePercent, 14);
  assert.equal(response.result.multiattackRates.tripleAttackRatePercent, 8);
  assert.equal(response.result.multiattackRates.contributions[0]?.sourceName, "ナイト 基礎率");
  assert.deepEqual(
    response.result.multiattackRates.contributions.map((contribution) => contribution.sourceType),
    ["job-base", "job-completion"],
  );
  assert.deepEqual(response.result.protagonistHp, {
    schemaVersion: 1,
    status: "provisional",
    baseHp: 4877,
    weaponSkillHpPercent: 0,
    summonAuraPercent: 0,
    hp: 4877,
    appliedWeaponSkillEffects: [],
    appliedAuras: [],
    issues: [],
  });
});

test("adds protagonist DA and TA limit bonuses to the selected job rates", () => {
  const input = agniRequest();
  Object.assign(input.deckConfig.protagonist, {
    doubleAttackRateLimitBonusLevel: 3,
    doubleAttackRateLimitBonus2Level: 3,
    doubleAttackRateLimitBonus3Level: 3,
    tripleAttackRateLimitBonusLevel: 3,
    tripleAttackRateLimitBonus2Level: 3,
  });
  const response = calculateNormalAttackFromRequest(input);

  assert.equal(response.result.multiattackRates.doubleAttackRatePercent, 29);
  assert.equal(response.result.multiattackRates.tripleAttackRatePercent, 18);
  const limitBonusContributions = response.result.multiattackRates.contributions
    .filter((contribution) => contribution.sourceType === "job-limit-bonus");
  assert.deepEqual(
    limitBonusContributions.map(({ sourceName, doubleAttackRatePercent, tripleAttackRatePercent, verificationStatus }) => ({
      sourceName, doubleAttackRatePercent, tripleAttackRatePercent, verificationStatus,
    })),
    [
      { sourceName: "ダブルアタック確率 LB", doubleAttackRatePercent: 5, tripleAttackRatePercent: 0, verificationStatus: "下書き" },
      { sourceName: "ダブルアタック確率 II LB", doubleAttackRatePercent: 5, tripleAttackRatePercent: 0, verificationStatus: "下書き" },
      { sourceName: "トリプルアタック確率 LB", doubleAttackRatePercent: 0, tripleAttackRatePercent: 5, verificationStatus: "下書き" },
      { sourceName: "トリプルアタック確率 II LB", doubleAttackRatePercent: 0, tripleAttackRatePercent: 5, verificationStatus: "下書き" },
      { sourceName: "ダブルアタック確率 III LB", doubleAttackRatePercent: 5, tripleAttackRatePercent: 0, verificationStatus: "下書き" },
    ],
  );
});

test("adds God Extinction Crest DA and TA rates as an account-item contribution", () => {
  const input = agniRequest();
  const response = calculateNormalAttackFromRequest({
    ...input,
    modifiers: {
      ...input.modifiers,
      extinctionCrestDoubleAttackRatePercent: 6,
      extinctionCrestTripleAttackRatePercent: 7,
    },
  });

  assert.equal(response.result.multiattackRates.doubleAttackRatePercent, 20);
  assert.equal(response.result.multiattackRates.tripleAttackRatePercent, 15);
  assert.equal(
    response.result.multiattackRates.contributions.some((contribution) => contribution.sourceType === "memorial-item"),
    true,
  );
});

test("returns HP after applying the strongest resolved character HP sub aura", () => {
  const input = agniRequest();
  input.deckConfig.protagonist.hpOverride = 4630;
  input.deckConfig.summons.push(
    {
      slot: 1,
      position: "sub",
      summonId: "2040094000",
      level: 250,
      uncapLevel: 6,
      plusMark: 0,
      attackOverride: 4157,
      hpOverride: 1414,
    },
    {
      slot: 2,
      position: "sub",
      summonId: "2040317000",
      level: 200,
      uncapLevel: 5,
      plusMark: 0,
      attackOverride: 2737,
      hpOverride: 1130,
    },
  );

  const response = calculateNormalAttackFromRequest(input);

  assert.equal(response.result.protagonistHp?.hp, 6019);
  assert.equal(response.result.protagonistHp?.summonAuraPercent, 30);
  assert.deepEqual(
    response.result.protagonistHp?.appliedAuras.map((aura) => aura.sourceSummonId),
    ["2040317000"],
  );
});

test("adds boosted Solomon Accel trium rates to job and completion bonuses", () => {
  const input = agniRequest();
  input.deckConfig.protagonist.attackOverride = 27068;
  input.deckConfig.protagonist.hpOverride = 5095;
  input.deckConfig.weapons.push({
    slot: 3,
    position: "grid",
    weaponId: "1040915300",
    level: 150,
    skillLevel: 15,
    plusMark: 0,
    attackOverride: 3441,
    hpOverride: 182,
  });
  const response = calculateNormalAttackFromRequest({
    ...input,
    supportSummon: { summonId: "2040094000", nameHint: "アグニス" },
  });

  assert.equal(response.result.multiattackRates.doubleAttackRatePercent, 46);
  assert.equal(response.result.multiattackRates.tripleAttackRatePercent, 40);
  assert.equal(response.result.multiattackRates.uncappedDoubleAttackRatePercent, 46.9);
  assert.equal(response.result.multiattackRates.uncappedTripleAttackRatePercent, 40.9);
  assert.equal(response.result.baseDamage.damageBeforeRandomAndCap, 14852);
  const trium = response.result.multiattackRates.contributions.find(
    (contribution) => contribution.sourceName === "紅蓮の三手",
  );
  assert.equal(trium?.doubleAttackRatePercent, 32.9);
  assert.equal(trium?.tripleAttackRatePercent, 32.9);

  const advantageResponse = calculateNormalAttackFromRequest({
    ...input,
    supportSummon: { summonId: "2040094000", nameHint: "アグニス" },
    enemy: { elementCode: "4", defense: 10 },
    modifiers: { ...input.modifiers, targetElementDamagePercent: 5 },
  });
  assert.equal(advantageResponse.result.baseDamage.damageBeforeRandomAndCap, 20985);
});

test("caps the observed normal weapon-skill TA frame at 75% before adding job rates", () => {
  const input = agniRequest();
  input.deckConfig.weapons.push(
    {
      slot: 3,
      position: "grid",
      weaponId: "1040915300",
      level: 150,
      skillLevel: 15,
      attackOverride: 3441,
      hpOverride: 182,
    },
    {
      slot: 4,
      position: "grid",
      weaponId: "1040206800",
      level: 150,
      skillLevel: 15,
      attackOverride: 2500,
      hpOverride: 278,
    },
    {
      slot: 5,
      position: "grid",
      weaponId: "1040812900",
      level: 1,
      skillLevel: 1,
      attackOverride: 384,
      hpOverride: 43,
    },
    {
      slot: 6,
      position: "grid",
      weaponId: "1040915300",
      level: 1,
      skillLevel: 1,
      attackOverride: 485,
      hpOverride: 24,
    },
  );

  const response = calculateNormalAttackFromRequest({
    ...input,
    supportSummon: { summonId: "2040094000", nameHint: "アグニス" },
  });
  const rates = response.result.multiattackRates;

  assert.equal(rates.uncappedWeaponSkillDoubleAttackRatePercent, 71.44);
  assert.equal(rates.weaponSkillDoubleAttackRatePercent, 71.44);
  assert.equal(rates.uncappedWeaponSkillTripleAttackRatePercent, 77.08);
  assert.equal(rates.weaponSkillTripleAttackRatePercent, 75);
  assert.equal(rates.doubleAttackRatePercent, 85);
  assert.equal(rates.tripleAttackRatePercent, 83);
  assert.equal(
    response.deckResolutionIssues.some(
      (issue) => issue.code === "weapon-skill-level-unresolved" && issue.message.includes("Skill 510"),
    ),
    false,
  );
});
