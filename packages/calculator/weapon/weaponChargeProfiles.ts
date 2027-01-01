import { secretGearWeapon } from "../protagonist/abilityCommands.js";
import { fixedJobWeapon, classFiveWeapon, emblemWeapon, forgedWeapon, isFreikugel, isWasserspeier } from "../protagonist/weaponAbilityActions.js";
import { PROVISIONAL_STANDARD_DAMAGE_ATTENUATION_PROFILES as TABLES } from "../damage/common/damageAttenuationCalculator.js";

// Ougi stages are independent from level-based skill unlocks.
const massiveChargeWeapons = {
  "1040105400": ["ブルー・ローゼス", "Love_Eternal", "love"],
  "1040108200": ["スカイデパーチャー", "Reunion", "reunion"],
  "1040502500": ["ナバルストライク", "Benedia", "benedia"],
  "1040504300": ["アブス・スコルピオン", "AK-4A", "ak"],
  "1040612700": ["崩天烈火", "Fist_of_Destruction", "fist"],
  "1040708700": ["冥助の破弓", "Taisai_Spirit_Bow", "taisai"],
  "1040814500": ["ミディエイション・レイ", "Harmonia", "harmonia"],
} as const;

const tiamatOmega: Readonly<Record<string, string>> = {
  "1040201500": "Glaive", "1040300900": "Amood", "1040502600": "Bolt", "1040600500": "Gauntlet",
};

export function resolveWeaponChargeAttack(main?: { masterId: string; level?: number; uncapLevel?: number }) {
  if (main && Object.hasOwn(massiveChargeWeapons, main.masterId)) {
    const [name, page, effect] = massiveChargeWeapons[main.masterId as keyof typeof massiveChargeWeapons];
    const stage = main.uncapLevel ?? ((main.level ?? 1) > 100 ? 4 : (main.level ?? 1) > 80 ? 3 : 0);
    if (stage > 4) return;
    const plus = stage === 4;
    const chargeBuff = effect === "love" || effect === "reunion" || effect === "benedia" || effect === "taisai"
      ? effect + (plus ? "-plus" : "") : undefined;
    return { id: main.masterId, name: name + (plus ? "＋＋" : stage === 3 ? "＋" : ""),
      multiplier: plus ? 5 : stage === 3 ? 4.5 : 4, attenuation: TABLES.chargeAttackMassive,
      effect, plus, chargeBuff, source: "https://gbf.wiki/" + page };
  }
  if (main && Object.hasOwn(tiamatOmega, main.masterId)) {
    // Pre-import snapshots may lack a stage. Only infer what the level requires.
    const level = main.level ?? 0;
    const stage = main.uncapLevel ?? (level > 150 ? 5 : level > 100 ? 4 : level > 80 ? 3 : 0);
    return { id: main.masterId, name: "トルネードディザスター" + (stage >= 4 ? "＋＋" : stage === 3 ? "＋" : ""),
      multiplier: stage >= 5 ? 5.5 : stage === 4 ? 4.5 : stage === 3 ? 4 : 3.5,
      attenuation: TABLES.chargeAttackMassive, chargeAttackDown: stage >= 4 ? "cyclonePlus" as const : "cyclone" as const,
      source: "https://gbf.wiki/Tiamat_" + tiamatOmega[main.masterId] + "_Omega" };
  }
  if (main && isFreikugel(main.masterId)) {
    const stage = main.uncapLevel ?? ((main.level ?? 0) > 150 ? 5 : (main.level ?? 0) > 100 ? 4 : 3);
    return { id: main.masterId, name: "命奪う弾丸" + (stage >= 4 ? "＋＋" : ""),
      multiplier: stage >= 5 ? 12.5 : stage === 4 ? 12 : 4.5,
      attenuation: stage < 4 ? TABLES.chargeAttackMassive : {
        id: "freikugel-unworldly", name: "命奪う弾丸・標準表1.4倍の候補",
        lines: TABLES.chargeAttackMassive.lines.map(line => ({ ...line, threshold: Math.round(line.threshold * 1.4) })) },
      source: "https://gbf.wiki/Freikugel" };
  }
  if (main?.masterId === "1040118000") {
    const stage = main.uncapLevel ?? ((main.level ?? 0) > 150 ? 5 : (main.level ?? 0) > 100 ? 4 : 0);
    if (stage !== 4 && stage !== 5) return;
    return { id: main.masterId, name: stage === 5 ? "真・焔光焼尽" : "焔光焼尽",
      multiplier: stage === 5 ? 5.5 : 4.5, chargeBuff: "mitrah-ca",
      attenuation: TABLES.chargeAttackMassive, source: "https://gbf.wiki/Exo_Maitrah_Karuna" };
  }
  if (main?.masterId === "1040409500" && (main.uncapLevel ?? 3) === 3) {
    return { id: main.masterId, name: "ドミネイションフレア", multiplier: 4.5, effect: "rose-wand" as const,
      attenuation: TABLES.chargeAttackMassive, source: "https://kikumarogaming.com/granbluefantasy-rose-crystal-wand/" };
  }
  if (main?.masterId === "1040805100") {
    const stage = main.uncapLevel ?? ((main.level ?? 0) > 100 ? 4 : 3);
    if (stage !== 3 && stage !== 4) return;
    return { id: main.masterId, name: "四象天神之一矢・南朱" + (stage === 4 ? "＋＋" : ""),
      multiplier: stage === 4 ? 4.5 : 4, chargeBuff: "zhuque-lyrewings",
      attenuation: TABLES.chargeAttackMassive, source: "https://gbf.wiki/Zhuque_Lyrewings" };
  }
  if (main?.masterId === "1040705200") {
    const stage = main.uncapLevel ?? ((main.level ?? 0) > 100 ? 4 : (main.level ?? 0) > 80 ? 3 : 0);
    return { id: main.masterId, name: "インドラの矢" + (stage >= 4 ? "＋＋" : stage === 3 ? "＋" : ""),
      multiplier: stage >= 4 ? 4.5 : stage === 3 ? 4 : 3.5, indraPlus: stage >= 4,
      attenuation: TABLES.chargeAttackMassive, source: "https://gbf.wiki/Indra%27s_Edge" };
  }
  if (main?.masterId === "1040422200") return { id: main.masterId, name: "狂風の獄＋＋",
    multiplier: 5.5, attenuation: TABLES.chargeAttackMassive, source: "https://gbf.wiki/Prayer_of_Grand_Gales" };
  const forged = forgedWeapon(main?.masterId);
  if (main && forged) {
    const { family, stage } = forged;
    const [title, page] = { ipetam: ["カウント・ゼロ","Ipetam"], nirvana: ["アカシックレコード","Nirvana"],
      keraunos: ["グランメティオール","Keraunos"], avenger: ["エクスハティオ","Avenger"],
      oliver: ["エテルネル・ルトゥール","Oliver"],
      gauntlet: ["一矢報いる烈火の揮い","Hellion_Gauntlet"],
      skofnung: ["マディストリーム","Skofnung"],
      murakumo: ["草薙","Murakumo"],
      muramasa: ["臨兵闘者皆陣列在前","Muramasa"],
      nebuchad: ["カルケミシュ","Nebuchad"],
      faust: ["コズミキコニス","Faust"],
      misericorde: ["ドゥーム","Misericorde"],
      arabesque: ["エンドレスワルツ","Arabesque"],
      soulDrum: ["魂神楽","Soul_Echoer"],
      proximo: ["クロス・エングレイブ","Proximo"],
      rosenbogen: ["ロッサ・エスペヒスモ","Rosenbogen"],
      langeleik: ["エンピレオ","Langeleik"], romulus: ["セレスティアルスター","Romulus_Spear"],
      kapilavastu: ["グレート・パニッシュメント","Kapilavastu"] }[family];
    const suffix = stage === "replica" ? "" : (family === "kapilavastu" || family === "misericorde") && stage !== "elemental"
      ? (stage === "ssr" ? "" : "＋") : stage === "ssr" ? "＋" : "＋＋";
    return { id: main.masterId, name: title + suffix, forged,
      multiplier: stage === "replica" ? 3.5 : stage === "ssr" ? 4.5 : 5, attenuation: TABLES.chargeAttackMassive,
      source: "https://gbf.wiki/" + page + { replica: "_Replica", ssr: "", rebuild: "_Rebirth", elemental: "_(Element)" }[stage] };
  }
  const emblem = emblemWeapon(main?.masterId);
  if (main && emblem) {
    const five = (main.uncapLevel ?? ((main.level ?? 0) > 150 ? 5 : 4)) >= 5;
    const [name, page] = { originalSin: ["変幻自在","Original_Sin"], helmwige: ["光芒一閃","Helmwige_(Earth)"],
      pilgrimage: ["報恩謝徳","Hallowed_Pilgrimage"], broom: ["乱雑無章","Lunatic_Broom"], tetra: ["別有天地","Tetrastreamer"],
      storyteller: ["光彩奪目","The_Storyteller"],
      belt: ["勇猛果断","Championship_Belt"],
      xiphos: ["英俊豪傑","Guardian%27s_Xiphos"],
      chanteuse: ["先斬後奏","Chanteuse_Angelique"],
      kaneshige: ["五輪剣","Unsigned_Kaneshige"],
      johnDoe: ["四宇和平","John_Doe_(Fire)"],
      rudolfina: ["アマルガメーション","Rudolfina"],
      helmholtz: ["微羽之操","Helmholtz"],
      syringe: ["黒白分明","Psycho_Syringe"],
      maverick: ["心堅石穿","Maverick"],
      demonic: ["天災地変","Demonic_Longstaff"], barrage: ["狂瀾怒濤","Berserker%27s_Barrage_(Fire)"] }[emblem];
    return { id: main.masterId, name,
      multiplier: five ? 5.5 : 5, attenuation: TABLES.chargeAttackMassive, classWeapon: emblem, five,
      source: "https://gbf.wiki/" + page };
  }
  const fixed = fixedJobWeapon(main?.masterId);
  if (main && fixed) {
    const [, , classWeapon, name, page] = fixed;
    return { id: main.masterId, name, multiplier: 5.5, attenuation: TABLES.chargeAttackMassive,
      classWeapon, five: true, source: "https://gbf.wiki/" + page };
  }
  const hero = classFiveWeapon(main?.masterId);
  const gear = secretGearWeapon(main?.masterId);
  if (main && gear === "garrote") {
    const stage = main.uncapLevel ?? ((main.level ?? 0) > 150 ? 5 : (main.level ?? 0) > 100 ? 4 : 3);
    return { id: main.masterId, name: "鬼気森然",
      multiplier: stage >= 5 ? 5.5 : stage >= 4 ? 5 : 4.5, attenuation: TABLES.chargeAttackMassive,
      classWeapon: gear, five: stage >= 5, source:
        "https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/170509" };
  }
  if (main && /^1040710[0-5]00$/.test(main.masterId)) {
    const five = (main.uncapLevel ?? ((main.level ?? 0) > 150 ? 5 : 4)) >= 5;
    return { id: main.masterId, name: "緑林白浪", multiplier: five ? 5.5 : 5, attenuation: TABLES.chargeAttackMassive,
      classWeapon: "sherwood" as const, five, source: "https://gbf.wiki/Sherwood_Bow" };
  }
  if (main && hero) {
    const five = (main.uncapLevel ?? ((main.level ?? 0) > 150 ? 5 : 4)) >= 5;
    const [name, page] = { norden: ["ノルデンスイング","Norden_Labrys"],
      sumo: ["破砕壊神撃","Sumo_ccw"], lux: ["ヴェンジェンス・ローゼズ","Lux_in_Tenebris"],
      guitarron: ["シエリト・リンド","Guitarron_del_Maestro"], cometa: ["マギア・マーレ","Cometa_Sica"],
      diadem: ["ダイアデム・クロゼ","Diadem_Moulinet"],
      ravdos: ["ペリストレフェタイ","Ouranosphaira_Ravdos"], reito: ["五相剋生","Onmyoji%27s_Reito"] }[hero];
    return { id: main.masterId, name, multiplier: five ? 5.5 : 5, attenuation: TABLES.chargeAttackMassive,
      classWeapon: hero, five, source: "https://gbf.wiki/" + page };
  }
  if (main && (main.level ?? 0) >= 150 && (isWasserspeier(main.masterId) || main.masterId === "1040016100")) {
    const wasser = isWasserspeier(main.masterId);
    const five = (main.uncapLevel ?? ((main.level ?? 0) > 150 ? 5 : 4)) >= 5;
    return { id: main.masterId, name: wasser ? "ヴァッサーシュパイアー奥義" : "ウシュムガル奥義",
      multiplier: five ? 5.5 : 5, attenuation: TABLES.chargeAttackMassive,
      source: wasser ? "https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/150388" : "https://gbf.wiki/Ushumgal" };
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
