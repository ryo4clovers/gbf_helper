import { z } from "zod";
import { calculateProfileDamage, type SkillDamageProfile } from "../damage/ability/automaticAbilityDamage.js";
import { PROVISIONAL_STANDARD_DAMAGE_ATTENUATION_PROFILES as TABLES } from "../damage/common/damageAttenuationCalculator.js";
import { resolveDamageCalculationRequest, type NormalAttackCalculationRequest } from "../damage/normal/normalAttackCalculationRequest.js";
import type { DeckSnapshot } from "../types/deck.js";
import { resolveWeaponChargeAttack } from "./weaponChargeProfiles.js";
import { companionWeapon } from "../protagonist/weaponMastery.js";
import { isFreikugel, isWasserspeier } from "../protagonist/weaponAbilityActions.js";

export { companionWeapon, resolveWeaponChargeAttack };

export function activeChargeWeapon(deck: DeckSnapshot, swap: boolean, bout = false) {
  if (bout) {
    const base = TABLES.chargeAttackMassive;
    return { id: "sumo", name: "取組・奥義", multiplier: 12, source: "https://gbf.wiki/Sumo",
      attenuation: { ...base, name: "取組・極大（仮）", lines: base.lines.map((line, i) =>
        ({ ...line, threshold: [2600000,2900000,3100000,4000000][i] })) } };
  }
  if (!swap) return resolveWeaponChargeAttack(deck.weapons.find(w => w.position === "main"));
  if (!["300201","300301"].includes(deck.protagonist.job?.masterId ?? ""))
    throw new Error("アナザーブレードの発動条件を満たしていません");
  const profile = resolveWeaponChargeAttack(companionWeapon(deck));
  if (!profile) throw new Error("第2枠のコンパニオンウェポンの奥義倍率が未登録です");
  return profile;
}

export const weaponChargeStateSchema = z.object({
  darkAttackStacks: z.number().int().min(0).max(3).default(0),
  criticalExpiresOnTurn: z.number().int().min(0).max(105).default(0),
  tripleAttackExpiresOnTurn: z.number().int().min(0).max(103).default(0),
}).strict();

// The replacement consumes neither charge bar nor a weapon charge effect.
export function boundlessBlade(calculation: NormalAttackCalculationRequest) {
  const base = TABLES.chargeAttackMassive;
  const profile: SkillDamageProfile = {
    name: "無窮の蒼剣", multiplier: 12, element: "character", characterId: undefined, fixedChargeDamage: 4000,
    source: "https://gbf.wiki/Fighter_Origin", multiplierStatus: "極大12倍・基礎上限約340万と仮定",
    attenuation: { ...base, name:"無窮の蒼剣（仮）", lines:base.lines.map((line,i) =>
      ({ ...line, threshold:[3000000,3400000,3800000,4600000][i] })) },
  };
  return calculateProfileDamage(calculation, "boundless-blade", profile, 0, "charge", 1);
}

export function calculateWeaponChargeDamage(calculation: NormalAttackCalculationRequest, criticalDamageBonusPercent = 0, bladeSwap = false, burstCharge = false, auxiliary = false, bout = false) {
  const { resolution } = resolveDamageCalculationRequest(calculation);
  const weapon = activeChargeWeapon(resolution.deck, bladeSwap || auxiliary, bout);
  if (!weapon) throw new Error("メイン武器の奥義は未対応です");
  const enhanced = resolution.deck.protagonist.job?.masterId === "300301" && resolution.deck.effectiveWeaponSkillEffects?.some(e => e.sourceSkillId === "1276");
  const gladiator = resolution.deck.protagonist.job?.masterId === "300201";
  const profile: SkillDamageProfile = { ...weapon, element: "character", characterId: undefined,
    bladePower: enhanced ? 30 : 20, bladeCap: enhanced ? 15 : gladiator ? 0 : 10,
    fixedChargeDamage: weapon.id === "ereshkigal" ? 2000 : weapon.id === "1040805100" ? 3000
      : isWasserspeier(weapon.id) && weapon.multiplier === 5.5 ? 2500 : 4000, bladeSwap, burstCharge,
    multiplierStatus: weapon.id === "1040908800" ? "4凸特大からの推定" : "二次情報・要検証" };
  const sword = weapon.id === "1040016100";
  const result = calculateProfileDamage(calculation, weapon.id, profile, criticalDamageBonusPercent, "charge", 1);
  return { ...result, modelVersion: "weapon-charge-candidate-v1", weaponId: weapon.id,
    attenuationEvidence: { status: "候補" as const, source: weapon.source },
    issues: [...(bladeSwap ? [enhanced ? "双剣の賦性はML30でも奥義ゲージ30・奥義ダメージ30%・上限15%を各1回と仮定" : "アナザーブレードの奥義性能は公開資料を基にした暫定値です"] : []),
      bout ? "取組時の極大奥義は倍率12、上限約290万を仮定"
      : weapon.effect === "rose-wand" ? "ドミネイションフレアは3凸4.5倍・固定4000を仮定。火属性防御15%DOWNは180秒・基礎成功率95%を暫定採用"
      : weapon.effect ? weapon.name + "は解放段階別の倍率・固定4000を仮定。奥義効果の強度と共存関係は暫定"
      : weapon.chargeAttackDown ? "ティアマト・マグナ武器は解放段階別の奥義倍率・固定4000を仮定。戦闘では奥義枠の攻撃DOWN（180秒、基礎成功率100%）を判定"
      : isFreikugel(weapon.id) ? "命奪う弾丸は4凸12倍・5凸12.5倍、極大減衰は標準表の1.4倍・固定4000と仮定。強襲は奥義ターン込み4T"
      : weapon.id === "1040118000" ? "神尽エクス・ミトラカルナは4凸4.5倍・5凸5.5倍、固定4000を暫定採用。完全回避1回を反映。奥義の累積連撃率・上限UPは未計算"
      : weapon.id === "1040805100" ? "朱雀翼弦は3凸4倍・4凸4.5倍、固定3000・自身の攻撃15%UP（奥義ターン含む4T）を暫定採用。3凸の強化量は未確認"
      : weapon.id === "1040705200" ? "インドラリムは固定4000、3凸以下の奥義倍率は仮定。奥義で自分のアビダメ40%UP、4凸は50%UPとアビ上限15%UP（4T）"
      : weapon.id === "1040422200" ? "狂飆と至高の祈りは5.5倍・固定4000と仮定。6倍説あり。バリア2000はトライアルで確認、回復量と弱体回復の順序は暫定"
      : weapon.forged ? weapon.name + "は公開資料の倍率" + weapon.multiplier + "倍、固定4000・標準奥義減衰を仮定。奥義名の接尾辞と追加効果は暫定"
      : weapon.classWeapon ? weapon.name + "は特大3凸以下4.5倍・4凸5倍・5凸5.5倍、固定4000と仮定。奥義追加効果は一部暫定"
      : weapon.id === "1040908800" ? "タンザナイトブレイドは4凸特大から5倍・固定4000と仮定。SLv・HP率が一致する実測差分のみ加算。奥義後の連撃・回避強化は未反映"
      : isWasserspeier(weapon.id) ? "ヴァッサーシュパイアー奥義は4凸5倍・固定4000、5凸5.5倍・固定2500と仮定。攻撃/DA/TAは10/20/10%ずつ5回まで累積"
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
