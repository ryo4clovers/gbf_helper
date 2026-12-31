export const mechanicUnits = ["assault","bomber","tri","charge","power","break","guard","quick","heal","clear","hate","shield"] as const;
export const mechanicActions = ["attack","burst","weak","protect","aura","anti","energy","bomb"] as const;
export type MechanicUnit = typeof mechanicUnits[number];
export type MechanicAction = typeof mechanicActions[number];
type Frame = "パワー" | "テクニカル" | "サポート";
type Part = { name: string; energy: number };
export const units: Record<MechanicUnit, Part & { frame: Frame }> = {
  assault: { frame: "パワー", name: "アサルト", energy: 2 },
  bomber: { frame: "パワー", name: "ボマー", energy: 3 },
  tri: { frame: "パワー", name: "トライ", energy: 4 },
  charge: { frame: "パワー", name: "チャージ", energy: 3 },
  power: { frame: "テクニカル", name: "パワー", energy: 2 },
  break: { frame: "テクニカル", name: "ブレイク", energy: 2 },
  guard: { frame: "テクニカル", name: "ガード", energy: 3 },
  quick: { frame: "テクニカル", name: "クイック", energy: 2 },
  heal: { frame: "サポート", name: "ヒール", energy: 2 },
  clear: { frame: "サポート", name: "クリア", energy: 3 },
  hate: { frame: "サポート", name: "ヘイト", energy: 5 },
  shield: { frame: "サポート", name: "バリア", energy: 3 },
};
// A cost of zero spends all remaining energy, with at least one EN required.
export const maneuvers: Record<MechanicAction, Part & { frame?: Frame; category: "強化" | "ダメージ" | "弱体" }> = {
  attack: { frame: "パワー", name: "アタック", energy: 1, category: "ダメージ" },
  burst: { frame: "パワー", name: "バースト", energy: 5, category: "強化" },
  weak: { frame: "テクニカル", name: "ウィーク", energy: 3, category: "弱体" },
  protect: { frame: "テクニカル", name: "プロテクト", energy: 4, category: "強化" },
  aura: { frame: "サポート", name: "オーラ", energy: 2, category: "強化" },
  anti: { frame: "サポート", name: "アンチ", energy: 3, category: "強化" },
  energy: { name: "エナジー", energy: 0, category: "強化" },
  bomb: { name: "ボム", energy: 0, category: "ダメージ" },
};
export function availableManeuvers(unit: MechanicUnit) {
  return mechanicActions.filter(key => !maneuvers[key].frame || maneuvers[key].frame === units[unit].frame);
}
export const mechanicChips = ["none","tank","attack","defense","eco","power","multi","enhance","agility","tough","generator"] as const;
export type MechanicChip = typeof mechanicChips[number];
export const chips: Record<MechanicChip, { name: string; frame?: Frame }> = {
  none: { name: "なし" },
  tank: { name: "タンク（最大EN＋1）" },
  attack: { name: "アタック（攻撃）" },
  defense: { name: "ディフェンス（防御）" },
  eco: { name: "エコ（EN節約）" },
  power: { frame: "パワー", name: "パワー（アビダメ）" },
  multi: { frame: "パワー", name: "マルチ（連撃）" },
  enhance: { frame: "テクニカル", name: "エンハンス（弱体成功率）" },
  agility: { frame: "テクニカル", name: "アジリティ（回避率）" },
  tough: { frame: "サポート", name: "タフ（弱体耐性）" },
  generator: { frame: "サポート", name: "ジェネレート（奥義時EN回復）" },
};
export function availableChips(unit: MechanicUnit) {
  return mechanicChips.filter(key => !chips[key].frame || chips[key].frame === units[unit].frame);
}
export function validChips(unit: MechanicUnit, list: readonly MechanicChip[], tanks: number) {
  const allowed = availableChips(unit);
  return list.length <= 4 && list.filter(key => key === "tank").length === tanks &&
    list.every(key => allowed.includes(key) && (key === "none" || list.filter(other => key === other).length <= 2));
}
export function chipCount(part: { chips?: readonly MechanicChip[] } | undefined, key: MechanicChip) {
  return part?.chips?.filter(chip => chip === key).length ?? 0;
}

export function companionAction(parts?: { action?: MechanicAction; maneuver?: boolean }): MechanicAction {
  return parts?.action ?? (parts?.maneuver ? "energy" : "attack");
}
