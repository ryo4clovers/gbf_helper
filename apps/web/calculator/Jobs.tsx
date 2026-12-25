import type { Payload } from "@gbf/ui/payload";
import * as React from "react";
import { useFormation, editDeck } from "./formation";
import { EditorDialog, NumberField } from "./Controls";
import {
  calculateJobGrowthBonuses,
  normalizeJobGrowthLevels,
} from "@gbf/calculator/protagonist/jobGrowthConfig.js";
import { reconcileAbilitySelection } from "@gbf/calculator/protagonist/protagonistAbilities.js";
import { numberFormat } from "./damageView";
import { Bubbles, ChevronsUp, createLucideIcon, FaceAngry, GraduationCap, Heart, Link2, Shield, Sparkle, Sparkles, Sword, Swords, Zap } from "lucide-react";
import { DoubleStrike, ParallelSwords, TripleStrike } from "../shared/attackIcons";
import { weaponKindIcons } from "../shared/weaponKindIcons";
import type { SelectableJobCatalogEntry } from "@gbf/calculator/catalog/jobCatalogView.js";
import { elementIcons } from "./elementIcons";
import { bonusGroups, type Bonus } from "./bonusGroups";
export { JobCard } from "./JobCard";

function jobGrowthStageSummary(label: string, totals: Payload) {
  const values = [
    totals.attack > 0 ? `ATK +${numberFormat.format(totals.attack)}` : "",
    totals.hp > 0 ? `HP +${numberFormat.format(totals.hp)}` : "",
    totals.doubleAttackRatePercent > 0 ? `DA +${totals.doubleAttackRatePercent}%` : "",
    totals.tripleAttackRatePercent > 0 ? `TA +${totals.tripleAttackRatePercent}%` : "",
    totals.defensePercent > 0 ? `防御 +${totals.defensePercent}%` : "",
  ].filter(Boolean);
  return values.length > 0 ? `${label}: ${values.join(" / ")}` : "";
}

const LIMIT_BONUS_STATUS_LABELS = Object.freeze({
  connected: "計算接続済み",
  mixed: "一部計算接続",
  unconnected: "入力・保存のみ",
});
export function updateOtherBonus(protagonist: Payload, id: string, level: number) {
  const levels = { ...protagonist.otherLimitBonusLevels };
  if (level === 0) delete levels[id];
  else levels[id] = level;
  if (Object.keys(levels).length) protagonist.otherLimitBonusLevels = levels;
  else delete protagonist.otherLimitBonusLevels;
}
const Evasion = createLucideIcon("Evasion", [
  ["path", { key: "motion", d: "M3 5h4M1 10h3M2 14h5" }],
  ["circle", { key: "head", cx: 17.5, cy: 3.5, r: 1.4, fill: "currentColor" }],
  ["path", { key: "arms", d: "M7.5 10 11 7h4l3 4 4-2" }],
  ["path", { key: "stride", d: "M15 7 11.5 14 17 16l2 6M11.5 14 8 19H3" }],
]);

const PersonFlexing = createLucideIcon("PersonFlexing", [
  ["circle", { key: "head", cx: 12, cy: 4, r: 1.3, fill: "currentColor" }],
  ["path", { key: "body", d: "M12 9v5M7.5 21.5 12 14l4.5 7.5" }],
  ["path", { key: "arms", d: "M5 4 3 10.5 9 9h6l6 1.5L19 4" }],
  ["path", { key: "fists", d: "M5 4h1M19 4h-1", strokeWidth: 3 }],
]);

function bonusArt(label: string) {
  const Icon = elementIcons[label[0]];
  if (Icon) return { Icon, tone: label[0] };
  if (label === "攻撃力") return { Icon: Sword, tone: "火" };
  if (label.startsWith("奥義")) return { Icon: Swords, tone: "闇" };
  if (label.includes("上限")) {
    if (label.startsWith("通常攻撃")) return { Icon: Sword, tone: "光", showCap: true };
    if (label.startsWith("アビリティ")) return { Icon: ParallelSwords, tone: "光", showCap: true };
    if (label.startsWith("チェイン")) return { Icon: Link2, tone: "光", showCap: true };
    return { Icon: ChevronsUp, tone: "光" };
  }
  if (label.includes("HP")) return { Icon: Heart, tone: "風" };
  if (label.includes("弱体耐性")) return { Icon: PersonFlexing, tone: "水" };
  if (label.includes("防御") || label.includes("耐性")) return { Icon: Shield, tone: "水" };
  if (label.includes("回復")) return { Icon: Sparkle, tone: "風" };
  if (label.includes("弱体成功")) return { Icon: Bubbles, tone: "火" };
  if (label.includes("クリティカル")) return { Icon: Sparkles, tone: "光" };
  if (label.includes("チェイン")) return { Icon: Link2, tone: "光" };
  if (label.includes("アビリティ")) return { Icon: ParallelSwords, tone: "水" };
  if (label.startsWith("ダブルアタック")) return { Icon: DoubleStrike, tone: "火" };
  if (label.startsWith("トリプルアタック")) return { Icon: TripleStrike, tone: "火" };
  if (label === "オーバードライブ抑制") return { Icon: FaceAngry, tone: "闇" };
  if (label === "回避率") return { Icon: Evasion, tone: "闇" };
  if (label.includes("獲得")) return { Icon: GraduationCap, tone: "水" };
  if (label.includes("攻撃")) return { Icon: Swords, tone: "火" };
  return { Icon: Zap, tone: "闇" };
}

function compactLabel(label: string) {
  return label.replace(/ (II|III|IV)$/, "").replace("LB", "")
    .replace("チェインバーストダメージUP", "CBダメUP")
    .replace("チェインバースト", "CB").replace("アビリティ", "アビ")
    .replace("ダメージ", "ダメ").replace("上限UP", "上限")
    .replace("通常攻撃ダメ上限", "通常攻撃上限")
    .replace("ダブルアタック", "DA").replace("トリプルアタック", "TA")
    .replace("獲得EXP・獲得RANKポイント", "EXP・Rank")
    .replace("オーバードライブ", "OD");
}

type WeaponKinds = SelectableJobCatalogEntry["weaponKinds"];

function proficiencyArt(target: NonNullable<Bonus["target"]>, kinds: WeaponKinds) {
  const first = kinds[target === "second" ? 1 : 0];
  const second = target === "both" ? kinds[1] : undefined;
  const Main = first && weaponKindIcons[first.code];
  const Sub = second && weaponKindIcons[second.code];
  if (!Main || (target === "both" && !Sub)) return;
  return {
    name: second ? first.name + " / " + second.name : first.name,
    icon: Sub ? (
      <svg className="lb-weapon-pair" width="46" height="26" viewBox="0 0 46 26">
        <Main y={2} width={22} height={22} />
        <Sub x={24} y={2} width={22} height={22} />
      </svg>
    ) : <Main size={26} />,
  };
}

export function BonusField({ definition, value, update, weaponKinds = [] }: {
  weaponKinds?: WeaponKinds;
  definition: Bonus;
  value: number;
  update: (v: number) => void;
}) {
  const { label, unit, values, id, connected, requiredRank, connectionScope, field } = definition;
  const { Icon, tone, showCap } = bonusArt(label);
  const proficiency = definition.target && proficiencyArt(definition.target, weaponKinds);
  const tier = label.match(/ (II|III|IV)$/)?.[1];
  const aria = field ? label : label + (connected ? "（計算接続済み）" : "（計算未接続）");
  const info = [label, proficiency?.name, "ID " + id, requiredRank && "Rank " + requiredRank,
    connectionScope || (connected ? "計算接続済み" : "入力・保存のみ")].filter(Boolean).join("・");
  return (
    <label className="limit-bonus-field" data-lb-id={id} data-tone={tone} title={info}>
      <span className="lb-art" aria-hidden="true">
        <b>{tier}</b>
        {proficiency ? proficiency.icon : label.includes("属性軽減") ? (
          <Shield size={26} strokeWidth={1.7}>
            <Icon x={6} y={5} width={12} height={12} strokeWidth={2.5} />
          </Shield>
        ) : showCap ? (
          <svg className="lb-cap-icon" width="38" height="26" viewBox="0 0 38 26">
            <Icon width={23} height={23} y={1.5} />
            <ChevronsUp x={20} y={4} width={18} height={18} strokeWidth={3} />
          </svg>
        ) : <Icon size={26} />}
        <span>{compactLabel(label)}</span>
      </span>
      <span className="lb-stars" aria-hidden="true">{"★".repeat(value)}<span>{"☆".repeat(3 - value)}</span></span>
      <span className="lb-amount">+{numberFormat.format(values[value])}{unit}</span>
      <select aria-label={aria} aria-description={info} value={value} onChange={(e) => update(Number(e.target.value))}>
        {values.map((amount, i) => (
          <option key={i} value={i}>{label} ★{i}（+{numberFormat.format(amount)}{unit}）</option>
        ))}
      </select>
    </label>
  );
}

function level(player: Payload, entry: Bonus): number {
  const value = entry.field ? player[entry.field] : player.otherLimitBonusLevels?.[entry.id];
  return Number.isInteger(value) && value >= 0 && value <= 3 ? value : 0;
}

function setLevels(entries: Bonus[], next: number) {
  editDeck(({ protagonist }) => {
    const player: Payload = protagonist;
    for (const entry of entries) {
      if (entry.field) player[entry.field] = next;
      else updateOtherBonus(player, entry.id, next);
    }
  });
}

function BonusGroup({ group, player, weaponKinds }: {
  group: typeof bonusGroups[number]; player: Payload; weaponKinds?: WeaponKinds;
}) {
  const { id, label, entries } = group;
  const [confirm, setConfirm] = React.useState(false);
  const stars = entries.reduce((sum, d) => sum + level(player, d), 0);
  const status = entries.every(d => d.connected) ? "connected" : entries.some(d => d.connected) ? "mixed" : "unconnected";
  return (
    <section className="limit-bonus-group" data-limit-bonus-group={id} aria-label={label}>
      <div className="lb-heading">
        <h3>{label}</h3>
        <button type="button" disabled={stars === entries.length * 3} aria-expanded={confirm}
          aria-label={label + "を一括強化"} onClick={() => setConfirm(!confirm)}>一括強化</button>
      </div>
      <div className="lb-meta">
        <span className={"limit-bonus-status " + status}>{LIMIT_BONUS_STATUS_LABELS[status]}</span>
        <span>★ {stars} / {entries.length * 3}</span>
      </div>
      {confirm && (
        <div className="lb-confirm">
          このグループの全{entries.length}項目を★3にしますか？
          <button type="button" onClick={() => setConfirm(false)}>キャンセル</button>
          <button type="button" onClick={() => { setLevels(entries, 3); setConfirm(false); }}>★3にする</button>
        </div>
      )}
      <div className="limit-bonus-grid">
        {entries.map(d => (
          <BonusField key={d.id} definition={d} weaponKinds={weaponKinds}
            value={level(player, d)} update={v => setLevels([d], v)} />
        ))}
      </div>
      {entries.some(d => d.requiredRank || d.connectionScope) && (
        <details className="lb-notes">
          <summary>解放Rank・計算への反映</summary>
          {entries.map(d => (
            <p key={d.id}>{d.label} ・ {d.requiredRank ? "Rank " + d.requiredRank + " ・ " : ""}
              {d.connectionScope || (d.connected ? "計算接続済み" : "入力・保存のみ")}</p>
          ))}
        </details>
      )}
    </section>
  );
}
export function JobDialog() {
  const { deck: config, actions } = useFormation();
  const job = actions!.catalogJob(config.protagonist.jobId);
  const growth = calculateJobGrowthBonuses(job, config.protagonist);
  const summaryText = [
    jobGrowthStageSummary("Lv", growth.jobLevel),
    jobGrowthStageSummary("ML", growth.masterLevel),
    jobGrowthStageSummary("極致", growth.perfectionProof),
  ]
    .filter(Boolean)
    .join(" ｜ ");

  function change(key: string, value: number) {
    editDeck(({ protagonist }: { protagonist: Payload }) => {
      protagonist[key] = value;
      normalizeJobGrowthLevels(protagonist, job);
      const reconciled = reconcileAbilitySelection(protagonist, job?.abilities);
      protagonist.abilityIds = reconciled.selected;
      if (reconciled.removed.length)
        actions!.setPersistenceStatus("育成段階の変更で装備条件を満たさなくなったアビリティを外しました");
    });
  }
  return (
    <EditorDialog id="protagonist-strengthening" className="" title={(job?.name ?? "主人公") + "の強化設定"}>
      <div id="protagonist-strengthening-fields">
        <div className="job-level-controls">
          <section className="job-growth-section">
            <h3>
              <span className="limit-bonus-group-icon">🧭</span>ジョブ育成
            </h3>
            <div className="job-growth-fields">
              {(
                [
                  ["jobLevel", "ジョブLv", job?.maximumJobLevel ?? 20, 1],
                  [
                    "masterLevel",
                    "マスターレベル（ML）",
                    job?.maximumMasterLevel ?? 0,
                    job?.maximumMasterLevel ? 1 : 0,
                  ],
                  ["perfectionProofLevel", "極致の証", job?.maximumPerfectionProofLevel ?? 0, 0],
                ] as const
              ).map(([key, label, max, min]) => (
                <NumberField
                  key={key}
                  label={label}
                  aria-label={label}
                  value={config.protagonist[key] ?? 0}
                  min={min}
                  max={max}
                  disabled={!max}
                  onValue={(v) => change(key, v)}
                />
              ))}
            </div>
            <span className="job-growth-summary">{summaryText || "現在の段階に計算対象ボーナスはありません"}</span>
          </section>
          <div className="limit-bonus-heading">
            <span className="limit-bonus-heading-icon">★</span>
            <span className="limit-bonus-heading-title">リミットボーナス</span>
            <span className="limit-bonus-heading-note">アイコンを選んで★を設定</span>
          </div>
          <p className="lb-help">計算機内の設定です。Rank・消費ポイントの制限はありません。</p>
          {bonusGroups.map((group) => (
            <BonusGroup key={group.id} group={group} player={config.protagonist} weaponKinds={job?.weaponKinds} />
          ))}
        </div>
      </div>
    </EditorDialog>
  );
}
