import { useEffect, useState } from "react";
import { ChevronsRight, Crosshair, Shield, ShieldCheck, Sparkles, Sword, Swords, Zap } from "lucide-react";
import { weaponKindIcons } from "../shared/weaponKindIcons";
import type { createWeaponSkillDirectory } from "@gbf/calculator/catalog/weaponSkillDirectory.js";
import { Input } from "@gbf/ui/components/ui/input";
import { Button } from "@gbf/ui/components/ui/button";
import { connectionLabels } from "./catalogProgressFilter";
import { elementLabels } from "./labels";
import { measurementRequests } from "./measurementRequests";

type Skill = ReturnType<typeof createWeaponSkillDirectory>[number];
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

// These icons describe the registered effects, independent of the game's artwork IDs.
function SkillIcon({ skill }: { skill: Skill }) {
  const kinds = skill.effectKinds ?? [];
  const Icon = kinds.includes("battle-start-shield") ? Shield
    : kinds.includes("dodge-counter-rate-up") ? ShieldCheck
    : kinds.includes("double-attack-rate-up") || kinds.includes("triple-attack-rate-up") ? ChevronsRight
    : kinds.includes("debuff-success-up") ? Crosshair
    : kinds.includes("charge-damage-up") ? Zap
    : kinds.includes("supplemental-damage") || kinds.includes("passive-pursuit") ? Swords
    : Sparkles;
  return <span className="request-skill-icon" aria-hidden="true"><Icon size={19} /></span>;
}

function WeaponThumbnail({ weapon }: { weapon: Skill["weapons"][number] }) {
  const [failed, setFailed] = useState(false);
  const Icon = weaponKindIcons[weapon.weaponKindCode] ?? Sword;
  return <span className="request-weapon-thumbnail" aria-hidden="true">
    {failed ? <Icon size={20} /> : <img src={`/images/weapon/${weapon.id}_low.jpg`} alt=""
      width={63} height={36} loading="lazy" decoding="async" onError={() => setFailed(true)} />}
  </span>;
}

function WeaponNames({ skill, thumbnails = false }: { skill: Skill; thumbnails?: boolean }) {
  return <>{skill.weapons.map(w => <span className="skill-weapon" key={w.id}>
    {thumbnails && <WeaponThumbnail weapon={w} />}
    <span className={"catalog-badge element-" + w.element}>{elementLabels[w.element] ?? "不明"}</span>
    {w.name}{w.selectable && "（選択式）"} <small>{w.id}</small>
  </span>)}{!skill.weapons.length && "参照武器未登録"}</>;
}

function SkillRows({ rows }: { rows: Skill[] }) {
  const [limit, setLimit] = useState(50);
  return <div role="tabpanel">
    <p className="coverage-legend">接続状況は登録された効果が計算に使われる範囲です。下書きには推定値を含みます。</p>
    {rows.slice(0, limit).map(s => <details className="skill-row" key={s.id} open={skillQuery === s.id || undefined}>
      <summary>
        <span><small>#{s.id}</small> <strong>{s.name}</strong></span>
        <span>{s.description}</span>
        <span><span className={"catalog-badge skill-" + s.connection}>{connectionLabels[s.connection]}</span> {s.status}</span>
      </summary>
      <div className="skill-body">
        <strong>参照武器 · {s.weapons.length}件</strong>
        <div className="skill-weapons"><WeaponNames skill={s} /></div>
        {s.effects.map((e, i) => <p key={i}><strong>{e.name}</strong>　{connectionLabels[e.connection]} · {e.verificationStatus}
          {!!e.amounts?.length && <><br />登録値　{e.amounts.join(" ／ ")}</>}<br />{e.scope}</p>)}
        {s.observations.map((o, i) => <p key={i}>{o.date} {o.level && "SLv" + o.level}　{o.note}</p>)}
        <small>出典　{s.source ?? "未登録"}</small>
      </div>
    </details>)}
    {rows.length > limit && <div className="pagination"><Button variant="outline" onClick={() => setLimit(limit + 50)}>さらに表示（残り{rows.length - limit}件）</Button></div>}
  </div>;
}

export function SkillDirectory({ requests = false }: { requests?: boolean }) {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState(skillQuery ?? "");
  const [filter, setFilter] = useState("");
  const [element, setElement] = useState("");
  const [priority, setPriority] = useState("");
  useEffect(() => {
    let mounted = true;
    loadSkillDirectory().then(result => { if (mounted) setSkills(result); },
      () => { if (mounted) setError(true); });
    return () => { mounted = false; };
  }, []);
  if (error) return <p role="alert">武器スキルを読み込めませんでした。ページを再読み込みしてください。</p>;
  if (!skills.length) return <p role="status">武器スキルを読み込んでいます</p>;
  const list = skills.filter(s => (!element || s.weapons.some(w => w.element === element)) &&
    (requests || !filter || s.connection === filter));
  const rows = list.filter(s => matchesSkill(s, query));
  rows.sort((a,b) => Number(b.id === query) - Number(a.id === query));
  const jobs = requests ? measurementRequests.flatMap(job => {
    if ((filter && job.place !== filter) || (priority && job.priority !== priority)) return [];
    const full = normalize([job.title, job.setup, job.record, job.known].join(" ")).includes(normalize(query));
    const targets = (full ? list : rows).filter(s => job.ids.includes(s.id));
    return targets.length ? [{ ...job, targets }] : [];
  }).sort((a,b) => Number(b.priority === "優先") - Number(a.priority === "優先")) : [];
  const count = requests ? jobs.length : rows.length;
  return <>
    <div className="skill-search">
      <label>名前・ID・効果文<Input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="例　ミトロンの籠手、277、バリア" /></label>
      <label>武器属性<select value={element} onChange={e => setElement(e.target.value)}><option value="">全属性</option>
        {Object.entries(elementLabels).map(([id, value]) => <option key={id} value={id}>{value}</option>)}</select></label>
      <label>{requests ? "確認場所" : "計算への接続"}<select value={filter} onChange={e => setFilter(e.target.value)}><option value="">すべて</option>
        {requests ? ["編成", "戦闘", "武器詳細"].map(x => <option key={x}>{x}</option>) :
          Object.entries(connectionLabels).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      {requests && <label>優先度<select value={priority} onChange={e => setPriority(e.target.value)}><option value="">すべて</option>
        <option>優先</option><option>追加検証</option></select></label>}
      <Button variant="outline" onClick={() => {setFilter("");setQuery("");setPriority("");setElement("");}}>クリア</Button>
    </div>
    <p role="status" className="coverage-legend">{requests ? "募集項目" : "武器スキル"}　{count} / {requests ? measurementRequests.length : skills.length}件</p>
    {!count ? <p className="empty-state">条件に一致する項目がありません。</p> :
    requests ? <div className="request-list">{jobs.map(job => <article className="request-item" key={job.title}>
      <div className="request-heading">
        <h3>{job.title}</h3>
        <div className="request-meta"><span className={"catalog-badge " + (job.priority === "優先" ? "skill-partial" : "")}>{job.priority}</span> {job.place}</div>
      </div>
      <dl><dt>条件</dt><dd>{job.setup}</dd><dt>記録</dt><dd>{job.record}</dd>
        {job.known && <><dt>確認状況</dt><dd>{job.known}</dd></>}</dl>
      {job.targets.map(s => <div className="request-target" key={s.id}>
        <a href={"/progress.html?skill=" + s.id}><SkillIcon skill={s} /><span>{s.name}　#{s.id} ↗</span></a>
        <div className="skill-weapons"><WeaponNames skill={s} thumbnails /></div>
        <small>{s.description}</small>
      </div>)}
    </article>)}</div> : <SkillRows key={[query, filter, element].join("/")} rows={rows} />}
  </>;
}

export function Measurements() {
  return <main className="progress-workspace">
    <section className="surface catalog-panel" aria-labelledby="measurement-title">
      <div className="progress-intro">
        <header>
          <h2 id="measurement-title">確認したい武器スキル</h2>
          <p>手持ちの武器名で検索できます。既存の記録で分かる範囲だけで十分です。</p>
        </header>
        <p className="scope-note">共有時はアカウント情報・所持個体IDを除き、必要な数値や該当箇所だけをお知らせください。</p>
      </div>
      <SkillDirectory requests />
    </section>
  </main>;
}
