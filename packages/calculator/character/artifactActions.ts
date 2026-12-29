import { z } from "zod";

const count = z.number().int().nonnegative().safe();
const singleEffects = ["amp", "supplemental", "echo", "cap", "split"] as const;
const skipEffects = ["attack", "defense", "charge", "ability", "multi"] as const;
const stacks = z.object({
  attack: count.max(4), defense: count.max(4), charge: count.max(5), ability: count.max(5), multi: count.max(5),
}).strict();
export const actionProgressSchema = z.object({
  hits: count, targetedTurns: count, lastTargetTurn: count.optional(),
  normalActions: count, chargeActions: count, skippedTurns: count,
  spentFlurry: z.boolean().optional(), spentEcho: z.boolean().optional(), sixReady: z.boolean().optional(),
  single: z.array(z.enum(singleEffects)).max(5).optional(), stacks: stacks.optional(),
}).strict();
export type ActionProgress = z.infer<typeof actionProgressSchema>;
export const partyActionProgressSchema = z.record(z.string().regex(/^[1-3]$/), actionProgressSchema);
type Owner = { actionProgress?: Record<string, ActionProgress> };

export function actionProgressFor(state: Owner, slot: number) {
  const slots = state.actionProgress ??= {};
  return slots[slot] ??= { hits: 0, targetedTurns: 0, normalActions: 0, chargeActions: 0, skippedTurns: 0 };
}

// Count target selection even when dodge or a barrier prevents HP loss.
export function recordTarget(state: Owner, slot: number, turn: number) {
  const progress = actionProgressFor(state, slot);
  if (progress.lastTargetTurn === turn) return;
  progress.lastTargetTurn = turn;
  progress.targetedTurns++;
}

export interface ActionRules {
  hitThreshold?: number;
  targetThreshold?: number;
  sixChance?: number;
  singleCount?: number;
  skipCount?: number;
}

export function actionBonuses(rules: ActionRules, progress?: ActionProgress) {
  const single = rules.singleCount ? progress?.single : undefined;
  const stacks = rules.skipCount ? progress?.stacks : undefined;
  const flurry = !!rules.hitThreshold && !progress?.spentFlurry && (progress?.hits ?? 0) >= rules.hitThreshold;
  const targeted = !!rules.targetThreshold && !progress?.spentEcho && (progress?.targetedTurns ?? 0) >= rules.targetThreshold;
  return {
    flurry, targeted,
    split: rules.sixChance && progress?.sixReady ? 6 : flurry ? 3 : single?.includes("split") ? 2 : 1,
    echo: targeted || single?.includes("echo") ? 20 : 0,
    amp: single?.includes("amp") ? 10 : 0, cap: single?.includes("cap") ? 10 : 0,
    supplemental: single?.includes("supplemental") ? 20_000 : 0,
    attack: (stacks?.attack ?? 0) * 10, defense: (stacks?.defense ?? 0) * 10,
    chargeDamage: (stacks?.charge ?? 0) * 10, chargeCap: (stacks?.charge ?? 0) * 5,
    abilityDamage: (stacks?.ability ?? 0) * 10, abilityCap: (stacks?.ability ?? 0) * 4,
    da: (stacks?.multi ?? 0) * 10, ta: (stacks?.multi ?? 0) * 4,
  };
}

type Mode = "normal" | "downside" | "upside";
export function draw<T>(pool: readonly T[], n: number, mode: Mode, random: () => number) {
  const choices = [...pool];
  if (n >= choices.length) return choices;
  if (mode !== "normal") return (mode === "upside" ? choices : choices.reverse()).slice(0, n);
  return Array.from({ length: n }, () => choices.splice(Math.floor(random() * choices.length), 1)[0]);
}

// Freeze the previous turn's buffs through the attack sequence, including double strikes.
export function finishActions(progress: ActionProgress, rules: ActionRules,
  events: readonly { kind: string; attackCount?: number }[], skipped: boolean, mode: Mode, random: () => number) {
  delete progress.single;
  for (const event of events) {
    if (event.kind === "charge-attack") progress.chargeActions++;
    if (event.kind !== "normal") continue;
    progress.normalActions++;
    if (event.attackCount === 1 && rules.singleCount) {
      const buffs = draw(singleEffects, rules.singleCount, mode, random);
      progress.single = [...new Set([...(progress.single ?? []), ...buffs])];
    }
  }
  if (!skipped) return;
  progress.skippedTurns++;
  if (!rules.skipCount) return;
  const stacks = progress.stacks ??= { attack: 0, defense: 0, charge: 0, ability: 0, multi: 0 };
  for (const key of draw(skipEffects, rules.skipCount, mode, random))
    stacks[key] = Math.min(key === "attack" || key === "defense" ? 4 : 5, stacks[key] + 1);
}
