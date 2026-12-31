import type { DeckSnapshot } from "../types/index.js";
import { classFiveCompanion, emblemMainSkill } from "./weaponAbilityActions.js";
import type { BattleDamageEffects } from "../damage/common/battleDamageEffects.js";

export function companionWeapon(deck: DeckSnapshot) {
  return deck.weapons.find(w => w.slot === 2 && w.position === "grid" && w.elementCode === deck.protagonist.elementCode &&
    (w.weaponKindCode === "1" || w.weaponKindCode === "10"));
}

export function dualBlades(deck: DeckSnapshot) {
  const job = deck.protagonist.job?.masterId;
  if (job !== "300201" && job !== "300301") return;
  return companionWeapon(deck) ? job : undefined;
}

// Count matching weapons including the main hand. Independent of sword energy and active abilities.
// https://gbf.wiki/Apsaras and https://gbf.wiki/Glorybringer (2026-12-31, provisional)
export function weaponMastery(deck: DeckSnapshot) {
  const job = deck.protagonist.job;
  // https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/311699
  const shields = job?.masterId === "110401" ? Math.min(20, job.shieldCount ?? 0) : 0;
  const apsaras = job?.masterId === "190301";
  const glory = job?.masterId === "230301";
  const id = job?.masterId ?? "";
  const dual = dualBlades(deck);
  const king = id === "140401" && classFiveCompanion(id, deck.weapons.find(w => w.position === "main")?.weaponKindCode,
    deck.weapons.find(w => w.position === "grid" && w.slot === 2 && w.elementCode === deck.protagonist.elementCode)?.weaponKindCode);
  const spear = ["190001","190101","190201"].includes(id);
  const fist = ["160001","160101","160201","160301"].includes(id);
  const assault = ["100001","100101","100201"].includes(id);
  const berserker = id === "100301";
  const main = (apsaras || spear) && deck.weapons.find(w => w.position === "main")?.weaponKindCode;
  const helmwige = apsaras && emblemMainSkill(id, deck.weapons.find(w => w.position === "main")?.masterId) === "helmwige";
  const n = (apsaras || glory) && (job.masterLevel ?? 0) >= 20
    ? deck.weapons.filter(w => apsaras ? w.weaponKindCode === "3" || w.weaponKindCode === "4"
      : w.weaponKindCode === "1" || w.weaponKindCode === "10").length : 0;
  return {
    attack: n >= 1 ? (apsaras ? 20 : 30) : 0,
    defense: spear && main === "4" ? 5 : glory && n >= 1 ? 30 : dual === "300201" ? 20 : dual ? 10 : 0,
    normalAttack: shields * 5 + (dual === "300201" ? 10 : dual || king ? 20 : fist || (spear && main === "3") ? 5 : 0),
    ta: king ? 10 : shields * 5,
    da: apsaras && main === "3" ? 50 : king ? 30 : dual ? 20 : assault ? 2 : berserker ? 5 : Math.min(100, shields * 10),
    daSource: king ? "「王」の流儀" : dual === "300201" ? "二刀流" : dual ? "デュアルブレード" : assault ? "アサルトステップ"
      : berserker ? "闘争本能" : shields ? "盾の守護" : "アプサラス・槍装備",
    guaranteedDA: id === "100401" || n >= 2,
    normalAmp: n >= 3 ? 30 : apsaras && (main === "4" || helmwige) ? 10 : 0,
    charge: glory && n >= 4,
    cap: n >= (apsaras ? 4 : 5) ? 10 : 0,
    echo: apsaras && n >= 5,
  };
}

export function applyWeaponMastery(deck: DeckSnapshot, effects?: BattleDamageEffects, turn = 1): BattleDamageEffects | undefined {
  const id = deck.protagonist.job?.masterId;
  if (id === "240201") return { ...effects, defensePenaltyPercent: (effects?.defensePenaltyPercent ?? 0) + 20 };
  if (id === "240301" && turn > 1)
    return { ...effects, normalBuffPercent: (effects?.normalBuffPercent ?? 0) + 3 * Math.min(10, turn - 1) };
  const m = weaponMastery(deck);
  if (!m.attack && !m.normalAmp && !m.normalAttack && !m.defense) return effects;
  if (!m.attack && !m.normalAmp) return { ...effects,
    ...(m.normalAttack ? { normalBuffPercent: (effects?.normalBuffPercent ?? 0) + m.normalAttack } : {}),
    ...(m.defense ? { defenseBuffPercent: (effects?.defenseBuffPercent ?? 0) + m.defense } : {}),
  };
  return { ...effects,
    uniqueBuffPercent: (effects?.uniqueBuffPercent ?? 0) + m.attack,
    defenseBuffPercent: (effects?.defenseBuffPercent ?? 0) + m.defense,
    damageCapPercent: (effects?.damageCapPercent ?? 0) + m.cap,
    jobNormalAmpPercent: (effects?.jobNormalAmpPercent ?? 0) + m.normalAmp,
    ...(m.charge ? { jobChargePercent: (effects?.jobChargePercent ?? 0) + 30,
      jobChargeCapPercent: (effects?.jobChargeCapPercent ?? 0) + 10 } : {}),
  };
}
