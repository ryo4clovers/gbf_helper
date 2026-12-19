import type { Payload } from "@/payload";
import * as React from "react";
import { weaponAwakeningStatBonus } from "../../../packages/calculator/weapon/weapon-awakening-stats.js";
function matchesForm(type: Payload, code: string) {
  return type.formCode === code || (type.gameFormCodes ?? []).includes(code);
}

const labels: Record<string,string> = {
  "weapon-elemental-attack-up": "武器属性攻撃",
  "ex-attack-up": "EX攻刃",
  "normal-attack-up": "通常攻刃",
  "normal-frame-damage-cap-up": "ダメージ上限",
  "normal-hp-up": "HP",
  "weapon-defense-up": "防御",
  "charge-damage-up": "奥義ダメージ",
  "charge-damage-cap-up": "奥義上限",
  "charge-supplemental-damage": "奥義与ダメージ",
  "ability-damage-up": "アビリティダメージ",
  "ability-damage-cap-up": "アビリティ上限",
  "healing-cap-up": "回復上限",
  "debuff-resistance-up": "弱体耐性",
  "double-attack-rate-up": "DA率",
  "triple-attack-rate-up": "TA率",
};

export function weaponAwakeningSummary(weapon: Payload, options: Payload) {
  if (!weapon.awakening) return undefined;
  const type = options?.types.find((type: Payload) => matchesForm(type, weapon.awakening.formCode));
  return `覚醒${type?.name ?? "未対応"}Lv${weapon.awakening.level ?? "?"}`;
}

export function Awakening({ weapon, options, update }: {weapon:Payload;options:Payload;update:(patch:Payload)=>void}) {
  const selection = weapon.awakening;
  if (!options && !selection) return null;
  const type = options?.types.find((t: Payload) => matchesForm(t, selection?.formCode));
  const eligible =
    options &&
    (weapon.level ?? 0) >= options.minimumWeaponLevel &&
    (weapon.uncapLevel === undefined || weapon.uncapLevel >= options.minimumUncapLevel);
  let note;
  if (!options) note = "この武器の覚醒効果は未対応です。保存済みの設定は計算に反映されません。";
  else if (!eligible)
    note = `${options.minimumUncapLevel}凸・武器Lv${options.minimumWeaponLevel}以上で覚醒効果を反映します。現在の覚醒設定は保持されます。`;
  else if (selection && !type)
    note = "保存済みの覚醒タイプは未照合です。対応するタイプを選び直してください。";
  else if (!type) note = "覚醒を設定すると、加護対象外の効果を編成に反映します（数値・枠は要検証）。";
  else {
    const totals = new Map();
    for (const { level, effect } of type.effects) {
      if (level <= (selection.level ?? 0))
        totals.set(
          effect.kind,
          (totals.get(effect.kind) ?? 0) + (effect.amountFlat ?? effect.amountPercent ?? 0),
        );
    }
    note = `${totals.size ? [...totals].map(([kind, amount]) => `${labels[kind] ?? kind}+${amount.toLocaleString("ja-JP")}${kind === "charge-supplemental-damage" ? "" : "%"}`).join(" / ") : "Lv1は追加効果なし"}（要検証）`;
    const bonus = weaponAwakeningStatBonus(weapon, options as Parameters<typeof weaponAwakeningStatBonus>[1]);
    if (bonus.attack) note += ` / 武器ATK+${bonus.attack}`;
  }

  return (
    <div className="weapon-awakening-controls">
      <label>
        覚醒タイプ
        <select
          aria-label="武器の覚醒タイプ"
          value={selection ? (type?.formCode ?? selection.formCode ?? "unknown") : ""}
          disabled={!eligible && !selection}
          onChange={(e) =>
            update({
              awakening: e.target.value
                ? {
                    formCode: e.target.value,
                    level: Math.max(1, Math.min(options.maximumLevel, selection?.level ?? 1)),
                  }
                : undefined,
            })
          }
        >
          <option value="">なし</option>
          {options?.types.map((t: Payload) => (
            <option key={t.formCode} value={t.formCode}>
              {t.name}
            </option>
          ))}
          {selection && !type && (
            <option disabled value={selection.formCode ?? "unknown"}>
              未対応（{selection.formCode ?? "タイプ不明"}）
            </option>
          )}
        </select>
      </label>
      <label>
        覚醒Lv
        <select
          aria-label="武器の覚醒レベル"
          disabled={!eligible || !type}
          value={selection?.level ?? 1}
          onChange={(e) => update({ awakening: { ...selection, level: Number(e.target.value) } })}
        >
          {Array.from({ length: options?.maximumLevel ?? 4 }, (_, i) => (
            <option key={i}>{i + 1}</option>
          ))}
        </select>
      </label>
      <p className="field-note">{note}</p>
    </div>
  );
}
