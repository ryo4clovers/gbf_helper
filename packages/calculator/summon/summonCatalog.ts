import { catalogPath } from "@gbf/shared/paths.mjs";
import { createMasterCache } from "../catalog/masterCache.js";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { legacySummonStage, stageCap, supportSummonLevels } from "./supportSummonLevels.js";
import type {
  BattleSnapshot,
  ResolvedSupportSummon,
  SummonMasterCatalogEntry,
} from "../types/index.js";

const auraEffectSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("damage-cap-up"), elementCode: z.string().min(1), amountPercent: z.number().finite().nonnegative(),
    activation: z.enum(["always", "main-only", "sub-only"]), stackingGroup: z.string().min(1), description: z.string().min(1),
    targetElementCode: z.string().min(1).optional(),
  }).strict(),
  z.object({
    kind: z.literal("damage-dealt-up"), elementCode: z.string().min(1), amountPercent: z.number().finite().nonnegative(),
    activation: z.enum(["always", "main-only", "sub-only"]), stackingGroup: z.string().min(1), description: z.string().min(1),
    targetElementCode: z.string().min(1).optional(),
  }).strict(),
  z.object({ kind: z.literal("supplemental-damage"), elementCode: z.string().min(1), amountFlat: z.number().finite().nonnegative(),
    activation: z.enum(["always", "main-only", "sub-only"]), stackingGroup: z.string().min(1), description: z.string().min(1),
    enemyMaxHpPercent: z.number().positive().max(100).optional(), minimumHpPercent: z.number().min(0).max(100).optional(),
  }).strict(),
  z
    .object({
      kind: z.literal("elemental-attack-up"),
      elementCode: z.string().min(1),
      amountPercent: z.number().finite(),
      activation: z.enum(["always", "main-only", "sub-only"]),
      requiredPartyCharacterIds: z.array(z.string().min(1)).min(1).optional(),
      stackingGroup: z.string().min(1).optional(),
      description: z.string().min(1),
    })
    .strict(),
  z
    .object({
      kind: z.literal("normal-skill-boost"),
      elementCode: z.string().min(1),
      amountPercent: z.number().finite(),
      boostGroup: z.enum(["normal", "magna", "evil"]).optional(),
      targetSkillNamePrefixes: z.array(z.string().min(1)).min(1),
      activation: z.enum(["always", "main-only", "sub-only"]),
      description: z.string().min(1),
    })
    .strict(),
  z
    .object({
      kind: z.enum(["character-attack-up", "character-defense-up"]),
      elementCode: z.string().min(1),
      amountPercent: z.number().finite(),
      activation: z.enum(["always", "main-only", "sub-only"]),
      description: z.string().min(1),
    })
    .strict(),
  z
    .object({
      kind: z.enum(["character-hp-up", "character-hp-down"]),
      elementCode: z.string().min(1),
      amountPercent: z.number().finite(),
      activation: z.enum(["always", "main-only", "sub-only"]),
      stackingGroup: z.string().min(1),
      description: z.string().min(1),
    })
    .strict(),
  z
    .object({
      kind: z.literal("character-hp-flat"),
      elementCode: z.string().min(1),
      amount: z.number().int().nonnegative(),
      activation: z.enum(["always", "main-only", "sub-only"]),
      description: z.string().min(1),
    })
    .strict(),
  z
    .object({
      kind: z.literal("utility"),
      description: z.string().min(1),
    })
    .strict(),
]);

const summonLevelStatsSchema = z
  .object({
    maximumLevel: z.number().int().min(1).max(250),
    points: z.array(
      z.object({
        level: z.number().int().min(1).max(250),
        uncapLevel: z.number().int().nonnegative(),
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

const summonCatalogSchema = z
  .object({
    schemaVersion: z.literal(1),
    summons: z.array(
      z
        .object({
          summonId: z.string().min(1),
          name: z.string().min(1),
          elementCode: z.string().min(1),
          rarityCode: z.string().min(1),
          auraName: z.string().min(1),
          callDescription: z.string().min(1).optional(),
          auraDescription: z.string().min(1),
          auraEffects: z.array(auraEffectSchema),
          auraMinimumLevel: z.number().int().positive().optional(),
          auraOverrides: z
            .array(
              z
                .object({
                  uncapLevel: z.number().int().nonnegative(),
                  minimumLevel: z.number().int().positive().optional(),
                  transcendenceStage: z.number().int().min(1).max(5).optional(),
                  auraDescription: z.string().min(1),
                  auraEffects: z.array(auraEffectSchema),
                  verificationStatus: z.enum(["検証済み", "下書き"]),
                  source: z.string().min(1),
                  confirmedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
                })
                .strict(),
            )
            .optional(),
          verificationStatus: z.enum(["検証済み", "下書き"]),
          source: z.string().min(1),
          confirmedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
          supportSelectable: z.boolean(),
          levelStats: summonLevelStatsSchema.optional(),
          selectionDefaults: z
            .object({
              level: z.number().int().positive(),
              uncapLevel: z.number().int().nonnegative(),
              plusMark: z.number().int().min(0).max(99),
              attack: z.number().int().nonnegative(),
              hp: z.number().int().nonnegative(),
            })
            .strict()
            .optional(),
        })
        .strict(),
    ),
  })
  .strict();

export interface IncrementalSummonCatalog {
  schemaVersion: 1;
  summons: Map<string, SummonMasterCatalogEntry>;
}

/** Optimus unlocks are independent of the stat level. Only old inputs need inference. */
export function resolveCatalogSummonAura(
  master: SummonMasterCatalogEntry,
  uncapLevel?: number,
  level?: number,
  transcendenceStage?: number,
): Pick<
  SummonMasterCatalogEntry,
  "auraDescription" | "auraEffects" | "verificationStatus" | "source" | "confirmedAt"
> & { unregistered?: boolean } {
  const selectedUncap = uncapLevel ?? master.selectionDefaults?.uncapLevel;
  if (selectedUncap === 6 && master.auraOverrides?.some(o => o.transcendenceStage != null)) {
    const stage = transcendenceStage ?? legacySummonStage(level);
    const unlocked = master.auraOverrides.filter(o => o.uncapLevel === 6 && o.transcendenceStage != null && o.transcendenceStage <= stage);
    if (!unlocked.length) throw new Error("超越段階に対応する加護がありません");
    return unlocked.reduce((best, o) => (o.transcendenceStage ?? 0) > (best.transcendenceStage ?? 0) ? o : best);
  }
  // Legacy Magna overrides use the unlocked level cap as their stage key.
  const selectedLevel = selectedUncap === 6 && transcendenceStage != null
    ? stageCap(transcendenceStage) : level ?? master.selectionDefaults?.level;
  const override = master.auraOverrides?.filter((candidate) => candidate.uncapLevel === selectedUncap
    && (candidate.minimumLevel === undefined || (selectedLevel !== undefined && selectedLevel >= candidate.minimumLevel)))
    .reduce<NonNullable<SummonMasterCatalogEntry["auraOverrides"]>[number] | undefined>((best, candidate) =>
      best === undefined || (candidate.minimumLevel ?? 0) > (best.minimumLevel ?? 0) ? candidate : best, undefined);
  if (override) return override;
  const defaults = master.selectionDefaults;
  if ((defaults && selectedUncap !== defaults.uncapLevel)
    || (selectedUncap === 6 && transcendenceStage != null && transcendenceStage < 5)
    || (master.auraMinimumLevel != null && selectedLevel != null && selectedLevel < master.auraMinimumLevel)) {
    const description = "この段階の加護は未登録";
    return { unregistered: true, auraDescription: description, auraEffects: [{ kind: "utility", description }],
      verificationStatus: "下書き", source: master.source };
  }
  return master;
}

// The six original Magna summons share thresholds. Catalog entries hold their Lv250 effects.
export const magnaSummons: ReadonlySet<string> = new Set(["2040020000", "2040027000", "2040028000", "2040034000", "2040046000", "2040047000"]);

function magnaAuraStages(master: SummonMasterCatalogEntry): NonNullable<SummonMasterCatalogEntry["auraOverrides"]> {
  const boost = master.auraEffects.find(effect => effect.kind === "normal-skill-boost");
  const attack = master.auraEffects.find(effect => effect.kind === "character-attack-up");
  if (!boost || !attack) throw new Error(`Missing Magna aura: ${master.summonId}`);
  const stages = [
    [0, 1, 50], [1, 1, 50], [2, 1, 50], [3, 1, 100], [4, 1, 120], [5, 1, 140],
    [6, 1, 140], [6, 210, 140], [6, 230, 150], [6, 240, 160],
  ] as const;
  return [...stages.map(([uncapLevel, minimumLevel, amountPercent]) => {
    const description = `スキル「${boost.targetSkillNamePrefixes[0]}」の効果が${amountPercent}%UP`;
    const auraEffects = [{ ...boost, amountPercent, description }, ...(minimumLevel >= 210 ? [attack] : [])];
    return {
      uncapLevel, minimumLevel, auraEffects,
      auraDescription: auraEffects.map(effect => effect.description).join(" / "),
      verificationStatus: "下書き" as const,
      source: "GameWith マグナ召喚石の限界超越・リヴァイアサンマグナ（記事431313、21713、2026-12-26参照）",
    };
  }), {
    uncapLevel: 6, minimumLevel: 250, auraDescription: master.auraDescription, auraEffects: master.auraEffects,
    verificationStatus: master.verificationStatus, source: master.source, confirmedAt: master.confirmedAt,
  }];
}

const summonCache = createMasterCache<IncrementalSummonCatalog>();

export function loadIncrementalSummonCatalog(): IncrementalSummonCatalog {
  const path = catalogPath("summons.v1.json");
  const catalog = summonCache([path], () => buildSummonCatalog(path));
  return { ...catalog, summons: new Map(catalog.summons) };
}

function buildSummonCatalog(path: string): IncrementalSummonCatalog {
  const file = summonCatalogSchema.parse(JSON.parse(readFileSync(path, "utf8")));
  const summons = new Map<string, SummonMasterCatalogEntry>();
  for (const summon of file.summons) {
    if (summons.has(summon.summonId)) throw new Error(`duplicate summon ID: ${summon.summonId}`);
    if (magnaSummons.has(summon.summonId)) summon.auraOverrides ??= magnaAuraStages(summon);
    const taboo = summon.auraEffects.find(effect => effect.kind === "normal-skill-boost" && effect.boostGroup === "evil");
    if (taboo?.kind === "normal-skill-boost") {
      const stages = summon.levelStats?.maximumLevel === 200 ? [40, 40, 40, 80, 100, 120] : [40, 40, 40, 80, 100];
      summon.auraOverrides ??= stages.map((amountPercent, uncapLevel) => {
        const description = `スキル「${taboo.targetSkillNamePrefixes[0]}」の効果が${amountPercent}%UP / 同属性の禁禍武器の退魔Lv合計1につき+${amountPercent / 40}%（最大${amountPercent * 1.5}%）`;
        return {
          uncapLevel, auraDescription: description, auraEffects: [{ ...taboo, amountPercent, description }],
          verificationStatus: "下書き" as const, source: summon.source,
        };
      });
    }
    summons.set(summon.summonId, summon);
  }
  return { schemaVersion: 1, summons };
}

/** Resolves the sanitized support summon from a battle snapshot. */
export function resolveBattleSupportSummon(
  battle: BattleSnapshot,
  catalog: IncrementalSummonCatalog = loadIncrementalSummonCatalog(),
): ResolvedSupportSummon | undefined {
  const masterId = battle.supportSummon?.masterId;
  if (masterId === undefined) return undefined;
  const master = catalog.summons.get(masterId);
  if (master === undefined || !master.supportSelectable) return undefined;
  const levels = supportSummonLevels(master, battle.supportSummon);
  const aura = resolveCatalogSummonAura(master, levels.uncapLevel, undefined, levels.transcendenceStage);
  return {
    masterId,
    ...levels,
    name: master.name,
    elementCode: master.elementCode,
    aura: {
      name: master.auraName,
      description: aura.auraDescription,
      effects: structuredClone(aura.auraEffects),
      verificationStatus: aura.verificationStatus,
      source: aura.source,
      confirmedAt: aura.confirmedAt,
    },
  };
}
