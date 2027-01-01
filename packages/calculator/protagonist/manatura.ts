// Source and uncertainties: calculator-current-spec.md, マナベリ (2026-12-31).
// The enhanced column is for Wizard Origin Lv20+. A missing element means the main weapon's element.
type Hit = readonly [multiplier: number, perHitCap: number];
interface Manatura {
  name: string;
  gauge: number;
  crests: number;
  element?: string;
  hits?: number;
  normal?: Hit;
  enhanced?: Hit;
}
function attack(name: string, gauge: number, crests: number, hits: number, normal: Hit, enhanced: Hit, element?: string): Manatura {
  return { name, gauge, crests, hits, normal, enhanced, element };
}
export const manatura = {
  burlona: { name: "ブルロネ", gauge: 0, crests: 0 },
  schalk: { name: "シャルク", gauge: 20, crests: 0 },
  leviathan: attack("リヴァイアサン・ミニステル",30,1,6,[1,73750],[1.5,100000]),
  yggdrasil: attack("ユグドラシル・ミニステル",30,1,4,[1,73750],[1.5,100000]),
  bahamut: attack("バハムート・ミニステル",75,3,8,[1,73750],[1.5,100000]),
  luwoh: { name: "ル・オー・ミニステル", gauge: 30, crests: 0 },
  mimic: { name: "ミニック", gauge: 0, crests: 0 },
  ouroboros: attack("ウロボロス・ミニステル",30,1,6,[1,111250],[1.5,135000]),
  europa: attack("エウロペ・ミニステル",30,1,3,[2,345000],[3,405000],"2"),
  wilnas: attack("ウィルナス・ミニステル",70,1,1,[12,1305000],[15,1610000],"1"),
  agastia: attack("アガスティア・ダブル",0,0,1,[1,170000],[1.5,215000]),
  rapture: attack("ダーク・ラプチャー・ダブル",30,1,1,[9,1025000],[12,1345000]),
  chacha: attack("チャチャゼロ",20,1,2,[1.5,170000],[2,235000]),
  perfida: attack("ペルフィード",30,1,3,[2,155000],[3,215000]),
  qilin: attack("黒麒麟・ダブル",40,1,5,[1,92500],[1.5,100000],"6"),
  coco: attack("ココ＆ミミ",33,0,2,[1,170000],[1.5,235000]),
  hexa: attack("天元たる六色の理・ダブル",100,5,6,[1.5,295000],[2,350000]),
  octavia: attack("絡繰オクタヴィアちゃん3.5号",40,1,4,[1.5,185000],[2,225000],"2"),
} satisfies Record<string, Manatura>;
export type ManaturaKey = keyof typeof manatura;
export const manaturaKeys = Object.keys(manatura) as [ManaturaKey, ...ManaturaKey[]];

export function manaSkill(key: ManaturaKey, wizard: boolean, level: number, evangeline: boolean) {
  const item: Manatura = manatura[key];
  const enhanced = wizard && level >= 20;
  const double = key === "chacha" && evangeline;
  const hit = enhanced ? item.enhanced : item.normal;
  return { key, name: item.name, enhanced, element: item.element, crests: item.crests,
    gauge: wizard ? 0 : item.gauge + (double ? 10 : 0),
    hits: (item.hits ?? 0) * (double ? 2 : 1), multiplier: hit?.[0] ?? 0, cap: hit?.[1] ?? 0 };
}
