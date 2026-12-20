import { ChangeHighlight } from "./Controls";
import { Delta, type Snapshot } from "./Comparison";
import * as React from "react";
import { useScreen } from "./screen";

export function PrimaryMetrics({ baseline }: { baseline?: Snapshot }) {
  const { metrics } = useScreen();
  const values: Record<string, string> = metrics?.values ?? {};
  const criticalMode = metrics?.criticalMode;
  return (
    <section className="metric-grid primary-metrics" aria-label="ダメージ計算（検証中）">
      <article
        id="body-card"
        className={criticalMode ? "metric-card body-card critical-mode" : "metric-card body-card"}
      >
        <div id="body-icon" className="metric-icon" aria-hidden="true">
          {values["body-icon"] ?? "◇"}
        </div>
        <p>通常ダメージ基準値</p>
        <strong id="body-expected">{values["body-expected"] ?? "—"}</strong>
        <ChangeHighlight value={values["body-expected"] ?? ""} />
        {baseline && <Delta current={metrics?.comparison.damage} base={baseline.damage} />}
        <small id="body-range">乱数範囲　{values["body-range"] ?? "—"}</small>
        <small id="body-note" className="metric-note" hidden={!values["body-note"]}>
          {values["body-note"] ?? "—"}
        </small>
      </article>
      <article className="metric-card status-card hp-card">
        <p>最大HP</p>
        <strong id="protagonist-hp">{values["protagonist-hp"] ?? "—"}</strong>
        <ChangeHighlight value={values["protagonist-hp"] ?? ""} />
        {baseline && <Delta current={metrics?.comparison.hp} base={baseline.hp} />}
        <small id="protagonist-hp-note">{values["protagonist-hp-note"] ?? "—"}</small>
      </article>
    </section>
  );
}

export function LocalMetrics() {
  const values: Record<string, string> = useScreen().metrics?.values ?? {};
  return (
    <section className="surface result-group metric-details">
      <h2>ステータス・ダメージ詳細</h2>
      <div className="metric-grid local-result-grid">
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
      <details className="other-skill-results">
        <summary><h3 id="other-skill-results-title">その他スキル</h3></summary>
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
      </details>
    </section>
  );
}
