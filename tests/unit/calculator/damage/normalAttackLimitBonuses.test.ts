import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { inferRandomMultiplierCandidates } from "../../../../packages/calculator/damage/common/randomMultiplierInference.ts";
import { calculateWeaponSkillCriticalProfile } from "../../../../packages/calculator/damage/normal/criticalBodyDamageCalculator.ts";
import { calculateDamageAttenuation } from "../../../../packages/calculator/damage/common/damageAttenuationCalculator.ts";
import { request, agniRequest, fireAttackLimitBonusRequest } from "./normalAttackRequests.ts";

test("connects Armor Break ability-damage LB as additive percentage points", () => {
  const baselineRequest = request();
  const baseline = calculateNormalAttackFromRequest({
    ...baselineRequest,
    modifiers: { ...baselineRequest.modifiers, abilityDamagePercent: 34, abilityDamageLimitBonusPercent: 0 },
    random: { minimum: 1, maximum: 1, step: 1 },
  }).result.abilityDamage!;
  const lbRequest = request();
  const withLimitBonuses = calculateNormalAttackFromRequest({
    ...lbRequest,
    modifiers: { ...lbRequest.modifiers, abilityDamagePercent: 34, abilityDamageLimitBonusPercent: 10 },
    random: { minimum: 1, maximum: 1, step: 1 },
  }).result.abilityDamage!;

  assert.equal(baseline.effectiveMultiplier, 1.34);
  assert.equal(withLimitBonuses.effectiveMultiplier, 1.44);
  assert.equal(withLimitBonuses.limitBonusPercent, 10);
  assert.ok(withLimitBonuses.damageDistribution.minimumDamage > baseline.damageDistribution.minimumDamage);
});

test("connects ability-damage cap LB to Armor Break attenuation thresholds", () => {
  const baselineRequest = request();
  const baseline = calculateNormalAttackFromRequest({
    ...baselineRequest,
    modifiers: { ...baselineRequest.modifiers, abilityDamageCapPercent: 0, abilityDamageCapLimitBonusPercent: 0 },
    random: { minimum: 1, maximum: 1, step: 1 },
  }).result.abilityDamage!;
  const lbRequest = request();
  const withLimitBonuses = calculateNormalAttackFromRequest({
    ...lbRequest,
    modifiers: { ...lbRequest.modifiers, abilityDamageCapPercent: 0, abilityDamageCapLimitBonusPercent: 15 },
    random: { minimum: 1, maximum: 1, step: 1 },
  }).result.abilityDamage!;

  assert.equal(withLimitBonuses.damageCapUpPercent, baseline.damageCapUpPercent + 15);
  assert.equal(withLimitBonuses.limitBonusDamageCapUpPercent, 15);
});

test("adds only the protagonist's matching elemental attack LB to the elemental frame", () => {
  const baselineRequest = agniRequest();
  const fireRequest = structuredClone(baselineRequest);
  fireRequest.deckConfig.protagonist.fireAttackLimitBonusLevel = 3;
  const baseline = calculateNormalAttackFromRequest(baselineRequest);
  const fire = calculateNormalAttackFromRequest(fireRequest);
  const baselineStage = baseline.result.baseDamage.stages.find((stage) => stage.stage === "elemental-attack");
  const fireStage = fire.result.baseDamage.stages.find((stage) => stage.stage === "elemental-attack");
  assert.equal(fireStage?.totalPercent, (baselineStage?.totalPercent ?? 0) + 5);
  assert.equal(
    fireStage?.contributions.some(
      (contribution) => "sourceId" in contribution && contribution.sourceId === "fire-attack-limit-bonus",
    ),
    true,
  );

  const waterBaselineRequest = agniRequest();
  waterBaselineRequest.deckConfig.protagonist.elementCode = "2";
  waterBaselineRequest.deckConfig.weapons = [{
    slot: 1, position: "main", weaponId: "1040101500", level: 150, skillLevel: 15,
    plusMark: 0, attackOverride: 2520, hpOverride: 255,
  }];
  waterBaselineRequest.deckConfig.summons = [];
  const waterRequest = structuredClone(waterBaselineRequest);
  waterRequest.deckConfig.protagonist.fireAttackLimitBonusLevel = 3;
  waterRequest.deckConfig.protagonist.waterAttackLimitBonusLevel = 3;
  const waterBaseline = calculateNormalAttackFromRequest(waterBaselineRequest);
  const water = calculateNormalAttackFromRequest(waterRequest);
  const waterBaselineStage = waterBaseline.result.baseDamage.stages.find((stage) => stage.stage === "elemental-attack");
  const waterStage = water.result.baseDamage.stages.find((stage) => stage.stage === "elemental-attack");
  assert.equal(
    waterStage?.totalPercent,
    (waterBaselineStage?.totalPercent ?? 0) + 5,
  );
  assert.equal(
    waterStage?.contributions.some(
      (contribution) => "sourceId" in contribution && contribution.sourceId === "water-attack-limit-bonus",
    ),
    true,
  );
  assert.equal(
    waterStage?.contributions.some(
      (contribution) => "sourceId" in contribution && contribution.sourceId === "fire-attack-limit-bonus",
    ),
    false,
  );
});

test("reproduces all observed fire attack LB game-calculator estimates", () => {
  const expected = [
    { normal: 2763, advantage: 3903 },
    { normal: 2782, advantage: 3924 },
    { normal: 2821, advantage: 3964 },
    { normal: 2859, advantage: 4004 },
  ];
  for (let level = 0; level <= 3; level++) {
    const request = fireAttackLimitBonusRequest(level);
    const normal = calculateNormalAttackFromRequest(request);
    const advantageRequest = structuredClone(request);
    advantageRequest.enemy.elementCode = "4";
    advantageRequest.modifiers.targetElementDamagePercent = 5;
    const advantage = calculateNormalAttackFromRequest(advantageRequest);
    assert.equal(normal.result.attackPower.baseAttack, 14967);
    assert.equal(normal.result.baseDamage.damageBeforeRandomAndCap, expected[level].normal);
    assert.equal(advantage.result.baseDamage.damageBeforeRandomAndCap, expected[level].advantage);
  }
});

test("reproduces the observed independent protagonist critical LB proc at one percent", () => {
  const input = fireAttackLimitBonusRequest(0);
  input.deckConfig.protagonist.criticalRateLimitBonusLevel = 1;
  input.enemy.elementCode = "4";
  input.modifiers.targetElementDamagePercent = 5;
  const result = calculateNormalAttackFromRequest(input).result;
  const critical = result.protagonistLimitBonusCritical;

  assert.ok(critical !== undefined);
  assert.equal(result.criticalBodyDamage, undefined);
  assert.equal(critical.probabilityModel, "independent-per-limit-bonus");
  assert.equal(critical.damageMultiplier, 1.01);
  assert.equal(critical.nominalDamage, 3942);
  assert.deepEqual(critical.sources, [{
    sourceId: "critical-limit-bonus",
    sourceName: "クリティカル確率 LB",
    level: 1,
    triggerRatePercent: 1,
    damageBonusPercent: 1,
    verificationStatus: "検証済み",
  }]);

  const trace = result.baseDamage.articleTrace!;
  const inference = inferRandomMultiplierCandidates(trace.prePostCapDamage, [3919, 3840, 4037], {
    finalRounding: "ceil",
    damageTransform: {
      id: "observed-protagonist-critical-lb-star1",
      apply: (damage) => calculateDamageAttenuation(
        damage * critical.damageMultiplier,
        result.bodyDamageAttenuation.profile,
        { damageCapUpPercent: result.bodyDamageAttenuation.damageCapUpPercent },
      ).damage * (1 + trace.postCapDamagePercent / 100),
    },
  });
  assert.deepEqual(
    inference.observations.map((observation) => observation.candidates),
    [[0.994], [0.974], [1.024]],
  );
});

test("reproduces all observed protagonist critical LB procs at five percent", () => {
  const input = fireAttackLimitBonusRequest(0);
  input.deckConfig.protagonist.criticalRateLimitBonusLevel = 3;
  input.enemy.elementCode = "4";
  input.modifiers.targetElementDamagePercent = 5;
  const result = calculateNormalAttackFromRequest(input).result;
  const critical = result.protagonistLimitBonusCritical;

  assert.ok(critical !== undefined);
  assert.equal(critical.damageMultiplier, 1.05);
  assert.equal(critical.nominalDamage, 4098);
  assert.equal(critical.sources[0]?.verificationStatus, "検証済み");

  const observedCriticalHits = [
    4119, 3984, 4271, 4000, 4111, 4090, 4197, 4172, 4258,
    3918, 4029, 4254, 4135, 4160, 4250, 4090, 4246,
  ];
  const trace = result.baseDamage.articleTrace!;
  const inference = inferRandomMultiplierCandidates(trace.prePostCapDamage, observedCriticalHits, {
    finalRounding: "ceil",
    damageTransform: {
      id: "observed-protagonist-critical-lb-star3",
      apply: (damage) => calculateDamageAttenuation(
        damage * critical.damageMultiplier,
        result.bodyDamageAttenuation.profile,
        { damageCapUpPercent: result.bodyDamageAttenuation.damageCapUpPercent },
      ).damage * (1 + trace.postCapDamagePercent / 100),
    },
  });
  assert.deepEqual(
    inference.observations.map((observation) => observation.candidates),
    [[1.005], [0.972], [1.042], [0.976], [1.003], [0.998], [1.024], [1.018], [1.039],
      [0.956], [0.983], [1.038], [1.009], [1.015], [1.037], [0.998], [1.036]],
  );
});

test("reproduces the observed simultaneous procs from two five-percent critical LBs", () => {
  const input = fireAttackLimitBonusRequest(0);
  input.deckConfig.protagonist.criticalRateLimitBonusLevel = 3;
  input.deckConfig.protagonist.criticalRateLimitBonus2Level = 3;
  input.enemy.elementCode = "4";
  input.modifiers.targetElementDamagePercent = 5;
  const result = calculateNormalAttackFromRequest(input).result;
  const critical = result.protagonistLimitBonusCritical;

  assert.ok(critical !== undefined);
  assert.equal(critical.damageMultiplier, 1.1);
  assert.deepEqual(critical.sources.map((source) => source.verificationStatus), ["検証済み", "検証済み"]);

  const observedDoubleProcHits = [4122, 4341, 4126];
  const trace = result.baseDamage.articleTrace!;
  const candidatesAt = (damageBonusPercent: number) => inferRandomMultiplierCandidates(
    trace.prePostCapDamage,
    observedDoubleProcHits,
    {
      finalRounding: "ceil",
      damageTransform: {
        id: `observed-protagonist-critical-lb:${damageBonusPercent}`,
        apply: (damage) => calculateDamageAttenuation(
          damage * (1 + damageBonusPercent / 100),
          result.bodyDamageAttenuation.profile,
          { damageCapUpPercent: result.bodyDamageAttenuation.damageCapUpPercent },
        ).damage * (1 + trace.postCapDamagePercent / 100),
      },
    },
  ).observations.map((observation) => observation.candidates);

  assert.deepEqual(candidatesAt(10), [[0.96], [1.011], [0.961]]);
  assert.deepEqual(candidatesAt(5), [[], [], []]);
});

test("distinguishes additive double procs from multiplicative critical LB damage", () => {
  const input = fireAttackLimitBonusRequest(0);
  input.deckConfig.protagonist.criticalRateLimitBonusLevel = 3;
  input.deckConfig.protagonist.criticalRateLimitBonus2Level = 3;
  input.deckConfig.protagonist.criticalRateLimitBonus3Level = 3;
  input.enemy.elementCode = "4";
  input.modifiers.targetElementDamagePercent = 5;
  const result = calculateNormalAttackFromRequest(input).result;
  const critical = result.protagonistLimitBonusCritical;

  assert.ok(critical !== undefined);
  assert.equal(critical.damageMultiplier, 1.15);
  assert.deepEqual(critical.sources.map((source) => source.verificationStatus), ["検証済み", "検証済み", "検証済み"]);

  const observedDoubleProcHits = [4251, 4152];
  const trace = result.baseDamage.articleTrace!;
  const candidatesAt = (damageBonusPercent: number) => inferRandomMultiplierCandidates(
    trace.prePostCapDamage,
    observedDoubleProcHits,
    {
      finalRounding: "ceil",
      damageTransform: {
        id: `observed-protagonist-critical-lb-three-source:${damageBonusPercent}`,
        apply: (damage) => calculateDamageAttenuation(
          damage * (1 + damageBonusPercent / 100),
          result.bodyDamageAttenuation.profile,
          { damageCapUpPercent: result.bodyDamageAttenuation.damageCapUpPercent },
        ).damage * (1 + trace.postCapDamagePercent / 100),
      },
    },
  ).observations.map((observation) => observation.candidates);

  assert.deepEqual(candidatesAt(10), [[0.99], [0.967]]);
  assert.deepEqual(candidatesAt(10.25), [[], []]);
});

test("reproduces every observed standalone critical LB III proc at five percent", () => {
  const input = fireAttackLimitBonusRequest(0);
  input.deckConfig.protagonist.criticalRateLimitBonus3Level = 3;
  input.enemy.elementCode = "4";
  input.modifiers.targetElementDamagePercent = 5;
  const result = calculateNormalAttackFromRequest(input).result;
  const critical = result.protagonistLimitBonusCritical;

  assert.ok(critical !== undefined);
  assert.equal(critical.damageMultiplier, 1.05);
  assert.equal(critical.sources[0]?.sourceId, "critical-limit-bonus-3");
  assert.equal(critical.sources[0]?.verificationStatus, "検証済み");

  const observedCriticalHits = [
    3947, 4000, 4082, 4246, 4041, 4246, 4144, 4062,
    4172, 4008, 4152, 4205, 3926, 3963, 3971,
  ];
  const trace = result.baseDamage.articleTrace!;
  const inference = inferRandomMultiplierCandidates(trace.prePostCapDamage, observedCriticalHits, {
    finalRounding: "ceil",
    damageTransform: {
      id: "observed-protagonist-critical-lb-3-star3",
      apply: (damage) => calculateDamageAttenuation(
        damage * critical.damageMultiplier,
        result.bodyDamageAttenuation.profile,
        { damageCapUpPercent: result.bodyDamageAttenuation.damageCapUpPercent },
      ).damage * (1 + trace.postCapDamagePercent / 100),
    },
  });
  assert.deepEqual(
    inference.observations.map((observation) => observation.candidates),
    [[0.963], [0.976], [0.996], [1.036], [0.986], [1.036], [1.011], [0.991],
      [1.018], [0.978], [1.013], [1.026], [0.958], [0.967], [0.969]],
  );
});

test("adds critical LB damage to an overcritical weapon-skill proc", () => {
  const profile = calculateWeaponSkillCriticalProfile(132.5);
  assert.deepEqual(profile, {
    effectiveRatePercent: 100,
    overcriticalRatePercent: 32.5,
    overcriticalDamageDisplayPercent: 16.25,
    criticalDamageBonusPercent: 58.125,
    criticalDamageMultiplier: 1.58125,
  });

  // The weapon-only nominal is inferred from the 451 ordinary body hits in
  // the same battle. All 14 hits from the seven LB III proc actions resolve
  // when +5 percentage points are added to the weapon critical bonus.
  const weaponOnlyNominalDamage = 151_893.451;
  const additiveMultiplier = (profile.criticalDamageMultiplier + 0.05)
    / profile.criticalDamageMultiplier;
  const observedCombinedHits = [
    151526, 158107, 151526, 149175, 154033, 163905, 153406,
    158421, 152309, 164062, 150899, 152623, 162495, 154660,
  ];
  const additive = inferRandomMultiplierCandidates(
    weaponOnlyNominalDamage * additiveMultiplier,
    observedCombinedHits,
    { finalRounding: "ceil" },
  );
  const multiplicative = inferRandomMultiplierCandidates(
    weaponOnlyNominalDamage * 1.05,
    observedCombinedHits,
    { finalRounding: "ceil" },
  );

  assert.equal(additive.resolvedObservationCount, observedCombinedHits.length);
  assert.equal(multiplicative.resolvedObservationCount, 0);

  assert.deepEqual(calculateWeaponSkillCriticalProfile(500), {
    effectiveRatePercent: 100,
    overcriticalRatePercent: 400,
    overcriticalDamageDisplayPercent: 100,
    criticalDamageBonusPercent: 100,
    criticalDamageMultiplier: 2,
  });
});

test("adds critical LB damage to a sub-100-percent weapon-skill proc", () => {
  const profile = calculateWeaponSkillCriticalProfile(82.15);
  assert.deepEqual(profile, {
    effectiveRatePercent: 82.15,
    overcriticalRatePercent: 0,
    overcriticalDamageDisplayPercent: 0,
    criticalDamageBonusPercent: 50,
    criticalDamageMultiplier: 1.5,
  });

  // Ten actions (15 hits) are outside both the weapon-only 1.5x band and
  // the multiplicative 1.575x band, while every hit resolves at additive 1.55x.
  const baseNominalDamage = 40_809.27556628592;
  const observedCombinedHits = [
    60155, 61104, 61610, 64014, 61737, 63381, 63318, 63951,
    61927, 64710, 61484, 63128, 64077, 63318, 62496,
  ];
  const resolvedCountAt = (multiplier: number) => inferRandomMultiplierCandidates(
    baseNominalDamage * multiplier,
    observedCombinedHits,
    { finalRounding: "ceil" },
  ).resolvedObservationCount;

  assert.equal(resolvedCountAt(1.5), 0);
  assert.equal(resolvedCountAt(1.55), observedCombinedHits.length);
  assert.equal(resolvedCountAt(1.575), 0);
});

test("separates weapon-skill and critical LB procs in one sub-100-percent battle", () => {
  const profile = calculateWeaponSkillCriticalProfile(47.7);
  assert.equal(profile.effectiveRatePercent, 47.7);
  assert.equal(profile.criticalDamageMultiplier, 1.5);

  const baseNominalDamage = 21_884.614384615386;
  const observedLimitBonusOnlyHits = [22956, 23393, 23738, 23692, 22704];
  const observedCombinedHits = [34464, 33888, 33175, 32700, 35482, 32497, 33379, 32226];
  const resolvedCountAt = (multiplier: number, observations: number[]) => inferRandomMultiplierCandidates(
    baseNominalDamage * multiplier,
    observations,
    { finalRounding: "ceil" },
  ).resolvedObservationCount;

  assert.equal(resolvedCountAt(1.05, observedLimitBonusOnlyHits), observedLimitBonusOnlyHits.length);
  assert.equal(resolvedCountAt(1, observedLimitBonusOnlyHits), 0);
  assert.equal(resolvedCountAt(1.55, observedCombinedHits), observedCombinedHits.length);
  assert.equal(resolvedCountAt(1.5, observedCombinedHits), 0);
  assert.equal(resolvedCountAt(1.575, observedCombinedHits), 0);
});

test("keeps the three protagonist critical LB items as independent rolls with per-stage verification", () => {
  const input = fireAttackLimitBonusRequest(0);
  Object.assign(input.deckConfig.protagonist, {
    criticalRateLimitBonusLevel: 3,
    criticalRateLimitBonus2Level: 3,
    criticalRateLimitBonus3Level: 3,
  });
  input.enemy.elementCode = "4";
  input.modifiers.targetElementDamagePercent = 5;
  const critical = calculateNormalAttackFromRequest(input).result.protagonistLimitBonusCritical;

  assert.ok(critical !== undefined);
  assert.equal(critical.sources.length, 3);
  assert.deepEqual(critical.sources.map((source) => source.triggerRatePercent), [5, 5, 5]);
  assert.deepEqual(critical.sources.map((source) => source.damageBonusPercent), [5, 5, 5]);
  assert.deepEqual(critical.sources.map((source) => source.verificationStatus), ["検証済み", "検証済み", "検証済み"]);
  assert.equal(critical.damageMultiplier, 1.15);
});

test("reproduces every observed neutral hit with fire attack LB at zero, five, and fifteen percent", () => {
  const observations = [
    { levels: [0, 0, 0], hits: [
      2743, 2672, 2713, 2752, 2768, 2879, 2658, 2724, 2743, 2666,
      2633, 2754, 2801, 2870, 2868, 2705, 2721, 2859, 2732, 2674,
    ] },
    { levels: [3, 0, 0], hits: [
      2731, 2991, 2988, 2839, 2794, 2825, 2985, 2916, 2879, 2748, 2951,
      2731, 2939, 2819, 2822, 2868, 2942, 2802, 2822, 2859, 2931, 2739,
    ] },
    { levels: [3, 3, 3], hits: [
      3132, 2988, 3007, 3016, 3065, 3059, 3025, 2943,
      3159, 3184, 3141, 3202, 2955, 3068, 2955, 3107,
    ] },
  ];
  for (const { levels, hits } of observations) {
    const result = calculateNormalAttackFromRequest(fireAttackLimitBonusRequest(...levels)).result;
    const trace = result.baseDamage.articleTrace!;
    const inference = inferRandomMultiplierCandidates(trace.prePostCapDamage, hits, {
      finalRounding: "ceil",
      damageTransform: {
        id: "observed-fire-lb-normal-attack",
        apply: (damage) => calculateDamageAttenuation(
          damage,
          result.bodyDamageAttenuation.profile,
          { damageCapUpPercent: result.bodyDamageAttenuation.damageCapUpPercent },
        ).damage * (1 + trace.postCapDamagePercent / 100),
      },
    });
    assert.equal(inference.resolvedObservationCount, hits.length);
    assert.deepEqual(inference.unresolvedObservationIndexes, []);
  }
});

test("adds fire attack LB II and III in the same elemental frame", () => {
  const expected = [
    { levels: [3, 0, 0], normal: 2859, advantage: 4004 },
    { levels: [3, 3, 0], normal: 2956, advantage: 4106 },
    { levels: [3, 3, 3], normal: 3052, advantage: 4207 },
  ];
  for (const observation of expected) {
    const [level, level2, level3] = observation.levels;
    const request = fireAttackLimitBonusRequest(level, level2, level3);
    const normal = calculateNormalAttackFromRequest(request);
    const advantageRequest = structuredClone(request);
    advantageRequest.enemy.elementCode = "4";
    advantageRequest.modifiers.targetElementDamagePercent = 5;
    const advantage = calculateNormalAttackFromRequest(advantageRequest);
    assert.equal(normal.result.baseDamage.damageBeforeRandomAndCap, observation.normal);
    assert.equal(advantage.result.baseDamage.damageBeforeRandomAndCap, observation.advantage);
  }
});

test("reproduces the observed proficiency-1 attack LB display and battle damage", () => {
  const request = fireAttackLimitBonusRequest(0);
  Object.assign(request.deckConfig.protagonist, {
    proficiency1AttackLimitBonusLevel: 3,
    proficiency1AttackLimitBonus2Level: 3,
    proficiency1AttackLimitBonus3Level: 3,
    proficiencyBothAttackLimitBonusLevel: 3,
    proficiencyBothAttackLimitBonus2Level: 3,
  });
  const normal = calculateNormalAttackFromRequest(request);
  const advantageRequest = structuredClone(request);
  advantageRequest.enemy.elementCode = "4";
  advantageRequest.modifiers.targetElementDamagePercent = 5;
  const advantage = calculateNormalAttackFromRequest(advantageRequest);

  assert.equal(normal.result.attackPower.baseAttack, 14989);
  assert.equal(normal.result.baseDamage.damageBeforeRandomAndCap, 2766);
  assert.equal(advantage.result.baseDamage.damageBeforeRandomAndCap, 3908);

  const hits = [2644, 2774, 2661, 2691, 2871, 2713, 2644, 2829, 2738, 2818, 2766, 2874, 2893, 2710, 2727, 2799, 2708, 2708];
  const trace = normal.result.baseDamage.articleTrace!;
  const inference = inferRandomMultiplierCandidates(trace.prePostCapDamage, hits, {
    finalRounding: "ceil",
    damageTransform: {
      id: "observed-proficiency1-lb-normal-attack",
      apply: (damage) => calculateDamageAttenuation(
        damage,
        normal.result.bodyDamageAttenuation.profile,
        { damageCapUpPercent: normal.result.bodyDamageAttenuation.damageCapUpPercent },
      ).damage * (1 + trace.postCapDamagePercent / 100),
    },
  });
  assert.equal(inference.resolvedObservationCount, hits.length);
  assert.deepEqual(inference.unresolvedObservationIndexes, []);
});

test("reproduces the observed inactive proficiency-2 and shared LB stages on a first-kind weapon", () => {
  const request = fireAttackLimitBonusRequest(0);
  Object.assign(request.deckConfig.protagonist, {
    proficiency2AttackLimitBonusLevel: 3,
    proficiency2AttackLimitBonus2Level: 3,
    proficiency2AttackLimitBonus3Level: 3,
    proficiencyBothAttackLimitBonusLevel: 3,
    proficiencyBothAttackLimitBonus2Level: 3,
  });
  const normal = calculateNormalAttackFromRequest(request);
  const advantageRequest = structuredClone(request);
  advantageRequest.enemy.elementCode = "4";
  advantageRequest.modifiers.targetElementDamagePercent = 5;
  const advantage = calculateNormalAttackFromRequest(advantageRequest);

  assert.equal(normal.result.attackPower.baseAttack, 14975);
  assert.equal(normal.result.baseDamage.damageBeforeRandomAndCap, 2764);
  assert.equal(advantage.result.baseDamage.damageBeforeRandomAndCap, 3905);

  const hits = [2645, 2676, 2734, 2784, 2864, 2701, 2825, 2720, 2684, 2806, 2797, 2839, 2847, 2712, 2839, 2676, 2759, 2900, 2836, 2839, 2712, 2869, 2737, 2866, 2844, 2842];
  const trace = normal.result.baseDamage.articleTrace!;
  const inference = inferRandomMultiplierCandidates(trace.prePostCapDamage, hits, {
    finalRounding: "ceil",
    damageTransform: {
      id: "observed-proficiency2-lb-normal-attack",
      apply: (damage) => calculateDamageAttenuation(
        damage,
        normal.result.bodyDamageAttenuation.profile,
        { damageCapUpPercent: normal.result.bodyDamageAttenuation.damageCapUpPercent },
      ).damage * (1 + trace.postCapDamagePercent / 100),
    },
  });
  assert.equal(inference.resolvedObservationCount, hits.length);
  assert.deepEqual(inference.unresolvedObservationIndexes, []);
});
