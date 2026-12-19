import * as React from "react";
import { useScreen } from "./screen";

export function LocalMetrics() {
  const { values, criticalMode } = useScreen().metrics ?? { values: {}, criticalMode: false };
  return (
    <>
      <div className="metric-grid local-result-grid">
        <article
          id="body-card"
          className={criticalMode ? "metric-card body-card critical-mode" : "metric-card body-card"}
        >
          <div id="body-icon" className="metric-icon" aria-hidden="true">
            {values["body-icon"] ?? "◇"}
          </div>
          <p>通常ダメージ</p>
          <strong id="body-expected">{values["body-expected"] ?? "—"}</strong>
          <small id="body-range">{values["body-range"] ?? "—"}</small>
          <small id="body-note" className="metric-note" hidden={!values["body-note"]}>
            {values["body-note"] ?? "—"}
          </small>
        </article>
        <article className="metric-card status-card hp-card">
          <div className="metric-icon" aria-hidden="true">
            ♥
          </div>
          <p>HP</p>
          <strong id="protagonist-hp">{values["protagonist-hp"] ?? "—"}</strong>
          <small id="protagonist-hp-note">{values["protagonist-hp-note"] ?? "—"}</small>
        </article>
        <article className="metric-card status-card critical-rate-card">
          <div className="metric-icon" aria-hidden="true">
            ％
          </div>
          <p>クリティカル率</p>
          <strong id="critical-rate">{values["critical-rate"] ?? "—"}</strong>
          <small id="critical-rate-note">{values["critical-rate-note"] ?? "現在の敵属性条件"}</small>
        </article>
        <article className="metric-card status-card multiattack-rate-card">
          <div className="metric-icon" aria-hidden="true">
            連
          </div>
          <p>連撃率</p>
          <strong className="multiattack-rate-values">
            <span>
              DA <b id="da-rate">{values["da-rate"] ?? "—"}</b>
            </span>
            <span>
              TA <b id="ta-rate">{values["ta-rate"] ?? "—"}</b>
            </span>
          </strong>
          <small id="multiattack-rate-note">{values["multiattack-rate-note"] ?? "ジョブ・武器スキル"}</small>
        </article>
        <article className="metric-card status-card ability-damage-card">
          <div className="metric-icon" aria-hidden="true">
            ✦
          </div>
          <p>アーマーブレイクダメージ</p>
          <strong id="ability-damage-prediction">{values["ability-damage-prediction"] ?? "—"}</strong>
          <small id="ability-damage-note">{values["ability-damage-note"] ?? "減衰適用・アビ上限 —"}</small>
        </article>
        <article className="metric-card future-card ougi-card">
          <div className="metric-icon" aria-hidden="true">
            ◆
          </div>
          <p>奥義ダメージ</p>
          <strong>戦闘画面で計算</strong>
          <small>対応：フォールン・ソード4凸Lv150／エレシュキガルLv250</small>
        </article>
        <article className="metric-card status-card incoming-damage-card">
          <div className="metric-icon" aria-hidden="true">
            盾
          </div>
          <p>被ダメージ予測</p>
          <strong id="incoming-damage">{values["incoming-damage"] ?? "—"}</strong>
          <small id="incoming-damage-note">
            {values["incoming-damage-note"] ?? "敵攻撃10,000・乱数範囲 —"}
          </small>
        </article>
      </div>
      <section className="other-skill-results" aria-labelledby="other-skill-results-title">
        <div className="other-skill-heading">
          <h3 id="other-skill-results-title">その他スキル</h3>
          <small>補助効果と後段効果を集計</small>
        </div>
        <div className="other-skill-grid">
          <article>
            <span>防御力</span>
            <strong id="protagonist-defense-rate">{values["protagonist-defense-rate"] ?? "—"}</strong>
            <small id="protagonist-defense-note">
              {values["protagonist-defense-note"] ?? "ジョブ・LB・大事なもの"}
            </small>
          </article>
          <article>
            <span>与ダメージUP</span>
            <strong id="damage-dealt-rate">{values["damage-dealt-rate"] ?? "—"}</strong>
            <small id="damage-dealt-note">
              {values["damage-dealt-note"] ?? "減衰後にヒットごとに適用（上限処理は未解決）"}
            </small>
          </article>
          <article>
            <span>回復上限</span>
            <strong id="healing-cap-rate">{values["healing-cap-rate"] ?? "—"}</strong>
            <small id="healing-cap-note">{values["healing-cap-note"] ?? "スキルによるHP回復の上限"}</small>
          </article>
          <article>
            <span>弱体耐性</span>
            <strong id="debuff-resistance-rate">{values["debuff-resistance-rate"] ?? "—"}</strong>
            <small id="debuff-resistance-note">
              {values["debuff-resistance-note"] ?? "成功率100%の弱体を受ける確率 —"}
            </small>
          </article>
        </div>
      </section>
    </>
  );
}
