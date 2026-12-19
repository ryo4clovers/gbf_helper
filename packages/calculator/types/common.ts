import type { SummonPosition } from "./summon.js";
import type { DamageModifier } from "./damage.js";

/** @deprecated Use `SummonPosition`; retained for compatibility with existing callers. */
export type EquipmentPosition = SummonPosition;

export interface DeckStats {
  attack?: number;
  hp?: number;
}

export interface AccountBonusSnapshot {
  ringOfDeath?: { hpEnabled: boolean; damageEnabled: boolean };
  divineStampBookEnabled?: boolean;
  schemaVersion: 1;
  modifiers: DamageModifier[];
  issues: string[];
}
