import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { inferRandomMultiplierCandidates } from "../../../../packages/calculator/damage/common/randomMultiplierInference.ts";
import { calculateCriticalBodyDamageAtMultiplier } from "../../../../packages/calculator/damage/normal/criticalBodyDamageCalculator.ts";
import { agniRequest } from "./normalAttackRequests.ts";

test("reproduces all 18 observed advantageous pursuit packets with independent rolls", () => {
  const input = agniRequest();
  input.enemy.elementCode = "4";
  input.modifiers.targetElementDamagePercent = 5;
  const response = calculateNormalAttackFromRequest(input);
  const pursuit = response.result.pursuitDamage;

  assert.ok(pursuit !== undefined);
  assert.equal(pursuit.nominalPursuitDamage, 1525.5);
  assert.equal(pursuit.damageDistribution.nominalPreparation, "none");
  assert.equal(pursuit.damageDistribution.finalRounding, "floor");

  const normalObserved = [
    1581, 1581, 1552, 1571, 1467, 1452, 1525, 1501, 1502, 1511, 1595, 1566, 1534, 1470,
  ];
  const normalMultipliers = [
    1.037, 1.037, 1.018, 1.03, 0.962, 0.952, 1, 0.984, 0.985, 0.991, 1.046, 1.027, 1.006,
    0.964,
  ];
  const normalInference = inferRandomMultiplierCandidates(pursuit.nominalPursuitDamage, normalObserved, {
    finalRounding: "floor",
  });
  assert.equal(normalInference.resolvedObservationCount, normalObserved.length);
  assert.deepEqual(
    normalInference.observations.map((observation) => observation.candidates),
    normalMultipliers.map((multiplier) => [multiplier]),
  );

  const criticalObserved = [2320, 2182, 2340, 2295];
  const criticalMultipliers = [1.014, 0.954, 1.023, 1.003];
  const criticalInference = inferRandomMultiplierCandidates(
    pursuit.nominalPursuitDamage * 1.5,
    criticalObserved,
    { finalRounding: "floor" },
  );
  assert.equal(criticalInference.resolvedObservationCount, criticalObserved.length);
  assert.deepEqual(
    criticalInference.observations.map((observation) => observation.candidates),
    criticalMultipliers.map((multiplier) => [multiplier]),
  );
});

test("article model reproduces all 18 advantageous pursuit packets", () => {
  const input = agniRequest();
  input.enemy.elementCode = "4";
  input.modifiers.targetElementDamagePercent = 5;
  const response = calculateNormalAttackFromRequest({
    ...input,
    calculationModel: "article-2026-07",
  });
  const pursuit = response.result.pursuitDamage;
  assert.ok(pursuit !== undefined);
  assert.equal(response.result.baseDamage.damageBeforeRandomAndCap, 11300);
  assert.equal(pursuit.nominalPursuitDamage, 1525.5);
  assert.equal(pursuit.damageDistribution.finalRounding, "floor");

  const observations = [
    ...[
      1581, 1581, 1552, 1571, 1467, 1452, 1525, 1501, 1502, 1511, 1595, 1566, 1534, 1470,
    ].map((damage) => ({ damage, nominalDamage: pursuit.nominalPursuitDamage })),
    ...[2320, 2182, 2340, 2295].map((damage) => ({
      damage,
      nominalDamage: pursuit.nominalPursuitDamage * 1.5,
    })),
  ];

  const resolvedCount = observations.filter(({ damage, nominalDamage }) =>
    inferRandomMultiplierCandidates(nominalDamage, [damage], { finalRounding: "floor" })
      .resolvedObservationCount === 1,
  ).length;
  assert.equal(resolvedCount, 18);
});

test("reproduces all four observed critical body hits with the two-floor model", () => {
  const input = agniRequest();
  input.enemy.elementCode = "4";
  input.modifiers.targetElementDamagePercent = 5;
  const response = calculateNormalAttackFromRequest(input);
  const critical = response.result.criticalBodyDamage;

  assert.ok(critical !== undefined);
  assert.equal(critical.status, "provisional");
  assert.equal(critical.probabilityModel, "damage-only");
  assert.equal(critical.weaponSkillCriticalRatePercent, 18);
  assert.equal(critical.criticalDamageMultiplier, 1.5);
  assert.equal(critical.nominalDamage, 16949);
  assert.equal(critical.targetElementMultiplierSource, "displayed-damage-calibration");

  const cases = [
    { randomMultiplier: 0.995, afterCriticalFloor: 16108, finalDamage: 16864 },
    { randomMultiplier: 0.972, afterCriticalFloor: 15735, finalDamage: 16474 },
    { randomMultiplier: 1.026, afterCriticalFloor: 16610, finalDamage: 17390 },
    { randomMultiplier: 1, afterCriticalFloor: 16189, finalDamage: 16949 },
  ];
  assert.deepEqual(
    cases.map(({ randomMultiplier }) => {
      const trace = calculateCriticalBodyDamageAtMultiplier(response.result.baseDamage, randomMultiplier);
      return {
        randomMultiplier: trace.randomMultiplier,
        afterCriticalFloor: trace.damageAfterCriticalFloor,
        finalDamage: trace.finalDamage,
      };
    }),
    cases,
  );
});

test("does not expose a weapon-skill critical distribution against a non-advantageous target", () => {
  const response = calculateNormalAttackFromRequest(agniRequest());

  assert.equal(response.result.criticalBodyDamage, undefined);
  assert.ok(!response.result.issues.includes("critical-probability-unresolved"));
});
