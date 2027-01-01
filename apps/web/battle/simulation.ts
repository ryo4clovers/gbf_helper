import { summarizeTurn } from "./windExample.js";
import { countWeaponAbilityHits } from "@gbf/calculator/weapon/weaponEventRules.js";
import type { BattleState } from "@gbf/battle/battleState.js";
import { castSeconds, type ActionSeconds } from "@gbf/battle/battleTime.js";
import { weaponAbilityActions } from "@gbf/calculator/protagonist/weaponAbilityActions.js";
import type { Payload } from "@gbf/ui/payload";
import {
  beginGeneratedTurn,
  resolveTurnEnd,
  resolveCritical,
  resolveDamageMultiplier,
} from "@gbf/battle/battleState.js";
import { buildBattleTurnRequest, automaticAbilityPackets } from "./battleTurnClient.js";
import { bodyDamageForMultiplier } from "@gbf/battle/battleHitDamage.js";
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

function damagePacketsForHit(
  result: Payload,
  request: Payload,
  mode: string,
  note: string,
  criticalBuff: Payload,
  hitNumber: number,
  attackCount: number,
  lbCriticalPercent: number,
  addedHit = false,
) {
  const swingBonus = result.multiattackSupplements?.[hitNumber - 2];
  if (swingBonus) result = { ...result, swingBonus };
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
    (weaponCriticalTriggered ? (critical.criticalDamageMultiplier - 1) * 100 : 0) + lbCriticalPercent +
    triggeredLimitBonusCriticals.reduce((sum: number, source: Payload) => sum + source.damageBonusPercent, 0) +
    (["5", "7"].includes(request.enemy.elementCode) ? weaponBuffCritical : 0);
  const criticalTriggered = criticalDamageBonusPercent > 0;
  // Reuse the exact same roll and critical outcome for the limited damage-taken effect.
  const hit = (multiplier: number, criticalBonus: number, options: Parameters<typeof bodyDamageForMultiplier>[3] = {}) => {
    const damage = bodyDamageForMultiplier(result, multiplier, criticalBonus, options);
    const stages = options.attenuation ?? result.bodyDamageAttenuation;
    const percent = result.artifactTaken?.percent;
    if (!percent) return { damage };
    const artifactDamage = bodyDamageForMultiplier(result, multiplier, criticalBonus, { ...options,
      attenuation: { ...stages, enemyDamageTakenAmplificationPercent: Math.max(percent, stages.enemyDamageTakenAmplificationPercent ?? 0) } });
    return { damage, artifactDamage };
  };
  const criticalNote = criticalTriggered
    ? `・クリティカル ×${(1 + criticalDamageBonusPercent / 100).toLocaleString("ja-JP", { maximumFractionDigits: 3 })}`
    : "";
  const packets = [
    {
      kind: "damage",
      ...hit(bodyMultiplier, criticalDamageBonusPercent),
      ...(criticalTriggered ? { critical: true } : {}),
      note: `${note}・乱数 ${bodyMultiplier.toFixed(3)}${criticalNote}` + (lbCriticalPercent ? `（${result.characterArtifactCriticalRates ? "キャラ強化" : "LB"}＋${lbCriticalPercent}%）` : ""),
    },
  ];
  const passive = result.pursuitDamage?.effectivePursuitPercentage ?? 0;
  const jobEcho = result.sherwoodEcho || result.garroteEcho || (result.manaEcho || result.tetraEcho ? 10 : 0);
  if (result.pursuitDamage && jobEcho <= passive) {
    const pursuitMultiplier = randomMultiplier(request, mode);
    packets.push({
      kind: "pursuit",
      ...(criticalTriggered ? { critical: true } : {}),
      ...(result.pursuitDamage.stages
        ? hit(pursuitMultiplier, criticalDamageBonusPercent, {
            pursuitPercent: result.pursuitDamage.effectivePursuitPercentage,
            finalRounding: "floor",
            rawBaseDamage: result.pursuitDamage.damageDistribution.preparedNominalDamage,
            attenuation: result.pursuitDamage.stages,
          })
        : { damage: Math.floor(result.pursuitDamage.nominalPursuitDamage * pursuitMultiplier) }),
      note: `追撃 ${numberFormat.format(result.pursuitDamage.effectivePursuitPercentage)}%・独立乱数 ${pursuitMultiplier.toFixed(3)}`,
    });
  }
  const wind = result.protagonistNormalAttackSupport.wind;
  const pursuit = result.abilityPursuitDamage;
  const afEcho = result.characterArtifact?.actions?.echo;
  if (result.apsarasEcho || result.tetraEcho || result.manaEcho || result.taisaiEcho || result.garroteEcho || result.sherwoodEcho || result.purgingEcho || result.ballroomEcho || result.nordenEcho || result.pneumaEcho || result.woolEcho || result.fangEcho || result.healingEcho || afEcho || pursuit || wind || result.anilaEcho || result.narmayaEcho || result.banditEcho || result.demonicEcho || result.crestEcho || result.circleEcho) {
    // Resolve buffs newest first, then the two supports. Each consumes its own roll.
    const echoes: { note: string; percent: number; stages?: Payload; baseDamage?: number }[] = [];
    if (result.narmayaEcho) echoes.push({ note: "槿花泡影・弱点属性追撃100%", percent: 100 });
    if (result.anilaEcho) echoes.push({ note: "羊姿玉質・弱点属性追撃30%", percent: 30 });
    if (result.anilaEchoFirst) echoes.reverse();
    if (result.banditEcho) echoes.push({ note: "主人公・弱点属性追撃30%", percent: 30 });
    if (result.crestEcho) echoes.push({ note: "魔紋解放・弱点属性追撃20%", percent: 20 });
    if (result.demonicEcho) echoes.push({ note: "デモンズシャフト・弱点属性追撃20%", percent: 20 });
    if (result.circleEcho) echoes.push({ note: "風の魔法陣・弱点属性追撃20%", percent: 20 });
    if (result.superiorEcho) {
      for (const echo of echoes) {
        echo.baseDamage = result.superiorEcho.baseDamage;
        echo.stages = { ...result.bodyDamageAttenuation, beforePursuitRounding: "ceil",
          postAttenuationPercent: result.superiorEcho.postAttenuationPercent };
      }
    }
    if (pursuit) echoes.splice(result.abilityEchoIndex ?? 0, 0, {
      note: `自属性追撃${pursuit.effectivePursuitPercentage}%（アビ通常枠）`,
      percent: pursuit.effectivePursuitPercentage, stages: pursuit.stages, baseDamage: pursuit.baseDamage,
    });
    if (result.woolEcho) echoes.push({ note: "ウールヴヘジン・追撃30%", percent: 30 });
    if (result.ballroomEcho) echoes.push({ note: "ボールルーム・自属性追撃10%", percent: 10 });
    if (result.nordenEcho) echoes.push({ note: "ノルデンスイング・追撃30%", percent: 30 });
    if (result.pneumaEcho) echoes.push({ note: "プネウマ・自属性追撃10%", percent: 10 });
    if (result.purgingEcho) echoes.push({ note: "破邪の波動・自属性追撃30%", percent: 30 });
    if (result.apsarasEcho) echoes.push({ note: "行雲流水・自属性追撃10%", percent: 10 });
    if (jobEcho > passive) {
      const label = result.sherwoodEcho ? "シャーウッドの弓" : result.garroteEcho ? "執行者の極み・魔獄" :
        result.tetraEcho ? "四元の極み・英勇" : "マナベリ";
      echoes.push({ note: label + "・追撃" + jobEcho + "%", percent: jobEcho });
    }
    if (result.taisaiEcho) echoes.push({ note: "冥助の破弓・水属性追撃30%", percent: 30 });
    if (result.fangEcho) echoes.push({ note: "幻麗の犀牙・追撃50%", percent: 50 });
    if (result.healingEcho) echoes.push({ note: "AF・回復アビ自属性追撃" + result.healingEcho + "%", percent: result.healingEcho });
    if (afEcho) echoes.push({ note: "AF・自属性追撃" + afEcho + "%", percent: afEcho });
    if (attackCount === 3 && wind?.tripleEcho) echoes.push({ note: `アニラ・TA追撃${wind.tripleEcho}%`, percent: wind.tripleEcho });
    if (criticalTriggered && wind?.criticalEcho) echoes.push({ note: `ナルメア・クリティカル追撃${wind.criticalEcho}%`, percent: wind.criticalEcho });
    for (const echo of echoes) {
      packets.push({
        kind: "pursuit",
        ...(criticalTriggered ? { critical: true } : {}),
        ...hit(randomMultiplier(request, mode), criticalDamageBonusPercent, {
          pursuitPercent: echo.percent, finalRounding: "floor", rawBaseDamage: echo.baseDamage,
          attenuation: echo.stages ?? { ...result.bodyDamageAttenuation, beforePursuitRounding: "ceil" },
        }),
        note: echo.note,
      });
    }
  }
  if (result.destructionPursuitDamage) {
    const pursuit = result.destructionPursuitDamage;
    const multiplier = randomMultiplier(request, mode);
    packets.push({
      kind: "pursuit",
      ...hit(
        multiplier,
        pursuit.stages.criticalDamageBonusPercent + weaponBuffCritical,
        {
          pursuitPercent: pursuit.effectivePursuitPercentage,
          rawBaseDamage: pursuit.damageDistribution.preparedNominalDamage,
          finalRounding: "floor",
          attenuation: pursuit.stages,
        },
      ),
      ...(criticalTriggered ? { critical: true } : {}),
      note: `破壊属性追撃 ${numberFormat.format(pursuit.effectivePursuitPercentage)}%・独立乱数 ${multiplier.toFixed(3)}`,
    });
  }
  return packets;
}

/** Resolve the passive echo once per swing, before emitting each split hit. */
function applyWeaponSwing(result: Payload, swing: Payload) {
  const stages = (value: Payload) => ({ ...value, randomTargetHitCount: swing.split });
  const body = stages(result.bodyDamageAttenuation);
  return {
    ...result, bodyDamageAttenuation: body, thirdHitPercent: swing.thirdHitPercent,
    pursuitDamage: swing.pursuitPercent > 0 ? {
      effectivePursuitPercentage: swing.pursuitPercent, stages: { ...body, beforePursuitRounding: "ceil" },
      damageDistribution: result.bodyDamageDistribution,
    } : undefined,
    ...Object.fromEntries(["abilityPursuitDamage", "destructionPursuitDamage"].filter(key => result[key]?.stages)
      .map(key => [key, { ...result[key], stages: stages(result[key].stages) }])),
  };
}

function damagePackets(
  result: Payload,
  request: Payload,
  mode: string,
  attackCount: number,
  note: string,
  criticalBuff: Payload,
  lbCriticalPercent = 0,
  addedHit = false,
  swings?: Payload[],
  misses?: boolean[],
  addedHitPursuit?: number,
) {
  const packets = [];
  for (let hit = 1; hit <= attackCount; hit += 1) {
    const hitNote = attackCount === 1 ? note : `${note} ${hit}/${attackCount}hit`;
    if (misses?.[hit - 1]) {
      packets.push({ kind: "damage", damage: 0, note: hitNote + "・暗闇でミス" });
      continue;
    }
    const swing = swings?.[hit - 1];
    const split = swing?.split ?? result.bodyDamageAttenuation.randomTargetHitCount ?? 1;
    const current = swing ? applyWeaponSwing(result, swing) : result;
    for (let randomHit = 0; randomHit < split; randomHit += 1) {
      packets.push(
        ...damagePacketsForHit(
          current,
          request,
          mode,
          split > 1
            ? `${hitNote}・分割${randomHit + 1}/${split}`
            : hitNote,
          criticalBuff,
          hit, attackCount, lbCriticalPercent,
        ),
      );
    }
  }
  if (addedHit) {
    const extra = addedHitPursuit ? applyWeaponSwing(result, { split: 1, pursuitPercent: addedHitPursuit }) : result;
    packets.push(
      ...damagePacketsForHit(extra, request, mode, "オーバースキル・マルチ追加hit", criticalBuff, attackCount + 1, attackCount, lbCriticalPercent, true),
    );
  }
  return packets;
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
  if (!snapshot.enemy.attacks) request.reactionSettings = { ...request.reactionSettings, enabled: false };
  const response = await fetch("/api/simulate-turn", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });
  const generated = await response.json();
  if (!response.ok) throw new Error(generated.error ?? "編成の行動を計算できませんでした");
  const packets = [];
  const duration: ActionSeconds | undefined = settings.actionSeconds;
  // Anila's six elements share one cast, and Grimnir's CA has no damage packet.
  const manual = action && action.kind !== "summon";
  const castId = action?.kind === "weapon-ability"
    ? weaponAbilityActions[action.abilityId]?.actionId ?? action.abilityId
    : action?.kind === "wind-ability" ? action.abilityId : undefined;
  const basicPhalanx = castId === "class4-spartan:fixed:1" && (setup.request.deckConfig?.protagonist?.masterLevel ?? 0) < 30;
  const manualSeconds = duration && castSeconds(duration, basicPhalanx ? undefined : castId);
  if (duration && manual) packets.push({ kind: "animation", seconds: manualSeconds });
  let countedManualCast = false;
  // Roll the amplified candidate at the point of application. The battle state
  // consumes its hit budget later, after the triggering attack has resolved.
  let takenPercent = snapshot.actionState?.artifactTaken?.percent;
  let protagonistResult = generated.protagonistCalculation;
  for (const event of generated.events) {
    if (event.kind === "effect" && event.effect === "prowess-taken")
      takenPercent = Math.max(takenPercent ?? 0, event.value);
    if (duration) {
      const castStart = event.kind === "manual-ability" && !event.hitOffset;
      if (event.kind === "normal") packets.push({ kind: "animation",
        seconds: event.attackCount === 3 ? duration.ta : event.attackCount === 2 ? duration.da : duration.sa });
      else if (event.kind === "charge-attack") packets.push({ kind: "animation", seconds: duration.charge });
      else if (event.kind === "automatic-ability" || (event.kind === "fighter-ability" && !manual))
        packets.push({ kind: "animation", seconds: duration.automaticAbility ?? duration.ability });
      else if (castStart && countedManualCast)
        packets.push({ kind: "animation", seconds: manualSeconds });
      if (castStart) countedManualCast = true;
    }
    const drainAction = (generated.drainSlots?.includes(event.actorPosition) || generated.activeDrainSlots?.includes(event.actorPosition)) ? event.sequence : undefined;
    if (event.kind === "normal") {
      if (event.actorPosition === 0) protagonistResult = event.calculation;
      packets.push(
        ...damagePackets(
          { ...event.calculation, manaEcho: event.manaEcho, taisaiEcho: event.taisaiEcho, apsarasEcho: event.apsarasEcho, tetraEcho: event.tetraEcho, sherwoodEcho: event.sherwoodEcho, garroteEcho: event.garroteEcho, nordenEcho: event.nordenEcho, ballroomEcho: event.ballroomEcho, pneumaEcho: event.pneumaEcho, purgingEcho: event.purgingEcho, woolEcho: event.woolEcho, fangEcho: event.fangEcho, healingEcho: event.healingEcho, artifactTaken: { percent: takenPercent } },
          setup.request,
          selectedMode,
          event.attackCount,
          "通常攻撃",
          event.criticalBuff,
          event.lbCriticalPercent,
          event.addedHit,
          event.swings, event.misses, event.addedHitPursuit,
        ).map((packet) => ({ ...packet, actorPosition: event.actorPosition, drainAction })),
      );
    } else if (["automatic-ability", "manual-ability", "charge-attack", "fighter-ability"].includes(event.kind)) {
      const hits = automaticAbilityPackets(event, selectedMode, Math.random, takenPercent);
      if (event.kind === "charge-attack" && event.damage && hits[0]) Object.assign(hits[0], { chargeParent: true });
      packets.push(...(event.kind === "charge-attack" && drainAction !== undefined
        ? hits.map(hit => ({ ...hit, drainAction })) : hits));
      if (event.kind === "automatic-ability" && event.abilityId === "202071") {
        for (const name of event.notes) packets.push({ kind: "effect", actorPosition: 0, name, effect: "weapon-buff", value: 0 });
      }
    } else packets.push(event);
  }
  if (generated.chainBurst) packets.push({ kind: "chain-burst", actorPosition: generated.chainBurst.first,
    modifiers: generated.chainBurst.modifiers });
  // The API may calculate incoming damage after normal-action effects have changed.
  protagonistResult = generated.protagonistCalculation ?? protagonistResult;
  if (snapshot.enemy.hp <= 0) return { next: snapshot, protagonistResult };
  const { next, tookDamage } = beginGeneratedTurn(snapshot, generated, packets, {
    actionSeconds: duration,
    rollEnemyAttack: true,
    fixedMode: settings.enemyInOverdrive === undefined && settings.enemyInBreak === undefined ? undefined
      : settings.enemyInBreak ? "break" : settings.enemyInOverdrive ? "overdrive" : "normal",
    enemyPetrified: request.calculation.battleEffects?.enemyPetrified,
  });
  const end = generated.weaponTurnEnd;
  const main = next.party[0];
  const endPackets: Payload[] = [];
  if (end && next.enemy.hp > 0 && main.hp > 0) {
    const response = await fetch("/api/calculate-turn-end-weapons", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...request.calculation, ...end, protagonistCurrentHpPercent: main.hp * 100 / main.maxHp,
        weaponSkillState: { ...end.weaponSkillState, tookDamage } }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? "ターン末の武器スキルを計算できませんでした");
    for (const event of result.events) {
      if (duration) endPackets.push({ kind: "animation", seconds: duration.automaticAbility ?? duration.ability });
      if (event.damage) {
        next.warnings = [...new Set([...(next.warnings ?? []), ...event.damage.issues])];
        endPackets.push(...automaticAbilityPackets(event, selectedMode, Math.random, next.actionState?.artifactTaken?.percent));
      } else {
        next.damageCompleteness = "partial";
        endPackets.push({ kind: "unresolved", actorPosition: 0, note: event.name + "・倍率未確認のため" + event.hitCount + "hit未加算" });
      }
      if (event.dispel) endPackets.push({ kind: "effect", actorPosition: 0, effect: "dispel", name: event.name + "・強化効果を1つ無効化" });
      if (next.actionState) {
        Object.assign(next.actionState, countWeaponAbilityHits(next.actionState.protagonistHitCount,
          next.actionState.mythicalLancerLevel, event.hitCount, setup.request.deckConfig.protagonist.jobId === "190501" && setup.request.deckConfig.protagonist.jobLevel >= 20));
        if (event.resetRetribution) endPackets.push({ kind: "effect", actorPosition: 0,
          effect: "retribution-amplify", immune: request.debuffSettings?.immune,
          name: request.debuffSettings?.immune ? "天譴10消費・弱体無効" : "天譴10消費・敵の被ダメージ20%UP（翌1T）" });
      }
    }
  }
  const pending = resolveTurnEnd(next, generated, endPackets, Math.random, settings.artifactConditions);
  let step = pending.next();
  while (!step.done) {
    const response = await fetch("/api/calculate-thermopylae", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(step.value),
    });
    const skill = await response.json();
    if (!response.ok) throw new Error(skill.error ?? "テルモピュライを計算できませんでした");
    step = pending.next(skill);
  }
  const finished = step.value;
  if (setup.example && !action) {
    (finished.turnSummaries ??= []).push(summarizeTurn(snapshot.turn, generated.events, packets, finished.party,
      finished.events.find(e => e.turn === snapshot.turn && e.kind === "chain-burst")?.amount));
  }
  return { next: finished, protagonistResult };
}
