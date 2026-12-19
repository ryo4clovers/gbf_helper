import type { BattleState } from "@gbf/battle/battle-state.js";
import type { Payload } from "@gbf/ui/payload";
import {
  applyGeneratedTurn,
  resolveCritical,
  resolveDamageMultiplier,
  resolveEnemyAttackDamage,
} from "@gbf/battle/battle-state.js";
import { buildBattleTurnRequest, automaticAbilityPackets } from "./battle-turn-client.js";
import {
  scaleDamageCapThreshold,
  finalizeNormalAttackHit,
} from "@gbf/calculator/damage/normal/normal-attack-rounding.js";
export const numberFormat = new Intl.NumberFormat("ja-JP", { maximumFractionDigits: 0 });
export async function postCalculation(request: Payload) {
  const response = await fetch("/api/calculate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? "通常攻撃を計算できませんでした");
  return payload.result;
}

function randomMultiplier(request: Payload, mode: string) {
  const minimum = request.random?.minimum ?? 0.95;
  const maximum = request.random?.maximum ?? 1.05;
  const step = request.random?.step ?? 0.001;
  return resolveDamageMultiplier(mode, minimum, maximum, step);
}

function bodyDamageForMultiplier(
  result: Payload,
  multiplier: number,
  criticalDamageBonusPercent: number,
  {
    pursuitPercent = 100,
    rawBaseDamage = undefined as number | undefined,
    finalRounding = result.bodyDamageDistribution.finalRounding,
    attenuation = result.bodyDamageAttenuation,
  } = {},
) {
  const inputDamage =
    (rawBaseDamage ??
      (result.guaranteedCriticalBodyDamageDistribution ?? result.bodyDamageDistribution).preparedNominalDamage ??
      result.baseDamage.articleTrace?.prePostCapDamage ??
      result.baseDamage.unroundedDamageBeforeRandomAndCap) *
    multiplier *
    (1 + criticalDamageBonusPercent / 100);
  let inputStart = 0;
  let attenuatedDamage = 0;
  for (let index = 0; inputStart < inputDamage; index += 1) {
    const line = attenuation.profile.lines[index];
    const inputEnd = Math.min(
      inputDamage,
      line === undefined ? inputDamage : scaleDamageCapThreshold(line.threshold, attenuation.damageCapUpPercent),
    );
    const passRate = index === 0 ? 1 : attenuation.profile.lines[index - 1].passRate;
    attenuatedDamage += (inputEnd - inputStart) * passRate;
    inputStart = inputEnd;
  }
  const supplementalDamage =
    attenuation.supplementalDamagePerHit ?? result.otherWeaponSkills?.supplementalDamage?.effectiveAmount ?? 0;
  const finalDamage = finalizeNormalAttackHit(attenuatedDamage, pursuitPercent, {
    ...attenuation,
    randomTargetHitCount: attenuation.randomTargetHitCount ?? 1,
    supplementalDamagePerHit: supplementalDamage,
  });
  return finalRounding === "ceil" ? Math.ceil(finalDamage) : Math.floor(finalDamage);
}

function damagePacketsForHit(
  result: Payload,
  request: Payload,
  mode: string,
  note: string,
  criticalBuff: Payload,
  addedHit = false,
) {
  if (addedHit) {
    const stages = (value: Payload) => ({ ...value, randomTargetHitCount: 1, addedHitMultiplier: 0.2 });
    result = {
      ...result,
      bodyDamageAttenuation: stages(result.bodyDamageAttenuation),
      ...Object.fromEntries(
        ["pursuitDamage", "abilityPursuitDamage", "destructionPursuitDamage"]
          .filter((key) => result[key]?.stages)
          .map((key) => [key, { ...result[key], stages: stages(result[key].stages) }]),
      ),
    };
  }
  const bodyMultiplier = randomMultiplier(request, mode);
  const critical = result.criticalBodyDamage;
  const weaponCriticalTriggered =
    critical !== undefined && resolveCritical(mode, critical.effectiveWeaponSkillCriticalRatePercent);
  const limitBonusCriticalSources = result.protagonistLimitBonusCritical?.sources ?? [];
  const triggeredLimitBonusCriticals = limitBonusCriticalSources.filter((source: Payload) =>
    resolveCritical(mode, source.triggerRatePercent),
  );
  const weaponBuffCritical =
    criticalBuff && resolveCritical(mode, criticalBuff.ratePercent) ? criticalBuff.damagePercent : 0;
  const criticalDamageBonusPercent =
    (result.guaranteedCriticalBodyDamageDistribution
      ? result.protagonistNormalAttackSupport.criticalDamageBonusPercent
      : 0) +
    (weaponCriticalTriggered ? (critical.criticalDamageMultiplier - 1) * 100 : 0) +
    triggeredLimitBonusCriticals.reduce((sum: number, source: Payload) => sum + source.damageBonusPercent, 0) +
    (request.enemy.elementCode === "5" ? weaponBuffCritical : 0);
  const criticalTriggered = criticalDamageBonusPercent > 0;
  const bodyDamage = bodyDamageForMultiplier(result, bodyMultiplier, criticalDamageBonusPercent);
  const criticalNote = criticalTriggered
    ? `・クリティカル ×${(1 + criticalDamageBonusPercent / 100).toLocaleString("ja-JP", { maximumFractionDigits: 3 })}`
    : "";
  const packets = [
    {
      kind: "damage",
      damage: bodyDamage,
      note: `${note}・乱数 ${bodyMultiplier.toFixed(3)}${criticalNote}`,
    },
  ];
  if (result.pursuitDamage) {
    const pursuitMultiplier = randomMultiplier(request, mode);
    packets.push({
      kind: "pursuit",
      damage: result.pursuitDamage.stages
        ? bodyDamageForMultiplier(result, pursuitMultiplier, criticalDamageBonusPercent, {
            pursuitPercent: result.pursuitDamage.effectivePursuitPercentage,
            finalRounding: "floor",
            rawBaseDamage: result.pursuitDamage.damageDistribution.preparedNominalDamage,
            attenuation: result.pursuitDamage.stages,
          })
        : Math.floor(result.pursuitDamage.nominalPursuitDamage * pursuitMultiplier),
      note: `追撃 ${numberFormat.format(result.pursuitDamage.effectivePursuitPercentage)}%・独立乱数 ${pursuitMultiplier.toFixed(3)}`,
    });
  }
  if (result.abilityPursuitDamage) {
    const pursuit = result.abilityPursuitDamage,
      multiplier = randomMultiplier(request, mode);
    packets.push({
      kind: "pursuit",
      damage: bodyDamageForMultiplier(result, multiplier, criticalDamageBonusPercent, {
        pursuitPercent: pursuit.effectivePursuitPercentage,
        rawBaseDamage: pursuit.baseDamage,
        finalRounding: "floor",
        attenuation: pursuit.stages,
      }),
      note: "闇属性追撃20%（アビ通常枠）",
    });
  }
  if (result.destructionPursuitDamage) {
    const pursuit = result.destructionPursuitDamage;
    const multiplier = randomMultiplier(request, mode);
    packets.push({
      kind: "pursuit",
      damage: bodyDamageForMultiplier(
        result,
        multiplier,
        pursuit.stages.criticalDamageBonusPercent + weaponBuffCritical,
        {
          pursuitPercent: pursuit.effectivePursuitPercentage,
          rawBaseDamage: pursuit.damageDistribution.preparedNominalDamage,
          finalRounding: "floor",
          attenuation: pursuit.stages,
        },
      ),
      note: `破壊属性追撃 ${numberFormat.format(pursuit.effectivePursuitPercentage)}%・独立乱数 ${multiplier.toFixed(3)}`,
    });
  }
  return packets;
}

function damagePackets(
  result: Payload,
  request: Payload,
  mode: string,
  attackCount: number,
  note: string,
  criticalBuff: Payload,
  addedHit = false,
) {
  const packets = [];
  for (let hit = 1; hit <= attackCount; hit += 1) {
    const hitNote = attackCount === 1 ? note : `${note} ${hit}/${attackCount}hit`;
    for (let randomHit = 0; randomHit < (result.bodyDamageAttenuation.randomTargetHitCount ?? 1); randomHit += 1) {
      packets.push(
        ...damagePacketsForHit(
          result,
          request,
          mode,
          (result.bodyDamageAttenuation.randomTargetHitCount ?? 1) > 1
            ? `${hitNote}・分割${randomHit + 1}/${result.bodyDamageAttenuation.randomTargetHitCount}`
            : hitNote,
          criticalBuff,
        ),
      );
    }
  }
  if (addedHit)
    packets.push(
      ...damagePacketsForHit(result, request, mode, "オーバースキル・マルチ追加hit", criticalBuff, true),
    );
  return packets;
}

function enemyAttackFromResult(result: Payload, mode: string) {
  const incoming = result.incomingDamage;
  if (!incoming || incoming.enemyAttack <= 0) return undefined;
  const damage = resolveEnemyAttackDamage(mode, incoming.minimumDamage, incoming.maximumDamage);
  return {
    damage,
    note: `通常攻撃・基礎攻撃力 ${numberFormat.format(incoming.enemyAttack)}・防御 ${numberFormat.format(incoming.defensePercent)}%・属性軽減 ${numberFormat.format(incoming.effectiveElementalDamageReductionPercent)}%`,
  };
}

export async function simulateTurn(
  setup: Payload,
  snapshot: BattleState,
  selectedMode: string,
  settings: Payload,
  action: Payload | undefined,
  ougiEnabled: boolean,
) {
  const request = buildBattleTurnRequest(setup, snapshot, selectedMode, settings, action, ougiEnabled);
  const response = await fetch("/api/simulate-turn", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });
  const generated = await response.json();
  if (!response.ok) throw new Error(generated.error ?? "編成の行動を計算できませんでした");
  const packets = [];
  let protagonistResult = generated.protagonistCalculation;
  for (const event of generated.events) {
    if (event.kind === "normal") {
      if (event.actorPosition === 0) protagonistResult = event.calculation;
      packets.push(
        ...damagePackets(
          event.calculation,
          setup.request,
          selectedMode,
          event.attackCount,
          "通常攻撃",
          event.criticalBuff,
          event.addedHit,
        ).map((packet) => ({ ...packet, actorPosition: event.actorPosition })),
      );
    } else if (["automatic-ability", "manual-ability", "charge-attack", "fighter-ability"].includes(event.kind))
      packets.push(...automaticAbilityPackets(event, selectedMode));
    else packets.push(event);
  }
  // The API may calculate incoming damage after normal-action effects have changed.
  protagonistResult = generated.protagonistCalculation ?? protagonistResult;
  const enemyAttack = protagonistResult && enemyAttackFromResult(protagonistResult, selectedMode);
  return { next: applyGeneratedTurn(snapshot, generated, packets, { enemyAttack }), protagonistResult };
}
