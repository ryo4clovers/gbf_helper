import type { Payload } from "@gbf/ui/payload";
import { createRoot } from "react-dom/client";
import { useState, useRef, useMemo } from "react";
import { Button } from "@gbf/ui/components/ui/button";
import { Input } from "@gbf/ui/components/ui/input";
import {
  connectionLabels,
  facetLabels,
  categoryFacetKeys,
  filterCatalogItems,
  facetOptions,
} from "./catalog-progress-filter.js";
import { readTool, registerPageTools } from "../shared/calculator-webmcp.js";
const number = new Intl.NumberFormat("ja-JP");
const PAGE_SIZE = 50;
const elementLabels: Record<string,string> = { 0: "属性可変", 1: "火", 2: "水", 3: "土", 4: "風", 5: "光", 6: "闇" };
const matrixLabels: Record<string,string> = { stats: "ステータス", main: "メイン加護", sub: "サブ加護", call: "召喚ダメージ" };
const matrixStatuses: Record<string,string> = { "○": "対応済み", "△": "一部対応", "×": "未対応", "？": "未確認", "―": "対象外" };

let activeCategoryId = "weapons";
function Summary({ c }: {c:Payload}) {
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
function Filters({ category, filters, change }: {category:Payload;filters:Record<string,string|boolean>;change:(key:string,value:string | boolean)=>void}) {
  type FilterOption = [string, string, {value:string; label:string}[] | null];
  const options = useMemo<FilterOption[]>(() => {
    const distinct = (key:string) => [...new Set<string>(category.items.map((item: Payload) => item[key]))].sort();
    return [
      ["rarity", "レアリティ", distinct("rarity").map((value) => ({ value, label: value }))],
      [
        "element",
        "属性",
        distinct("elementCode").map((value) => ({ value, label: elementLabels[value] ?? "属性不明" })),
      ],
      ...categoryFacetKeys(category.id).map((key):FilterOption => [
        key,
        facetLabels[key as keyof typeof facetLabels],
        key === "skills" ? null : facetOptions(category.items, key),
      ]),
      [
        "connection",
        "登録効果の接続",
        Object.entries(connectionLabels).map(([value, label]) => ({ value, label })),
      ],
      [
        "verification",
        "登録情報の検証",
        ["検証済み", "下書き", "未着手"].map((value) => ({ value, label: value })),
      ],
    ];
  }, [category]);
  return (
    <>
      {options.map(([key, label, values]) => {
        const props = {
          id: "filter-" + key,
          value: String(filters[key] ?? ""),
          onChange: (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => change(key, e.target.value),
        };
        return (
          <label key={key} className="filter-field">
            {label}
            {values ? (
              <select {...props}>
                <option value="">すべて</option>
                {values.map((o: Payload) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : (
              <>
                （部分一致）
                <Input type="search" placeholder="例: 神威 / 守護" {...props} />
              </>
            )}
          </label>
        );
      })}
      {[
        ["missing", "欠損あり"],
        ["unknown", "未確認事項あり"],
      ].map(([key, label]) => (
        <label key={key} className="filter-check">
          <input
            id={"filter-" + key}
            type="checkbox"
            checked={!!filters[key]}
            onChange={(e) => change(key, e.target.checked)}
          />
          {label}
        </label>
      ))}
    </>
  );
}
function Details({ item, id, ref }: {item:Payload;id:string;ref?:React.Ref<HTMLDetailsElement>}) {
  const c = item.coverage;
  return (
    <details className="coverage-details" ref={ref}>
      <summary>詳細・不足理由・効果 ({c.effects.length})</summary>
      {c.missing.length ? (
        <p className="missing-reasons">欠損: {c.missing.join(" / ")}</p>
      ) : (
        <p>確認対象の欠損なし（全情報の完全性を保証するものではありません）</p>
      )}
      {categoryFacetKeys(id).map((key) => (
        <p key={key}>
          {facetLabels[key as keyof typeof facetLabels]}: {item.facets[key].join(" / ") || "未登録（なしとの区別は未確認）"}
        </p>
      ))}
      <p>未確認: {c.unknown.join(" / ")}</p>
      {Object.entries<Payload>(c.matrix ?? {}).map(([key, cell]) => (
        <p key={key}>
          {matrixLabels[key]} {cell.status} {matrixStatuses[cell.status]}: {cell.reason}
        </p>
      ))}
      {c.source && (
        <p className="evidence">
          登録情報の出典: {c.source} / {c.confirmedAt || "確認日未登録"}
        </p>
      )}
      <ul>
        {c.effects.map((e: Payload, i: number) => (
          <li className="effect-detail" key={i}>
            <strong>{e.name}</strong>
            <p>
              {e.structured ? "数値効果あり" : "説明・未構造化"} / {connectionLabels[e.connection as keyof typeof connectionLabels]} /{" "}
              {e.verificationStatus} / 実測: {e.observation}
            </p>
            <p>{e.scope}</p>
            {!!e.evidence.length && <p className="evidence">接続根拠: {e.evidence.join(" → ")}</p>}
            {e.source && (
              <p className="evidence">
                出典: {e.source} / {e.confirmedAt ? "確認日: " + e.confirmedAt : "確認日未登録"}
              </p>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
function Entry({ item, id }: {item:Payload;id:string}) {
  return (
    <article className="catalog-entry">
      <div className="catalog-row">
        <div className="catalog-identity">
          <strong className="catalog-name">{item.name}</strong>
          <code className="catalog-id">{item.id}</code>
        </div>
        <span className="catalog-detail">{item.detail}</span>
        <div className="catalog-badges">
          <span className={"catalog-badge element-" + item.elementCode}>
            {elementLabels[item.elementCode] ?? "属性不明"}
          </span>
          <span className="catalog-badge rarity">{item.rarity}</span>
          <span className="catalog-badge">{item.verificationStatus}</span>
          <span className="catalog-badge">{connectionLabels[item.coverage.connection as keyof typeof connectionLabels]}</span>
        </div>
      </div>
      <Details {...{ item, id }} />
    </article>
  );
}
function Summon({ item }: {item:Payload}) {
  const ref = useRef<HTMLDetailsElement>(null);
  function reveal() {
    ref.current!.open = true;
    ref.current!.scrollIntoView({ block: "nearest" });
  }
  return (
    <tr>
      <th scope="row" className="matrix-identity">
        <strong>{item.name}</strong>
        <p>
          {elementLabels[item.elementCode]} / {item.rarity}
        </p>
        <code className="catalog-id">{item.id}</code>
      </th>
      {Object.entries(matrixLabels).map(([key, label]) => {
        const cell = item.coverage.matrix[key],
          text = matrixStatuses[cell.status];
        return (
          <td key={key}>
            <button
              type="button"
              className="matrix-cell"
              title={cell.reason}
              aria-label={[item.name, label, text, cell.reason].join(" ")}
              onClick={reveal}
            >
              {cell.status} {text}
            </button>
          </td>
        );
      })}
      <td className="matrix-details">
        <p>{item.verificationStatus} / 実測範囲未確認</p>
        <Details ref={ref} item={item} id="summons" />
      </td>
    </tr>
  );
}
function Summons({ items }: {items:Payload[]}) {
  return (
    <div className="matrix-scroll">
      <table className="coverage-matrix">
        <caption>召喚石の対応表（現在の登録範囲。実測検証は別表示）</caption>
        <thead>
          <tr>
            {["召喚石", ...Object.values(matrixLabels), "検証・詳細"].map((label) => (
              <th scope="col" key={label}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <Summon key={item.id} item={item} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Catalog({ progress }: {progress:Payload}) {
  const [id, setId] = useState(activeCategoryId),
    [saved, setSaved] = useState<Record<string,Record<string,string | boolean>>>({}),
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
            <p>
              登録内容の不足・計算への接続・検証状態を分けて確認できます。件数の母数は現在の登録データです。
            </p>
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
          <label className="catalog-search">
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
              className={"catalog-tab" + (c.id === id ? " active" : "")}
              role="tab"
              key={c.id}
              aria-selected={id === c.id}
              onClick={() => {
                activeCategoryId = c.id;
                setId(c.id);
                setPage(1);
              }}
            >
              {c.label} {number.format(c.registeredCount)}
            </button>
          ))}
        </div>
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
      </section>
    </main>
  );
}
const root = createRoot(document.getElementById("root")!);
root.render(
  <p id="progress-state" role="status">
    カタログを読み込んでいます
  </p>,
);
try {
  const response = await fetch("/api/catalog-progress");
  if (!response.ok) throw Error("カタログを読み込めませんでした");
  const progress = await response.json();
  root.render(<Catalog progress={progress} />);
  registerPageTools([
    readTool(
      "search_calculator_catalog",
      "登録カタログを名前・IDなどで検索。検証状態と計算対応状況を含む10件ずつ。カテゴリ省略時は表示中のカテゴリ。",
      ({ category = activeCategoryId, query = "", offset = 0 }) => {
        const source = progress.categories.find((entry: Payload) => entry.id === category);
        if (!source || !Number.isSafeInteger(offset) || offset < 0) throw Error("検索条件が不正です");
        const matches = filterCatalogItems(source.items, { query });
        return { category, total: matches.length, offset, items: matches.slice(offset, offset + 10) };
      },
      {
        category: { type: "string", enum: progress.categories.map((entry: Payload) => entry.id) },
        query: { type: "string", maxLength: 200 },
        offset: { type: "integer", minimum: 0 },
      },
    ),
  ]);
} catch (error) {
  root.render(
    <p id="progress-state" className="error-text" role="alert">
      {(error instanceof Error ? error.message : String(error))}
    </p>,
  );
}
