import { calculateCrewSupportEffects, defaultCrewSupportSettings } from "@gbf/calculator/environment/crewSupportConfig.js";
import { calculateMemorialItemModifiers, defaultMemorialItemSettings } from "@gbf/calculator/environment/memorialItemConfig.js";
import type { Payload } from "@gbf/ui/payload";
import { ANILA, GRIMNIR, NARMAYA } from "@gbf/calculator/character/windSupport.js";

// Anonymized start conditions from the 2026-12-27 Old Lignoid runs.
// A zero leaves the CA decision to the gauge. Times include the initial wait.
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
  const ring = (attack: number, hp: number, stamina: number, defense?: number) => [
    { bonusId: "10001", name: "攻撃力", value: attack, unit: "flat" },
    { bonusId: "10001", name: "HP", value: hp, unit: "flat" },
    { bonusId: "20003", name: "渾身", value: stamina, unit: "rating" },
    defense ? { bonusId: "30003", name: "防御", value: defense, unit: "percent" }
      : { bonusId: "30006", name: "回復性能", value: 18, unit: "percent" },
  ];
  const supplemental = (value: number) => [{ bonusId: "140008", name: "与ダメージ上昇", value, unit: "flat" }];
  // The battle initializer also needs the observed stats before the first calculation.
  const characters = [
    { characterId: ANILA, nameHint: "アニラ", attackOverride: 29943, hpOverride: 4684,
      limitBonuses: { attackLevels: [0, 3], attackFlatBonus: 1000, staminaLevel: 3, overdriveAttackLevel: 1, tripleAttackLevel: 3, criticalLevels: [0], abilityCapLevels: [3] },
      mastery: { ring: ring(1800, 900, 10), earring: supplemental(20000) } },
    { characterId: GRIMNIR, nameHint: "グリームニル", attackOverride: 32153, hpOverride: 4648,
      limitBonuses: { attackLevels: [3, 3], attackFlatBonus: 2000, elementAttackLevels: [3], criticalLevels: [3, 3], abilityCapLevels: [3] },
      mastery: { ring: ring(2100, 1050, 7, 9), earring: supplemental(22000) } },
    { characterId: NARMAYA, nameHint: "ナルメア", attackOverride: 32868, hpOverride: 4434,
      limitBonuses: { attackLevels: [1, 1, 1], attackFlatBonus: 1500, staminaLevel: 3, enmityLevel: 3, criticalLevels: [3, 3, 3] },
      mastery: { ring: ring(2100, 1050, 10, 18), earring: [{ bonusId: "140002", name: "渾身", value: 10, unit: "rating" }] } },
  ].map((member, i) => ({ ...member, slot: i + 1, elementCode: "4", level: 80, position: "front", uncapLevel: 4,
    displayedStatMode: "auto", perpetuityRing: false, artifact: { skills: [] },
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
          completedJobIds: ["250201", "200301", "180301", "170301", "240201", "280201"], abilityIds: [],
          jobCompletionOverdriveSuppression: 8,
          masterLevel: 30, perfectionProofLevel: 6, crewSupport, memorialItems,
        },
        characters,
        weapons: [
          { weaponId: "1040217400", slot: 1, position: "main", level: 200, uncapLevel: 5, skillLevel: 20 },
          ...[2, 3].map(slot => ({ weaponId: "1040022000", slot, position: "grid", level: 150, uncapLevel: 4, skillLevel: 15 })),
        ],
        summons: [
          { slot: 1, position: "main", summonId: "2040098000", nameHint: "ゼピュロス", level: 250, uncapLevel: 6, transcendenceStage: 5 },
          { slot: 1, position: "sub", summonId: "2040406000", nameHint: "イーウィヤ", level: 150, uncapLevel: 4 },
        ],
      },
      enemy: { name: "オールド・木人", elementCode: "3", maxHp: enemyMaxHp, defense: 10 },
      supportSummon: { summonId: "2040098000", nameHint: "ゼピュロス", uncapLevel: 6, transcendenceStage: 5 },
      // Spartan growth (30 + 20 + 7), completion (13 + 5). Doctor adds 3 only at full HP.
      modifiers: { ...modifiers, shipAttackPercent, furnaceAttackPercent, jobNormalAttackDamagePercent: 3, protagonistDefensePercent: defensePercent + 57 + 18,
        incomingDamageModifierMode: "additional", incomingElementalDamageReductionPercents },
    },
  };
  const turnDurations = charge ? [3, 8, 8, 8, 18, 8, 7, 7] : [7, 9, 8, 8, 8];
  return { key, charge, swings, setup, turnDurations };
}

export function exampleRates(swings: number) {
  return { doubleAttackRatePercent: swings === 2 ? 100 : 0, tripleAttackRatePercent: swings === 3 ? 100 : 0 };
}

export function summarizeTurn(turn: number, actions: Payload[], packets: Payload[], party: Payload[], burst?: number) {
  const normalHits = packets.filter(p => p.kind === "damage" || p.kind === "pursuit").length;
  const members = party.map(member => {
    const action = actions.find(a => a.actorPosition === member.slot && (a.kind === "normal" || a.kind === "charge-attack"));
    const label = action?.kind === "charge-attack" ? "奥義" : ["—", "SA", "DA", "TA"][action?.attackCount ?? 0];
    return { label, gauge: member.charge };
  });
  return { turn, members, normalHits, burst };
}
