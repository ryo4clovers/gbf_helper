import { matchesWeaponSkillTarget } from "../../weapon/weaponSkillTarget.js";
import { weaponEffectAtTurn } from "../../weapon/weaponTurnGrowth.js";
import { magnaSummons, resolveBattleSupportSummon } from "../../summon/summonCatalog.js";
import type {
  BattleSnapshot,
  DeckSnapshot,
  EffectiveWeaponSkillEffect,
  ResolvedSupportSummon,
} from "../../types/index.js";

export interface NormalAttackPowerOptions {
  turn?: number;
  /** Defaults to the protagonist element when available. */
  elementCode?: string;
  supportSummon?: ResolvedSupportSummon;
}

export interface NormalAttackPowerIssue {
  code:
    | "unverified-normal-attack-up"
    | "unverified-ex-attack-up"
    | "unverified-summon-aura"
    | "support-summon-aura-unresolved";
  message: string;
}

export interface ElementalSummonAuraContribution {
  stackingGroup?: string;
  sourceSummonSlot: number;
  sourceSummonId: string;
  sourceSummonName?: string;
  sourcePosition: "main" | "sub" | "support";
  auraName: string;
  elementCode?: string;
  amountPercent: number;
  verificationStatus: "検証済み" | "下書き";
}

export interface CharacterAttackSummonAuraContribution {
  /** Already counted in the additive normal attack frame. */
  normalAttackFrame?: boolean;
  sourceSummonSlot: number;
  sourceSummonId: string;
  sourceSummonName?: string;
  sourcePosition: "main" | "sub";
  auraName: string;
  elementCode: string;
  amountPercent: number;
  verificationStatus: "検証済み" | "下書き";
}

export interface NormalAttackPowerResult {
  schemaVersion: 1;
  /** This stage only applies the normal weapon-skill frame; it is not final damage. */
  stage: "normal-weapon-skill-frame";
  baseAttack: number;
  magnaAttackContributions: EffectiveWeaponSkillEffect[];
  totalEffectiveMagnaAttackPercent: number;
  magnaSkillAdjustedAttack: number;
  evilAttackContributions: EffectiveWeaponSkillEffect[];
  totalEffectiveEvilAttackPercent: number;
  evilSkillAdjustedAttack: number;
  weaponElementalAttackContributions: EffectiveWeaponSkillEffect[];
  totalWeaponElementalAttackPercent: number;
  contributions: EffectiveWeaponSkillEffect[];
  totalEffectiveNormalAttackPercent: number;
  normalAttackSkillMultiplier: number;
  normalSkillAdjustedAttack: number;
  exAttackContributions: EffectiveWeaponSkillEffect[];
  regularExAttackContributions: EffectiveWeaponSkillEffect[];
  specialExAttackContributions: EffectiveWeaponSkillEffect[];
  specialExAttackRawPercent: number;
  specialExAttackPercent: number;
  totalEffectiveExAttackPercent: number;
  weaponMultiplierPenalty?: { percent: number; contributions: EffectiveWeaponSkillEffect[] };
  exAttackSkillMultiplier: number;
  exSkillAdjustedAttack: number;
  characterAttackSummonAuraContributions: CharacterAttackSummonAuraContribution[];
  totalCharacterAttackSummonAuraPercent: number;
  characterAttackSummonAuraMultiplier: number;
  characterAttackSummonAuraAdjustedAttack: number;
  elementalSummonAuraContributions: ElementalSummonAuraContribution[];
  totalElementalSummonAuraPercent: number;
  summonAuraMultiplier: number;
  summonAuraAdjustedAttack: number;
  issues: NormalAttackPowerIssue[];
}

function roundCalculation(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

/** Applies all matching normal-attack-up effects as one additive weapon-skill frame. */
export function calculateNormalAttackPower(
  deck: DeckSnapshot,
  options: NormalAttackPowerOptions = {},
): NormalAttackPowerResult {
  const baseAttack = deck.protagonist.attack;
  if (baseAttack === undefined || !Number.isFinite(baseAttack) || baseAttack < 0) {
    throw new Error("deck protagonist attack must be a finite non-negative number");
  }
  const elementCode = options.elementCode ?? deck.protagonist.elementCode;
  const applies = (effect: EffectiveWeaponSkillEffect) => matchesWeaponSkillTarget(deck, effect, elementCode);
  const contributions = (deck.effectiveWeaponSkillEffects ?? []).filter(
    (effect) =>
      effect.kind === "normal-attack-up" &&
      (effect.activeThroughTurn === undefined || (options.turn ?? 1) <= effect.activeThroughTurn) &&
      applies(effect),
  );
  const attackAuras = deck.summons.flatMap((summon) => {
    if (summon.aura === undefined) return [];
    const aura = summon.aura;
    return aura.effects.flatMap((effect): CharacterAttackSummonAuraContribution[] => {
      if (effect.kind !== "character-attack-up") return [];
      const appliesFromPosition = summon.position === "main"
        ? effect.activation !== "sub-only"
        : effect.activation === "sub-only";
      if (
        !appliesFromPosition ||
        (elementCode !== undefined && effect.elementCode !== "0" && effect.elementCode !== elementCode)
      ) return [];
      return [{
        normalAttackFrame: magnaSummons.has(summon.masterId),
        sourceSummonSlot: summon.slot,
        sourceSummonId: summon.masterId,
        sourceSummonName: summon.name,
        sourcePosition: summon.position === "main" ? "main" : "sub",
        auraName: aura.name,
        elementCode: effect.elementCode,
        amountPercent: effect.amountPercent,
        verificationStatus: aura.verificationStatus,
      }];
    });
  });
  // Repeated copies in grid and sub-aura slots grant the same Magna bonus once.
  const magna = attackAuras.filter(aura => aura.normalAttackFrame);
  const strongest = magna.reduce<CharacterAttackSummonAuraContribution | undefined>(
    (best, aura) => !best || aura.amountPercent > best.amountPercent ? aura : best, undefined,
  );
  const characterAttackSummonAuraContributions = attackAuras.filter(
    aura => !aura.normalAttackFrame || aura === strongest,
  );
  const normalAuraPercent = strongest?.amountPercent ?? 0;
  const totalCharacterAttackSummonAuraPercent = roundCalculation(
    characterAttackSummonAuraContributions.reduce((sum, aura) => sum + aura.amountPercent, 0),
  );
  const totalEffectiveNormalAttackPercent = roundCalculation(
    contributions.reduce((sum, effect) => sum + effect.effectiveAmountPercent, normalAuraPercent),
  );
  const normalAttackSkillMultiplier = roundCalculation(1 + totalEffectiveNormalAttackPercent / 100);
  const normalSkillAdjustedAttack = roundCalculation(baseAttack * normalAttackSkillMultiplier);
  const matching = (kind: string) => (deck.effectiveWeaponSkillEffects ?? []).filter(effect => effect.kind === kind && applies(effect));
  const magnaAttackContributions = matching("magna-attack-up");
  const totalEffectiveMagnaAttackPercent = roundCalculation(magnaAttackContributions.reduce((sum, effect) => sum + effect.effectiveAmountPercent, 0));
  const magnaSkillAdjustedAttack = roundCalculation(normalSkillAdjustedAttack * (1 + totalEffectiveMagnaAttackPercent / 100));
  const evilAttackContributions = matching("evil-attack-up");
  const totalEffectiveEvilAttackPercent = roundCalculation(evilAttackContributions.reduce((sum, effect) => sum + effect.effectiveAmountPercent, 0));
  const evilSkillAdjustedAttack = roundCalculation(magnaSkillAdjustedAttack * (1 + totalEffectiveEvilAttackPercent / 100));
  const weaponElementalAttackContributions = matching("weapon-elemental-attack-up")
    .map(effect => weaponEffectAtTurn(effect, options.turn));
  let progression = 0, otherElemental = 0;
  for (const effect of weaponElementalAttackContributions) {
    if (effect.turnGrowthCapPercent !== undefined) progression += effect.effectiveAmountPercent;
    else otherElemental += effect.effectiveAmountPercent;
  }
  const totalWeaponElementalAttackPercent = roundCalculation(Math.min(40, otherElemental) + Math.min(75, progression));
  const regularExAttackContributions = (deck.effectiveWeaponSkillEffects ?? []).filter(
    (effect) =>
      effect.kind === "ex-attack-up" && applies(effect),
  ).map(effect => weaponEffectAtTurn(effect, options.turn));
  const specialExAttackContributions = (deck.effectiveWeaponSkillEffects ?? []).filter(
    (effect) =>
      effect.kind === "special-ex-attack-up" &&
      (elementCode === undefined || effect.elementCode === undefined || effect.elementCode === elementCode),
  );
  const exAttackContributions = [...regularExAttackContributions, ...specialExAttackContributions];
  const regularExAttackPercent = roundCalculation(
    regularExAttackContributions.reduce((sum, effect) => sum + effect.effectiveAmountPercent, 0),
  );
  const specialExAttackRawPercent = roundCalculation(
    specialExAttackContributions.reduce((sum, effect) => sum + effect.effectiveAmountPercent, 0),
  );
  const specialExAttackPercent = Math.min(80, specialExAttackRawPercent);
  const totalEffectiveExAttackPercent = roundCalculation(
    regularExAttackPercent + specialExAttackPercent,
  );
  const exAttackSkillMultiplier = roundCalculation(1 + totalEffectiveExAttackPercent / 100);
  const exSkillAdjustedAttack = roundCalculation(evilSkillAdjustedAttack * exAttackSkillMultiplier);
  const deductions = matching("weapon-multiplier-down");
  const penalty = deductions.reduce((sum, e) => sum + e.effectiveAmountPercent, 0);
  const characterAttackSummonAuraMultiplier = roundCalculation(
    1 + (totalCharacterAttackSummonAuraPercent - normalAuraPercent) / 100,
  );
  const characterAttackSummonAuraAdjustedAttack = roundCalculation(
    (exSkillAdjustedAttack - baseAttack * penalty / 100) * characterAttackSummonAuraMultiplier,
  );
  let elementalSummonAuraContributions = deck.summons.flatMap((summon) => {
    if (summon.aura === undefined) return [];
    const aura = summon.aura;
    return aura.effects.flatMap((effect): ElementalSummonAuraContribution[] => {
      if (effect.kind !== "elemental-attack-up") return [];
      const appliesFromPosition = summon.position === "main"
        ? effect.activation !== "sub-only"
        : effect.activation === "sub-only";
      if (
        !appliesFromPosition ||
        (effect.requiredPartyCharacterIds !== undefined && !effect.requiredPartyCharacterIds.some((id) => deck.characters.some((character) => character.masterId === id))) ||
        (elementCode !== undefined && effect.elementCode !== "0" && effect.elementCode !== elementCode)
      ) {
        return [];
      }
      return [
        {
          sourceSummonSlot: summon.slot,
          stackingGroup: effect.stackingGroup,
          sourceSummonId: summon.masterId,
          sourceSummonName: summon.name,
          sourcePosition: summon.position === "main" ? "main" : "sub",
          auraName: aura.name,
          elementCode: effect.elementCode,
          amountPercent: effect.amountPercent,
          verificationStatus: aura.verificationStatus,
        },
      ];
    });
  });
  const supportSummon = options.supportSummon;
  if (supportSummon !== undefined) {
    elementalSummonAuraContributions.push(
      ...supportSummon.aura.effects.flatMap((effect): ElementalSummonAuraContribution[] => {
        if (
          effect.kind !== "elemental-attack-up" ||
          effect.activation !== "always" ||
          (effect.requiredPartyCharacterIds !== undefined && !effect.requiredPartyCharacterIds.some((id) => deck.characters.some((character) => character.masterId === id))) ||
          (elementCode !== undefined && effect.elementCode !== "0" && effect.elementCode !== elementCode)
        ) {
          return [];
        }
        return [
          {
            sourceSummonSlot: 0,
            stackingGroup: effect.stackingGroup,
            sourceSummonId: supportSummon.masterId,
            sourceSummonName: supportSummon.name,
            sourcePosition: "support",
            auraName: supportSummon.aura.name,
            elementCode: effect.elementCode,
            amountPercent: effect.amountPercent,
            verificationStatus: supportSummon.aura.verificationStatus,
          },
        ];
      }),
    );
  }
  const groupedAuras = new Map<string, ElementalSummonAuraContribution>();
  elementalSummonAuraContributions = elementalSummonAuraContributions.filter((aura) => {
    if (aura.stackingGroup === undefined) return true;
    const key = `${aura.elementCode}:${aura.stackingGroup}`;
    if ((groupedAuras.get(key)?.amountPercent ?? -Infinity) < aura.amountPercent) groupedAuras.set(key, aura);
    return false;
  });
  elementalSummonAuraContributions.push(...groupedAuras.values());
  const totalElementalSummonAuraPercent = roundCalculation(
    elementalSummonAuraContributions.reduce((sum, aura) => sum + aura.amountPercent, 0),
  );
  const summonAuraMultiplier = roundCalculation(1 + (totalElementalSummonAuraPercent + totalWeaponElementalAttackPercent) / 100);
  const summonAuraAdjustedAttack = roundCalculation(characterAttackSummonAuraAdjustedAttack * summonAuraMultiplier);
  const issues: NormalAttackPowerIssue[] = [];
  if ([...contributions, ...magnaAttackContributions, ...evilAttackContributions, ...weaponElementalAttackContributions].some((effect) => effect.verificationStatus !== "検証済み")) {
    issues.push({
      code: "unverified-normal-attack-up",
      message: "Normal attack-up calculation contains draft skill data.",
    });
  }
  if (exAttackContributions.some((effect) => effect.verificationStatus !== "検証済み")) {
    issues.push({
      code: "unverified-ex-attack-up",
      message: "EX attack-up calculation contains draft skill data.",
    });
  }
  if (elementalSummonAuraContributions.some((aura) => aura.verificationStatus !== "検証済み")) {
    issues.push({
      code: "unverified-summon-aura",
      message: "Elemental attack calculation contains draft summon aura data.",
    });
  }
  if (characterAttackSummonAuraContributions.some((aura) => aura.verificationStatus !== "検証済み")) {
    issues.push({
      code: "unverified-summon-aura",
      message: "Character attack calculation contains draft summon aura data.",
    });
  }
  return {
    schemaVersion: 1,
    stage: "normal-weapon-skill-frame",
    baseAttack,
    magnaAttackContributions, totalEffectiveMagnaAttackPercent, magnaSkillAdjustedAttack,
    evilAttackContributions, totalEffectiveEvilAttackPercent, evilSkillAdjustedAttack,
    weaponElementalAttackContributions, totalWeaponElementalAttackPercent,
    contributions,
    totalEffectiveNormalAttackPercent,
    normalAttackSkillMultiplier,
    normalSkillAdjustedAttack,
    exAttackContributions,
    regularExAttackContributions,
    specialExAttackContributions,
    specialExAttackRawPercent,
    specialExAttackPercent,
    totalEffectiveExAttackPercent,
    ...(penalty ? { weaponMultiplierPenalty: { percent: penalty, contributions: deductions } } : {}),
    exAttackSkillMultiplier,
    exSkillAdjustedAttack,
    characterAttackSummonAuraContributions,
    totalCharacterAttackSummonAuraPercent,
    characterAttackSummonAuraMultiplier,
    characterAttackSummonAuraAdjustedAttack,
    elementalSummonAuraContributions,
    totalElementalSummonAuraPercent,
    summonAuraMultiplier,
    summonAuraAdjustedAttack,
    issues,
  };
}

/** Resolves the battle's support summon before calculating the attack stages. */
export function calculateBattleNormalAttackPower(
  deck: DeckSnapshot,
  battle: BattleSnapshot,
  options: Omit<NormalAttackPowerOptions, "supportSummon" | "turn"> = {},
): NormalAttackPowerResult {
  const supportSummon = resolveBattleSupportSummon(battle);
  const result = calculateNormalAttackPower(deck, { ...options, supportSummon, turn: battle.turn });
  if (battle.supportSummon !== undefined && supportSummon === undefined) {
    result.issues.push({
      code: "support-summon-aura-unresolved",
      message: `Support summon ${battle.supportSummon.masterId ?? "unknown"} is not registered in the incremental catalog.`,
    });
  }
  return result;
}
