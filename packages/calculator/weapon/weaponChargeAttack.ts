import { z } from "zod";
import { calculateProfileDamage, type SkillDamageProfile } from "../damage/ability/automaticAbilityDamage.js";
import { PROVISIONAL_STANDARD_DAMAGE_ATTENUATION_PROFILES as TABLES } from "../damage/common/damageAttenuationCalculator.js";
import { resolveDamageCalculationRequest, type NormalAttackCalculationRequest } from "../damage/normal/normalAttackCalculationRequest.js";
import type { DeckSnapshot } from "../types/deck.js";

export function companionWeapon(deck: DeckSnapshot) {
  return deck.weapons.find(w => w.slot === 2 && w.position === "grid" && w.elementCode === deck.protagonist.elementCode &&
    (w.weaponKindCode === "1" || w.weaponKindCode === "10"));
}

export function activeChargeWeapon(deck: DeckSnapshot, swap: boolean) {
  if (!swap) return resolveWeaponChargeAttack(deck.weapons.find(w => w.position === "main"));
  if (deck.protagonist.job?.masterId !== "300301" || !deck.effectiveWeaponSkillEffects?.some(e => e.sourceSkillId === "1276"))
    throw new Error("双剣の賦性の発動条件を満たしていません");
  const profile = resolveWeaponChargeAttack(companionWeapon(deck));
  if (!profile) throw new Error("第2枠のコンパニオンウェポンの奥義倍率が未登録です");
  return profile;
}

export function resolveWeaponChargeAttack(main?: { masterId: string; level?: number; uncapLevel?: number }) {
  if (main && (main.level ?? 0) >= 150 && ["1040018100", "1040016100"].includes(main.masterId)) {
    const wasser = main.masterId === "1040018100";
    const five = (main.uncapLevel ?? ((main.level ?? 0) > 150 ? 5 : 4)) >= 5;
    return { id: main.masterId, name: wasser ? "ヴァッサーシュパイアー奥義" : "ウシュムガル奥義",
      multiplier: five ? 5.5 : 5, attenuation: TABLES.chargeAttackMassive,
      source: wasser ? "https://kamigame.jp/グラブル/ゲーム知識/奥義倍率.html" : "https://gbf.wiki/Ushumgal" };
  }
  // Legacy imported decks omit uncapLevel; Lv150 itself requires the only supported 4★ stage.
  if (main?.masterId === "1040014300" && (main.uncapLevel === undefined || main.uncapLevel === 4) && main.level === 150) {
    return { id: "fallen-sword" as const, name: "フォールン・スラッシュ＋＋", multiplier: 5,
      attenuation: TABLES.chargeAttackMassive, source: "https://gbf.wiki/Fallen_Sword" };
  }
  if (main && (main.uncapLevel === undefined || main.uncapLevel === 4) && (main.level ?? 0) >= 120) {
    if (main.masterId === "1040908800") {
      return { id: main.masterId, name: "タンザナイトブレイド奥義", multiplier: 5,
        attenuation: TABLES.chargeAttackMassive, source: "https://gbf.wiki/Tanzanite_Blade" };
    }
    if (main.masterId === "1040416800" || main.masterId === "1040020400") {
      const fire = main.masterId === "1040416800";
      return { id: main.masterId, name: fire ? "涼夜の花＋＋" : "大捕物＋＋", multiplier: 5,
        crestElement: fire ? "1" : "5", attenuation: TABLES.chargeAttackMassive,
        source: "https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/" + (fire ? "191459" : "219450") };
    }
  }
  if (main?.masterId === "1040423200" && (main.level ?? 0) >= 100) {
    const uncapped = (main.uncapLevel ?? ((main.level ?? 0) > 100 ? 4 : 3)) >= 4;
    return { id: "1040423200" as const, name: "ディアボリキ・ティモリア", multiplier: uncapped ? 5 : 4.5,
      attenuation: TABLES.chargeAttackMassive, source: "https://gbf.wiki/Exo_Hamartia" };
  }
  if (main && (main.masterId === "1040418200" || main.masterId === "1040217400")) {
    const staff = main.masterId === "1040418200";
    const stage = main.uncapLevel ?? ((main.level ?? 1) > 150 ? 5 : (main.level ?? 1) > 100 ? 4 : (main.level ?? 1) > 80 ? 3 : 0);
    return { id: main.masterId, name: staff ? "イェソド" : stage >= 5 ? "奔霆の槍刃" : "雷雲の槍刃",
      rhomphaiaStage: staff ? undefined : stage,
      multiplier: staff ? (stage >= 5 ? 12.5 : stage === 4 ? 12 : stage === 3 ? 10 : 9.5) : stage >= 4 ? 10.5 : 10,
      attenuation: { id: "wind-unworldly-candidate", name: "極大奥義・標準表1.5倍の候補",
        lines: TABLES.chargeAttackMassive.lines.map(line => ({ ...line, threshold: line.threshold * 1.5 })) },
      source: staff ? "https://gbf.wiki/Theater_of_Temperance" : "https://gbf.wiki/Rhomphaia" };
  }
  if (main?.masterId === "1040315100" && main.level === 250) {
    return { id: "ereshkigal" as const, name: "エクル・クルヌギア＋", multiplier: 10.5,
      attenuation: { id: "ereshkigal-charge-candidate", name: "極大奥義・標準表1.5倍の候補",
        lines: TABLES.chargeAttackMassive.lines.map((line) => ({ ...line, threshold: line.threshold * 1.5 })) },
      source: "https://gbf.wiki/Ereshkigal" };
  }
  return undefined;
}

export const weaponChargeStateSchema = z.object({
  darkAttackStacks: z.number().int().min(0).max(3).default(0),
  criticalExpiresOnTurn: z.number().int().min(0).max(105).default(0),
  tripleAttackExpiresOnTurn: z.number().int().min(0).max(103).default(0),
}).strict();

export function calculateWeaponChargeDamage(calculation: NormalAttackCalculationRequest, criticalDamageBonusPercent = 0, bladeSwap = false) {
  const { resolution } = resolveDamageCalculationRequest(calculation);
  const weapon = activeChargeWeapon(resolution.deck, bladeSwap);
  if (!weapon) throw new Error("メイン武器の奥義は未対応です");
  const profile: SkillDamageProfile = { ...weapon, element: "character", characterId: undefined,
    fixedChargeDamage: weapon.id === "ereshkigal" ? 2000 : 4000, bladeSwap,
    multiplierStatus: weapon.id === "1040908800" ? "4凸特大からの推定" : "二次情報・要検証" };
  const sword = weapon.id === "1040018100" || weapon.id === "1040016100";
  const result = calculateProfileDamage(calculation, weapon.id, profile, criticalDamageBonusPercent, "charge", 1);
  return { ...result, modelVersion: "weapon-charge-candidate-v1", weaponId: weapon.id,
    attenuationEvidence: { status: "候補" as const, source: weapon.source },
    issues: [...(bladeSwap ? ["双剣の賦性はML30でも奥義ゲージ30・奥義ダメージ30%・上限15%を各1回と仮定"] : []),
      weapon.id === "1040908800" ? "タンザナイトブレイドは4凸特大から5倍・固定4000と仮定。SLv・HP率が一致する実測差分のみ加算。奥義後の連撃・回避強化は未反映"
      : sword ? "火剣奥義は4凸5倍・5凸5.5倍、固定4000の候補。奥義の累積強化・追加ダメージ・弱体は未加算" : weapon.id === "1040423200"
      ? "エクス・ハマルティアの倍率・固定4000とCT吸収成功は暫定。CT不明時は吸収せず、奥義後の追撃は未加算"
      : weapon.id === "1040217400"
      ? "ロムフェーヤの奥義倍率・固定4000・減衰は暫定。風追撃はアビリティA枠の最大値、会心はクリティカル時に敵最大HPの1%（最大5万）で試算"
      : weapon.id === "1040418200"
      ? "風の極大奥義の倍率・固定4000・攻撃大幅UPの補正は暫定。奥義の追撃・会心・クリティカルは未加算"
      : weapon.crestElement ? "刻印武器の奥義本体は5倍・固定4000の候補。与力十手の追加hit、トロピカルフェアリーの灼熱・幻影は未加算" : weapon.id === "fallen-sword"
      ? "フォールンの固定加算4000は提供ログの奥義4発に一致する候補。独立した編成・境界で要検証"
      : "エレシュキガルの倍率はWiki、固定加算2000は仮置きで実測照合が必要",
      weapon.attenuation === TABLES.chargeAttackMassive ? "標準奥義減衰表を使用。内部減衰ID・丸めは未確認"
        : "極大奥義の減衰は概算上限2527500から標準表1.5倍を仮置き。4ラインは未検証",
      "登録済みの武器覚醒と発動条件を満たす武器スキルの奥義補正を反映。ジョブ固有奥義補正・武器技巧抽選・上限貫通は未対応。チェインバーストは戦闘ターンで別途計算",
      ...result.issues.filter((issue) => /HP依存|未接続|リング・オブ・デス|破壊属性奥義追撃/.test(issue))] };
}
