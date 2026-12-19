import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { request } from "./normalAttackRequests.ts";

test("rejects unknown request fields and invalid enemy defense", () => {
  assert.throws(
    () => calculateNormalAttackFromRequest({ ...request(), unexpected: true }),
    /Unrecognized key/,
  );
  assert.throws(
    () => calculateNormalAttackFromRequest({ ...request(), enemy: { elementCode: "1", defense: 0 } }),
    /greater than 0/,
  );
});

test("returns incoming damage from additive defense and independent elemental reductions", () => {
  const input = request();
  input.enemy.attack = 10_000;
  input.modifiers.protagonistDefensePercent = 73;
  input.modifiers.incomingElementalDamageReductionPercents = [5, 5, 5];
  const incoming = calculateNormalAttackFromRequest(input).result.incomingDamage;
  const raw = 10_000 / 1.73 * 0.95 ** 3;
  assert.equal(incoming?.nominalDamage, Math.ceil(raw));
  assert.equal(incoming?.minimumDamage, Math.ceil(raw * 0.95));
  assert.equal(incoming?.maximumDamage, Math.ceil(raw * 1.05));
});
