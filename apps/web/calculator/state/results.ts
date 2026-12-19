import type { Payload } from "@gbf/ui/payload";
import { screenState, updateScreen } from "../screen";
import { localMetrics } from "../computeLocalMetrics.js";
import {
  numberFormat,
  formatDamage,
  calculationBreakdownRows,
  issueNames,
  calculationModelNames,
} from "../damageView.js";

let latestDamageResult: Payload | null = null;

let weaponCriticalManuallySelected = false;

let limitBonusCriticalManuallySelected = false;

export function toggle(key: string, value: boolean) {
  if (!latestDamageResult) return;
  if (key === "weapon") weaponCriticalManuallySelected = true;
  else limitBonusCriticalManuallySelected = true;
  const switches = { weapon: screenState().weapon, lb: screenState().lb, [key]: value };
  updateScreen({ ...switches, metrics: localMetrics(latestDamageResult, switches.weapon, switches.lb) });
}

export function render(response: Payload, predictions: Payload) {
  const result = response.result;
  const critical = result.criticalBodyDamage;
  const limitBonusCritical = result.protagonistLimitBonusCritical;
  const advantageCritical = predictions.advantage.result.criticalBodyDamage;
  const advantageUsesCritical =
    advantageCritical !== undefined && advantageCritical.weaponSkillCriticalRatePercent >= 100;

  latestDamageResult = result;
  const prediction = {
    normal: formatDamage(predictions.normal.result.baseDamage.damageBeforeRandomAndCap),
    advantage: formatDamage(
      advantageUsesCritical
        ? advantageCritical.nominalDamage
        : predictions.advantage.result.baseDamage.damageBeforeRandomAndCap,
    ),
    note: advantageUsesCritical
      ? `武器クリティカル ${numberFormat.format(advantageCritical.weaponSkillCriticalRatePercent)}%を反映`
      : "武器クリティカル未反映",
  };
  const automatic = critical?.weaponSkillCriticalRatePercent >= 100;
  if (!critical || automatic) weaponCriticalManuallySelected = false;
  if (!limitBonusCritical) limitBonusCriticalManuallySelected = false;
  const weapon = automatic || (weaponCriticalManuallySelected && screenState().weapon);
  const lb = limitBonusCriticalManuallySelected && screenState().lb;
  const weaponNote = critical
    ? "発生率 " +
      numberFormat.format(critical.weaponSkillCriticalRatePercent) +
      "%" +
      (automatic ? "・自動有効" : "")
    : "有利属性かつ対象スキルがある場合に利用できます";
  const lbNote = limitBonusCritical
    ? "独立抽選 " +
      limitBonusCritical.sources.map((s: Payload) => numberFormat.format(s.triggerRatePercent) + "%").join(" / ") +
      "・ONで全項目発動時"
    : "有利属性かつ対象LBがある場合に利用できます";
  updateScreen({
    prediction,
    weapon,
    lb,
    weaponEnabled: !!critical,
    lbEnabled: !!limitBonusCritical,
    weaponNote,
    lbNote,
    metrics: localMetrics(result, weapon, lb),
  });

  const notices = [
    ...(response.warnings ?? []),
    ...result.issues.map((issue: string) => issueNames[issue] || issue),
    ...response.deckResolutionIssues.map((issue: Payload) => `${issue.path}: ${issue.message}`),
  ];
  updateScreen({
    details: {
      patterns: numberFormat.format(result.bodyDamageDistribution.patternCount) + " patterns",
      model: calculationModelNames[result.baseDamage.model] || result.baseDamage.model,
      rows: calculationBreakdownRows(result.baseDamage).map((row) => [
        row.name,
        "×" + numberFormat.format(row.multiplier),
        formatDamage(row.output),
      ]),
      notices,
    },
  });
  updateScreen({
    error: false,
    message:
      response.deckResolutionIssues.length === 0
        ? "編成を正常に解決しました"
        : "編成を解決しました（確認事項 " + response.deckResolutionIssues.length + "件）",
  });
}
