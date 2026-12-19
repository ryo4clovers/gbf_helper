import * as React from "react";
import { useScreen } from "./screen";
import { Card } from "@gbf/ui/components/ui/card";

export function Predictions() {
  const { prediction } = useScreen();
  return (
    <section className="surface result-group prediction-group">
      <div className="section-heading compact">
        <div>
          <span className="step">A</span>
          <h2>本家予測ダメージ表示（推定）</h2>
        </div>
      </div>
      <p className="result-group-description">本家の編成画面と照合するための、乱数を含まない代表値です。</p>
      <div className="metric-grid prediction-grid">
        <Card className="metric-card prediction-card">
          <div className="metric-icon" aria-hidden="true">
            ◇
          </div>
          <p>予測ダメージ</p>
          <strong id="game-normal-prediction">{prediction?.normal ?? "—"}</strong>
          <small>等倍条件</small>
        </Card>
        <Card className="metric-card advantage-card">
          <div className="metric-icon" aria-hidden="true">
            ▲
          </div>
          <p>対有利予測ダメージ</p>
          <strong id="game-advantage-prediction">{prediction?.advantage ?? "—"}</strong>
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
      <section className="surface breakdown-surface">
        <div className="section-heading compact">
          <div>
            <span className="step">C</span>
            <h2>計算内訳</h2>
          </div>
          <div className="breakdown-chips">
            <span id="calculation-model" className="model-chip">
              {details?.model ?? "計算モデル —"}
            </span>
            <span id="pattern-count" className="count-chip">
              {details?.patterns ?? "— patterns"}
            </span>
          </div>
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
      </section>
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
