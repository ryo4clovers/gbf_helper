import type { DamageModifier } from "../src/calculator/types.js";
export const RING_OF_DEATH_WARNING: string;
export interface RingOfDeathSettings { hpEnabled: boolean; damageEnabled: boolean; }
export function resolveRingOfDeathSettings(settings?: { items?: Record<string, { hpEnabled?: boolean; damageEnabled?: boolean }> },
  overrides?: { ringOfDeathHpEnabled?: boolean; ringOfDeathDamageEnabled?: boolean }): RingOfDeathSettings;
export function ringOfDeathDamageModifiers(enabled: boolean): DamageModifier[];
export function ringOfDeathDamagePercent(modifiers: DamageModifier[] | undefined, elementCode: string | undefined, enemyElementCode: string | undefined): number;
