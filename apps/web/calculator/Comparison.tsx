import * as React from "react";
import { Button } from "@gbf/ui/components/ui/button";
import { formatDamage } from "./damageView";
import { useScreen } from "./screen";
import type { localMetrics } from "./computeLocalMetrics";

export type Snapshot = ReturnType<typeof localMetrics>["comparison"];

export function Delta({ current, base, rate = false }: { current?: number; base?: number; rate?: boolean }) {
  if (current == null || base == null || !Number.isFinite(current) || !Number.isFinite(base)) return <>—</>;
  const diff = Number((current - base).toFixed(3));
  if (!diff) return <span className="delta">変化なし</span>;
  const sign = diff > 0 ? "+" : "";
  const percent = !rate && base > 0 ? ` (${sign}${(diff * 100 / base).toFixed(2)}%)` : "";
  return (
    <span className={diff > 0 ? "delta gain" : "delta loss"}>
      {sign}{formatDamage(diff)}{rate ? " pt" : percent}
    </span>
  );
}

const rows = [
  ["damage", "通常ダメージ", false], ["hp", "最大HP", false],
  ["critical", "武器クリティカル率", true], ["da", "DA率", true], ["ta", "TA率", true],
] as const;

export function Comparison({ baseline, setBaseline }: {
  baseline?: Snapshot;
  setBaseline: (value?: Snapshot) => void;
}) {
  const { metrics, busy, error } = useScreen();
  const current = metrics?.comparison;
  return (
    <section className="surface comparison" aria-label="編成比較">
      <div className="comparison-actions">
        <h2>編成比較</h2>
        <Button type="button" variant="outline" disabled={!current || busy || error}
          onClick={() => setBaseline(current)}>
          {baseline ? "基準を更新" : "現在の結果を基準にする"}
        </Button>
        {baseline && <Button type="button" variant="outline" onClick={() => setBaseline()}>比較解除</Button>}
      </div>
      {baseline && (
        <>
          <p className="supporting-text">戦闘条件の変更も差に含みます。再読み込みで比較を解除します。</p>
          <dl>
            {rows.map(([key, label, rate]) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd>
                  {baseline[key] == null ? "—" : formatDamage(baseline[key]) + (rate ? "%" : "")}
                  {" → "}
                  {current?.[key] == null ? "—" : formatDamage(current[key]) + (rate ? "%" : "")}
                </dd>
                <dd><Delta current={current?.[key]} base={baseline[key]} rate={rate} /></dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}
