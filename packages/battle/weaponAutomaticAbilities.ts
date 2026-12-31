import { z } from "zod";
import { parseCalculatorDeckConfig } from "@gbf/calculator/deck/calculatorDeckConfig.js";
import { braveSoulPercent } from "./statBuffs.js";
import { calculateProfileDamage } from "@gbf/calculator/damage/ability/automaticAbilityDamage.js";
import { normalAttackCalculationRequestSchema, resolveDamageCalculationRequest,
  type NormalAttackCalculationRequest } from "@gbf/calculator/damage/normal/normalAttackCalculationRequest.js";

// Candidate curves by approximate cap. Table/row references are in weapon-skill-events.md.
// These are not observed damage_limit_type IDs.
function curve(thresholds: number[], rates: number[]) {
  return thresholds.map((threshold, i) => ({ threshold, passRate: rates[i] }));
}
const high = curve([500000, 600000, 700000, 1000000], [.7, .5, .05, .01]);
export const small = curve([100000, 133333, 166666, 333333], [.5, .3, .05, .01]);
const article = (id: number) => "https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/" + id;
const profiles: Partial<Record<string, { lines: ReturnType<typeof curve>; source: string }>> = {
  "1275": { lines: high, source: article(150388) },
  "1558": { lines: curve([100000, 150000, 250000, 400000], [.6, .4, .1, .01]), source: article(206921) },
  "3015": { lines: curve([300000, 400000, 500000, 600000], [.6, .3, .05, .01]), source: article(366913) },
  "1662": { lines: high, source: article(191459) },
  "1663": { lines: small, source: article(186877) },
  "1820": { lines: curve([33333, 66666, 100000, 333333], [.7, .5, .05, .01]), source: "https://gbf.wiki/Tenth_Crest_of_the_Clutch" },
  "1830": { lines: curve([300000, 400000, 500000, 1000000], [.5, .3, .05, .01]), source: "https://gbf.wiki/Collapse_of_The_Tower" },
  "2353": { lines: small, source: "https://gbf.wiki/Phoenix%27s_Torch" },
  "2588": { lines: curve([300000, 400000, 500000, 1000000], [.8, .6, .05, .01]), source: article(510825) },
  "3017": { lines: curve([100000, 200000, 300000, 400000], [.4, .2, .1, .01]), source: article(366913) },
  "3019": { lines: high, source: article(366913) },
};
export const normalSkills = ["2353", "2588", "3017"];
export const endSkills = ["1662", "1663", "1755", "1820", "1830", "2949", "3019"];

// Ask the single-action resolver for actual procs, never for every swing or damage roll.
export function weaponAbilities(input: NormalAttackCalculationRequest, phase: "normal" | "turn-end" | "ability" | "charge", attackCount?: number) {
  const ids = phase === "charge" ? ["1275"] : phase === "normal" ? normalSkills : phase === "ability" ? ["1558", "3015"] : endSkills;
  const weaponSkillState = { ...input.weaponSkillState, phase, attackCount, currentHp: undefined };
  const { weaponEvents, resolution } = resolveDamageCalculationRequest({ ...input, weaponSkillState });
  const actorPosition = input.attacker?.characterSlot ?? 0;
  const characterId = resolution.deck.characters.find(c => c.slot === actorPosition)?.masterId;
  return weaponEvents.filter(e => ids.includes(e.skillId) && e.values.hits).map(({ skillId, name, values }) => {
    const hitCount = Number(values.hits);
    const event = { kind: "automatic-ability" as const, actorPosition, weaponSkillId: skillId, name, hitCount,
      target: values.target, dispel: values.dispel, resetRetribution: skillId === "3019" };
    // Only opt in to an estimated curve with an explicit multiplier (and per-hit cap for 2949).
    const observed = skillId === "1755" || skillId === "2949";
    const profile = observed && typeof values.approximateCapPerHit === "number"
      ? { source: "検証条件の倍率・概算上限から63万型を比例換算（仮定）",
          lines: high.map(line => ({ ...line, threshold: line.threshold * Number(values.approximateCapPerHit) / 630000 })) }
      : profiles[skillId];
    if (!profile || typeof values.multiplier !== "number")
      return { ...event, calculationStatus: "未計算", damage: null };
    const damage = calculateProfileDamage(input, skillId, {
      name, multiplier: values.multiplier, characterId, element: "character",
      attenuation: { id: skillId, name: name + "（概算上限からの候補）", lines: profile.lines },
      source: profile.source, multiplierStatus: observed ? "検証条件の入力値" : "二次情報",
    }, 0, "weapon-ability", hitCount);
    return { ...event, calculationStatus: "下書き", damage };
  });
}

const turnEndSchema = normalAttackCalculationRequestSchema.extend({
  braveSoulMaxHp: z.number().int().positive().optional(),
});

export function calculateTurnEndWeaponAbilities(input: unknown) {
  const { braveSoulMaxHp, ...calculation } = turnEndSchema.parse(input);
  if (calculation.attacker) throw new Error("ターン末の武器自動アビリティは主人公が対象です");
  if (braveSoulMaxHp) calculation.battleEffects = { ...calculation.battleEffects,
    normalBuffPercent: (calculation.battleEffects?.normalBuffPercent ?? 0) +
      braveSoulPercent(braveSoulMaxHp, calculation.protagonistCurrentHpPercent) };
  const events = weaponAbilities(calculation, "turn-end");
  if (calculation.weaponSkillState?.ability === "mantra" && calculation.weaponSkillState.martialLevel &&
      parseCalculatorDeckConfig(calculation.deckConfig).protagonist.jobId === "430301") {
    const boosted = weaponAbilities(calculation, "ability").find(event => event.weaponSkillId === "1558");
    if (boosted) events.push(boosted);
    else {
      const name = "武芸百般";
      const hitCount = calculation.weaponSkillState.fervor ? 8 : 4;
      const profile = profiles["1558"]!;
      const damage = calculateProfileDamage(calculation, "monk-mantra", {
        name, characterId: undefined, multiplier: 2, element: "character", source: profile.source, multiplierStatus: "二次情報",
        attenuation: { id: "monk-mantra", name: name + "（候補）", lines: profile.lines },
      }, 0, "weapon-ability", hitCount);
      events.push({ kind: "automatic-ability", actorPosition: 0, weaponSkillId: "monk-mantra", name,
        hitCount, target: "random", dispel: false, resetRetribution: false, calculationStatus: "下書き", damage });
    }
  }
  return { events };
}
