import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import { calculateNormalAttackPower } from "../../../../packages/calculator/damage/normal/normalAttackPowerCalculator.ts";

test("uses provisional attack and critical values at SLv10 while retaining an effect-level warning", () => {
  const result = resolveCalculatorDeckConfig({
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    protagonist: { elementCode: "1", attackOverride: 1, hpOverride: 1 },
    weapons: [
      {
        slot: 1,
        position: "main",
        weaponId: "1040201400",
        skillLevel: 10,
        attackOverride: 2170,
        hpOverride: 241,
      },
    ],
  });

  assert.deepEqual(
    result.deck.effectiveWeaponSkillEffects?.map((effect) => [effect.sourceSkillId, effect.kind, effect.baseAmountPercent]),
    [
      ["25", "normal-attack-up", 15],
      ["74", "critical-rate-up", 2],
    ],
  );
  assert.equal(
    result.deck.effectiveWeaponSkillEffects?.[0]?.verificationStatus,
    "下書き",
  );
  assert.equal(
    result.issues.some((issue) => issue.code === "unverified-weapon-skill-effect"),
    true,
  );
});

test("resolves Wiki-derived attack and critical curves at an intermediate skill level", () => {
  const result = resolveCalculatorDeckConfig({
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    protagonist: { elementCode: "1", attackOverride: 1, hpOverride: 1 },
    weapons: [
      {
        slot: 1,
        position: "main",
        weaponId: "1040201400",
        skillLevel: 11,
        attackOverride: 2170,
        hpOverride: 241,
      },
    ],
  });

  assert.deepEqual(
    result.deck.effectiveWeaponSkillEffects?.map((effect) => [effect.sourceSkillId, effect.kind, effect.baseAmountPercent]),
    [
      ["25", "normal-attack-up", 15.6],
      ["74", "critical-rate-up", 2.2],
    ],
  );
  assert.equal(result.issues.some((issue) => issue.code === "missing-weapon-skill-level"), false);
  assert.equal(result.issues.some((issue) => issue.code === "unverified-weapon-skill-effect"), true);
});

test("reproduces Agni's observed 170% boost and main-only elemental attack aura", () => {
  const result = resolveCalculatorDeckConfig({
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    protagonist: { elementCode: "1", attackOverride: 1, hpOverride: 1 },
    weapons: [
      {
        slot: 1,
        position: "main",
        weaponId: "1040201400",
        skillLevel: 15,
        attackOverride: 2170,
        hpOverride: 241,
      },
    ],
    summons: [
      {
        slot: 1,
        position: "main",
        summonId: "2040094000",
        level: 250,
        uncapLevel: 6,
        attackOverride: 4157,
        hpOverride: 1414,
      },
    ],
  });
  const effects = result.deck.effectiveWeaponSkillEffects ?? [];

  assert.deepEqual(
    effects.map((effect) => [effect.sourceSkillId, effect.effectiveAmountPercent]),
    [
      ["25", 48.6],
      ["74", 8.1],
    ],
  );
  assert.deepEqual(effects[0]?.appliedModifiers, [
    {
      kind: "normal-skill-boost",
      sourceType: "summon-aura",
      sourceSummonSlot: 1,
      sourcePosition: "main",
      sourceSummonId: "2040094000",
      sourceSummonName: "アグニス",
      sourceAuraName: "アグニスの加護",
      amountPercent: 170,
      verificationStatus: "検証済み",
    },
  ]);
  assert.equal(result.deck.summons[0]?.aura?.effects[1]?.kind, "elemental-attack-up");
  assert.equal(result.issues.some((issue) => issue.code === "summon-aura-unresolved"), false);
  const attackPower = calculateNormalAttackPower(result.deck);
  assert.equal(attackPower.totalEffectiveNormalAttackPercent, 48.6);
  assert.equal(attackPower.totalElementalSummonAuraPercent, 30);
  assert.equal(attackPower.summonAuraAdjustedAttack, 1.9318);
  assert.deepEqual(attackPower.issues, []);
});

test("reproduces Fire's Might small SLv1 through 3 with Agni's 170% boost", () => {
  for (const [skillLevel, baseAmountPercent, effectiveAmountPercent] of [
    [1, 1, 2.7],
    [2, 2, 5.4],
    [3, 3, 8.1],
  ] as const) {
    const result = resolveCalculatorDeckConfig({
      schemaVersion: 1,
      format: "gbf-helper-calculator-deck",
      protagonist: { elementCode: "1", attackOverride: 1, hpOverride: 1 },
      weapons: [
        {
          slot: 2,
          position: "grid",
          weaponId: "1020500200",
          level: 1,
          skillLevel,
          attackOverride: 215,
          hpOverride: 11,
        },
      ],
      summons: [
        {
          slot: 1,
          position: "main",
          summonId: "2040094000",
          level: 250,
          uncapLevel: 6,
          attackOverride: 4157,
          hpOverride: 1414,
        },
      ],
    });

    assert.deepEqual(
      result.deck.effectiveWeaponSkillEffects?.map((effect) => [
        effect.sourceSkillId,
        effect.baseAmountPercent,
        effect.effectiveAmountPercent,
        effect.verificationStatus,
      ]),
      [["1", baseAmountPercent, effectiveAmountPercent, "検証済み"]],
    );
    assert.equal(result.issues.some((issue) => issue.code === "unverified-weapon-skill-effect"), false);
  }
});

test("applies provisional Godmight small SLv20 attack and HP components", () => {
  const result = resolveCalculatorDeckConfig({
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    protagonist: { elementCode: "1", attackOverride: 1, hpOverride: 1 },
    weapons: [
      {
        slot: 2,
        position: "grid",
        weaponId: "1040614300",
        level: 200,
        skillLevel: 20,
        attackOverride: 3098,
        hpOverride: 327,
      },
    ],
    summons: [
      {
        slot: 1,
        position: "main",
        summonId: "2040094000",
        level: 250,
        uncapLevel: 6,
        attackOverride: 4157,
        hpOverride: 1414,
      },
    ],
  });

  assert.deepEqual(
    result.deck.effectiveWeaponSkillEffects
      ?.filter((effect) => effect.sourceSkillId === "375")
      .map((effect) => [effect.kind, effect.baseAmountPercent, effect.effectiveAmountPercent, effect.verificationStatus]),
    [
      ["normal-attack-up", 12.5, 33.75, "下書き"],
      ["normal-hp-up", 12.5, 33.75, "下書き"],
    ],
  );
  assert.equal(result.issues.some((issue) => issue.code === "unverified-weapon-skill-effect"), true);
  assert.equal(result.issues.some((issue) => issue.code === "weapon-skill-partially-supported"), false);
});

test("reports missing stat overrides with precise config paths", () => {
  const result = resolveCalculatorDeckConfig({
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    protagonist: {},
    weapons: [{ slot: 1, position: "main", weaponId: "1" }],
    summons: [
      {
        slot: 1,
        position: "main",
        summonId: "unknown",
        attackOverride: 1,
        hpOverride: 1,
      },
    ],
  });

  assert.deepEqual(
    result.issues
      .filter((issue) => issue.code === "missing-stat-override")
      .map((issue) => issue.path),
    ["protagonist.attackOverride", "protagonist.hpOverride", "weapons.0.attackOverride", "weapons.0.hpOverride"],
  );
  assert.equal(
    result.issues.some((issue) => issue.code === "weapon-master-data-unresolved"),
    true,
  );
  assert.equal(
    result.issues.some((issue) => issue.code === "summon-aura-unresolved"),
    true,
  );
});

test("activates every Scarlet Convergence copy at four swords including a cross-element sword", () => {
  const weapon = (slot: number, weaponId: string, skillLevel: number) => ({
    slot,
    position: slot === 1 ? "main" as const : "grid" as const,
    weaponId,
    skillLevel,
    attackOverride: 1,
    hpOverride: 1,
  });
  const base = {
    schemaVersion: 1 as const,
    format: "gbf-helper-calculator-deck" as const,
    protagonist: { elementCode: "1", attackOverride: 1000, hpOverride: 1000 },
    weapons: [
      weapon(1, "1040023700", 15),
      weapon(2, "1040023700", 15),
      weapon(3, "1040024600", 15),
    ],
  };

  const threeSwords = resolveCalculatorDeckConfig(base);
  assert.deepEqual(
    threeSwords.deck.effectiveWeaponSkillEffects
      ?.filter((effect) => effect.sourceSkillId === "1913"),
    [],
  );

  const fourSwords = resolveCalculatorDeckConfig({
    ...base,
    weapons: [...base.weapons, weapon(4, "1040023600", 1)],
  });
  assert.deepEqual(
    fourSwords.deck.effectiveWeaponSkillEffects
      ?.filter((effect) => effect.sourceSkillId === "1913")
      .map((effect) => [effect.kind, effect.effectiveAmountPercent]),
    [
      ["ex-attack-up", 40],
      ["weapon-defense-up", 25],
      ["special-frame-damage-cap-up", 7],
      ["ex-attack-up", 40],
      ["weapon-defense-up", 25],
      ["special-frame-damage-cap-up", 7],
    ],
  );

  const crossElementFourSwords = resolveCalculatorDeckConfig({
    ...base,
    weapons: [
      weapon(1, "1040023700", 15),
      weapon(2, "1040023700", 15),
      weapon(3, "1040023700", 15),
      weapon(4, "1040004600", 15),
    ],
  });
  assert.deepEqual(
    crossElementFourSwords.deck.effectiveWeaponSkillEffects
      ?.filter((effect) => effect.sourceSkillId === "1913")
      .map((effect) => [effect.kind, effect.effectiveAmountPercent]),
    [
      ["ex-attack-up", 40],
      ["weapon-defense-up", 25],
      ["special-frame-damage-cap-up", 7],
      ["ex-attack-up", 40],
      ["weapon-defense-up", 25],
      ["special-frame-damage-cap-up", 7],
      ["ex-attack-up", 40],
      ["weapon-defense-up", 25],
      ["special-frame-damage-cap-up", 7],
    ],
  );
});

test("connects Crimson Scale Pact, Voltage II, and normal-frame damage cap effects", () => {
  const weapon = (slot: number, weaponId: string, skillLevel: number) => ({
    slot,
    position: slot === 1 ? "main" as const : "grid" as const,
    weaponId,
    skillLevel,
  });
  const result = resolveCalculatorDeckConfig({
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    protagonist: { elementCode: "1", attackOverride: 1000, hpOverride: 1000 },
    weapons: [
      { ...weapon(1, "1040315900", 15), level: 150 },
      { ...weapon(2, "1040315900", 15), level: 150 },
      weapon(3, "1040314900", 15),
      weapon(4, "1040314900", 15),
      weapon(5, "1040312800", 15),
      weapon(6, "1040906700", 20),
    ],
    summons: [],
  });
  const effects = result.deck.effectiveWeaponSkillEffects ?? [];

  assert.deepEqual(
    effects.filter((effect) => effect.sourceSkillId === "1788")
      .map((effect) => effect.effectiveAmountFlat),
    [50_000, 50_000],
  );
  assert.deepEqual(
    effects.filter((effect) => effect.sourceSkillId === "1794")
      .map((effect) => [effect.effectiveAmountPercent, effect.gridScaleMultiplier]),
    [[40, 5], [40, 5]],
  );
  assert.deepEqual(
    effects.filter((effect) => effect.sourceSkillId === "1780")
      .map((effect) => effect.effectiveAmountPercent),
    [7, 7],
  );
  assert.deepEqual(
    effects.filter((effect) => effect.sourceSkillId === "601")
      .map((effect) => effect.effectiveAmountPercent),
    [10],
  );
  assert.equal(calculateNormalAttackPower(result.deck).specialExAttackPercent, 80);
});

test("connects only Phoenix's Torch Precocity from the three registered skills", () => {
  const result = resolveCalculatorDeckConfig({
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    protagonist: { elementCode: "1", attackOverride: 1000, hpOverride: 1000 },
    weapons: [
      { slot: 1, position: "main", weaponId: "1040422700", skillLevel: 15 },
      { slot: 2, position: "grid", weaponId: "1040422700", skillLevel: 1 },
    ],
    summons: [],
  });
  const effects = result.deck.effectiveWeaponSkillEffects ?? [];

  assert.deepEqual(
    effects.map((effect) => [effect.sourceSkillId, effect.kind, effect.effectiveAmountPercent]),
    [
      ["2347", "critical-rate-up", 10],
      ["2347", "healing-cap-up", 15],
      ["2347", "critical-rate-up", 4.4],
      ["2347", "healing-cap-up", 5],
    ],
  );
  assert.equal(effects.some((effect) => effect.sourceSkillId === "2353"), false);
  assert.equal(effects.some((effect) => effect.sourceSkillId === "2354"), false);
});
