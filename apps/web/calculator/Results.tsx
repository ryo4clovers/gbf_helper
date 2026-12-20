import { ChangeHighlight } from "./Controls";
import * as React from "react";
import { useScreen } from "./screen";
import { Card } from "@gbf/ui/components/ui/card";

export function Predictions() {
  const { prediction } = useScreen();
  return (
    <section className="surface result-group prediction-group">
      <div className="section-heading compact">
        <div>
          <h2>本家予測ダメージ（推定）</h2>
        </div>
      </div>
      <div className="metric-grid prediction-grid">
        <Card className="metric-card prediction-card">
          <p>等倍</p>
          <strong id="game-normal-prediction">{prediction?.normal ?? "—"}</strong>
          <ChangeHighlight value={prediction?.normal ?? ""} />
          <small>乱数なし</small>
        </Card>
        <Card className="metric-card advantage-card">
          <p>有利属性</p>
          <strong id="game-advantage-prediction">{prediction?.advantage ?? "—"}</strong>
          <ChangeHighlight value={prediction?.advantage ?? ""} />
          <small id="game-advantage-note">{prediction?.note ?? "—"}</small>
        </Card>
      </div>
    </section>
  );
}

export function Breakdown() {
  const { details } = useScreen();
  return (
    <>
      <details className="surface breakdown-surface">
        <summary>計算内訳</summary>
        <div className="breakdown-chips">
          <span id="calculation-model" className="model-chip">
            {details?.model ?? "計算モデル —"}
          </span>
          <span id="pattern-count" className="count-chip">
            {details?.patterns ?? "— patterns"}
          </span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>段階</th>
                <th>倍率</th>
                <th>適用後</th>
              </tr>
            </thead>
            <tbody id="stage-rows">
              {details ? (
                details.rows.map(([name, multiplier, output], index) => (
                  <tr key={index}>
                    <td>{name}</td>
                    <td>{multiplier}</td>
                    <td>{output}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={3} className="empty-cell">
                    計算すると内訳を表示します
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </details>
      {details && details.notices.length > 0 && (
        <section id="notice-panel" className="notice-panel">
          <div className="notice-icon" aria-hidden="true">
            !
          </div>
          <div>
            <h2>確認事項</h2>
            <ul id="notice-list">
              {details.notices.map((notice, i) => (
                <li key={i}>{notice}</li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </>
  );
}
