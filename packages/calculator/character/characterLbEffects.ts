import type { CharacterLimitBonuses } from "../types/character.js";

// The two transcended damage-cap nodes share a label and icon but have different scales.
export const standardLb = [0, 5, 8, 10] as const;
export const damageLb = [0, 10, 15, 20] as const;
export const tradeAttack = [0, 900, 1300, 1500] as const;
export const extraLbTables = {
  弱体成功率: standardLb,
  回復性能: damageLb,
  ダメージ上限: standardLb,
  ダメージ上限小: [0, 1, 3, 5],
  奥義ダメージ特殊上限: standardLb,
  "攻撃UP/防御DOWN": tradeAttack,
  "防御UP/攻撃DOWN": damageLb,
  対ブレイク時攻撃: standardLb,
  モードゲージ減少量: standardLb,
  反射: [0, 2, 4, 5],
  回避: [0, 1, 2, 3],
  敵対心UP: standardLb,
  敵対心DOWN: [0, -3, -4, -5],
  カウンターの与ダメージ: damageLb,
  通常攻撃の与ダメージ: standardLb,
  アビリティの与ダメージ: [0, 10000, 30000, 50000],
  奥義の与ダメージ: [0, 50000, 100000, 150000],
} as const;
export type ExtraLb = keyof typeof extraLbTables;
export function extraLbKey(name: string, small = false): ExtraLb | undefined {
  if (small && name === "ダメージ上限") return "ダメージ上限小";
  return Object.hasOwn(extraLbTables, name) ? name as ExtraLb : undefined;
}

export function characterExtraLb(lb?: CharacterLimitBonuses) {
  const sum = (key: ExtraLb, table: readonly number[] = extraLbTables[key]) =>
    lb?.extraLevels?.[key]?.reduce((total, level) => total + table[level], 0) ?? 0;
  return {
    attack: sum("攻撃UP/防御DOWN") - sum("防御UP/攻撃DOWN", tradeAttack),
    defense: sum("防御UP/攻撃DOWN") - sum("攻撃UP/防御DOWN", damageLb),
    accuracy: sum("弱体成功率"), healing: sum("回復性能"),
    cap: sum("ダメージ上限") + sum("ダメージ上限小"), specialChargeCap: sum("奥義ダメージ特殊上限"),
    breakAttack: sum("対ブレイク時攻撃"), modeCut: sum("モードゲージ減少量"),
    reflect: sum("反射"), dodge: sum("回避"), hostility: sum("敵対心UP") + sum("敵対心DOWN"),
    counterAmp: sum("カウンターの与ダメージ"), normalAmp: sum("通常攻撃の与ダメージ"),
    abilitySupplemental: sum("アビリティの与ダメージ"), chargeSupplemental: sum("奥義の与ダメージ"),
  };
}
