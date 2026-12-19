import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveCalculatorDeckConfig } from "../../../packages/calculator/deck/calculatorDeckResolver.js";

test("deck resolution preserves overrides, provisional effects and warnings without mutating input", () => {
  const input = {
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    protagonist: { elementCode: "1", attackOverride: 3500, hpOverride: 2000 },
    weapons: [{
      slot: 1, position: "main", weaponId: "1040201400",
      skillLevel: 10, attackOverride: 2170, hpOverride: 241,
    }],
  };
  const before = structuredClone(input);
  const { deck, issues } = resolveCalculatorDeckConfig(input);
  assert.deepEqual(input, before);
  assert.deepEqual([deck.protagonist.attack, deck.protagonist.hp], [3500, 2000]);
  assert.deepEqual([deck.weapons[0].attack, deck.weapons[0].hp], [2170, 241]);
  // Snapshot of the current model, not a verification of the game values.
  assert.deepEqual(deck.effectiveWeaponSkillEffects?.map(effect =>
    [effect.kind, effect.baseAmountPercent, effect.verificationStatus]), [
    ["normal-attack-up", 15, "下書き"],
    ["critical-rate-up", 2, "下書き"],
  ]);
  assert.deepEqual(issues.map(issue => issue.code), Array(2).fill("unverified-weapon-skill-effect"));
});
