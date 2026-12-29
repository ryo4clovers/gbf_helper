import { stageLabel } from "../summon/supportSummonLevels.js";
import { windActors } from "../character/windSupport.js";
import { readFileSync } from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { KNOWLEDGE_BASE_PATH } from "@gbf/knowledge/constants.js";
import { mutinyIds } from "../weapon/weaponEventRules.js";
import { resolveWeaponChargeAttack } from "../weapon/weaponChargeAttack.js";
import { AUTOMATIC_ABILITY_PROFILES } from "../damage/ability/automaticAbilityDamage.js";
import { hasCharacterNormalAttackModel } from "../character/characterNormalAttack.js";
import type { WeaponMasterCatalogEntry, WeaponSkillCatalogEntry, SummonMasterCatalogEntry, WeaponSkillEffectKind, SummonAuraEffectDefinition } from "../types/index.js";

import { EFFECT_KIND_LABELS } from "@gbf/shared/weapon-effect-labels.mjs";
import { conditionLabel, weaponSkillFlow, type SkillFlow } from "./weaponSkillFlow.js";

const effectLabels: Readonly<Record<string, string>> = EFFECT_KIND_LABELS;
export const seriesLabels: Record<string, string> = {
  "1": "セラフィック",
  "2": "リミテッド",
  "3": "終末の神器",
  "5": "プライマルシリーズ",
  "7": "レガリア",
  "8": "マグナ",
  "13": "オメガウェポン",
  "14": "バハムート",
  "19": "英雄武器",
  "26": "アストラル",
  "29": "アンセスタル",
  "30": "新世界の礎",
  "31": "エニアド",
  "33": "マリス",
  "34": "メナス",
  "35": "ルミナスシリーズ",
  "37": "レヴァンス",
  "40": "ドラゴニック・オリジン",
  "42": "マグナ・リバース",
  "44": "破壊の標",
  "45": "禁禍武器"
};
export type ConnectionStatus = "connected" | "partial" | "unconnected" | "unknown";
export interface CatalogEffectCoverage {
  name: string;
  amounts?: string[];
  flow?: SkillFlow;
  structured: boolean;
  connection: "connected" | "unconnected" | "unknown";
  scope: string;
  verificationStatus: string;
  source?: string;
  confirmedAt?: string;
  evidence: string[];
  observation: "未確認" | "減衰設定のみ確認・全体未確認";
}
export interface CatalogCoverage {
  missing: string[];
  unknown: string[];
  effects: CatalogEffectCoverage[];
  connection: ConnectionStatus;
  source?: string;
  confirmedAt?: string;
  matrix?: Record<string, { status: "○" | "△" | "×" | "？" | "―"; reason: string }>;
}
export interface CatalogFacets {
  weaponKind: string[];
  series: string[];
  skills: string[];
  effectTypes: string[];
  race: string[];
  gender: string[];
  proficiency: string[];
}
export const emptyFacets = (): CatalogFacets => ({ weaponKind: [], series: [], skills: [], effectTypes: [], race: [], gender: [], proficiency: [] });

// Reviewed consumer paths, not a guess from the existence of an effect name.
// Connection means a calculation/output path exists; it does not assert measured accuracy.
export const weaponRoutes = {
  "magna-attack-up": "packages/calculator/damage/normal/normalAttackPowerCalculator.ts",
  "evil-attack-up": "packages/calculator/damage/normal/normalAttackPowerCalculator.ts",
  "normal-attack-up": "packages/calculator/damage/normal/normalAttackPowerCalculator.ts",
  "ex-attack-up": "packages/calculator/damage/normal/normalAttackPowerCalculator.ts",
  "special-ex-attack-up": "packages/calculator/damage/normal/normalAttackPowerCalculator.ts",
  "weapon-elemental-attack-up": "packages/calculator/damage/normal/normalAttackPowerCalculator.ts",
  "normal-stamina-up": "packages/calculator/damage/normal/hpDependentAttackCalculator.ts",
  "magna-stamina-up": "packages/calculator/damage/normal/hpDependentAttackCalculator.ts",
  "normal-enmity-up": "packages/calculator/damage/normal/hpDependentAttackCalculator.ts",
  "magna-enmity-up": "packages/calculator/damage/normal/hpDependentAttackCalculator.ts",
  "normal-hp-up": "packages/calculator/protagonist/protagonistHpCalculator.ts",
  "magna-hp-up": "packages/calculator/protagonist/protagonistHpCalculator.ts",
  "evil-hp-up": "packages/calculator/protagonist/protagonistHpCalculator.ts",
  "weapon-hp-down": "packages/calculator/protagonist/protagonistHpCalculator.ts",
  "battle-start-hp-damage": "packages/calculator/damage/common/battleHpCalculator.ts",
  "weapon-event": "packages/calculator/weapon/weaponSkillEvents.ts",
  "ability-accuracy-up": "packages/calculator/weapon/otherWeaponSkillCalculator.ts",
  "debuff-success-up": "packages/calculator/weapon/otherWeaponSkillCalculator.ts",
  "guaranteed-overskill-multi": "packages/calculator/weapon/weaponOverskills.ts",
  "turn-end-hp-damage": "packages/battle/battleTurn.ts",
  "double-attack-rate-up": "packages/calculator/damage/normal/multiattackRateCalculator.ts",
  "double-attack-rate-down": "packages/calculator/damage/normal/multiattackRateCalculator.ts",
  "triple-attack-rate-up": "packages/calculator/damage/normal/multiattackRateCalculator.ts",
  "critical-rate-up": "packages/calculator/damage/normal/criticalBodyDamageCalculator.ts",
  "normal-skill-boost": "packages/calculator/weapon/weaponEffectResolver.ts",
  "weapon-defense-down": "packages/calculator/damage/common/incomingDamageCalculator.ts",
  "weapon-defense-up": "packages/calculator/damage/common/incomingDamageCalculator.ts",
  "weapon-garrison": "packages/calculator/damage/common/incomingDamageCalculator.ts",
  "elemental-damage-reduction": "packages/calculator/damage/common/incomingDamageCalculator.ts",
  "arcarum-damage-cap-up": "packages/calculator/weapon/otherWeaponSkillCalculator.ts",
  "critical-damage-cap-up": "packages/calculator/weapon/otherWeaponSkillCalculator.ts",
  "normal-frame-damage-cap-up": "packages/calculator/damage/normal/normalAttackDamageCalculator.ts",
  "special-frame-damage-cap-up": "packages/calculator/damage/normal/normalAttackDamageCalculator.ts",
  "elemental-pursuit": "packages/calculator/damage/normal/normalAttackDamageCalculator.ts",
  "destruction-pursuit": "packages/calculator/damage/normal/normalAttackDamageCalculator.ts",
  "destruction-charge-pursuit": "packages/calculator/damage/ability/automaticAbilityDamage.ts",
  "healing-cap-up": "packages/calculator/weapon/otherWeaponSkillCalculator.ts",
  "debuff-resistance-up": "packages/calculator/weapon/otherWeaponSkillCalculator.ts",
  "dodge-counter-rate-up": "packages/calculator/weapon/otherWeaponSkillCalculator.ts",
  "dodge-counter-damage-up": "packages/calculator/weapon/otherWeaponSkillCalculator.ts",
  "damage-dealt-up": "packages/calculator/weapon/otherWeaponSkillCalculator.ts",
  "ability-damage-cap-up": "packages/calculator/weapon/otherWeaponSkillCalculator.ts",
  "ability-damage-up": "packages/calculator/weapon/otherWeaponSkillCalculator.ts",
  "chain-burst-damage-up": "packages/calculator/weapon/otherWeaponSkillCalculator.ts",
  "chain-burst-cap-up": "packages/calculator/weapon/otherWeaponSkillCalculator.ts",
  "weapon-multiplier-down": "packages/calculator/damage/normal/normalAttackPowerCalculator.ts",
  "petrification-immunity": "packages/calculator/weapon/otherWeaponSkillCalculator.ts",
  "charge-seal-immunity": "packages/calculator/weapon/otherWeaponSkillCalculator.ts",
  "battle-start-shield": "packages/calculator/damage/common/battleHpCalculator.ts",
  "passive-pursuit": "packages/calculator/damage/normal/weaponAttackSequence.ts",
  "guaranteed-triple-attack": "packages/calculator/damage/normal/weaponAttackSequence.ts",
  "battle-start-charge": "packages/battle/battleActionGenerator.ts",
  "turn-end-charge-ready": "packages/battle/battleActionGenerator.ts",
  "charge-bar-gain-up": "packages/calculator/damage/normal/weaponAttackSequence.ts",
  "charge-bar-gain-down": "packages/calculator/damage/normal/weaponAttackSequence.ts",
  "normal-attack-split": "packages/calculator/damage/normal/weaponAttackSequence.ts",
  "progressive-attack-split": "packages/calculator/damage/normal/weaponAttackSequence.ts",
  "charge-damage-up": "packages/calculator/weapon/otherWeaponSkillCalculator.ts",
  "charge-damage-cap-up": "packages/calculator/weapon/otherWeaponSkillCalculator.ts",
  "charge-supplemental-damage": "packages/calculator/weapon/otherWeaponSkillCalculator.ts",
  "critical-supplemental-damage": "packages/calculator/weapon/otherWeaponSkillCalculator.ts",
  "critical-damage-dealt-up": "packages/calculator/weapon/otherWeaponSkillCalculator.ts",
  "ability-supplemental-damage": "packages/calculator/weapon/otherWeaponSkillCalculator.ts",
  "supplemental-damage": "packages/calculator/weapon/otherWeaponSkillCalculator.ts",
  "normal-only-damage-cap-up": "packages/calculator/damage/normal/normalAttackSkillFrames.ts",
  "normal-only-damage-dealt-up": "packages/calculator/damage/normal/normalAttackSkillFrames.ts",
  "special-normal-damage-dealt-up": "packages/calculator/damage/normal/normalAttackSkillFrames.ts",
  "elemental-superiority-damage-up": "packages/calculator/damage/normal/normalAttackSkillFrames.ts",
  "neutral-foe-damage-up": "packages/calculator/damage/normal/normalAttackSkillFrames.ts",
  "multiattack-supplemental-damage": "packages/calculator/damage/normal/normalAttackSkillFrames.ts",
  "repeat-normal-supplemental-damage": "packages/calculator/damage/normal/normalAttackSkillFrames.ts",
  "normal-supplemental-damage": "packages/calculator/damage/normal/normalAttackSkillFrames.ts",
  "separate-normal-supplemental-damage": "packages/calculator/damage/normal/normalAttackSkillFrames.ts",
  "enemy-defense-ignore": "packages/calculator/damage/normal/normalAttackSkillFrames.ts",
  "special-ability-damage-cap-up": "packages/calculator/weapon/otherWeaponSkillCalculator.ts",
  "special-charge-damage-cap-up": "packages/calculator/damage/ability/automaticAbilityDamage.ts",
  "special-ability-damage-dealt-up": "packages/calculator/weapon/otherWeaponSkillCalculator.ts"
} satisfies Record<WeaponSkillEffectKind, string>;
export const summonRoutes = {
  "elemental-attack-up": "packages/calculator/damage/normal/normalAttackPowerCalculator.ts",
  "character-defense-up": "packages/calculator/damage/common/incomingDamageCalculator.ts",
  "character-attack-up": "packages/calculator/damage/normal/normalAttackPowerCalculator.ts",
  "normal-skill-boost": "packages/calculator/weapon/weaponEffectResolver.ts",
  "character-hp-up": "packages/calculator/summon/summonAuraEffectResolver.ts",
  "character-hp-down": "packages/calculator/summon/summonAuraEffectResolver.ts",
  "character-hp-flat": "packages/calculator/summon/summonAuraEffectResolver.ts",
  "damage-cap-up": "packages/calculator/summon/summonDamageEffects.ts",
  "damage-dealt-up": "packages/calculator/summon/summonDamageEffects.ts",
  "supplemental-damage": "packages/calculator/summon/summonDamageEffects.ts",
} satisfies Record<Exclude<SummonAuraEffectDefinition["kind"], "utility">, string>;
export const weaponEffectClasses = {
  "magna-attack-up": "攻撃力上昇（攻刃など）",
  "evil-attack-up": "攻撃力上昇（攻刃など）",
  "normal-attack-up": "攻撃力上昇（攻刃など）",
  "ex-attack-up": "攻撃力上昇（攻刃など）",
  "special-ex-attack-up": "攻撃力上昇（攻刃など）",
  "weapon-elemental-attack-up": "攻撃力上昇（攻刃など）",
  "normal-stamina-up": "渾身",
  "magna-stamina-up": "渾身",
  "normal-enmity-up": "背水",
  "magna-enmity-up": "背水",
  "normal-hp-up": "HP上昇（守護・神威など）",
  "magna-hp-up": "HP上昇（守護・神威など）",
  "evil-hp-up": "HP上昇（守護・神威など）",
  "weapon-hp-down": "HP減少・開幕ダメージ",
  "battle-start-hp-damage": "HP減少・開幕ダメージ",
  "weapon-event": "戦闘条件による発動",
  "ability-accuracy-up": "アビリティ命中確率UP",
  "debuff-success-up": "弱体成功率UP",
  "guaranteed-overskill-multi": "オーバースキル・マルチ確定",
  "turn-end-hp-damage": "毎ターンHP消費",
  "critical-rate-up": "技巧（クリティカル）",
  "double-attack-rate-up": "連撃（DA・TA）",
  "double-attack-rate-down": "連撃（DA・TA）",
  "triple-attack-rate-up": "連撃（DA・TA）",
  "weapon-defense-up": "防御力上昇",
  "weapon-defense-down": "基礎防御力低下",
  "weapon-garrison": "堅守（残HP依存の防御力上昇）",
  "elemental-damage-reduction": "属性ダメージ軽減",
  "arcarum-damage-cap-up": "ダメージ上限",
  "critical-damage-cap-up": "ダメージ上限",
  "normal-frame-damage-cap-up": "ダメージ上限",
  "special-frame-damage-cap-up": "ダメージ上限",
  "normal-only-damage-cap-up": "ダメージ上限",
  "ability-damage-cap-up": "ダメージ上限",
  "charge-damage-cap-up": "ダメージ上限",
  "special-ability-damage-cap-up": "ダメージ上限",
  "special-charge-damage-cap-up": "ダメージ上限",
  "damage-dealt-up": "与ダメージUP",
  "normal-only-damage-dealt-up": "与ダメージUP",
  "special-normal-damage-dealt-up": "与ダメージUP",
  "elemental-superiority-damage-up": "与ダメージUP",
  "neutral-foe-damage-up": "与ダメージUP",
  "multiattack-supplemental-damage": "与ダメージ上昇（固定加算）",
  "repeat-normal-supplemental-damage": "与ダメージ上昇（固定加算）",
  "special-ability-damage-dealt-up": "与ダメージUP",
  "charge-supplemental-damage": "与ダメージ上昇（固定加算）",
  "critical-supplemental-damage": "クリティカル時与ダメージ上昇",
  "critical-damage-dealt-up": "クリティカル時与ダメージUP",
  "ability-supplemental-damage": "与ダメージ上昇（固定加算）",
  "supplemental-damage": "与ダメージ上昇（固定加算）",
  "normal-supplemental-damage": "与ダメージ上昇（固定加算）",
  "separate-normal-supplemental-damage": "与ダメージ上昇（固定加算）",
  "elemental-pursuit": "追撃",
  "destruction-pursuit": "追撃",
  "destruction-charge-pursuit": "破壊属性奥義追撃",
  "enemy-defense-ignore": "敵防御無視",
  "ability-damage-up": "アビリティダメージUP",
  "chain-burst-damage-up": "チェインバーストダメージUP",
  "chain-burst-cap-up": "チェインバースト上限UP",
  "weapon-multiplier-down": "武器攻撃倍率減少",
  "petrification-immunity": "石化無効",
  "charge-seal-immunity": "奥義封印無効",
  "battle-start-shield": "戦闘開始時バリア",
  "passive-pursuit": "条件付き追撃",
  "guaranteed-triple-attack": "確定TA",
  "battle-start-charge": "開幕奥義ゲージUP",
  "turn-end-charge-ready": "ターン終了時奥義即時発動可能",
  "charge-bar-gain-up": "奥義ゲージ上昇量UP",
  "charge-bar-gain-down": "奥義ゲージ上昇量DOWN",
  "normal-attack-split": "通常攻撃分割",
  "progressive-attack-split": "攻撃順による通常攻撃分割",
  "charge-damage-up": "奥義ダメージUP",
  "normal-skill-boost": "スキル効果量強化",
  "healing-cap-up": "回復上限",
  "debuff-resistance-up": "弱体耐性",
  "dodge-counter-rate-up": "回避カウンター",
  "dodge-counter-damage-up": "回避カウンター"
} satisfies Record<WeaponSkillEffectKind, string>;
export function weaponEffectTypes(weapon: WeaponMasterCatalogEntry, skills: Map<string, WeaponSkillCatalogEntry>): string[] {
  return [...new Set(weapon.skillSlots.flatMap(slot => (skills.get(slot.skillId)?.effects ?? []).flatMap(effect => {
    const label = (weaponEffectClasses as Partial<Record<string, string>>)[effect.kind];
    return label ? [label] : [];
  })))];
}
export function aggregateConnection(effects: CatalogEffectCoverage[]): ConnectionStatus {
  if (!effects.length) return "unknown";
  const connected = effects.filter(effect => effect.connection === "connected").length;
  if (connected === effects.length) return "connected";
  if (connected) return "partial";
  return effects.some(effect => effect.connection === "unknown") ? "unknown" : "unconnected";
}
function description(name: string, scope: string, verificationStatus: string, source?: string): CatalogEffectCoverage {
  return { name, structured: false, connection: "unconnected", scope, verificationStatus, source, evidence: [], observation: "未確認" };
}
const battleEventScopes: Record<string, string> = {
  "321": "OD中のゲージ減少量に装備別の実測率を適用（全員と仮定）",
  "826": "OD中の主人公のゲージ削りに実測率を加算",
  "538": "被ターゲット回数と5Tの期限を追跡。実測したDA・敵対心を適用",
  "859": "敵トレハンLv別の実測DA率",
  "2882": "敵トレハンLv別の実測攻撃補正",
  "1275": "英勇・天聖・魔獄を選択。未装着では加算なし",
  "2654": "風・光の神撃・神技・神奥を選択。未装着では加算なし",
  "458": "通常攻撃後、主人公への単体通常攻撃を確率で回避反撃",
  "37": "回復タイプの回復量に同SLvの実測値を適用。未指定時はSLv10のみ10%増加。回復上限は変えないと仮定",
  "1831": "攻撃を休んだ風属性の生存前衛に次ターン攻撃大幅UP100%（1回）。ダメアビ消費と上限は暫定",
  "1930": "開幕と40hit達成後に1T攻撃大幅UP30%。発動前から稲妻Lv2なら風全体化してLv0に戻る。武器Lv220から反撃、240からリセット時再攻撃",
  "1836": "再攻撃中の火属性キャラは攻撃行動ごとに与ダメージから最大1900吸収",
  "486": "主人公への単体通常攻撃に対し別枠カットと加算しバリア消費前に判定（端数暫定）",
  "579": "主人公の実HP減少後に生存時のみ指定確率で反撃。単体通常攻撃1回が対象",
  "1053": "生存前衛ごとに基礎100、主人公に150加算して単体通常攻撃の対象を抽選",
  "497": "次ターン開始時に指定確率で主人公の解除可能な弱体を新しい順に1個回復",
  "537": "初回攻撃開始時に光キャラに弱体無効1回。木人の検証用弱体で消費",
  "1114": "主人公の通常攻撃後に10%で付与判定。防御10%DOWN、累積最大30%・180秒",
  "605": "主人公のターン末HPに反映", "638": "主人公のターン末HPに反映",
  "1080": "主人公のTA後、次の行動から累積", "1139": "主人公のTA後、次の行動から累積",
  "611": "回復アビ使用で光属性攻撃10%ずつ最大50%。全累積を7Tに更新（暫定）",
  "1009": "対応する再使用可能な主人公の手動ダメアビを2回発動。使用間隔は1回分",
  "1197": "風属性の攻撃対象が回避した時に本人を最大500回復。命中失敗・無効化は対象外",
  "1276": "ゲージ+30、次の登録済みコンパニオン奥義にダメージ+30%・上限+15%を1回",
  "1557": "修験の構えで主人公への単体通常攻撃を回避・反撃。5回、3T",
  "1558": "武芸Lvに応じてターン末に抽選し6hit（減衰候補）",
  "1827": "対応するディスペル系アビ使用時、水属性の使用者を回復",
  "2589": "コンチネンタル・テーラーの使用間隔を9Tから7Tに置換",
  "2590": "セイスヘイヴンに弱体耐性DOWN180秒・命中率DOWN3T。付与前の耐性で個別判定",
  "3015": "短剣ジョブの1アビに4hit・感電+2、アビ与ダメージと冴手3T（暫定）",
  "1662": "業火の刻印を自動集計し、5でターン末に1hit（減衰候補）と全員回復",
  "1663": "敵行動後HP80%以上で4hit（減衰候補）",
  "1755": "極光の刻印を自動集計し、5でターン末に全員ゲージ更新。倍率指定時は約63万型で試算",
  "1820": "主人公の実被害なしでターン末に4hit（単体敵・減衰候補）",
  "1830": "3の倍数ターン末に1hit（減衰候補）",
  "1828": "前衛の戦闘不能を累積し、生存中の闇属性キャラに適用",
  "1829": "被弾処理後に土属性の前衛ごとに強化を自動集計し、12個以上ならHPを回復（指定合計を優先）",
  "2353": "HP50%以上の通常攻撃後に6hit（減衰候補）と火傷+1（成功仮定）",
  "2588": "血の誓印を前衛別に自動判定しTA後1hit（減衰候補）",
  "2949": "実被害なしでターン末に強化1つ無効化。倍率・概算上限指定時は2hit試算",
  "3017": "通常攻撃後4hit（減衰候補）と感電+1・弱体耐性10%DOWN（最大30%、180秒）、開始時感電10で2行動",
  "3019": "感電10時の光通常攻撃で天譴加算、ターン末10消費で3hit後、翌1T被ダメージ20%UP（暫定）",
  "2354": "火傷Lv7以上でターン末に火属性キャラのHPとゲージを更新。主人公の回復補正は暫定",
  "2428": "攻撃開始時の敵CTを自動更新・指定して累積・持ち越し",
};

export function weaponSkillCoverage(skill: WeaponSkillCatalogEntry, includeAmounts = false): CatalogEffectCoverage[] {
  const effects: CatalogEffectCoverage[] = [];
  // Group SLv alternatives: one semantic kind per skill, retain the coverage range.
  const groups = new Map<string, typeof skill.effects>();
  for (const effect of skill.effects) groups.set(effect.kind, [...(groups.get(effect.kind) ?? []), effect]);
  for (const [kind, definitions] of groups) {
    const route = (weaponRoutes as Partial<Record<string, string>>)[kind];
    const levels = [...new Set(definitions.flatMap(effect => effect.skillLevel === undefined ? [] : [effect.skillLevel]))].sort((a, b) => a - b);
    effects.push({ name: `${skill.name}: ${effectLabels[kind] ?? kind}`, structured: true, connection: route ? "connected" : "unknown",
      ...(includeAmounts ? { flow: weaponSkillFlow(definitions), amounts: definitions.flatMap(e => {
        const value = e.amountFlat ?? (e.amountPercent === undefined ? undefined : e.amountPercent + "%");
        return value === undefined ? [] : [(e.skillLevel === undefined ? "" : "SLv" + e.skillLevel + " ") + value];
      }) } : {}),
      scope: [!route ? "消費経路未調査"
        : kind === "weapon-event" ? battleEventScopes[skill.skillId] ??
          (mutinyIds.includes(skill.skillId) ? "主人公の被弾で累積し、再被弾がなければ3ターン後に失効"
            : "状態を指定した単発計算。戦闘中の自動発動・持ち越しは未対応")
        : kind.startsWith("dodge-counter-") ? "合算発動率で対象属性の前衛が単体通常攻撃を回避し、1回反撃。行動未対応の仲間は反撃ダメージ未加算。反撃倍率・ゲージは暫定"
        : kind === "ability-accuracy-up" ? "対応アビリティ由来の弱体の成功判定に加算（通常攻撃の発動率には不使用）"
        : kind === "debuff-resistance-up" ? "木人の検証用弱体に対する主人公の耐性判定"
        : kind === "healing-cap-up" ? "武器の割合回復に適用。吸収・回避時の固定回復は補正対象外と仮定"
        : "編成→計算出力（対応する攻撃・行動モデルに限定）", levels.length ? `登録SLv: ${levels.join(", ")}` : "SLv指定なし",
        ...new Set(definitions.flatMap(effect => [effect.mainWeaponOnly ? "メイン装備限定" : "", effect.protagonistOnly ? "主人公限定" : "",
          effect.turnGrowthCapPercent !== undefined ? "経過ターンで増加（1ターン目から適用）" : "",
          effect.target === "primal-or-mc" ? "主人公・星晶獣限定" :
            effect.target && "characterSlot" in effect.target ? `主人公を含めて${effect.target.characterSlot + 1}番目` :
            effect.target && "characterType" in effect.target ? effect.target.characterType + "タイプ限定" :
            effect.target && "race" in effect.target ? effect.target.race + "限定" :
            effect.target ? `得意武器限定（武器種ID ${effect.target.weaponKindCode}）` : "",
          effect.fridayAfternoonOnly ? "金曜15時〜24時未満（日本時間）" : "",
          effect.activationCondition ? `発動条件: ${conditionLabel(effect.activationCondition)}` : "", effect.note ?? ""]).filter(Boolean))].join(" / "),
      verificationStatus: definitions.every(effect => (effect.verificationStatus ?? skill.verificationStatus) === "検証済み") ? "検証済み" : "下書き",
      source: [...new Set(definitions.map(effect => effect.source ?? skill.source))].join(" / "),
      confirmedAt: definitions.every(effect => effect.confirmedAt === definitions[0].confirmedAt) ? definitions[0].confirmedAt : undefined,
      evidence: route ? ["packages/calculator/deck/calculatorDeckResolver.ts", "packages/calculator/weapon/weaponEffectResolver.ts", route,
        ...(["1831","1930"].includes(skill.skillId)
          ? ["packages/battle/weaponAssassin.ts", "packages/battle/battleTurn.ts", "packages/calculator/damage/common/articleBaseDamageCalculator.ts",
            "packages/calculator/damage/normal/normalAttackDamageCalculator.ts", "packages/calculator/damage/ability/automaticAbilityDamage.ts"] : []),
        ...(["1662","1755","1829"].includes(skill.skillId)
          ? ["packages/battle/weaponBuffs.ts", "packages/battle/weaponAbilityCasts.ts", "packages/battle/battleActionGenerator.ts"] : []),
        ...(["37","605","638","1662","1827","1829","2354"].includes(skill.skillId) || kind === "healing-cap-up"
          ? ["packages/calculator/weapon/weaponRecovery.ts"] : []),
        ...(skill.skillId === "1836" ? ["packages/battle/battleTurn.ts", "apps/web/battle/simulation.ts"] : []),
        ...(["497","537","1114","2590","3015","3017","3019"].includes(skill.skillId) || ["ability-accuracy-up","debuff-resistance-up","debuff-success-up"].includes(kind)
          ? ["packages/battle/weaponDebuffs.ts", "packages/battle/battleDebuffs.ts"] : []),
        ...(["486","579","1053","1197"].includes(skill.skillId) || kind.startsWith("dodge-counter-")
          ? ["packages/battle/incomingAttack.ts"] : []),
        ...(kind.startsWith("dodge-counter-") || (kind === "weapon-event" && (battleEventScopes[skill.skillId] || mutinyIds.includes(skill.skillId)))
          ? ["packages/battle/weaponBattlePlan.ts", "packages/battle/battleState.ts"] : [])] : [], observation: "未確認" });
  }
  for (const unsupported of skill.unsupportedEffects ?? []) effects.push(description(`${skill.name}: ${unsupported}`, "未対応として登録された効果", skill.verificationStatus, skill.source));
  if (!groups.size && !skill.unsupportedEffects?.length) effects.push(description(skill.name, "説明のみ。計算用数値・効果が未登録", skill.verificationStatus, skill.source));
  return effects;
}

export function weaponCoverage(weapon: WeaponMasterCatalogEntry, skills: Map<string, WeaponSkillCatalogEntry>, skillCoverageCache = new Map<string, CatalogEffectCoverage[]>()): CatalogCoverage {
  const missing: string[] = [];
  const unknown: string[] = ["奥義・覚醒等を含む武器全体の効果網羅性と実測範囲は未確認"];
  if (!weapon.levelStats) missing.push("Lv別ATK/HPが未登録");
  if (!weapon.selectionDefaults) missing.push("選択時の初期値が未登録");
  const effects: CatalogEffectCoverage[] = [];
  for (const slot of weapon.skillSlots) {
    const skill = skills.get(slot.skillId);
    if (!skill) { missing.push(`スキルID ${slot.skillId} の詳細が未登録`); continue; }
    const cached = skillCoverageCache.get(skill.skillId);
    if (cached) { effects.push(...cached); continue; }
    const rows = weaponSkillCoverage(skill);
    skillCoverageCache.set(skill.skillId, rows);
    effects.push(...rows);
  }
  for (const skill of weapon.listedSkills ?? []) effects.push(description(skill.name, `説明のみ: ${skill.description}`, "下書き", weapon.source));
  const charge = resolveWeaponChargeAttack({ masterId: weapon.weaponId, level: weapon.selectionDefaults?.level, uncapLevel: weapon.selectionDefaults?.uncapLevel });
  if (charge) effects.push({ name: charge.name, structured: true, connection: "connected", scope: "戦闘画面・メイン武器・登録初期Lv/凸段階限定の奥義候補モデル。その他の段階は未確認", verificationStatus: "下書き", source: charge.source, evidence: ["packages/calculator/weapon/weaponChargeAttack.ts", "packages/battle/battleTurn.ts"], observation: "未確認" });
  if (!effects.length) unknown.push("スキル記録が空。正式なスキルなし／未収録を判別できません");
  return { missing, unknown, effects, connection: aggregateConnection(effects), source: weapon.source, confirmedAt: weapon.confirmedAt };
}
function basicAuraStage(summon: SummonMasterCatalogEntry): string {
  if (summon.auraOverrides?.some(o => o.transcendenceStage)) return "基本登録加護（超越⑤）";
  if (summon.auraMinimumLevel === undefined) return "基本登録加護（Lv/凸条件の限定登録なし。段階別の登録加護を優先）";
  return `基本登録加護（Lv${summon.auraMinimumLevel}以上${summon.selectionDefaults?.uncapLevel === undefined ? "・凸条件未登録" : `・${summon.selectionDefaults.uncapLevel}凸以上`}。段階別の登録加護があればそちらを優先）`;
}
export function summonCoverage(summon: SummonMasterCatalogEntry): CatalogCoverage {
  const missing = summon.levelStats ? [] : ["Lv別ATK/HPが未登録"];
  const effects = [{ ...summon, stage: basicAuraStage(summon) }, ...(summon.auraOverrides ?? []).map(override => ({ ...override, stage: override.transcendenceStage ? stageLabel(override.transcendenceStage) : `${override.uncapLevel}凸${override.minimumLevel ? ` Lv${override.minimumLevel}以上` : ""}` }))].flatMap(stage => stage.auraEffects.map((effect): CatalogEffectCoverage => {
    const route = (summonRoutes as Partial<Record<string, string>>)[effect.kind];
    return { name: `${stage.stage}: ${effect.description}`, structured: effect.kind !== "utility", connection: effect.kind === "utility" ? "unconnected" : route ? "connected" : "unknown",
      scope: effect.kind === "utility" ? "説明のみ。計算への接続なし" : `編成→計算出力 / ${"activation" in effect ? ({ always: "メイン・サポート", "main-only": "メイン限定", "sub-only": "サブ限定" })[effect.activation] : ""}（属性・Lv・凸・編成条件に従う）`,
      verificationStatus: stage.verificationStatus, source: stage.source, confirmedAt: stage.confirmedAt,
      evidence: route ? ["packages/calculator/summon/summonCatalog.ts", "packages/calculator/deck/calculatorDeckResolver.ts", route] : [], observation: "未確認" };
  }));
  const all = [summon, ...(summon.auraOverrides ?? [])].flatMap(stage => stage.auraEffects);
  const auraCell = (position: "main" | "sub") => {
    const applicable = all.filter(effect => "activation" in effect && (position === "main" ? effect.activation !== "sub-only" : effect.activation === "sub-only"));
    return applicable.some(effect => (summonRoutes as Partial<Record<string, string>>)[effect.kind])
      ? { status: "△" as const, reason: `登録された数値効果の計算経路あり。説明文全体・全Lv/凸段階の網羅性は未確認。個別効果と発動条件を参照` }
      : { status: "？" as const, reason: "この位置の数値効果を確認できません。加護なし／説明のみ／未収録の判別は未確認" };
  };
  return { missing, unknown: ["召喚効果・全Lv/凸段階の網羅性と実測範囲は未確認"], effects, connection: aggregateConnection(effects), source: summon.source, confirmedAt: summon.confirmedAt,
    matrix: {
      stats: summon.levelStats ? { status: "△", reason: "Lv境界ATK/HPを登録し編成に接続。中間Lvは補間計算で実測未確認" } : { status: "×", reason: "Lv別ATK/HPが未登録。手動入力が必要" },
      main: auraCell("main"), sub: auraCell("sub"),
      call: { status: "×", reason: "召喚ダメージをカタログから計算する経路は未実装。ダメージのない召喚かどうかは未確認" },
    },
  };
}

// Split explicit parallel values only. Parenthetical caveats remain visible and are not reclassified.
export function parallelValues(value: unknown): string[] {
  if (typeof value !== "string" || !value.trim()) return [];
  return value.includes("(") || value.includes("（") ? [value.trim()] : value.split(/[・/／、]/).map(part => part.trim()).filter(Boolean);
}
export function characterCoverage(id: string, masterId?: string, styleId?: number, record?: { data: Record<string, unknown>; content: string }): { coverage: CatalogCoverage; facets: CatalogFacets } {
  const parsed = record ?? matter(readFileSync(path.join(KNOWLEDGE_BASE_PATH, "characters", id.split("-")[0], `${id}.md`), "utf8"));
  const data = parsed.data;
  const facets = emptyFacets();
  facets.race = parallelValues(data.race);
  facets.gender = parallelValues(data.gender);
  facets.series = parallelValues(data.series);
  const explicit = data.proficiency ?? data.weapon_proficiency;
  if (Array.isArray(explicit)) facets.proficiency = explicit.filter((value): value is string => typeof value === "string");
  else if (typeof explicit === "string") facets.proficiency = parallelValues(explicit);
  else if (typeof data.job_type === "string") {
    // Existing records explicitly encode type/proficiency, e.g. 攻撃/銃・弓 or 攻撃(銃・弓).
    const match = /^(?:攻撃|防御|回復|特殊|バランス)(?:タイプ)?(?:[/／]|[（(])([剣短槍斧杖銃格闘弓楽器刀・/／]+)[)）]?$/.exec(data.job_type);
    if (match) facets.proficiency = parallelValues(match[1]);
  }
  const missing = [["race", "種族"], ["gender", "性別"]].filter(([field]) => !facets[field as keyof CatalogFacets].length).map(([, label]) => `${label}が未登録`);
  const effects: CatalogEffectCoverage[] = [];
  const normal = masterId !== undefined && styleId !== 2 && hasCharacterNormalAttackModel(masterId);
  if (normal) effects.push({ name: "通常攻撃・対応済み固有補正", structured: true, connection: "connected", scope: "前衛・表示ATK等の入力が必要。通常攻撃の限定モデル", verificationStatus: "下書き", source: data.source, evidence: ["packages/calculator/character/characterNormalAttack.ts", "packages/calculator/deck/calculatorDeckResolver.ts"], observation: "未確認" });
  if (masterId === "3040611000" && styleId !== 2) effects.push({ name: "スコトゥスアルケー：武器スキル強化", structured: true, connection: "connected", scope: "前後列。通常/方陣の指定スキルのみ", verificationStatus: "下書き", source: data.source, evidence: ["packages/calculator/character/characterSkillBoosts.ts", "packages/calculator/weapon/weaponEffectResolver.ts"], observation: "未確認" });
  if (normal) for (const profile of Object.values(AUTOMATIC_ABILITY_PROFILES)) {
    if (profile.characterId !== masterId) continue;
    effects.push({ name: profile.name, structured: true, connection: "connected", scope: "戦闘画面の自動発動と単発計算。Lv80以上、発動条件・回数・状態入力が必要。減衰設定の確認は倍率・補正・丸めの実測一致ではありません", verificationStatus: "下書き", source: profile.source, evidence: ["packages/calculator/damage/ability/automaticAbilityDamage.ts", "packages/battle/battleActionGenerator.ts", "tests/unit/calculator/damage/automaticAbilityDamage.test.ts", "knowledge/abilities/damage-profiles.md（2026-10-04、キャラ詳細2件の減衰設定のみ）"], observation: profile.attenuationTableId ? "減衰設定のみ確認・全体未確認" : "未確認" });
  }
  for (const match of parsed.content.matchAll(/^###\s+((?:アビリティ\d+|奥義|EXアビリティ)[^\n]*)/gm)) {
    if (normal && masterId && Object.hasOwn(windActors, masterId) && match[1].startsWith("奥義")) {
      effects.push({ name: match[1], structured: true, connection: "connected", scope: "Lv80以上・戦闘の奥義と自動効果。手動アビリティと使用間隔の操作は対象外",
        verificationStatus: "下書き", source: data.source, evidence: ["packages/calculator/character/windCharge.ts", "packages/battle/battleActionGenerator.ts", "tests/unit/battle/weaponBattleEvents.test.mjs"], observation: "未確認" });
      continue;
    }
    const connected = masterId === "3040456000" && styleId !== 2 && /^(?:アビリティ[123]|奥義)/.test(match[1]);
    effects.push({ name: match[1], structured: connected, connection: connected ? "connected" : "unknown", scope: connected ? "戦闘画面の浴衣イルザ限定モデル。Lv80以上・候補減衰・成功前提" : "本文の説明を登録。効果ごとの接続は未調査", verificationStatus: "下書き", source: data.source, evidence: connected ? ["packages/calculator/character/ilsaBattleState.ts", "packages/calculator/character/ilsaDamage.ts", "packages/battle/battleTurn.ts"] : [], observation: "未確認" });
  }
  // Known models cover only an explicitly limited subset; never report entire characters as complete.
  effects.push({ name: "その他の固有効果・サポート", structured: false, connection: "unknown", scope: "全効果の対応関係は未調査。未入力を効果なしと扱いません", verificationStatus: data.status, evidence: [], observation: "未確認" });
  return { facets, coverage: { missing, unknown: [...(!facets.series.length ? ["シリーズ分類が未登録。正式なシリーズなし／未調査を判別できません"] : []), ...(!facets.proficiency.length ? [`得意武器の分類が未登録・未確認。元のタイプ表記: ${data.job_type ?? "未登録"}`] : []), "種族・性別は元データの分類を表示（分類の正確性は未確認）", "得意武器は専用項目またはタイプ欄の明示表記のみ", "実測範囲の台帳なし。個別のknowledge記録を参照"], effects, connection: aggregateConnection(effects), source: data.source } };
}
