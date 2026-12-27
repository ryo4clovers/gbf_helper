import { test } from "node:test";
import assert from "node:assert/strict";
import { loadIncrementalWeaponCatalog } from "../../../../packages/calculator/weapon/weaponCatalog.ts";

function selectSkillLevelAmounts(
  effects: Array<{ skillLevel?: number; amountPercent?: number }>,
  expected: readonly (readonly [number, number])[],
) {
  return expected.map(([skillLevel]) => {
    const effect = effects.find((candidate) => candidate.skillLevel === skillLevel);
    return [skillLevel, effect?.amountPercent];
  });
}

function assertContiguousSkillLevels(
  effects: Array<{ skillLevel?: number }>,
  maximumSkillLevel: number,
  message: string,
) {
  assert.deepEqual(
    [...new Set(effects.map((effect) => effect.skillLevel))].sort((left, right) => (left ?? 0) - (right ?? 0)),
    Array.from({ length: maximumSkillLevel }, (_, index) => index + 1),
    message,
  );
}

test("checks shared rate tables and contiguous skill level curves", () => {
  const catalog = loadIncrementalWeaponCatalog();

  const sharedRateTableCases = [
    ["75", "critical-rate-up", "normal", [[10, 2], [15, 3], [20, 4]]],
    ["293", "critical-rate-up", "magna", [[10, 8], [15, 10], [20, 11]]],
    ["46", "double-attack-rate-up", "normal", [[10, 2.2], [15, 3.5]]],
    ["632", "double-attack-rate-up", "normal", [[10, 2.5], [15, 3.5]]],
    ["632", "triple-attack-rate-up", "normal", [[10, 2.5], [15, 3.5]]],
    ["867", "triple-attack-rate-up", "normal", [[10, 1.35], [15, 2]]],
    ["1507", "triple-attack-rate-up", "normal", [[10, 2.15], [15, 2.9], [20, 3.65]]],
    ["931", "triple-attack-rate-up", "magna", [[10, 1.35], [15, 2]]],
    ["2915", "triple-attack-rate-up", "normal", [[10, 3.45], [15, 4.2], [20, 4.95], [25, 5.7]]],
    ["2915", "normal-attack-up", "normal", [[1, 6], [10, 15], [15, 18], [20, 20], [25, 22]]],
    ["1031", "double-attack-rate-up", "normal", [[10, 7], [15, 9]]],
  ] as const;
  for (const [skillId, kind, boostGroup, expected] of sharedRateTableCases) {
    const effects = catalog.skills.get(skillId)?.effects.filter((effect) => effect.kind === kind) ?? [];
    assert.deepEqual(
      selectSkillLevelAmounts(effects, expected),
      expected,
      `${kind} table for skill ${skillId}`,
    );
    assert.equal(effects.every((effect) => effect.boostGroup === boostGroup), true);
    assert.equal(effects.every((effect) => effect.verificationStatus === "下書き"), true);
  }
  const contiguousCurveCases = [
    ["2", "normal-attack-up", 20],
    ["764", "normal-attack-up", 25],
    ["1228", "normal-attack-up", 25],
    ["12", "normal-hp-up", 20],
    ["75", "critical-rate-up", 20],
    ["46", "double-attack-rate-up", 15],
    ["52", "double-attack-rate-up", 25],
    ["632", "triple-attack-rate-up", 15],
    ["2915", "triple-attack-rate-up", 25],
  ] as const;
  for (const [skillId, kind, maximumSkillLevel] of contiguousCurveCases) {
    const effects = catalog.skills.get(skillId)?.effects.filter((effect) => effect.kind === kind) ?? [];
    assertContiguousSkillLevels(effects, maximumSkillLevel, `${kind} full curve for skill ${skillId}`);
  }
  assert.equal(catalog.skills.get("323")?.unsupportedEffects, undefined);
  assert.equal(catalog.skills.get("867")?.unsupportedEffects, undefined);
  assert.equal(catalog.skills.get("2915")?.unsupportedEffects, undefined);
  assert.deepEqual(
    catalog.skills.get("2373")?.effects
      .filter((effect) => effect.kind === "healing-cap-up")
      .map((effect) => [effect.skillLevel, effect.amountPercent, effect.boostGroup, effect.verificationStatus]),
    [
      [15, 15, "magna", "検証済み"],
      [1, 5, "magna", "下書き"],
      [10, 10, "magna", "下書き"],
    ],
  );
  assert.deepEqual(
    catalog.skills.get("2335")?.effects.map(
      (effect) => [
        effect.kind,
        effect.skillLevel,
        effect.amountPercent,
        effect.amountFlat,
        effect.boostGroup,
        effect.verificationStatus,
      ],
    ),
    [
      ["ability-damage-cap-up", 1, 1.3, undefined, "magna", "下書き"],
      ["ability-damage-cap-up", 10, 4, undefined, "magna", "下書き"],
      ["ability-damage-cap-up", 15, 5.5, undefined, "magna", "検証済み"],
      ["ability-supplemental-damage", 1, undefined, 11000, "magna", "下書き"],
      ["ability-supplemental-damage", 10, undefined, 20000, "magna", "下書き"],
      ["ability-supplemental-damage", 15, undefined, 25000, "magna", "検証済み"],
    ],
  );
  assert.deepEqual(
    catalog.skills.get("2367")?.effects.filter(e => e.skillLevel === 15).map(
      (effect) => [effect.kind, effect.skillLevel, effect.amountPercent, effect.boostGroup, effect.verificationStatus],
    ),
    [["magna-attack-up", 15, 12, "magna", "検証済み"]],
  );
  assert.deepEqual(
    catalog.skills.get("2347")?.effects.map(
      (effect) => [effect.kind, effect.skillLevel, effect.amountPercent, effect.boostGroup, effect.verificationStatus],
    ),
    [
      ["critical-rate-up", 1, 4.4, "normal", "検証済み"],
      ["critical-rate-up", 15, 10, "normal", "検証済み"],
      ["healing-cap-up", 1, 5, "normal", "検証済み"],
      ["healing-cap-up", 15, 15, "normal", "検証済み"],
    ],
  );
  assert.deepEqual(catalog.skills.get("2353")?.effects.map(e => [e.kind, e.mainWeaponOnly, e.verificationStatus]), [["weapon-event", true, "下書き"]]);
  assert.equal(catalog.skills.get("2353")?.verificationStatus, "検証済み");
  assert.deepEqual(catalog.skills.get("2354")?.effects.map(e => [e.kind, e.mainWeaponOnly, e.verificationStatus]), [["weapon-event", true, "下書き"]]);
  assert.equal(catalog.skills.get("2354")?.verificationStatus, "検証済み");
  assert.deepEqual(
    catalog.skills.get("2378")?.effects
      .filter((effect) => effect.skillLevel === 15)
      .map((effect) => [effect.kind, effect.amountPercent, effect.boostGroup, effect.verificationStatus]),
    [
      ["magna-hp-up", 14, "magna", "検証済み"],
      ["debuff-resistance-up", 4, "magna", "検証済み"],
    ],
  );
  assert.deepEqual(
    catalog.skills.get("92")?.effects.filter(e => e.skillLevel === 15).map(
      (effect) => [effect.kind, effect.skillLevel, effect.amountPercent, effect.boostGroup, effect.verificationStatus],
    ),
    [["magna-attack-up", 15, 14.5, "magna", "検証済み"]],
  );
  assert.deepEqual(
    catalog.skills.get("929")?.effects.map(
      (effect) => [effect.kind, effect.skillLevel, effect.amountPercent, effect.boostGroup, effect.verificationStatus],
    ),
    [["triple-attack-rate-up", 15, 2.5, "magna", "検証済み"]],
  );
});
