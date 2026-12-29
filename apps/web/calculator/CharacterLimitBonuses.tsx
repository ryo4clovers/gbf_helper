import { extraLbKey, extraLbTables, tradeAttack, type ExtraLb } from "@gbf/calculator/character/characterLbEffects.js";
import * as React from "react";
import { Info } from "lucide-react";
import { CharacterSection } from "./CharacterSection";
import type { CharacterLimitBonuses } from "@gbf/calculator/types/character.js";
import { ANILA, GRIMNIR, NARMAYA } from "@gbf/calculator/character/windSupport.js";
import {
  abilityCapByStars, attackByStars, attackTotal, criticalByStars, elementAttackByStars, hpByStars,
  standardLb, damageLb, reductionLb, counterGaugeLb, anilaCooldownChance,
  overdriveAttackByStars, doubleAttackByStars, tripleAttackByStars,
} from "@gbf/calculator/character/characterLimitBonuses.js";
import { characterLbField, elementalLbKind, flatLbTotal, initialLbStars, type CharacterLBLayout } from "@gbf/calculator/character/characterLbSlots.js";
import { CHARACTER_STAT_PROFILES } from "@gbf/calculator/character/characterDisplayedStats.js";
import { characterMultiattackMode } from "@gbf/calculator/character/characterMultiattack.js";
import { BonusField } from "./BonusField";

type Key = Exclude<keyof CharacterLimitBonuses, "elementalLevels" | "extraLevels">;
type Node = { key: Key; label: string; values?: readonly number[]; description?: string; shortName?: string };
const attack: Node = { key: "attackLevels", label: "攻撃力", values: attackByStars };
const defense: Node = { key: "defenseLevels", label: "防御力", values: standardLb };
const hp: Node = { key: "hpFlatBonus", label: "HP", values: hpByStars };
const critical: Node = { key: "criticalLevels", label: "クリティカル", values: criticalByStars };
const reduction: Node = { key: "earthReductionLevel", label: "土属性軽減", values: reductionLb };
const stamina: Node = { key: "staminaLevel", label: "渾身" };
const enmity: Node = { key: "enmityLevel", label: "背水" };
const cap: Node = { key: "abilityCapLevels", label: "アビリティダメージ上限", shortName: "アビダメ上限", values: abilityCapByStars };
const gauge: Node = { key: "chargeGaugeLevel", label: "奥義ゲージ上昇量", values: standardLb };
const support: Node = { key: "supportLevel", label: "サポートアビリティ" };
const anilaSupport: Node = { ...support, description: "通常攻撃時に自分のアビリティの再使用間隔を1ターン短縮。★3の発動率は5%。★1・2は発動率未確認のため保存のみ。" };
const grimnirSupport: Node = { ...support, values: reductionLb, description: "前衛で生存中、味方全体の土属性ダメージを軽減。" };
const narmayaSupport: Node = { ...support, values: counterGaugeLb, description: "カウンター発動1回ごとに自分の奥義ゲージが追加で上昇。" };
const special: Node[] = [
  attack, defense, { key: "debuffResistanceLevel", label: "弱体耐性", values: standardLb },
  { key: "overdriveAttackLevel", label: "対オーバードライブ時攻撃", values: overdriveAttackByStars },
  { key: "overdriveSuppressionLevel", label: "オーバードライブ抑制", values: standardLb },
];

// Order is taken from each character's observed bonus_list, including duplicate nodes.
const boards: Record<string, Node[]> = {
  [ANILA]: [
    ...special,
    attack, defense, hp, critical, reduction,
    { key: "tripleAttackLevel", label: "トリプルアタック確率", values: tripleAttackByStars }, stamina, cap, gauge, anilaSupport,
  ],
  [GRIMNIR]: [
    ...special,
    attack, defense, hp, { key: "elementAttackLevels", label: "風属性攻撃力", values: elementAttackByStars }, gauge,
    { key: "abilityDamageLevel", label: "アビリティダメージ", values: damageLb }, cap, critical, critical, grimnirSupport,
  ],
  [NARMAYA]: [
    attack, defense, critical, critical, { key: "chargeDamageLevel", label: "奥義ダメージ", values: damageLb },
    attack, defense, hp, critical, reduction,
    attack, enmity, stamina, { key: "chargeCapLevel", label: "奥義ダメージ上限", values: standardLb }, narmayaSupport,
  ],
};

export function characterBoard(model: string) {
  return Object.hasOwn(boards, model) ? boards[model] : undefined;
}

// Older profiles have only the total. Prefer the observed distributions where
// multiple combinations are possible. Opening the dialog never rewrites a save.
function attackSlots(lb: CharacterLimitBonuses, count: number) {
  if (lb.attackLevels?.length === count) return lb.attackLevels;
  const total = lb.attackFlatBonus ?? 0;
  if (count === 3 && total === 1500) return [1, 1, 1];
  for (let i = 0; i < 4 ** count; i++) {
    const levels = Array.from(i.toString(4).padStart(count, "0"), Number);
    if (attackTotal(levels) === total) return levels;
  }
}

type GridProps = { lb?: CharacterLimitBonuses; auto: boolean; onChange: (lb: CharacterLimitBonuses) => void };

function BonusHelp({ storageOnly, locked = false }: { storageOnly: boolean; locked?: boolean }) {
  return <p className="lb-help">
    アイコンを選んで★を設定。{storageOnly && "◇ は保存のみ。"}{locked && "鍵は効果未確認の枠です。"}<br />
    通常は★18まで、久遠の指輪で＋10（★28まで）。
  </p>;
}

function formatExtraLb(key: ExtraLb, level: number) {
  const signed = (n: number) => (n >= 0 ? "+" : "") + n.toLocaleString("ja-JP");
  const value = extraLbTables[key][level];
  if (key === "攻撃UP/防御DOWN") return signed(value) + " / −" + damageLb[level] + "%";
  if (key === "防御UP/攻撃DOWN") return signed(value) + "% / −" + tradeAttack[level];
  return signed(value) + (key.startsWith("敵対心") || key === "アビリティの与ダメージ" || key === "奥義の与ダメージ" ? "" : "%");
}

function standardBonus(model: string, label: string, extra?: ExtraLb) {
  const supported = Object.hasOwn(CHARACTER_STAT_PROFILES, model);
  const kind = elementalLbKind(label);
  const summaryOnly = "LB補正を集計。個別の戦闘計算は未対応";
  if (label === "攻撃力" || label === "HP") return { scope: supported ? "自動算出時に反映。任意入力時は補正の集計のみ" : summaryOnly };
  if (extra) return { values: extraLbTables[extra], scope: supported ? "対応する行動の計算に反映" : summaryOnly };
  if (kind === "attack") return { values: elementAttackByStars, scope: supported ? "攻撃の属性が一致したときに反映" : summaryOnly };
  if (kind === "reduction") return { values: reductionLb, scope: supported ? "被弾の属性が一致したときに反映" : summaryOnly };
  switch (characterLbField(label)) {
    case "doubleAttackLevels": case "tripleAttackLevels":
      return { values: label === "ダブルアタック確率" ? doubleAttackByStars : tripleAttackByStars,
        scope: characterMultiattackMode(model) === "auto" ? "通常攻撃の連撃率に加算。確定連撃を優先" : summaryOnly };
    case "criticalLevels":
      return { values: criticalByStars, scope: supported ? "戦闘時に枠ごとに抽選。単発予測では未発動" : summaryOnly };
    case "defenseLevels": case "debuffResistanceLevel":
      return { values: standardLb, scope: supported ? "戦闘時の被弾判定" : summaryOnly };
    case "staminaLevel": case "enmityLevel":
      return { scope: supported ? "現在HPに応じたダメージ計算" : summaryOnly };
    case "chargeDamageLevel":
      return { values: damageLb, scope: supported ? "戦闘時の奥義" : summaryOnly };
    case "abilityDamageLevel":
      return { values: damageLb, scope: supported ? "対応するアビリティに反映" : summaryOnly };
    case "overdriveSuppressionLevel": case "overdriveAttackLevel": case "chargeGaugeLevel":
    case "chargeCapLevel": case "abilityCapLevels":
      return { values: standardLb, scope: supported ? "対応する戦闘計算に反映" : summaryOnly };
  }
}

export function StandardBonusGrid({ model, layout, lb = {}, auto, onChange }: GridProps & { model: string; layout: CharacterLBLayout }) {
  const levels = initialLbStars(layout, lb);
  function change(index: number, stars: number) {
    const slotLevels = levels.slice();
    slotLevels[index] = stars;
    const result = { ...lb, slotLevels };
    delete result.extraLevels;
    // Once converted, the board is authoritative, including stars reset to zero.
    for (const slot of layout) {
      if (slot && elementalLbKind(slot.name)) {
        delete result.elementalLevels;
        delete result.elementAttackLevels;
        delete result.earthReductionLevel;
      }
      const field = slot && characterLbField(slot.name);
      if (field === "tripleAttackLevels") delete result.tripleAttackLevel;
      if (field) delete result[field];
    }
    const name = layout[index]?.name;
    if (name === "攻撃力" || name === "HP") {
      const key = name === "攻撃力" ? "attackFlatBonus" : "hpFlatBonus";
      result[key] = flatLbTotal(layout, slotLevels, name);
      if (name === "攻撃力") delete result.attackLevels;
    }
    onChange(result);
  }
  return <CharacterSection className="character-lb" title="リミットボーナス" icon="★" onReset={() => onChange({})}
    extra={<span className="limit-bonus-heading-note">★ {levels.reduce((a,b) => a+b, 0)} / {layout.length * 3}</span>}>
    <BonusHelp storageOnly locked={layout.includes(null)} />
    {!lb.slotLevels && (lb.attackFlatBonus || lb.hpFlatBonus) ? <p className="lb-help">
      設定済みの合計値（攻撃力 +{lb.attackFlatBonus ?? 0}・HP +{lb.hpFlatBonus ?? 0}）は、該当枠の変更まで維持します。
    </p> : null}
    <div className="limit-bonus-grid">
      {layout.map((s, i) => {
        const label = s?.name ?? "効果未確認";
        const extra = extraLbKey(label, s?.small);
        const bonus = standardBonus(model, label, extra);
        const values = s?.values ?? bonus?.values;
        return <BonusField key={i} accessibleName={label + "（" + (i + 1) + "枠目）"}
          formatAmount={extra ? stars => formatExtraLb(extra, stars) : undefined}
          image={s ? "lb/" + s.icon + ".png" : "lb/lock.png"} locked={!s} value={levels[i]} levelOnly={!values}
          definition={{ id: String(i + 1), label, connected: !!bonus?.scope || (!!s?.values && auto), connectionScope: bonus?.scope,
            values: values ?? [0, 1, 2, 3], unit: s?.values ? "" : "%" }}
          update={v => change(i, v)} />;
      })}
    </div>
  </CharacterSection>;
}

export function CharacterBonusGrid({ board, layout, lb = {}, auto, onChange }: GridProps & {
  layout?: CharacterLBLayout;
  board: Node[];
}) {
  const supportNode = board.find(node => node.key === "supportLevel");
  const attackCount = board.filter(node => node === attack).length;
  const attacks = attackSlots(lb, attackCount);
  const hpStars = hpByStars.findIndex(value => value === (lb.hpFlatBonus ?? 0));
  const cells = board.map((node, index) => {
    const { key, label, shortName, values } = node;
    const slot = board.slice(0, index).filter(other => other.key === key).length;
    const duplicate = board.some((other, i) => i !== index && other.key === key);
    const name = (shortName ?? label) + (duplicate ? " " + (slot + 1) : "");
    const current = lb[key];
    const stars = node === attack ? attacks?.[slot] ?? 0 : node === hp ? Math.max(hpStars, 0)
      : Array.isArray(current) ? current[slot] ?? 0 : current ?? 0;
    const connected = (node !== anilaSupport || anilaCooldownChance[stars] !== undefined)
      && (auto || (node !== attack && node !== hp));
    function assign(target: CharacterLimitBonuses, next: number) {
      if (node === attack) {
        const levels = attackSlots(target, attackCount)?.slice() ?? Array<number>(attackCount).fill(0);
        levels[slot] = next;
        Object.assign(target, { attackLevels: levels, attackFlatBonus: attackTotal(levels) });
      } else if (node === hp) {
        target.hpFlatBonus = hpByStars[next];
      } else if (key.endsWith("Levels")) {
        const existing = target[key];
        const levels = Array.isArray(existing) ? [...existing] : [];
        while (levels.length <= slot) levels.push(0);
        levels[slot] = next;
        Object.assign(target, { [key]: levels });
      } else {
        Object.assign(target, { [key]: next });
      }
    }
    const icon = layout?.[index]?.icon;
    return { name, stars, assign, image: icon ? "lb/" + icon + ".png" : undefined, levelOnly: !values,
      definition: { id: key + "-" + slot, label, connected, connectionScope: node.description, values: values ?? [0, 1, 2, 3],
        unit: node === attack || node === hp ? "" : "%" } };
  });
  return (
    <CharacterSection className="character-lb" title="リミットボーナス" icon="★" onReset={() => onChange({})}
      extra={<span className="limit-bonus-heading-note">★ {cells.reduce((sum, cell) => sum + cell.stars, 0)} / {cells.length * 3}</span>}>
      <BonusHelp storageOnly={cells.some(cell => !cell.definition.connected)} />
      {(!attacks || hpStars < 0) && <p className="supporting-text">
        星に換算できない旧設定（{[!attacks && "攻撃力 +" + lb.attackFlatBonus, hpStars < 0 && "HP +" + lb.hpFlatBonus].filter(Boolean).join("・")}）は、その項目の★を変更するまで維持します。
      </p>}
      <div className="limit-bonus-grid">
        {cells.map(({ name, stars, assign, ...props }) =>
          <BonusField key={name} accessibleName={name} value={stars} {...props}
            update={value => { const next = { ...lb }; assign(next, value); onChange(next); }} />)}
      </div>
      {supportNode?.description && <aside className="lb-support-note">
        <Info size={16} aria-hidden="true" />
        <div><strong>サポアビ</strong>　{supportNode.description}</div>
      </aside>}
    </CharacterSection>
  );
}
