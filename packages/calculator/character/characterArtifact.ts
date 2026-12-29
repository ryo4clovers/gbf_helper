import { getQuirk } from "./quirkArtifact.js";
import type { AbilityProgress } from "./abilityProgress.js";
import type { DeckCharacter, CharacterArtifact } from "../types/index.js";

type Member = Pick<DeckCharacter, "artifact"> | undefined;
type Skill = CharacterArtifact["skills"][number];

// Keys match the AF catalog. The same list drives the editor and calculation warnings.
const effects = {
  turn_damage_reduction: ["ターンダメージを軽減", "%"],
  chance_to_keep_buff: ["確率で強化効果が無効化されない", "%"],
  sub_member_periodic_random_debuff: ["サブメンバー時、一定ターン毎に敵全体にランダムな弱体効果を1つ付与(重複不可)", "T"],
  potion_fatal_chain_gauge_up: ["キュアポーションまたはオールポーション使用時にフェイタルチェインゲージUP(重複不可)", "%"],
  knockout_party_random_buffs_once: ["戦闘不能になった時、一度だけ味方全体に一定個数ランダムな強化効果", "個"],
  battle_entry_damage_up_once: ["バトル登場時に一度だけ自分の与ダメージUP", "%"],
  chance_advance_five_turns: ["確率でターンの進行時に経過ターンを5ターン進める(重複不可)", "%"],
  item_drop_rate_up: ["アイテムドロップ率UP(重複不可) ◆サブメンバーにいる場合でも発動", "%"],
  experience_gain_up: ["獲得経験値UP(重複不可) ◆サブメンバーにいる場合でも発動", "%"],
  random_earring_drop: ["バトル終了時にランダムな耳飾りを入手することがある(レベルに応じて入手確率UP/重複不可) ◆サブメンバーにいる場合でも発動", "Lv"],
  attack_power: ["攻撃力", ""],
  hp: ["HP", ""],
  critical_rate: ["クリティカル確率", "%"],
  critical_damage_cap_up: ["クリティカル発動時、ダメージ上限UP", "%"],
  hp_up_defense_down_70: ["最大HP上昇/防御力-70%", "%"],
  normal_cap_up_other_caps_down: ["通常攻撃ダメージ上限UP/アビリティダメージ上限-80%/奥義ダメージ上限-60%", "%"],
  ability_cap_up_other_caps_down: ["アビリティダメージ上限UP/通常攻撃ダメージ上限-20%/奥義ダメージ上限-60%", "%"],
  ougi_cap_up_other_caps_down: ["奥義ダメージ上限UP/通常攻撃ダメージ上限-20%/アビリティダメージ上限-80%", "%"],
  ougi_special_damage_cap: ["奥義ダメージ特殊上限UP", "%"],
  ougi_damage: ["奥義ダメージ", "%"],
  ability_damage: ["アビリティダメージ", "%"],
  debuff_success_rate: ["弱体成功率", "%"],
  double_attack_rate: ["ダブルアタック確率", "%"],
  triple_attack_rate: ["トリプルアタック確率", "%"],
  defense: ["防御", "%"],
  debuff_resistance: ["弱体耐性", "%"],
  dodge_rate: ["回避率", "%"],
  healing_performance: ["回復性能", "%"],
  element_attack: ["自属性攻撃力", "%"],
  advantageous_element_damage_reduction: ["有利属性軽減", "%"],
  normal_attack_damage_cap: ["通常攻撃ダメージ上限", "%"],
  ability_damage_cap: ["アビリティダメージ上限", "%"],
  ougi_damage_cap: ["奥義ダメージ上限", "%"],
  normal_attack_supplemental_damage: ["通常攻撃の与ダメージ上昇", ""],
  ability_supplemental_damage: ["アビリティ与ダメージ上昇", ""],
  ougi_supplemental_damage: ["奥義与ダメージ上昇", ""],
  chain_supplemental_damage: ["チェイン与ダメージUP", "%"],
  link_ability_cooldown_reduction: ["リンクアビリティを一定回数使用時に自分のリンクアビリティの再使用間隔を1ターン短縮", "回"],
  long_cooldown_ability_damage_up: ["使用間隔が10ターン以上のアビリティ使用時、自分に与ダメージUP", "%"],
  ability_use_damage_cap_up_stacking: ["アビリティを一定回数使用する度に自分にダメージ上限UP(累積)", "回"],
  ability_damage_supplemental_stacking: ["アビリティダメージを一定量与える毎に自分にアビリティ与ダメージ上昇(累積)", "万"],
  turn_end_hp_spent_plain_damage: ["ターン終了時、自分がそのターン中に消費したHPに応じて敵に無属性ダメージ", "倍"],
  turn_end_charge_spent_damage_up: ["ターン終了時、自分がそのターン中に消費した奥義ゲージ量に応じて自分に与ダメージ上昇", ""],
  first_ability_hp_cost_cooldown_reduction: ["1番目のアビリティ使用時にHPを一定割合消費するが、1番目のアビリティの使用間隔を1ターン短縮(レベルに応じて消費割合DOWN)", "%"],
  debuff_ability_enemy_damage_taken_up: ["弱体アビリティ使用時、敵に被ダメージUP(2回)", "%"],
  healing_ability_next_ally_echo: ["回復アビリティ使用時、自分の次に配置されたキャラに自属性追撃効果(1回)", "%"],
  single_attack_random_buffs: ["1回攻撃発動時、自分に一定個数ランダムな強化効果", "個"],
  targeted_repeatedly_element_echo_once: ["一定回数敵の攻撃行動のターゲットになった場合、一度だけ自分に自属性追撃(1回)効果", "回"],
  no_attack_turn_end_random_buffs: ["攻撃行動を行わなかった場合、ターン終了時に自分に一定個数ランダムな強化効果", "個"],
  attack_count_wild_attack_once: ["敵に一定回数攻撃を与えた時、一度だけ自分に乱撃(3ヒット)効果(1回)", "回"],
  attack_start_chance_wild_attack: ["攻撃開始時、確率で自分に乱撃(6ヒット)効果(1回)", "%"],
  regeneration: ["再生", ""],
  turn_end_chance_dispel_all: ["ターン終了時、確率で敵の強化効果を全て無効化(重複不可)", "%"],
  chance_to_clear_debuff_on_attack: ["確率で攻撃開始時に自分の弱体効果を1つ回復", "%"],
  attack_start_few_debuffs_block: ["攻撃開始時に敵の弱体効果の数が3つ以下の時、自分にブロック効果", "%"],
  turn_end_low_hp_enemy_heal_once: ["ターン終了時にHPが50%以下の敵がいる時、一度だけ自分のHPを回復", ""],
  battle_start_one_turn_damage_reduction: ["バトル開始時から1ターンの間被ダメージ減少", ""],
  battle_start_periodic_barrier: ["バトル開始時と5ターン毎に自分にバリア効果", ""],
  battle_start_hp_cost_delayed_damage_cap_up: ["バトル開始時に最大HPの20%を消費するが3ターン後、自分にダメージ上限UP", "%"],
  full_hp_damage_up: ["HPが100%の時、与ダメージUP", "%"],
  high_hp_triple_attack_rate_up: ["HPが50%以上の時、トリプルアタック確率UP", "%"],
  low_hp_damage_reduction: ["HPが50%以下の時、被ダメージを軽減", "%"],
} as const;
type Effect = keyof typeof effects;
const openingKey = "battle_start_random_buffs";
const byName = new Map<string, Effect>();
for (const key of Object.keys(effects) as Effect[]) byName.set(effects[key][0], key);
byName.set("防御力", "defense");
byName.set("回避", "dodge_rate");

export function isCalculatedArtifact(key: string) {
  return key === openingKey || Object.hasOwn(effects, key);
}

export function startingArtifact(member: Member) {
  return member?.artifact?.skills.find(skill => skill.skillId === "50211" &&
    skill.name === "バトル開始時に自分に一定個数ランダムな強化効果");
}

export function allOpeningBuffs(member: Member, turn: number) {
  return turn === 1 && startingArtifact(member)?.effectValue === "5個";
}

// Displayed amounts already include the initial roll and skill level.
function amount(skill: Skill, key: Effect) {
  if (key === "random_earring_drop") return /^Lv[1-5]$/.test(skill.effectValue) ? Number(skill.effectValue.slice(2)) : undefined;
  if (key === "sub_member_periodic_random_debuff") return /^[3-7]T$/.test(skill.effectValue) ? parseInt(skill.effectValue) : undefined;
  if (key === "debuff_ability_enemy_damage_taken_up" || key === "healing_ability_next_ally_echo")
    return /^\+(4|8|12|16|20)%$/.test(skill.effectValue) ? parseInt(skill.effectValue) : undefined;
  if (effects[key][1] === "倍") {
    const match = /^([1-5]0)倍$/.exec(skill.effectValue);
    return match ? Number(match[1]) : undefined;
  }
  if (effects[key][1] === "個") return /^[1-5]個$/.test(skill.effectValue) ? parseInt(skill.effectValue) : undefined;
  if (key === "attack_count_wild_attack_once") return /^(100|125|150|175|200)回$/.test(skill.effectValue) ? parseInt(skill.effectValue) : undefined;
  if (key === "targeted_repeatedly_element_echo_once") return /^[3-7]回$/.test(skill.effectValue) ? parseInt(skill.effectValue) : undefined;
  if (effects[key][1] === "回") {
    const pattern = key === "link_ability_cooldown_reduction" ? /^([4-8])回$/ : /^([1-5])回$/;
    const match = pattern.exec(skill.effectValue);
    return match ? Number(match[1]) : undefined;
  }
  if (effects[key][1] === "万") {
    const match = /^(2000|2500|3000|3500|4000)万$/.exec(skill.effectValue);
    return match ? Number(match[1]) * 10_000 : undefined;
  }
  const pattern = effects[key][1] === "%" ? /^\+(\d+(?:\.\d+)?)%$/ : /^\+(\d+)$/;
  const match = pattern.exec(skill.effectValue);
  return match ? Number(match[1]) : undefined;
}

// Each AF slot gets its own roll. Do not pool rates with weapon skills or other slots.
export function artifactCriticalRates(member: Member) {
  const rates: number[] = [];
  for (const skill of member?.artifact?.skills ?? []) {
    if (byName.get(skill.name) !== "critical_rate") continue;
    const rate = amount(skill, "critical_rate");
    if (rate) rates.push(rate);
  }
  return rates;
}

export function artifactValue(member: Member, key: Exclude<Effect, "critical_rate">) {
  let total = 0;
  for (const skill of member?.artifact?.skills ?? []) {
    if (byName.get(skill.name) !== key) continue;
    const value = amount(skill, key);
    if (value === undefined) {
      if (key === "attack_power" || key === "hp") throw new Error("ステータス用アーティファクトは固定値で指定してください");
      if (key === "ability_damage" || key === "ougi_damage") throw new Error("アーティファクトのアビリティ効果量を解釈できません");
      continue;
    }
    total += value;
  }
  return total;
}

export function artifactHpTrade(member: Member) {
  const hp = artifactValue(member, "hp_up_defense_down_70");
  return { hp, defense: hp > 0 ? -70 : 0 };
}

// Only slot 3 can roll a trade. Its displayed amount is the gain, never the penalty.
function capTrade(values: Partial<Record<Effect, number>>) {
  const normal = values.normal_cap_up_other_caps_down;
  const ability = values.ability_cap_up_other_caps_down;
  const charge = values.ougi_cap_up_other_caps_down;
  if (normal) return { normal, ability: -80, charge: -60 };
  if (ability) return { normal: -20, ability, charge: -60 };
  if (charge) return { normal: -20, ability: -80, charge };
  return { normal: 0, ability: 0, charge: 0 };
}

// Normal attacks also expose the unresolved list. Decode the four slots in a single pass.
export function artifactSummary(member: Member) {
  const quirk = getQuirk(member);
  const start = startingArtifact(member);
  const values: Partial<Record<Exclude<Effect, "critical_rate">, number>> = {};
  const unsupportedSkills: string[] = [];
  for (const skill of member?.artifact?.skills ?? []) {
    if (quirk || skill === start) continue;
    const key = byName.get(skill.name);
    const value = key && amount(skill, key);
    if (!key || value === undefined) unsupportedSkills.push(skill.skillId === "0" ? skill.name : skill.skillId);
    else if (key !== "critical_rate") values[key] = (values[key] ?? 0) + value;
  }
  return { ...(quirk ? { quirk } : {}), start, values, capTrade: capTrade(values), unsupportedSkills };
}

export function actionArtifactRules(values: Partial<Record<Effect, number>>) {
  return {
    hitThreshold: values.attack_count_wild_attack_once,
    targetThreshold: values.targeted_repeatedly_element_echo_once,
    sixChance: values.attack_start_chance_wild_attack,
    singleCount: values.single_attack_random_buffs,
    skipCount: values.no_attack_turn_end_random_buffs,
  };
}

export function abilityArtifactRules(values: Partial<Record<Effect, number>>) {
  return {
    usesPerCap: values.ability_use_damage_cap_up_stacking,
    damagePerStack: values.ability_damage_supplemental_stacking,
    linkInterval: values.link_ability_cooldown_reduction,
    longCooldownAmp: values.long_cooldown_ability_damage_up,
  };
}

export function abilityArtifactBonuses(rules: ReturnType<typeof abilityArtifactRules>, progress: AbilityProgress | undefined, turn: number) {
  const stacks = (total: number, threshold?: number) => threshold ? Math.min(5, Math.floor(total / threshold)) : 0;
  return {
    capPercent: stacks(progress?.uses ?? 0, rules.usesPerCap),
    supplemental: stacks(progress?.damage ?? 0, rules.damagePerStack) * 10_000,
    amplificationPercent: progress?.longCooldownTurn === turn ? rules.longCooldownAmp ?? 0 : 0,
  };
}

// Provisional: 100% spent reaches the displayed maximum. Standard supplemental damage.
export function chargeSpentSupplemental(maximum = 0, spent = 0, enemyMaxHp?: number) {
  const amount = Math.floor(maximum * Math.min(spent, 100) / 100);
  return enemyMaxHp === undefined ? amount : Math.min(amount, Math.ceil(enemyMaxHp / 100));
}

// Snapshot only the passive effects consumed by the battle state (not the full equipment).
export function artifactBattleEffects(member: Member) {
  const { values, quirk } = artifactSummary(member);
  const ability = abilityArtifactRules(values);
  const actions = actionArtifactRules(values);
  const effects = {
    ...(quirk ? { quirk } : {}),
    ...(Object.values(actions).some(Boolean) ? { actions } : {}),
    ...(Object.values(ability).some(Boolean) ? { ability } : {}),
    hpLossMultiplier: values.turn_end_hp_spent_plain_damage,
    chargeSupplementalMax: values.turn_end_charge_spent_damage_up,
    firstAbilityCost: values.first_ability_hp_cost_cooldown_reduction,
    turnReduction: values.turn_damage_reduction,
    dispelResistance: values.chance_to_keep_buff,
    knockout: values.knockout_party_random_buffs_once,
    entry: values.battle_entry_damage_up_once,
    turnChance: values.chance_advance_five_turns,
    potion: values.potion_fatal_chain_gauge_up,
    regeneration: values.regeneration,
    dispelChance: values.turn_end_chance_dispel_all,
    lowEnemyHeal: values.turn_end_low_hp_enemy_heal_once,
    barrier: quirk === "gem" ? 10000 : values.battle_start_periodic_barrier,
    mitigation: values.battle_start_one_turn_damage_reduction,
    block: values.attack_start_few_debuffs_block,
    delayedCap: values.battle_start_hp_cost_delayed_damage_cap_up,
  };
  return Object.values(effects).some(Boolean) ? effects : undefined;
}
