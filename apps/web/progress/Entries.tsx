import type { Payload } from "@gbf/ui/payload";
import { useRef } from "react";
import { connectionLabels, facetLabels, categoryFacetKeys } from "./catalog-progress-filter.js";
import * as React from "react";
import { elementLabels, matrixLabels, matrixStatuses } from "./labels";

function Details({ item, id, ref }: { item: Payload; id: string; ref?: React.Ref<HTMLDetailsElement> }) {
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
          {facetLabels[key as keyof typeof facetLabels]}:{" "}
          {item.facets[key].join(" / ") || "未登録（なしとの区別は未確認）"}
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
              {e.structured ? "数値効果あり" : "説明・未構造化"} /{" "}
              {connectionLabels[e.connection as keyof typeof connectionLabels]} / {e.verificationStatus} / 実測:{" "}
              {e.observation}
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
export function Entry({ item, id }: { item: Payload; id: string }) {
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
          <span className="catalog-badge">
            {connectionLabels[item.coverage.connection as keyof typeof connectionLabels]}
          </span>
        </div>
      </div>
      <Details {...{ item, id }} />
    </article>
  );
}
function Summon({ item }: { item: Payload }) {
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
export function Summons({ items }: { items: Payload[] }) {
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
