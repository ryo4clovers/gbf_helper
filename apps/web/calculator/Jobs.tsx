import type { Payload } from "@gbf/ui/payload";
import * as React from "react";
import { useFormation, editDeck } from "./formation";
import { EditorDialog, NumberField } from "./Controls";
import {
  calculateJobGrowthBonuses,
  normalizeJobGrowthLevels,
} from "@gbf/calculator/protagonist/jobGrowthConfig.js";
import { reconcileAbilitySelection } from "@gbf/calculator/protagonist/protagonistAbilities.js";
import { numberFormat } from "./damageView";
import { BonusField, type WeaponKinds } from "./BonusField";
import { jobBonusGroups, type bonusGroups, type Bonus } from "./bonusGroups";
export { BonusField };
export { JobCard } from "./JobCard";

function jobGrowthStageSummary(label: string, totals: Payload) {
  const values = [
    totals.attack > 0 ? `ATK +${numberFormat.format(totals.attack)}` : "",
    totals.hp > 0 ? `HP +${numberFormat.format(totals.hp)}` : "",
    totals.doubleAttackRatePercent > 0 ? `DA +${totals.doubleAttackRatePercent}%` : "",
    totals.tripleAttackRatePercent > 0 ? `TA +${totals.tripleAttackRatePercent}%` : "",
    totals.defensePercent > 0 ? `防御 +${totals.defensePercent}%` : "",
  ].filter(Boolean);
  return values.length > 0 ? `${label}: ${values.join(" / ")}` : "";
}

const LIMIT_BONUS_STATUS_LABELS = Object.freeze({
  connected: "計算接続済み",
  mixed: "一部計算接続",
  unconnected: "入力・保存のみ",
});
export function updateOtherBonus(protagonist: Payload, id: string, level: number) {
  const levels = { ...protagonist.otherLimitBonusLevels };
  if (level === 0) delete levels[id];
  else levels[id] = level;
  if (Object.keys(levels).length) protagonist.otherLimitBonusLevels = levels;
  else delete protagonist.otherLimitBonusLevels;
}

function level(player: Payload, entry: Bonus): number {
  const value = entry.field ? player[entry.field] : player.otherLimitBonusLevels?.[entry.id];
  return Number.isInteger(value) && value >= 0 && value <= 3 ? value : 0;
}

function setLevels(entries: Bonus[], stars: number) {
  editDeck(({ protagonist }) => {
    const player: Payload = protagonist;
    for (const entry of entries) {
      if (entry.field) player[entry.field] = stars;
      else updateOtherBonus(player, entry.id, stars);
    }
  });
}

function BonusGroup({ group, player, weaponKinds }: {
  group: typeof bonusGroups[number]; player: Payload; weaponKinds?: WeaponKinds;
}) {
  const { id, label, entries } = group;
  const [confirm, setConfirm] = React.useState(false);
  const stars = entries.reduce((sum, d) => sum + level(player, d), 0);
  const status = entries.every(d => d.connected) ? "connected" : entries.some(d => d.connected) ? "mixed" : "unconnected";
  return (
    <section className="limit-bonus-group" data-limit-bonus-group={id} aria-label={label}>
      <div className="lb-heading">
        <h3>{label}</h3>
        <button type="button" disabled={stars === entries.length * 3} aria-expanded={confirm}
          aria-label={label + "を一括強化"} onClick={() => setConfirm(!confirm)}>一括強化</button>
      </div>
      <div className="lb-meta">
        <span className={"limit-bonus-status " + status}>{LIMIT_BONUS_STATUS_LABELS[status]}</span>
        <span>★ {stars} / {entries.length * 3}</span>
      </div>
      {confirm && (
        <div className="lb-confirm">
          このグループの全{entries.length}項目を★3にしますか？
          <button type="button" onClick={() => setConfirm(false)}>キャンセル</button>
          <button type="button" onClick={() => { setLevels(entries, 3); setConfirm(false); }}>★3にする</button>
        </div>
      )}
      <div className="limit-bonus-grid">
        {entries.map(d => (
          <BonusField key={d.id} definition={d} image={"lb/" + d.id + ".png"} weaponKinds={weaponKinds}
            value={level(player, d)} update={v => setLevels([d], v)} />
        ))}
      </div>
      {entries.some(d => d.requiredRank || d.connectionScope) && (
        <details className="lb-notes">
          <summary>解放Rank・計算への反映</summary>
          {entries.map(d => (
            <p key={d.id}>{d.label} ・ {d.requiredRank ? "Rank " + d.requiredRank + " ・ " : ""}
              {d.connectionScope || (d.connected ? "計算接続済み" : "入力・保存のみ")}</p>
          ))}
        </details>
      )}
    </section>
  );
}
export function JobDialog() {
  const { deck: config, actions } = useFormation();
  const job = actions!.catalogJob(config.protagonist.jobId);
  const groups = jobBonusGroups(config.protagonist.jobId);
  const growth = calculateJobGrowthBonuses(job, config.protagonist);
  const summaryText = [
    jobGrowthStageSummary("Lv", growth.jobLevel),
    jobGrowthStageSummary("ML", growth.masterLevel),
    jobGrowthStageSummary("極致", growth.perfectionProof),
  ]
    .filter(Boolean)
    .join(" ｜ ");

  function change(key: string, value: number) {
    editDeck(({ protagonist }: { protagonist: Payload }) => {
      protagonist[key] = value;
      normalizeJobGrowthLevels(protagonist, job);
      const reconciled = reconcileAbilitySelection(protagonist, job?.abilities);
      protagonist.abilityIds = reconciled.selected;
      if (reconciled.removed.length)
        actions!.setPersistenceStatus("育成段階の変更で装備条件を満たさなくなったアビリティを外しました");
    });
  }
  return (
    <EditorDialog id="protagonist-strengthening" className="" title={(job?.name ?? "主人公") + "の強化設定"}>
      <div id="protagonist-strengthening-fields">
        <div className="job-level-controls">
          <section className="job-growth-section">
            <h3>
              <span className="limit-bonus-group-icon">🧭</span>ジョブ育成
            </h3>
            <div className="job-growth-fields">
              {(
                [
                  ["jobLevel", "ジョブLv", job?.maximumJobLevel ?? 20, 1],
                  [
                    "masterLevel",
                    "マスターレベル（ML）",
                    job?.maximumMasterLevel ?? 0,
                    job?.maximumMasterLevel ? 1 : 0,
                  ],
                  ["perfectionProofLevel", "極致の証", job?.maximumPerfectionProofLevel ?? 0, 0],
                ] as const
              ).map(([key, label, max, min]) => (
                <NumberField
                  key={key}
                  label={label}
                  aria-label={label}
                  value={config.protagonist[key] ?? 0}
                  min={min}
                  max={max}
                  disabled={!max}
                  onValue={(v) => change(key, v)}
                />
              ))}
            </div>
            {(job?.jobId === "110401" || job?.jobId === "470301") && <NumberField
              label={job.jobId === "110401" ? "所持盾数（20個で効果上限）" : "所持盾数（シールドコマンダー用）"}
              aria-label="所持盾数" min={0} max={99} value={config.protagonist.shieldCount ?? 0}
              onValue={(value) => change("shieldCount", value)} />}
            <span className="job-growth-summary">{summaryText || "現在の段階に計算対象ボーナスはありません"}</span>
          </section>
          <div className="limit-bonus-heading">
            <span className="limit-bonus-heading-icon">★</span>
            <span className="limit-bonus-heading-title">リミットボーナス</span>
            <span className="limit-bonus-heading-note">アイコンを選んで★を設定</span>
          </div>
          <p className="lb-help">計算機内の設定です。Rank・消費ポイントの制限はありません。</p>
          {groups.map((group) => (
            <BonusGroup key={group.id} group={group} player={config.protagonist} weaponKinds={job?.weaponKinds} />
          ))}
        </div>
      </div>
    </EditorDialog>
  );
}
