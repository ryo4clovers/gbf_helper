// 2026-12-28 に確認。二次資料で未実装と明記された武器と、個別指定の5本を除外。
// 他の武器は入手不可・未実装の推測だけでは除外しない。実装が確認できたら再評価する。
export const excludedWeaponIds = new Set([
  "1020001000", // バスターソード https://gbf.wiki/Buster_Sword
  "1020500400", // サーペンタイン https://gbf.wiki/Serpentine
  "1030001000", // ティソーナ https://gbf.wiki/Tizona
  "1030100400", // パナバス https://gbf.wiki/Panabas

  // 個別指定。未実装・開発用データかは未確認。
  "1020100100", // ククリ https://gbf.wiki/Kukri
  "1030300400", // ブージ https://gbf.wiki/Bhuj
  "1030300500", // ジャッドバラアクス https://gbf.wiki/Jedburgh_Axe
  "1030500700", // レグロン https://gbf.wiki/Regulon
  "1030600300", // 乾坤圏 https://gbf.wiki/Circle_of_Life_and_Death
]);
