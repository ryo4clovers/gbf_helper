import { PageNavigation } from "../shared/PageNavigation";
import type { Payload } from "@gbf/ui/payload";
import { createRoot } from "react-dom/client";
import { useState } from "react";
import { Button } from "@gbf/ui/components/ui/button";
import { Input } from "@gbf/ui/components/ui/input";
import { connectionLabels, filterCatalogItems } from "./catalogProgressFilter.js";
import { readTool, registerPageTools } from "../shared/calculatorWebMcp.js";
import { number } from "./labels";
import { Filters } from "./Filters";
import { Entry, Summons } from "./Entries";

import { Measurements, SkillDirectory, skillQuery, loadSkillDirectory, matchesSkill } from "./SkillDirectory";

const PAGE_SIZE = 50;

let activeCategoryId = skillQuery === null ? "weapons" : "weapon-skills";
function Summary({ c }: { c: Payload }) {
  return (
    <article className={"summary-card " + c.id}>
      <h2 className="summary-label">{c.label}</h2>
      <p className="summary-value">{number.format(c.registeredCount)}件</p>
      <p className="summary-note">
        参考件数 {number.format(c.targetCount)}（収録範囲の差があるため未収録件数ではありません）
      </p>
      {Object.entries(connectionLabels).map(([key, label]) => (
        <p key={key} className="summary-state">
          {label}: {number.format(c.stateCounts[key])}件
        </p>
      ))}
      <p className="summary-state">
        確認できる欠損あり: {number.format(c.stateCounts.missing)}件 / 未検証:{" "}
        {number.format(c.stateCounts.unverified)}件
      </p>
    </article>
  );
}

function Catalog({ progress }: { progress: Payload }) {
  const [showSkills, setShowSkills] = useState(skillQuery !== null);
  const [id, setId] = useState("weapons"),
    [saved, setSaved] = useState<Record<string, Record<string, string | boolean>>>({}),
    [page, setPage] = useState(1);
  const category = progress.categories.find((c: Payload) => c.id === id),
    filters = saved[id] ?? {};
  function change(key: string, value: string | boolean) {
    setSaved({ ...saved, [id]: { ...filters, [key]: value } });
    setPage(1);
  }
  const items = filterCatalogItems(category.items, filters),
    total = Math.max(1, Math.ceil(items.length / PAGE_SIZE)),
    visible = items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  return (
    <main className="progress-workspace">
      <section className="surface progress-intro">
        <div>
          <span className="step">DATA</span>
          <div>
            <h2>計算機で選択できるデータ</h2>
            <p>登録内容の不足・計算への接続・検証状態を分けて確認できます。件数の母数は現在の登録データです。</p>
          </div>
        </div>
        <p id="target-note" className="scope-note">
          参考母数: {progress.targetSource}（{progress.targetConfirmedAt}
          ）。基準と登録の収録範囲の一致は未確認です。
        </p>
      </section>

      <section id="summary-grid" className="progress-summary-grid" aria-label="カタログ登録進捗">
        {progress.categories.map((c: Payload) => (
          <Summary key={c.id} c={c} />
        ))}
      </section>

      <section className="surface catalog-panel">
        <div className="catalog-toolbar">
          <div>
            <span className="step">LIST</span>
            <h2>登録済み一覧</h2>
          </div>
          <label className="catalog-search" hidden={showSkills} style={showSkills ? {display:"none"} : undefined}>
            <span>名前・IDで検索</span>
            <Input
              id="catalog-search"
              value={String(filters.query ?? "")}
              onChange={(e) => change("query", e.target.value)}
              type="search"
              placeholder="例: レヴィアン / 1040101500"
              autoComplete="off"
            />
          </label>
        </div>
        <div id="catalog-tabs" className="catalog-tabs" role="tablist" aria-label="カタログ種別">
          {progress.categories.map((c: Payload) => (
            <button
              type="button"
              className={"catalog-tab" + (!showSkills && c.id === id ? " active" : "")}
              role="tab"
              key={c.id}
              aria-selected={!showSkills && id === c.id}
              onClick={() => {
                setShowSkills(false);
                activeCategoryId = c.id;
                setId(c.id);
                setPage(1);
              }}
            >
              {c.label} {number.format(c.registeredCount)}
            </button>
          ))}
          <button type="button" role="tab" className={"catalog-tab" + (showSkills ? " active" : "")}
            aria-selected={showSkills} onClick={() => { activeCategoryId = "weapon-skills"; setShowSkills(true); }}>武器スキル一覧</button>
        </div>
        {showSkills ? <SkillDirectory /> : <>
        <div id="catalog-filters" className="catalog-filters" aria-label="カタログ絞り込み">
          <Filters {...{ category, filters, change }} />
        </div>
        <Button
          variant="outline"
          id="clear-filters"
          onClick={() => {
            setSaved({ ...saved, [id]: {} });
            setPage(1);
          }}
          type="button"
        >
          絞り込みをクリア
        </Button>
        <p className="coverage-legend">
          ○ 対応済み · △ 一部対応 · × 未対応 · ？ 未確認 · ―
          対象外。欠損と対象外は別です。詳細で理由を確認できます。
        </p>
        <p className="coverage-legend">
          「登録効果は接続あり」は登録された数値効果の範囲です。全性能の対応や実測一致を意味しません。下書きは未検証です。得意武器等は元データの明示表記のみを使用し、シリーズ未登録を「なし」とは扱いません。
        </p>
        <p id="skill-filter-note" hidden={id !== "weapons"} className="coverage-legend">
          武器のスキル名検索は説明のみの名称も対象です。効果分類は登録された構造化数値効果に基づき、名称から推測しません。HP上昇には守護・神威などの登録HP効果が含まれます。未分類は効果なしを意味しません。
        </p>
        <div className="list-status-row">
          <p id="list-status" aria-live="polite">
            {category.label}: {number.format(items.length)}件 / 登録{number.format(category.items.length)}件（
            {page} / {total}ページ）
          </p>
          <p className="list-legend">
            <span>属性</span>
            <span>レアリティ</span>
            <span>検証状態</span>
          </p>
        </div>
        <div id="catalog-list" className="catalog-list" role="tabpanel">
          {!visible.length ? (
            <p className="empty-state">
              条件に一致する登録データはありません。条件を変更するか、絞り込みをクリアしてください。
            </p>
          ) : id === "summons" ? (
            <Summons items={visible} />
          ) : (
            visible.map((item: Payload) => <Entry key={item.id} item={item} id={id} />)
          )}
        </div>
        <nav id="pagination" className="pagination" aria-label="一覧ページ">
          {total > 1 && (
            <>
              <Button variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>
                前へ
              </Button>
              <span>
                {page} / {total}
              </span>
              <Button variant="outline" disabled={page === total} onClick={() => setPage(page + 1)}>
                次へ
              </Button>
            </>
          )}
        </nav>
        </>}
      </section>
    </main>
  );
}
const measurements = window.location.pathname === "/measurements.html";
createRoot(document.getElementById("page-navigation")!).render(<PageNavigation current={measurements ? "/measurements.html" : "/progress.html"} />);
const root = createRoot(document.getElementById("root")!);
root.render(
  <p id="progress-state" role="status">
    カタログを読み込んでいます
  </p>,
);
if (measurements) root.render(<Measurements />);
else try {
  const response = await fetch("/api/catalog-progress");
  if (!response.ok) throw Error("カタログを読み込めませんでした");
  const progress = await response.json();
  root.render(<Catalog progress={progress} />);
  registerPageTools([
    readTool(
      "search_calculator_catalog",
      "登録カタログを名前・IDなどで検索。検証状態と計算対応状況を含む10件ずつ。カテゴリ省略時は表示中のカテゴリ。",
      async ({ category = activeCategoryId, query = "", offset = 0 }) => {
        if (!Number.isSafeInteger(offset) || offset < 0 || typeof query !== "string") throw Error("検索条件が不正です");
        if (category === "weapon-skills") {
          const matches = (await loadSkillDirectory()).filter(s => matchesSkill(s, query));
          return { category, total: matches.length, offset, items: matches.slice(offset, offset + 10) };
        }
        const source = progress.categories.find((entry: Payload) => entry.id === category);
        if (!source) throw Error("検索条件が不正です");
        const matches = filterCatalogItems(source.items, { query });
        return { category, total: matches.length, offset, items: matches.slice(offset, offset + 10) };
      },
      {
        category: { type: "string", enum: [...progress.categories.map((entry: Payload) => entry.id), "weapon-skills"] },
        query: { type: "string", maxLength: 200 },
        offset: { type: "integer", minimum: 0 },
      },
    ),
  ]);
} catch (error) {
  root.render(
    <p id="progress-state" className="error-text" role="alert">
      {error instanceof Error ? error.message : String(error)}
    </p>,
  );
}
