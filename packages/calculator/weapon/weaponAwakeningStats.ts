/** Flat awakening stats belong to equipment stats, never the weapon-skill multiplier. */
export function weaponAwakeningStatBonus(weapon: {
  awakening?: { formCode?: string; level?: number }; level?: number; uncapLevel?: number;
}, options?: {
  minimumWeaponLevel: number; minimumUncapLevel: number; maximumLevel: number;
  types: Array<{ formCode: string; gameFormCodes?: string[]; statBonuses?: Array<{ level: number; attack?: number; hp?: number }> }>;
}): { attack: number; hp: number } {
  const selection = weapon.awakening;
  if (!options || !selection?.formCode || selection.level === undefined) return { attack: 0, hp: 0 };
  const { formCode, level } = selection;
  const type = options.types.find(type => type.formCode === formCode || type.gameFormCodes?.includes(formCode));
  if (!type || !Number.isInteger(selection?.level) || selection.level < 1 || selection.level > options.maximumLevel
    || (weapon.level ?? 0) < options.minimumWeaponLevel
    || (weapon.uncapLevel !== undefined && weapon.uncapLevel < options.minimumUncapLevel)) return { attack: 0, hp: 0 };
  return (type.statBonuses ?? []).filter(bonus => bonus.level <= level)
    .reduce((sum, bonus) => ({ attack: sum.attack + (bonus.attack ?? 0), hp: sum.hp + (bonus.hp ?? 0) }), { attack: 0, hp: 0 });
}
