import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { inferRandomMultiplierCandidates } from "../../../../packages/calculator/damage/common/randomMultiplierInference.ts";
import { agniRequest } from "./normalAttackRequests.ts";

test("accepts the former experimental article model name as a compatibility alias", () => {
  const response = calculateNormalAttackFromRequest({
    ...agniRequest(),
    calculationModel: "article-2026-07-experimental",
  });

  assert.equal(response.result.baseDamage.model, "article-2026-07");
  assert.equal(response.result.baseDamage.damageBeforeRandomAndCap, 7997);
});

test("legacy defense model records the 18 neutral support-Agni hits and unresolved fractional base", () => {
  const input = agniRequest();
  const response = calculateNormalAttackFromRequest({
    ...input,
    calculationModel: "defense-first-provisional",
    supportSummon: { summonId: "2040094000", nameHint: "アグニス" },
  });
  const bodyObserved = [
    10519, 9981, 10326, 10336, 10286, 10134, 9931, 9890, 10255,
    10103, 10042, 10205, 9981, 10225, 10610, 10631, 10235, 10499,
  ];
  const pursuitObserved = [
    2130, 2177, 2053, 2104, 2239, 2190, 2044, 2083, 2072,
    2164, 2151, 2038, 2130, 2244, 2194, 2065, 2055, 2177,
  ];
  const body = response.result.bodyDamageDistribution;
  const pursuit = response.result.pursuitDamage;

  assert.ok(pursuit !== undefined);
  assert.equal(response.result.issues.includes("rounding-order-unresolved"), true);
  assert.equal(
    bodyObserved.every((damage) => damage >= body.minimumDamage && damage <= body.maximumDamage),
    true,
  );
  assert.equal(
    pursuitObserved.every(
      (damage) =>
        damage >= pursuit.damageDistribution.minimumDamage &&
        damage <= pursuit.damageDistribution.maximumDamage,
    ),
    true,
  );

  const currentBodyInference = inferRandomMultiplierCandidates(
    response.result.baseDamage.unroundedDamageBeforeRandomAndCap,
    bodyObserved,
    { finalRounding: "floor" },
  );
  const currentPursuitInference = inferRandomMultiplierCandidates(
    pursuit.nominalPursuitDamage,
    pursuitObserved,
    { finalRounding: "floor" },
  );
  assert.equal(currentBodyInference.resolvedObservationCount, 11);
  assert.equal(currentPursuitInference.resolvedObservationCount, 17);

  // Midpoints of the base intervals that explain every observed hit with the
  // verified 0.001 random step. These are evidence, not yet the calculator formula.
  const calibratedBodyInference = inferRandomMultiplierCandidates(10144.2, bodyObserved, {
    finalRounding: "floor",
  });
  const calibratedPursuitInference = inferRandomMultiplierCandidates(2145.35, pursuitObserved, {
    finalRounding: "floor",
  });
  assert.equal(calibratedBodyInference.resolvedObservationCount, 18);
  assert.equal(calibratedPursuitInference.resolvedObservationCount, 18);
  assert.deepEqual(
    calibratedBodyInference.observations.map((observation) => observation.candidates),
    [
      1.037, 0.984, 1.018, 1.019, 1.014, 0.999, 0.979, 0.975, 1.011,
      0.996, 0.99, 1.006, 0.984, 1.008, 1.046, 1.048, 1.009, 1.035,
    ].map((multiplier) => [multiplier]),
  );
  assert.deepEqual(
    calibratedPursuitInference.observations.map((observation) => observation.candidates),
    [
      0.993, 1.015, 0.957, 0.981, 1.044, 1.021, 0.953, 0.971, 0.966,
      1.009, 1.003, 0.95, 0.993, 1.046, 1.023, 0.963, 0.958, 1.015,
    ].map((multiplier) => [multiplier]),
  );
});

test("default article model resolves all 18 support-Agni body hits", () => {
  const input = agniRequest();
  const response = calculateNormalAttackFromRequest({
    ...input,
    supportSummon: { summonId: "2040094000", nameHint: "アグニス" },
  });
  const bodyObserved = [
    10519, 9981, 10326, 10336, 10286, 10134, 9931, 9890, 10255,
    10103, 10042, 10205, 9981, 10225, 10610, 10631, 10235, 10499,
  ];
  const inference = inferRandomMultiplierCandidates(
    response.result.baseDamage.unroundedDamageBeforeRandomAndCap,
    bodyObserved,
    { finalRounding: "ceil" },
  );

  assert.equal(response.result.baseDamage.model, "article-2026-07");
  assert.equal(response.result.bodyDamageDistribution.finalRounding, "ceil");
  assert.equal(inference.resolvedObservationCount, 18);
});

test("legacy defense model retains the support-Agni +0 through +10 prediction drift", () => {
  const observations = [
    { plusMark: 0, weaponAttack: 2170, protagonistAttack: 22801, officialNormal: 10144, localNormal: 10144, officialAdvantage: 14332, localAdvantage: 14333 },
    { plusMark: 1, weaponAttack: 2175, protagonistAttack: 22809, officialNormal: 10144, localNormal: 10144, officialAdvantage: 14332, localAdvantage: 14333 },
    { plusMark: 2, weaponAttack: 2180, protagonistAttack: 22816, officialNormal: 10151, localNormal: 10152, officialAdvantage: 14343, localAdvantage: 14344 },
    { plusMark: 3, weaponAttack: 2185, protagonistAttack: 22825, officialNormal: 10155, localNormal: 10155, officialAdvantage: 14348, localAdvantage: 14349 },
    { plusMark: 4, weaponAttack: 2190, protagonistAttack: 22832, officialNormal: 10158, localNormal: 10159, officialAdvantage: 14353, localAdvantage: 14355 },
    { plusMark: 5, weaponAttack: 2195, protagonistAttack: 22840, officialNormal: 10158, localNormal: 10159, officialAdvantage: 14353, localAdvantage: 14355 },
    { plusMark: 6, weaponAttack: 2200, protagonistAttack: 22847, officialNormal: 10162, localNormal: 10163, officialAdvantage: 14358, localAdvantage: 14360 },
    { plusMark: 7, weaponAttack: 2205, protagonistAttack: 22854, officialNormal: 10166, localNormal: 10171, officialAdvantage: 14364, localAdvantage: 14371 },
    { plusMark: 8, weaponAttack: 2210, protagonistAttack: 22862, officialNormal: 10169, localNormal: 10174, officialAdvantage: 14369, localAdvantage: 14376 },
    { plusMark: 9, weaponAttack: 2215, protagonistAttack: 22869, officialNormal: 10169, localNormal: 10174, officialAdvantage: 14369, localAdvantage: 14376 },
    { plusMark: 10, weaponAttack: 2220, protagonistAttack: 22878, officialNormal: 10173, localNormal: 10178, officialAdvantage: 14374, localAdvantage: 14381 },
  ];
  const differences: Array<[number, number]> = [];

  for (const observation of observations) {
    const input = agniRequest();
    input.deckConfig.protagonist.attackOverride = observation.protagonistAttack;
    input.deckConfig.weapons[0].plusMark = observation.plusMark;
    input.deckConfig.weapons[0].attackOverride = observation.weaponAttack;
    const supportSummon = { summonId: "2040094000", nameHint: "アグニス" };
    const normal = calculateNormalAttackFromRequest({
      ...input,
      calculationModel: "defense-first-provisional",
      supportSummon,
    });
    const advantageInput = structuredClone(input);
    advantageInput.enemy.elementCode = "4";
    advantageInput.modifiers.targetElementDamagePercent = 5;
    const advantage = calculateNormalAttackFromRequest({
      ...advantageInput,
      calculationModel: "defense-first-provisional",
      supportSummon,
    });

    assert.equal(normal.result.baseDamage.damageBeforeRandomAndCap, observation.localNormal);
    assert.equal(advantage.result.baseDamage.damageBeforeRandomAndCap, observation.localAdvantage);
    differences.push([
      normal.result.baseDamage.damageBeforeRandomAndCap - observation.officialNormal,
      advantage.result.baseDamage.damageBeforeRandomAndCap - observation.officialAdvantage,
    ]);
  }
  assert.deepEqual(differences, [
    [0, 1], [0, 1], [1, 1], [0, 1], [1, 2],
    [1, 2], [1, 2], [5, 7], [5, 7], [5, 7], [5, 7],
  ]);
});

test("article model reproduces all support-Agni +0 through +10 normal and advantageous displays", () => {
  const observations = [
    { plusMark: 0, weaponAttack: 2170, protagonistAttack: 22801, normal: 10144, advantage: 14332 },
    { plusMark: 1, weaponAttack: 2175, protagonistAttack: 22809, normal: 10144, advantage: 14332 },
    { plusMark: 2, weaponAttack: 2180, protagonistAttack: 22816, normal: 10151, advantage: 14343 },
    { plusMark: 3, weaponAttack: 2185, protagonistAttack: 22825, normal: 10155, advantage: 14348 },
    { plusMark: 4, weaponAttack: 2190, protagonistAttack: 22832, normal: 10158, advantage: 14353 },
    { plusMark: 5, weaponAttack: 2195, protagonistAttack: 22840, normal: 10158, advantage: 14353 },
    { plusMark: 6, weaponAttack: 2200, protagonistAttack: 22847, normal: 10162, advantage: 14358 },
    { plusMark: 7, weaponAttack: 2205, protagonistAttack: 22854, normal: 10166, advantage: 14364 },
    { plusMark: 8, weaponAttack: 2210, protagonistAttack: 22862, normal: 10169, advantage: 14369 },
    { plusMark: 9, weaponAttack: 2215, protagonistAttack: 22869, normal: 10169, advantage: 14369 },
    { plusMark: 10, weaponAttack: 2220, protagonistAttack: 22878, normal: 10173, advantage: 14374 },
  ];

  for (const observation of observations) {
    const input = agniRequest();
    input.deckConfig.protagonist.attackOverride = observation.protagonistAttack;
    input.deckConfig.weapons[0].plusMark = observation.plusMark;
    input.deckConfig.weapons[0].attackOverride = observation.weaponAttack;
    const supportSummon = { summonId: "2040094000", nameHint: "アグニス" };
    const normal = calculateNormalAttackFromRequest({
      ...input,
      calculationModel: "article-2026-07",
      supportSummon,
    });
    const advantageInput = structuredClone(input);
    advantageInput.enemy.elementCode = "4";
    advantageInput.modifiers.targetElementDamagePercent = 5;
    const advantage = calculateNormalAttackFromRequest({
      ...advantageInput,
      calculationModel: "article-2026-07",
      supportSummon,
    });

    assert.equal(normal.result.baseDamage.damageBeforeRandomAndCap, observation.normal, `normal +${observation.plusMark}`);
    assert.equal(
      advantage.result.baseDamage.damageBeforeRandomAndCap,
      observation.advantage,
      `advantage +${observation.plusMark}`,
    );
  }
});

test("legacy defense model reproduces all eight observed Agni battle body hits", () => {
  const response = calculateNormalAttackFromRequest({
    ...agniRequest(),
    calculationModel: "defense-first-provisional",
  });
  const observedBodyDamage = [7725, 7685, 7629, 8229, 7693, 7901, 7685, 8245];
  const expectedMultipliers = [0.966, 0.961, 0.954, 1.029, 0.962, 0.988, 0.961, 1.031];
  const baseDamage = response.result.baseDamage;

  assert.equal(baseDamage.damageBeforeRandomAndCap, 7997);
  assert.equal(baseDamage.unroundedDamageBeforeRandomAndCap, 7997.7612);
  assert.equal(response.result.bodyDamageDistribution.finalRounding, "floor");
  assert.equal(response.result.bodyDamageDistribution.minimumDamage, 7597);
  assert.equal(response.result.bodyDamageDistribution.maximumDamage, 8397);

  const inference = inferRandomMultiplierCandidates(
    baseDamage.unroundedDamageBeforeRandomAndCap,
    observedBodyDamage,
    { finalRounding: "floor" },
  );
  assert.equal(inference.resolvedObservationCount, observedBodyDamage.length);
  assert.deepEqual(
    inference.observations.map((observation) => observation.candidates),
    expectedMultipliers.map((multiplier) => [multiplier]),
  );
});

test("article model reproduces all eight observed Agni body hits with final ceil", () => {
  const input = agniRequest();
  const response = calculateNormalAttackFromRequest({
    ...input,
    calculationModel: "article-2026-07",
  });
  const observedBodyDamage = [7725, 7685, 7629, 8229, 7693, 7901, 7685, 8245];
  const expectedMultipliers = [0.966, 0.961, 0.954, 1.029, 0.962, 0.988, 0.961, 1.031];
  const baseDamage = response.result.baseDamage;

  assert.equal(baseDamage.model, "article-2026-07");
  assert.equal(baseDamage.damageBeforeRandomAndCap, 7997);
  assert.equal(baseDamage.articleTrace?.precisionStep, 2281);
  assert.equal(baseDamage.articleTrace?.shipStep, 2510);
  assert.equal(baseDamage.articleTrace?.furnaceStep, 2761);
  assert.equal(baseDamage.articleTrace?.postCapDamagePercent, 6.6);
  assert.equal(response.result.bodyDamageDistribution.finalRounding, "ceil");

  const inference = inferRandomMultiplierCandidates(
    baseDamage.unroundedDamageBeforeRandomAndCap,
    observedBodyDamage,
    { finalRounding: "ceil" },
  );
  assert.equal(inference.resolvedObservationCount, observedBodyDamage.length);
  assert.deepEqual(
    inference.observations.map((observation) => observation.candidates),
    expectedMultipliers.map((multiplier) => [multiplier]),
  );
});

test("legacy defense model reproduces 11,300 with its calibrated additive stage", () => {
  const input = agniRequest();
  input.enemy.elementCode = "4";
  input.modifiers.targetElementDamagePercent = 5;

  const response = calculateNormalAttackFromRequest({
    ...input,
    calculationModel: "defense-first-provisional",
  });
  const targetElementStage = response.result.baseDamage.stages.find(
    (stage) => stage.stage === "target-element-damage",
  );

  assert.equal(targetElementStage?.totalPercent, 5);
  assert.equal(targetElementStage?.additiveBasePercent, 6.6);
  assert.equal(targetElementStage?.multiplier, 1.046904);
  assert.equal(response.result.baseDamage.unroundedDamageBeforeRandomAndCap, 11300.471475);
  assert.equal(response.result.baseDamage.damageBeforeRandomAndCap, 11300);
});
