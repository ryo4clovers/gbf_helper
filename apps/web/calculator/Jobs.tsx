import type { Payload } from "@/payload";
import * as React from "react";
import { useFormation, elementMeta, editDeck, openEditor } from "./formation";
import { Art, EditorDialog, NumberField, settingsEvents } from "./Controls";
import { Abilities } from "./Abilities";
import { calculateJobGrowthBonuses, normalizeJobGrowthLevels } from "../../../packages/calculator/protagonist/job-growth-config.js";
import { reconcileAbilitySelection } from "../../../packages/calculator/protagonist/protagonist-abilities.js";
import { numberFormat } from "./damage-view";
import {
  PROTAGONIST_CRITICAL_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_ELEMENT_ATTACK_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_LIMIT_BONUS_VALUES,
  PROTAGONIST_MULTIATTACK_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS,
} from "../../../packages/calculator/protagonist/protagonist-displayed-stats.js";
import {
  PROTAGONIST_OTHER_LIMIT_BONUS_CATEGORIES,
  PROTAGONIST_OTHER_LIMIT_BONUS_DEFINITIONS,
} from "../../../packages/calculator/protagonist/protagonist-limit-bonus-catalog.js";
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

function configuredOtherLimitBonusCount(protagonist: Payload) {
  const visibleCategoryKeys = new Set<string>(PROTAGONIST_OTHER_LIMIT_BONUS_CATEGORIES.map(({ key }) => key));
  return PROTAGONIST_OTHER_LIMIT_BONUS_DEFINITIONS.filter(
    ({ id, category }) =>
      visibleCategoryKeys.has(category) && (protagonist.otherLimitBonusLevels?.[id] ?? 0) > 0,
  ).length;
}

const LIMIT_BONUS_STATUS_LABELS = Object.freeze({
  connected: "計算接続済み",
  mixed: "一部計算接続",
  unconnected: "入力・保存のみ",
});
const PROTAGONIST_LIMIT_BONUS_GROUP_ORDER = Object.freeze([
  "base-stats",
  "proficiency",
  "element-attack",
  "multiattack",
  "damage-multiplier",
  "damage-cap",
  "critical",
  "defense-evasion",
  "healing",
  "element-reduction",
  "debuff",
  "special",
]);

const connectedGroups = [
  {
    key: "base-stats",
    label: "基礎ステータス",
    icon: "💪",
    defaultOpen: true,
    definitions: [
      ["attackLimitBonusLevel", "attack", "攻撃力LB", ""],
      ["hpLimitBonusLevel", "hp", "HP LB", ""],
      ["hp2LimitBonusLevel", "hp", "HP II", ""],
      ...PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS.map(({ fieldKey, label }) => [
        fieldKey,
        "hp",
        label,
        "",
      ]),
    ],
  },
  {
    key: "critical",
    label: "クリティカル",
    icon: "✦",
    definitions: PROTAGONIST_CRITICAL_LIMIT_BONUS_DEFINITIONS.map(({ fieldKey, label }) => [
      fieldKey,
      "critical",
      label,
      "%",
    ]),
  },
  {
    key: "proficiency",
    label: "得意武器攻撃",
    icon: "⚔️",
    definitions: PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS.map(({ fieldKey, label }) => [
      fieldKey,
      "proficiencyAttack",
      label,
      "%",
    ]),
  },
  {
    key: "multiattack",
    label: "連続攻撃",
    icon: "🔁",
    definitions: PROTAGONIST_MULTIATTACK_LIMIT_BONUS_DEFINITIONS.map(({ fieldKey, label }) => [
      fieldKey,
      "multiattack",
      label,
      "%",
    ]),
  },
  {
    key: "element-attack",
    label: "属性攻撃",
    icon: "🌈",
    definitions: PROTAGONIST_ELEMENT_ATTACK_LIMIT_BONUS_DEFINITIONS.map(({ fieldKey, label }) => [
      fieldKey,
      "elementAttack",
      label,
      "%",
    ]),
  },
];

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
export function JobCard() {
  const { deck, actions, catalogs } = useFormation();
  if (!catalogs) return null;
  const p = deck.protagonist,
    job = actions!.catalogJob(p.jobId),
    element = elementMeta[p.elementCode ?? ""];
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
            aria-label={"現在の主人公属性: " + (element?.name ?? "不明")}
          >
            {element?.name ?? "？"}
          </span>
        </Art>
        <span className="job-details">
          <span className="job-name">
            {job?.name ?? p.jobNameHint ?? (p.jobId ? "ジョブ " + p.jobId : "ジョブを選択")}
          </span>
          <span className="job-meta">
            {job
              ? job.classTier + "・得意武器 " + job.weaponKinds.map((w: Payload) => w.name).join(" / ")
              : p.jobId
                ? "未登録ジョブ"
                : "主人公のジョブを設定"}
          </span>
        </span>
      </button>
      <Abilities protagonist={p} config={job?.abilities} />
      {p.jobId && <span className="job-growth-summary">{summary(deck)}</span>}
    </article>
  );
}
export function updateOtherBonus(protagonist: Payload, id: string, level: number) {
  const levels = { ...protagonist.otherLimitBonusLevels };
  if (level === 0) delete levels[id];
  else levels[id] = level;
  if (Object.keys(levels).length) protagonist.otherLimitBonusLevels = levels;
  else delete protagonist.otherLimitBonusLevels;
}
export function BonusField({ definition, value, update }: {definition:Payload;value:number;update:(v:number)=>void}) {
  const { label, unit, values, id, connected, requiredRank, connectionScope } = definition;
  const aria = id ? label + (connected ? "（計算接続済み）" : "（計算未接続）") : label;
  return (
    <label className={id ? "other-limit-bonus-field" : "limit-bonus-field"}>
      {id ? (
        <>
          <span className="other-limit-bonus-label">{label}</span>
          <span className="other-limit-bonus-meta">
            ID {id}・{requiredRank === 1 ? "初期解放" : "Rank " + requiredRank}
            {connectionScope && "・" + connectionScope}
          </span>
        </>
      ) : (
        label
      )}
      <select aria-label={aria} value={value ?? 0} onChange={(e) => update(Number(e.target.value))}>
        {values.map((amount: number, i: number) => (
          <option key={i} value={i}>
            ★{i}（+{numberFormat.format(amount)}
            {unit}）
          </option>
        ))}
      </select>
    </label>
  );
}
function BonusGroup({ groupKey, player }: {groupKey:string;player:Payload}) {
  const group = connectedGroups.find((g) => g.key === groupKey);
  const category = group ?? PROTAGONIST_OTHER_LIMIT_BONUS_CATEGORIES.find((c) => c.key === groupKey);
  if (!category) return null;
  const definitions: Payload[] = group
    ? group.definitions.map(([field, kind, label, unit]) => ({
        field,
        label,
        unit,
        connected: true,
        values: PROTAGONIST_LIMIT_BONUS_VALUES[kind as keyof typeof PROTAGONIST_LIMIT_BONUS_VALUES],
      }))
    : PROTAGONIST_OTHER_LIMIT_BONUS_DEFINITIONS.filter((d) => d.category === groupKey);
  const level = (d: Payload) => (d.id ? player.otherLimitBonusLevels?.[d.id] : player[d.field]);
  const count = definitions.filter((d) => level(d) > 0).length;
  const status = definitions.every((d) => d.connected)
    ? "connected"
    : definitions.some((d) => d.connected)
      ? "mixed"
      : "unconnected";
  return (
    <details
      className={"limit-bonus-group " + status}
      data-limit-bonus-group={groupKey}
      open={!!group?.defaultOpen || count > 0}
    >
      <summary>
        <span className="limit-bonus-group-icon">{category.icon}</span>
        <span className="limit-bonus-group-title">{category.label}</span>
        <span className="limit-bonus-group-count">
          {count}/{definitions.length}
        </span>
        <span className={"limit-bonus-status " + status}>{LIMIT_BONUS_STATUS_LABELS[status]}</span>
      </summary>
      <div className="limit-bonus-grid">
        {definitions.map((d) => (
          <BonusField
            key={d.id ?? d.field}
            definition={d}
            value={level(d)}
            update={(v) =>
              editDeck(({ protagonist }: {protagonist:Payload}) => {
                if (d.id) updateOtherBonus(protagonist, d.id, v);
                else protagonist[d.field] = v;
              })
            }
          />
        ))}
      </div>
    </details>
  );
}
export function JobDialog() {
  const { deck: config, actions } = useFormation();
  const job = actions!.catalogJob(config.protagonist.jobId);
  const growth = calculateJobGrowthBonuses(job, config.protagonist);
  const summaryText = [
    jobGrowthStageSummary("Lv", growth.jobLevel),
    jobGrowthStageSummary("ML", growth.masterLevel),
    jobGrowthStageSummary("極致", growth.perfectionProof),
  ]
    .filter(Boolean)
    .join(" ｜ ");

  function change(key: string, value: number) {
    editDeck(({ protagonist }: {protagonist:Payload}) => {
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
              {([
                ["jobLevel", "ジョブLv", job?.maximumJobLevel ?? 20, 1],
                [
                  "masterLevel",
                  "マスターレベル（ML）",
                  job?.maximumMasterLevel ?? 0,
                  job?.maximumMasterLevel ? 1 : 0,
                ],
                ["perfectionProofLevel", "極致の証", job?.maximumPerfectionProofLevel ?? 0, 0],
              ] as const).map(([key, label, max, min]) => (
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
            <span className="job-growth-summary">
              {summaryText || "現在の段階に計算対象ボーナスはありません"}
            </span>
          </section>
          <div className="limit-bonus-heading">
            <span className="limit-bonus-heading-icon">★</span>
            <span className="limit-bonus-heading-title">リミットボーナス</span>
            <span className="limit-bonus-heading-note">グループを開いて★段階を設定</span>
          </div>
          {PROTAGONIST_LIMIT_BONUS_GROUP_ORDER.map((key) => (
            <BonusGroup key={key} groupKey={key} player={config.protagonist} />
          ))}
        </div>
      </div>
    </EditorDialog>
  );
}
