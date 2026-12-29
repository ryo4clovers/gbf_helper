import { skillHit } from "@gbf/calculator/damage/ability/skillHit.js";
import { turnSeconds } from "@gbf/battle/battleTime.js";
import { resolveCharacterModelId } from "@gbf/calculator/character/characterIdentity.js";
import { windActors } from "@gbf/calculator/character/windSupport.js";
import type { BattleState } from "@gbf/battle/battleState.js";
import type { Payload } from "@gbf/ui/payload";
import { findTrial } from "../shared/trialPresets.js";

function turnEnemy(enemy: Payload, { hp, maxHp }: BattleState["enemy"]) {
  const trial = findTrial(enemy.name ?? "");
  // A manual defense override stays fixed, even below the HELL phase boundary.
  const usePhaseDefense = trial?.defenseAt25 != null && trial.maxHp === enemy.maxHp &&
    trial.defense === enemy.defense && hp * 4 <= maxHp;
  return { ...enemy, maxHp, defense: usePhaseDefense ? trial.defenseAt25 : enemy.defense };
}

/** Build each turn from current HP, never from the calculator's selected single-hit actor. */
export function buildBattleTurnRequest(
  setup: Payload,
  state: BattleState,
  mode: string,
  settings: Payload,
  action: Payload | undefined,
  ilsaChargeEnabled = false,
) {
  const defeatedPositions = state.party
    .filter((member: Payload) => member.hp <= 0)
    .map((member: Payload) => member.slot);
  const cleanseTargets = state.party.filter(m => m.slot && m.hp > 0 && m.debuffs?.some((d: Payload) => d.removable !== false))
    .map(m => ({ slot: m.slot, last: m.debuffs.length === 1 }));
  const hpPercent = (member: Payload) => (member.hp / member.maxHp) * 100;
  const { attacker, battleEffects: initialEffects, mythicalLancerLevel, fighterSpiritLevel, ...calculation } = setup.request;
  // Entrants use the vacated combat slot. The original deck is still used for undo and reset.
  if (state.party.some(m => m.backSlot)) {
    const deck = calculation.deckConfig;
    const characters = state.party.slice(1).map(m => ({
      ...deck.characters.find((c: Payload) => c.slot === (m.backSlot ?? m.slot)), slot: m.slot, position: "front",
    }));
    characters.push(...deck.characters.filter((c: Payload) => state.reserves?.some(m => m.slot === c.slot)));
    calculation.deckConfig = { ...deck, characters };
  }
  // Resolve the mode once per attack phase. Manual overrides affect damage conditions only.
  const disabled = state.enemy.hasModeGauge === false || calculation.enemy.hasModeGauge === false;
  const manual = settings.enemyInOverdrive !== undefined || settings.enemyInBreak !== undefined;
  const enemyMode = state.enemy.modeBar?.mode;
  const battleEffects = { ...initialEffects,
    ...(state.enemy.bounty ? { enemyBountyLevel: Math.min(10, (initialEffects?.enemyBountyLevel ?? 0) + state.enemy.bounty) } : {}),
    enemyInOverdrive: !disabled && (manual ? !!settings.enemyInOverdrive : enemyMode ? enemyMode === 2 : initialEffects?.enemyInOverdrive),
    enemyInBreak: !disabled && (manual ? !!settings.enemyInBreak : enemyMode ? enemyMode === 3 : initialEffects?.enemyInBreak),
  };
  return {
    calculation: {
      ...calculation,
      ...(settings.weaponSkillState ? { weaponSkillState: { ...calculation.weaponSkillState, ...settings.weaponSkillState } } : {}),
      ...(battleEffects && (battleEffects.enemyPetrified || battleEffects.enemyCharmed || battleEffects.enemyBountyLevel ||
        battleEffects.enemyRedHeat || (!attacker && (battleEffects.divinity || battleEffects.activeWeaponSkillTypeCount !== undefined)) ||
        battleEffects.enemyBlinded || battleEffects.enemyInBreak || battleEffects.enemyInOverdrive || battleEffects.enemyOnslaught ||
        battleEffects.flare || (!attacker && battleEffects.waterDamageCut) ||
        battleEffects.arcarum || battleEffects.enemyDebuffCount || (!attacker && battleEffects.buffCount !== undefined))
        ? { battleEffects: { enemyPetrified: battleEffects.enemyPetrified, enemyCharmed: battleEffects.enemyCharmed,
          enemyRedHeat: battleEffects.enemyRedHeat, divinity: attacker ? undefined : battleEffects.divinity,
          activeWeaponSkillTypeCount: attacker ? undefined : battleEffects.activeWeaponSkillTypeCount,
          enemyBlinded: battleEffects.enemyBlinded, enemyInBreak: battleEffects.enemyInBreak,
          ...(battleEffects.enemyInOverdrive ? { enemyInOverdrive: true } : {}),
          enemyOnslaught: battleEffects.enemyOnslaught, flare: battleEffects.flare,
          waterDamageCut: attacker ? undefined : battleEffects.waterDamageCut,
          enemyBountyLevel: battleEffects.enemyBountyLevel, arcarum: battleEffects.arcarum,
          enemyDebuffCount: battleEffects.enemyDebuffCount, buffCount: attacker ? undefined : battleEffects.buffCount } } : {}),
      enemy: turnEnemy(calculation.enemy, state.enemy),
      // Dead actors are excluded by defeatedPositions; use a valid placeholder only for them.
      protagonistCurrentHpPercent: state.party[0].hp > 0 ? hpPercent(state.party[0]) : 100,
    },
    state: state.actionState,
    ...(settings.artifactConditions ? { artifactConditions: settings.artifactConditions } : {}),
    ...(state.party.some(m => m.quirk) ? { quirks: Object.fromEntries(state.party.filter(m => m.quirk).map(m => [m.slot, m.quirk])) } : {}),
    ...(!action && cleanseTargets.length ? { cleanseTargets } : {}),
    ...(state.party.some(m => m.debuffs?.length) ? { debuffedSlots: state.party.filter(m => m.debuffs?.length).map(m => m.slot) } : {}),
    action,
    ilsaChargeEnabled,
    protagonistCharge: { enabled: ilsaChargeEnabled, gauge: state.party[0].charge },
    ...(settings.fighterLoadout ? { fighterLoadout: settings.fighterLoadout } : {}),
    ...(defeatedPositions.length || state.actionState?.defeatedPositions ? { defeatedPositions } : {}),
    mode,
    secondsPerTurn: turnSeconds(state.turn, settings.secondsPerTurn, settings.turnDurations),
    ...(settings.reactionSettings ? { reactionSettings: settings.reactionSettings } : {}),
    ...(settings.debuffSettings ? { debuffSettings: settings.debuffSettings } : {}),
    characters: state.party
      .slice(1)
      .map((member: Payload) => ({
        characterSlot: member.slot,
        ...settings.characters[member.slot],
        currentHpPercent: hpPercent(member),
        ...(member.entryUntil > state.turn ? { artifactEntry: true } : {}),
        ...(member.chargeSpentLastTurn ? { chargeSpentLastTurn: member.chargeSpentLastTurn } : {}),
        ...(Object.hasOwn(windActors, resolveCharacterModelId(member.id)) || ["3040456000", "dark-ssr-ilsa-yukata"].includes(member.id) ? { chargeGauge: member.charge } : {}),
      })),
  };
}

/** Select independent random damage for each automatic-ability hit. */
export function automaticAbilityPackets(event: Payload, mode: string, random = Math.random, takenPercent = 0) {
  if (event.calculationStatus === "未計算" && (event.kind === "fighter-ability" || event.fighterReplacement)) {
    const triggers: Record<string, string> = { manual: "手動", ulfhedinn: "ウールヴ由来", endless: "無窮由来" };
    const reason = triggers[event.trigger];
    const limitation =
      event.ability === "beast-fang" && event.preAttenuationDamage?.kind === "pre-attenuation-reference"
        ? "条件付き効果対応・減衰後ダメージ未計算"
        : "ダメージ/数値効果未計算";
    return [
      {
        kind: "unresolved",
        actorPosition: event.actorPosition,
        note: `${event.name}${reason ? `（${reason}）` : ""}・${limitation}${event.triggerOrderVerified === false ? "・共存発動の先後は未確認" : ""}`,
      },
    ];
  }
  if (event.kind === "charge-attack" && event.windCharge === "grimnir") return [];
  if (!event.damage) throw new Error(`${event.name}のダメージが未計算です`);
  return Array.from({ length: event.hitCount }, (_, index) => {
    const critical =
      event.criticalDamage &&
      event.criticalBuff &&
      (mode === "upside" || (mode === "normal" && random() < event.criticalBuff.ratePercent / 100));
    const roll = critical ? event.criticalDamage : event.damage;
    const predictions = roll.predictions;
    const selected =
      mode === "downside"
        ? 0
        : mode === "upside"
          ? predictions.length - 1
          : Math.floor(random() * predictions.length);
    const trace = roll.trace;
    const artifactDamage = takenPercent && trace?.attenuation && trace.commonPreAbilityDamage !== undefined
      ? skillHit(trace, predictions[selected].randomMultiplier, roll.criticalDamageBonusPercent, takenPercent) : undefined;
    const body = {
      ...(artifactDamage !== undefined ? { artifactDamage } : {}),
      kind: event.kind ?? "automatic-ability",
      actorPosition: event.actorPosition,
      damage: predictions[selected].damage,
      ...(event.totalHits ? { castName: event.name } : {}),
      note: `${event.name} ${event.totalHits ? "火水土風光闇"[Number(event.elementCode) - 1] : ""}${index + 1 + (event.hitOffset ?? 0)}/${event.totalHits ?? event.hitCount}hit`
        + (event.lbCriticalPercent ? (event.damage.trace?.artifactCriticalRates ? "・キャラ強化クリティカル+" : "・クリティカルLB+") + event.lbCriticalPercent + "%" : "")
        + (critical ? (event.ability === "beast-fang" ? "・武器技巧クリティカル" : "・武器奥義クリティカル") : "")
        + "・下書きのダメージ候補",
    };
    const echo = predictions[selected].abilityEchoDamage;
    if (echo !== undefined) return [body, { ...body, kind: "pursuit", damage: echo, artifactDamage: undefined, note: event.name + "・光属性冴手10%（暫定）" }];
    const pursuit = predictions[selected].destructionChargePursuitDamage;
    if (event.kind !== "charge-attack" || pursuit === undefined) return [body];
    return [body, { ...body, damage: pursuit, artifactDamage: undefined, note: `${event.name}・破壊属性奥義追撃（暫定）` }];
  }).flat();
}
