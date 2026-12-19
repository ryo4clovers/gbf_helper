import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { request } from "./normalAttackRequests.ts";

test("HTTP/MCP request retains explicit damage taken amplification and rejects invalid percentages", () => {
  const result = calculateNormalAttackFromRequest({ ...request(), battleEffects: { enemyDamageTakenAmplificationPercent: 20 } }).result;
  assert.equal(result.bodyDamageAttenuation.enemyDamageTakenAmplificationPercent, 20);
  assert.equal(result.pursuitDamage!.stages!.enemyDamageTakenAmplificationPercent, 20);
  for (const amount of [-1, NaN, Infinity, 1_001]) {
    assert.throws(() => calculateNormalAttackFromRequest({ ...request(), battleEffects: { enemyDamageTakenAmplificationPercent: amount } }));
  }
});
