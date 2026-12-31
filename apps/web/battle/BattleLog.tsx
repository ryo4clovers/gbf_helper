import type { Payload } from "@gbf/ui/payload";

import { numberFormat } from "./simulation.js";
import { sumoRateBase } from "@gbf/battle/statBuffs.js";

export function Log({ events }: { events: Payload[] }) {
  return events.length ? (
    events.map((e, i) => (
      <article key={events.length - i} className={"log-entry " + e.kind}>
        <div className="log-topline">
          <span className="log-turn">TURN {e.turn}</span>
          <span className="log-amount">
            {e.amount == null ? "—" : (e.kind === "heal" ? "+" : "−") + numberFormat.format(e.amount)}
          </span>
        </div>
        <div className="log-copy">
          {e.actor} → {e.target}
        </div>
        <div className="log-note">{e.note}</div>
      </article>
    ))
  ) : (
    <div className="log-empty">行動すると、ダメージと回復がここへ時系列で記録されます。</div>
  );
}
export function Rates({ rates, error, bonus }: { rates: Payload; error?: string; bonus: { da: number; ta: number; source: string; single?: boolean; sumo?: boolean; forcedTA?: boolean } }) {
  const base: Payload = rates && bonus.sumo ? sumoRateBase({
    uncappedDoubleAttackRatePercent: rates.uncappedDoubleAttackRatePercent ?? rates.doubleAttackRatePercent,
    uncappedTripleAttackRatePercent: rates.uncappedTripleAttackRatePercent ?? rates.tripleAttackRatePercent,
    guaranteedMinimumAttackCount: rates.guaranteedMinimumAttackCount ?? 1,
  }, !!bonus.forcedTA) : rates;
  const scope = rates?.issues.includes("job-base-rate-unresolved")
    ? "ジョブ基礎率が未登録のため一部未反映"
    : "ジョブ基礎・コンプリート・育成・武器から自動計算" +
      (rates?.issues.includes("character-effects-unresolved") ? "（キャラ効果未反映）" : "");
  const title = rates?.contributions
    .map(
      (c: Payload) =>
        c.sourceName + ": DA " + c.doubleAttackRatePercent + "% / TA " + c.tripleAttackRatePercent + "%",
    )
    .join("\n");
  return (
    <div className="multiattack-summary" aria-label="主人公の連続攻撃率">
      {["double", "triple"].map((key) => (
        <div key={key}>
          <span>主人公{key === "double" ? "DA" : "TA"}率</span>
          <strong id={key + "-attack-rate"}>
            {bonus.single ? "0%" : rates ? numberFormat.format(Math.max(0, Math.min(100, base[key + "AttackRatePercent"] + (key === "double" ? bonus.da : bonus.ta)))) + "%" : error ? "—" : "計算中"}
          </strong>
        </div>
      ))}
      <small id="multiattack-scope" title={title}>
        {bonus.single ? bonus.source : rates ? scope : error || scope}
        {rates && (bonus.da || bonus.ta) ? `・${bonus.source}込み（暫定 DA＋${bonus.da} / TA＋${bonus.ta}）` : ""}
      </small>
    </div>
  );
}
