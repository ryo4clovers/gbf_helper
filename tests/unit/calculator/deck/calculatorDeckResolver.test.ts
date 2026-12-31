import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";

test("resolves an override-backed calculator config without inventing instance IDs", () => {
  const result = resolveCalculatorDeckConfig({
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    name: "追撃テスト",
    protagonist: {
      elementCode: "1",
      jobId: "110001",
      jobLevel: 20,
      attackOverride: 16255,
      hpOverride: 3504,
    },
    weapons: [
      {
        slot: 1,
        position: "main",
        weaponId: "1010000400",
        isJobFallback: true,
        nameHint: "ブロンズソード",
        level: 1,
        attackOverride: 70,
        hpOverride: 6,
      },
      {
        slot: 2,
        position: "grid",
        weaponId: "1040218900",
        nameHint: "オーバーライド",
        level: 150,
        skillLevel: 15,
        plusMark: 99,
        attackOverride: 3609,
        hpOverride: 430,
      },
    ],
    summons: [
      {
        slot: 1,
        position: "main",
        summonId: "2030051000",
        level: 75,
        attackOverride: 865,
        hpOverride: 433,
      },
    ],
    characters: [],
  });

  assert.equal(result.mode, "catalog-with-overrides");
  assert.equal(result.deck.protagonist.attack, 16255);
  assert.equal(result.deck.protagonist.job?.masterId, "110001");
  assert.deepEqual(result.deck.protagonist.job?.weaponKindCodes, ["1", "3"]);
  assert.equal(result.deck.weapons[0].isJobFallback, true);
  assert.equal(result.deck.weapons[1].masterId, "1040218900");
  assert.equal(result.deck.weapons[1].skillLevel, 15);
  assert.equal(result.deck.weapons[1].attack, 3609);
  assert.equal(result.deck.summons[0].name, "シルフィードベル");
  assert.equal(result.deck.summons[0].aura?.verificationStatus, "検証済み");
  assert.deepEqual(result.deck.summons[0].aura?.effects.map((effect) => effect.kind), ["utility"]);
  assert.deepEqual(
    result.deck.weapons[1].skills.map((skill) => [skill.sourceKey, skill.id, skill.verificationStatus]),
    [
      ["skill1", "2025", "検証済み"],
      ["skill2", "845", "検証済み"],
      ["skill3", "2174", "下書き"],
    ],
  );
  assert.deepEqual(result.deck.weapons[1].skills[2].effects, [
    {
      kind: "elemental-pursuit",
      elementCode: "1",
      amountPercent: 4.5,
      skillLevel: 15,
      boostGroup: "normal",
      note: "表示5.85%をオプティマスブースト30%で除して推定",
    },
  ]);
  assert.deepEqual(
    result.deck.effectiveWeaponSkillEffects?.map((effect) => ({
      kind: effect.kind,
      base: effect.baseAmountPercent,
      effective: effect.effectiveAmountPercent,
      modifiers: effect.appliedModifiers.map((modifier) => [
        modifier.sourceType === "weapon-skill" ? modifier.sourceSkillId : modifier.sourceSummonId,
        modifier.amountPercent,
      ]),
    })),
    [
      { kind: "normal-skill-boost", base: 30, effective: 30, modifiers: [] },
      { kind: "normal-attack-up", base: 12, effective: 15.6, modifiers: [["2025", 30]] },
      { kind: "critical-rate-up", base: 3, effective: 3.9, modifiers: [["2025", 30]] },
      { kind: "elemental-pursuit", base: 4.5, effective: 5.85, modifiers: [["2025", 30]] },
    ],
  );
  assert.equal("instanceId" in result.deck.weapons[1], false);
  assert.equal("displayedDamageInfo" in result.deck, false);
  assert.deepEqual(
    result.issues.map((issue) => issue.code),
    [
      "job-master-data-unresolved",
      "unverified-weapon-skill",
    ],
  );
});

test("derives Froga protagonist display stats instead of retaining stale overrides", () => {
  const result = resolveCalculatorDeckConfig({
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    protagonist: {
      rank: 425,
      elementCode: "1",
      jobId: "110001",
      jobLevel: 20,
      masterLevel: 0,
      perfectionProofLevel: 0,
      masterBonusAttackPercent: 24,
      masterBonusHpPercent: 20,
      mainWeaponCompletionAttackContribution: 4,
      attackOverride: 10885,
      hpOverride: 2885,
    },
    weapons: [
      {
        slot: 1,
        position: "main",
        weaponId: "1010000400",
        isJobFallback: true,
        level: 1,
        attackOverride: 70,
        hpOverride: 6,
      },
      {
        slot: 2,
        position: "grid",
        weaponId: "1040024600",
        level: 150,
        skillLevel: 15,
      },
    ],
    summons: [
      {
        slot: 1,
        position: "main",
        summonId: "2040094000",
        level: 250,
        uncapLevel: 6,
      },
    ],
    characters: [],
  });

  assert.equal(result.mode, "catalog-derived");
  assert.equal(result.deck.protagonist.attack, 19498);
  assert.equal(result.deck.protagonist.hp, 4434);
  assert.equal(result.deck.weapons[1]?.attack, 3045);
  assert.equal(result.deck.summons[0]?.attack, 4157);
});

test("Origin Pride boosts only matching main and grid weapons from level one", () => {
  for (const [jobId, main, second] of [
    ["100501", "1040016100", "1040315100"], ["130501", "1040416800", "1040814500"],
    ["170501", "1040708700", "1040502500"], ["190501", "1040217400", "1040315100"],
    ["120301", "1040217400", "1040416800"],
  ]) {
    const resolve = (ids: string[]) => resolveCalculatorDeckConfig({
      schemaVersion: 1, format: "gbf-helper-calculator-deck",
      protagonist: { rank: 425, jobId, jobLevel: 1, masterBonusAttackPercent: 0, masterBonusHpPercent: 0,
        mainWeaponCompletionAttackContribution: 0 },
      weapons: ids.map((weaponId, i) => ({ slot: i + 1, position: i ? "grid" : "main", weaponId, attackOverride: 340, hpOverride: 37 })),
    }).deck.protagonist;
    const baseline = resolve(["1040612700"]);
    const equipped = resolve([main, second, "1040612700"]);
    const origin = jobId !== "120301";
    assert.equal(equipped.attack - baseline.attack, 2 * 340 + 2 * (origin ? 238 : 68), jobId);
    assert.equal(equipped.hp - baseline.hp, 2 * 37 + 2 * (origin ? 26 : 7), jobId);
  }
});


test("warns without removing a main weapon that the selected job cannot equip", () => {
  const result = resolveCalculatorDeckConfig({
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    protagonist: {
      jobId: "100501",
      attackOverride: 1,
      hpOverride: 1,
    },
    weapons: [
      {
        slot: 1,
        position: "main",
        weaponId: "1040201400",
        nameHint: "イフリートハルベルト",
        attackOverride: 1,
        hpOverride: 1,
      },
    ],
  });

  const compatibilityIssue = result.issues.find(
    (issue) => issue.code === "main-weapon-incompatible-with-job",
  );
  assert.deepEqual(result.deck.protagonist.job?.weaponKindCodes, ["1", "4"]);
  assert.equal(result.deck.protagonist.elementCode, "1");
  assert.equal(result.deck.weapons[0].masterId, "1040201400");
  assert.equal(compatibilityIssue?.path, "weapons.0.weaponId");
  assert.match(compatibilityIssue?.message ?? "", /ファイター・オリジン.*剣 \/ 斧.*イフリートハルベルト.*槍/);
});

test("accepts a compatible main weapon without a compatibility warning", () => {
  const result = resolveCalculatorDeckConfig({
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "100501", attackOverride: 1, hpOverride: 1 },
    weapons: [
      {
        slot: 1,
        position: "main",
        weaponId: "1010000400",
        isJobFallback: true,
        attackOverride: 70,
        hpOverride: 6,
      },
    ],
  });

  assert.equal(
    result.issues.some((issue) => issue.code === "main-weapon-incompatible-with-job"),
    false,
  );
});

test("updates a stale fallback to the job's first proficient weapon", () => {
  const result = resolveCalculatorDeckConfig({
    schemaVersion: 1,
    format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "100501", attackOverride: 1, hpOverride: 1 },
    weapons: [
      {
        slot: 1,
        position: "main",
        weaponId: "1010200500",
        isJobFallback: true,
        attackOverride: 65,
        hpOverride: 7,
      },
    ],
  });

  assert.equal(result.deck.weapons[0].name, "ブロンズソード");
  assert.equal(result.deck.weapons[0].weaponKindCode, "1");
  assert.equal(result.deck.protagonist.elementCode, "1");
  assert.equal(
    result.issues.some((issue) => issue.code === "weapon-master-data-unresolved"),
    false,
  );
  assert.equal(
    result.issues.some((issue) => issue.code === "main-weapon-incompatible-with-job"),
    false,
  );
});

test("reproduces the combined displayed attack and critical values after a 30% boost", () => {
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
      {
        slot: 2,
        position: "grid",
        weaponId: "1040218900",
        skillLevel: 15,
        attackOverride: 3609,
        hpOverride: 430,
      },
    ],
  });
  const effects = result.deck.effectiveWeaponSkillEffects ?? [];
  const total = (kind: "normal-attack-up" | "critical-rate-up") =>
    effects
      .filter((effect) => effect.kind === kind)
      .reduce((sum, effect) => sum + effect.effectiveAmountPercent, 0);

  assert.equal(total("normal-attack-up"), 39);
  assert.equal(total("critical-rate-up"), 7.8);
  assert.deepEqual(
    effects
      .filter((effect) => effect.sourceWeaponId === "1040201400")
      .map((effect) => [effect.sourceSkillId, effect.baseAmountPercent, effect.effectiveAmountPercent]),
    [
      ["25", 18, 23.4],
      ["74", 3, 3.9],
    ],
  );
});
