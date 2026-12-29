import type { WeaponSkillEffectDefinition as Effect } from "../types/index.js";
import { EFFECT_KIND_LABELS } from "@gbf/shared/weapon-effect-labels.mjs";
import { garrisonDefensePercent } from "../damage/common/incomingDamageCalculator.js";

export function conditionLabel(condition: NonNullable<Effect["activationCondition"]>): string {
  if (condition.kind === "maximum-weapon-level") return `武器Lv${condition.level}以下`;
  if (condition.kind === "minimum-weapon-level") {
    const main = condition.allowMainWeapon ? "メイン装備または" : "";
    const uncap = condition.minimumUncapLevel === undefined ? "" : `${condition.minimumUncapLevel}凸以上・`;
    const overrides = Object.entries(condition.levelByWeaponId ?? {}).map(([id, level]) => `（${id} はLv${level}以上）`).join("");
    return `${main}${uncap}武器Lv${condition.level}以上${overrides}${condition.weaponIds ? "（対象武器ID " + condition.weaponIds.join("・") + " のみ）" : ""}`;
  }
  if (condition.kind === "minimum-same-weapon-kind-count") return `同じ武器種を${condition.count}本以上`;
  if (condition.kind === "minimum-active-skill-types") return `発動中の武器スキル${condition.count}種類以上`;
  const range = condition.maximumPercent === undefined
    ? `${condition.minimumPercent ?? 0}%以上`
    : `${condition.minimumPercent ?? 0}%〜${condition.maximumPercent}%`;
  return `${condition.requiresTranscendence ? "限界超越済み・" : ""}指定スキルの加護強化率 ${range}（${condition.targetSkillNamePrefixes.join(" / ")}）`;
}

const combat = {
  blind: "敵が暗闇", charmed: "敵が魅了", flare: "フレア中", "water-cut": "水属性ダメージカット中",
  break: "敵がブレイクまたは強襲状態", divinity: "攻撃者に天来", "red-heat": "敵が赤熱状態",
};
const pursuit = {
  triple: "TA時", third: "TAの3打目", petrified: "敵が石化", charmed: "敵が魅了", bounty: "敵のトレハンLvが1以上",
};
const boosts = { normal: "通常", magna: "方陣", evil: "禁呪" };

export interface SkillFlow {
  summary?: string;
  element?: string;
  enemyElement?: string;
  incomingElement?: string;
  conditions?: string;
  formula?: string;
  variables?: string;
  stacking?: string;
}

// Use an explicit registered level, not an extrapolated maximum or the last row in the file.
function skillSummary(rows: Effect[]) {
  const e = rows.reduce((a, b) => (a.skillLevel ?? 0) > (b.skillLevel ?? 0) ? a : b);
  if (rows.filter(r => r.skillLevel === e.skillLevel).length !== 1) return;
  const level = e.skillLevel ? `SLv${e.skillLevel}で` : "";
  if (e.kind === "battle-start-shield" && e.amountFlat !== undefined) {
    return `${level}耐久値${e.amountFlat.toLocaleString("ja-JP")}のバリアを付与（同属性は編成枠が最も前の1本のみ）`;
  }
  if (e.amountPercent === undefined || e.requiresHpObservation || e.requiresMultiattackObservation ||
      e.kind === "weapon-event" || e.pendulumCondition || e.amountPercentAtZeroHp !== undefined) return;
  const amount = `${e.amountPercent}%`;
  if (e.gridScaling?.kind === "same-weapon-kind-count" && e.kind === "special-ex-attack-up") {
    const limit = e.gridScaling.maximumCount ? `${e.gridScaling.maximumCount}本まで、` : "";
    return `${level}同じ武器種1本につきEX攻刃${amount}（${limit}特殊EX枠の合計上限80%）`;
  }
  if (e.gridScaling) return;
  if (e.kind === "normal-frame-damage-cap-up") return `${level}ダメージ上限が${amount}上昇（通常枠の合計上限20%）`;
  if (e.kind === "weapon-garrison") return `${level}残りHPが50%のとき、防御力が${Number(garrisonDefensePercent(e.amountPercent, 50).toFixed(6))}%上昇（加護なし）`;
  const label = (EFFECT_KIND_LABELS as Record<string, string>)[e.kind];
  if (!label) return;
  if (e.turnGrowthCapPercent !== undefined) return `${level}${label.replace(/UP$/, "")}が毎ターン${amount}ずつ上昇（最大${e.turnGrowthCapPercent}%）`;
  if (["normal-attack-up", "magna-attack-up", "ex-attack-up", "evil-attack-up"].includes(e.kind)) return `${level}攻撃力が${amount}上昇（${label}）`;
  if (e.kind === "normal-hp-up" || e.kind === "magna-hp-up" || e.kind === "evil-hp-up") return `${level}最大HPが${amount}上昇`;
  const hp = e.hpDependentCurve?.kind === "stamina" ? "HP100%時の" : e.hpDependentCurve?.kind === "enmity" ? "HP50%時の" : "";
  if (hp) return `${level}${hp}攻撃力が${amount}上昇（${label}）`;
  if (label.endsWith("UP")) return `${level}${label.slice(0, -2)}が${amount}上昇`;
  if (label.endsWith("DOWN")) return `${level}${label.slice(0, -4)}が${amount}低下`;
  return `${level}${label} ${amount}`;
}

// The directory groups SLv alternatives. Do not present one tier's rule as universal.
export function weaponSkillFlow(rows: Effect[]): SkillFlow {
  const common = (value: (row: Effect) => string | undefined) => {
    const first = value(rows[0]);
    return rows.every(row => value(row) === first) ? first : undefined;
  };
  return {
    summary: skillSummary(rows),
    element: common(e => e.elementCode),
    enemyElement: common(e => e.targetElementCode),
    incomingElement: common(e => e.incomingElementCode),
    conditions: common(e => [
      e.mainWeaponOnly && "メイン装備", e.protagonistOnly && "主人公のみ",
      e.target === "primal-or-mc" ? "主人公または星晶獣" : e.target && ("characterSlot" in e.target
        ? `主人公を含めて${e.target.characterSlot + 1}番目` : "characterType" in e.target ? e.target.characterType + "タイプ"
        : "race" in e.target ? e.target.race : `得意武器種ID ${e.target.weaponKindCode}`),
      e.activationCondition && conditionLabel(e.activationCondition),
      e.activeThroughTurn && `${e.activeThroughTurn}ターン目まで`,
      e.fridayAfternoonOnly && "金曜15時〜24時未満（日本時間）",
      e.combatCondition && combat[e.combatCondition], e.pursuitCondition && pursuit[e.pursuitCondition],
      e.requiresHpObservation && "SLv・残りHP率が実測と一致", e.requiresMultiattackObservation && "連撃率の実測値あり",
    ].filter(Boolean).join(" ／ ") || undefined),
    formula: common(formula),
    variables: common(variables),
    stacking: common(stacking),
  };
}

function variables(e: Effect) {
  const curve = e.hpDependentCurve;
  if (curve?.kind === "stamina") {
    const threshold = curve.levelStepAfter10 === undefined ? 15 : 10;
    return `残りHPは満タンで100。LはSLv${threshold}までSLvと同じで、以降は1レベルごとに${curve.levelStepAfter10 ?? 0.4}増加。残りHPが25%未満なら効果は0%。`;
  }
  if (curve?.kind === "enmity" || e.kind === "weapon-garrison") {
    return "x は失ったHPの割合。残りHPが75%なら x = 0.25。";
  }
}

function formula(e: Effect) {
  const boost = e.boostGroup ? ` × (1 ＋ ${boosts[e.boostGroup]}スキル強化率)` : "";
  const base = e.skillLevel === undefined ? "登録値" : "該当SLvの効果量";
  if (e.kind === "weapon-garrison") return `該当SLvの係数 × (4x − x³)${boost}`;
  if (e.hpDependentCurve?.kind === "enmity") return `HP50%時の効果量 × (1 ＋ 2x) × x${boost}`;
  if (e.hpDependentCurve?.kind === "stamina") {
    return `効果量(%) ＝ (2.1 ＋ (残りHP ÷ (${e.hpDependentCurve.coefficient} − L))^2.9)${boost}`;
  }
  if (e.turnGrowthCapPercent !== undefined) return `min(1ターンの効果量 × ターン数, ${e.turnGrowthCapPercent}%)${boost}`;
  if (e.gridScaling) {
    const grid = e.gridScaling;
    const count = grid.kind === "skill-name-prefix-weapon-count" ? `「${grid.prefix}」で始まるスキルを持つ武器の本数`
      : grid.maximumCount ? `min(同じ武器種の本数, ${grid.maximumCount})` : "同じ武器種の本数（自身を含む）";
    return `${base} × ${count}${boost}`;
  }
  if (e.amountFlatAtZeroHp !== undefined && e.amountFlat !== undefined && !boost) {
    return `切り上げ(${e.amountFlatAtZeroHp} ＋ (${e.amountFlat} − ${e.amountFlatAtZeroHp}) × 残りHP率)`;
  }
  if (e.kind === "battle-start-shield") return "戦闘開始時に該当SLvのバリアを付与";
  if (boost && !e.requiresHpObservation && !e.requiresMultiattackObservation &&
    !e.pendulumCondition && e.amountPercentAtZeroHp === undefined && e.amountPercent !== undefined &&
    !["normal-skill-boost", "weapon-event", "battle-start-hp-damage", "weapon-hp-down"].includes(e.kind)) {
    return base + boost;
  }
}

function stacking(e: Effect) {
  if (e.kind === "weapon-garrison") return "他の武器防御UPと合わせて最大400%";
  if (e.kind === "elemental-superiority-damage-up") return "条件を満たす武器の最大値だけを採用（上限30%）";
  if (e.kind === "battle-start-shield") return "同じ属性では編成枠が最も前の1本だけを採用";
  if (e.exclusiveGroup) return "同じ属性・効果・重複グループのうち最も高い値だけを採用";
  if (e.kind === "passive-pursuit") return "通常攻撃の各打で、同枠の追撃のうち最大値だけを採用";
  if (e.stackingCapPercent !== undefined) return `${e.kind === "normal-skill-boost" ? "同じスキルID" : "同枠"}の合計は最大${e.stackingCapPercent}%`;
  if (e.kind === "special-ex-attack-up") return "特殊EX攻刃の合計は最大80%";
  if (e.kind === "normal-frame-damage-cap-up") return "通常枠のダメージ上限上昇は合計20%まで";
  if (e.kind === "weapon-elemental-attack-up" && e.turnGrowthCapPercent !== undefined) return "進境の合計は最大75%";
}
