import type { DeckCharacter } from "../types/index.js";

export const quirks = [
  { key: "fang", name: "幻麗の犀牙", effects: ["通常攻撃後に奥義ゲージ＋20%", "奥義でHPを30%消費し、TA率と追撃を強化",
    "敵の特殊技でHP回復・弱体解除・奥義性能強化", "アビリティ封印・奥義を温存できない"] },
  { key: "mallet", name: "幻麗の小槌", effects: ["開幕時に攻撃力がランダム変動", "開幕時に防御力がランダム変動",
    "開幕時に連撃率がランダム変動", "1アビで全ゲージ消費・ランダム効果"] },
  { key: "gem", name: "幻麗の玉石", effects: ["開幕時にHPを20%消費してバリア", "開幕時にガッツ",
    "瀕死でターン終了時に一度だけバリア", "瀕死時以外はバリア無効"] },
  { key: "lantern", name: "幻麗の明鉱", effects: ["武器スキルの得意武器条件を満たす", "武器スキルのタイプ条件を満たす",
    "武器スキルの種族条件を満たす", "自属性スキルエンハンス低下・開幕時に味方全体を弱体化"] },
  { key: "crest", name: "幻麗の紋章", effects: ["被弾で刻印を獲得・全属性5で極彩の幻紋", "幻紋中はターン終了時に全属性攻撃",
    "幻紋中は属性耐性を無視して弱点攻撃", "幻紋から5ターン後に無属性攻撃・強化解除・戦闘不能"] },
] as const;

export function getQuirk(member?: Pick<DeckCharacter, "artifact">) {
  const skills = member?.artifact?.skills;
  if (skills?.length !== 4) return;
  return quirks.find(q => q.effects.every((effect, i) => skills.some((s, j) =>
    (s.slot ?? j + 1) === i + 1 && s.name === effect && s.effectValue === q.name && s.skillId === "0")))?.key;
}
