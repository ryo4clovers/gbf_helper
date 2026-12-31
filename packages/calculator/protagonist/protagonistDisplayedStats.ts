export interface ProtagonistDisplayedStatEquipment {
  attack: number;
  hp: number;
  weaponKindCode?: string;
}

export interface ProtagonistDisplayedStatsInput {
  rank: number;
  jobGrowthAttack: number;
  jobGrowthHp: number;
  attackLimitBonusLevel?: number;
  hpLimitBonusLevel?: number;
  hp2LimitBonusLevel?: number;
  partyHpLimitBonusLevel?: number;
  partyHpLimitBonus2Level?: number;
  partyHpLimitBonus3Level?: number;
  proficiency1AttackLimitBonusLevel?: number;
  proficiency2AttackLimitBonusLevel?: number;
  proficiency1AttackLimitBonus2Level?: number;
  proficiency2AttackLimitBonus2Level?: number;
  proficiency1AttackLimitBonus3Level?: number;
  proficiency2AttackLimitBonus3Level?: number;
  proficiencyBothAttackLimitBonusLevel?: number;
  proficiencyBothAttackLimitBonus2Level?: number;
  completionAttackPercent: number;
  completionHpPercent: number;
  mainWeaponCompletionAttack: number;
  jobWeaponKindCodes: string[];
  originPride?: boolean;
  weapons: ProtagonistDisplayedStatEquipment[];
  summons: Array<{ attack: number; hp: number }>;
}

export interface ProtagonistDisplayedStatsResult {
  schemaVersion: 1;
  source: "derived";
  attack: number;
  hp: number;
  breakdown: {
    rankAttack: number;
    rankHp: number;
    limitBonusAttack: number;
    limitBonusHp: number;
    hp2LimitBonusHp: number;
    partyLimitBonusHp: number;
    jobGrowthAttack: number;
    jobGrowthHp: number;
    weaponAttack: number;
    weaponHp: number;
    proficiencyAttack: number;
    proficiencyHp: number;
    proficiencyLimitBonusAttack: number;
    mainWeaponCompletionAttack: number;
    summonAttack: number;
    summonHp: number;
    attackSubtotal: number;
    hpSubtotal: number;
    completionAttackPercent: number;
    completionHpPercent: number;
  };
}

export type ProtagonistElementAttackLimitBonusFieldKey =
  | "fireAttackLimitBonusLevel" | "fireAttackLimitBonus2Level" | "fireAttackLimitBonus3Level"
  | "waterAttackLimitBonusLevel" | "waterAttackLimitBonus2Level" | "waterAttackLimitBonus3Level"
  | "earthAttackLimitBonusLevel" | "earthAttackLimitBonus2Level" | "earthAttackLimitBonus3Level"
  | "windAttackLimitBonusLevel" | "windAttackLimitBonus2Level" | "windAttackLimitBonus3Level"
  | "lightAttackLimitBonusLevel" | "lightAttackLimitBonus2Level" | "lightAttackLimitBonus3Level"
  | "darkAttackLimitBonusLevel" | "darkAttackLimitBonus2Level" | "darkAttackLimitBonus3Level";

export type ProtagonistProficiencyAttackLimitBonusFieldKey =
  | "proficiency1AttackLimitBonusLevel"
  | "proficiency2AttackLimitBonusLevel"
  | "proficiency1AttackLimitBonus2Level"
  | "proficiency2AttackLimitBonus2Level"
  | "proficiency1AttackLimitBonus3Level"
  | "proficiency2AttackLimitBonus3Level"
  | "proficiencyBothAttackLimitBonusLevel"
  | "proficiencyBothAttackLimitBonus2Level";

export type ProtagonistMultiattackLimitBonusFieldKey =
  | "doubleAttackRateLimitBonusLevel"
  | "doubleAttackRateLimitBonus2Level"
  | "doubleAttackRateLimitBonus3Level"
  | "tripleAttackRateLimitBonusLevel"
  | "tripleAttackRateLimitBonus2Level";

export type ProtagonistPartyHpLimitBonusFieldKey =
  | "partyHpLimitBonusLevel"
  | "partyHpLimitBonus2Level"
  | "partyHpLimitBonus3Level";

export type ProtagonistCriticalLimitBonusFieldKey =
  | "criticalRateLimitBonusLevel"
  | "criticalRateLimitBonus2Level"
  | "criticalRateLimitBonus3Level";

export const MAX_SUPPORTED_PLAYER_RANK: 425 = 425;

export const PROTAGONIST_LIMIT_BONUS_VALUES: Readonly<{
  attack: readonly number[];
  hp: readonly number[];
  fireAttack: readonly number[];
  elementAttack: readonly number[];
  proficiencyAttack: readonly number[];
  multiattack: readonly number[];
  critical: readonly number[];
}> = Object.freeze({
  attack: Object.freeze([0, 500, 1500, 3000]),
  hp: Object.freeze([0, 300, 600, 1000]),
  fireAttack: Object.freeze([0, 1, 3, 5]),
  elementAttack: Object.freeze([0, 1, 3, 5]),
  proficiencyAttack: Object.freeze([0, 1, 3, 5]),
  multiattack: Object.freeze([0, 1, 3, 5]),
  critical: Object.freeze([0, 1, 3, 5]),
});

const ELEMENT_ATTACK_LIMIT_BONUS_ELEMENTS = [
  { elementCode: "1", elementName: "火", fieldPrefix: "fire", sourcePrefix: "fire" },
  { elementCode: "2", elementName: "水", fieldPrefix: "water", sourcePrefix: "water" },
  { elementCode: "3", elementName: "土", fieldPrefix: "earth", sourcePrefix: "earth" },
  { elementCode: "4", elementName: "風", fieldPrefix: "wind", sourcePrefix: "wind" },
  { elementCode: "5", elementName: "光", fieldPrefix: "light", sourcePrefix: "light" },
  { elementCode: "6", elementName: "闇", fieldPrefix: "dark", sourcePrefix: "dark" },
] as const;

const ELEMENT_ATTACK_LIMIT_BONUS_TIERS = [
  { labelSuffix: "", fieldSuffix: "Level", sourceSuffix: "", firstId: 9 },
  { labelSuffix: " II", fieldSuffix: "2Level", sourceSuffix: "-2", firstId: 67 },
  { labelSuffix: " III", fieldSuffix: "3Level", sourceSuffix: "-3", firstId: 106 },
] as const;

export const PROTAGONIST_ELEMENT_ATTACK_LIMIT_BONUS_DEFINITIONS: ReadonlyArray<Readonly<{
  elementCode: "1" | "2" | "3" | "4" | "5" | "6";
  elementName: "火" | "水" | "土" | "風" | "光" | "闇";
  fieldKey: ProtagonistElementAttackLimitBonusFieldKey;
  label: string;
  sourceName: string;
  limitBonusId: string;
  sourceId: string;
  verificationStatus: "検証済み" | "下書き";
}>> = Object.freeze(
  ELEMENT_ATTACK_LIMIT_BONUS_ELEMENTS.flatMap((element, elementIndex) =>
    ELEMENT_ATTACK_LIMIT_BONUS_TIERS.map((tier) => Object.freeze({
      elementCode: element.elementCode,
      elementName: element.elementName,
      fieldKey: `${element.fieldPrefix}AttackLimitBonus${tier.fieldSuffix}` as const,
      label: `${element.elementName}属性攻撃LB${tier.labelSuffix}`,
      sourceName: `${element.elementName}属性攻撃力LB${tier.labelSuffix}`,
      limitBonusId: String(tier.firstId + elementIndex),
      sourceId: `${element.sourcePrefix}-attack-limit-bonus${tier.sourceSuffix}`,
      verificationStatus: element.elementCode === "1" ? "検証済み" : "下書き",
    })),
  ),
);

export const PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS: ReadonlyArray<Readonly<{
  fieldKey: ProtagonistProficiencyAttackLimitBonusFieldKey;
  label: string;
  limitBonusId: string;
  target: "first" | "second" | "both";
}>> = Object.freeze([
  Object.freeze({ fieldKey: "proficiency1AttackLimitBonusLevel", label: "得意武器攻撃1", limitBonusId: "22", target: "first" }),
  Object.freeze({ fieldKey: "proficiency2AttackLimitBonusLevel", label: "得意武器攻撃2", limitBonusId: "23", target: "second" }),
  Object.freeze({ fieldKey: "proficiency1AttackLimitBonus2Level", label: "得意武器攻撃1 II", limitBonusId: "30", target: "first" }),
  Object.freeze({ fieldKey: "proficiency2AttackLimitBonus2Level", label: "得意武器攻撃2 II", limitBonusId: "31", target: "second" }),
  Object.freeze({ fieldKey: "proficiency1AttackLimitBonus3Level", label: "得意武器攻撃1 III", limitBonusId: "64", target: "first" }),
  Object.freeze({ fieldKey: "proficiency2AttackLimitBonus3Level", label: "得意武器攻撃2 III", limitBonusId: "65", target: "second" }),
  Object.freeze({ fieldKey: "proficiencyBothAttackLimitBonusLevel", label: "得意武器攻撃1・2", limitBonusId: "83", target: "both" }),
  Object.freeze({ fieldKey: "proficiencyBothAttackLimitBonus2Level", label: "得意武器攻撃1・2 II", limitBonusId: "97", target: "both" }),
]);

export const PROTAGONIST_MULTIATTACK_LIMIT_BONUS_DEFINITIONS: ReadonlyArray<Readonly<{
  fieldKey: ProtagonistMultiattackLimitBonusFieldKey;
  label: string;
  limitBonusId: string;
  kind: "double" | "triple";
}>> = Object.freeze([
  Object.freeze({ fieldKey: "doubleAttackRateLimitBonusLevel", label: "ダブルアタック確率", limitBonusId: "24", kind: "double" }),
  Object.freeze({ fieldKey: "doubleAttackRateLimitBonus2Level", label: "ダブルアタック確率 II", limitBonusId: "33", kind: "double" }),
  Object.freeze({ fieldKey: "tripleAttackRateLimitBonusLevel", label: "トリプルアタック確率", limitBonusId: "34", kind: "triple" }),
  Object.freeze({ fieldKey: "tripleAttackRateLimitBonus2Level", label: "トリプルアタック確率 II", limitBonusId: "88", kind: "triple" }),
  Object.freeze({ fieldKey: "doubleAttackRateLimitBonus3Level", label: "ダブルアタック確率 III", limitBonusId: "102", kind: "double" }),
]);

export const PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS: ReadonlyArray<Readonly<{
  fieldKey: ProtagonistPartyHpLimitBonusFieldKey;
  label: string;
  limitBonusId: string;
}>> = Object.freeze([
  Object.freeze({ fieldKey: "partyHpLimitBonusLevel", label: "味方全体HP", limitBonusId: "28" }),
  Object.freeze({ fieldKey: "partyHpLimitBonus2Level", label: "味方全体HP II", limitBonusId: "40" }),
  Object.freeze({ fieldKey: "partyHpLimitBonus3Level", label: "味方全体HP III", limitBonusId: "73" }),
]);

export const PROTAGONIST_CRITICAL_LIMIT_BONUS_DEFINITIONS: ReadonlyArray<Readonly<{
  fieldKey: ProtagonistCriticalLimitBonusFieldKey;
  label: string;
  limitBonusId: string;
  sourceId: string;
}>> = Object.freeze([
  Object.freeze({ fieldKey: "criticalRateLimitBonusLevel", label: "クリティカル確率", limitBonusId: "27", sourceId: "critical-limit-bonus" }),
  Object.freeze({ fieldKey: "criticalRateLimitBonus2Level", label: "クリティカル確率 II", limitBonusId: "38", sourceId: "critical-limit-bonus-2" }),
  Object.freeze({ fieldKey: "criticalRateLimitBonus3Level", label: "クリティカル確率 III", limitBonusId: "99", sourceId: "critical-limit-bonus-3" }),
]);

function limitBonusValue(kind: keyof typeof PROTAGONIST_LIMIT_BONUS_VALUES, level = 0) {
  if (!Number.isInteger(level) || level < 0 || level > 3) {
    throw new Error("LBは0〜3の整数で入力してください");
  }
  return PROTAGONIST_LIMIT_BONUS_VALUES[kind][level];
}

function assertSupportedRank(rank: number) {
  if (!Number.isInteger(rank) || rank < 1 || rank > MAX_SUPPORTED_PLAYER_RANK) {
    throw new Error(`Rankは1〜${MAX_SUPPORTED_PLAYER_RANK}の整数で入力してください`);
  }
}

/** Returns the provisional Rank base stats documented in protagonist-base-stats.md. */
export function calculateProtagonistRankBaseStats(rank: number): {
  rank: number;
  attack: number;
  hp: number;
  verificationStatus: "下書き";
} {
  assertSupportedRank(rank);
  let attack;
  if (rank === 1) attack = 1_000;
  else if (rank <= 100) attack = 1_000 + rank * 40;
  else if (rank <= 175) attack = 5_000 + (rank - 100) * 20;
  else if (rank <= 190) attack = 6_500 + (rank - 175) * 10;
  else attack = 6_650 + (rank - 190) * 5;

  let hp;
  if (rank === 1) hp = 600;
  else if (rank === 2) hp = 616;
  else if (rank === 3 || rank === 4) hp = 624;
  else if (rank <= 100) hp = 600 + rank * 8;
  else if (rank <= 175) hp = 1_400 + (rank - 100) * 4;
  else if (rank <= 190) hp = 1_700 + (rank - 175) * 2;
  else hp = 1_730 + (rank - 190);
  // Rank 425 HP is a community-derived correction and remains provisional.
  if (rank === 425) hp = 1_964;

  return { rank, attack, hp, verificationStatus: "下書き" };
}

function statTotal(entries: { attack: number; hp: number }[], key: "attack" | "hp") {
  return entries.reduce((total, entry) => total + entry[key], 0);
}

function proficiencyContribution(input: ProtagonistDisplayedStatsInput, key: "attack" | "hp") {
  return input.weapons.reduce((total, weapon) => {
    const matchCount = input.jobWeaponKindCodes.filter((code) => code === weapon.weaponKindCode).length;
    // Pride applies once per matching weapon, independently of ATK-only limit bonuses.
    const pride = input.originPride && matchCount ? 50 : 0;
    return total + Math.round(weapon[key] * (20 * matchCount + pride) / 100);
  }, 0);
}

function proficiencyLimitBonusAttackContribution(input: ProtagonistDisplayedStatsInput) {
  const firstWeaponKindCode = input.jobWeaponKindCodes[0];
  const secondWeaponKindCode = input.jobWeaponKindCodes[1];
  const proficientWeaponKindCodes = new Set(input.jobWeaponKindCodes);
  return input.weapons.reduce((total, weapon) => {
    const amountPercent = PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS.reduce(
      (sum, definition) => {
        const applies = definition.target === "first"
          ? firstWeaponKindCode !== undefined && weapon.weaponKindCode === firstWeaponKindCode
          : definition.target === "second"
            ? secondWeaponKindCode !== undefined && weapon.weaponKindCode === secondWeaponKindCode
            : weapon.weaponKindCode !== undefined && proficientWeaponKindCodes.has(weapon.weaponKindCode);
        return applies
          ? sum + limitBonusValue("proficiencyAttack", input[definition.fieldKey])
          : sum;
      },
      0,
    );
    return total + Math.round(weapon.attack * amountPercent / 100);
  }, 0);
}

/** Builds the protagonist's pre-skill displayed ATK/HP from catalog-resolved components. */
export function calculateProtagonistDisplayedStats(input: ProtagonistDisplayedStatsInput): ProtagonistDisplayedStatsResult {
  const rank = calculateProtagonistRankBaseStats(input.rank);
  const limitBonusAttack = limitBonusValue("attack", input.attackLimitBonusLevel);
  const limitBonusHp = limitBonusValue("hp", input.hpLimitBonusLevel);
  const hp2LimitBonusHp = limitBonusValue("hp", input.hp2LimitBonusLevel);
  const partyLimitBonusHp = PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS.reduce(
    (sum, definition) => sum + limitBonusValue("hp", input[definition.fieldKey]),
    0,
  );
  const weaponAttack = statTotal(input.weapons, "attack");
  const weaponHp = statTotal(input.weapons, "hp");
  const summonAttack = statTotal(input.summons, "attack");
  const summonHp = statTotal(input.summons, "hp");
  const proficiencyAttack = proficiencyContribution(input, "attack");
  const proficiencyHp = proficiencyContribution(input, "hp");
  const proficiencyLimitBonusAttack = proficiencyLimitBonusAttackContribution(input);
  const attackSubtotal = rank.attack
    + limitBonusAttack
    + input.jobGrowthAttack
    + weaponAttack
    + proficiencyAttack
    + proficiencyLimitBonusAttack
    + input.mainWeaponCompletionAttack
    + summonAttack;
  const hpSubtotal = rank.hp
    + limitBonusHp
    + hp2LimitBonusHp
    + partyLimitBonusHp
    + input.jobGrowthHp
    + weaponHp
    + proficiencyHp
    + summonHp;

  return {
    schemaVersion: 1,
    source: "derived",
    attack: Math.round(attackSubtotal * (1 + input.completionAttackPercent / 100)),
    hp: Math.round(hpSubtotal * (1 + input.completionHpPercent / 100)),
    breakdown: {
      rankAttack: rank.attack,
      rankHp: rank.hp,
      limitBonusAttack,
      limitBonusHp,
      hp2LimitBonusHp,
      partyLimitBonusHp,
      jobGrowthAttack: input.jobGrowthAttack,
      jobGrowthHp: input.jobGrowthHp,
      weaponAttack,
      weaponHp,
      proficiencyAttack,
      proficiencyHp,
      proficiencyLimitBonusAttack,
      mainWeaponCompletionAttack: input.mainWeaponCompletionAttack,
      summonAttack,
      summonHp,
      attackSubtotal,
      hpSubtotal,
      completionAttackPercent: input.completionAttackPercent,
      completionHpPercent: input.completionHpPercent,
    },
  };
}
