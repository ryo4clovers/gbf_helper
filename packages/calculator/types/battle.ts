import type { DeckSummonAura } from "./summon.js";

export interface EnemyTarget {
  slot: number;
  enemyId: string;
  nameJp?: string;
  nameEn?: string;
  level?: number;
  elementCode?: string;
  elementName?: string;
  currentHp?: number;
  maxHp?: number;
  alive?: boolean;
  chargeDiamonds?: number;
  maxChargeDiamonds?: number;
  hasModeGauge?: boolean;
  modeGauge?: number;
  /** `start.json` does not necessarily expose this; resolve it separately. */
  defense?: number;
  defenseSource?: "response" | "user-override";
}

export interface BattleSnapshot {
  schemaVersion: 1;
  questId?: string;
  turn?: number;
  isMultiBattle?: boolean;
  isTrialBattle?: boolean;
  waveCount?: number;
  currentWave?: number;
  enemies: EnemyTarget[];
  enemyPassiveEffectCount: number;
  fieldEffectCount: number;
  supportSummon?: BattleSupportSummon;
}

export interface BattleSupportSummon {
  masterId?: string;
  level?: number;
  transcendenceStage?: number;
  uncapLevel?: number;
  name?: string;
  elementCode?: string;
  auraName?: string;
  auraDescription?: string;
  isFriend?: boolean;
}

export interface ResolvedSupportSummon {
  masterId: string;
  transcendenceStage?: number;
  uncapLevel?: number;
  name: string;
  elementCode: string;
  aura: DeckSummonAura;
}
