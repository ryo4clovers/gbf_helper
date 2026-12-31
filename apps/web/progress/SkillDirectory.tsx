import { useEffect, useState } from "react";
import { ChevronsRight, Crosshair, Shield, ShieldCheck, Sparkles, Sword, Swords, Zap } from "lucide-react";
import { weaponKindIcons } from "../shared/weaponKindIcons";
import type { createWeaponSkillDirectory } from "@gbf/calculator/catalog/weaponSkillDirectory.js";
import { Input } from "@gbf/ui/components/ui/input";
import { Button } from "@gbf/ui/components/ui/button";
import { elementLabels } from "./labels";
import { measurementRequests } from "./measurementRequests";

export type Skill = ReturnType<typeof createWeaponSkillDirectory>[number];
export const skillQuery = new URLSearchParams(window.location.search).get("skill");
const normalize = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
export function matchesSkill(s: Skill, query: string) {
  const q = normalize(query);
  return !q || [s.id, s.name, s.description, ...s.weapons.flatMap(w => [w.name, w.id]), ...s.effects.map(e => e.name)]
    .some(value => normalize(value ?? "").includes(q));
}

let directory: Promise<Skill[]> | undefined;
export function loadSkillDirectory() {
  return directory ??= fetch("/api/catalog/weapon-skills").then(r => {
    if (!r.ok) throw Error("武器スキルを読み込めませんでした");
    return r.json() as Promise<Skill[]>;
  }).catch(error => {
    directory = undefined;
    throw error;
  });
}

export function SkillIcon({ skill }: { skill: Skill }) {
  const [failedUrl, setFailedUrl] = useState<string>();
  const kinds = skill.effectKinds ?? [];
  const Icon = kinds.includes("battle-start-shield") ? Shield
    : kinds.includes("dodge-counter-rate-up") ? ShieldCheck
    : kinds.includes("double-attack-rate-up") || kinds.includes("triple-attack-rate-up") ? ChevronsRight
    : kinds.includes("debuff-success-up") ? Crosshair
    : kinds.includes("charge-damage-up") ? Zap
    : kinds.includes("supplemental-damage") || kinds.includes("passive-pursuit") ? Swords
    : Sparkles;
  return <span className="request-skill-icon" aria-hidden="true">
    {skill.imageUrl && skill.imageUrl !== failedUrl
      ? <img src={skill.imageUrl} alt="" loading="lazy" onError={() => setFailedUrl(skill.imageUrl)} />
      : <Icon size={19} />}
  </span>;
}

function WeaponThumbnail({ weapon }: { weapon: Skill["weapons"][number] }) {
  const [failed, setFailed] = useState(false);
  const Icon = weaponKindIcons[weapon.weaponKindCode] ?? Sword;
  return <span className="request-weapon-thumbnail" aria-hidden="true">
    {failed ? <Icon size={20} /> : <img src={`/images/weapon/${weapon.id}_low.jpg`} alt=""
      width={63} height={36} loading="lazy" decoding="async" onError={() => setFailed(true)} />}
  </span>;
}

export function WeaponNames({ skill, onSelect }: { skill: Skill; onSelect?: (id: string) => void }) {
  return <>{skill.weapons.map(w => <span className="skill-weapon" key={w.id}>
    <WeaponThumbnail weapon={w} />
    <span className={"catalog-badge element-" + w.element}>{elementLabels[w.element] ?? "不明"}</span>
    {onSelect ? <button type="button" className="entry-link" onClick={() => onSelect(w.id)}>{w.name}</button> : w.name}{w.selectable && "（選択式）"} <small>{w.id}</small>
  </span>)}{!skill.weapons.length && "参照武器未登録"}</>;
}

function MeasurementRequests() {
  const [category, setCategory] = useState("");
  const [skills, setSkills] = useState<Skill[]>([]);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [element, setElement] = useState("");
  const [priority, setPriority] = useState("");
  useEffect(() => {
    let mounted = true;
    loadSkillDirectory().then(result => { if (mounted) setSkills(result); },
      () => { if (mounted) setError(true); });
    return () => { mounted = false; };
  }, []);
  const list = skills.filter(s => !element || s.weapons.some(w => w.element === element));
  const rows = list.filter(s => matchesSkill(s, query));
  rows.sort((a,b) => Number(b.id === query) - Number(a.id === query));
  const jobs = measurementRequests.flatMap(job => {
    if ((filter && job.place !== filter) || (priority && job.priority !== priority)) return [];
    if (category && (job.category ?? "武器スキル") !== category) return [];
    const full = normalize([job.category, job.title, job.setup, job.record, job.known].join(" ")).includes(normalize(query));
    if (job.category) return full && !element ? [{ ...job, targets: [] as Skill[] }] : [];
    const targets = (full ? list : rows).filter(s => job.ids.includes(s.id));
    return targets.length ? [{ ...job, targets }] : [];
  }).sort((a,b) => Number(b.priority === "優先") - Number(a.priority === "優先"));
  const count = jobs.length;
  return <>
    <div className="skill-search">
      <label>名前・ID・効果文<Input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="例　仲間LB、アスカロン、808" /></label>
      <label>募集対象<select value={category} onChange={e => {setCategory(e.target.value); setElement("");}}>
        <option value="">すべて</option><option>基礎ステータス</option><option>アビリティ</option><option>仲間LB</option><option>AF</option><option>武器スキル</option></select></label>
      <label>武器属性<select disabled={!!category && category !== "武器スキル"} value={element} onChange={e => setElement(e.target.value)}><option value="">全属性</option>
        {Object.entries(elementLabels).map(([id, value]) => <option key={id} value={id}>{value}</option>)}</select></label>
      <label>確認場所<select value={filter} onChange={e => setFilter(e.target.value)}><option value="">すべて</option>
        {["編成", "戦闘", "武器詳細"].map(x => <option key={x}>{x}</option>)}</select></label>
      <label>優先度<select value={priority} onChange={e => setPriority(e.target.value)}><option value="">すべて</option>
        <option>優先</option><option>追加検証</option></select></label>
      <Button variant="outline" onClick={() => {setFilter("");setQuery("");setPriority("");setElement("");setCategory("");}}>クリア</Button>
    </div>
    {error && (!category || category === "武器スキル") && <p role="alert">武器スキルを読み込めませんでした。基礎ステータス・アビリティ・仲間LB・AFの募集は確認できます。</p>}
    <p role="status" className="coverage-legend">募集項目　{count} / {measurementRequests.length}件</p>
    {!count ? <p className="empty-state">条件に一致する項目がありません。</p> :
    <div className="request-list">{jobs.map(job => <article className="request-item" key={job.title}>
      <div className="request-heading">
        <h3>{job.category && job.category + "　"}{job.title}</h3>
        <div className="request-meta"><span className={"catalog-badge " + (job.priority === "優先" ? "skill-partial" : "")}>{job.priority}</span> {job.place}</div>
      </div>
      <dl><dt>条件</dt><dd>{job.setup}</dd><dt>記録</dt><dd>{job.record}</dd>
        {job.known && <><dt>確認状況</dt><dd>{job.known}</dd></>}</dl>
      {job.targets.map(s => <div className="request-target" key={s.id}>
        <a href={"/progress.html?skill=" + s.id}><SkillIcon skill={s} /><span>{s.name}　#{s.id} ↗</span></a>
        <div className="skill-weapons"><WeaponNames skill={s} /></div>
        <small>{s.description}</small>
      </div>)}
    </article>)}</div>}
  </>;
}

export function Measurements() {
  return <main className="progress-workspace">
    <section className="surface catalog-panel" aria-labelledby="measurement-title">
      <div className="progress-intro">
        <header>
          <h2 id="measurement-title">武器スキル・基礎ステータス・仲間LB・AFの実測データ</h2>
          <p>武器名・キャラのLv・LB名・AFの効果名で検索できます。既存の記録で分かる範囲だけで十分です。</p>
        </header>
        <p className="scope-note">共有時はアカウント情報・所持個体IDを除き、必要な数値や該当箇所だけをお知らせください。</p>
      </div>
      <MeasurementRequests />
    </section>
  </main>;
}
