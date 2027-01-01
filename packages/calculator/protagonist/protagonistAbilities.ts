import type { FighterOriginState } from "./fighterOriginState.js";

export type AbilityFilter = "ex-damage" | "ex-debuff" | "ex-buff" | "ex-heal" | "limit" | "base";

export interface JobAbility { imageUrl?: string; id: string; name: string; category: "ex" | "limit" | "base"; filterCategory: AbilityFilter; description: string; minimumJobLevel?: number; minimumPerfectionProofLevel?: number; battleStatus: string; }

export interface JobAbilityConfig { fixed: { imageUrl?: string; id: string; name: string; minimumJobLevel: number; battleStatus: string }[]; freeSlots: number; caps: { ex: number; limit: number; base: number }; candidates: JobAbility[]; coverage: string; verificationStatus: string; evidence: string; observedOn: string; limitCapIncreaseLevel?: number; }

// Normalize the three provisional keys used before the 2026-12-31 observation.
export function normalizeAbilityId(id: string) {
  switch (id) {
    case "ranger-10": return "204601";
    case "ranger-30": return "204611";
    case "ranger-50": return "204621";
    default: return id;
  }
}
export const selectableAbilityId = /^\d{1,16}$/;

// Shared by formation, battle UI and the API. IDs refer to the existing action catalog.
export const FIGHTER_ACTION_IDS: Readonly<Record<string, string>> = Object.freeze({ "202071": "beast-fang", "200721": "ulfhedinn", "203961": "unlimited-boost" });

export function abilityIssue(ability: Partial<JobAbility>, protagonist: { jobLevel?: number; perfectionProofLevel?: number }): string {
  if (ability.minimumJobLevel && (protagonist.jobLevel ?? 1) < ability.minimumJobLevel)
    return `ジョブLv${ability.minimumJobLevel}が必要`;
  if (ability.minimumPerfectionProofLevel && (protagonist.perfectionProofLevel ?? 0) < ability.minimumPerfectionProofLevel)
    return `極致の証${ability.minimumPerfectionProofLevel}が必要`;
  return "";
}

export function abilityCaps(protagonist: { jobLevel?: number }, config: JobAbilityConfig): JobAbilityConfig["caps"] {
  return { ...config.caps, limit: config.limitCapIncreaseLevel && (protagonist.jobLevel ?? 1) < config.limitCapIncreaseLevel ? 2 : config.caps.limit };
}

export function validateAbilitySelection(protagonist: { abilityIds?: (string | null)[]; jobLevel?: number; perfectionProofLevel?: number }, config?: JobAbilityConfig): (string | null)[] {
  const selected = protagonist.abilityIds ?? [];
  if (!Array.isArray(selected) || selected.some(id => id !== null && (typeof id !== "string" || !selectableAbilityId.test(id))))
    throw new Error("主人公アビリティはaction IDまたはnullの配列で指定してください");
  if (!config) {
    if (selected.some(Boolean)) throw new Error("未登録ジョブのアビリティ候補は未確認です");
    return selected;
  }
  if (selected.length > config.freeSlots) throw new Error("主人公アビリティの選択枠数を超えています");
  const seen = new Set(), counts: Record<string, number> = {}, caps = abilityCaps(protagonist, config);
  for (const id of selected.filter(Boolean)) {
    if (seen.has(id)) throw new Error("主人公アビリティが重複しています");
    seen.add(id);
    const ability = config.candidates.find(a => a.id === id);
    if (!ability) throw new Error(`このジョブでは装備できないアビリティです: ${id}`);
    const issue = abilityIssue(ability, protagonist);
    if (issue) throw new Error(`${ability.name}: ${issue}`);
    counts[ability.category] = (counts[ability.category] ?? 0) + 1;
    if (counts[ability.category] > caps[ability.category]) throw new Error(`${ability.category}アビリティの装備上限を超えています`);
  }
  return selected;
}

// Used only for explicit UI job/level changes. Invalid JSON import is rejected, not silently fixed.
export function reconcileAbilitySelection(protagonist: { abilityIds?: (string | null)[]; jobLevel?: number; perfectionProofLevel?: number }, config?: JobAbilityConfig): { selected: (string | null)[]; removed: string[] } {
  const original = protagonist.abilityIds ?? [], selected: (string | null)[] = [];
  for (let slot = 0; slot < (config?.freeSlots ?? 0); slot++) {
    const id = original[slot] ?? null;
    try { validateAbilitySelection({ ...protagonist, abilityIds: [...selected, id] }, config); selected.push(id); }
    catch { selected.push(null); }
  }
  return { selected, removed: original.filter((id, i): id is string => !!id && selected[i] !== id) };
}

export function validateOriginLevels(jobLevel: number, lancerLevel = 0, fighter?: FighterOriginState) {
  if (jobLevel < 20 && lancerLevel > 0) throw new Error("神伝の槍手はジョブLv20で習得します");
  if (!fighter) return;
  if (jobLevel < 20 && fighter.toughness) throw new Error("アンリヴァルド・タフネスはジョブLv20で習得します");
  const a = fighter.abilities;
  if (jobLevel < 40 && Math.max(fighter.level, a?.weaponBurstLevel ?? 0) > 3) throw new Error("Lv40未満の闘心上限は3です");
  if (jobLevel < 50 && a && (a.loadout.length || a.endless || a.unlimitedPrepared || a.unlimitedUsed ||
      a.woolExpiresOnTurn || a.fangCapExpiresOnTurn || a.fangDebuffExpiresAt || a.fangCapObserved || a.fangDebuffObserved))
    throw new Error("オリファイの専用装備アビリティ状態はLv50のみです");
}

export function fighterLoadoutFromDeck(protagonist: { abilityIds?: (string | null)[]; jobId?: string; jobLevel?: number }): string[] | undefined {
  if (protagonist.abilityIds === undefined) return undefined;
  return protagonist.jobLevel === 50 && ["100501", "origin1-fighter-origin"].includes(protagonist.jobId ?? "")
    ? protagonist.abilityIds.flatMap(id => id && FIGHTER_ACTION_IDS[id] ? [FIGHTER_ACTION_IDS[id]] : []): [];
}
