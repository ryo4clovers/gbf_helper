import { skillHit } from "@gbf/calculator/damage/ability/skillHit.js";

type Payload = Record<string, any>;

/** Select independent random damage for each automatic-ability hit. */
export function automaticAbilityPackets(event: Payload, mode: string, random = Math.random, takenPercent = 0) {
  if (event.kind === "fighter-ability" && !event.hitCount && ["weapon-burst", "ulfhedinn", "unlimited-boost"].includes(event.ability))
    return [{ kind:"effect", actorPosition:0, name:event.name, effect:"fighter-buff", value:1 }];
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
      ...((critical || roll.criticalDamageBonusPercent > 0 || event.lbCriticalPercent > 0) ? { critical: true, elementCode: event.elementCode ?? roll.hitElementCode } : {}),
      ...(event.totalHits ? { castName: event.name } : {}),
      note: `${event.name} ${event.totalHits ? "火水土風光闇"[Number(event.elementCode) - 1] : ""}${index + 1 + (event.hitOffset ?? 0)}/${event.totalHits ?? event.hitCount}hit`
        + (event.lbCriticalPercent ? (event.damage.trace?.artifactCriticalRates ? "・キャラ強化クリティカル+" : "・クリティカルLB+") + event.lbCriticalPercent + "%" : "")
        + (critical ? (event.ability === "beast-fang" ? "・武器技巧クリティカル" : "・武器奥義クリティカル") : "")
        + "・下書きのダメージ候補",
    };
    // A multi-element cast can span several events. Only its final hit triggers the echo.
    if (predictions[selected].abilityEchoPercent === 20) {
      const last = index + 1 + (event.hitOffset ?? 0) === (event.totalHits ?? event.hitCount);
      return [{ ...body, echoPercent: 20, ...(last ? { echoName: event.name } : {}) }];
    }
    const echo = predictions[selected].abilityEchoDamage;
    if (echo !== undefined) return [body, { ...body, kind: "pursuit", abilityEcho: true, damage: echo, artifactDamage: undefined, note: event.name + "・光属性冴手10%（暫定）" }];
    const pursuit = predictions[selected].destructionChargePursuitDamage;
    if (event.kind !== "charge-attack" || pursuit === undefined) return [body];
    return [body, { ...body, damage: pursuit, artifactDamage: undefined, note: `${event.name}・破壊属性奥義追撃（暫定）` }];
  }).flat();
}
