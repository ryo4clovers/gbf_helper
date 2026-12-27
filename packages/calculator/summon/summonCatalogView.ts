import { loadIncrementalSummonCatalog, resolveCatalogSummonAura } from "./summonCatalog.js";
import { summonLevelCaps, transcendenceStages } from "./supportSummonLevels.js";
import type { SummonAuraEffectDefinition, SummonMasterCatalogEntry } from "../types/index.js";

// 召喚効果は表示専用。knowledge/summons 各記事と GameWith 431318（2026-12-27参照）。
const optimusCalls = new Map<string, { element: string; base: string; fourth?: string; fifth?: string; second: string }>([
  ["2040094000", { element: "火", base: "灼熱効果", fourth: "味方全体に逆境効果", second: "奥義ゲージUP(25%)" }],
  ["2040100000", { element: "水", base: "腐敗効果", fourth: "味方全体のTA確率15%UP", fifth: "味方全体のTA確率30%UP", second: "火属性ダメージ軽減" }],
  ["2040084000", { element: "土", base: "HPが0になるダメージに耐える", fourth: "味方全体にブロック効果", second: "与ダメージ上昇（最大3万・3ターン）" }],
  ["2040098000", { element: "風", base: "強化効果を1つ無効化", fourth: "味方全体の奥義ゲージUP(10%)", fifth: "味方全体の奥義ゲージUP(25%)", second: "味方全体の弱体効果を1つ回復" }],
  ["2040080000", { element: "光", base: "味方全体にバリア効果", second: "高揚効果" }],
  ["2040090000", { element: "闇", base: "睡眠効果", fourth: "味方全体の奥義ゲージ上昇量UP", second: "ランダムな弱体効果を2つ付与" }],
]);

function optimusCall(id: string, uncap: number, stage = 0) {
  const call = optimusCalls.get(id);
  if (!call) return undefined;
  const damage = uncap < 4 ? "ダメージ(特大)" : stage ? "8倍ダメージ" : "4倍ダメージ";
  return ["敵全体に" + call.element + "属性" + damage, call.base,
    uncap >= 5 ? call.fifth ?? call.fourth : uncap === 4 && call.fourth,
    stage >= 2 && call.second].filter(Boolean).join("/");
}

interface StageEffects {
  uncapLevel: number;
  transcendenceStage?: number;
  call?: string;
  mainAura: string;
  subAura?: string;
  provisional: boolean;
  mainOnly?: string;
}

function stageEffects(master: SummonMasterCatalogEntry) {
  const caps = summonLevelCaps(master);
  const defaultUncap = master.selectionDefaults?.uncapLevel ?? caps.length - 1;
  const stages: StageEffects[] = [];
  function add(uncapLevel: number, transcendenceStage?: number) {
    const isDefault = uncapLevel === defaultUncap && (uncapLevel !== 6 || transcendenceStage === 5);
    const call = isDefault ? master.callDescription : optimusCall(master.summonId, uncapLevel, transcendenceStage);
    const aura = resolveCatalogSummonAura(master, uncapLevel, undefined, transcendenceStage);
    if (aura.unregistered) return;

    // 神石ではメイン装備時限定の効果をサポート表示に含めない。
    const optimus = optimusCalls.has(master.summonId);
    const descriptions = (activation: string) => aura.auraEffects
      .filter(effect => "activation" in effect && effect.activation === activation)
      .map(effect => effect.description).join(" / ");
    // 一部の石は数値効果が未接続のため、サブ加護も説明文から表示する。
    const [main, sub] = aura.auraDescription.split(/(?:\s*\/\s*|。)(?:5凸)?サブ(?:加護)?(?:装備時、|[:：]\s*)?/);
    const mainAura = optimus ? descriptions("always") : main.replace(/^メイン[:：]\s*/, "");
    const subAura = optimus ? descriptions("sub-only").replaceAll("サブ装備時、", "")
      : sub === "は発動しない" ? undefined : sub ?? descriptions("sub-only");
    stages.push({ uncapLevel, transcendenceStage, call, mainAura, subAura: subAura || undefined,
      provisional: aura.verificationStatus === "下書き",
      mainOnly: optimus ? descriptions("main-only") || undefined : undefined });
  }
  caps.forEach((_, uncap) => {
    if (uncap === 6) transcendenceStages.forEach(stage => add(uncap, stage));
    else add(uncap);
  });
  return stages;
}

export interface SelectableSummonCatalogEntry {
  summonId: string;
  imageUrl: string;
  name: string;
  elementCode: string;
  rarityCode: string;
  auraName: string;
  auraDescription: string;
  auraEffects: SummonAuraEffectDefinition[];
  verificationStatus: "検証済み" | "下書き";
  supportSelectable: boolean;
  isOptimus: boolean;
  stageEffects: StageEffects[];
  levelStats?: {
    maximumLevel: number;
    points: Array<{ level: number; uncapLevel: number; attack: number; hp: number }>;
  };
  selectionDefaults?: {
    level: number;
    uncapLevel: number;
    plusMark: number;
    attack: number;
    hp: number;
  };
}

export interface SelectableSummonCatalog {
  schemaVersion: 1;
  summons: SelectableSummonCatalogEntry[];
}

/** Browser-safe view model. It contains master data only, never inventory data. */
export function createSelectableSummonCatalog(): SelectableSummonCatalog {
  const catalog = loadIncrementalSummonCatalog();
  const summons = [...catalog.summons.values()]
    .map(
      (summon): SelectableSummonCatalogEntry => ({
        summonId: summon.summonId,
        imageUrl: `/images/summon/${summon.summonId}.jpg`,
        name: summon.name,
        elementCode: summon.elementCode,
        rarityCode: summon.rarityCode,
        auraName: summon.auraName,
        auraDescription: summon.auraDescription,
        auraEffects: summon.auraEffects,
        verificationStatus: summon.verificationStatus,
        supportSelectable: summon.supportSelectable,
        isOptimus: optimusCalls.has(summon.summonId),
        stageEffects: stageEffects(summon),
        levelStats: summon.levelStats,
        selectionDefaults: summon.selectionDefaults,
      }),
    )
    .sort((left, right) => left.name.localeCompare(right.name, "ja"));
  return { schemaVersion: 1, summons };
}
