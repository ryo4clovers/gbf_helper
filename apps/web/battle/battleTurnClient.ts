export { automaticAbilityPackets } from "@gbf/battle/abilityPackets.js";
import { turnSeconds } from "@gbf/battle/battleTime.js";
import { breakStatuses } from "@gbf/battle/enemyMode.js";
import { countActiveBuffs } from "@gbf/battle/weaponBuffs.js";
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
  const trainingDebuffs = state.party.flatMap(m => (m.debuffs ?? []).flatMap((d: Payload, i: number) =>
    d.training && d.status ? [{ slot: m.slot, status: d.status,
      latest: d.removable !== false && !m.debuffs.slice(i + 1).some((later: Payload) => later.removable !== false) }] : []));
  const cleanseTargets = state.party.filter(m => m.slot && m.hp > 0 && m.debuffs?.some((d: Payload) => d.removable !== false))
    .map(m => ({ slot: m.slot, last: m.debuffs.length === 1 }));
  const hpPercent = (member: Payload) => (member.hp / member.maxHp) * 100;
  const { attacker, battleEffects: initialEffects, mythicalLancerLevel, fighterSpiritLevel, ...calculation } = setup.request;
  const revivable = state.rotation?.fallen?.find(m => m.slot === action?.characterSlot && !m.quirk?.noRevive);
  // Entrants use the vacated combat slot. The original deck is still used for undo and reset.
  if (state.rotation) {
    const deck = calculation.deckConfig;
    const front = state.rotation.front;
    const characters = deck.characters.filter((c: Payload) =>
      front.includes(c.slot) || c.slot === revivable?.slot || state.reserves?.some(m => m.slot === c.slot))
      .map((c: Payload) => ({ ...c, position: front.includes(c.slot) ? "front" : "back" }));
    calculation.deckConfig = { ...deck, characters };
  } else if (state.party.some(m => m.backSlot)) {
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
  const hero = calculation.deckConfig.protagonist;
  const spartanTarget = !action && hero.jobId === "110301" && state.party[0].hp > 0
    ? state.party[0].debuffs?.findLast((d: Payload) => d.removable !== false) : undefined;
  const elegante = hero.jobId === "180301" && hero.masterLevel >= 20 && state.party[0].hp > 0;
  const battleEffects = { ...initialEffects,
    ...(elegante || hero.jobId === "160401" || hero.abilityIds?.includes("203001") || ["222","class3-valkyrie:fixed:2"].includes(action?.abilityId) ? {
      buffCount: Math.max(initialEffects?.buffCount ?? 0, countActiveBuffs(state.actionState ?? {}, state.party[0], state.turn)),
    } : {}),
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
    ...(!state.actionState && state.potionGauge ? { openingPotionGauge: state.potionGauge } : {}),
    ...(state.rotation ? { frontOrder: state.rotation.front } : {}),
    ...(revivable ? { revivableReserve: revivable.slot } : {}),
    ...(settings.artifactConditions ? { artifactConditions: settings.artifactConditions } : {}),
    ...(state.party.some(m => m.quirk) ? { quirks: Object.fromEntries(state.party.filter(m => m.quirk).map(m => [m.slot, m.quirk])) } : {}),
    ...(!action && cleanseTargets.length ? { cleanseTargets } : {}),
    ...(spartanTarget ? { spartanTarget: { last: state.party[0].debuffs.length === 1, abyss: spartanTarget.status === "1406" } } : {}),
    ...(trainingDebuffs.length ? { trainingDebuffs } : {}),
    ...(state.party.some(m => m.debuffs?.length) ? { debuffedSlots: state.party.filter(m => m.debuffs?.length).map(m => m.slot) } : {}),
    ...(enemyMode === 3 && battleEffects.enemyInBreak ? { breakStatusCount: breakStatuses(state.enemy.modeBar).length } : {}),
    ...(action?.abilityId === "2081" ? { enemyBuffCount: state.enemy.buffs.length } : {}),
    action,
    ilsaChargeEnabled,
    protagonistCharge: { enabled: ilsaChargeEnabled, gauge: state.party[0].charge },
    protagonistMaxHp: state.party[0].maxHp,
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
        ...(elegante ? { buffCount: Math.max(settings.characters[member.slot]?.buffCount ?? 0, countActiveBuffs(state.actionState ?? {}, member, state.turn)) } : {}),
        ...(member.entryUntil > state.turn ? { artifactEntry: true } : {}),
        ...(member.chargeSpentLastTurn ? { chargeSpentLastTurn: member.chargeSpentLastTurn } : {}),
        ...(action?.abilityId === "202991" || Object.hasOwn(windActors, resolveCharacterModelId(member.id)) || ["3040456000", "dark-ssr-ilsa-yukata"].includes(member.id) ? { chargeGauge: member.charge } : {}),
      })),
  };
}
