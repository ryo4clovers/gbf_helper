import { type JsonRecord, asRecord, optionalString, optionalId, optionalNumber, optionalBoolean } from "./values.js";
import { z } from "zod";
import type { BattleSnapshot, EnemyTarget } from "../types/index.js";


const battleStartSchema = z
  .object({
    quest_id: z.unknown().optional(),
    turn: z.unknown().optional(),
    multi: z.unknown().optional(),
    is_trialbattle: z.unknown().optional(),
    battle: z
      .object({
        total: z.unknown().optional(),
        count: z.unknown().optional(),
      })
      .passthrough()
      .optional(),
    boss: z
      .object({
        param: z.array(z.record(z.unknown())),
      })
      .passthrough(),
    enemy_passive_effect: z.array(z.unknown()).optional(),
    field_effect: z.array(z.unknown()).optional(),
    supporter: z.record(z.unknown()).optional(),
  })
  .passthrough();

function normalizeEnemy(raw: JsonRecord, index: number): EnemyTarget {
  const path = `boss.param.${index}`;
  const enemyId = optionalId(raw.enemy_id, `${path}.enemy_id`);
  if (enemyId === undefined) throw new Error(`${path}.enemy_id is required`);
  const localizedName = asRecord(raw.name);

  return {
    slot: optionalNumber(raw.number, `${path}.number`) ?? index + 1,
    enemyId,
    nameJp: optionalString(localizedName?.ja ?? raw.name),
    nameEn: optionalString(localizedName?.en),
    level: optionalNumber(raw.Lv, `${path}.Lv`),
    elementCode: optionalString(raw.attr),
    elementName: optionalString(raw.attribute),
    currentHp: optionalNumber(raw.hp, `${path}.hp`),
    maxHp: optionalNumber(raw.hpmax, `${path}.hpmax`),
    alive: optionalBoolean(raw.alive, `${path}.alive`),
    chargeDiamonds: optionalNumber(raw.recast, `${path}.recast`),
    maxChargeDiamonds: optionalNumber(raw.recastmax, `${path}.recastmax`),
    hasModeGauge: optionalBoolean(raw.modeflag, `${path}.modeflag`),
    modeGauge: optionalNumber(raw.modegauge, `${path}.modegauge`),
  };
}

/**
 * Normalizes the enemy and battle state from a passively captured battle-start
 * response. Account and raid-instance identifiers are intentionally discarded.
 */
export function parseBattleStartResponse(input: unknown): BattleSnapshot {
  const parsed = battleStartSchema.parse(input);

  return {
    schemaVersion: 1,
    questId: optionalId(parsed.quest_id, "quest_id"),
    turn: optionalNumber(parsed.turn, "turn"),
    isMultiBattle: optionalBoolean(parsed.multi, "multi"),
    isTrialBattle: optionalBoolean(parsed.is_trialbattle, "is_trialbattle"),
    waveCount: optionalNumber(parsed.battle?.total, "battle.total"),
    currentWave: optionalNumber(parsed.battle?.count, "battle.count"),
    enemies: parsed.boss.param.map(normalizeEnemy),
    enemyPassiveEffectCount: parsed.enemy_passive_effect?.length ?? 0,
    fieldEffectCount: parsed.field_effect?.length ?? 0,
    supportSummon:
      parsed.supporter === undefined
        ? undefined
        : {
            masterId: optionalString(parsed.supporter.image_id)?.replace(/_.+$/, ""),
            name: optionalString(parsed.supporter.name),
            elementCode: optionalString(parsed.supporter.attribute),
            auraName: optionalString(parsed.supporter.protection_name),
            auraDescription: optionalString(parsed.supporter.protection)?.replace(/<br\s*\/?>/gi, " "),
            isFriend: optionalBoolean(parsed.supporter.friend, "supporter.friend"),
          },
  };
}
