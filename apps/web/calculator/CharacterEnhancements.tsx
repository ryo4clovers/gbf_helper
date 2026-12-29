import * as React from "react";
import { Diamond, Droplet, Sparkles } from "lucide-react";
import { CharacterSection } from "./CharacterSection";
import type { CalculatorDeckCharacterConfig, CharacterMasteryBonus as Bonus } from "@gbf/calculator/types/index.js";
import { awakeningCombat, characterAwakeningBonuses } from "@gbf/calculator/character/characterDisplayedStats.js";

type Choice = { name: string; values: number[]; unit: Bonus["unit"]; aliases?: string[] };
const range = (start: number, end: number, step = 1) =>
  Array.from({ length: Math.floor((end - start) / step) + 1 }, (_, i) => start + i * step);
const percent = (name: string, values: number[], ...aliases: string[]): Choice => ({ name, values, aliases, unit: "percent" });
const rating = (name: string, min: number, max: number): Choice => ({ name, values: range(min, max), unit: "rating" });
// ATK and HP share a single roll (see character enhancement sources in the calculator spec).
const ringStats = [{ name: "攻撃力", step: 300 }, { name: "HP", step: 150 }];
const high = [10, 12, 14, 16, 18, 20, 22, 24, 27, 30];
const ringB = [
  rating("渾身", 1, 10), rating("背水", 1, 10), percent("クリティカル確率", high, "クリティカル"),
  percent("アビリティダメージ上限", range(6, 15)), percent("奥義ダメージ", high),
  percent("奥義ダメージ上限", range(6, 15)), percent("弱体成功率", range(6, 15)),
];
const ringC = [
  percent("防御", [6, 7, 8, 9, 10, 12, 14, 16, 18, 20], "防御力"), percent("回復性能", range(3, 30, 3)),
  percent("回避率", range(1, 10), "回避"), percent("弱体耐性", range(6, 15)),
  percent("ダブルアタック確率", range(6, 15)), percent("トリプルアタック確率", range(1, 10)),
];
const elements = Array.from("火水土風光闇");
const earring: Choice[] = [
  { name: "与ダメージ上昇", values: range(10000, 24000, 2000), unit: "flat" },
  rating("渾身", 5, 12), rating("背水", 5, 12),
  percent("属性攻撃力", range(15, 22), "属性攻撃", ...elements.map(e => e + "属性攻撃力")),
  percent("属性軽減", range(5, 12), "属性ダメージ軽減", ...elements.flatMap(e => [e + "属性軽減", e + "属性ダメージ軽減"])),
  percent("ダブルアタック確率", range(10, 17)), percent("トリプルアタック確率", range(5, 12)),
  percent("クリティカル確率", range(18, 35), "クリティカル"),
  percent("カウンター（回避）", range(5, 12), "カウンター(回避)"),
  percent("カウンター（被ダメージ）", range(10, 17), "カウンター(被ダメージ)"),
];
function match(choices: Choice[], bonus: Bonus) {
  return choices.find(c => c.unit === bonus.unit && (c.name === bonus.name || c.aliases?.includes(bonus.name)));
}
function amount(bonus: Pick<Bonus, "value" | "unit">) {
  return "+" + bonus.value.toLocaleString("ja-JP") + (bonus.unit === "percent" ? "%" : "");
}

function EffectRow({ label, choices, current, disabled, onChange }: {
  label: string; choices: Choice[]; current?: Bonus; disabled: boolean; onChange: (value?: Bonus) => void;
}) {
  const choice = current && match(choices, current);
  const values = choice?.values ?? [];
  return <div className="mastery-row">
    <label>{label === "耳飾り" ? "効果" : label}
      <select aria-label={label} disabled={disabled} value={choice?.name ?? (current ? "imported" : "")}
        onChange={event => {
          const selected = choices.find(c => c.name === event.currentTarget.value);
          // 0 identifies a manual effect, not a game master ID.
          onChange(selected && { bonusId: "0", name: selected.name, value: selected.values[0], unit: selected.unit });
        }}>
        <option value="">なし</option>
        {current && !choice && <option value="imported" disabled>{current.name}（取込値）</option>}
        {choices.map(c => <option key={c.name} value={c.name}>{choice === c && current ? current.name : c.name}</option>)}
      </select>
    </label>
    <label>効果量
      <select aria-label={label + "の効果量"} disabled={!choice} value={current?.value ?? ""}
        onChange={event => current && onChange({ ...current, value: Number(event.currentTarget.value) })}>
        {!current && <option value="">—</option>}
        {current && !values.includes(current.value) && <option value={current.value}>{amount(current)}</option>}
        {choice && values.map(value => <option key={value} value={value}>
          {choice.name === "与ダメージ上昇" ? "+" + value / 2000 + "（" + value.toLocaleString("ja-JP") + "）" : amount({ value, unit: choice.unit })}
        </option>)}
      </select>
    </label>
  </div>;
}

type Props = {
  character: CalculatorDeckCharacterConfig;
  name: string;
  update: (change: (character: CalculatorDeckCharacterConfig) => void) => void;
};
export function CharacterEnhancements({ character, name, update }: Props) {
  const { level = 1, formCode = "1" } = character.awakening ?? {};
  const known = ["1", "2", "3", "4"].includes(formCode) && level >= 1 && level <= 10;
  const { attack, hp, chargeDamagePercent, chargeCapPercent } = characterAwakeningBonuses(known ? level : 1, known ? formCode : "1");
  const combat = awakeningCombat(level, formCode);
  const summary = Object.entries({
    ATK: attack, HP: hp, 防御: combat.defense, ダメージ軽減: combat.reduction,
    奥義ダメージ: chargeDamagePercent, 奥義上限: chargeCapPercent,
    DA: combat.da, TA: combat.ta, 通常与ダメージ: combat.normalAmp, 通常上限: combat.normalCap,
  }).filter(([, value]) => value > 0).map(([label, value]) =>
    label + " +" + value.toLocaleString("ja-JP") + (["HP", "ATK"].includes(label) ? "" : "%"));
  const { ring = [], earring: earrings = [] } = character.mastery ?? {};
  const auto = character.displayedStatMode === "auto";
  const fixed = (name: string) => ring.find(b => b.name === name && b.unit === "flat");
  const additional = ring.filter(item => !ringStats.some(stat => fixed(stat.name) === item));
  function setRingStats(rank: number) {
    const stats = rank ? ringStats.map(({ name, step }): Bonus => ({
      name, bonusId: fixed(name)?.bonusId ?? "10001", value: rank * step, unit: "flat",
    })) : [];
    update(member => { member.mastery = { ring: [...stats, ...additional], earring: earrings }; });
  }
  const b = ring.find(item => match(ringB, item)), c = ring.find(item => match(ringC, item));
  const other = additional.filter(item => item !== b && item !== c);
  const replaceRing = (current?: Bonus, next?: Bonus) => update(member => {
    const items = ring.slice();
    items.splice(current ? ring.indexOf(current) : items.length, current ? 1 : 0, ...(next ? [next] : []));
    member.mastery = { ring: items, earring: earrings };
  });
  return <>
    <CharacterSection className="character-stat-settings character-mastery" title="覚醒" icon={<Sparkles size={17} />}
      onReset={() => update(member => { delete member.awakening; })}>
      <div className="mastery-row">
        <label>覚醒タイプ
          <select aria-label={name + "の覚醒タイプ"} value={formCode} onChange={event => {
            const next = event.currentTarget.value;
            update(member => { member.awakening = { level, formCode: next }; });
          }}>
            {["バランス", "攻撃", "防御", "連続攻撃"].map((type, i) => <option key={type} value={i + 1}>{type}</option>)}
          </select>
        </label>
        <label>覚醒Lv
          <select aria-label={name + "の覚醒Lv"} value={level} onChange={event => {
            const next = Number(event.currentTarget.value);
            update(member => { member.awakening = { formCode, level: next }; });
          }}>
            {range(1, 10).map(lv => <option key={lv} value={lv}>Lv{lv}</option>)}
          </select>
        </label>
      </div>
      <p className="supporting-text">{!known ? "取り込んだ覚醒設定が未対応です。タイプとLvを選び直してください。" : summary.join(" ／ ") || "覚醒による補正なし"}</p>
    </CharacterSection>
    <CharacterSection className="character-stat-settings character-mastery" title="指輪" icon={<Diamond size={17} />}
      onReset={() => update(member => {
        member.mastery = { ring: [], earring: earrings };
        delete member.perpetuityRing;
      })}
      extra={<label><input type="checkbox" checked={!!character.perpetuityRing} onChange={event => {
        const checked = event.currentTarget.checked;
        update(member => { member.perpetuityRing = checked; });
      }} />久遠の指輪</label>}>
      {ringStats.map(({ name: stat, step }) => {
        const current = fixed(stat)?.value ?? 0;
        const values = range(step, step * 10, step);
        return <label className="ring-stat" key={stat}>
          指輪{stat}
          <select aria-label={name + "の指輪" + stat} value={current}
            onChange={event => setRingStats(Number(event.currentTarget.value) / step)}>
            <option value={0}>なし</option>
            {current !== 0 && !values.includes(current) && <option disabled value={current}>+{current}（取込値）</option>}
            {values.map(value => <option key={value} value={value} disabled={additional.length > 2}>
              +{value.toLocaleString("ja-JP")}
            </option>)}
          </select>
        </label>;
      })}
      {!auto && <p className="supporting-text">覚醒と指輪の固定ATK・HPは、入力したステータスに含めてください。</p>}
      <EffectRow label="指輪の追加効果B" choices={ringB} current={b} disabled={!b && ring.length >= 4} onChange={next => replaceRing(b, next)} />
      <EffectRow label="指輪の追加効果C" choices={ringC} current={c} disabled={!c && ring.length >= 4} onChange={next => replaceRing(c, next)} />
      {other.map((item, i) => <p className="supporting-text" key={i}>取込値を保持中　{item.name} {amount(item)}
        <button type="button" onClick={() => replaceRing(item)}>解除</button></p>)}
    </CharacterSection>
    <CharacterSection className="character-stat-settings character-mastery" title="耳飾り" icon={<Droplet size={17} />}
      onReset={() => update(member => { member.mastery = { ring, earring: [] }; })}>
      <EffectRow label="耳飾り" choices={earring} current={earrings[0]} disabled={false}
        onChange={next => update(member => { member.mastery = { ring, earring: next ? [next] : [] }; })} />
      {earrings[0]?.name === "属性軽減" && <p className="supporting-text">有利な相手の属性ダメージを軽減します。風属性キャラは土属性が対象です。</p>}
    </CharacterSection>
  </>;
}
