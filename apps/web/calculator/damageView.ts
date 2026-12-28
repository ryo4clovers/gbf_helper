import type { Payload } from "@gbf/ui/payload";
import { calculateMemorialItemModifiers } from "@gbf/calculator/environment/memorialItemConfig.js";

export const numberFormat = new Intl.NumberFormat("ja-JP", {
  maximumFractionDigits: 3,
});

export function formatDamage(value: number) {
  return Number.isFinite(value) ? numberFormat.format(value) : "—";
}

const advantageTargetByAttacker: Record<string, string> = {
  1: "4",
  2: "1",
  3: "2",
  4: "3",
  5: "6",
  6: "5",
};

export function currentTargetRequest<T extends Payload>(request: T) {
  const attackerElement = request.deckConfig.protagonist?.elementCode;
  const advantageTarget = advantageTargetByAttacker[attackerElement];
  const appliesTargetDamage = request.enemy.elementCode === advantageTarget;
  return {
    ...request,
    modifiers: {
      ...request.modifiers,
      targetElementDamagePercent: appliesTargetDamage ? request.modifiers.targetElementDamagePercent : 0,
    },
  };
}

export function predictionRequests(request: Payload) {
  const attackerElement = request.deckConfig.protagonist?.elementCode;
  const advantageTarget = advantageTargetByAttacker[attackerElement];
  if (advantageTarget === undefined) throw new Error("主人公属性から有利属性を解決できません");
  const advantageMemorial = calculateMemorialItemModifiers(
    request.deckConfig.protagonist?.memorialItems,
    attackerElement,
    advantageTarget,
  );
  return {
    normal: {
      ...request,
      formationPreview: true,
      enemy: { ...request.enemy, elementCode: attackerElement },
      modifiers: {
        ...request.modifiers,
        targetElementDamagePercent: 0,
        extinctionCrestElementAttackPercent: 0,
        extinctionCrestDoubleAttackRatePercent: 0,
        extinctionCrestTripleAttackRatePercent: 0,
      },
    },
    advantage: {
      ...request,
      formationPreview: true,
      enemy: { ...request.enemy, elementCode: advantageTarget },
      modifiers: {
        ...request.modifiers,
        targetElementDamagePercent: advantageMemorial.targetElementDamagePercent,
        extinctionCrestElementAttackPercent: 0,
        extinctionCrestDoubleAttackRatePercent: 0,
        extinctionCrestTripleAttackRatePercent: 0,
      },
    },
  };
}

/** The formation screen shows one unsplit attack. Combat's nominal critical is per hit. */
export function formationPredictionDamage(result: Payload, advantage: boolean): number {
  const critical = advantage ? result.criticalBodyDamage : undefined;
  if (!critical || critical.weaponSkillCriticalRatePercent < 100) return result.baseDamage.damageBeforeRandomAndCap;
  if (result.protagonistNormalAttackSupport.randomTargetHitCount <= 1) return critical.nominalDamage;
  const raw = result.baseDamage.unroundedDamageBeforeRandomAndCap;
  const { criticalHit, supplementalDamage } = result.otherWeaponSkills;
  const flat = criticalHit?.combinedSupplemental.effectiveAmount ?? supplementalDamage.effectiveAmount;
  return Math.ceil(raw * critical.criticalDamageMultiplier) + flat;
}

const stageNames: Record<string, string> = {
  "normal-weapon-skill": "通常攻刃",
  "magna-weapon-skill": "方陣攻刃",
  "evil-weapon-skill": "禁呪攻刃",
  "ex-weapon-skill": "EX攻刃",
  "weapon-multiplier-down": "武器攻撃倍率減少",
  "normal-stamina": "通常渾身",
  "magna-stamina": "方陣渾身",
  "normal-enmity": "通常背水",
  "magna-enmity": "方陣背水",
  "elemental-attack": "属性攻撃",
  "crew-ship": "船",
  "crew-furnace": "炉",
  "normal-attack-damage": "ジョブ通常与ダメ",
  "damage-dealt": "与ダメージ",
  "target-element-damage": "対属性与ダメ",
};

export const issueNames: Record<string, string> = {
  "damage-cap-unresolved": "ダメージ上限は未適用です",
  "rounding-order-unresolved": "厳密な途中丸めは未確定です",
  "independent-component-randomness-provisional": "本体と追撃は独立乱数として計算しています",
  "critical-probability-unresolved": "クリティカル発生率の抽選規則は未確定のため、合計期待値には含めていません",
  "flurry-base-rounding-provisional": "通常攻撃の2分割に使う基礎値の丸め順は要検証です",
  "flurry-pursuit-rounding-provisional": "通常本体・追撃の整数化と被ダメージUPの丸めは検証条件外で要検証です",
};

export const calculationModelNames: Record<string, string> = {
  "article-2026-07": "記事モデル（2026-07）",
  "staged-normal-attack-base": "防御先行モデル（旧）",
};

const roundingNames: Record<string, string> = {
  ceil: "切り上げ",
  floor: "切り捨て",
};

function appliedStageRow(stage: Payload) {
  const rounding = roundingNames[stage.rounding];
  return {
    name: `${stageNames[stage.stage] || stage.stage}${rounding ? `（${rounding}）` : ""}`,
    multiplier: stage.multiplier,
    output: stage.outputDamage,
  };
}

export function calculationBreakdownRows(baseDamage: Payload) {
  if (baseDamage.model !== "article-2026-07" || baseDamage.articleTrace === undefined) {
    return [
      {
        name: `敵防御 ÷ ${numberFormat.format(baseDamage.enemyDefense)}（切り上げ）`,
        multiplier: 1 / baseDamage.enemyDefense,
        output: baseDamage.defenseAdjustedBaseAttack,
      },
      ...baseDamage.stages.map(appliedStageRow),
    ];
  }

  const trace = baseDamage.articleTrace;
  const rows = [
    { name: "表示攻撃力", multiplier: 1, output: trace.displayedAttack },
    {
      name: "精度処理 ÷ 10（切り上げ）",
      multiplier: 0.1,
      output: trace.precisionStep,
    },
  ];
  for (const stage of baseDamage.stages) {
    rows.push(appliedStageRow(stage));
    if (stage.stage === "crew-furnace") {
      rows.push({
        name: "精度を戻す × 10",
        multiplier: 10,
        output: trace.crewAdjustedAttack,
      });
    }
    if (stage.stage === "elemental-attack") {
      rows.push({
        name: `敵防御 ÷ ${numberFormat.format(baseDamage.enemyDefense)}（丸めなし）`,
        multiplier: 1 / baseDamage.enemyDefense,
        output: trace.prePostCapDamage,
      });
    }
  }
  return rows;
}
