import { calculateProfileDamage } from "@gbf/calculator/damage/ability/automaticAbilityDamage.js";
import type { NormalAttackCalculationRequest } from "@gbf/calculator/damage/normal/normalAttackCalculationRequest.js";
import type { BattleDamageEffects } from "@gbf/calculator/damage/common/battleDamageEffects.js";
import type { DeckSnapshot } from "@gbf/calculator/types/index.js";
import { jobCategories } from "@gbf/calculator/protagonist/weaponAbilityActions.js";
import { manaSkill, type ManaturaKey } from "@gbf/calculator/protagonist/manatura.js";
import type { BattleActionState } from "./battleActionGenerator.js";
import { countActiveBuffs, crestByElement } from "./weaponBuffs.js";
import { estimate } from "./jobDamageProfiles.js";

type Casts = NonNullable<BattleActionState["weaponCasts"]>;
type Skill = ReturnType<typeof manaSkill>;
export function reduceRed(casts: Casts, turn: number, wizard = false) {
  for (const [key, ready] of Object.entries(casts.readyOnTurn)) {
    if (jobCategories[key] === "ダメージ" && ready > turn) casts.readyOnTurn[key]--;
  }
  if (wizard && !casts.readyOnTurn["204210"]) casts.wizardBurst = Math.max(1, (casts.wizardBurst ?? 6) - 1);
}

export function countDelta(state: BattleActionState, element?: string) {
  const casts = state.weaponCasts;
  if (casts?.mana?.key !== "qilin" || element !== "6") return;
  casts.mana.delta = (casts.mana.delta + 1) % 6;
  if (!casts.mana.delta) reduceRed(casts,state.turn,!!casts.wizardBurst);
}

export function prepareMana(state: BattleActionState, deck: DeckSnapshot, selection: ManaturaKey | undefined, attack: boolean) {
  const hero = deck.protagonist;
  const wizard = hero.job?.masterId === "130501";
  if (!wizard && hero.job?.masterId !== "130401") return;
  const casts = state.weaponCasts ??= { readyOnTurn: {} };
  if (wizard) casts.wizardBurst ??= 6;
  const opening = !casts.mana && state.turn === 1;
  const mana = casts.mana ??= { key: selection ?? "none", stacks:0, delta:0, storage:0, backup:3, flurry:0, boostedUntil:0, restored:false };
  if (selection && selection !== mana.key) throw new Error("戦闘中のマナベリ変更はできません");
  const crestId = crestByElement[hero.elementCode ?? ""];
  const add = Number(wizard && attack) + (opening && mana.key === "hexa" ? 3 : 0);
  if (add && crestId) {
    const buffs = (state.allyBuffs ??= {})[0] ??= {};
    const before = buffs[crestId]?.count ?? 0;
    const count = Math.min(wizard && (hero.job?.level ?? 0) >= 30 ? 10 : 5, before + add);
    buffs[crestId] = { count };
    if (wizard && before < count) reduceRed(casts, state.turn, true);
  }
  if (mana.key === "none") return;
  if (attack && mana.key === "coco" && (state.allyBuffs?.[0]?.[crestId]?.count ?? 0) >= 3) {
    const buffs = state.allyBuffs![0];
    if ((buffs[crestId].count -= 3) === 0) delete buffs[crestId];
    mana.flurry = state.turn;
  }
  if (attack && mana.key === "octavia" && mana.storage === 3) {
    mana.storage = 0;
    mana.boostedUntil = state.turn + 2;
  }
  return manaSkill(mana.key, wizard, hero.job?.level ?? 1, deck.characters.some(c => c.masterId === "3040575000"));
}

export function manaBonus(state: BattleActionState, deck: DeckSnapshot, slot: number) {
  const mana = state.weaponCasts?.mana;
  const bonus = { da:0, ta:0, defense:0, effects:{} as BattleDamageEffects };
  if (!mana) return bonus;
  const main = deck.protagonist;
  const element = slot ? deck.characters.find(c => c.slot === slot)?.elementCode : main.elementCode;
  const crest = state.allyBuffs?.[slot]?.[crestByElement[element ?? ""]]?.count ?? 0;
  const count = Math.min(5,crest);
  const e = bonus.effects;
  if (!slot && main.job?.masterId === "130501") {
    e.perpetuityBuffPercent = bonus.defense = 10 * crest;
    bonus.da = 20 * crest;
    bonus.ta = 10 * crest;
    e.damageCapPercent = 2 * crest;
  }
  const stacks = mana.stacks;
  switch (mana.key) {
    case "burlona": {
      const amount = stacks * (main.job?.masterId === "130501" && (main.job.level ?? 0) >= 20 ? 10 : 5);
      e.normalBuffPercent = count * 5;
      e.uniqueBuffPercent = amount;
      bonus.defense += amount;
      break;
    }
    case "schalk": bonus.defense += count * 5; break;
    case "ouroboros": e.supportSkillSupplementalDamage = 30000 + 5000 * count; break;
    case "bahamut": if (!slot) { e.jobChargePercent = 100; e.jobChargeCapPercent = 50; } break;
    case "wilnas": if (element === "1") { e.abilityBuffPercent = count * 10; e.jobAbilityCapPercent = count * 2; } break;
    case "europa": if (element === "2") bonus.ta += stacks * 5; break;
    case "chacha": e.jobAbilitySupplemental = 30000; break;
    case "agastia": if (!slot) {
      const skills = Math.min(10, countActiveBuffs(state,{slot},state.turn) + (stacks ? 4 : 0));
      e.jobChargePercent = skills * 9; e.jobChargeCapPercent = skills * 3;
      e.uniqueBuffPercent = stacks * 10; bonus.defense += stacks * 10; bonus.da += stacks * 10; bonus.ta += stacks * 4;
    } break;
    case "rapture": if (!slot) {
      e.perpetuityBuffPercent = (e.perpetuityBuffPercent ?? 0) + 30;
      e.damageCapPercent = (e.damageCapPercent ?? 0) + 10;
      bonus.da += 25; bonus.ta += 25;
    } break;
    case "coco": if (element === main.elementCode) {
      bonus.ta += stacks * 5;
      e.normalAttackSupplementalDamage = stacks * 4000;
    } break;
    case "qilin": if (element === "6") e.jobAbilitySupplemental = stacks * 10000; break;
    case "hexa": bonus.da += stacks * 10; bonus.ta += stacks * 4; e.supportSkillSupplementalDamage = stacks * 20000; break;
    case "octavia": if (element === "2" && mana.boostedUntil > state.turn) {
      e.criticalDamageBonusPercent = 50; e.jobNormalAmpPercent = 30;
      e.damageCapPercent = (e.damageCapPercent ?? 0) + 30;
    } break;
  }
  return bonus;
}

export function applyManaBonus(base: BattleDamageEffects | undefined, additions: BattleDamageEffects) {
  const result = { ...base };
  for (const [key, value] of Object.entries(additions)) {
    if (!value) continue;
    const field = key as keyof BattleDamageEffects;
    const before = Number(base?.[field] ?? 0);
    const combined = key === "supportSkillSupplementalDamage" ? Math.max(before,value) : before + value;
    Object.assign(result, { [field]: key === "jobAbilitySupplemental" ? Math.min(100000,combined) : combined });
  }
  return result;
}

export function manaDamage(skill: Skill, input: NormalAttackCalculationRequest, element = skill.element,
  hits = skill.hits, multiplier = skill.multiplier, cap = skill.cap) {
  const abilityId = "manatura-" + skill.key;
  const name = skill.name;
  const damage = calculateProfileDamage(input,abilityId,{name, multiplier, element:"character", hitElementCode:element,
    source:"https://gbf.wiki/Manatura", multiplierStatus:"下書き", characterId:undefined,
    attenuation:{id:abilityId,name,lines:estimate(cap)}},0,"weapon-ability",hits);
  return {kind:"automatic-ability" as const,actorPosition:0,abilityId,name,damage,hitCount:hits};
}
