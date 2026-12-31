import { z } from "zod";

const counter = z.number().int().nonnegative().safe();
export const abilityProgressSchema = z.object({
  uses: counter,
  linkUses: counter,
  damage: counter,
  longCooldownTurn: z.number().int().positive().optional(),
}).strict().refine(p => p.linkUses <= p.uses, "リンク使用回数がアビリティ使用回数を超えています");

export const partyAbilityProgressSchema = z.record(z.string().regex(/^[1-5]$/), abilityProgressSchema);
export type AbilityProgress = z.infer<typeof abilityProgressSchema>;
type Owner = { abilityProgress?: Record<string, AbilityProgress> };

function progressFor(state: Owner, slot: number): AbilityProgress {
  const slots = state.abilityProgress ??= {};
  return slots[slot] ??= { uses: 0, linkUses: 0, damage: 0 };
}

// Commit once per successful cast, after calculating all hits with the previous bonuses.
export function recordAbilityUse(state: Owner & { turn: number }, slot: number, interval: number, link = false) {
  const progress = progressFor(state, slot);
  progress.uses++;
  if (link) progress.linkUses++;
  if (interval >= 10) progress.longCooldownTurn = state.turn;
  return progress;
}

// Damage depends on the selected roll. Automatic activations also contribute here.
export function recordAbilityDamage(state: Owner, slot: number, amount: number) {
  progressFor(state, slot).damage += amount;
}
