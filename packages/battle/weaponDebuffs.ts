import { z } from "zod";
import type { DeckSnapshot } from "@gbf/calculator/types/index.js";
import type { NormalAttackCalculationRequest } from "@gbf/calculator/damage/normal/normalAttackCalculationRequest.js";
import { calculateOtherWeaponSkills } from "@gbf/calculator/weapon/otherWeaponSkillCalculator.js";
import type { BattleActionState } from "./battleActionGenerator.js";
import { activeDebuffs, debuffAmount, debuffChance, debuffEffects, debuffName, debuffRoll, elementDefenseKinds, putDebuff, type BattleMode, type DebuffKind } from "./battleDebuffs.js";

const rate = z.number().min(0).max(100).optional();
const accuracy = z.number().min(0).max(10000).optional();
export const debuffSettingsSchema = z.object({
  enemyResistance: rate, bonus: rate, baseAccuracy: accuracy, rainAccuracy: accuracy,
  havenResistance: accuracy, havenAccuracy: accuracy, stackResistance: accuracy,
  incomingChance: rate, cleanseChance: rate, clearEnemy: z.union([z.literal(0), z.literal(1)]).optional(),
  immune: z.union([z.literal(0), z.literal(1)]).optional(),
}).strict();

export function observedProcChance(deck: DeckSnapshot, id: "497" | "579") {
  return deck.effectiveWeaponSkillEffects?.find(e => e.sourceSkillId === id && e.skillLevel !== undefined)?.effectiveAmountPercent;
}

export function planDebuffs(deck: DeckSnapshot, state: BattleActionState, input: NormalAttackCalculationRequest,
  settings: z.infer<typeof debuffSettingsSchema> = {}, seconds: number, mode: BattleMode, random: () => number,
  main: ReadonlyMap<string, unknown>, warnings: Set<string>) {
  const turn = state.turn;
  const old = state.weaponDebuffs ?? [];
  // Import timers from sessions saved before weapon debuffs were shared.
  const casts = state.weaponCasts;
  if (casts?.accuracyUntil && !old.some(e => e.kind === "accuracy"))
    old.push({ kind: "accuracy", count: 1, expiresOnTurn: casts.accuracyUntil });
  if (casts?.resistanceUntil && !old.some(e => e.kind === "resistance"))
    old.push({ kind: "resistance", count: 1, expiresAt: casts.resistanceUntil });
  if (casts) {
    delete casts.accuracyUntil;
    delete casts.resistanceUntil;
  }
  const list = activeDebuffs(old, turn, seconds);
  if (turn === 1 && !state.weaponDebuffs && main.has("1114") && input.weaponSkillState?.stacks?.["1114"])
    putDebuff(list, "defense", turn, seconds, input.weaponSkillState.stacks["1114"]);
  if (main.has("3017") || main.has("3015")) {
    const levels = state.weaponLevels ??= {};
    // A legacy save may have a level but no timer. Start its first timer only once.
    const timed = old.some(e => e.kind === "shock");
    const observed = input.weaponSkillState?.thunderstruck ?? (!timed ? levels.thunderstruck : undefined);
    if (observed !== undefined) {
      const i = list.findIndex(e => e.kind === "shock");
      if (i >= 0) list.splice(i, 1);
      if (observed) putDebuff(list, "shock", turn, seconds, observed);
    }
    levels.thunderstruck = debuffAmount(list, "shock");
  }
  if (list.length || state.weaponDebuffs) state.weaponDebuffs = list;
  const skills = calculateOtherWeaponSkills(deck);
  const reduction = () => debuffAmount(list, "resistance") + debuffAmount(list, "stackResistance") + debuffAmount(list, "afResistance");
  function lands(base: number, ability: boolean, prior: number) {
    const bonus = (settings.bonus ?? 0) + (skills.debuffSuccess?.effectivePercent ?? 0)
      + (ability ? skills.abilityAccuracy?.effectivePercent ?? 0 : 0);
    const chance = settings.immune ? 0 : debuffChance(base, bonus, settings.enemyResistance ?? 0, prior);
    return debuffRoll(mode, chance, random);
  }
  function attempt(kind: Exclude<DebuffKind, "amplify">, amount = 1, prior = reduction(), accuracy?: number) {
    const observed = kind === "resistance" ? settings.havenResistance : kind === "accuracy" ? settings.havenAccuracy : settings.stackResistance;
    const base = accuracy ?? (kind === "shock" ? 10000 : kind === "defense" ? 100 : observed ?? settings.baseAccuracy ?? 100);
    const success = lands(base, kind !== "defense", prior);
    if (success) {
      state.weaponDebuffs = list;
      putDebuff(list, kind, turn, seconds, amount);
    }
    return success;
  }
  function haven() {
    const prior = reduction();
    return (["resistance", "accuracy"] as const).map(kind => {
      const ok = attempt(kind, 1, prior);
      return debuffName({ kind, count: 1 }) + (ok ? "成功" : "失敗");
    }).join("／");
  }
  function shock(amount: number) {
    attempt("shock", amount);
    return debuffAmount(list, "shock");
  }
  function patch(effects: NormalAttackCalculationRequest["battleEffects"], element = deck.protagonist.elementCode) {
    const kind = elementDefenseKinds[Number(element) - 1];
    // Fang already contributed 25% to the input when active. Armor Break shares that frame.
    const fang = seconds < (state.fighterOrigin?.abilities?.fangDebuffExpiresAt ?? 0);
    const defense = debuffAmount(list, "defense") + (kind ? debuffAmount(list, kind) : 0)
      + debuffAmount(list, "afDefense") + debuffAmount(list, "mistDefense") + (fang ? 0 : debuffAmount(list, "armorDefense"));
    const amplify = debuffAmount(list, "amplify");
    if (!defense && !amplify) return effects;
    return { ...effects,
      ...(defense ? { enemyDefenseDownPercent: Math.min(100, (effects?.enemyDefenseDownPercent ?? 0) + defense) } : {}),
      ...(amplify ? { enemyDamageTakenAmplificationPercent: Math.max(amplify, effects?.enemyDamageTakenAmplificationPercent ?? 0) } : {}) };
  }
  const veil = turn === 1 && deck.effectiveWeaponSkillEffects?.some(e => e.sourceSkillId === "537");
  const cleanse = main.has("497") ? settings.cleanseChance ?? observedProcChance(deck, "497") : undefined;
  const incoming = settings.incomingChance === undefined ? undefined :
    debuffChance(settings.incomingChance, 0, skills.debuffResistance.effectivePercent);
  if (main.has("497") && cleanse === undefined) warnings.add("暁の結界は発動率未確認。弱体効果の検証条件で指定時のみ抽選します。");
  if (veil) warnings.add("貴顕の防衛策は初回攻撃開始時に光キャラへ弱体無効1回を付与する暫定処理です。");
  if (main.has("2590") || main.has("3017")) warnings.add("弱体耐性DOWN・命中率DOWNの基礎成功率は未指定時100%の仮定値。各効果を独立に判定します。");
  const veilSlots: number[] = [];
  if (veil) {
    if (deck.protagonist.elementCode === "5") veilSlots.push(0);
    for (const c of deck.characters) if (c.position === "front" && c.elementCode === "5") veilSlots.push(c.slot);
  }
  const defense = veilSlots.length || cleanse !== undefined || incoming !== undefined || settings.clearEnemy
    ? { veil: veilSlots, cleanse, incoming, clearEnemy: settings.clearEnemy } : undefined;
  return { patch, haven, shock, defense,
    landsCharacterAbility: (accuracy: number) => lands(accuracy, true, reduction()),
    attackDown(existingSingle: number) {
      return Math.min(50, Math.max(existingSingle, debuffAmount(list, "rainAttack"))
        + debuffAmount(list, "afAttack") + debuffAmount(list, "mistAttack") + debuffAmount(list, "tempestAttack"));
    },
    applyJobDebuff(kind: "mistAttack" | "mistDefense" | "rainAttack" | "armorDefense") {
      const accuracy = kind === "rainAttack" ? settings.rainAccuracy ?? 100 : debuffEffects[kind].baseAccuracy;
      return debuffName({ kind, count: 1 }) + (attempt(kind, 1, reduction(), accuracy) ? "成功" : "失敗");
    },
    applyCharacterDebuff(kind: Exclude<DebuffKind, "amplify">, accuracy: number) {
      return debuffName({ kind, count: 1 }) + (attempt(kind, 1, reduction(), accuracy) ? "成功" : "失敗");
    },
    arachne: () => debuffRoll(mode, 10, random) && attempt("defense"),
    resistance: () => attempt("stackResistance") };
}
