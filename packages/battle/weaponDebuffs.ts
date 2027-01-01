import { emblemMainSkill, ipetam, rosenbogenStage } from "@gbf/calculator/protagonist/weaponAbilityActions.js";
import { chipCount } from "@gbf/calculator/protagonist/mechanic.js";
import { elementalSuperiorityPercent } from "@gbf/calculator/damage/common/baseDamageCalculator.js";
import { z } from "zod";
import type { DeckSnapshot } from "@gbf/calculator/types/index.js";
import type { NormalAttackCalculationRequest } from "@gbf/calculator/damage/normal/normalAttackCalculationRequest.js";
import { calculateOtherWeaponSkills } from "@gbf/calculator/weapon/otherWeaponSkillCalculator.js";
import type { BattleActionState } from "./battleActionGenerator.js";
import { ninjaMarks, breakKinds, chaosStage, activeDebuffs, charmKinds, debuffAmount, debuffChance, debuffEffects, debuffName, debuffRoll, putDebuff, storedEnemyDebuffs, type BattleMode, type DebuffKind } from "./battleDebuffs.js";

const rate = z.number().min(0).max(100).optional();
const accuracy = z.number().min(0).max(10000).optional();
export const debuffSettingsSchema = z.object({
  enemyResistance: rate, bonus: rate, sabotage: rate, baseAccuracy: accuracy, rainAccuracy: accuracy,
  havenResistance: accuracy, havenAccuracy: accuracy, stackResistance: accuracy,
  incomingKind: z.enum(["abilitySeal","blind"]).optional(),
  incomingChance: rate, cleanseChance: rate, clearEnemy: z.union([z.literal(0), z.literal(1)]).optional(),
  immune: z.union([z.literal(0), z.literal(1)]).optional(),
}).strict();

export function observedProcChance(deck: DeckSnapshot, id: "497" | "579") {
  return deck.effectiveWeaponSkillEffects?.find(e => e.sourceSkillId === id && e.skillLevel !== undefined)?.effectiveAmountPercent;
}

// Charm overwrite priority differs from the provisional action-denial rate.
function strongerDebuff(existing: DebuffKind, incoming: DebuffKind) {
  if (existing === "randomCharm" || incoming === "randomCharm") return existing === "randomCharm";
  return debuffEffects[existing].amount > debuffEffects[incoming].amount;
}

export function planDebuffs(deck: DeckSnapshot, state: BattleActionState, input: NormalAttackCalculationRequest,
  settings: z.infer<typeof debuffSettingsSchema> = {}, seconds: number, mode: BattleMode, random: () => number,
  main: ReadonlyMap<string, unknown>, warnings: Set<string>) {
  const turn = state.turn;
  const old = storedEnemyDebuffs(state);
  const casts = state.weaponCasts;
  if (casts) {
    delete casts.accuracyUntil;
    delete casts.resistanceUntil;
  }
  const list = activeDebuffs(old, turn, seconds);
  // Old sessions stored Phoenix's Torch stacks without an expiry.
  if (state.weaponLevels?.burn && !old.some(e => e.kind === "singed"))
    putDebuff(list, "singed", turn, seconds, state.weaponLevels.burn);
  if (state.weaponLevels?.burn !== undefined) state.weaponLevels.burn = debuffAmount(list, "singed");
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
  const job = deck.protagonist.job;
  const sabotage = ["150001","150101","150201"].includes(job?.masterId ?? "") ? settings.sabotage ?? 0 : 0;
  const mainId = deck.weapons?.find(w => w.position === "main")?.masterId;
  const originalSin = emblemMainSkill(job?.masterId, mainId) === "originalSin";
  const ipetamAccuracy = ipetam(job?.masterId, mainId) ? 20 : 0;
  const bow = rosenbogenStage(job?.masterId, mainId);
  const bowAccuracy = bow && bow !== "replica" ? 5 : 0;

  const reduction = () => 5 * chaosStage(casts?.chaosUntil, seconds) + Math.max(debuffAmount(list, "chaosResistance"), debuffAmount(list, "tenebraeResistance"), debuffAmount(list, "resistance"), debuffAmount(list, "pilfer"), debuffAmount(list, "harpPilfer"), debuffAmount(list, "mechanicResistance"))
    + debuffAmount(list, "corrosion") + debuffAmount(list, "sherwood") + debuffAmount(list, "wyrmResistance") + debuffAmount(list, "flareResistance") + debuffAmount(list, "stackResistance") + debuffAmount(list, "afResistance") + debuffAmount(list, "arrowResist") + debuffAmount(list, "pizzicato") + debuffAmount(list, "rosenResistance");
  function successRate(base: number, ability: boolean, prior: number, caster: "job" | "character", element = deck.protagonist.elementCode) {
    const accuracy = skills.debuffSuccess;
    const chargeBonus = state.statBuffs?.find(b => b.frame === "ipetamAccuracy" && b.expiresOnTurn > turn)?.amount ?? 0;
    const torture = job?.masterId === "260301" && (job.masterLevel ?? 0) >= 20 && list.some(d => d.kind === "wire");
    const bonus = (state.statBuffs?.find(b => b.frame === "jomsAccuracy" && b.expiresOnTurn > turn)?.amount ?? 0) + (caster === "job" ? (torture ? 20 : 0) + chargeBonus + bowAccuracy + sabotage + (settings.bonus ?? 0) + (accuracy?.effectivePercent ?? 0)
      : accuracy?.weaponPercent ?? accuracy?.effectivePercent ?? 0)
      + (ability ? (skills.abilityAccuracy?.effectivePercent ?? 0) + (originalSin ? 10 : caster === "job" ? ipetamAccuracy : 0) : 0);
    if (settings.immune) return 0;
    const chance = debuffChance(base, bonus, settings.enemyResistance ?? 0, prior);
    const misterioso = job?.masterId === "180301" && !state.defeatedPositions?.includes(0) &&
      elementalSuperiorityPercent(element, input.enemy.elementCode) > 0;
    return misterioso ? Math.min(100, chance + (base + bonus) * .10) : chance;
  }
  function lands(base: number, ability: boolean, prior: number, caster: "job" | "character", element?: string) {
    return debuffRoll(mode, successRate(base, ability, prior, caster, element), random);
  }
  function attempt(kind: Exclude<DebuffKind, "amplify">, amount = 1, prior = reduction(), accuracy?: number,
    caster: "job" | "character" = "job", element?: string, ougi = false) {
    const observed = kind === "resistance" ? settings.havenResistance : kind === "accuracy" ? settings.havenAccuracy : settings.stackResistance;
    const base = accuracy ?? (kind === "shock" ? 10000 : kind === "defense" ? 100 : observed ?? settings.baseAccuracy ?? 100);
    const ability = !ougi && kind !== "rosenResistance" && kind !== "defense" && kind !== "cyclone" && kind !== "cyclonePlus" &&
      !["akDefense","akDefensePlus","taisaiDefense","taisaiDA","taisaiTA","roseFire"].includes(kind);
    const success = lands(base, ability, prior, caster, element);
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
  return { haven, shock, defense,
    burn() {
      attempt("singed", 1, reduction(), debuffEffects.singed.baseAccuracy);
      return debuffAmount(list, "singed");
    },
    observeBurn(level: number) {
      const i = list.findIndex(e => e.kind === "singed");
      if (i >= 0) list.splice(i, 1);
      if (level) putDebuff(list, "singed", turn, seconds, level);
      state.weaponDebuffs = list;
      return level;
    },
    ninjaMark(element: number) {
      const kind = ninjaMarks[element - 1];
      const existing = list.findIndex(e => e.kind === kind);
      if (list[existing]?.count === 2) {
        list.splice(existing, 1);
        return true;
      }
      if (lands(100, true, reduction(), "job")) {
        if (existing >= 0) list.splice(existing, 1);
        state.weaponDebuffs = list;
        putDebuff(list, kind, turn, seconds);
      }
      return false;
    },
    advanceMarks(promote: (element: number) => void) {
      const notes: string[] = [];
      for (const [i,kind] of ninjaMarks.entries()) {
        const index = list.findIndex(e => e.kind === kind && e.count === 1);
        if (index < 0) continue;
        list.splice(index, 1);
        if (attempt(kind, 2)) {
          notes.push(debuffName({ kind, count: 2 }));
          promote(i + 1);
          if (attempt(breakKinds[i])) notes.push(debuffName({kind:breakKinds[i],count:1}));
        } else notes.push(debuffEffects[kind].name + "・弐失敗");
      }
      return notes;
    },
    wire: (gearUses: number) => attempt("wire", 1 + [1,6,11,21].filter(n => gearUses >= n).length),
    venom: () => (["toxicosis","toxinAttack","toxinDefense"] as const).map(kind => {
      const ok = attempt(kind, 1, reduction(), 100);
      return debuffName({ kind, count: list.find(e => e.kind === kind)?.count ?? 1 }) + (ok ? "成功" : "失敗");
    }),
    raiseBane: () => {
      const bane = list.find(e => e.kind === "aetherBane");
      if (!bane || bane.count % 2 === 0) return bane ? debuffName(bane) + "を維持" : "エーテルフラップなし";
      return debuffName(putDebuff(list, "aetherBane", turn, seconds));
    },
    jobDebuffChance: (base = 100) => successRate(base, true, reduction(), "job"),
    landsCharacterAbility: (accuracy: number, element?: string) => lands(accuracy, true, reduction(), "character", element),
    jobLands: (accuracy: number) => lands(accuracy, true, reduction(), "job"),
    slowLands: (accuracy = 100) => lands(accuracy, true, reduction(), "job"),
    chargeSlowLands: () => lands(100, false, reduction(), "job"),
    // Shared with the 40% stack. A lower cap can refresh but never lower the existing amount.
    fistFire: () => attempt("lightningFire", debuffAmount(list, "lightningFire") >= 30 ? 0 : 1,
      reduction(), 100, "job", undefined, true),
    gravityLands(duration = 180) {
      if (list.some(e => e.kind === "gravity") || !attempt("gravity", 1, reduction(), debuffEffects.gravity.baseAccuracy)) return false;
      list.find(e => e.kind === "gravity")!.expiresAt = seconds + duration;
      return true;
    },
    // Use the same single-sided 25% slots for Beast Fang, but roll its own accuracy.
    applyJobDebuff(kind: "garroteAttack" | "garroteDefense" | "needleParalysis" | "stone" | "autophagon" | "autoAttack" | "autoDefense" | "autoDA" | "autoTA" | "singularBlind" | "singularTaken" | "singularAccuracy" | "azureMark" | "azureAmp" |
      "submerged" | "manaAttack" | "manaDefense" | "halo1" | "halo2" | "halo3" | "halo4" | "halo5" | "halo6" |
      "diseaseAttack" | "diseaseDefense" | "diseaseAccuracy" | "corrosion" | "forfeit" | "sherwood" |
      "kingAttack" | "kingDefense" | "kingTaken" |
      Extract<DebuffKind, `draft${string}`> | "coldcage" | "blackSand" | "ninjaAttack" | "ninjaDA" | "ninjaParalysis" | "chidoriDA" | "chidoriTA" | "wyrmResistance" | "wyrmDA" | "wyrmTA" | "wyrmSpecial" | "spiralSpecial" |
      "mailBreak" | "boutAttack" | "boutDefense" |
      "holySpike" | "targetBurn" | "targetPoison" | "targetAccuracy" | "targetParalysis" | "targetShort" |
      "gizokuAttack" | "gizokuDefense" | "bleakDA" | "bleakTA" | "chaosRot" | "chaosResistance" | "chaosDA" | "chaosTA" | "singed" | "glaciate" | "chaosBlind" | "chaosAccuracy" | "chaosSpecial" | "chaosTaken" | "toxicosis" |
      Extract<DebuffKind, `lightning${string}`> | "astrapsAttack" | "astrapsDefense" | "homing" | "thousandDA" | "thousandTA" | "thousandAccuracy" | "heavyDefense" | "heavyTaken" | "spiral" | "dawn" | "burstDefense" | "burstAccuracy" | Extract<DebuffKind, `flare${string}`> | "dischargeStun" | "yashioriDA" | "yashioriTA" | "steadyAim" | "slapDefense" | "sliceAccuracy" | "gate" | "pizzicato" | "tuning" | "wyrmAttack" | "wyrmDefense" | "songDefense" | "sleep" | "aetherBane" | Extract<DebuffKind, `random${string}` | `rhythm${string}` | `break${string}` | `song${string}` | `lead${string}` | `tenebrae${string}`> | "quickDA" | "quickTA" | "parabellum" | "mistAttack" | "mistDefense" | "rainAttack" | "rainAttackII" | "armorDefense" | "armorDefenseII" |
      "akDefense" | "akDefensePlus" | "taisaiDefense" | "taisaiDA" | "taisaiTA" | "roseFire" |
      "cyclone" | "cyclonePlus" | "voice" | "harpVoice" | "voiceII" | "harpVoiceII" | "pilfer" | "harpPilfer" | "mechanicResistance" | "mechanicDefense" |
      "arrowDA" | "arrowTA" | "arrowBlind" | "arrowCharm" | "arrowFear" | "arrowParalysis" | "arrowResist" | "greenFog" | "hazePoison" |
      "sealDA" | "sealTA" | "sealAccuracy" | "chaosAttack" | "chaosDefense" | "poison" | "blind" | "impulseI" | "impulseII" | "impulseIII" | "impulseTriple", baseAccuracy?: number) {
      if (kind === "aetherBane") {
        const bane = list.find(e => e.kind === kind);
        if (bane && bane.count % 2 === 1) return debuffName(bane) + "を維持";
      }
      const family = [charmKinds, ["quickDA","randomDA"], ["quickTA","randomTA"], ["blind","randomBlind"], ["cyclone","cyclonePlus"], ["akDefense","akDefensePlus","taisaiDefense"], ["poison","hazePoison","targetPoison"], ["randomBurn","targetBurn"], ["targetParalysis","targetShort"], ["impulseI","impulseII","impulseIII"], ["pilfer","harpPilfer","mechanicResistance"]].find(group => group.includes(kind));
      const previous = family && list.find(e => family.includes(e.kind) && e.kind !== kind);
      if (previous && strongerDebuff(previous.kind, kind)) return debuffName(previous) + "を維持";
      if (kind === "rainAttackII" && list.some(e => e.kind === "rainAttack")) return "攻撃25%DOWN（片面）を維持";
      if (kind === "armorDefense" && list.some(e => e.kind === "armorDefenseII")) return "防御25%DOWN（片面）を維持";
      const accuracy = kind === "rainAttack" ? settings.rainAccuracy ?? 100 : debuffEffects[kind].baseAccuracy;
      const chipBonus = kind === "mechanicDefense" || kind === "mechanicResistance" ? 10 * chipCount(casts?.companion, "enhance") : 0;
      const success = attempt(kind, 1, reduction(), (baseAccuracy ?? accuracy) + chipBonus);
      if (kind === "singed" && success) (state.weaponLevels ??= {}).burn = debuffAmount(list, kind);
      if (success && previous) list.splice(list.indexOf(previous), 1);
      if (success && (kind === "armorDefenseII" || kind === "rainAttack")) {
        const weaker = list.findIndex(e => e.kind === (kind === "rainAttack" ? "rainAttackII" : "armorDefense"));
        if (weaker >= 0) list.splice(weaker, 1);
      }
      return debuffName({ kind, count: list.find(e => e.kind === kind)?.count ?? 1 }) + (success ? "成功" : "失敗");
    },
    applyCharacterDebuff(kind: Exclude<DebuffKind, "amplify">, accuracy: number, element?: string) {
      return debuffName({ kind, count: 1 }) + (attempt(kind, 1, reduction(), accuracy, "character", element) ? "成功" : "失敗");
    },
    arachne: () => debuffRoll(mode, 10, random) && attempt("defense"),
    rosenResistance: () => attempt("rosenResistance", 1, reduction(), 100),
    resistance: () => attempt("stackResistance") };
}
