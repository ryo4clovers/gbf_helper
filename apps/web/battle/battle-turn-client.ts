import type { BattleState } from "@gbf/battle/battle-state.js";
import type { Payload } from "@gbf/ui/payload";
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
  const hpPercent = (member: Payload) => (member.hp / member.maxHp) * 100;
  const { attacker, battleEffects, mythicalLancerLevel, fighterSpiritLevel, ...calculation } = setup.request;
  return {
    calculation: {
      ...calculation,
      enemy: { ...calculation.enemy, maxHp: state.enemy.maxHp },
      // Dead actors are excluded by defeatedPositions; use a valid placeholder only for them.
      protagonistCurrentHpPercent: state.party[0].hp > 0 ? hpPercent(state.party[0]) : 100,
    },
    state: state.actionState,
    action,
    ilsaChargeEnabled,
    protagonistCharge: { enabled: ilsaChargeEnabled, gauge: state.party[0].charge },
    ...(settings.fighterLoadout ? { fighterLoadout: settings.fighterLoadout } : {}),
    ...(defeatedPositions.length || state.actionState?.defeatedPositions ? { defeatedPositions } : {}),
    mode,
    secondsPerTurn: settings.secondsPerTurn,
    characters: state.party
      .slice(1)
      .map((member: Payload) => ({
        characterSlot: member.slot,
        ...settings.characters[member.slot],
        currentHpPercent: hpPercent(member),
        ...(["3040456000", "dark-ssr-ilsa-yukata"].includes(member.id) ? { chargeGauge: member.charge } : {}),
      })),
  };
}

/** Select independent random damage for each automatic-ability hit. */
export function automaticAbilityPackets(event: Payload, mode: string, random = Math.random) {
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
  if (!event.damage) throw new Error(`${event.name}のダメージが未計算です`);
  return Array.from({ length: event.hitCount }, (_, index) => {
    const critical =
      event.criticalDamage &&
      event.criticalBuff &&
      (mode === "upside" || (mode === "normal" && random() < event.criticalBuff.ratePercent / 100));
    const predictions = (critical ? event.criticalDamage : event.damage).predictions;
    const selected =
      mode === "downside"
        ? 0
        : mode === "upside"
          ? predictions.length - 1
          : Math.floor(random() * predictions.length);
    return {
      kind: event.kind ?? "automatic-ability",
      actorPosition: event.actorPosition,
      damage: predictions[selected].damage,
      note: `${event.name} ${index + 1}/${event.hitCount}hit${critical ? (event.ability === "beast-fang" ? "・武器技巧クリティカル" : "・武器奥義クリティカル") : ""}・下書きのダメージ候補`,
    };
  });
}
