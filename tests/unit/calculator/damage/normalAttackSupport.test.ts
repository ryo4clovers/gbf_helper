import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateNormalAttackFromRequest, resolveDamageCalculationRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { request, agniRequest } from "./normalAttackRequests.ts";

test("support stages change only the eligible Agni aura without an actual Lv", () => {
  const run = (uncapLevel: number, transcendenceStage?: number) => calculateNormalAttackFromRequest({
    ...agniRequest(), supportSummon: { summonId: "2040094000", uncapLevel, transcendenceStage },
  });
  const base = calculateNormalAttackFromRequest(agniRequest());
  for (const [uncap, stage, boost] of [[0, 0, 80], [3, 0, 120], [4, 0, 140], [5, 0, 150],
    [6, 1, 150], [6, 2, 150], [6, 3, 160], [6, 4, 160], [6, 5, 170]]) {
    const result = run(uncap, stage || undefined);
    assert.equal(result.result.attackPower.totalEffectiveNormalAttackPercent, 90 + boost * 0.3);
    assert.equal(result.result.attackPower.totalElementalSummonAuraPercent, 30);
    assert.equal(result.result.attackPower.baseAttack, base.result.attackPower.baseAttack);
    assert.deepEqual(result.battleHp, base.battleHp);
    assert.equal(result.supportSummon?.transcendenceStage, stage || undefined);
    assert.match(result.supportSummon!.auraSummary!, new RegExp(boost + "%"));
    assert.doesNotMatch(result.supportSummon!.auraSummary!, /メイン|サブ/);
  }
  assert.throws(() => run(5, 1), /超越段階/);
  assert.throws(() => run(6, 0));
  assert.throws(() => run(7, 5));
});

test("Mythical Lancer levels are unavailable before job level 20 even for explicit inputs", () => {
  const run = (jobLevel: number, mythicalLancerLevel: number) => {
    const input = request();
    Object.assign(input.deckConfig.protagonist, { jobId: "190501", jobLevel });
    return calculateNormalAttackFromRequest({ ...input, mythicalLancerLevel });
  };
  assert.doesNotThrow(() => run(19,0));
  assert.throws(() => run(19,5), /神伝の槍手/);
  assert.doesNotThrow(() => run(20,5));
});

test("enemy debuff count adds Precision once to the archer job's existing attack frame", () => {
  function unique(jobId: string, enemyDebuffCount: number) {
    const input = request();
    Object.assign(input.deckConfig.protagonist, {jobId, jobLevel:20});
    input.deckConfig.weapons = [];
    const {result} = calculateNormalAttackFromRequest({...input, battleEffects:{enemyDebuffCount, uniqueBuffPercent:20}});
    return result.baseDamage.stages.find(s => s.stage === "unique-attack-buff")?.totalPercent;
  }
  for (const id of ["170001","170101","170201","170301"]) {
    assert.equal(unique(id,0),20);
    assert.equal(unique(id,1),25);
    assert.equal(unique(id,2),25);
  }
  assert.equal(unique("110301",2),20);
});

test("job supports use the same bounded debuff and bounty levels in standalone requests", () => {
  function effects(jobId: string, count: number, jobLevel = 20, masterLevel?: number) {
    const input = request();
    Object.assign(input.deckConfig.protagonist, {jobId, jobLevel, masterLevel});
    input.deckConfig.weapons = [];
    return resolveDamageCalculationRequest({...input, enemy:{...input.enemy,maxHp:1234567},
      battleEffects:{enemyDebuffCount:count, enemyBountyLevel:Math.min(count,10),
        uniqueBuffPercent:10, abilityBuffPercent:20, jobAbilityCapPercent:5, supportSkillSupplementalDamage:1000},
    }).calculationInput.battleEffects!;
  }
  for (const n of [0,1,9,10,12]) {
    assert.equal(effects("440301",n).uniqueBuffPercent,10+2*Math.min(n,10));
    for (const job of ["140001","140101","140201","140301","140401"])
      assert.equal(effects(job,n).uniqueBuffPercent,10+Math.min(n,10));
    for (const level of [19,20]) {
      const hound=effects("170501",n,level);
      const stacks=level < 20 ? 0 : Math.min(n,10);
      assert.equal(hound.perpetuityBuffPercent ?? 0,5*stacks);
      assert.equal(hound.abilityBuffPercent,20+10*stacks);
      assert.equal(hound.jobAbilityCapPercent,5+5*stacks);
    }
  }
  assert.equal(effects("140301",8,20,20).supportSkillSupplementalDamage,1000);
  assert.equal(effects("140301",9,20,19).supportSkillSupplementalDamage,1000);
  assert.equal(effects("140301",9,20,20).supportSkillSupplementalDamage,12345);
});

test("serves the same normal attack calculation to Web and MCP callers", () => {
  const response = calculateNormalAttackFromRequest(request());

  assert.equal(response.result.baseDamage.model, "article-2026-07");
  assert.equal(response.result.issues.includes("rounding-order-unresolved"), false);
  assert.equal(response.result.baseDamage.damageBeforeRandomAndCap, 3950);
  assert.equal(response.result.bodyDamageDistribution.minimumDamage, 3753);
  assert.equal(response.result.bodyDamageDistribution.maximumDamage, 4148);
  assert.equal(response.result.pursuitDamage?.effectivePursuitPercentage, 5.85);
  assert.equal(response.result.totalDamageDistribution.combinationCount, 10201);
  assert.equal(response.result.totalDamageDistribution.minimumDamage, 3972);
  assert.equal(response.result.totalDamageDistribution.maximumDamage, 4390);
});

test("reproduces the verified +0 through +5 Agni weapon-plus displays", () => {
  const input = agniRequest();
  const response = calculateNormalAttackFromRequest(input);

  assert.equal(response.result.attackPower.totalEffectiveNormalAttackPercent, 90);
  assert.equal(response.result.attackPower.normalAttackSkillMultiplier, 1.9);
  assert.equal(response.result.pursuitDamage?.effectivePursuitPercentage, 13.5);
  assert.equal(response.result.baseDamage.damageBeforeRandomAndCap, 7997);
  assert.equal(
    response.deckResolutionIssues.some(
      (issue) => issue.code === "multiple-weapon-skill-boosts-assumed-additive",
    ),
    false,
  );

  const observations = [
    { plusMark: 0, weaponAttack: 2170, protagonistAttack: 22801, displayedDamage: 7997 },
    { plusMark: 1, weaponAttack: 2175, protagonistAttack: 22809, displayedDamage: 7997 },
    { plusMark: 2, weaponAttack: 2180, protagonistAttack: 22816, displayedDamage: 8003 },
    { plusMark: 3, weaponAttack: 2185, protagonistAttack: 22825, displayedDamage: 8006 },
    { plusMark: 4, weaponAttack: 2190, protagonistAttack: 22832, displayedDamage: 8009 },
    { plusMark: 5, weaponAttack: 2195, protagonistAttack: 22840, displayedDamage: 8009 },
  ];
  for (const observation of observations) {
    const observedRequest = structuredClone(input);
    observedRequest.deckConfig.protagonist.attackOverride = observation.protagonistAttack;
    observedRequest.deckConfig.weapons[0].plusMark = observation.plusMark;
    observedRequest.deckConfig.weapons[0].attackOverride = observation.weaponAttack;

    const observedResponse = calculateNormalAttackFromRequest(observedRequest);
    assert.equal(
      observedResponse.result.baseDamage.damageBeforeRandomAndCap,
      observation.displayedDamage,
      `weapon +${observation.plusMark}`,
    );
  }
});

test("applies support Agni's normal aura without stats or main-only elemental attack", () => {
  const withoutSupport = calculateNormalAttackFromRequest(agniRequest());
  const input = agniRequest();
  const withSupport = calculateNormalAttackFromRequest({
    ...input,
    supportSummon: { summonId: "2040094000", nameHint: "アグニス" },
  });

  assert.equal(withSupport.result.attackPower.baseAttack, withoutSupport.result.attackPower.baseAttack);
  assert.equal(withSupport.result.attackPower.totalEffectiveNormalAttackPercent, 141);
  assert.equal(withSupport.result.attackPower.totalElementalSummonAuraPercent, 30);
  assert.equal(withSupport.result.attackPower.elementalSummonAuraContributions.length, 1);
  assert.equal(withSupport.result.baseDamage.damageBeforeRandomAndCap, 10144);
  assert.equal(withSupport.result.pursuitDamage?.effectivePursuitPercentage, 21.15);
  assert.deepEqual(withSupport.supportSummon, {
    summonId: "2040094000",
    name: "アグニス",
    callableFromTurn: 1,
    statsIncluded: false,
    subAuraIncluded: false,
    mainOnlyAuraEffectsIncluded: false,
  });
  assert.equal(
    withSupport.deckResolutionIssues.some(
      (issue) => issue.code === "multiple-weapon-skill-boosts-assumed-additive",
    ),
    false,
  );

  const advantageInput = structuredClone(input);
  advantageInput.enemy.elementCode = "4";
  advantageInput.modifiers.targetElementDamagePercent = 5;
  const advantage = calculateNormalAttackFromRequest({
    ...advantageInput,
    supportSummon: { summonId: "2040094000", nameHint: "アグニス" },
  });
  const officialAdvantageDamage = 14332;
  assert.equal(advantage.result.baseDamage.model, "article-2026-07");
  assert.equal(advantage.result.baseDamage.damageBeforeRandomAndCap, 14332);
  assert.equal(
    advantage.result.baseDamage.damageBeforeRandomAndCap - officialAdvantageDamage,
    0,
  );
  assert.equal(advantage.result.criticalBodyDamage?.weaponSkillCriticalRatePercent, 28.2);
});

test("resolves Ecke Sachs Hellfire's Celere at skill level 15", () => {
  const input = agniRequest();
  input.enemy.elementCode = "4";
  input.deckConfig.weapons.push({
    slot: 3,
    position: "grid",
    weaponId: "1040007100",
    level: 150,
    skillLevel: 15,
    plusMark: 0,
    attackOverride: 2030,
    hpOverride: 800,
  });

  const response = calculateNormalAttackFromRequest({
    ...input,
    supportSummon: { summonId: "2040094000", nameHint: "アグニス" },
  });

  assert.equal(response.result.attackPower.totalEffectiveNormalAttackPercent, 209.15);
  assert.equal(response.result.criticalBodyDamage?.weaponSkillCriticalRatePercent, 58.75);
});

test("applies Wilnas' verified 4-star sub aura to normal weapon skills", () => {
  const input = agniRequest();
  input.deckConfig.summons.push({
    slot: 1,
    position: "sub",
    summonId: "2040398000",
    level: 150,
    uncapLevel: 4,
    plusMark: 0,
    attackOverride: 0,
    hpOverride: 0,
  });

  const response = calculateNormalAttackFromRequest({
    ...input,
    supportSummon: { summonId: "2040094000", nameHint: "アグニス" },
  });

  assert.equal(response.result.attackPower.totalEffectiveNormalAttackPercent, 153);
  assert.equal(response.result.baseDamage.damageBeforeRandomAndCap, 10649);
  assert.equal(response.result.pursuitDamage?.effectivePursuitPercentage, 22.95);
  assert.equal(
    response.result.attackPower.contributions[0]?.appliedModifiers.some(
      (modifier) =>
        modifier.sourceType === "summon-aura" &&
        modifier.sourcePosition === "sub" &&
        modifier.sourceSummonId === "2040398000" &&
        modifier.amountPercent === 40,
    ),
    true,
  );
});

test("applies Wilnas' sub aura from a normal sub-summon slot with the observed stat total", () => {
  const input = agniRequest();
  input.deckConfig.protagonist.attackOverride = 26923;
  input.deckConfig.protagonist.hpOverride = 6188;
  input.deckConfig.summons.push({
    slot: 2,
    position: "grid",
    summonId: "2040398000",
    level: 150,
    uncapLevel: 4,
    plusMark: 0,
    attackOverride: 3324,
    hpOverride: 1093,
  });

  const response = calculateNormalAttackFromRequest({
    ...input,
    supportSummon: { summonId: "2040094000", nameHint: "アグニス" },
  });

  assert.equal(response.result.attackPower.baseAttack, 26923);
  assert.equal(response.result.attackPower.totalEffectiveNormalAttackPercent, 153);
  assert.equal(response.result.baseDamage.damageBeforeRandomAndCap, 12573);
  assert.equal(
    response.result.attackPower.contributions[0]?.appliedModifiers.some(
      (modifier) =>
        modifier.sourceType === "summon-aura" &&
        modifier.sourcePosition === "sub" &&
        modifier.sourceSummonId === "2040398000" &&
        modifier.amountPercent === 40,
    ),
    true,
  );
});

test("keeps only the strongest same-effect Wilnas sub aura across both sub slot types", () => {
  const input = agniRequest();
  input.deckConfig.protagonist.attackOverride = 26923;
  input.deckConfig.protagonist.hpOverride = 6188;
  input.deckConfig.summons.push(
    {
      slot: 2,
      position: "grid",
      summonId: "2040398000",
      level: 150,
      uncapLevel: 4,
      plusMark: 0,
      attackOverride: 3324,
      hpOverride: 1093,
    },
    {
      slot: 1,
      position: "sub",
      summonId: "2040398000",
      level: 1,
      uncapLevel: 0,
      plusMark: 0,
      attackOverride: 399,
      hpOverride: 127,
    },
  );

  const response = calculateNormalAttackFromRequest({
    ...input,
    supportSummon: { summonId: "2040094000", nameHint: "アグニス" },
  });
  const summonModifiers = response.result.attackPower.contributions[0]?.appliedModifiers.filter(
    (modifier) => modifier.sourceType === "summon-aura" && modifier.sourceSummonId === "2040398000",
  );

  assert.deepEqual(summonModifiers?.map((modifier) => modifier.amountPercent), [40]);
  assert.equal(response.result.attackPower.totalEffectiveNormalAttackPercent, 153);
  assert.equal(response.result.baseDamage.damageBeforeRandomAndCap, 12573);
});

test("reproduces the observed 0-star Wilnas sub aura in a normal sub-summon slot", () => {
  const input = agniRequest();
  input.deckConfig.protagonist.attackOverride = 23296;
  input.deckConfig.protagonist.hpOverride = 5029;
  input.deckConfig.summons.push({
    slot: 2,
    position: "grid",
    summonId: "2040398000",
    level: 1,
    uncapLevel: 0,
    plusMark: 0,
    attackOverride: 399,
    hpOverride: 127,
  });

  const response = calculateNormalAttackFromRequest({
    ...input,
    supportSummon: { summonId: "2040094000", nameHint: "アグニス" },
  });

  assert.equal(response.result.attackPower.totalEffectiveNormalAttackPercent, 144);
  assert.equal(response.result.pursuitDamage?.effectivePursuitPercentage, 21.6);
  assert.equal(response.result.baseDamage.damageBeforeRandomAndCap, 10489);
  assert.deepEqual(
    response.result.attackPower.contributions[0]?.appliedModifiers
      .filter((modifier) => modifier.sourceType === "summon-aura" && modifier.sourceSummonId === "2040398000")
      .map((modifier) => modifier.amountPercent),
    [10],
  );
});

test("rejects support summon stats so they cannot enter deck attack or HP", () => {
  assert.throws(
    () =>
      calculateNormalAttackFromRequest({
        ...agniRequest(),
        supportSummon: { summonId: "2040094000", attackOverride: 999999 },
      }),
    /unrecognized key/i,
  );
});
