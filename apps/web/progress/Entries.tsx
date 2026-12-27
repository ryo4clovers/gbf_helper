import { Portrait, ReferenceLinks, LevelStats } from "./DetailProfile";
import { SkillCalculation, skillExplanation } from "./SkillCalculation";
import type { CalculatorCatalogItem } from "@gbf/calculator/catalog/calculatorCatalogProgress.js";
import type { Payload } from "@gbf/ui/payload";
import type { SelectableJobCatalogEntry } from "@gbf/calculator/catalog/jobCatalogView.js";
import { connectionLabels, facetLabels, categoryFacetKeys } from "./catalogProgressFilter.js";
import { elementLabels, matrixLabels, matrixStatuses } from "./labels";
import { SkillIcon, WeaponNames, type Skill } from "./SkillDirectory";

type Navigate = (category: string, id: string) => void;
function Connection({ value }: { value: keyof typeof connectionLabels }) {
  return <span className={"catalog-badge skill-" + value}>{connectionLabels[value]}</span>;
}

export function Badges({ item, compact }: { item: Payload; compact?: boolean }) {
  const connection = item.coverage?.connection ?? item.connection;
  return <span className="catalog-badges">
    {item.elementCode != null && <span className={"catalog-badge element-" + item.elementCode}>
      {elementLabels[item.elementCode] ?? "属性不明"}
    </span>}
    {item.rarity && <span className="catalog-badge rarity">{item.rarity}</span>}
    {item.classTier && <span className="catalog-badge">{item.classTier}</span>}
    {(!compact || item.status) && connection && <Connection value={connection} />}
    {!compact && <span className="catalog-badge">{item.verificationStatus ?? item.status}</span>}
  </span>;
}

function JobDetails({ job }: { job: SelectableJobCatalogEntry }) {
  const percent = (rate?: number) => rate == null ? "未登録" : rate + "%";
  const levels = [
    ["ジョブLv", job.maximumJobLevel, job.jobLevelBonuses],
    ["マスターレベル", job.maximumMasterLevel, job.masterLevelBonuses],
    ["極致の証", job.maximumPerfectionProofLevel, job.perfectionProofBonuses],
  ] as const;
  return <>
    <dl className="entry-facts">
      <div><dt>得意武器</dt><dd>{job.weaponKinds.map(w => w.name).join(" / ")}</dd></div>
      <div><dt>基礎連撃率</dt><dd>DA {percent(job.baseDoubleAttackRate)}　TA {percent(job.baseTripleAttackRate)}</dd></div>
    </dl>
    {job.abilities && <>
      <h3>固定アビリティ</h3>
      {job.abilities.fixed.map(a => <div key={a.id} className="effect-detail">
        <div className="job-ability">
          <Portrait item={a} id="ability" />
          <div><strong>{a.name}</strong>　Lv{a.minimumJobLevel}<p>{a.battleStatus}</p></div>
        </div>
      </div>)}
      <p>自由枠 {job.abilities.freeSlots}　{job.abilities.coverage}</p>
      <p className="evidence">{job.abilities.verificationStatus}　{job.abilities.evidence}　{job.abilities.observedOn}</p>
    </>}
    <h3>レベルボーナス</h3>
    {levels.map(([label, max, bonuses]) => max > 0 && <details key={label}>
      <summary>{label}（最大 {max}）</summary>
      {bonuses.length ? <table className="entry-table job-bonuses" aria-label={label + "ボーナス"}>
        <thead><tr><th scope="col">Lv</th><th scope="col">強化内容</th></tr></thead>
        <tbody>{bonuses.map((bonus,i) => <tr key={i}><th scope="row">{bonus.level}</th><td>{bonus.description}</td></tr>)}</tbody>
      </table> : "ボーナス未登録"}
    </details>)}
  </>;
}

function SkillDetails({ skill, navigate }: { skill: Skill; navigate: Navigate }) {
  return <>
    <p>{skill.description}</p>
    {skill.effects.map((effect, i) => {
      const text = skillExplanation(skill, effect);
      return text && <p key={i} className="skill-explanation">{text}</p>;
    })}
    <h3>計算方法</h3>
    {skill.effects.map((effect,i) => <div className="effect-detail" key={i}>
      <strong>{effect.name}</strong>　<Connection value={effect.connection} />　{effect.verificationStatus}
      <SkillCalculation skill={skill} effect={effect} />
    </div>)}
    <h3>参照武器（{skill.weapons.length}）</h3>
    <div className="skill-weapons"><WeaponNames skill={skill} onSelect={id => navigate("weapons", id)} /></div>
    <h3>出典・実測記録</h3>
    <p className="evidence">{skill.source ?? "出典未登録"}</p>
    {skill.observations.map((o,i) => <p key={i}>{o.date} {o.level && "SLv" + o.level}　{o.note}</p>)}
  </>;
}

function Coverage({ item, id, skills, navigate }: { item: Payload; id: string; skills?: Skill[]; navigate: Navigate }) {
  const c = item.coverage;
  const linked = id === "weapons" ? skills?.filter(s => s.weapons.some(w => w.id === item.id)) : undefined;
  return <>
    <dl className="entry-facts">
      {item.jobType && <div><dt>タイプ</dt><dd>{item.jobType}</dd></div>}
      {item.obtain && <div><dt>入手方法</dt><dd>{item.obtain}</dd></div>}
      {item.maximumUncap != null && <div><dt>最大解放段階</dt><dd>{item.maximumUncap}凸</dd></div>}
      {item.maximumSkillLevel != null && <div><dt>最大SLv</dt><dd>{item.maximumSkillLevel}</dd></div>}
      {categoryFacetKeys(id).map(key => <div key={key}>
        <dt>{key === "skills" ? "スキル" : facetLabels[key as keyof typeof facetLabels]}</dt>
        <dd>{item.facets[key]?.join(" / ") || "未登録"}</dd>
      </div>)}
    </dl>
    <LevelStats item={item as CalculatorCatalogItem} id={id} />
    {!!linked?.length && <div className="related-skills">
      {linked.map(skill => <button key={skill.id} type="button" className="entry-link" onClick={() => navigate("weapon-skills", skill.id)}>
        <SkillIcon skill={skill} />{skill.name}　#{skill.id}
      </button>)}
    </div>}
    {id === "summons" && c.matrix && <>
      <h3>計算への対応</h3>
      <table className="coverage-matrix"><tbody>
        {Object.entries<Payload>(c.matrix).map(([key,cell]) => <tr key={key}>
          <th scope="row">{matrixLabels[key]}</th><td>{cell.status} {matrixStatuses[cell.status]}</td><td>{cell.reason}</td>
        </tr>)}
      </tbody></table>
    </>}
    <h3>登録効果（{c.effects.length}）</h3>
    {!c.effects.length && <p>登録された効果はありません。</p>}
    {c.effects.map((e: Payload,i: number) => <div className="effect-detail" key={i}>
      <strong>{e.name}</strong>
      <p><Connection value={e.connection} />　{e.structured ? "数値効果あり" : "説明・未構造化"}　{e.verificationStatus}　実測 {e.observation}</p>
      <p>{e.scope}</p>
      {(e.evidence.length > 0 || e.source) && <details className="evidence">
        <summary>接続根拠・出典</summary>
        {!!e.evidence.length && <p>{e.evidence.join(" → ")}</p>}
        {e.source && <p>{e.source} / {e.confirmedAt || "確認日未登録"}</p>}
      </details>}
    </div>)}
    <h3>登録情報の確認状況</h3>
    {c.missing.length ? <p className="missing-reasons">欠損　{c.missing.join(" / ")}</p>
      : <p>確認対象の欠損なし</p>}
    {!!c.unknown.length && <ul>{c.unknown.map((text: string) => <li key={text}>{text}</li>)}</ul>}
    {c.source && <p className="evidence">出典　{c.source} / {c.confirmedAt || "確認日未登録"}</p>}
  </>;
}

export function EntryDetails({ item, category, skills, navigate }: {
  item: Payload; category: Payload; skills?: Skill[]; navigate: Navigate;
}) {
  const id = category.id;
  return <>
    <header className="entry-heading">
      <Portrait item={item} id={id} />
      <div>
        <div className="entry-meta">{category.label}　<code>#{item.masterId ?? item.id}</code>{item.masterId && <span>　{item.id}</span>}</div>
        <h2 aria-live="polite">{item.name}</h2>
        {item.nameEn && <p>{item.nameEn}</p>}
        {id !== "weapons" && item.detail && item.detail !== item.nameEn && item.detail !== item.classTier && <p>{item.detail}</p>}
        <Badges item={item} />
      </div>
    </header>
    <ReferenceLinks category={category} item={item} />
    {id === "jobs" ? <JobDetails job={item as SelectableJobCatalogEntry} />
      : id === "weapon-skills" ? <SkillDetails skill={item as Skill} navigate={navigate} />
      : <Coverage {...{ item, id, skills, navigate }} />}
    <details className="evidence">
      <summary>表示と集計の見方</summary>
      <p>接続状況は登録効果の計算対応範囲を示します。全性能の対応や実測一致を保証するものではありません。下書きは未検証です。</p>
      <p>得意武器は元データに明記されたものを表示します。未登録の項目には、該当なしと未調査の両方が含まれます。</p>
      {id === "weapons" && <p>スキル名検索は説明のみの名称も対象です。効果分類は登録済みの数値効果に基づき、HP上昇には守護・神威などを含みます。未分類の武器にも効果がある場合があります。</p>}
    </details>
  </>;
}
