import { createRoot } from "react-dom/client";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { BookOpen, ChevronRight, Gem, SlidersHorizontal, Sparkles, Sword, UsersRound, UserRoundCog } from "lucide-react";
import type { Payload } from "@gbf/ui/payload";
import { Button } from "@gbf/ui/components/ui/button";
import { Input } from "@gbf/ui/components/ui/input";
import { PageNavigation } from "../shared/PageNavigation";
import { readTool, registerPageTools } from "../shared/calculatorWebMcp.js";
import { connectionLabels } from "./catalogProgressFilter";
import { loadDataList, searchDirectory, type Criteria } from "./dataList";
import { number } from "./labels";
import { Filters } from "./Filters";
import { Badges, EntryDetails } from "./Entries";
import { Measurements, SkillIcon, skillQuery, type Skill } from "./SkillDirectory";

const PAGE_SIZE = 50;
const icons = { weapons: Sword, "weapon-skills": Sparkles, summons: Gem, characters: UsersRound, jobs: UserRoundCog };
let activeCategoryId = skillQuery ? "weapon-skills" : "weapons";
const format = (value?: number) => value == null ? "—" : number.format(value);

function Summary({ progress, id, change }: { progress: Payload; id: string; change: (id: string) => void }) {
  return <section className="surface directory-summary" aria-label="登録状況">
    <div className="summary-scroll">
      <table id="summary-grid" aria-label="種別ごとの登録状況">
        <thead><tr>
          <th scope="col">データ種別</th><th scope="col">登録数</th><th scope="col">参考件数</th>
          {Object.values(connectionLabels).map(label => <th scope="col" key={label}>{label}</th>)}
          <th scope="col">欠損あり</th><th scope="col">未検証</th>
        </tr></thead>
        <tbody>{progress.categories.map((c: Payload) => {
          const Icon = icons[c.id as keyof typeof icons] ?? BookOpen;
          return <tr key={c.id} className={id === c.id ? "current-category" : ""}>
            <th scope="row"><button type="button" data-category={c.id} aria-pressed={id === c.id} onClick={() => change(c.id)}>
              {c.id === "weapon-skills" && <span aria-hidden="true">└</span>}
              <Icon size={16} aria-hidden="true" />{c.label}
            </button></th>
            <td><strong>{format(c.registeredCount)}</strong></td><td>{format(c.targetCount)}</td>
            {[...Object.keys(connectionLabels), "missing", "unverified"].map(key =>
              <td key={key}>{format(c.stateCounts?.[key])}</td>)}
          </tr>;
        })}</tbody>
      </table>
    </div>
    <p className="summary-note">参考件数は{progress.targetSource}（{progress.targetConfirmedAt}）に基づきます。収録範囲が一致するかは未確認です。— は集計対象外またはデータ未取得です。</p>
  </section>;
}

function Catalog({ progress }: { progress: Payload }) {
  const [id, setId] = useState(activeCategoryId);
  const [saved, setSaved] = useState<Record<string, Criteria>>(skillQuery ? { "weapon-skills": { query: skillQuery } } : {});
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string>();
  const [expanded, setExpanded] = useState(false);
  const details = useRef<HTMLElement>(null);
  const category = progress.categories.find((c: Payload) => c.id === id);
  const skills = progress.categories.find((c: Payload) => c.id === "weapon-skills").items;
  const filters = saved[id] ?? {};
  const rows = useMemo(() => category.items ? searchDirectory(category, saved[category.id] ?? {}) : [], [category, saved]);
  const total = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const visible = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const entry = visible.find(item => item.id === selected) ?? visible[0];
  const activeFilters = Object.keys(filters).filter(k => k !== "query" && filters[k]).length;
  const isSkill = id === "weapon-skills";

  // With a sticky picker, the previous article's heading may be above the viewport.
  useLayoutEffect(() => {
    const panel = details.current;
    if (panel && panel.getBoundingClientRect().top < 0) panel.scrollIntoView({ block: "start" });
  }, [id, entry?.id]);

  function goToPage(next: number) {
    setPage(next);
    setSelected(undefined);
  }
  function update(next: Criteria) {
    setSaved({ ...saved, [id]: next });
    goToPage(1);
  }
  function changeCategory(next: string, target?: string) {
    activeCategoryId = next;
    setId(next);
    setExpanded(false);
    goToPage(1);
    if (target) {
      setSaved({ ...saved, [next]: { query: target } });
      setSelected(target);
    }
  }
  function reveal(target: string) {
    setSelected(target);
    if (window.matchMedia?.("(max-width: 860px)").matches) {
      details.current?.focus({ preventScroll: true });
      details.current?.scrollIntoView({ block: "start" });
    }
  }

  return <main className="progress-workspace">
    <Summary progress={progress} id={id} change={changeCategory} />
    <div className="directory-columns">
      <section className="surface directory-picker" id="directory-picker" aria-label="データ選択">
        <div className="directory-controls">
          <select aria-label="データ種別" value={id} onChange={e => changeCategory(e.target.value)}>
            {progress.categories.map((c: Payload) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
          <Input type="search" id="catalog-search" autoComplete="off" value={String(filters.query ?? "")}
            aria-label={isSkill ? "名前・ID・効果文で検索" : "名前・IDで検索"}
            placeholder={isSkill ? "名前・ID・効果文で検索" : "名前・IDで検索"}
            onChange={e => update({ ...filters, query: e.target.value })} />
        </div>
        {!category.items ? <p role="alert">{category.label}を読み込めませんでした。ページを再読み込みしてください。</p> : <>
          <div className="directory-options">
            <button type="button" aria-expanded={expanded} aria-controls="catalog-filters" onClick={() => setExpanded(!expanded)}>
              <SlidersHorizontal size={15} />絞り込み{activeFilters > 0 && "（" + activeFilters + "）"}
            </button>
            <button id="clear-filters" type="button" onClick={() => update({})}>クリア</button>
            <span id="list-status" role="status">{format(rows.length)} / {format(category.registeredCount)}件</span>
          </div>
          <div id="catalog-filters" hidden={!expanded}>
            {expanded && <div className="catalog-filters">
              <Filters category={category} filters={filters} change={(key,value) => update({ ...filters, [key]: value })} />
            </div>}
          </div>
          <div id="catalog-list" key={JSON.stringify([id, page, filters])}>
            {visible.length === 0 && <p className="empty-state">条件に一致するデータがありません。</p>}
            {visible.map((item: Payload) => <button type="button" key={item.id} className="catalog-entry"
              aria-pressed={item === entry} aria-controls="entry-details" onClick={() => reveal(item.id)}>
              {isSkill && <SkillIcon skill={item as Skill} />}
              <span className="entry-identity"><strong>{item.name}</strong><code>{item.id}</code></span>
              <Badges item={item} compact />
              <ChevronRight size={16} aria-hidden="true" />
            </button>)}
          </div>
          {total > 1 && <nav className="pagination" aria-label="一覧ページ">
            <Button variant="outline" disabled={page === 1} onClick={() => goToPage(page - 1)}>前へ</Button>
            <span>{page} / {total}</span>
            <Button variant="outline" disabled={page === total} onClick={() => goToPage(page + 1)}>次へ</Button>
          </nav>}
        </>}
      </section>
      <article className="surface directory-details" ref={details} id="entry-details" tabIndex={-1} aria-label="選択したデータの詳細">
        {entry ? <EntryDetails key={id + entry.id} item={entry} category={category} skills={skills} navigate={changeCategory} />
          : <p className="empty-state"><BookOpen size={30} />一覧から項目を選択すると、詳細を表示します。</p>}
        <a className="back-to-picker" href="#directory-picker">一覧に戻る</a>
      </article>
    </div>
  </main>;
}

const measurements = window.location.pathname === "/measurements.html";
createRoot(document.getElementById("page-navigation")!).render(<PageNavigation current={measurements ? "/measurements.html" : "/progress.html"} />);
const root = createRoot(document.getElementById("root")!);
root.render(<p id="progress-state" role="status">データを読み込んでいます</p>);
if (measurements) root.render(<Measurements />);
else try {
  const progress = await loadDataList();
  root.render(<Catalog progress={progress} />);
  registerPageTools([
    readTool("search_calculator_catalog",
      "データリストを名前・IDなどで検索。検証状態と登録済みの計算対応状況を含む10件ずつ。カテゴリ省略時は表示中のカテゴリ。",
      async ({ category = activeCategoryId, query = "", offset = 0 }) => {
        const source = progress.categories.find((entry: Payload) => entry.id === category);
        if (!source || !Number.isSafeInteger(offset) || offset < 0 || typeof query !== "string") throw Error("検索条件が不正です");
        const matches = searchDirectory(source, { query });
        return { category, total: matches.length, offset, items: matches.slice(offset, offset + 10) };
      },
      {
        category: { type: "string", enum: progress.categories.map((entry: Payload) => entry.id) },
        query: { type: "string", maxLength: 200 },
        offset: { type: "integer", minimum: 0 },
      }),
  ]);
} catch (error) {
  root.render(<p id="progress-state" className="error-text" role="alert">
    {error instanceof Error ? error.message : String(error)}
  </p>);
}
