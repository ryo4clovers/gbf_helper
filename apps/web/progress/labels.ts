export const number = new Intl.NumberFormat("ja-JP");

export const elementLabels: Record<string, string> = {
  0: "属性可変",
  1: "火",
  2: "水",
  3: "土",
  4: "風",
  5: "光",
  6: "闇",
};
export const matrixLabels: Record<string, string> = {
  stats: "ステータス",
  main: "メイン加護",
  sub: "サブ加護",
  call: "召喚ダメージ",
};
export const matrixStatuses: Record<string, string> = {
  "○": "対応済み",
  "△": "一部対応",
  "×": "未対応",
  "？": "未確認",
  "―": "対象外",
};
