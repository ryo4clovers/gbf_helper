import { resolveBattleSupportSummon } from "../../summon/summonCatalog.js";
import type {
  BattleSnapshot,
  DeckSnapshot,
  EffectiveWeaponSkillEffect,
  ResolvedSupportSummon,
} from "../../types/index.js";

export interface NormalAttackPowerOptions {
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
  const contributions = (deck.effectiveWeaponSkillEffects ?? []).filter(
    (effect) =>
      effect.kind === "normal-attack-up" &&
      (elementCode === undefined || effect.elementCode === undefined || effect.elementCode === elementCode),
  );
  const totalEffectiveNormalAttackPercent = roundCalculation(
    contributions.reduce((sum, effect) => sum + effect.effectiveAmountPercent, 0),
  );
  const normalAttackSkillMultiplier = roundCalculation(1 + totalEffectiveNormalAttackPercent / 100);
  const normalSkillAdjustedAttack = roundCalculation(baseAttack * normalAttackSkillMultiplier);
  const matching = (kind: string) => (deck.effectiveWeaponSkillEffects ?? []).filter(effect => effect.kind === kind && (!elementCode || !effect.elementCode || effect.elementCode === elementCode));
  const magnaAttackContributions = matching("magna-attack-up");
  const totalEffectiveMagnaAttackPercent = roundCalculation(magnaAttackContributions.reduce((sum, effect) => sum + effect.effectiveAmountPercent, 0));
  const magnaSkillAdjustedAttack = roundCalculation(normalSkillAdjustedAttack * (1 + totalEffectiveMagnaAttackPercent / 100));
  const weaponElementalAttackContributions = matching("weapon-elemental-attack-up");
  const totalWeaponElementalAttackPercent = Math.min(40, weaponElementalAttackContributions.reduce((sum, effect) => sum + effect.effectiveAmountPercent, 0));
  const regularExAttackContributions = (deck.effectiveWeaponSkillEffects ?? []).filter(
    (effect) =>
      effect.kind === "ex-attack-up" &&
      (elementCode === undefined || effect.elementCode === undefined || effect.elementCode === elementCode),
  );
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
  const exSkillAdjustedAttack = roundCalculation(magnaSkillAdjustedAttack * exAttackSkillMultiplier);
  const characterAttackSummonAuraContributions = deck.summons.flatMap((summon) => {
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
  const totalCharacterAttackSummonAuraPercent = roundCalculation(
    characterAttackSummonAuraContributions.reduce((sum, aura) => sum + aura.amountPercent, 0),
  );
  const characterAttackSummonAuraMultiplier = roundCalculation(
    1 + totalCharacterAttackSummonAuraPercent / 100,
  );
  const characterAttackSummonAuraAdjustedAttack = roundCalculation(
    exSkillAdjustedAttack * characterAttackSummonAuraMultiplier,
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
  if ([...contributions, ...magnaAttackContributions, ...weaponElementalAttackContributions].some((effect) => effect.verificationStatus !== "検証済み")) {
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
  options: Omit<NormalAttackPowerOptions, "supportSummon"> = {},
): NormalAttackPowerResult {
  const supportSummon = resolveBattleSupportSummon(battle);
  const result = calculateNormalAttackPower(deck, { ...options, supportSummon });
  if (battle.supportSummon !== undefined && supportSummon === undefined) {
    result.issues.push({
      code: "support-summon-aura-unresolved",
      message: `Support summon ${battle.supportSummon.masterId ?? "unknown"} is not registered in the incremental catalog.`,
    });
  }
  return result;
}
