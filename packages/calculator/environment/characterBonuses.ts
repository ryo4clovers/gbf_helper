import { CROSS_FATE_EPISODES, CROSS_FATE_REWARDS } from "./crossFate.js";

export interface CharacterBonuses {
  favoriteCharacterId?: string;
  completedCrossFateIds?: string[];
}

export const FAVORITE_BONUS = { attack: 250, hp: 100 } as const;

export function bonusCharacterId(character: { masterId: string; styleId?: number }) {
  return character.styleId === 2 ? character.masterId + ":2" : character.masterId;
}

export function isCharacterBonuses(value: unknown): value is CharacterBonuses {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const { favoriteCharacterId, completedCrossFateIds } = value as CharacterBonuses;
  return Object.keys(value).every(k => k === "favoriteCharacterId" || k === "completedCrossFateIds")
    && (favoriteCharacterId === undefined || (typeof favoriteCharacterId === "string" && /^30[234]\d{7}(:2)?$/.test(favoriteCharacterId)))
    && (completedCrossFateIds === undefined || (Array.isArray(completedCrossFateIds)
      && completedCrossFateIds.every(id => typeof id === "string" && Object.hasOwn(CROSS_FATE_EPISODES, id))
      && new Set(completedCrossFateIds).size === completedCrossFateIds.length));
}

export function characterBonusesFor(id: string, settings?: CharacterBonuses) {
  const favorite = settings?.favoriteCharacterId === id ? FAVORITE_BONUS : { attack: 0, hp: 0 };
  const crossFate = { attack: 0, hp: 0 };
  let count = 0;
  for (const episode of new Set(settings?.completedCrossFateIds)) {
    if (CROSS_FATE_EPISODES[episode]?.includes(id)) count++;
  }
  const rewards = CROSS_FATE_REWARDS[id]?.slice(0, count) ?? [];
  for (const reward of rewards) {
    if (reward === "skill") continue;
    if ("attack" in reward) crossFate.attack += reward.attack;
    else crossFate.hp += reward.hp;
  }
  return { favorite, crossFate, count, unlocksSkill: rewards.includes("skill") };
}
