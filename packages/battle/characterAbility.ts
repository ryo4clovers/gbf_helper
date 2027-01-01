import { z } from "zod";
import { recordAbilityUse } from "@gbf/calculator/character/abilityProgress.js";
import { artifactValue } from "@gbf/calculator/character/characterArtifact.js";
import type { DeckCharacter } from "@gbf/calculator/types/index.js";
import type { BattleActionState } from "./battleActionGenerator.js";

// The button category is independent of the damage, recovery and debuffs it produces.
type Category = "damage" | "buff" | "debuff" | "healing" | "field";
export const ilsaCategories = ["buff", "damage", "buff"] as const;
const percent = z.number().int().min(4).max(20).multipleOf(4);
export const takenSchema = z.union([
  z.object({ source: z.literal("希望の奏"), percent: z.literal(20), remaining: z.literal(0),
    expiresOnTurn: z.number().int().positive() }).strict(),
  z.object({ source: z.literal("フェイタルチェイン"), percent: z.literal(20), remaining: z.number().int().min(1).max(30),
    expiresOnTurn: z.number().int().positive() }).strict(),
  z.object({ percent, remaining: z.number().int().min(1).max(2) }).strict(),
  z.object({ source: z.literal("valor"), percent: z.literal(30), remaining: z.number().int().min(1).max(20) }).strict(),
  z.object({ source: z.enum(["ダーク・ラプチャー","呪々相乗","五行封印","無双張手","練気圧倒","昇華されし戦技"]), percent: z.literal(30),
    remaining: z.number().int().min(1).max(18), expiresOnTurn: z.number().int().positive() }).strict()
    .refine(e => e.source === "五行封印" || e.remaining <= 6),
  z.object({ source: z.literal("酷刑"), percent: z.literal(10), remaining: z.number().int().min(1).max(20),
    expiresOnTurn: z.number().int().positive() }).strict(),
]);
export function takenSource(effect?: { source?: string; percent: number }) {
  return effect?.source === "valor" ? "シールド・オブ・ヴァラー" : effect?.source ?? "AF";
}

export const healingEchoesSchema = z.record(z.string().regex(/^[1-5]$/), percent);

// Called once after a validated manual cast, never once per hit or successful status.
export function recordCharacterCast(state: BattleActionState, actor: DeckCharacter, category: Category,
  interval: number, options: { link?: boolean; living?: number[]; immune?: boolean } = {}) {
  const progress = recordAbilityUse(state, actor.slot, interval, options.link);
  let note = "";
  if (category === "debuff") {
    const percent = artifactValue(actor, "debuff_ability_enemy_damage_taken_up");
    if (percent && options.immune) note = "AF・被ダメージUP無効";
    else if (percent && (state.artifactTaken?.percent ?? 0) > percent) note = takenSource(state.artifactTaken) + "の被ダメージUPを維持";
    else if (percent) {
      state.artifactTaken = { percent, remaining: 2 };
      note = "AF・敵の被ダメージ+" + percent + "%（2回）";
    }
  }
  if (category === "healing") {
    const percent = artifactValue(actor, "healing_ability_next_ally_echo");
    const target = actor.slot + 1;
    if (percent && options.living?.includes(target)) {
      const echoes = state.healingEchoes ??= {};
      echoes[target] = Math.max(echoes[target] ?? 0, percent);
      note = "AF・前衛" + target + "に自属性追撃" + echoes[target] + "%（1回）";
    } else if (percent) note = "AF・次の配置に生存中の味方なし";
  }
  return { progress, note };
}

const affected = new Set(["damage", "pursuit", "manual-ability", "automatic-ability", "fighter-ability", "charge-attack"]);
export function consumeTaken(owner: { artifactTaken?: z.infer<typeof takenSchema> }, kind: string, damage: number) {
  return affected.has(kind) && damage > 0 ? consumeTakenHits(owner, 1) : 0;
}

export function consumeTakenHits(owner: { artifactTaken?: z.infer<typeof takenSchema> }, hits: number) {
  const effect = owner.artifactTaken;
  if (!effect) return 0;
  if (effect.remaining && (effect.remaining -= hits) <= 0) delete owner.artifactTaken;
  return effect.percent;
}
