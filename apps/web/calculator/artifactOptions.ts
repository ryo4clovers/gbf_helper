import type { CharacterArtifact } from "@gbf/calculator/types/index.js";
import catalog from "../../../packages/artifacts/af-score-catalog.json";

export type Skill = CharacterArtifact["skills"][number];
type Growth = [base: number, step: number, unit?: string];
type Option = { key: string; label: string; aliases?: string[]; group: string; ids?: number[] };

// Group I/II: the five initial rolls span 4.4 to 6 times the level increment.
// Group III and a few Group II effects have a single starting value.
// https://gbf.wiki/Artifacts and GameWith article 485745 (2026-12-29).
const increments: Record<string, number> = {
  attack_power: 300, hp: 150, critical_rate: 3, ougi_damage: 3, ability_damage: 3,
  debuff_success_rate: 1.5, double_attack_rate: 1.5, triple_attack_rate: 1, defense: 2,
  debuff_resistance: 1.5, dodge_rate: 1, healing_performance: 3, element_attack: 2,
  advantageous_element_damage_reduction: 1, normal_attack_damage_cap: 0.5, ability_damage_cap: 2,
  ougi_damage_cap: 1.5, normal_attack_supplemental_damage: 2000, ability_supplemental_damage: 2500,
  ougi_supplemental_damage: 25000, ougi_special_damage_cap: 1, chain_supplemental_damage: 1.5,
  turn_damage_reduction: 2, regeneration: 100, full_hp_damage_up: 0.5,
  high_hp_triple_attack_rate_up: 1.5, low_hp_damage_reduction: 2, critical_damage_cap_up: 0.5,
  hp_up_defense_down_70: 2, normal_cap_up_other_caps_down: 1, ability_cap_up_other_caps_down: 4,
  ougi_cap_up_other_caps_down: 3,
};
const fixed: Record<string, Growth> = {
  chance_to_keep_buff: [20, 20], chance_to_clear_debuff_on_attack: [20, 20],
  debuff_ability_enemy_damage_taken_up: [4, 4], healing_ability_next_ally_echo: [4, 4],
  link_ability_cooldown_reduction: [8, -1, "回"], long_cooldown_ability_damage_up: [2, 2],
  ability_use_damage_cap_up_stacking: [5, -1, "回"], ability_damage_supplemental_stacking: [4000, -500, "万"],
  single_attack_random_buffs: [1, 1, "個"], turn_end_hp_spent_plain_damage: [10, 10, "倍"],
  turn_end_charge_spent_damage_up: [5000, 5000, ""], attack_start_few_debuffs_block: [5, 5],
  turn_end_low_hp_enemy_heal_once: [2000, 2000, ""], sub_member_periodic_random_debuff: [7, -1, "T"],
  targeted_repeatedly_element_echo_once: [7, -1, "回"], no_attack_turn_end_random_buffs: [1, 1, "個"],
  potion_fatal_chain_gauge_up: [3, 3], attack_count_wild_attack_once: [200, -25, "回"],
  knockout_party_random_buffs_once: [1, 1, "個"], battle_entry_damage_up_once: [3, 3],
  battle_start_random_buffs: [1, 1, "個"], battle_start_one_turn_damage_reduction: [1000, 1000, ""],
  battle_start_periodic_barrier: [1000, 500, ""], battle_start_hp_cost_delayed_damage_cap_up: [10, 10],
  first_ability_hp_cost_cooldown_reduction: [30, -6], attack_start_chance_wild_attack: [1, 1],
  chance_advance_five_turns: [0.2, 0.2], turn_end_chance_dispel_all: [1, 1],
  item_drop_rate_up: [0.5, 0.5], experience_gain_up: [1, 1], random_earring_drop: [1, 1, "Lv"],
};
export { quirks } from "@gbf/calculator/character/quirkArtifact.js";

export const options: Option[] = catalog;
export const groups = [
  ["firstSecondSlot", "グループⅠ（1・2枠目）"],
  ["thirdSlot", "グループⅡ（3枠目）"],
  ["fourthSlot", "グループⅢ（4枠目）"],
];
export function findOption(skill?: Skill) {
  return options.find(o => o.label === skill?.name || (skill && o.aliases?.includes(skill.name))
    || (o.key === "defense" && skill?.name === "防御力"));
}
export function effectValues(key: string) {
  const growth = fixed[key];
  return Array.from({ length: 5 }, (_, i) => {
    const step = increments[key];
    const values = growth ? [growth[0] + i * growth[1]] : [4.4, 4.8, 5.2, 5.6, 6].map(rank => (rank + i) * step);
    const unit = growth ? growth[2] ?? "%" : step >= 100 ? "" : "%";
    return values.map(value => unit === "Lv" ? "Lv" + value :
      (unit === "%" || !unit ? "+" : "") + Number(value.toFixed(2)) + unit);
  });
}
export function artifactSlots(skills: Skill[]) {
  const slots = Array<Skill | undefined>(4).fill(undefined);
  for (const skill of skills) if (skill.slot) slots[skill.slot - 1] = skill;
  for (const skill of skills) {
    if (skill.slot) continue;
    // Legacy saves may contain only the last two skills, without explicit slot numbers.
    const group = findOption(skill)?.group;
    const preferred = group === "fourthSlot" ? 3 : group === "thirdSlot" ? 2 : slots.indexOf(undefined);
    slots[slots[preferred] ? slots.indexOf(undefined) : preferred] = skill;
  }
  return slots;
}
