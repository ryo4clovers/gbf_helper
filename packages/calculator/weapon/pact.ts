// Shared with the data list's worked example. Other A-frame sources share the cap.
export const COMMON_SUPPLEMENTAL_CAP = 100_000;
export const PACT_HP_PERCENT = 1;
const pactSkillIds = new Set(["1788", "1789", "1790", "1791", "1792", "1793"]);

export function isPactSkill(id: string) {
  return pactSkillIds.has(id);
}

export function pactPerWeapon(maximum: number, enemyMaxHp?: number) {
  return enemyMaxHp === undefined ? maximum : Math.min(maximum, Math.ceil(enemyMaxHp * PACT_HP_PERCENT / 100));
}
