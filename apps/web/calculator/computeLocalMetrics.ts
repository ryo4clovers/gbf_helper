import type { Payload } from "@gbf/ui/payload";
import { formatDamage, numberFormat } from "./damageView.js";

export function localMetrics(result: Payload, weaponCritical: boolean, lbCritical: boolean) {
  const values: Record<string, string> = {};
  const body = result.guaranteedCriticalBodyDamageDistribution ?? result.bodyDamageDistribution;
  const critical = result.criticalBodyDamage;
  const limitBonusCritical = result.protagonistLimitBonusCritical;
  const useWeaponCritical = weaponCritical && critical !== undefined;
  const useLimitBonusCritical = lbCritical && limitBonusCritical !== undefined;
  const selectedCritical = useLimitBonusCritical
    ? useWeaponCritical
      ? limitBonusCritical.combinedWithWeaponSkill
      : limitBonusCritical
    : useWeaponCritical
      ? critical
      : undefined;
  const distribution = selectedCritical?.damageDistribution ?? body;

  values["body-icon"] =
    selectedCritical === undefined
      ? "◇"
      : `×${numberFormat.format(selectedCritical.damageMultiplier ?? selectedCritical.criticalDamageMultiplier)}`;
  const damage = selectedCritical?.nominalDamage ?? body.nominalDamage;
  values["body-expected"] = formatDamage(damage);
  values["body-range"] =
    `${formatDamage(distribution.minimumDamage)} — ${formatDamage(distribution.maximumDamage)}`;
  const bodyNotes = [];
  if (selectedCritical !== undefined) {
    if (useWeaponCritical) {
      bodyNotes.push(`武器 ${numberFormat.format(critical.effectiveWeaponSkillCriticalRatePercent)}%`);
      if (critical.overcriticalDamageDisplayPercent > 0) {
        bodyNotes.push(
          `オーバースキル・クリティカル ${numberFormat.format(critical.overcriticalDamageDisplayPercent)}%`,
        );
      }
    }
    if (useLimitBonusCritical) bodyNotes.push("主人公LBは選択項目がすべて発動した場合");
  }
  const supplementalDamage = result.otherWeaponSkills?.supplementalDamage?.effectiveAmount ?? 0;
  if (result.issues?.includes("supplemental-damage-enemy-hp-cap-unresolved")) bodyNotes.push("敵最大HP未入力のため固定与ダメは上限値");
  if (supplementalDamage > 0) bodyNotes.push(`約定等の固定与ダメ +${formatDamage(supplementalDamage)}`);
  const accuracy = result.otherWeaponSkills?.debuffSuccess;
  if (accuracy) bodyNotes.push(`弱体成功率 +${accuracy.effectivePercent}%`);
  const types = result.activeWeaponSkillTypes;
  if (types) bodyNotes.push(`発動スキル ${types.estimated ? "推定" : "指定"}${types.count}種類（15種類以上でヴァリュアブル）`);
  if (result.normalAttackSkillFrames?.neutralFoe?.effectivePercent)
    bodyNotes.push(`威烈 +${result.normalAttackSkillFrames.neutralFoe.effectivePercent}%`);
  if (result.multiattackSupplements) {
    const hits = result.multiattackSupplements;
    bodyNotes.push(`誓約 2/3/4打目の加算 ${hits.map((s: Payload) => formatDamage(s.normal)).join("/")}`);
    if (hits.some((s: Payload) => s.normal !== s.critical))
      bodyNotes.push(`クリティカル時 ${hits.map((s: Payload) => formatDamage(s.critical)).join("/")}`);
  }
  const triple = result.weaponSwings?.triple;
  if (triple) {
    const hits = triple.map((s: Payload) => s.split);
    const echoes = triple.map((s: Payload) => s.pursuitPercent);
    if (new Set(hits).size > 1) bodyNotes.push(`TA分割 ${hits.join("/")}hit`);
    if (echoes.some((value: number) => value > 0)) bodyNotes.push(`TA時の武器追撃 ${echoes.join("/")}％`);
  }
  values["body-note"] = bodyNotes.join("・");

  const hp = result.protagonistHp;
  values["display-hp"] = formatDamage(hp?.baseHp);
  values["display-attack"] = formatDamage(result.attackPower?.baseAttack);
  values["protagonist-hp"] = hp === undefined ? "—" : formatDamage(hp.hp);
  if (hp === undefined) {
    values["protagonist-hp-note"] = "主人公HPが未設定です";
  } else {
    const notes = [`基礎HP ${formatDamage(hp.baseHp)}`];
    if (hp.weaponSkillHpPercent > 0) {
      notes.push(`武器スキル +${numberFormat.format(hp.weaponSkillHpPercent)}%`);
    }
    if (hp.hpOverskillPercent !== undefined)
      notes.push(`武器400%上限・HPオーバースキル ${numberFormat.format(hp.hpOverskillPercent)}%`);
    if (hp.weaponHpReductionPercent)
      notes.push(
        `武器HP減少 ${hp.effectiveWeaponHpReductionPercent}%（合計 ${hp.weaponHpReductionPercent}%・別乗算）`,
      );
    if (hp.summonAuraPercent !== 0) {
      notes.push(`召喚石加護 ${numberFormat.format(hp.summonAuraPercent)}%`);
    }
    if ((hp.summonAuraFlatHp ?? 0) > 0) {
      notes.push(`召喚石固定HP +${formatDamage(hp.summonAuraFlatHp)}`);
    }
    if (hp.otherHpPercent) notes.push(`リング・オブ・デス +${numberFormat.format(hp.otherHpPercent)}%（暫定）`);
    if (
      hp.weaponSkillHpPercent === 0 &&
      hp.summonAuraPercent === 0 &&
      !hp.weaponHpReductionPercent &&
      !hp.otherHpPercent &&
      (hp.summonAuraFlatHp ?? 0) === 0
    ) {
      notes.push("補正なし");
    }
    if (hp.issues.includes("fractional-rounding-unresolved")) notes.push("端数処理は暫定");
    if (hp.issues.includes("hp-reduction-unverified")) notes.push("HP減少の計算枠・丸めは要検証");
    if (hp.issues.includes("weapon-skill-hp-baseline-unresolved")) notes.push("基礎HPの基準は要検証");
    values["protagonist-hp-note"] = notes.join("・");
  }

  const criticalRate = critical?.weaponSkillCriticalRatePercent ?? 0;
  const limitBonusRates = limitBonusCritical?.sources.map((source: Payload) => source.triggerRatePercent) ?? [];
  values["critical-rate"] =
    [
      ...(criticalRate === 0 ? [] : [`武器 ${numberFormat.format(criticalRate)}%`]),
      ...(limitBonusRates.length === 0
        ? []
        : [`LB ${limitBonusRates.map((rate: number) => numberFormat.format(rate)).join("/")}%`]),
    ].join(" / ") || "0%";
  values["critical-rate-note"] =
    critical === undefined && limitBonusCritical === undefined
      ? "現在の敵属性では発動なし"
      : "武器枠と主人公LBは独立抽選・有利属性時";

  const multiattack = result.multiattackRates;
  values["da-rate"] = `${numberFormat.format(multiattack.doubleAttackRatePercent)}%`;
  values["ta-rate"] = `${numberFormat.format(multiattack.tripleAttackRatePercent)}%`;
  const multiattackNotes = [];
  if (multiattack.issues.includes("job-base-rate-unresolved")) multiattackNotes.push("ジョブ基礎率未解決");
  if (multiattack.issues.includes("character-effects-unresolved")) multiattackNotes.push("キャラ効果未反映");
  if (multiattack.issues.includes("battle-buffs-unresolved")) multiattackNotes.push("バトル中バフ未反映");
  values["multiattack-rate-note"] =
    multiattackNotes.length === 0 ? "ジョブ・武器スキル" : multiattackNotes.join("・");

  const otherSkills = result.otherWeaponSkills;
  const incoming = result.incomingDamage;
  values["protagonist-defense-rate"] =
    incoming === undefined ? "—" : `${incoming.defensePercent < 0 ? "" : "+"}${numberFormat.format(incoming.defensePercent)}%`;
  values["protagonist-defense-note"] = "ジョブ・コンプリート・LB・大事なもの";
  if (incoming && (incoming.weaponDefensePercent > 0 || incoming.summonDefensePercent > 0 || incoming.weaponDefenseDownPercent)) {
    const defense = [`基礎 +${numberFormat.format(incoming.baseDefensePercent)}%`];
    if (incoming.weaponDefensePercent > 0) defense.push(`武器スキル +${numberFormat.format(incoming.weaponDefensePercent)}%`);
    if (incoming.summonDefensePercent > 0) defense.push(`召喚石 +${numberFormat.format(incoming.summonDefensePercent)}%`);
    if (incoming.weaponDefenseDownPercent) defense.push(`血怒 ×${numberFormat.format((100 - incoming.weaponDefenseDownPercent) / 100)}`);
    values["protagonist-defense-note"] = defense.join("・");
  }
  values["incoming-damage"] = incoming === undefined ? "—" : formatDamage(incoming.nominalDamage);
  values["incoming-damage-note"] =
    incoming === undefined
      ? "敵攻撃10,000・乱数範囲 —"
      : `敵攻撃 ${numberFormat.format(incoming.enemyAttack)}・${formatDamage(incoming.minimumDamage)} — ${formatDamage(incoming.maximumDamage)}・属性軽減 ${numberFormat.format(incoming.effectiveElementalDamageReductionPercent)}%`;
  if (incoming?.rampartReductionPercent)
    values["incoming-damage-note"] += `・ランパート ${incoming.rampartReductionPercent}%軽減`;
  if (incoming?.overdriveReductionPercent)
    values["incoming-damage-note"] += `・OD軽減 ${incoming.overdriveReductionPercent}%`;
  if (result.issues?.includes("weapon-base-defense-unresolved")) {
    values["protagonist-defense-note"] = values["incoming-damage-note"] = "血怒の低下量が100%以上のため防御値未確定";
  }
  const abilityDamage = result.abilityDamage;
  values["ability-damage-prediction"] =
    abilityDamage === undefined
      ? "—"
      : `${formatDamage(abilityDamage.damageDistribution.minimumDamage)} — ${formatDamage(abilityDamage.damageDistribution.maximumDamage)}`;
  values["ability-damage-note"] =
    abilityDamage === undefined
      ? "アーマーブレイク・計算対象外"
      : `減衰適用（暫定）・アビダメ +${numberFormat.format(abilityDamage.abilityDamageUpPercent)}%（LB +${numberFormat.format(abilityDamage.limitBonusPercent)}%）・アビ上限 +${numberFormat.format(abilityDamage.damageCapUpPercent)}%（LB +${numberFormat.format(abilityDamage.limitBonusDamageCapUpPercent)}%）・固定 +${formatDamage(abilityDamage.supplementalDamagePerHit)}`;
  values["damage-dealt-rate"] = `+${numberFormat.format(otherSkills.damageDealt.effectivePercent)}%`;
  values["damage-dealt-note"] = "武器スキル・加護後／減衰後段（ダメージ上限は未解決）";
  values["healing-cap-rate"] = `+${numberFormat.format(otherSkills.healingCap.effectivePercent)}%`;
  values["healing-cap-note"] =
    otherSkills.healingCap.uncappedPercent > otherSkills.healingCap.effectivePercent
      ? `合計 ${numberFormat.format(otherSkills.healingCap.uncappedPercent)}%・上限100%適用`
      : "スキルによるHP回復の上限・合算上限100%";
  values["debuff-resistance-rate"] = `+${numberFormat.format(otherSkills.debuffResistance.effectivePercent)}%${otherSkills.petrificationImmune ? "・石化無効" : ""}`;
  values["debuff-resistance-note"] =
    `成功率100%の弱体を受ける確率 ${numberFormat.format(otherSkills.incomingDebuffSuccessRateAt100Percent)}%（暫定）`;
  const comparison = {
    damage: damage as number,
    hp: hp?.hp as number | undefined,
    critical: criticalRate as number,
    da: multiattack.doubleAttackRatePercent as number,
    ta: multiattack.tripleAttackRatePercent as number,
  };
  return { values, criticalMode: selectedCritical !== undefined, comparison };
}
