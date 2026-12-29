import { calculateProfileDamage } from "@gbf/calculator/damage/ability/automaticAbilityDamage.js";
import type { NormalAttackCalculationRequest } from "@gbf/calculator/damage/normal/normalAttackCalculationRequest.js";
import { crestByElement } from "./weaponBuffs.js";

type Actor = { slot: number; masterId: string; elementCode?: string };
type Calculate = (patch: Pick<NormalAttackCalculationRequest, "attacker">, element?: string) => NormalAttackCalculationRequest;

// Only the 1x mallet hit is documented. Keep provisional crest scaling and caps together.
export function quirkHit(actor: Actor, calculate: Calculate, mode: string, random: () => number,
  element = actor.elementCode, stage = 0) {
  const name = stage ? "極彩の幻紋・" + "火水土風光闇"[Number(element) - 1] + "属性（" + stage + "回目）" : "幻麗の小槌";
  const id = stage ? "quirk-crest" : "quirk-mallet";
  const calculation = calculate({ attacker: { characterSlot: actor.slot } }, element);
  const { predictions } = calculateProfileDamage(calculation, id, {
    name, characterId: actor.masterId, multiplier: stage || 1, element: "character", hitElementCode: element,
    attenuation: { id, name, lines: [{ threshold: 100000 * (stage || 1), passRate: 0.01 }] },
    source: "https://gbf.wiki/Artifacts", multiplierStatus: "暫定・要実測",
  }, 0, "ability", 1);
  const roll = mode === "upside" ? predictions.length - 1 : mode === "downside" ? 0 : Math.floor(random() * predictions.length);
  return { actorPosition: actor.slot, kind: "automatic-ability", damage: predictions[roll].damage, note: name + "（暫定）" };
}

export function crestPackets(actor: Actor, calculate: Calculate, mode: string, random: () => number, elapsed: number, plain = 1000000) {
  const stage = Math.min(5, elapsed + 1);
  const hits = Object.keys(crestByElement).map(element => quirkHit(actor, calculate, mode, random, element, stage));
  return stage < 5 ? hits : [...hits, { kind: "damage", actorPosition: actor.slot, damage: plain,
    plain: true, note: "極彩の幻紋・無属性（暫定）" }];
}
