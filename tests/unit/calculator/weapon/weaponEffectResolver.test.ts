import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveEffectiveWeaponSkillEffects } from "../../../../packages/calculator/weapon/weaponEffectResolver.ts";
import type {
  DeckWeapon,
  ResolvedSupportSummon,
  WeaponSkillEffectDefinition,
} from "../../../../packages/calculator/types/types.ts";

function weaponWithSkill(options: {
  slot: number;
  weaponKindCode?: string;
  skillLevel?: number;
  skillId: string;
  skillName: string;
  verificationStatus?: "検証済み" | "下書き";
  effects: WeaponSkillEffectDefinition[];
}): DeckWeapon {
  return {
    slot: options.slot,
    position: options.slot === 1 ? "main" : "grid",
    masterId: `weapon-${options.slot}`,
    weaponKindCode: options.weaponKindCode,
    skillLevel: options.skillLevel,
    skills: [
      {
        sourceKey: "skill1",
        id: options.skillId,
        name: options.skillName,
        verificationStatus: options.verificationStatus ?? "検証済み",
        effects: options.effects,
      },
    ],
  };
}

test("activates a conditional effect only when enough weapons share the source weapon kind", () => {
  const conditional = weaponWithSkill({
    slot: 1,
    weaponKindCode: "1",
    skillId: "conditional",
    skillName: "条件付きEX攻刃",
    effects: [{
      kind: "ex-attack-up",
      elementCode: "1",
      amountPercent: 40,
      activationCondition: { kind: "minimum-same-weapon-kind-count", count: 4 },
    }],
  });
  const sword = (slot: number): DeckWeapon => ({
    slot,
    position: "grid",
    masterId: `sword-${slot}`,
    weaponKindCode: "1",
    skills: [],
  });

  assert.deepEqual(resolveEffectiveWeaponSkillEffects([conditional, sword(2), sword(3)]).effects, []);
  assert.deepEqual(
    resolveEffectiveWeaponSkillEffects([conditional, sword(2), sword(3), sword(4)]).effects
      .map((effect) => [effect.kind, effect.effectiveAmountPercent]),
    [["ex-attack-up", 40]],
  );
});

test("scales each Voltage II occurrence by the matching weapon-kind count", () => {
  const voltage = (slot: number) => weaponWithSkill({
    slot,
    weaponKindCode: "4",
    skillId: "1794",
    skillName: "ボルテージ・オブ・アックスII",
    effects: [{
      kind: "special-ex-attack-up",
      elementCode: "1",
      amountPercent: 8,
      gridScaling: { kind: "same-weapon-kind-count" },
    }],
  });
  const plainAxe: DeckWeapon = {
    slot: 3,
    position: "grid",
    masterId: "plain-axe",
    weaponKindCode: "4",
    skills: [],
  };

  const result = resolveEffectiveWeaponSkillEffects([voltage(1), voltage(2), plainAxe]);
  assert.deepEqual(
    result.effects.map((effect) => [effect.effectiveAmountPercent, effect.gridScaleMultiplier]),
    [[24, 3], [24, 3]],
  );
});

test("keeps an unlocked pursuit inactive below its weapon release level", () => {
  const weapon = weaponWithSkill({
    slot: 1, skillId: "2179", skillName: "奈落の襲刃", skillLevel: 15,
    effects: [{ kind: "elemental-pursuit", amountPercent: 4.5,
      activationCondition: { kind: "minimum-weapon-level", level: 150 } }],
  });
  assert.equal(resolveEffectiveWeaponSkillEffects([{ ...weapon, level: 149 }]).effects.length, 0);
  assert.equal(resolveEffectiveWeaponSkillEffects([{ ...weapon, level: 150 }]).effects.length, 1);
});

test("calculates boosted effects while preserving the base value and modifier provenance", () => {
  const result = resolveEffectiveWeaponSkillEffects([
    weaponWithSkill({
      slot: 1,
      skillLevel: 15,
      skillId: "boost",
      skillName: "オプティマスブースト・ファイア",
      effects: [
        {
          kind: "normal-skill-boost",
          elementCode: "1",
          amountPercent: 30,
          skillLevel: 15,
          boostGroup: "normal",
          targetSkillNamePrefixes: ["火", "業火", "紅蓮"],
        },
      ],
    }),
    weaponWithSkill({
      slot: 2,
      skillLevel: 15,
      skillId: "target",
      skillName: "紅蓮の襲刃",
      verificationStatus: "下書き",
      effects: [
        {
          kind: "elemental-pursuit",
          elementCode: "1",
          amountPercent: 4.5,
          skillLevel: 15,
          boostGroup: "normal",
        },
      ],
    }),
  ]);

  assert.equal(result.effects[1].baseAmountPercent, 4.5);
  assert.equal(result.effects[1].effectiveAmountPercent, 5.85);
  assert.deepEqual(result.effects[1].appliedModifiers, [
    {
      kind: "normal-skill-boost",
      sourceType: "weapon-skill",
      sourceWeaponSlot: 1,
      sourceSkillId: "boost",
      sourceSkillName: "オプティマスブースト・ファイア",
      amountPercent: 30,
      verificationStatus: "検証済み",
    },
  ]);
  assert.deepEqual(result.issues, []);
});

test("does not apply a normal skill boost to a magna rate table effect", () => {
  const result = resolveEffectiveWeaponSkillEffects([
    weaponWithSkill({
      slot: 1,
      skillLevel: 15,
      skillId: "boost",
      skillName: "オプティマスブースト・ファイア",
      effects: [
        {
          kind: "normal-skill-boost",
          elementCode: "1",
          amountPercent: 30,
          skillLevel: 15,
          boostGroup: "normal",
          targetSkillNamePrefixes: ["機炎方陣"],
        },
      ],
    }),
    weaponWithSkill({
      slot: 2,
      skillLevel: 15,
      skillId: "magna-critical",
      skillName: "機炎方陣・技巧",
      effects: [
        {
          kind: "critical-rate-up",
          elementCode: "1",
          amountPercent: 3,
          skillLevel: 15,
          boostGroup: "magna",
        },
      ],
    }),
  ]);

  assert.equal(result.effects[1]?.baseAmountPercent, 3);
  assert.equal(result.effects[1]?.effectiveAmountPercent, 3);
  assert.deepEqual(result.effects[1]?.appliedModifiers, []);
});

test("applies a magna summon boost only to matching magna effects", () => {
  const effects = resolveEffectiveWeaponSkillEffects(
    [{
      slot: 1,
      position: "main",
      masterId: "magna-weapon",
      skillLevel: 15,
      skills: [{
        sourceKey: "skill1",
        id: "1213",
        name: "機炎方陣・渾身III",
        verificationStatus: "下書き",
        effects: [{
          kind: "magna-stamina-up",
          elementCode: "1",
          amountPercent: 15,
          skillLevel: 15,
          boostGroup: "magna",
          verificationStatus: "下書き",
        }],
      }],
    }],
    [{
      slot: 1,
      position: "main",
      masterId: "2040034000",
      aura: {
        name: "コロッサス・マグナの加護",
        description: "スキル「機炎方陣」の効果が170%UP",
        verificationStatus: "検証済み",
        source: "test",
        effects: [{
          kind: "normal-skill-boost",
          elementCode: "1",
          amountPercent: 170,
          boostGroup: "magna",
          targetSkillNamePrefixes: ["機炎方陣"],
          activation: "always",
          description: "スキル「機炎方陣」の効果が170%UP",
        }],
      },
    }],
  );

  assert.equal(effects.effects[0]?.effectiveAmountPercent, 40.5);
  assert.equal(effects.effects[0]?.appliedModifiers[0]?.amountPercent, 170);
});

test("does not guess effects for a different or missing skill level", () => {
  const result = resolveEffectiveWeaponSkillEffects([
    weaponWithSkill({
      slot: 1,
      skillLevel: 10,
      skillId: "multi-effect",
      skillName: "火の刹那",
      effects: [
        {
          kind: "normal-attack-up",
          amountPercent: 12,
          skillLevel: 15,
          boostGroup: "normal",
        },
        {
          kind: "critical-rate-up",
          amountPercent: 3,
          skillLevel: 15,
          boostGroup: "normal",
        },
      ],
    }),
  ]);

  assert.deepEqual(result.effects, []);
  assert.equal(result.issues.length, 1);
  assert.equal(result.issues[0].code, "weapon-skill-level-unresolved");
  assert.equal(result.issues[0].path, "weapons.0.skillLevel");
});

test("reports the provisional additive assumption when multiple boosts match", () => {
  const boostEffect: WeaponSkillEffectDefinition = {
    kind: "normal-skill-boost",
    elementCode: "1",
    amountPercent: 30,
    skillLevel: 15,
    boostGroup: "normal",
    targetSkillNamePrefixes: ["紅蓮"],
  };
  const result = resolveEffectiveWeaponSkillEffects([
    weaponWithSkill({
      slot: 1,
      skillLevel: 15,
      skillId: "boost-1",
      skillName: "ブースト1",
      effects: [boostEffect],
    }),
    weaponWithSkill({
      slot: 2,
      skillLevel: 15,
      skillId: "boost-2",
      skillName: "ブースト2",
      effects: [boostEffect],
    }),
    weaponWithSkill({
      slot: 3,
      skillLevel: 15,
      skillId: "target",
      skillName: "紅蓮の襲刃",
      effects: [
        {
          kind: "elemental-pursuit",
          elementCode: "1",
          amountPercent: 4.5,
          skillLevel: 15,
          boostGroup: "normal",
        },
      ],
    }),
  ]);

  assert.equal(result.effects[2].effectiveAmountPercent, 7.2);
  assert.deepEqual(
    result.issues.map((issue) => issue.code),
    ["multiple-weapon-skill-boosts-assumed-additive"],
  );
});

test("applies only always-active support aura boosts and records support provenance", () => {
  const supportSummon = {
    masterId: "support-agni",
    name: "サポートアグニス",
    elementCode: "1",
    aura: {
      name: "テスト加護",
      description: "通常加護とメイン限定加護",
      effects: [
        {
          kind: "normal-skill-boost",
          elementCode: "1",
          amountPercent: 170,
          targetSkillNamePrefixes: ["紅蓮"],
          activation: "always",
          description: "通常加護",
        },
        {
          kind: "normal-skill-boost",
          elementCode: "1",
          amountPercent: 999,
          targetSkillNamePrefixes: ["紅蓮"],
          activation: "main-only",
          description: "メイン限定",
        },
      ],
      verificationStatus: "検証済み",
      source: "test",
    },
  } satisfies ResolvedSupportSummon;
  const result = resolveEffectiveWeaponSkillEffects(
    [
      weaponWithSkill({
        slot: 1,
        skillLevel: 15,
        skillId: "target",
        skillName: "紅蓮の攻刃",
        effects: [
          {
            kind: "normal-attack-up",
            amountPercent: 18,
            skillLevel: 15,
            boostGroup: "normal",
          },
        ],
      }),
    ],
    [],
    supportSummon,
  );

  assert.equal(result.effects[0]?.effectiveAmountPercent, 48.6);
  assert.deepEqual(result.effects[0]?.appliedModifiers, [
    {
      kind: "normal-skill-boost",
      sourceType: "summon-aura",
      sourceSummonSlot: 0,
      sourcePosition: "support",
      sourceSummonId: "support-agni",
      sourceSummonName: "サポートアグニス",
      sourceAuraName: "テスト加護",
      amountPercent: 170,
      verificationStatus: "検証済み",
    },
  ]);
});
