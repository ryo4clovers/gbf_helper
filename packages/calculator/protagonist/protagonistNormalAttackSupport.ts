import type { DeckSnapshot } from "../types/index.js";
import { validateOriginLevels } from "./protagonistAbilities.js";

export function hasTrample(deck: DeckSnapshot) {
  const job = deck.protagonist.job;
  return job?.masterId === "100301" && (job.masterLevel ?? 0) >= 20;
}

/** Numeric support values are secondary-source data, not independently verified effects. */
export function resolveProtagonistNormalAttackSupport(deck: DeckSnapshot, currentLevel?: number, fighterSpiritLevel = 0) {
  if (currentLevel !== undefined && (!Number.isInteger(currentLevel) || currentLevel < 0 || currentLevel > 5)) {
    throw new Error("mythicalLancerLevel must be an integer in 0..5");
  }
  const job = deck.protagonist.job;
  if (!Number.isInteger(fighterSpiritLevel) || fighterSpiritLevel < 0 || fighterSpiritLevel > 5) throw new Error("fighterSpiritLevel must be an integer in 0..5");
  const fighter = job?.masterId === "100501";
  const viking = job?.masterId === "100401";
  if (fighter && (job.level ?? 0) < 40 && fighterSpiritLevel > 3) throw new Error("Lv40未満の闘心上限は3です");
  const mainKind = deck.weapons.find((weapon) => weapon.position === "main")?.weaponKindCode;
  const lancer = job?.masterId === "190501";
  if (lancer) validateOriginLevels(job.level ?? 0, currentLevel);
  const both = lancer && (job.level ?? 0) >= 40;
  const spear = lancer && (both || mainKind === "3");
  const axe = lancer && (both || mainKind === "4");
  const initialMythicalLancerLevel = lancer && (job?.level ?? 0) >= 20
    ? Math.min(5, deck.weapons.filter((weapon) => weapon.weaponKindCode === "3" || weapon.weaponKindCode === "4").length) : 0;
  return {
    initialMythicalLancerLevel,
    mythicalLancerLevel: lancer ? currentLevel ?? initialMythicalLancerLevel : 0,
    levelSource: currentLevel === undefined ? "equipped-weapons-at-battle-start" : "explicit-battle-state",
    perpetuityAttackPercent: lancer ? (currentLevel ?? initialMythicalLancerLevel) * 6 : 0,
    fighterSpiritLevel: fighter ? fighterSpiritLevel : 0,
    randomTargetHitCount: viking || spear || (fighter && (job.level ?? 0) >= 40 && fighterSpiritLevel >= 4) ? 2 : 1,
    supplementalDamage: spear ? 30_000 : 0,
    normalAttackSupplementalDamage: viking ? 30_000 : 0,
    damageCapPercent: axe ? 10 : 0,
    criticalDamageBonusPercent: axe ? 20 : 0,
    criticalTriggerRatePercent: axe ? 100 : 0,
    verificationStatus: "下書き" as const,
    source: viking ? "https://gbf.wiki/Viking" : fighter ? "knowledge/jobs/origin1/origin1-fighter-origin.md" : "https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/537572",
  };
}
