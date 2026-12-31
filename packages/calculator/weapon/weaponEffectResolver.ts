import type {
  AppliedWeaponSkillModifier,
  DeckSnapshot,
  DeckSummon,
  DeckWeapon,
  EffectiveWeaponSkillEffect,
  SummonAuraEffectDefinition,
  ResolvedSupportSummon,
  WeaponSkillEffectDefinition,
} from "../types/index.js";
import { matchesWeaponSkillActor } from "./weaponSkillTarget.js";
import type { CharacterSkillBoost } from "../character/characterSkillBoosts.js";
import { resolveWeaponAwakenings, type WeaponAwakeningIssueCode } from "./weaponAwakening.js";

export type WeaponEffectResolutionIssueCode =
  | WeaponAwakeningIssueCode
  | "weapon-skill-level-unresolved"
  | "exorcism-level-assumed"
  | "multiple-weapon-skill-boosts-assumed-additive";

export interface WeaponEffectResolutionIssue {
  code: WeaponEffectResolutionIssueCode;
  path: string;
  message: string;
}

export interface WeaponEffectResolution {
  activeWeaponSkillTypes?: DeckSnapshot["activeWeaponSkillTypes"];
  effects: EffectiveWeaponSkillEffect[];
  issues: WeaponEffectResolutionIssue[];
}

interface EffectSource {
  weaponIndex: number;
  weapon: DeckWeapon;
  skill: DeckWeapon["skills"][number];
  effect: WeaponSkillEffectDefinition;
}

interface SummonBoostSource {
  summonId: string;
  summonName?: string;
  summonSlot: number;
  position: "main" | "sub" | "support";
  auraName: string;
  verificationStatus: "検証済み" | "下書き";
  effect: Extract<SummonAuraEffectDefinition, { kind: "normal-skill-boost" }>;
}

function roundPercentage(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function observedRate(source: EffectSource) {
  if (!source.effect.requiresMultiattackObservation) return undefined;
  const value = source.weapon.multiattackObservation;
  if (!value || value.skillId !== source.skill.id || value.skillLevel !== source.weapon.skillLevel) return undefined;
  return source.effect.kind === "double-attack-rate-up" ? value.doubleAttackRatePercent : value.tripleAttackRatePercent;
}

function observedEvent(source: EffectSource) {
  const value = source.weapon.skillObservation;
  if (source.effect.kind === "weapon-event" && value && value.skillId === source.skill.id && value.skillLevel === source.weapon.skillLevel)
    return value;
}

function effectAppliesAtConfiguredLevel(source: EffectSource): boolean {
  return source.effect.skillLevel === undefined || source.weapon.skillLevel === source.effect.skillLevel;
}

function effectMeetsActivationCondition(source: EffectSource, weapons: DeckWeapon[]): boolean {
  if (source.effect.mainWeaponOnly && source.weapon.position !== "main") return false;
  const condition = source.effect.activationCondition;
  if (condition === undefined) return true;
  // Valuables counts itself. Test the threshold only after resolving the other skill gates.
  if (condition.kind === "minimum-active-skill-types") return true;
  // Boost ranges are checked after boost sources have been resolved.
  if (condition.kind === "skill-boost-range") {
    if (!condition.requiresTranscendence) return true;
    // Stage 1 raises the level limit to 210. Lv200 alone cannot establish transcendence.
    const { level, uncapLevel } = source.weapon;
    return uncapLevel === undefined ? (level ?? 0) > 200 : uncapLevel >= 6 && (level ?? 200) >= 200;
  }
  if (condition.kind === "maximum-weapon-level") {
    return source.weapon.level !== undefined && source.weapon.level <= condition.level;
  }
  if (condition.kind === "minimum-weapon-level") {
    if (condition.allowMainWeapon && source.weapon.position === "main") return true;
    if (condition.weaponIds && !condition.weaponIds.includes(source.weapon.masterId)) return true;
    if (condition.minimumUncapLevel !== undefined && source.weapon.uncapLevel !== undefined &&
        source.weapon.uncapLevel < condition.minimumUncapLevel) return false;
    const level = condition.levelByWeaponId?.[source.weapon.masterId] ?? condition.level;
    return source.weapon.level !== undefined && source.weapon.level >= level;
  }
  if (condition.kind === "minimum-same-weapon-kind-count") {
    const weaponKindCode = source.weapon.weaponKindCode;
    if (weaponKindCode === undefined) return false;
    return weapons.filter((weapon) => weapon.weaponKindCode === weaponKindCode).length >= condition.count;
  }
  return false;
}

function gridScaleMultiplier(source: EffectSource, weapons: DeckWeapon[]): number {
  if (source.effect.gridScaling === undefined) return 1;
  if (source.effect.gridScaling.kind === "skill-name-prefix-weapon-count") {
    const prefix = source.effect.gridScaling.prefix;
    return weapons.filter(weapon => weapon.skills.some(skill => skill.name?.startsWith(prefix))).length;
  }
  if (source.effect.gridScaling.kind === "same-weapon-kind-count") {
    const weaponKindCode = source.weapon.weaponKindCode;
    if (weaponKindCode === undefined) return 0;
    const count = weapons.filter((weapon) => weapon.weaponKindCode === weaponKindCode).length;
    return Math.min(count, source.effect.gridScaling.maximumCount ?? count);
  }
  return 1;
}

function matchesBoost(target: EffectSource, boost: EffectSource): boolean {
  if (boost.effect.kind !== "normal-skill-boost") return false;
  if (["normal-skill-boost", "weapon-hp-down", "battle-start-hp-damage"].includes(target.effect.kind)) return false;
  if (target.effect.boostGroup !== boost.effect.boostGroup) return false;
  if (
    boost.effect.elementCode !== undefined &&
    target.effect.elementCode !== undefined &&
    boost.effect.elementCode !== target.effect.elementCode
  ) {
    return false;
  }
  const prefixes = boost.effect.targetSkillNamePrefixes ?? [];
  return prefixes.some((prefix) => target.skill.name?.startsWith(prefix));
}

function matchesSummonBoost(target: EffectSource, boost: SummonBoostSource): boolean {
  if (
    ["normal-skill-boost", "weapon-hp-down", "battle-start-hp-damage"].includes(target.effect.kind) ||
    target.effect.boostGroup !== (boost.effect.boostGroup ?? "normal")
  ) return false;
  if (
    target.effect.elementCode !== undefined &&
    target.effect.elementCode !== boost.effect.elementCode
  ) {
    return false;
  }
  return boost.effect.targetSkillNamePrefixes.some((prefix) => target.skill.name?.startsWith(prefix));
}

function subAuraIdentity(boost: SummonBoostSource): string {
  return [
    boost.effect.elementCode,
    boost.effect.boostGroup ?? "normal",
    [...boost.effect.targetSkillNamePrefixes].sort().join("\u0000"),
  ].join("\u0001");
}

/** Same-effect sub auras do not stack; keep the strongest source and retain first position on ties. */
function selectStrongestSubAuraBoosts(boosts: SummonBoostSource[]): SummonBoostSource[] {
  const strongestByIdentity = new Map<string, SummonBoostSource>();
  for (const boost of boosts) {
    if (boost.effect.activation !== "sub-only") continue;
    const identity = subAuraIdentity(boost);
    const current = strongestByIdentity.get(identity);
    if (current === undefined || boost.effect.amountPercent > current.effect.amountPercent) {
      strongestByIdentity.set(identity, boost);
    }
  }
  return boosts.filter(
    (boost) =>
      boost.effect.activation !== "sub-only" || strongestByIdentity.get(subAuraIdentity(boost)) === boost,
  );
}

/** Approximate the in-game Boosts list. A compound skill is one entry; equal descriptions share it. */
function activeTypes(weapons: DeckWeapon[], effects: EffectiveWeaponSkillEffect[],
  actor: DeckSnapshot["protagonist"] | undefined, observedCount?: number) {
  const descriptions = new Map<string, string>();
  for (const weapon of weapons) {
    for (const skill of weapon.skills) {
      if (skill.id && skill.description) descriptions.set(skill.id, skill.description.normalize("NFKC").replace(/\s+/g, ""));
    }
  }
  const element = actor?.elementCode ?? effects.find(e => e.activationCondition?.kind === "minimum-active-skill-types")?.elementCode;
  const representatives = new Map<string, string>();
  for (const effect of effects) {
    if (effect.elementCode && effect.elementCode !== "0" && effect.elementCode !== element) continue;
    if (!matchesWeaponSkillActor(actor, effect)) continue;
    const key = descriptions.get(effect.sourceSkillId) ?? effect.sourceSkillId;
    if (!representatives.has(key)) representatives.set(key, effect.sourceSkillId);
  }
  return { count: observedCount ?? representatives.size, estimated: observedCount === undefined,
    representativeSkillIds: [...representatives.values()] };
}

/** Resolves catalogued base effects and records every modifier used to boost them. */
export function resolveEffectiveWeaponSkillEffects(
  weapons: DeckWeapon[],
  summons: DeckSummon[] = [],
  supportSummon?: ResolvedSupportSummon,
  characterSkillBoosts: CharacterSkillBoost[] = [],
  battleAt?: string,
  actor?: DeckSnapshot["protagonist"],
  observedTypeCount?: number,
  lanterns: DeckSnapshot["characters"] = [],
): WeaponEffectResolution {
  const issues: WeaponEffectResolutionIssue[] = [];
  const reportedLevelIssues = new Set<string>();
  const sources: EffectSource[] = weapons.flatMap((weapon, weaponIndex) =>
    weapon.skills.flatMap((skill) =>
      (skill.effects ?? []).map((effect) => ({ weaponIndex, weapon, skill, effect })),
    ),
  );
  const summonBoosts: SummonBoostSource[] = summons.flatMap((summon) => {
    if (summon.aura === undefined) return [];
    const aura = summon.aura;
    return aura.effects.flatMap((effect): SummonBoostSource[] =>
      effect.kind === "normal-skill-boost" &&
      ((summon.position === "main" && effect.activation !== "sub-only") ||
        (summon.position !== "main" && effect.activation === "sub-only"))
        ? [{
            summonId: summon.masterId,
            summonName: summon.name,
            summonSlot: summon.slot,
            position: summon.position === "main" ? "main" : "sub",
            auraName: aura.name,
            verificationStatus: aura.verificationStatus,
            effect,
          }]
        : [],
    );
  });
  if (supportSummon !== undefined) {
    summonBoosts.push(
      ...supportSummon.aura.effects.flatMap((effect): SummonBoostSource[] =>
        effect.kind === "normal-skill-boost" && effect.activation === "always"
          ? [{
              summonId: supportSummon.masterId,
              summonName: supportSummon.name,
              summonSlot: 0,
              position: "support",
              auraName: supportSummon.aura.name,
              verificationStatus: supportSummon.aura.verificationStatus,
              effect,
            }]
          : [],
      ),
    );
  }
  // Each matching weapon contributes once, even when Majesty generates both ATK and HP.
  for (const boost of summonBoosts) {
    if (boost.effect.boostGroup !== "evil") continue;
    const { elementCode, amountPercent, targetSkillNamePrefixes } = boost.effect;
    const levels = weapons.reduce((sum, weapon) => {
      // Verboten weapons count even when their individual skill IDs are not catalogued.
      if (weapon.elementCode !== elementCode || (weapon.seriesId !== "45" && !weapon.skills.some(skill =>
        targetSkillNamePrefixes.some(prefix => skill.name?.startsWith(prefix))))) return sum;
      if (weapon.exorcisionLevel === undefined && !issues.some(i => i.code === "exorcism-level-assumed")) {
        issues.push({ code: "exorcism-level-assumed", path: "weapons",
          message: "退魔Lv未指定の禁禍武器はLv1として加護を計算しました。" });
      }
      return sum + (weapon.exorcisionLevel ?? 1);
    }, 0);
    boost.effect = { ...boost.effect, amountPercent: amountPercent * (1 + Math.min(20, levels) / 40) };
  }
  const activeSources = sources.filter(source => effectMeetsActivationCondition(source, weapons));
  const jst = new Date((battleAt ? Date.parse(battleAt) : Date.now()) + 9 * 3600_000);
  const fridayAfternoon = jst.getUTCDay() === 5 && jst.getUTCHours() >= 15;
  const applicableSources = activeSources.filter((source) => {
    // Select before resolving SLv: an unknown earlier shield must not promote a later one.
    if (source.effect.kind === "battle-start-shield" && activeSources.some(other =>
      other.effect.kind === "battle-start-shield" && other.effect.elementCode === source.effect.elementCode
      && other.weapon.slot < source.weapon.slot)) return false;
    if (source.effect.requiresMultiattackObservation) return observedRate(source) !== undefined;
    if (source.effect.requiresHpObservation) {
      const observation = source.weapon.chargeDamageObservation;
      return observation !== undefined && observation.skillId === source.skill.id && observation.skillLevel === source.weapon.skillLevel;
    }
    if (source.effect.fridayAfternoonOnly && !fridayAfternoon) return false;
    if (observedEvent(source) || effectAppliesAtConfiguredLevel(source)) return true;
    const hasApplicableAlternative = activeSources.some(
      (candidate) =>
        candidate.weaponIndex === source.weaponIndex &&
        candidate.skill === source.skill &&
        candidate.effect.kind === source.effect.kind &&
        effectAppliesAtConfiguredLevel(candidate),
    );
    if (hasApplicableAlternative) return false;
    const issueKey = `${source.weaponIndex}:${source.skill.id}`;
    if (!reportedLevelIssues.has(issueKey)) {
      reportedLevelIssues.add(issueKey);
      issues.push({
        code: "weapon-skill-level-unresolved",
        path: `weapons.${source.weaponIndex}.skillLevel`,
        message: `Skill ${source.skill.id ?? "unknown"} has data for SLv${source.effect.skillLevel}, but the configured level is ${source.weapon.skillLevel ?? "missing"}.`,
      });
    }
    return false;
  });
  // Weapon boost limits apply before adding summon and character boosts.
  const weaponBoostUsed = new Map<string, number>();
  const boosts = applicableSources.filter((source) => source.effect.kind === "normal-skill-boost");
  const cappedBoosts = new Map<EffectSource, number>();
  for (const source of boosts) {
    const limit = source.effect.stackingCapPercent;
    const key = source.skill.id;
    if (limit === undefined || key === undefined) continue;
    const used = weaponBoostUsed.get(key) ?? 0;
    const amountPercent = Math.min(source.effect.amountPercent ?? 0, Math.max(0, limit - used));
    weaponBoostUsed.set(key, used + amountPercent);
    cappedBoosts.set(source, amountPercent);
  }
  const amountAfterBoostCap = (source: EffectSource) => cappedBoosts.get(source) ?? source.effect.amountPercent ?? 0;

  const effects = applicableSources.filter((source) => {
    const condition = source.effect.activationCondition;
    if (condition?.kind !== "skill-boost-range") return true;
    // Each family must reach the threshold on its own. Do not pool enhancement groups.
    const percentages = condition.targetSkillNamePrefixes.flatMap((prefix) =>
      (condition.boostGroup === "any" ? ["normal", "magna", "evil"] as const : [condition.boostGroup]).map((group) => {
      const target: EffectSource = { ...source, skill: { ...source.skill, name: prefix },
        effect: { kind: "normal-attack-up", boostGroup: group, elementCode: source.effect.elementCode } };
      const percent = boosts.filter((boost) => matchesBoost(target, boost))
        .reduce((sum, boost) => sum + amountAfterBoostCap(boost), 0)
        + selectStrongestSubAuraBoosts(summonBoosts.filter((boost) => matchesSummonBoost(target, boost)))
          .reduce((sum, boost) => sum + boost.effect.amountPercent, 0)
        + characterSkillBoosts.filter((boost) => boost.boostGroup === group
          && boost.elementCode === source.effect.elementCode && boost.prefixes.includes(prefix))
          .reduce((sum, boost) => sum + boost.amountPercent, 0);
      return lanternBoost(percent, group, source.effect.elementCode, lanterns).percent;
    }));
    const strongest = Math.max(0, ...percentages);
    return strongest >= (condition.minimumPercent ?? 0) && strongest <= (condition.maximumPercent ?? Infinity);
  }).map((source): EffectiveWeaponSkillEffect => {
    const matchingBoosts = boosts.filter((boost) => matchesBoost(source, boost));
    const matchingSummonBoosts = selectStrongestSubAuraBoosts(
      summonBoosts.filter((boost) => matchesSummonBoost(source, boost)),
    );
    const matchingCharacterBoosts = characterSkillBoosts.filter((boost) =>
      !["normal-skill-boost", "weapon-hp-down", "battle-start-hp-damage"].includes(source.effect.kind) &&
      source.effect.boostGroup === boost.boostGroup &&
      (source.effect.elementCode === undefined || source.effect.elementCode === boost.elementCode) &&
      boost.prefixes.some((prefix) => source.skill.name?.startsWith(prefix)),
    );
    if (matchingBoosts.length > 1 && !matchingBoosts.every(boost =>
      cappedBoosts.has(boost) && boost.skill.id === matchingBoosts[0].skill.id)) {
      issues.push({
        code: "multiple-weapon-skill-boosts-assumed-additive",
        path: `weapons.${source.weaponIndex}.skills`,
        message: `Multiple normal-skill boosts match skill ${source.skill.id ?? "unknown"}; their percentages are provisionally added.`,
      });
    }
    const appliedModifiers: AppliedWeaponSkillModifier[] = [
      ...matchingCharacterBoosts.map((boost): AppliedWeaponSkillModifier => ({
        kind: "normal-skill-boost",
        sourceType: "character-passive",
        sourceCharacterSlot: boost.characterSlot,
        sourceCharacterId: boost.characterId,
        sourceCharacterName: boost.characterName,
        sourcePassiveName: boost.passiveName,
        amountPercent: boost.amountPercent,
        verificationStatus: boost.verificationStatus,
        source: boost.source,
      })),
      ...matchingBoosts.map(
        (boost): AppliedWeaponSkillModifier => ({
          kind: "normal-skill-boost",
          sourceType: "weapon-skill",
          sourceWeaponSlot: boost.weapon.slot,
          sourceSkillId: boost.skill.id ?? "unknown",
          sourceSkillName: boost.skill.name ?? "unknown",
          amountPercent: amountAfterBoostCap(boost),
          verificationStatus: boost.effect.verificationStatus ?? boost.skill.verificationStatus ?? "下書き",
        }),
      ),
      ...matchingSummonBoosts.map(
        (boost): AppliedWeaponSkillModifier => ({
          kind: "normal-skill-boost",
          sourceType: "summon-aura",
          sourceSummonSlot: boost.summonSlot,
          sourcePosition: boost.position,
          sourceSummonId: boost.summonId,
          sourceSummonName: boost.summonName,
          sourceAuraName: boost.auraName,
          amountPercent: boost.effect.amountPercent ?? 0,
          verificationStatus: boost.verificationStatus,
        }),
      ),
    ];
    const before = appliedModifiers.reduce((sum, modifier) => sum + modifier.amountPercent, 0);
    const { percent: boostPercent, wearer } = lanternBoost(before, source.effect.boostGroup, source.effect.elementCode, lanterns);
    if (wearer && boostPercent !== before) appliedModifiers.push({
      kind: "normal-skill-boost", sourceType: "character-passive", sourceCharacterSlot: wearer.slot,
      sourceCharacterId: wearer.masterId, sourceCharacterName: wearer.name ?? wearer.masterId, sourcePassiveName: "幻麗の明鉱",
      amountPercent: boostPercent - before, verificationStatus: "下書き", source: "https://gbf.wiki/Fantosmik_Lanterne",
    });
    const observation = source.effect.requiresHpObservation ? source.weapon.chargeDamageObservation : undefined;
    const eventValue = observedEvent(source);
    const observedPercent = observation?.amountPercent ?? eventValue?.amountPercent ?? observedRate(source);
    const baseAmountPercent = observedPercent ?? source.effect.amountPercent ?? 0;
    const baseAmountFlat = source.effect.amountFlat;
    const scaleMultiplier = gridScaleMultiplier(source, weapons);

    return {
      sourceWeaponSlot: source.weapon.slot,
      sourceWeaponId: source.weapon.masterId,
      sourceSkillId: source.skill.id ?? "unknown",
      sourceSkillName: source.skill.name ?? "unknown",
      kind: source.effect.kind,
      ...(source.effect.combatCondition ? { combatCondition: source.effect.combatCondition } : {}),
      ...(source.effect.target ? { target: source.effect.target } : {}),
      ...(source.effect.protagonistOnly ? { protagonistOnly: true } : {}),
      ...(source.effect.pendulumCondition ? { pendulumCondition: source.effect.pendulumCondition } : {}),
      ...(source.effect.pursuitCondition ? { pursuitCondition: source.effect.pursuitCondition } : {}),
      ...(source.effect.amountPercentAtZeroHp === undefined ? {} : { amountPercentAtZeroHp: source.effect.amountPercentAtZeroHp }),
      ...(source.effect.turnGrowthCapPercent === undefined ? {} : {
        turnGrowthCapPercent: roundPercentage(source.effect.turnGrowthCapPercent * (1 + boostPercent / 100)),
      }),
      ...(source.effect.activeThroughTurn !== undefined ? { activeThroughTurn: source.effect.activeThroughTurn } : {}),
      ...(source.effect.exclusiveGroup ? { exclusiveGroup: source.effect.exclusiveGroup } : {}),
      elementCode: source.effect.elementCode,
      ...(source.effect.hitNumber !== undefined ? { hitNumber: source.effect.hitNumber } : {}),
      ...(source.effect.targetElementCode !== undefined ? { targetElementCode: source.effect.targetElementCode } : {}),
      ...(source.effect.incomingElementCode !== undefined ? { incomingElementCode: source.effect.incomingElementCode } : {}),
      baseAmountPercent,
      ...(observation ? { observedHpPercent: observation.hpPercent } : {}),
      effectiveAmountPercent: roundPercentage((observedPercent ?? amountAfterBoostCap(source)) * scaleMultiplier * (1 + boostPercent / 100)),
      ...(source.effect.stackingCapPercent === undefined ? {} : { stackingCapPercent: source.effect.stackingCapPercent }),
      ...(baseAmountFlat === undefined
        ? {}
        : {
            baseAmountFlat,
            ...(source.effect.amountFlatAtZeroHp === undefined ? {} : { amountFlatAtZeroHp: source.effect.amountFlatAtZeroHp }),
            effectiveAmountFlat: roundPercentage(baseAmountFlat * scaleMultiplier * (1 + boostPercent / 100)),
          }),
      hpDependentCurve: source.effect.hpDependentCurve,
      activationCondition: source.effect.activationCondition,
      gridScaling: source.effect.gridScaling,
      ...(source.effect.gridScaling === undefined ? {} : { gridScaleMultiplier: scaleMultiplier }),
      skillLevel: observation?.skillLevel ?? eventValue?.skillLevel ?? source.effect.skillLevel,
      verificationStatus: source.effect.verificationStatus ?? source.skill.verificationStatus ?? "下書き",
      appliedModifiers,
    };
  });

  // Select per element before the attacker is known. Party-wide gamma keys share one group.
  const strongest = new Map<string, EffectiveWeaponSkillEffect>();
  const groupKey = (effect: EffectiveWeaponSkillEffect) => `${effect.kind}:${effect.elementCode ?? ""}:${effect.exclusiveGroup}`;
  for (const effect of effects) {
    if (!effect.exclusiveGroup) continue;
    const key = groupKey(effect);
    const current = strongest.get(key);
    if (!current || effect.effectiveAmountPercent > current.effectiveAmountPercent) strongest.set(key, effect);
  }
  const selected = effects.filter(effect => !effect.exclusiveGroup || strongest.get(groupKey(effect)) === effect);
  // Awakening and AX enhancements are not weapon skill types.
  const needsTypes = selected.some(e => e.activationCondition?.kind === "minimum-active-skill-types");
  const types = needsTypes ? activeTypes(weapons, selected, actor, observedTypeCount) : undefined;
  const active = types ? selected.filter(e => e.activationCondition?.kind !== "minimum-active-skill-types"
    || types.count >= e.activationCondition.count) : selected;
  const awakening = resolveWeaponAwakenings(weapons);
  // AX cap shares the weapon ability cap provisionally. Never boost it by aura or count it as a skill type.
  const effectsWithExtras = [...active, ...awakening.effects];
  for (const weapon of weapons) {
    if (!weapon.axAbilityCapPercent) continue;
    effectsWithExtras.push({
      sourceWeaponSlot: weapon.slot, sourceWeaponId: weapon.masterId,
      sourceSkillId: "1598", sourceSkillName: "EXスキル・アビリティダメージ上限",
      kind: "ability-damage-cap-up", baseAmountPercent: weapon.axAbilityCapPercent,
      effectiveAmountPercent: weapon.axAbilityCapPercent, verificationStatus: "下書き", appliedModifiers: [],
    });
  }
  return { ...(types ? { activeWeaponSkillTypes: types } : {}), effects: effectsWithExtras, issues: [...issues, ...awakening.issues] };
}

// Apply once after combining aura and skill enhancement, including threshold checks.
function lanternBoost(percent: number, group: string | undefined, element: string | undefined, lanterns: DeckSnapshot["characters"]) {
  const wearer = element && (group === "normal" || group === "magna")
    ? lanterns.find(c => c.elementCode === element) : undefined;
  return { wearer, percent: wearer ? Math.max(0, percent - 50) : percent };
}
