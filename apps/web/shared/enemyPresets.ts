// 提供されたクエスト画像のファイル名。戦闘中の enemy_id とは区別する。
export const enemyPresetGroups = [
  { label: "マグナHL", enemies: [
    { imageId: "300441", name: "ティアマト・マグナHL", elementCodes: ["4"] },
    { imageId: "300491", name: "コロッサス・マグナHL", elementCodes: ["1"] },
    { imageId: "300511", name: "リヴァイアサン・マグナHL", elementCodes: ["2"] },
    { imageId: "300531", name: "ユグドラシル・マグナHL", elementCodes: ["3"] },
    { imageId: "300561", name: "シュヴァリエ・マグナHL", elementCodes: ["5"] },
    { imageId: "300581", name: "セレスト・マグナHL", elementCodes: ["6"] },
  ] },
  { label: "マグナII", enemies: [
    { imageId: "303151", name: "シヴァHL", elementCodes: ["1"] },
    { imageId: "303161", name: "エウロペHL", elementCodes: ["2"] },
    { imageId: "303171", name: "ブローディアHL", elementCodes: ["3"] },
    { imageId: "303181", name: "グリームニルHL", elementCodes: ["4"] },
    { imageId: "303191", name: "メタトロンHL", elementCodes: ["5"] },
    { imageId: "303221", name: "アバターHL", elementCodes: ["6"] },
  ] },
  { label: "マグナIII", enemies: [
    { imageId: "305601", name: "ティアマト・アウラマグナHL", elementCodes: ["4"] },
    { imageId: "305611", name: "コロッサス・イラマグナHL", elementCodes: ["1"] },
    { imageId: "305631", name: "リヴァイアサン・マレマグナHL", elementCodes: ["2"] },
    { imageId: "305641", name: "ユグドラシル・アルボスマグナHL", elementCodes: ["3"] },
    { imageId: "305591", name: "シュヴァリエ・クレドマグナHL", elementCodes: ["5"] },
    { imageId: "305621", name: "セレスト・アーテルマグナHL", elementCodes: ["6"] },
  ] },
  { label: "六竜", enemies: [
    { imageId: "305191", name: "ウィルナスHL", elementCodes: ["1"] },
    { imageId: "305201", name: "ワムデュスHL", elementCodes: ["2"] },
    { imageId: "305211", name: "ガレヲンHL", elementCodes: ["3"] },
    { imageId: "305221", name: "イーウィヤHL", elementCodes: ["4"] },
    { imageId: "305231", name: "ル・オーHL", elementCodes: ["5"] },
    { imageId: "305241", name: "フェディエルHL", elementCodes: ["6"] },
  ] },
  { label: "エニアド", enemies: [
    { imageId: "305321", name: "アトゥムHL", elementCodes: ["1"] },
    { imageId: "305331", name: "テフヌトHL", elementCodes: ["2"] },
    { imageId: "305341", name: "ベンヌHL", elementCodes: ["3"] },
    { imageId: "305351", name: "ラーHL", elementCodes: ["4"] },
    { imageId: "305361", name: "ホルスHL", elementCodes: ["5"] },
    { imageId: "305371", name: "オシリスHL", elementCodes: ["6"] },
  ] },
  { label: "マリス・メナス", enemies: [
    { imageId: "303241", name: "ティアマト・マリスHL", elementCodes: ["4"] },
    { imageId: "305151", name: "リヴァイアサン・マリスHL", elementCodes: ["2"] },
    { imageId: "305251", name: "フロネシスHL", elementCodes: ["3"] },
    { imageId: "305271", name: "シュヴァリエ・マリスHL", elementCodes: ["5"] },
    { imageId: "305291", name: "アニマ・アニムス・コアHL", elementCodes: ["6"] },
    { imageId: "305481", name: "レギオン・ヴォイドHL", elementCodes: ["1"] },
  ] },
  { label: "禁禍（18人）", enemies: [
    { imageId: "305711", name: "禁栄：ベルメルヴォルク", elementCodes: ["1"] },
    { imageId: "305721", name: "禁命：ニフイヴィンテ", elementCodes: ["2"] },
    { imageId: "305731", name: "禁望：ナロフィルミダス", elementCodes: ["3"] },
    { imageId: "305741", name: "禁破：マクタンマカル", elementCodes: ["4"] },
    { imageId: "305751", name: "禁知：パパルクルヴァ", elementCodes: ["5"] },
    { imageId: "305761", name: "禁聖：ザマルヴォッチ", elementCodes: ["6"] },
  ] },
  { label: "禁禍HARD（6人）", enemies: [
    { imageId: "305771", name: "禁栄：ベルメルヴォルク(HARD)", elementCodes: ["1"] },
    { imageId: "305781", name: "禁命：ニフイヴィンテ(HARD)", elementCodes: ["2"] },
    { imageId: "305811", name: "禁知：パパルクルヴァ(HARD)", elementCodes: ["5"] },
    { imageId: "305821_2", name: "禁聖：ザマルヴォッチ(HARD)", elementCodes: ["6"] },
  ] },
  { label: "レヴァンス", enemies: [
    { imageId: "305381", name: "ムゲンHL", elementCodes: ["1"] },
    { imageId: "305391", name: "ディアスポラHL", elementCodes: ["2"] },
    { imageId: "305401", name: "ジークフリートHL", elementCodes: ["3"] },
    { imageId: "305411", name: "シエテHL", elementCodes: ["4"] },
    { imageId: "305421", name: "コスモスHL", elementCodes: ["5"] },
    { imageId: "305431", name: "アガスティアHL", elementCodes: ["6"] },
  ] },
  { label: "試練", enemies: [
    { imageId: "305661", name: "武極の試練", elementCodes: ["5"] },
    { imageId: "305671", name: "魔星の試練", elementCodes: ["1"] },
    { imageId: "305681", name: "神匠の試練", elementCodes: ["3"] },
  ] },
  { label: "★4マルチバトル", enemies: [
    { imageId: "303231", name: "黄龍・黒麒麟HL", elementCodes: ["5", "6"] },
    { imageId: "303271", name: "ダーク・ラプチャー", elementCodes: ["7"] },
    { imageId: "303291", name: "四大天司HL", elementCodes: ["3", "4", "1", "2"] },
    { imageId: "305171", name: "リンドヴルムHL", elementCodes: ["7"] },
  ] },
  { label: "★6マルチバトル", enemies: [
    { imageId: "301061", name: "邂逅、黒銀の翼HL", elementCodes: ["6"] },
    { imageId: "303251", name: "崩天、虚空の兆", elementCodes: ["5"] },
    { imageId: "305161", name: "降臨、調停の翼HL", elementCodes: ["7"] },
    { imageId: "303141", name: "神撃、究極の竜HL", elementCodes: ["7"] },
  ] },
  { label: "★7マルチバトル", enemies: [
    { imageId: "303281", name: "ダーク・ラプチャー(HARD)", elementCodes: ["7"] },
    { imageId: "305181", name: "バース・オブ・ニューキング", elementCodes: ["7"] },
    { imageId: "305281", name: "狡知の堕天司", elementCodes: ["7"] },
    { imageId: "305571", name: "ザ・ワールドHL", elementCodes: ["7"] },
  ] },
  { label: "★8マルチバトル", enemies: [
    { imageId: "305311", name: "神撃せし蒼き究極の竜", elementCodes: ["7"] },
  ] },
  { label: "★9マルチバトル", enemies: [
    { imageId: "305491", name: "天元たる六色の理", elementCodes: ["7"] },
    { imageId: "305581", name: "ダーク・ラプチャー・ゼロ", elementCodes: ["7"] },
  ] },
  { label: "その他のHL", enemies: [
    { imageId: "300471", name: "ローズクイーン討伐戦HL", elementCodes: ["4"] },
  ] },
];

const presets = enemyPresetGroups.flatMap(group => group.enemies);

export function enemyPresetById(imageId: string) {
  return presets.find(enemy => enemy.imageId === imageId);
}

export function findEnemyPreset(name: string, elementCode: string) {
  const normalized = name.normalize("NFKC").trim();
  return presets.find(enemy => enemy.name.normalize("NFKC") === normalized && enemy.elementCodes.includes(elementCode));
}
