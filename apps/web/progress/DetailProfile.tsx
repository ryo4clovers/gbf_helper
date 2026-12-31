import { useState } from "react";
import { ExternalLink, Gem, Search, Sword, UserRound, UserRoundCog, Zap } from "lucide-react";
import type { Payload } from "@gbf/ui/payload";
import type { PageReference } from "@gbf/calculator/catalog/dataListLinks.js";
import type { CalculatorCatalogItem } from "@gbf/calculator/catalog/calculatorCatalogProgress.js";
import { weaponKindIcons } from "../shared/weaponKindIcons";
import { number } from "./labels";
import { SkillIcon, type Skill } from "./SkillDirectory";

export function Portrait({ item, id }: { item: Payload; id: string }) {
  const [failed, setFailed] = useState(false);
  if (id === "weapon-skills") return <SkillIcon skill={item as Skill} />;
  const Icon = id === "jobs" ? UserRoundCog : id === "characters" ? UserRound :
    id === "summons" ? Gem : id === "ability" ? Zap : weaponKindIcons[item.weaponKindCode] ?? Sword;
  return <span className={"entry-portrait portrait-" + id + (item.elementCode ? " element-" + item.elementCode : "")} aria-hidden="true">
    {item.imageUrl && !failed
      ? <img src={item.imageUrl} alt="" decoding="async" onError={() => setFailed(true)} />
      : <Icon size={id === "ability" ? 20 : 38} strokeWidth={1.6} />}
  </span>;
}

const gameWithHost = "xn--bck3aza1a2if6kra4ee0hf.gamewith.jp";
export function ReferenceLinks({ category, item }: { category: Payload; item: Payload }) {
  const ref: PageReference = item.reference ?? category.references?.[item.id] ?? category.reference ?? {};
  const skill = category.id === "weapon-skills";
  const wiki = ref.wikiPage
    ? "https://gbf.wiki/" + encodeURIComponent(ref.wikiPage.replaceAll(" ", "_"))
    : "https://gbf.wiki/Special:Search?search=" + encodeURIComponent(item.nameEn ?? item.name);
  const gameWith = ref.articleId
    ? "https://" + gameWithHost + "/article/show/" + ref.articleId
    : "https://www.google.com/search?q=" + encodeURIComponent("site:" + gameWithHost + " " + item.name + " " + category.label);
  return <nav className="entry-references" aria-label="攻略情報">
    <a href={wiki} target="_blank" rel="noreferrer">
      英語Wiki{!ref.wikiPage ? "で検索" : skill ? "（スキル一覧）" : ""}<ExternalLink size={14} />
    </a>
    <a href={gameWith} target="_blank" rel="noreferrer">
      {ref.articleId ? <>GameWith{skill ? "（効果量一覧）" : ref.group ? "（共通記事）" : ""}<ExternalLink size={14} /></>
        : <>GameWithをGoogleで検索<Search size={14} /></>}
    </a>
  </nav>;
}

export function LevelStats({ item, id }: { item: CalculatorCatalogItem; id: string }) {
  const stats = item.levelStats;
  const summon = id === "summons";
  return <>
    <h3>ステータス</h3>
    {stats?.points.length ? <>
      <table className="entry-table level-stats" aria-label="レベル別ステータス">
        <thead><tr><th scope="col">Lv</th>{summon && <th scope="col">上限解放</th>}
          <th scope="col">ATK</th><th scope="col">HP</th></tr></thead>
        <tbody>{stats.points.map((p, i) => <tr key={i}>
          <th scope="row">{p.level}</th>{summon && <td>{p.uncapLevel != null ? p.uncapLevel + "凸" : "—"}</td>}
          <td>{number.format(p.attack)}</td><td>{number.format(p.hp)}</td>
        </tr>)}</tbody>
      </table>
      {stats.source && <p className="evidence">計算モデルの登録値（未検証）　{stats.source}</p>}
      {stats.points.map(p => p.source && <p key={p.level} className="evidence">Lv{p.level}の出典　{p.source}</p>)}
    </> : <p className="evidence">レベル別のATK・HPは未登録です。</p>}
    {item.aura && <>
      <h3>{item.aura.name || "加護"}</h3>
      <p>{item.aura.description}</p>
    </>}
  </>;
}

export function SkillAmounts({ amounts }: { amounts: string[] }) {
  const rows = amounts.map(value => value.match(/^SLv(\d+) (.+)$/));
  if (!rows.every(row => row !== null)) return <p>登録値　{amounts.join(" ／ ")}</p>;
  rows.sort((a, b) => Number(a[1]) - Number(b[1]));
  return <div className="skill-amounts">
    <table className="entry-table" aria-label="スキルレベル別効果量"><tbody>
      <tr><th scope="row">SLv</th>{rows.map((row,i) => <th scope="col" key={i}>{row[1]}</th>)}</tr>
      <tr><th scope="row">効果量</th>{rows.map((row,i) => <td key={i}>{row[2]}</td>)}</tr>
    </tbody></table>
  </div>;
}
