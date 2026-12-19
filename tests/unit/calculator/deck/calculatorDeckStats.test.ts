import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";

test("resolves protagonist LB before completion bonuses and replaces stale imported stats", () => {
  const result = resolveCalculatorDeckConfig({
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: {
      rank: 425, elementCode: "1", jobId: "110001", jobLevel: 20,
      masterLevel: 0, perfectionProofLevel: 0,
      masterBonusAttackPercent: 24, masterBonusHpPercent: 20,
      mainWeaponCompletionAttackContribution: 4,
      attackLimitBonusLevel: 3, hpLimitBonusLevel: 3,
      partyHpLimitBonusLevel: 3, partyHpLimitBonus2Level: 3, partyHpLimitBonus3Level: 3,
      criticalRateLimitBonusLevel: 1,
      fireAttackLimitBonusLevel: 3, fireAttackLimitBonus2Level: 3, fireAttackLimitBonus3Level: 3,
      attackOverride: 18687, hpOverride: 5262,
    },
    weapons: [{ slot: 1, position: "main", weaponId: "1010000400", isJobFallback: true, level: 1, attackOverride: 70, hpOverride: 6 }],
    summons: [{ slot: 1, position: "main", summonId: "2040094000", level: 250, uncapLevel: 6 }],
    characters: [],
  });
  assert.equal(result.mode, "catalog-derived");
  assert.equal(result.deck.protagonist.attack, 18687);
  assert.equal(result.deck.protagonist.hp, 8862);
  assert.deepEqual(result.deck.protagonist.job?.criticalRateBonuses, [{
    sourceId: "critical-limit-bonus",
    sourceName: "クリティカル確率 LB",
    level: 1,
    triggerRatePercent: 1,
    damageBonusPercent: 1,
    verificationStatus: "検証済み",
  }]);
  assert.deepEqual(result.deck.protagonist.job?.damageModifiers, [
    {
      stage: "elemental-attack", amountPercent: 5, sourceType: "job-limit-bonus",
      sourceId: "fire-attack-limit-bonus", sourceName: "火属性攻撃力LB",
      elementCode: "1", verificationStatus: "検証済み",
    },
    {
      stage: "elemental-attack", amountPercent: 5, sourceType: "job-limit-bonus",
      sourceId: "fire-attack-limit-bonus-2", sourceName: "火属性攻撃力LB II",
      elementCode: "1", verificationStatus: "検証済み",
    },
    {
      stage: "elemental-attack", amountPercent: 5, sourceType: "job-limit-bonus",
      sourceId: "fire-attack-limit-bonus-3", sourceName: "火属性攻撃力LB III",
      elementCode: "1", verificationStatus: "検証済み",
    },
  ]);
});

test("derives verified weapon stats from level and applies plus marks afterward", () => {
  const result = resolveCalculatorDeckConfig({
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    protagonist: { elementCode: "1", attackOverride: 1, hpOverride: 1 },
    weapons: [
      {
        slot: 2,
        position: "grid",
        weaponId: "1040220800",
        level: 117,
        skillLevel: 15,
        plusMark: 10,
      },
    ],
  });

  assert.equal(result.deck.weapons[0].attack, 2408);
  assert.equal(result.deck.weapons[0].hp, 252);
  assert.equal(result.issues.some((issue) => issue.code === "missing-stat-override"), false);
});

test("derives stats across an extended weapon level range", () => {
  const result = resolveCalculatorDeckConfig({
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    protagonist: { elementCode: "1", attackOverride: 1, hpOverride: 1 },
    weapons: [
      {
        slot: 2,
        position: "grid",
        weaponId: "1040401500",
        level: 152,
        skillLevel: 20,
        plusMark: 0,
      },
    ],
  });

  assert.equal(result.deck.weapons[0].attack, 2296);
  assert.equal(result.deck.weapons[0].hp, 302);
  assert.equal(result.issues.some((issue) => issue.code === "missing-stat-override"), false);
});

test("rejects a weapon level above the selected uncap stage", () => {
  const result = resolveCalculatorDeckConfig({
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    protagonist: { elementCode: "1", attackOverride: 1, hpOverride: 1 },
    weapons: [{
      slot: 2,
      position: "grid",
      weaponId: "1040401500",
      level: 150,
      uncapLevel: 3,
      skillLevel: 10,
      plusMark: 0,
    }],
  });

  assert.equal(result.deck.weapons[0].attack, undefined);
  assert.ok(result.issues.some((issue) => issue.code === "weapon-level-exceeds-uncap"));
});

test("clamps weapon skill level to the selected uncap stage", () => {
  const result = resolveCalculatorDeckConfig({
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    protagonist: { elementCode: "1", attackOverride: 1, hpOverride: 1 },
    weapons: [{
      slot: 2,
      position: "grid",
      weaponId: "1040401500",
      level: 100,
      uncapLevel: 3,
      skillLevel: 20,
      plusMark: 0,
    }],
  });

  assert.equal(result.deck.weapons[0].skillLevel, 10);
  assert.ok(result.issues.some((issue) => issue.code === "weapon-skill-level-exceeds-uncap"));
});

test("derives Leviathan Gaze Omega stats at the Lv150 breakpoint", () => {
  const result = resolveCalculatorDeckConfig({
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    protagonist: { elementCode: "2", attackOverride: 1, hpOverride: 1 },
    weapons: [
      {
        slot: 2,
        position: "grid",
        weaponId: "1040101500",
        level: 150,
        skillLevel: 15,
        plusMark: 0,
      },
    ],
  });

  assert.equal(result.deck.weapons[0].attack, 2520);
  assert.equal(result.deck.weapons[0].hp, 255);
  assert.equal(result.issues.some((issue) => issue.code === "missing-stat-override"), false);
});

test("derives Tyros Vignette stats across its verified level range", () => {
  const result = resolveCalculatorDeckConfig({
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    protagonist: { elementCode: "2", attackOverride: 1, hpOverride: 1 },
    weapons: [
      {
        slot: 2,
        position: "grid",
        weaponId: "1040808200",
        level: 100,
        skillLevel: 15,
        plusMark: 0,
      },
    ],
  });

  assert.equal(result.deck.weapons[0].attack, 2044);
  assert.equal(result.deck.weapons[0].hp, 226);
  assert.equal(result.issues.some((issue) => issue.code === "missing-stat-override"), false);
});
