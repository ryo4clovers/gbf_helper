import type { Payload } from "@gbf/ui/payload";
import { Button } from "@gbf/ui/components/ui/button";
import * as React from "react";
import { useFormation, publish, currentFormation } from "./formation";
import { MEMORIAL_ITEM_DEFINITIONS, describeMemorialItemEffect } from "@gbf/calculator/environment/memorialItemConfig.js";
import { CREW_SUPPORT_DEFINITIONS } from "@gbf/calculator/environment/crewSupportConfig.js";
import {
  JOB_COMPLETION_BONUS_DEFINITIONS,
  normalizeCompletedJobIds,
} from "@gbf/calculator/protagonist/jobCompletionBonusConfig.js";
import { numberFormat } from "./damageView";
const jobClassOrder = [
  "オリジン",
  "ClassI",
  "ClassII",
  "ClassIII",
  "ClassIV",
  "ClassV",
  "エクストラ",
  "エクストラII",
];
const labels: Record<string,string> = {
  attack: "攻撃力",
  hp: "HP",
  da: "DA率",
  ta: "TA率",
  normalAttackDamage: "通常攻撃与ダメージ",
  damageCap: "ダメージ上限",
  abilityDamage: "アビリティダメージ",
  abilityDamageCap: "アビリティダメージ上限",
  defense: "防御力",
  healing: "回復力",
  healingCap: "回復上限",
  debuffSuccess: "弱体成功率",
  debuffResistance: "弱体耐性",
  dodge: "回避率",
  overdriveSuppression: "OD抑制",
  overdriveDamageReduction: "OD中被ダメ軽減",
  normalAttackChargeGain: "通常攻撃時奥義ゲージ上昇量",
  mainWeaponAttack: "メイン武器攻撃力",
};
const connectedKeys = new Set([
  "attack", "hp", "defense", "da", "ta", "mainWeaponAttack", "normalAttackDamage",
  "damageCap", "abilityDamage", "abilityDamageCap", "healing", "healingCap",
  "debuffSuccess", "debuffResistance", "overdriveDamageReduction",
]);
const battleKeys = new Set(["dodge", "overdriveSuppression", "normalAttackChargeGain"]);
export function changeEnvironment(patch: Payload) {
  publish(patch);
  currentFormation().actions?.calculate();
}
export function Crew() {
  const { crew } = useFormation();
  return CREW_SUPPORT_DEFINITIONS.map((d) => (
    <label key={d.key} className="crew-support-row">
      <input
        id={"crew-support-" + d.key}
        type="checkbox"
        checked={!!crew?.[d.key]}
        onChange={(e) => changeEnvironment({ crew: { ...crew, [d.key]: e.target.checked } })}
      />
      <span className="crew-support-copy">
        <strong>{d.name}</strong>
        <small>{d.effect}</small>
      </span>
    </label>
  ));
}
export function JobCompletion() {
  const { catalogs, completed = [], completion } = useFormation();
  const jobs = catalogs?.job ?? [];
  const byName = new Map(jobs.map((job) => [job.name, job]));
  const selectable = new Set(JOB_COMPLETION_BONUS_DEFINITIONS.map((d) => byName.get(d.name)?.jobId));
  const change = (ids: string[]) =>
    changeEnvironment({ completed: normalizeCompletedJobIds(ids, jobs).filter((id) => selectable.has(id)) });
  return (
    <>
      <div className="job-completion-toolbar">
        <Button
          id="complete-all-jobs"
          variant="ghost"
          type="button"
          onClick={() => change(jobs.map((j) => j.jobId))}
        >
          すべて選択
        </Button>
        <Button id="clear-completed-jobs" variant="ghost" type="button" onClick={() => change([])}>
          すべて解除
        </Button>
        <strong id="job-completion-count">
          {completed.filter((id) => selectable.has(id)).length} / {JOB_COMPLETION_BONUS_DEFINITIONS.length}
          ジョブ
        </strong>
      </div>
      <div id="job-completion-summary" className="job-completion-summary">
        {Object.entries(completion?.totals ?? {}).map(([key, amount]) => (
          <span
            key={key}
            className={connectedKeys.has(key) || battleKeys.has(key) ? "connected" : "pending"}
            title={battleKeys.has(key) ? "戦闘シミュレートで反映" : connectedKeys.has(key) ? "計算へ反映" : "集計のみ（計算未接続）"}
          >
            {labels[key] ?? key} +{numberFormat.format(amount)}
            {key === "normalAttackChargeGain" ? "" : "%"}
          </span>
        ))}
        {completion && completion.inactiveConditionalEffects.length > 0 && (
          <small>
            条件付き効果 {completion.inactiveConditionalEffects.length}件は現在の編成では対象外です
          </small>
        )}
      </div>
      <div id="job-completion-editor">
        {jobClassOrder.map((tier) => {
          const entries = JOB_COMPLETION_BONUS_DEFINITIONS.filter(
            (d) => byName.get(d.name)?.classTier === tier,
          );
          if (!entries.length) return null;
          return (
            <details className="job-completion-group" key={tier}>
              <summary>
                {tier}（{entries.filter((d) => completed.includes(byName.get(d.name)!.jobId)).length} /{" "}
                {entries.length}）
              </summary>
              <div className="job-completion-list">
                {entries.map((d) => {
                  const id = byName.get(d.name)!.jobId;
                  return (
                    <label key={id} className="job-completion-row">
                      <input
                        id={"job-completed-" + id}
                        type="checkbox"
                        checked={completed.includes(id)}
                        onChange={(e) =>
                          change(e.target.checked ? [...completed, id] : completed.filter((v) => v !== id))
                        }
                      />
                      <span>
                        <strong>{d.name}</strong>
                        <small>{d.description}</small>
                      </span>
                    </label>
                  );
                })}
              </div>
            </details>
          );
        })}
      </div>
    </>
  );
}
export function Memorial() {
  const { memorial } = useFormation();
  if (!memorial) return null;
  return [...new Set(MEMORIAL_ITEM_DEFINITIONS.map((d) => d.group))].map((group) => (
    <section className="memorial-group" key={group}>
      <h3>{group}</h3>
      {MEMORIAL_ITEM_DEFINITIONS.filter((d) => d.group === group).map((d) => {
        const state = memorial.items[d.id] ?? {};
        const ring = d.kind === "ring-of-death";
        function change(patch: Payload) {
          const next = { ...state, ...patch };
          if (ring) next.enabled = !!(next.hpEnabled || next.damageEnabled);
          changeEnvironment({ memorial: { ...memorial, items: { ...memorial!.items, [d.id]: next } } });
        }
        return (
          <div className={"memorial-item-row" + (ring ? " ring-of-death-row" : "")} key={d.id}>
            <label className="memorial-name">
              {!ring && (
                <input
                  type="checkbox"
                  id={"memorial-enabled-" + d.id}
                  checked={state.enabled ?? true}
                  onChange={(e) => change({ enabled: e.target.checked })}
                />
              )}
              <span>
                {d.name}
                <small className="memorial-effect">{describeMemorialItemEffect(d, state)}</small>
                {d.kind === "character-deferred" && (
                  <small className="memorial-note">設定のみ保存（キャラクター検証後に計算接続）</small>
                )}
              </span>
            </label>
            <div className="memorial-controls">
              {ring &&
                [
                  ["hp", "闇キャラHP+30%"],
                  ["damage", "対光与ダメージ+10%（暫定）"],
                ].map(([key, label]) => (
                  <label className="ring-effect-toggle" key={key}>
                    <input
                      type="checkbox"
                      id={"memorial-" + key + "-2003"}
                      checked={!!(key === "hp" ? state.hpEnabled : state.damageEnabled)}
                      onChange={(e) => change({ [key + "Enabled"]: e.target.checked })}
                    />
                    {label}
                  </label>
                ))}
              {d.defaultLevel !== undefined && (
                <label className="number-field">
                  <span>Lv</span>
                  <input
                    type="number"
                    id={"memorial-level-" + d.id}
                    min="0"
                    max={d.maxLevel}
                    step="1"
                    value={state.level ?? d.defaultLevel}
                    onChange={(e) => change({ level: Number(e.target.value) })}
                  />
                </label>
              )}
              {d.kind === "damage-dealt" && (
                <label className="number-field">
                  <span>効果量</span>
                  <input
                    type="number"
                    id={"memorial-amount-" + d.id}
                    min="0"
                    max={d.maxAmountPercent}
                    step="0.1"
                    value={state.amountPercent ?? d.defaultAmountPercent}
                    onChange={(e) => change({ amountPercent: Number(e.target.value) })}
                  />
                  <em>%</em>
                </label>
              )}
            </div>
          </div>
        );
      })}
    </section>
  ));
}
export function CrestToggle() {
  const { memorial } = useFormation();
  return (
    <input
      id="include-extinction-crest-local"
      role="switch"
      type="checkbox"
      checked={memorial?.includeExtinctionCrestInLocalResults ?? true}
      onChange={(e) =>
        changeEnvironment({
          memorial: { ...memorial, includeExtinctionCrestInLocalResults: e.target.checked },
        })
      }
    />
  );
}
