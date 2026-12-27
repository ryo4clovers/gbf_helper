import { calculateCrewSupportEffects, defaultCrewSupportSettings } from "@gbf/calculator/environment/crewSupportConfig.js";
import { calculateMemorialItemModifiers, defaultMemorialItemSettings } from "@gbf/calculator/environment/memorialItemConfig.js";
import type { Payload } from "@gbf/ui/payload";
import { ANILA, GRIMNIR, NARMAYA } from "@gbf/calculator/character/windSupport.js";

// Anonymized start conditions from the 2026-12-27 Old Lignoid runs.
// Only the stochastic multiattacks are inputs. A zero leaves the CA decision to the gauge.
export function windExample(query: string) {
  const key = new URLSearchParams(query).get("example");
  if (key !== "rhomphaia-on" && key !== "rhomphaia-off") return;
  const charge = key === "rhomphaia-on";
  const swings = charge ? [3, 1, 3, 0, 2, 1, 1, 1] : [3, 1, 1, 1, 1];
  const crewSupport = defaultCrewSupportSettings();
  const { shipAttackPercent, furnaceAttackPercent } = calculateCrewSupportEffects(crewSupport);
  const memorialItems = defaultMemorialItemSettings();
  memorialItems.items["9015"].amountPercent = 3.7;
  const { defensePercent, incomingElementalDamageReductionPercents, ...modifiers } =
    calculateMemorialItemModifiers(memorialItems, "4", "3");
  const characters = [
    { characterId: ANILA, nameHint: "アニラ", attackOverride: 29943, hpOverride: 4684 },
    { characterId: GRIMNIR, nameHint: "グリームニル", attackOverride: 32153, hpOverride: 4648 },
    { characterId: NARMAYA, nameHint: "ナルメア", attackOverride: 32868, hpOverride: 4434 },
  ].map((member, i) => ({ ...member, slot: i + 1, elementCode: "4", level: 80, position: "front", uncapLevel: 4,
    awakening: { formCode: "4", level: member.characterId === GRIMNIR ? 9 : 10 } }));
  const enemyMaxHp = 1_000_000_000;
  const setup = {
    schemaVersion: 1, example: key, enemyMaxHp, initialHpResolved: true, protagonistMaxHp: 25967,
    characterMaxHp: { 1: 9650, 2: 9111, 3: 8691 },
    request: {
      schemaVersion: 1,
      deckConfig: {
        schemaVersion: 1, format: "gbf-helper-calculator-deck",
        protagonist: {
          jobId: "110301", jobNameHint: "スパルタ", jobLevel: 20, elementCode: "4", attackOverride: 34638, hpOverride: 13248,
          completedJobIds: ["250201"], abilityIds: [],
          masterLevel: 30, perfectionProofLevel: 6, crewSupport, memorialItems,
        },
        characters,
        weapons: [
          { weaponId: "1040217400", slot: 1, position: "main", level: 200, uncapLevel: 5, skillLevel: 20 },
          ...[2, 3].map(slot => ({ weaponId: "1040022000", slot, position: "grid", level: 150, uncapLevel: 4, skillLevel: 15 })),
        ],
        summons: [{ slot: 1, position: "main", summonId: "2040098000", nameHint: "ゼピュロス", level: 250, uncapLevel: 6, transcendenceStage: 5 }],
      },
      enemy: { name: "オールド・木人", elementCode: "3", maxHp: enemyMaxHp, defense: 10 },
      supportSummon: { summonId: "2040098000", nameHint: "ゼピュロス", uncapLevel: 6, transcendenceStage: 5 },
      modifiers: { ...modifiers, shipAttackPercent, furnaceAttackPercent, protagonistDefensePercent: defensePercent,
        incomingDamageModifierMode: "additional", incomingElementalDamageReductionPercents },
    },
  };
  return { key, charge, swings, setup };
}

export function exampleRates(swings: number) {
  return { doubleAttackRatePercent: swings === 2 ? 100 : 0, tripleAttackRatePercent: swings === 3 ? 100 : 0 };
}

export function summarizeTurn(turn: number, actions: Payload[], packets: Payload[], party: Payload[]) {
  const normalHits = packets.filter(p => p.kind === "damage" || p.kind === "pursuit").length;
  const members = party.map(member => {
    const action = actions.find(a => a.actorPosition === member.slot && (a.kind === "normal" || a.kind === "charge-attack"));
    const label = action?.kind === "charge-attack" ? "奥義" : ["—", "SA", "DA", "TA"][action?.attackCount ?? 0];
    return { label, gauge: member.charge };
  });
  const burst = packets.find(p => p.kind === "chain-burst")?.damage;
  return { turn, members, normalHits, burst };
}
