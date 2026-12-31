// Ordered command pairs. Keep distinct keys for the two dark spells.
// https://granbluefantasy.com/ja/news/p20834/ and https://gbf.wiki/Runeslayer
export interface AbilityCommand {
  key: string;
  name: string;
  element?: number;
  multiplier?: number;
  maximum?: number;
  cost?: number;
  circles?: [number, number];
  consumeCircle?: number;
  cocktail?: "singed" | "glaciate" | "toxicosis" | "shock";
}
const ninjutsu: AbilityCommand[] = [
  { key: "↑↑", name: "火遁", element: 1 }, { key: "↑←", name: "始計" }, { key: "↑↓", name: "縮地" },
  { key: "↑→", name: "雷迅", element: 5 }, { key: "←↑", name: "空蝉" },
  { key: "←←", name: "水遁", element: 2 }, { key: "←↓", name: "毒遁", multiplier: 2 }, { key: "←→", name: "呪縛", element: 6 },
  { key: "↓↑", name: "虎眼" }, { key: "↓←", name: "活殺", cost: 50 }, { key: "↓↓", name: "土遁", element: 3 },
  { key: "↓→", name: "蛍火" }, { key: "→↑", name: "千鳥" }, { key: "→←", name: "哀車" }, { key: "→↓", name: "狸退" }, { key: "→→", name: "風遁", element: 4 },
];
const spells: AbilityCommand[] = [
  { key: "↑↑", name: "ファイアソード", element: 1 }, { key: "↑←", name: "フレアセイバー", consumeCircle: 1 },
  { key: "↑↓", name: "ラーヴァシールド" }, { key: "↑→", name: "サンダーソード", element: 5 }, { key: "←↑", name: "フリーズバインド", consumeCircle: 2, element: 2, multiplier: 4 },
  { key: "←←", name: "アイスソード", element: 2 }, { key: "←↓", name: "ダークソード", element: 6 },
  { key: "←→", name: "アクアヒール" }, { key: "↓↑", name: "エレメンタルブレイク" },
  { key: "↓←", name: "クリアソル" }, { key: "↓↓", name: "アースソード", element: 3 },
  { key: "↓→", name: "ブラックサンド", consumeCircle: 3, element: 3, multiplier: 4 }, { key: "→↑", name: "ヒートウィンド" },
  { key: "→←", name: "ハイドラフト" }, { key: "→↓", name: "エナジーガスト", consumeCircle: 4 }, { key: "→→", name: "ウィンドソード", element: 4 },
];
// Trial battles use per-battle counts only. Never touch the player's inventory.
export const secretGear: AbilityCommand[] = [
  { key: "slow", name: "スロウパウダー", maximum: 10 },
  { key: "knife", name: "ルーンナイフ", maximum: 10, multiplier: 3 },
  { key: "smoke", name: "白煙弾", maximum: 10 },
  { key: "smokeAll", name: "白煙弾＋", maximum: 10 },
  { key: "coat", name: "ツイルコート", maximum: 5 },
  { key: "morale", name: "モラールショット", maximum: 20 },
  { key: "throwingKnife", name: "投げナイフ", maximum: 10, multiplier: 5 },
  { key: "leiomano", name: "レイオマノ", maximum: 10 },
  { key: "adrenal", name: "アドレナル", maximum: 5 },
  { key: "refrain", name: "リフレイン", maximum: 2 },
  { key: "medicine", name: "治療具", maximum: 10 },
  { key: "medicineAll", name: "治療具＋", maximum: 5 },
  { key: "nightcoat", name: "ナイトコート", maximum: 10 },
  { key: "assassinBlade", name: "アサシンブレード", maximum: 10 },
  { key: "wellfall", name: "ウェルフォール", maximum: 5 },
  { key: "runners", name: "ランナーズハイ＋", maximum: 3 },
  { key: "apocrypha", name: "アポクリファ＋", maximum: 3 },
  { key: "overpower", name: "オーバーパワー", maximum: 3 },
  { key: "fireCocktail", name: "ファイアカクテル", maximum: 10, multiplier: 5, cocktail: "singed" },
  { key: "frostCocktail", name: "フロストカクテル", maximum: 10, multiplier: 5, cocktail: "glaciate" },
  { key: "poisonCocktail", name: "ポイズンカクテル", maximum: 10, multiplier: 5, cocktail: "toxicosis" },
  { key: "electricCocktail", name: "エレキカクテル", maximum: 10, multiplier: 5, cocktail: "shock" },
  { key: "paralysisNeedle", name: "麻酔針", maximum: 3 },
  { key: "sleepNeedle", name: "催眠針", maximum: 3 },
  { key: "stoneNeedle", name: "石化針", maximum: 2 },
  { key: "autophagon", name: "自壊因子", maximum: 1 },
  { key: "extinction", name: "滅尽の覇気", maximum: 1 },
  { key: "drachenschild", name: "ドラッフェン・シルト", maximum: 1 },
  { key: "agastia", name: "帝骸結晶", maximum: 1 },
  { key: "spada", name: "イルジオーネ・スパーダ", maximum: 1, multiplier: 1 },
  { key: "equilibrium", name: "均衡の飛刃", maximum: 1 },
  { key: "daggerBreak", name: "キリングダガー・B", maximum: 5 },
  { key: "daggerOD", name: "キリングダガー・OD", maximum: 5 },
  ...["ファイア","ウォータ","アース","ウィンド","ライト","ダーク"].map((name,i) => ({
    key: "linen" + (i + 1), name: "リネンコート・" + name, maximum: 10,
  })),
  { key: "burstSoul", name: "バーストソウル", maximum: 3 },
  { key: "burstSoulPlus", name: "バーストソウル＋", maximum: 3 },
  { key: "runnerBase", name: "ランナーズハイ", maximum: 5 },
  { key: "apocryphaBase", name: "アポクリファ", maximum: 3 },
  { key: "blowgun", name: "ブローガン", maximum: 10 },
  { key: "stimulant", name: "興奮剤", maximum: 10 },
  { key: "sedative", name: "鎮静剤", maximum: 10 },
];

export function secretGearWeapon(weaponId?: string) {
  if (weaponId && /^104011(?:1[6-9]|2[01])00$/.test(weaponId)) return "garrote";
  if (weaponId && /^104010(?:5[5-9]|6[0-2])00$/.test(weaponId)) return "misericorde";
}

export function gearLimit(maximum: number, weaponId?: string) {
  return maximum + Number(secretGearWeapon(weaponId) === "garrote");
}

export function gearSlotAvailable(spent: Record<string, number> | undefined, key: string) {
  return !spent || Object.hasOwn(spent, key) || Object.keys(spent).length < 8;
}

export const commandOptions: Partial<Record<string, AbilityCommand[]>> = {
  "203891": [
    { key: "英傑", name: "即奥義・奥義再発動と奥義性能UP" },
    { key: "戦神", name: "再攻撃・確定TA・攻撃大幅UP" },
  ],
  "7500": [1000,3000,10000].map(n => ({ key: String(n), name: n.toLocaleString("ja-JP") + "ルピ（シミュレーション）" })),
  "202471": [
    { key: "火・水", name: "強化2個消去・全体回復・弱体2T短縮", circles: [0,1] },
    { key: "土・風", name: "全体弱体無効・被ダメージ無効・ディスペルガード", circles: [2,3] },
    { key: "光・闇", name: "全体TA・クリティカル・上限・通常増幅", circles: [4,5] },
  ],
  "202801": [
    { key: "拡散", name: "確定TA・3分割／ゲージ上昇量DOWN" },
    { key: "重撃", name: "クリティカル・会心／連撃率DOWN" },
    { key: "病魔", name: "通常後に累積弱体／防御DOWN" },
  ],
  "ex1-ninja:fixed:1": ninjutsu, "ex2-magic-warrior:fixed:1": spells,
  "ex1-assassin:fixed:1": secretGear, "ex2-tormentor:fixed:1": secretGear, "202631": secretGear,
};
