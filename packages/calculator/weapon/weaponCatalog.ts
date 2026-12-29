import { calculateStaminaAmountPercent } from "../damage/normal/hpDependentAttackCalculator.js";
import { createMasterCache } from "../catalog/masterCache.js";
import { catalogPath } from "@gbf/shared/paths.mjs";
import { readFileSync } from "node:fs";
import { z } from "zod";
import type {
  WeaponMasterCatalogEntry,
  WeaponSkillCatalogEntry,
  WeaponSkillEffectDefinition,
} from "../types/index.js";

const opusPendulums = new Set(["2208", "2209", "2210"]);

/** Do not apply the catalog example over a different selected skill. */
export function selectedWeaponSkillId(
  slot: WeaponMasterCatalogEntry["skillSlots"][number],
  { level, skill1Id, skill2Id }: { level?: number; skill1Id?: string; skill2Id?: string },
) {
  if (slot.minimumWeaponLevel !== undefined && (level ?? 1) < slot.minimumWeaponLevel) return null;
  if (slot.sourceKey === "skill1" && slot.skillId === "727" && skill1Id && skill1Id !== slot.skillId) return null;
  if (skill2Id && slot.sourceKey === "skill2" && opusPendulums.has(slot.skillId)) {
    return opusPendulums.has(skill2Id) ? skill2Id : null;
  }
  return weaponSkillIdAtLevel(slot, level);
}

export function weaponSkillIdAtLevel(slot: WeaponMasterCatalogEntry["skillSlots"][number], level?: number): string {
  return slot.upgrade && level !== undefined && level >= slot.upgrade.level ? slot.upgrade.skillId : slot.skillId;
}

/** Do not apply an example third skill when an import selects another skill. */
export function conflictsWithThirdSkillSelection(
  seriesId: string | undefined, slot: WeaponMasterCatalogEntry["skillSlots"][number], skill3Id?: string,
): boolean {
  return (seriesId === "3" || slot.skillId === "1726" || slot.skillId === "1810") && slot.sourceKey === "skill3" && skill3Id !== undefined && slot.skillId !== skill3Id;
}

const statusSchema = z.enum(["検証済み", "下書き"]);
const targetSchema = z.union([
  z.literal("primal-or-mc"),
  z.object({ characterType: z.string().min(1) }).strict(),
  z.object({ race: z.string().min(1) }).strict(),
  z.object({ weaponKindCode: z.string().min(1) }).strict(),
  z.object({ characterSlot: z.number().int().min(1).max(3) }).strict(),
]).optional();
const weaponLevelSchema = z.object({
  level: z.number().int().positive(),
  minimumUncapLevel: z.number().int().nonnegative().optional(),
  allowMainWeapon: z.boolean().optional(),
  weaponIds: z.array(z.string().min(1)).min(1).optional(),
  levelByWeaponId: z.record(z.string().min(1), z.number().int().positive()).optional(),
}).strict();

const hpDependentCurveSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("stamina"),
    coefficient: z.number().finite().positive(),
    levelStepAfter10: z.number().finite().positive().optional(),
  }).strict(),
  z.object({ kind: z.literal("enmity") }).strict(),
]);

const EMPOWERMENT_CAP_PERCENT = 20;

export const weaponSkillEffectSchema = z
  .object({
    kind: z.enum([
      "magna-attack-up",
      "evil-attack-up",
      "weapon-elemental-attack-up",
      "normal-attack-up",
      "ex-attack-up",
      "special-ex-attack-up",
      "weapon-defense-up",
      "weapon-defense-down",
      "weapon-garrison",
      "elemental-damage-reduction",
      "arcarum-damage-cap-up",
      "critical-damage-cap-up",
      "normal-frame-damage-cap-up",
      "special-frame-damage-cap-up",
      "normal-stamina-up",
      "magna-stamina-up",
      "normal-enmity-up",
      "magna-enmity-up",
      "normal-hp-up",
      "weapon-hp-down",
      "battle-start-hp-damage",
      "weapon-event",
      "ability-accuracy-up",
      "debuff-success-up",
      "guaranteed-overskill-multi",
      "turn-end-hp-damage",
      "magna-hp-up",
      "evil-hp-up",
      "critical-rate-up",
      "double-attack-rate-up",
      "double-attack-rate-down",
      "triple-attack-rate-up",
      "healing-cap-up",
      "debuff-resistance-up",
      "dodge-counter-rate-up",
      "dodge-counter-damage-up",
      "damage-dealt-up",
      "ability-damage-cap-up",
      "ability-damage-up",
      "chain-burst-damage-up",
      "chain-burst-cap-up",
      "weapon-multiplier-down",
      "petrification-immunity",
      "charge-seal-immunity",
      "battle-start-shield",
      "passive-pursuit",
      "guaranteed-triple-attack",
      "battle-start-charge",
      "turn-end-charge-ready",
      "charge-bar-gain-up",
      "charge-bar-gain-down",
      "normal-attack-split",
      "progressive-attack-split",
      "charge-damage-up",
      "charge-damage-cap-up",
      "charge-supplemental-damage",
      "special-ability-damage-cap-up",
      "special-charge-damage-cap-up",
      "special-ability-damage-dealt-up",
      "critical-supplemental-damage",
      "critical-damage-dealt-up",
      "ability-supplemental-damage",
      "supplemental-damage",
      "elemental-pursuit",
      "destruction-pursuit",
      "destruction-charge-pursuit",
      "enemy-defense-ignore",
      "normal-only-damage-cap-up",
      "normal-only-damage-dealt-up",
      "special-normal-damage-dealt-up",
      "elemental-superiority-damage-up",
      "neutral-foe-damage-up",
      "multiattack-supplemental-damage",
      "repeat-normal-supplemental-damage",
      "normal-supplemental-damage",
      "separate-normal-supplemental-damage",
      "normal-skill-boost",
    ]),
    elementCode: z.string().min(1).optional(),
    targetElementCode: z.string().min(1).optional(),
    incomingElementCode: z.string().min(1).optional(),
    amountPercent: z.number().finite().optional(),
    amountFlat: z.number().finite().nonnegative().optional(),
    hitNumber: z.union([z.literal(2), z.literal(3), z.literal(4)]).optional(),
    requiresHpObservation: z.literal(true).optional(),
    requiresMultiattackObservation: z.literal(true).optional(),
    combatCondition: z.enum(["blind", "charmed", "flare", "water-cut", "break", "divinity", "red-heat"]).optional(),
    pendulumCondition: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("always") }).strict(),
      z.object({ kind: z.literal("multiattack") }).strict(),
      z.object({ kind: z.literal("hp"), minimumPercent: z.number().finite().nonnegative() }).strict(),
      z.object({ kind: z.literal("buffs"), perBuff: z.number().finite().positive() }).strict(),
      z.object({ kind: z.literal("debuffs"), minimum: z.number().int().positive() }).strict(),
    ]).optional(),
    pursuitCondition: z.enum(["triple", "third", "petrified", "charmed", "bounty"]).optional(),
    amountPercentAtZeroHp: z.number().finite().nonnegative().optional(),
    amountFlatAtZeroHp: z.number().finite().nonnegative().optional(),
    mainWeaponOnly: z.boolean().optional(),
    target: targetSchema,
    activeThroughTurn: z.number().int().positive().optional(),
    fridayAfternoonOnly: z.boolean().optional(),
    protagonistOnly: z.boolean().optional(),
    exclusiveGroup: z.string().min(1).optional(),
    stackingCapPercent: z.number().finite().positive().optional(),
    skillLevel: z.number().int().nonnegative().optional(),
    boostGroup: z.enum(["normal", "magna", "evil"]).optional(),
    targetSkillNamePrefixes: z.array(z.string().min(1)).optional(),
    hpDependentCurve: hpDependentCurveSchema.optional(),
    activationCondition: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("skill-boost-range"), boostGroup: z.enum(["normal", "magna", "any"]),
        requiresTranscendence: z.boolean().optional(),
        targetSkillNamePrefixes: z.array(z.string().min(1)).min(1),
        minimumPercent: z.number().finite().nonnegative().optional(),
        maximumPercent: z.number().finite().nonnegative().optional(),
      }).strict(),
      z.object({ kind: z.literal("minimum-active-skill-types"), count: z.number().int().positive() }).strict(),
      z.object({ kind: z.literal("maximum-weapon-level"), level: z.number().int().positive() }).strict(),
      weaponLevelSchema.extend({ kind: z.literal("minimum-weapon-level") }),
      z.object({
        kind: z.literal("minimum-same-weapon-kind-count"),
        count: z.number().int().positive(),
      }).strict(),
    ]).optional(),
    gridScaling: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("skill-name-prefix-weapon-count"), prefix: z.string().min(1) }).strict(),
      z.object({ kind: z.literal("same-weapon-kind-count"), maximumCount: z.number().int().positive().optional() }).strict(),
    ]).optional(),
    note: z.string().min(1).optional(),
    verificationStatus: statusSchema.optional(),
    source: z.string().min(1).optional(),
    confirmedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  })
  .strict()
  .superRefine((effect, context) => {
    if ((effect.incomingElementCode !== undefined) !== (effect.kind === "elemental-damage-reduction")) {
      context.addIssue({ code: "custom", message: "Only elemental-damage-reduction requires incomingElementCode" });
    }
    if (effect.targetElementCode !== undefined && effect.kind !== "elemental-superiority-damage-up") {
      context.addIssue({ code: "custom", message: "Unsupported targetElementCode for " + effect.kind });
    }
    const tabooAmplification = effect.kind === "damage-dealt-up" && effect.boostGroup === "evil"
      && effect.stackingCapPercent === EMPOWERMENT_CAP_PERCENT;
    if (effect.stackingCapPercent !== undefined && !tabooAmplification && !["elemental-pursuit", "normal-skill-boost"].includes(effect.kind)) {
      context.addIssue({ code: "custom", message: "Unsupported stackingCapPercent for " + effect.kind });
    }
    if ((effect.activeThroughTurn !== undefined) !== (["turn-end-charge-ready", "guaranteed-overskill-multi"].includes(effect.kind))) {
      context.addIssue({ code: "custom", message: "Turn-end charge requires a duration" });
    }
    if (effect.pendulumCondition && !["normal-only-damage-cap-up", "ability-damage-cap-up"].includes(effect.kind)) {
      context.addIssue({ code: "custom", message: "Pendulum conditions require a normal or ability cap" });
    }
    if (effect.pursuitCondition && effect.kind !== "passive-pursuit") {
      context.addIssue({ code: "custom", message: "Unexpected pursuit condition" });
    }
    if ((effect.hitNumber !== undefined) !== (effect.kind === "multiattack-supplemental-damage")) {
      context.addIssue({ code: "custom", message: "Only multiattack supplements require a hit number" });
    }
    const isFlat = ["multiattack-supplemental-damage", "repeat-normal-supplemental-damage", "normal-attack-split", "progressive-attack-split", "battle-start-shield", "critical-supplemental-damage", "charge-supplemental-damage", "ability-supplemental-damage", "supplemental-damage", "normal-supplemental-damage", "separate-normal-supplemental-damage"].includes(effect.kind);
    if (effect.amountPercentAtZeroHp !== undefined && (effect.boostGroup || effect.gridScaling ||
        !["double-attack-rate-up", "triple-attack-rate-up"].includes(effect.kind))) {
      context.addIssue({ code: "custom", message: "Linear HP rates require unboosted multiattack effects" });
    }
    if (effect.amountFlatAtZeroHp !== undefined && (!isFlat || effect.boostGroup || effect.gridScaling)) {
      context.addIssue({ code: "custom", message: "Linear HP scaling requires an unboosted flat effect" });
    }
    if (isFlat && effect.amountFlat === undefined) {
      context.addIssue({ code: "custom", message: `${effect.kind} requires amountFlat` });
    }
    if (isFlat && effect.amountPercent !== undefined) {
      context.addIssue({ code: "custom", message: `${effect.kind} must not use amountPercent` });
    }
    if (effect.requiresHpObservation && (effect.kind !== "charge-damage-up" || !effect.mainWeaponOnly ||
        !effect.protagonistOnly || effect.amountPercent !== undefined || effect.boostGroup)) {
      context.addIssue({ code: "custom", message: "HP observations require an unboosted main-hand MC charge bonus without a default" });
    }
    if (effect.requiresMultiattackObservation && (!["double-attack-rate-up", "triple-attack-rate-up"].includes(effect.kind)
        || !effect.mainWeaponOnly || effect.boostGroup || effect.amountPercent !== undefined)) {
      context.addIssue({ code: "custom", message: "Observed multiattack rates require an unboosted main hand without a default" });
    }
    if (effect.kind !== "weapon-event" && !isFlat && !effect.requiresHpObservation && !effect.requiresMultiattackObservation && effect.amountPercent === undefined) {
      context.addIssue({ code: "custom", message: `${effect.kind} requires amountPercent` });
    }
    if (!isFlat && effect.amountFlat !== undefined) {
      context.addIssue({ code: "custom", message: `${effect.kind} must not use amountFlat` });
    }
  });

const sourceFields = {
  verificationStatus: statusSchema,
  source: z.string().min(1),
  confirmedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
};

const levelStatsSchema = z
  .object({
    maximumLevel: z.number().int().min(1).max(250),
    points: z.array(
      z.object({
        level: z.number().int().min(1).max(250),
        attack: z.number().int().nonnegative(),
        hp: z.number().int().nonnegative(),
      }).strict(),
    ).min(2),
  })
  .strict()
  .superRefine((progression, context) => {
    const levels = progression.points.map((point) => point.level);
    if (levels.at(-1) !== progression.maximumLevel) {
      context.addIssue({ code: "custom", message: "levelStats must end at maximumLevel" });
    }
    if (levels.some((level, index) => index > 0 && level <= levels[index - 1])) {
      context.addIssue({ code: "custom", message: "levelStats points must be strictly ascending" });
    }
  });

const weaponsFileSchema = z
  .object({
    schemaVersion: z.literal(1),
    weapons: z.array(
      z
        .object({
          weaponId: z.string().min(1),
          name: z.string().min(1),
          nameEn: z.string().min(1).optional(),
          elementCode: z.string().min(1),
          weaponKindCode: z.string().min(1),
          rarityCode: z.string().min(1),
          seriesId: z.string().min(1).optional(),
          selectionDefaults: z.object({
            level: z.number().int().positive().optional(),
            uncapLevel: z.number().int().nonnegative().optional(),
            skillLevel: z.number().int().min(1).max(99).optional(),
            attack: z.number().int().nonnegative().optional(),
            hp: z.number().int().nonnegative().optional(),
          }).strict().optional(),
          levelStats: levelStatsSchema.optional(),
          uncaps: z.object({
            minimum: z.number().int().nonnegative(),
            base: z.number().int().nonnegative(),
            maximum: z.number().int().nonnegative(),
            reduced: z.number().int().nonnegative(),
            verificationStatus: statusSchema,
            source: z.string().min(1),
          }).strict().optional(),
          skillLevelCap: z.object({
            maximum: z.number().int().min(1).max(99),
            verificationStatus: statusSchema,
            source: z.string().min(1),
          }).strict().optional(),
          skillSlots: z.array(
            z
              .object({
                sourceKey: z.enum(["skill1", "skill2", "skill3", "skill4"]),
                skillId: z.string().min(1),
                minimumWeaponLevel: z.number().int().positive().optional(),
                upgrade: z.object({ level: z.number().int().positive(), skillId: z.string().min(1) }).strict().optional(),
              })
              .strict(),
          ),
          listedSkills: z.array(
            z.object({
              sourceKey: z.enum(["skill1", "skill2", "skill3", "skill4"]),
              name: z.string().min(1),
              description: z.string().min(1),
            }).strict(),
          ).optional(),
          ...sourceFields,
        })
        .strict(),
    ),
  })
  .strict();

const skillAmountTableAssignmentSchema = z.object({
  tableId: z.string().min(1),
  elementCode: z.string().min(1),
}).strict();

const rateAmountTableAssignmentSchema = skillAmountTableAssignmentSchema.extend({
  boostGroup: z.enum(["normal", "magna"]),
}).strict();

const rateTableWithOptionalBoostSchema = skillAmountTableAssignmentSchema.extend({
  boostGroup: z.enum(["normal", "magna", "none"]),
}).strict();

const damageAmountTableAssignmentSchema = rateTableWithOptionalBoostSchema.extend({
  minimumWeaponLevel: z.number().int().positive().optional(),
}).strict();

const unlockSchema = weaponLevelSchema.optional();

const normalHpDependentTableSchema = skillAmountTableAssignmentSchema.extend({
  unlock: unlockSchema,
  boostGroup: z.literal("none").optional(),
}).strict();

const attackTableSchema = skillAmountTableAssignmentSchema.extend({
  unlock: unlockSchema,
  maximumSkillLevel: z.number().int().positive().optional(),
  exclusiveGroup: z.string().min(1).optional(),
  target: targetSchema,
}).strict();

const destroyerTierSchema = z.object({
  elementCode: z.string().min(1),
  tier: z.union([z.literal(2), z.literal(3)]),
}).strict();

const skillEntrySchema = z
  .object({
    skillId: z.string().min(1),
    name: z.string().min(1),
    description: z.string().min(1),
    effects: z.array(weaponSkillEffectSchema),
    gloryAmountTable: rateAmountTableAssignmentSchema.extend({
      tableId: z.enum(["glory-medium", "glory-big"]),
    }).strict().optional(),
    counterAmountTable: rateAmountTableAssignmentSchema.extend({
      tableId: z.enum(["clarity-small", "clarity-medium", "clarity-big"]),
      unlock: unlockSchema,
    }).strict().optional(),
    supplementalAmountTable: rateAmountTableAssignmentSchema.extend({
      tableId: z.enum(["tempering-small", "tempering-medium", "tempering-big", "crux-big"]),
      unlock: unlockSchema,
    }).strict().optional(),
    garrisonAmountTable: rateAmountTableAssignmentSchema.extend({
      tableId: z.enum(["garrison-small", "garrison-medium", "garrison-big"]),
      unlock: unlockSchema,
    }).strict().optional(),
    turnGrowthAmountTable: skillAmountTableAssignmentSchema.extend({
      tableId: z.enum(["progression-small", "progression-medium", "progression-big", "draconic-ex", "stormwyrm-abandon"]),
      unlock: unlockSchema,
    }).strict().optional(),
    preemptiveAmountTable: skillAmountTableAssignmentSchema.extend({
      tableId: z.enum(["preemptive-blade", "preemptive-wall"]),
    }).strict().optional(),
    normalAttackAmountTable: attackTableSchema.optional(),
    magnaAttackAmountTable: attackTableSchema.optional(),
    exAttackAmountTable: attackTableSchema.optional(),
    ultimaStrength: z.object({
      weaponKindCode: z.string().min(1),
      coefficient: z.number().finite().positive(),
    }).strict().optional(),
    normalStaminaAmountTable: normalHpDependentTableSchema.optional(),
    magnaStaminaAmountTable: skillAmountTableAssignmentSchema.optional(),
    normalEnmityAmountTable: z.union([
      normalHpDependentTableSchema,
      z.object({
        tableId: z.string().min(1),
        protagonistOnly: z.literal(true),
        boostGroup: z.literal("none"),
        minimumWeaponLevel: z.number().int().positive(),
      }).strict(),
    ]).optional(),
    magnaEnmityAmountTable: skillAmountTableAssignmentSchema.extend({
      unlock: unlockSchema,
    }).strict().optional(),
    normalHpAmountTable: skillAmountTableAssignmentSchema.extend({
      unlock: unlockSchema,
    }).strict().optional(),
    magnaHpAmountTable: skillAmountTableAssignmentSchema.extend({ unlock: unlockSchema }).strict().optional(),
    criticalRateAmountTable: rateAmountTableAssignmentSchema.extend({
      unlock: unlockSchema,
    }).strict().optional(),
    doubleAttackRateAmountTable: rateTableWithOptionalBoostSchema.extend({
      unlock: unlockSchema,
    }).strict().optional(),
    tripleAttackRateAmountTable: z.union([
      rateTableWithOptionalBoostSchema.extend({ unlock: unlockSchema, protagonistOnly: z.literal(true).optional() }).strict(),
      z.object({
        tableId: z.string().min(1), boostGroup: z.literal("none"), unlock: unlockSchema,
        protagonistOnly: z.literal(true).optional(), target: targetSchema,
      }).strict().refine(a => a.protagonistOnly || a.target),
    ]).optional(),
    healingCapAmountTable: rateAmountTableAssignmentSchema.extend({
      unlock: unlockSchema,
    }).strict().optional(),
    apotheosisAmountTable: rateAmountTableAssignmentSchema.optional(),
    empowermentAmountTable: skillAmountTableAssignmentSchema.extend({
      boostGroup: z.literal("evil"),
    }).strict().optional(),
    godblade: destroyerTierSchema.optional(),
    godshield: destroyerTierSchema.optional(),
    godstrike: z.object({
      elementCode: z.string().min(1),
      incomingElementCode: z.string().min(1),
      targetSkillNamePrefixes: z.array(z.string().min(1)).min(1),
    }).strict().optional(),
    debuffResistanceAmountTable: rateAmountTableAssignmentSchema.extend({
      unlock: unlockSchema,
    }).strict().optional(),
    elementalReductionAmountTable: skillAmountTableAssignmentSchema.extend({
      incomingElementCode: z.string().min(1),
      boostGroup: z.literal("none"),
      unlock: weaponLevelSchema,
    }).strict().optional(),
    normalOnlyDamageCapAmountTable: skillAmountTableAssignmentSchema.extend({
      boostGroup: z.literal("none"),
      unlock: unlockSchema,
    }).optional(),
    normalOnlyDamageDealtAmountTable: damageAmountTableAssignmentSchema.optional(),
    chargeDamageAmountTable: damageAmountTableAssignmentSchema.optional(),
    chargeDamageCapAmountTable: damageAmountTableAssignmentSchema.optional(),
    abilityDamageCapAmountTable: damageAmountTableAssignmentSchema.optional(),
    unsupportedMinLevel: z.number().int().positive().optional(),
    unsupportedMainWeaponMinLevel: z.number().int().positive().optional(),
    unsupportedEffects: z.array(z.string().min(1)).min(1).optional(),
    ...sourceFields,
  })
  .strict();

const skillsFileSchema = z
  .object({
    schemaVersion: z.literal(1),
    skills: z.array(skillEntrySchema),
  })
  .strict();

const skillAmountTablesFileSchema = z
  .object({
    schemaVersion: z.literal(1),
    tables: z.array(
      z.object({
        tableId: z.string().min(1),
        values: z.array(z.object({
          skillLevel: z.number().int().min(1).max(99),
          amountPercent: z.number().finite(),
        }).strict()).min(1),
        ...sourceFields,
      }).strict(),
    ),
  })
  .strict();

const hpDependentAmountTablesFileSchema = z
  .object({
    schemaVersion: z.literal(1),
    tables: z.array(
      z.object({
        tableId: z.string().min(1),
        hpDependentCurve: hpDependentCurveSchema,
        values: z.array(z.object({
          skillLevel: z.number().int().min(1).max(99),
          amountPercent: z.number().finite(),
        }).strict()).min(1),
        ...sourceFields,
      }).strict(),
    ),
  })
  .strict();

export interface IncrementalWeaponCatalog {
  schemaVersion: 1;
  weapons: Map<string, WeaponMasterCatalogEntry>;
  skills: Map<string, WeaponSkillCatalogEntry>;
}

export const destroyerStages = [
  { tier: 3, level: 200, godblade: "破壊の神刃III", godshield: "再生の神守III", attack: 35, pursuit: 20, hp: 30, chargePursuit: 10 },
  { tier: 2, level: 150, godblade: "破壊の神刃II", godshield: "再生の神守II", attack: 25, pursuit: 15, hp: 20, chargePursuit: 5 },
  { tier: 1, level: 100, godblade: "破壊の神刃", godshield: "再生の神守", attack: 25, pursuit: 15, hp: 20, chargePursuit: 5 },
] as const;

export function destroyerEffects(
  kind: "godblade" | "godshield", stage: typeof destroyerStages[number], elementCode: string, source: string,
): WeaponSkillEffectDefinition[] {
  const common = {
    elementCode, verificationStatus: "下書き" as const, source,
    activationCondition: { kind: "minimum-weapon-level" as const, level: stage.level },
    ...(stage.tier === 1 ? { protagonistOnly: true } : {}),
  };
  if (kind === "godshield") return [
    { ...common, kind: "normal-hp-up", amountPercent: stage.hp },
    { ...common, kind: "destruction-charge-pursuit", amountPercent: stage.chargePursuit },
  ];
  return [
    { ...common, kind: "ex-attack-up", amountPercent: stage.attack },
    { ...common, kind: "destruction-pursuit", amountPercent: stage.pursuit },
  ];
}

const catalogFiles = {
  weapons: catalogPath("weapons.v1.json"),
  skills: catalogPath("weapon-skills.v1.json"),
  normalAttack: catalogPath("weapon-skill-normal-attack-tables.v1.json"),
  normalHp: catalogPath("weapon-skill-normal-hp-tables.v1.json"),
  rates: catalogPath("weapon-skill-rate-tables.v1.json"),
  hpDependent: catalogPath("weapon-skill-hp-dependent-attack-tables.v1.json"),
};
const weaponCache = createMasterCache<IncrementalWeaponCatalog>();

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"));
}

function uniqueMap<T>(items: T[], getId: (item: T) => string, label: string): Map<string, T> {
  const result = new Map<string, T>();
  for (const item of items) {
    const id = getId(item);
    if (result.has(id)) throw new Error(`duplicate ${label} ID: ${id}`);
    result.set(id, item);
  }
  return result;
}

export function loadIncrementalWeaponCatalog(): IncrementalWeaponCatalog {
  const catalog = weaponCache(Object.values(catalogFiles), buildWeaponCatalog);
  return { ...catalog, weapons: new Map(catalog.weapons), skills: new Map(catalog.skills) };
}

function buildWeaponCatalog(): IncrementalWeaponCatalog {
  const weaponFile = weaponsFileSchema.parse(readJson(catalogFiles.weapons));
  const skillFile = skillsFileSchema.parse(readJson(catalogFiles.skills));
  const normalAttackTableFile = skillAmountTablesFileSchema.parse(
    readJson(catalogFiles.normalAttack),
  );
  const normalHpTableFile = skillAmountTablesFileSchema.parse(
    readJson(catalogFiles.normalHp),
  );
  const rateTableFile = skillAmountTablesFileSchema.parse(
    readJson(catalogFiles.rates),
  );
  const hpDependentTableFile = hpDependentAmountTablesFileSchema.parse(
    readJson(catalogFiles.hpDependent),
  );
  const weapons = uniqueMap(weaponFile.weapons, (weapon) => weapon.weaponId, "weapon");
  const normalAttackTables = uniqueMap(
    normalAttackTableFile.tables,
    (table) => table.tableId,
    "normal attack amount table",
  );
  const normalHpTables = uniqueMap(
    normalHpTableFile.tables,
    (table) => table.tableId,
    "normal HP amount table",
  );
  const rateTables = uniqueMap(rateTableFile.tables, (table) => table.tableId, "rate amount table");
  const hpDependentTables = uniqueMap(
    hpDependentTableFile.tables,
    (table) => table.tableId,
    "HP-dependent attack amount table",
  );
  const expandedSkills = skillFile.skills.map((skill): WeaponSkillCatalogEntry => {
    const {
      ultimaStrength,
      gloryAmountTable,
      counterAmountTable,
      supplementalAmountTable,
      garrisonAmountTable,
      turnGrowthAmountTable,
      preemptiveAmountTable,
      normalAttackAmountTable,
      magnaAttackAmountTable,
      exAttackAmountTable,
      normalStaminaAmountTable,
      magnaStaminaAmountTable,
      normalEnmityAmountTable,
      magnaEnmityAmountTable,
      normalHpAmountTable,
      magnaHpAmountTable,
      criticalRateAmountTable,
      doubleAttackRateAmountTable,
      tripleAttackRateAmountTable,
      healingCapAmountTable,
      apotheosisAmountTable,
      empowermentAmountTable,
      debuffResistanceAmountTable,
      elementalReductionAmountTable,
      normalOnlyDamageCapAmountTable,
      normalOnlyDamageDealtAmountTable,
      chargeDamageAmountTable,
      chargeDamageCapAmountTable,
      abilityDamageCapAmountTable,
      ...baseSkill
    } = skill;
    const assignments = [
      { kind: "damage-dealt-up" as const, assignment: empowermentAmountTable, tables: rateTables, label: "empowerment" },
      { kind: "weapon-garrison" as const, assignment: garrisonAmountTable, tables: rateTables, label: "garrison" },
      {
        kind: preemptiveAmountTable?.tableId === "preemptive-wall" ? "weapon-defense-up" as const : "normal-attack-up" as const,
        assignment: preemptiveAmountTable, tables: rateTables, label: "preemptive",
      },
      { kind: "ex-attack-up" as const, assignment: exAttackAmountTable, tables: normalAttackTables, label: "EX attack" },
      { kind: "magna-attack-up" as const, assignment: magnaAttackAmountTable, tables: normalAttackTables, label: "magna attack" },
      {
        kind: "normal-attack-up" as const,
        assignment: normalAttackAmountTable,
        tables: normalAttackTables,
        label: "normal attack",
      },
      {
        kind: "normal-stamina-up" as const,
        assignment: normalStaminaAmountTable,
        tables: hpDependentTables,
        label: "normal stamina",
      },
      {
        kind: "magna-stamina-up" as const,
        assignment: magnaStaminaAmountTable,
        tables: hpDependentTables,
        label: "magna stamina",
      },
      {
        kind: "normal-enmity-up" as const,
        assignment: normalEnmityAmountTable,
        tables: hpDependentTables,
        label: "normal enmity",
      },
      {
        kind: "magna-enmity-up" as const,
        assignment: magnaEnmityAmountTable,
        tables: hpDependentTables,
        label: "magna enmity",
      },
      {
        kind: "normal-hp-up" as const,
        assignment: normalHpAmountTable,
        tables: normalHpTables,
        label: "normal HP",
      },
      {
        kind: "magna-hp-up" as const,
        assignment: magnaHpAmountTable,
        tables: normalHpTables,
        label: "magna HP",
      },
      {
        kind: "critical-rate-up" as const,
        assignment: criticalRateAmountTable,
        tables: rateTables,
        label: "critical rate",
      },
      {
        kind: "double-attack-rate-up" as const,
        assignment: doubleAttackRateAmountTable,
        tables: rateTables,
        label: "double attack rate",
      },
      {
        kind: "triple-attack-rate-up" as const,
        assignment: tripleAttackRateAmountTable,
        tables: rateTables,
        label: "triple attack rate",
      },
      {
        kind: "healing-cap-up" as const,
        assignment: healingCapAmountTable,
        tables: rateTables,
        label: "healing cap",
      },
      {
        kind: "debuff-resistance-up" as const,
        assignment: debuffResistanceAmountTable,
        tables: rateTables,
        label: "debuff resistance",
      },
      {
        kind: "elemental-damage-reduction" as const,
        assignment: elementalReductionAmountTable,
        tables: rateTables,
        label: "elemental damage reduction",
      },
      {
        kind: "normal-only-damage-cap-up" as const,
        assignment: normalOnlyDamageCapAmountTable,
        tables: rateTables,
        label: "normal attack damage cap",
      },
      {
        kind: "normal-only-damage-dealt-up" as const,
        assignment: normalOnlyDamageDealtAmountTable,
        tables: rateTables,
        label: "normal attack damage amplification",
      },
      {
        kind: "charge-damage-up" as const,
        assignment: chargeDamageAmountTable,
        tables: rateTables,
        label: "charge damage",
      },
      {
        kind: "charge-damage-cap-up" as const,
        assignment: chargeDamageCapAmountTable,
        tables: rateTables,
        label: "charge damage cap",
      },
      {
        kind: "ability-damage-cap-up" as const,
        assignment: abilityDamageCapAmountTable,
        tables: rateTables,
        label: "ability damage cap",
      },
    ];
    const generatedEffects: WeaponSkillEffectDefinition[] = [];
    if (ultimaStrength) {
      const { weaponKindCode, coefficient } = ultimaStrength;
      const common = { target: { weaponKindCode }, exclusiveGroup: "ultima-strength", source: skill.source,
        verificationStatus: "下書き" as const };
      // Only these base ATK/HP rows have published values. Stamina has a separate formula.
      for (const [skillLevel, attack, hp] of [[10, 15, 10], [15, 20, 15], [20, 25, 20]]) {
        generatedEffects.push(
          { ...common, skillLevel, kind: "ex-attack-up", amountPercent: attack },
          { ...common, skillLevel, kind: "normal-hp-up", amountPercent: hp },
        );
      }
      for (let skillLevel = 1; skillLevel <= 20; skillLevel++) {
        generatedEffects.push({ ...common, skillLevel, kind: "normal-stamina-up",
          amountPercent: calculateStaminaAmountPercent(coefficient, skillLevel, 100),
          hpDependentCurve: { kind: "stamina", coefficient } });
      }
    }
    if (gloryAmountTable) {
      const { tableId, elementCode, boostGroup } = gloryAmountTable;
      const rows = tableId === "glory-big"
        ? [[1, 5.5, 1.2, 3], [10, 10, 4.8, 12], [15, 12.5, 6.8, 14.5]]
        : [[1, 2.5, 0.8, 1.8], [10, 7, 3.5, 9], [15, 9.5, 5, 11]];
      for (const [skillLevel, charge, cap, chain] of rows) {
        const common = { skillLevel, boostGroup, elementCode, source: skill.source, verificationStatus: "下書き" as const };
        generatedEffects.push(
          { ...common, kind: "charge-damage-up", amountPercent: charge },
          { ...common, kind: "charge-damage-cap-up", amountPercent: cap },
          { ...common, kind: "chain-burst-damage-up", amountPercent: chain },
          { ...common, kind: "chain-burst-cap-up", amountPercent: cap },
        );
      }
    }
    if (counterAmountTable) {
      const { tableId, elementCode, boostGroup, unlock } = counterAmountTable;
      const common = {
        elementCode, source: skill.source, verificationStatus: "下書き" as const,
        ...(unlock ? { activationCondition: { kind: "minimum-weapon-level" as const, ...unlock } } : {}),
      };
      const rows = {
        "clarity-small": [[1, 1], [10, 12], [15, 16], [20, 20]],
        "clarity-medium": [[1, 3.2], [10, 16], [15, 23.5]],
        "clarity-big": [[1, 6.5], [10, 20], [15, 30], [20, 35]],
      }[tableId];
      generatedEffects.push({ ...common, kind: "dodge-counter-rate-up", amountPercent: 3 });
      for (const [skillLevel, amountPercent] of rows) {
        generatedEffects.push({ ...common, kind: "dodge-counter-damage-up", boostGroup, skillLevel, amountPercent });
      }
    }
    if (supplementalAmountTable) {
      const { elementCode, boostGroup, tableId, unlock } = supplementalAmountTable;
      const common = {
        elementCode, boostGroup, source: skill.source, verificationStatus: "下書き" as const,
        ...(unlock ? { activationCondition: { kind: "minimum-weapon-level" as const, ...unlock } } : {}),
      };
      if (tableId === "crux-big") {
        for (let skillLevel = 1; skillLevel <= 15; skillLevel++) {
          generatedEffects.push({ ...common, skillLevel, kind: "charge-supplemental-damage", amountFlat: 30_000 + 5_000 * skillLevel });
        }
      } else {
        // Only documented SLv points. The rate and flat amount unlock together.
        const rows = {
          "tempering-small": [[1, 0.7, 5500], [10, 2.5, 10000], [15, 3.5, 12500]],
          "tempering-medium": [[1, 1, 9600], [10, 3.2, 15000], [15, 4.5, 18000]],
          "tempering-big": [[1, 1.3, 11000], [10, 4, 20000], [15, 5.5, 25000]],
        }[tableId];
        for (const [skillLevel, amountPercent, amountFlat] of rows) {
          generatedEffects.push({ ...common, skillLevel, kind: "ability-damage-cap-up", amountPercent },
            { ...common, skillLevel, kind: "ability-supplemental-damage", amountFlat });
        }
      }
    }
    if (skill.godstrike) {
      const { elementCode, incomingElementCode, targetSkillNamePrefixes } = skill.godstrike;
      const common = {
        elementCode, verificationStatus: "下書き" as const, source: skill.source,
        activationCondition: { kind: "skill-boost-range" as const, boostGroup: "any" as const,
          targetSkillNamePrefixes, minimumPercent: 280 },
      };
      return { ...baseSkill, effects: [
        { ...common, kind: "normal-only-damage-cap-up", amountPercent: 10 },
        { ...common, kind: "separate-normal-supplemental-damage", amountFlat: 20_000 },
        { ...common, kind: "elemental-superiority-damage-up", amountPercent: 30 },
        { ...common, kind: "elemental-damage-reduction", incomingElementCode, amountPercent: 30 },
      ] };
    }
    const destroyer = skill.godblade ?? skill.godshield;
    if (destroyer) {
      const kind = skill.godblade ? "godblade" : "godshield";
      const stage = destroyerStages.find(s => s.tier === destroyer.tier);
      if (!stage || stage[kind] !== skill.name || skill.effects.length || (skill.godblade && skill.godshield)) {
        throw new Error("Inconsistent Destroyer definition for " + skill.skillId);
      }
      return { ...baseSkill, effects: destroyerEffects(kind, stage, destroyer.elementCode, skill.source) };
    }
    if (apotheosisAmountTable) {
      const { boostGroup, elementCode, tableId } = apotheosisAmountTable;
      const amplification = rateTables.get(tableId);
      const majesty = normalAttackTables.get("normal-godmight-large");
      if (!amplification || !majesty) throw new Error("Missing Opus skill table for " + skill.skillId);
      const initial: WeaponSkillEffectDefinition[] = [];
      const upgraded: WeaponSkillEffectDefinition[] = [];
      const prefix = skill.name.split("神醒")[0];
      const magna = boostGroup === "magna";
      for (const { skillLevel, amountPercent } of amplification.values) {
        const base = majesty.values.find(v => v.skillLevel === skillLevel);
        if (!base) throw new Error("Missing Majesty SLv" + skillLevel);
        const common = { boostGroup, elementCode, skillLevel, verificationStatus: "下書き" as const, source: amplification.source };
        // Both ATK and HP rise by two points at Lv220. Lv230 adds amplification.
        for (const kind of [magna ? "magna-attack-up" : "normal-attack-up", magna ? "magna-hp-up" : "normal-hp-up"] as const) {
          const effect = { ...common, kind, amountPercent: base.amountPercent + 2 };
          if (skillLevel <= 20) {
            initial.push({ ...effect, amountPercent: base.amountPercent, source: majesty.source });
            upgraded.push(effect);
          }
          generatedEffects.push(effect);
        }
        generatedEffects.push({ ...common, kind: "damage-dealt-up", amountPercent });
      }
      const previous = { sourceKey: "skill1" as const, verificationStatus: "下書き" as const, source: amplification.source };
      return {
        ...baseSkill,
        opusMajesty: {
          initial: { ...previous, name: prefix + (magna ? "神威III" : "神威"), effects: initial },
          upgraded: { ...previous, name: prefix + (magna ? "神威IV" : "神威II"), effects: upgraded },
        },
        // Keep the source and verification of observed SLv25 rows.
        effects: generatedEffects.map(row => ({
          ...(baseSkill.effects.find(e => e.kind === row.kind && e.skillLevel === row.skillLevel) ?? row),
          activationCondition: { kind: "minimum-weapon-level" as const, level: 230 },
        })),
      };
    }
    if (turnGrowthAmountTable) {
      const { tableId, elementCode, unlock } = turnGrowthAmountTable;
      const table = rateTables.get(tableId);
      if (!table) throw new Error("Unknown turn growth table " + tableId);
      for (const { skillLevel, amountPercent } of table.values) {
        const common = {
          elementCode, skillLevel, amountPercent, verificationStatus: table.verificationStatus, source: table.source,
          ...(unlock ? { activationCondition: { kind: "minimum-weapon-level" as const, ...unlock } } : {}),
        };
        if (tableId === "stormwyrm-abandon") {
          for (const kind of ["double-attack-rate-up", "triple-attack-rate-up"] as const) {
            generatedEffects.push({ ...common, kind, boostGroup: "magna", turnGrowthCapPercent: amountPercent * 10 });
          }
        } else if (tableId === "draconic-ex") {
          generatedEffects.push({ ...common, kind: "ex-attack-up", turnGrowthCapPercent: 25, exclusiveGroup: "draconic-ex" });
        } else if (tableId === "progression-small") {
          const turnGrowthCapPercent = 7;
          let note = "土の進境は水の進境（2356）の増分・個別上限を適用した推定値。土は実測未確認";
          if (skill.skillId === "2356") {
            note = skillLevel === 1 || skillLevel === 15
              ? `水の進境SLv${skillLevel}。戦闘記録から上限${turnGrowthCapPercent}%と推定（${Math.ceil(turnGrowthCapPercent / amountPercent)}T到達）`
              : `水の進境SLv${skillLevel}。上限はSLv1・15から暫定流用`;
          }
          generatedEffects.push({ ...common, kind: "weapon-elemental-attack-up", boostGroup: "normal", turnGrowthCapPercent, note });
        } else {
          generatedEffects.push({ ...common, kind: "weapon-elemental-attack-up", boostGroup: "normal",
            turnGrowthCapPercent: tableId === "progression-big" ? 15 : 10 });
        }
      }
    }
    for (const { kind, assignment, tables, label } of assignments) {
      if (assignment === undefined) continue;
      const table = tables.get(assignment.tableId);
      if (table === undefined) {
        throw new Error(
          `weapon skill ${skill.skillId} references unknown ${label} amount table ${assignment.tableId}`,
        );
      }
      const preemptive = assignment === preemptiveAmountTable;
      const boostGroup = preemptive || kind === "ex-attack-up" ? "none" : "boostGroup" in assignment && assignment.boostGroup
        ? assignment.boostGroup
        : kind.startsWith("magna-") ? "magna" : "normal";
      generatedEffects.push(
        ...table.values
          .filter((value) => !baseSkill.effects.some(
            (effect) => effect.kind === kind && effect.skillLevel === value.skillLevel,
          ))
          .filter(value => !("maximumSkillLevel" in assignment) || value.skillLevel <= (assignment.maximumSkillLevel ?? Infinity))
          .map((value): WeaponSkillEffectDefinition => ({
            kind,
            ...("elementCode" in assignment ? { elementCode: assignment.elementCode } : {}),
            ...("protagonistOnly" in assignment && assignment.protagonistOnly ? { protagonistOnly: true } : {}),
            ...("incomingElementCode" in assignment ? { incomingElementCode: assignment.incomingElementCode } : {}),
            amountPercent: value.amountPercent,
            skillLevel: value.skillLevel,
            ...(boostGroup === "none" ? {} : { boostGroup }),
            ...(assignment === empowermentAmountTable ? { stackingCapPercent: EMPOWERMENT_CAP_PERCENT } : {}),
            ...("target" in assignment && assignment.target ? { target: assignment.target } : {}),
            ...("exclusiveGroup" in assignment && assignment.exclusiveGroup ? { exclusiveGroup: assignment.exclusiveGroup } : {}),
            ...("unlock" in assignment && assignment.unlock
              ? { activationCondition: { kind: "minimum-weapon-level" as const, ...assignment.unlock } }
              : {}),
            ...(preemptive ? { exclusiveGroup: "preemptive", activeThroughTurn: 8 } : {}),
            ...("minimumWeaponLevel" in assignment && assignment.minimumWeaponLevel !== undefined
              ? { activationCondition: { kind: "minimum-weapon-level" as const, level: assignment.minimumWeaponLevel } }
              : {}),
            ...("hpDependentCurve" in table
              ? {
                  hpDependentCurve:
                    table.hpDependentCurve as WeaponSkillEffectDefinition["hpDependentCurve"],
                }
              : {}),
            verificationStatus: table.verificationStatus,
            source: table.source,
            ...(table.confirmedAt === undefined ? {} : { confirmedAt: table.confirmedAt }),
          })),
      );
    }
    return { ...baseSkill, effects: [...baseSkill.effects, ...generatedEffects] };
  });
  const skills = uniqueMap(expandedSkills, (skill) => skill.skillId, "weapon skill");

  for (const weapon of weapons.values()) {
    for (const slot of weapon.skillSlots) {
      if (slot.upgrade && !skills.has(slot.upgrade.skillId)) {
        throw new Error("Unknown upgraded skill " + slot.upgrade.skillId + " for weapon " + weapon.weaponId);
      }
      if (!skills.has(slot.skillId)) {
        throw new Error(`weapon ${weapon.weaponId} references unknown skill ${slot.skillId}`);
      }
    }
  }

  return {
    schemaVersion: 1,
    weapons: weapons as Map<string, WeaponMasterCatalogEntry>,
    skills: skills as Map<string, WeaponSkillCatalogEntry>,
  };
}
