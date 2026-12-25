import type { Payload } from "@gbf/ui/payload";
import * as React from "react";
import { CircleHelp, Shuffle } from "lucide-react";
import { CardStats } from "./CardStats";
import { useScreen } from "./screen";
import { elementIcons } from "./elementIcons";
import { useFormation, elementMeta, openEditor } from "./formation";
import { Art, settingsEvents, SlotSettings, ChangeHighlight } from "./Controls";
import { Abilities } from "./Abilities";
import {
  PROTAGONIST_CRITICAL_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_ELEMENT_ATTACK_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_MULTIATTACK_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS,
} from "@gbf/calculator/protagonist/protagonistDisplayedStats.js";
import {
  PROTAGONIST_OTHER_LIMIT_BONUS_CATEGORIES,
  PROTAGONIST_OTHER_LIMIT_BONUS_DEFINITIONS,
} from "@gbf/calculator/protagonist/protagonistLimitBonusCatalog.js";

function configuredOtherLimitBonusCount(protagonist: Payload) {
  const visibleCategoryKeys = new Set<string>(PROTAGONIST_OTHER_LIMIT_BONUS_CATEGORIES.map(({ key }) => key));
  return PROTAGONIST_OTHER_LIMIT_BONUS_DEFINITIONS.filter(
    ({ id, category }) => visibleCategoryKeys.has(category) && (protagonist.otherLimitBonusLevels?.[id] ?? 0) > 0,
  ).length;
}

function summary(config: Payload) {
  const currentElementAttackLimitBonuses = PROTAGONIST_ELEMENT_ATTACK_LIMIT_BONUS_DEFINITIONS.filter(
    (definition) => definition.elementCode === config.protagonist.elementCode,
  );
  const elementAttackSummary =
    currentElementAttackLimitBonuses.length === 0
      ? "属性攻撃LB —"
      : `${currentElementAttackLimitBonuses[0].elementName}攻撃LB ★${currentElementAttackLimitBonuses.map(({ fieldKey }) => config.protagonist[fieldKey] ?? 0).join("/")}`;
  const proficiency1Summary = PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS.filter(
    ({ target }) => target === "first",
  )
    .map(({ fieldKey }) => config.protagonist[fieldKey] ?? 0)
    .join("/");
  const proficiencyBothSummary = PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS.filter(
    ({ target }) => target === "both",
  )
    .map(({ fieldKey }) => config.protagonist[fieldKey] ?? 0)
    .join("/");
  const proficiency2Summary = PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS.filter(
    ({ target }) => target === "second",
  )
    .map(({ fieldKey }) => config.protagonist[fieldKey] ?? 0)
    .join("/");
  const multiattackSummary = ["double", "triple"]
    .map((kind) => {
      const abbreviation = kind === "double" ? "DA" : "TA";
      const levels = PROTAGONIST_MULTIATTACK_LIMIT_BONUS_DEFINITIONS.filter(
        (definition) => definition.kind === kind,
      )
        .map(({ fieldKey }) => config.protagonist[fieldKey] ?? 0)
        .join("/");
      return `${abbreviation} LB ★${levels}`;
    })
    .join("・");
  const partyHpSummary = PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS.map(
    ({ fieldKey }) => config.protagonist[fieldKey] ?? 0,
  ).join("/");
  const criticalSummary = PROTAGONIST_CRITICAL_LIMIT_BONUS_DEFINITIONS.map(
    ({ fieldKey }) => config.protagonist[fieldKey] ?? 0,
  ).join("/");
  const otherLimitBonusSummary = configuredOtherLimitBonusCount(config.protagonist);
  return `Lv ${config.protagonist.jobLevel ?? "—"} / ML ${config.protagonist.masterLevel ?? 0} / 極致 ${config.protagonist.perfectionProofLevel ?? 0} / 攻撃LB ★${config.protagonist.attackLimitBonusLevel ?? 0} / HP LB ★${config.protagonist.hpLimitBonusLevel ?? 0}/${config.protagonist.hp2LimitBonusLevel ?? 0} / 全体HP LB ★${partyHpSummary} / クリLB ★${criticalSummary} / 得意1 ★${proficiency1Summary}・得意2 ★${proficiency2Summary}・1・2 ★${proficiencyBothSummary} / ${multiattackSummary} / ${elementAttackSummary} / その他LB ${otherLimitBonusSummary}項目`;
}
function JobStats() {
  const { metrics, error } = useScreen();
  const values = error ? undefined : metrics?.values;
  return <CardStats hp={values?.["display-hp"]} attack={values?.["display-attack"]} />;
}

export function JobCard() {
  const { deck, actions, catalogs } = useFormation();
  if (!catalogs) return null;
  const p = deck.protagonist,
    job = actions!.catalogJob(p.jobId),
    element = elementMeta[p.elementCode ?? ""];
  const ElementIcon = elementIcons[element?.name] ?? (element ? Shuffle : CircleHelp);
  const elementLabel = "現在の主人公属性: " + (element?.name ?? "不明");
  return (
    <article
      className={"job-card " + (p.jobId ? "occupied" : "empty")}
      {...settingsEvents(p.jobId && (() => openEditor("job-settings")))}
    >
      <button type="button" className="job-choice" onClick={() => openEditor("job")}>
        <Art
          job
          className="job-symbol"
          src={job?.imageUrl}
          alt={job?.name + "のジョブ画像"}
          fallback={p.jobId ? "◆" : "+"}
        >
          <span
            className={"protagonist-element-chip " + (element?.className ?? "unknown")}
            role="img"
            aria-label={elementLabel}
            title={elementLabel}
          >
            <ElementIcon size={16} strokeWidth={2.4} aria-hidden="true" />
          </span>
        </Art>
        <span className="job-details">
          <span className="job-title">
            <span className="job-name">
              {job?.name ?? p.jobNameHint ?? (p.jobId ? "ジョブ " + p.jobId : "ジョブを選択")}
            </span>
            {p.jobId && <span className="job-level">Lv{p.jobLevel ?? "—"}</span>}
          </span>
          <span className="job-meta">
            {job
              ? job.classTier + "・得意武器 " + job.weaponKinds.map((w: Payload) => w.name).join(" / ")
              : p.jobId
                ? "未登録ジョブ"
                : "主人公のジョブを設定"}
          </span>
        </span>
        {p.jobId && <JobStats />}
      </button>
      {p.jobId && <SlotSettings label="主人公" open={() => openEditor("job-settings")} />}
      <Abilities protagonist={p} config={job?.abilities} />
      {p.jobId && (
        <details className="job-growth-summary">
          <summary>強化状況・LB</summary>
          {summary(deck)}
        </details>
      )}
      <ChangeHighlight value={p.jobId ?? ""} />
    </article>
  );
}
