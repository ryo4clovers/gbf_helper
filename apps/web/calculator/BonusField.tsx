import * as React from "react";
import { numberFormat } from "./damageView";
import type { Bonus } from "./bonusGroups";
import { ArrowDownRight, ArrowUpRight, Gauge, Star, Bubbles, ChevronsUp, createLucideIcon, FaceAngry, GraduationCap, Heart, Link2, Shield, Sparkle, Sparkles, Sword, Swords, Zap } from "lucide-react";
import { DoubleStrike, ParallelSwords, TripleStrike } from "../shared/attackIcons";
import { weaponKindIcons } from "../shared/weaponKindIcons";
import type { SelectableJobCatalogEntry } from "@gbf/calculator/catalog/jobCatalogView.js";
import { elementIcons } from "./elementIcons";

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
  if (label === "渾身") return { Icon: ArrowUpRight, tone: "風" };
  if (label === "背水") return { Icon: ArrowDownRight, tone: "火" };
  if (label === "サポートアビリティ") return { Icon: Star, tone: "闇" };
  if (label === "奥義ゲージ上昇量") return { Icon: Gauge, tone: "光" };
  if (label === "対オーバードライブ時攻撃") return { Icon: FaceAngry, tone: "火" };
  if (label === "奥義ダメージ上限") return { Icon: Swords, tone: "闇", showCap: true };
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
    .replace("サポートアビリティ", "サポアビ").replace("奥義ゲージ上昇量", "ゲージ上昇")
    .replace("チェインバーストダメージUP", "CBダメUP")
    .replace("チェインバースト", "CB").replace("アビリティ", "アビ")
    .replace("ダメージ", "ダメ").replace("上限UP", "上限")
    .replace("通常攻撃ダメ上限", "通常攻撃上限")
    .replace("ダブルアタック", "DA").replace("トリプルアタック", "TA")
    .replace("獲得EXP・獲得RANKポイント", "EXP・Rank")
    .replace("オーバードライブ", "OD");
}

export type WeaponKinds = SelectableJobCatalogEntry["weaponKinds"];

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

function BonusIcon({ image, children }: { image?: string; children: React.ReactNode }) {
  const [failed, setFailed] = React.useState(false);
  if (!image || failed) return <span className="lb-art" aria-hidden="true">{children}</span>;
  return <span className="lb-art lb-local" aria-hidden="true">
    <img src={"/images/" + image} alt="" onError={() => setFailed(true)} />
  </span>;
}

export function BonusField({ definition, value, update, weaponKinds = [], accessibleName, levelOnly, image, locked, formatAmount }: {
  formatAmount?: (stars: number) => string;
  image?: string;
  locked?: boolean;
  weaponKinds?: WeaponKinds;
  accessibleName?: string;
  levelOnly?: boolean;
  definition: Bonus;
  value: number;
  update: (v: number) => void;
}) {
  const { label, unit, values, id, connected, requiredRank, connectionScope, field } = definition;
  const amountLabel = formatAmount ?? ((stars: number) => "+" + numberFormat.format(values[stars]) + unit);
  const { Icon, tone, showCap } = bonusArt(label);
  const proficiency = definition.target && proficiencyArt(definition.target, weaponKinds);
  const tier = label.match(/ (II|III|IV)$/)?.[1];
  const aria = accessibleName ?? (field ? label : label + (connected ? "（計算接続済み）" : "（計算未接続）"));
  const info = [label, locked && "効果未確認", proficiency?.name, !accessibleName && "ID " + id, requiredRank && "Rank " + requiredRank,
    connectionScope || (connected ? "計算接続済み" : "入力・保存のみ")].filter(Boolean).join("・");
  return (
    <label className="limit-bonus-field" data-lb-id={id} data-storage-only={!connected || undefined} data-tone={tone} title={info}>
      <BonusIcon key={image} image={image}>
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
      </BonusIcon>
      <span className="lb-stars" aria-hidden="true">{"★".repeat(value)}<span>{"☆".repeat(3 - value)}</span></span>
      {!levelOnly && <span className="lb-amount">{amountLabel(value)}</span>}
      <select disabled={locked} aria-label={aria} aria-description={info} value={value} onChange={(e) => update(Number(e.target.value))}>
        {values.map((_, i) => (
          <option key={i} value={i}>{accessibleName ?? label} ★{i}{!levelOnly && "（" + amountLabel(i) + "）"}</option>
        ))}
      </select>
    </label>
  );
}
