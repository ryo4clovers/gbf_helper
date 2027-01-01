// IDs from free-slot-candidates.json and the existing job catalog's fixed-slot keys.
// A single use can qualify for multiple triggers (e.g. damage and dispel).
export interface WeaponAbilityAction {
  description?: string;
  actionId?: string;
  chargeCost?: number;
  initialTurn?: number;
  once?: boolean;
  cooldown: number;
  damage?: boolean;
  healing?: boolean;
  heal?: { percent: number; flat: number; cap: number; self?: boolean; additiveCrest?: boolean };
  chargeReady?: boolean;
  phalanxCut?: 50 | 70;
  requiredJob?: string;
  dispel?: boolean;
  fixedJob?: string;
  mainWeapon?: string;
  minimumLevel?: number;
}

// Fixed job slots can share an action ID with a free slot. Unknown and target-selection
// actions stay manual until both their battle implementation and category are known.
export const jobCategories: Partial<Record<string, "ダメージ" | "強化" | "弱体">> = {
  "class4-apsaras:fixed:1": "ダメージ", "class4-hound-dog:fixed:1": "ダメージ", "class4-relic-buster:fixed:1": "強化",
  "class4-shieldsworn:fixed:1": "強化",
  "203111": "強化", "202751": "強化",
  "203541": "強化",
  "202341": "強化", "202361": "強化",
  "202491": "強化", "202501": "強化",
  "4001": "ダメージ", "200761": "弱体", "201641": "強化",
  "202421": "ダメージ", "202441": "強化", "200121": "ダメージ", "202381": "強化",
  "202891": "強化",
  "202111": "ダメージ", "202141": "ダメージ", "202131": "強化", "203141": "ダメージ",
  "203131": "強化", "203161": "強化", "202291": "ダメージ", "202301": "弱体",
  "420": "強化", "200151": "強化",
  "203281": "ダメージ", "203301": "ダメージ", "203361": "ダメージ", "202991": "強化",
  "203001": "ダメージ", "203021": "強化", "203231": "強化", "203261": "強化",
  "200101": "ダメージ", "200181": "強化",
  "203681": "ダメージ", "203661": "強化", "203671": "強化", "202961": "ダメージ",
  "202981": "ダメージ", "202951": "強化", "202191": "強化", "202201": "強化",
  "202091": "強化",
  "202451": "強化", "202761": "ダメージ", "203091": "弱体", "203101": "強化",
  "204230": "強化",
  "203941": "強化", "203951": "ダメージ", "204061": "ダメージ", "204081": "強化",
  "204210": "ダメージ", "204220": "強化", "202941": "強化", "200131": "強化",
  "202531": "ダメージ", "202551": "強化", "202561": "強化", "202371": "ダメージ",
  "202391": "強化", "202321": "ダメージ", "203450": "ダメージ", "203461": "強化",
  "203471": "強化", "7110": "ダメージ", "202881": "ダメージ", "202311": "弱体",
  "203191": "ダメージ", "203181": "強化", "203211": "強化", "200401": "ダメージ",
  "202481": "ダメージ", "204071": "ダメージ", "202061": "強化", "200601": "強化",
  "3570": "強化", "1530": "弱体",
  "200891": "ダメージ", "200901": "ダメージ", "200911": "強化", "203391": "ダメージ",
  "203401": "強化", "203411": "強化", "9531": "強化", "202171": "ダメージ",
  "202231": "強化",
  "202251": "強化", "202261": "強化", "202271": "強化", "200691": "強化",
  "200701": "ダメージ", "202211": "ダメージ", "202221": "ダメージ",
  "203521": "ダメージ", "202621": "弱体", "202601": "ダメージ", "200651": "弱体",
  "202861": "ダメージ", "200861": "強化", "202841": "強化", "202851": "強化",
  "200931": "ダメージ", "200941": "ダメージ", "200951": "ダメージ", "203061": "ダメージ",
  "203031": "強化", "203041": "強化",
  "390": "強化", "6131": "強化", "203531": "強化", "200591": "強化",
  "202571": "強化", "202581": "強化",
  "201101": "ダメージ", "7228": "ダメージ",
  "200451": "強化", "200471": "強化", "7200": "強化", "202711": "強化",
  "200561": "ダメージ", "200511": "強化", "200521": "強化", "200541": "強化",
  "7211": "強化", "7216": "強化", "7221": "強化", "7222": "強化",
  "90": "強化", "612": "強化", "201701": "強化", "201711": "強化",
  "201721": "強化", "716": "強化", "5020": "弱体", "6009": "ダメージ",
  "200741": "強化", "202731": "ダメージ", "202741": "強化", "1910": "弱体",
  "702": "強化", "3327": "弱体", "3335": "強化", "200791": "強化",
  "203871": "ダメージ", "203435": "ダメージ", "203440": "強化", "203443": "弱体",
  "852": "弱体",
  "249": "強化", "608": "強化", "9532": "強化", "200111": "強化",
  "200801": "強化", "5061": "弱体",
  "2081": "ダメージ", "200811": "ダメージ", "201851": "ダメージ", "201871": "強化",
  "1520": "弱体", "7290": "弱体", "6220": "強化", "200091": "強化",
  "201661": "ダメージ",
  "ex1-sword-saint:fixed:1": "強化", "ex1-sword-saint:fixed:2": "強化", "ex1-sword-saint:fixed:3": "強化",
  "ex2-the-glory:fixed:1": "強化", "200021": "ダメージ", "200031": "強化", "200041": "強化",
  "ex1-gunslinger:fixed:1": "ダメージ", "ex1-gunslinger:fixed:2": "強化", "ex1-gunslinger:fixed:3": "強化",
  "ex2-soldier:fixed:1": "ダメージ", "200581": "ダメージ", "202591": "強化",
  "200431": "強化", "200641": "強化", "200411": "強化",
  "ex1-mechanic:fixed:1": "強化", "ex1-mechanic:fixed:2": "ダメージ", "ex1-mechanic:fixed:3": "強化",
  "class4-yamato:fixed:1": "ダメージ",
  "class5-king:fixed:1": "強化", "class5-onmyoji:fixed:1": "強化", "class5-mariachi:fixed:1": "強化",
  "class5-boogeyman:fixed:1": "ダメージ", "class5-sumahihito:fixed:1": "強化",
  "ex1-kenja:fixed:1": "強化", "ex2-black-cat-sorcerer:fixed:1": "強化",
  "7300": "強化", "200061": "強化", "200071": "強化", "200081": "弱体",
  "ex1-dancer:fixed:1": "強化", "ex2-masquerade:fixed:1": "強化", "9554": "強化", "9555": "強化",
  "200171": "強化", "201021": "強化", "201031": "ダメージ", "203241": "ダメージ", "7243": "強化",
  "204601": "ダメージ", "204611": "弱体", "204621": "強化",
  "origin1-wizard-origin:fixed:1": "ダメージ", "origin1-lancer-origin:fixed:1": "ダメージ", "origin1-ranger-origin:fixed:1": "弱体",
  "200201": "ダメージ", "200211": "強化", "200221": "強化", "3108": "強化", "201741": "強化", "201761": "ダメージ",
  "ex2-kengo:fixed:1": "強化", "ex1-drum-master:fixed:1": "強化", "ex2-rising-force:fixed:1": "強化",
  "3348": "強化", "3341": "弱体",
  "class4-lumberjack:fixed:1": "強化", "200851": "ダメージ",
  "201071": "強化", "201081": "強化", "467": "強化", "class4-cavalier:fixed:1": "強化", "class5-viking:fixed:1": "強化",
  "ex1-samurai:fixed:1": "強化", "7020": "強化", "7070": "ダメージ", "7100": "ダメージ",
  "5070": "強化", "4594": "弱体", "987": "強化", "1422": "弱体",
  "200981": "弱体", "200991": "弱体", "201001": "強化", "202781": "ダメージ",
  "221": "強化", "223": "強化", "222": "強化", "4512": "ダメージ",
  "class1-lancer:fixed:1": "ダメージ", "class2-dragoon:fixed:1": "ダメージ", "class3-valkyrie:fixed:1": "ダメージ",
  "class1-grappler:fixed:1": "強化", "class2-kung-fu:fixed:1": "強化", "class3-ogre:fixed:1": "強化",
  "class1-ranger:fixed:1": "強化", "class2-marksman:fixed:1": "強化", "class3-sidewinder:fixed:1": "強化",
  "2070": "ダメージ", "2080": "ダメージ",
  "40": "強化", "50": "強化", "190": "強化", "270": "強化",
  "4100": "ダメージ", "4120": "ダメージ", "4121": "ダメージ",
  "51": "強化", "200": "強化", "201": "強化", "220": "強化",
  "462": "強化", "6184": "強化", "7233": "強化",
  "160": "強化", "7010": "強化", "4500": "ダメージ", "201631": "強化",
  "class3-hermit:fixed:1": "ダメージ", "1300": "ダメージ",
  "class1-wizard:fixed:1": "ダメージ", "class2-sorcerer:fixed:1": "ダメージ", "class4-warlock:fixed:1": "ダメージ",
  "4000": "ダメージ", "4010": "ダメージ", "4020": "ダメージ", "1410": "弱体",
  "class1-enhancer:fixed:1": "ダメージ", "class2-arcana-swordsman:fixed:1": "ダメージ",
  "202071": "ダメージ", "200721": "強化",
  "2040": "ダメージ", "2041": "ダメージ", "2043": "ダメージ",
  "class4-berserker:fixed:1": "強化", "class3-dark-fencer:fixed:1": "ダメージ", "1500": "弱体", "1096": "ダメージ",
  "class1-fighter:fixed:1": "強化", "class2-warrior:fixed:1": "強化", "class3-weapon-master:fixed:1": "強化",
  "class1-knight:fixed:1": "強化", "class2-fortress:fixed:1": "強化", "class3-holy-saber:fixed:1": "強化",
  "130": "強化", "752": "強化", "3130": "強化", "3048": "弱体",
  "10": "強化", "11": "強化", "15": "強化", "20": "強化", "41": "強化", "243": "強化",
  "610": "強化", "9292": "強化", "200551": "強化", "201861": "強化", "203631": "強化",
  "class4-spartan:fixed:1": "強化", "class4-chrysaor:fixed:1": "強化",
  "1600": "弱体", "3040": "弱体", "203621": "弱体", "1000": "ダメージ", "4122": "ダメージ",
  "class5-paladin:fixed:1": "強化", "ex2-doctor:fixed:1": "強化",
  "class1-harpist:fixed:1": "強化", "class2-minstrel:fixed:1": "強化",
  "class3-superstar:fixed:1": "強化", "class4-elysian:fixed:1": "強化",
  "1701": "弱体", "1702": "弱体", "1900": "弱体", "266": "強化",
  "120": "強化", "302": "強化",
  "class3-gladiator:fixed:1": "強化", "200501": "ダメージ",
  "class4-wrestler:fixed:1": "強化", "class4-chaos-ruder:fixed:1": "ダメージ",
  "class1-thief:fixed:1": "強化", "class2-raider:fixed:1": "強化",
  "class3-hawkeye:fixed:1": "強化", "class4-vigilante:fixed:1": "強化",
  "5010": "弱体", "6000": "弱体", "6001": "弱体", "6002": "弱体",
  "200491": "ダメージ", "class4-monk:fixed:1": "ダメージ", "class4-robin-hood:fixed:1": "ダメージ",
  "class5-manadiver:fixed:1": "ダメージ",
  "weapon-burst": "強化", "beast-fang": "ダメージ", "ulfhedinn": "強化", "unlimited-boost": "強化",
};

const debuffActions = {
  "1096": { cooldown: 5, damage: true, description: "3倍ダメージ後に片面防御25%DOWN（180秒）。第4減衰ライン超過分は1%通過と推定" },
  "1500": { cooldown: 9, description: "最大CTを1増加（180秒・CTのある敵のみ）" },
  "1000": { cooldown: 5, damage: true, description: "ダメージ後に片面防御20%DOWN（180秒）" },
  "1600": { cooldown: 5, description: "両面攻撃・防御25%DOWN（各180秒、個別に成功判定）" },
  "4122": { cooldown: 5, damage: true, description: "ダメージ後に片面攻撃25%DOWN（180秒）" },
};

const statActions = {
  "10": { cooldown: 5, description: "全体の攻撃15%UP（片面3T）" },
  "11": { cooldown: 5, description: "全体の攻撃20%UP（片面3T）" },
  "15": { cooldown: 5, description: "全体の攻撃30%UP（片面3T）" },
  "20": { cooldown: 5, description: "全体の防御15%UP（片面3T）" },
  "41": { cooldown: 6, description: "主人公の攻撃60%UP・防御20%DOWN（5T）" },
  "51": { cooldown: 6, description: "主人公のDA率100・TA率50ポイントUP・防御30%DOWN（3T、効果量は暫定）" },
  "243": { cooldown: 2, description: "主人公の攻撃10%UP（累積最大50%・5T）" },
  "462": { cooldown: 7, description: "主人公のクリティカル確率UP（発動率50%を暫定採用・倍率＋50%・3T）" },
  "6184": { cooldown: 7, description: "主人公の最大HPと残HP率に応じて攻撃UP（通常攻刃に最大150%加算・3T）" },
  "610": { cooldown: 2, description: "主人公の防御UP（累積5T・検証値を使用）" },
  "3050": { cooldown: 5, healing: true, heal: { percent: 20, flat: 0, cap: 1500, self: true, additiveCrest: true },
    description: "主人公のHPを20%回復（実測から基礎上限1,500と推定）・防御UP（両面3T・未指定時50%と推定）" },
  "9292": { cooldown: 5, chargeCost: 30, description: "全体の攻撃40%UP（片面）・上限5%UP（3T）・ゲージ30%消費" },
};

const hunt = (attempts: number) => ({ cooldown: 3, description: "トレハンを" + attempts + "回試行。現在Lvとジョブ補正から1回ずつ判定（暫定）" });
export function enablesFatedChain(id?: string | null) {
  return id === "class4-yamato:fixed:1" || id === "ex1-assassin:fixed:1" || id === "ex2-tormentor:fixed:1" || id === "203891" || id === "203191" || id === "202131" || id === "203471" || id === "class5-mariachi:fixed:1";
}

export function tempestCost(mainWeaponId?: string) {
  return classFiveWeapon(mainWeaponId) === "sumo" ? 40 : 25;
}

export function grandeDaBonus(jobId?: string, mainKind?: string) {
  const appassionato = jobId === "180201" || jobId === "180301";
  return (mainKind === "9" ? 60 : 20) + (appassionato ? 10 : 0);
}

export function ensembleCost(mainWeaponId?: string) {
  return classFiveWeapon(mainWeaponId) === "guitarron" ? 2 : 3;
}

export function spiritSeals(jobId?: string, remaining?: number) {
  return remaining ?? (jobId === "150401" ? 10 : 0);
}

export const boutSkills = [
  { id: "bout-1", name: "天割り", description: "12倍ダメージ・強化効果1つ消去。敵特殊技に反応" },
  { id: "bout-2", name: "邪気祓塩", description: "HP回復・弱体1つ回復。ターン終了時にも発動" },
  { id: "bout-3", name: "武身納型", description: "通常攻撃与ダメージ50%UP（1T）、確定TA・80%追撃（3T）" },
  { id: "bout-4", name: "練気圧倒", description: "累積攻防DOWN・スロウ・被ダメージUP。奥義でも発動" },
] as const;

const sharedActions = {
  "6200": { cooldown: 2, description: "主人公とサブメンバーを交代" },
  "6205": { cooldown: 20, description: "前衛を含む生存メンバー2人の位置を交代。サブに移動すると強化・弱体を解除し、奥義ゲージは維持" },
  "203111": { cooldown: 10, initialTurn: 4, description: "4ターン目以降、サブと最長5ターン入れ替え、復帰するまで後方から支援" },
  "202751": { cooldown: 1, once: true, description: "サブと交代。交代相手は攻防・連撃率・敵対心UP。主人公の復帰で交代相手の強化を解除し、主人公の攻防・連撃率UP・使用間隔1T短縮。ルリア編成中は使用不可" },
  "203541": { cooldown: 1, once: true, initialTurn: 11, description: "初回10T待機。格闘得意の同属性の通常攻撃で短縮。4ターン取組を行う" },
  "202341": { cooldown: 1, description: "通常攻撃なし。ターン末ゲージ＋20%・仲間に強化2種類、7Tごとに6種類。再使用で解除" },
  "202361": { cooldown: 1, once: true, description: "味方TAごとにメヌエットLv上昇。Lv10のターン末に6hitとディスペル" },
  "203891": { cooldown: 15, description: "FCで得たアルパ3消費、英傑（奥義再発動）／戦神（再攻撃）を選択" },
  "200461": { cooldown: 3, description: "HP20%以上の仲間1人にテンション・弱体耐性・被ダメージ反撃5回（4T）。最大HP10%減少累積" },
  "202701": { cooldown: 8, description: "仲間1人の奥義再発動・奥義性能UP（1回）、5T毎ターンHP減少" },
  "7500": { cooldown: 0, description: "戦闘内の仮想ルピを選んで無属性ダメージ。上限10万ルピ" },
  "202491": { cooldown: 1, description: "次の仲間とタッグ。毎Tゲージ・奥義性能UP、5Tごとに即奥義と再発動。再使用で解除" },
  "202501": { cooldown: 1, once: true, description: "TA率＋50%。TA7回でダメアビ即時使用と攻撃大幅UP" },
  "202511": { cooldown: 1, once: true, description: "開幕自動・アビリティ使用不可、強制奥義・自動攻撃と反撃" },
  "4001": { cooldown: 7, damage: true, description: "光3.5～5倍とホーリースパイク（180秒・毎T最大5,000）" },
  "200761": { cooldown: 15, damage: true, description: "銃・弓得意の人数分3倍攻撃とランダム弱体（控え込み・最大6回）" },
  "1143": { cooldown: 16, description: "カオス（180秒）敵味方の弱体耐性DOWN・敵特殊ダメージUP、60秒ごとに強化" },
  "1148": { cooldown: 16, description: "トワイライトゾーン（180秒）火水土風の有利属性補正＋30%" },
  "201641": { cooldown: 6, description: "1T強化を除き全体強化を1T延長後、ランダム強化2種類" },
  "202411": { cooldown: 8, description: "剣気8消費・剣刀得意の1人に攻防DA100%、クリティカルと上限UP" },
  "202421": { cooldown: 10, damage: true, description: "剣刀得意の人数分1.3倍ダメージと全体ランダム強化（最大6回）" },
  "202441": { cooldown: 15, description: "剣気15消費・剣刀得意に再攻撃1T" },
  "200121": { cooldown: 6, description: "HP25%以上でガッツ・敵対心と被ダメージ反撃2回、2T" },
  "202381": { cooldown: 1, once: true, description: "自動復活後、永続で確定TA・上限UP・弱体と強化消去無効・通常後追加3hit" },
  "202891": { cooldown: 10, description: "全体強化、ターン末に6～12hit。ゲージを消費しLv上昇、Lv7または不足で解除" },
  "202111": { cooldown: 8, damage: true, description: "8倍・敵対心100%と完全回避1T、回避時に11倍と八塩折Lv＋2" },
  "202141": { cooldown: 1, damage: true, once: true, description: "八塩折Lv8かつ解除可能予兆で合計40倍3hit・予兆を中断" },
  "202131": { cooldown: 6, description: "FCゲージ＋30%・八塩折Lv×5%の全体奥義ゲージUP" },
  "203141": { cooldown: 6, damage: true, description: "トレハンLv＋1回（最大8）・累積攻防DOWN。Lv5以上で通常攻撃後に発動" },
  "203131": { cooldown: 7, description: "トレハン3〜5回・通常攻撃を3分割（1T）" },
  "203161": { cooldown: 10, description: "5T、DA100%TA50%・通常与ダメージ＋5万、TAで無属性555555と全体回復" },
  "202291": { cooldown: 6, damage: true, description: "1.5倍×2・自属性防御と連撃率DOWN累積。弱体12個以上で通常後にも発動" },
  "202301": { cooldown: 14, description: "弱体耐性・連撃・命中・特殊ダメージDOWN、腐敗・暗闇・被ダメージ上昇、感電・火傷・氷結・劇毒＋1" },
  "420": { cooldown: 7, description: "全体通常攻撃（3T）。敵1体のためダメージ変化なし" },
  "200151": { cooldown: 7, description: "回避・連撃率UP（3T、効果量は仮定）" },
  "203281": { cooldown: 6, damage: true, description: "1倍×3・攻撃と自属性防御DOWN累積、奥義時にマシンセルを1消費して発動" },
  "203301": { cooldown: 10, damage: true, description: "3.5倍・マシンセル全消費で全体強化。最大HPの25%以上の被ダメージで再使用" },
  "203361": { cooldown: 6, damage: true, dispel: true, description: "2.5倍・ディスペルとスロウ。同属性奥義でブルータルセル加算、ターン末3消費で自動発動" },
  "202991": { cooldown: 12, chargeCost: 30, description: "前衛全員のゲージを各30%消費し、高揚・被ダメ減少・耐性・再生5T" },
  "203001": { cooldown: 7, damage: true, dispel: true, description: "1倍×6・強化1つ消去。強化10個以上で奥義後にも発動" },
  "203021": { cooldown: 1, once: true, description: "楽器得意2人以上で該当者に人数に応じたTA・奥義性能・ダメージ上限UP" },
  "203231": { cooldown: 7, description: "3T、ターン末ゲージ50%以上で30%消費、全体舞踏Lv＋3・属性攻撃と上限UP累積" },
  "203261": { cooldown: 7, description: "確定TA・通常与ダメージ＋3万・奥義禁止（3T）。30hitで追加攻撃と攻撃大幅UP" },
  "201051": { cooldown: 15, description: "ボールルーム6T・敵味方DA50%TA30%UP・味方追撃10%" },
  "200101": { cooldown: 5, damage: true, description: "3倍・自属性防御25%DOWN" },
  "200181": { cooldown: 7, description: "機体起動中、現HPの最大半分をエネルギーに変換" },
  "203681": { cooldown: 7, damage: true, description: "3倍・アビ性能と与ダメ累積、宣誓Lv5でターン終了時自動発動" },
  "203661": { cooldown: 14, description: "宣誓Lv5で他技の再使用・自己全回復・次のヴァラーの反撃とターン末攻撃強化" },
  "203671": { cooldown: 12, description: "5T自己追撃20%、不動の勇武で次ターン3分割・3回行動" },
  "202961": { cooldown: 6, damage: true, description: "1倍×2・攻防DOWN累積、ゲージ20%。CB時はチェイン数×2回（最大10）" },
  "202981": { cooldown: 10, damage: true, description: "5倍・グラビティ、全体高揚15%5Tと弱体無効1回" },
  "202951": { cooldown: 1, once: true, description: "コンパニオン武器奥義で確定TA・攻撃大幅UP・再攻撃（奥義Tを含む2T）" },
  "202191": { cooldown: 1, once: true, description: "毎ターン惑踊Lv＋1（最大5）、被ダメージでリセット。1Lvごとに与ダメ＋3万" },
  "202201": { cooldown: 1, initialTurn: 7, once: true, description: "7T目から1回。敵対心UP・カウンター5回、槍は攻撃大幅UP、斧は全力カウンター" },
  "202091": { cooldown: 0, description: "奥義時に現在HP25%を消費し攻撃大幅UP1回。HP25%以下か再使用で解除" },
  "202451": { cooldown: 1, once: true, description: "ターン末魔法陣追加、7回ごとに全属性。保有属性に応じて自己強化" },
  "202471": { cooldown: 8, description: "2属性の魔法陣を各2つ消費して選択した魔法を発動" },
  "202761": { cooldown: 15, damage: true, description: "義弓Lv7消費、1倍×20・連撃と命中DOWN5T" },
  "202801": { cooldown: 7, description: "矢を選択。再使用で装備中の矢を置き換え" },
  "203091": { cooldown: 1, once: true, description: "3T毎に現在HP依存の無属性5回、ディスペル・弱体耐性DOWN" },
  "203101": { cooldown: 7, description: "通常攻撃停止（5T）。奥義後に次の味方の攻撃大幅UP。被ダメージなしで10倍ダメージ・敵被ダメージ上昇・ゲージ50%UP" },
  "204230": { cooldown: 1, once: true, description: "自属性刻印10で全体のダメージアビ再使用、与ダメ＋10万・被ダメ−1万・アビ追撃20%（1T）" },
  "203941": { cooldown: 2, description: "攻撃開始時にゲージ100%を消費して追撃80%1回。再使用で解除" },
  "203951": { cooldown: 7, damage: true, description: "4倍・敵被ダメージ加算3万、敵対心UP累積・ゲージ20%UP。被ダメージ時にも発動" },
  "204061": { cooldown: 8, damage: true, description: "10回ダメージ・螺旋創5T（攻防15%DOWN、被ダメージ加算3万、80hitごとに無属性200万とディスペル）" },
  "204081": { cooldown: 12, description: "槍手Lv5、味方の通常攻撃1回を強化。槍は分割＋1・追撃20%、斧はクリティカル強化" },
  "204210": { cooldown: 12, damage: true, initialTurn: 6, description: "3倍×10・防御と命中50%DOWN、強化3個解除、自分に奥義煥発と再発動1T" },
  "204220": { cooldown: 14, description: "全体追撃20%・通常与ダメ10%・確定クリティカル20%を5T、自属性刻印10で全体再攻撃1T" },
  "202941": { cooldown: 7, description: "自属性刻印5以上、全体確定TA1T・弱点属性追撃20%・上限15%・通常与ダメ20%を3T" },
  "200131": { cooldown: 10, description: "残弾を全消費（1発につきゲージ15%）。次ターン攻撃大幅UP1回" },
  "202531": { cooldown: 5, damage: true, description: "1倍×5・自己バリア2000・弱体1解除、ターン終了時瀕死なら自動発動" },
  "202551": { cooldown: 12, description: "剣・槍得意人数で1～6T、全体ストレングス・連撃率・上限・通常与ダメUP" },
  "202561": { cooldown: 10, description: "全体の現在HP40%を消費。追撃20%・逆境・ガッツ・バリア3000" },
  "202371": { cooldown: 5, damage: true, description: "2.5倍ダメージ・全体HP20%回復（基礎上限1000）とゲージ10%UP" },
  "202391": { cooldown: 16, description: "全体バリア10000・カテドラル（主人公の有利対象の属性に変換、20%軽減・強化消去と短縮を無効化、HPが減った2ターンで終了）" },
  "202321": { cooldown: 6, damage: true, description: "自属性1.2倍×調律Lv＋1回、調律Lv上昇" },
  "203450": { cooldown: 6, damage: true, description: "8倍・ディスペル、ウェポンチャージ5で3回・気絶・追撃80%1回" },
  "203461": { cooldown: 6, description: "ストレングス・回復・弱体1解除、宣誓Lv5で全体化・2回回復" },
  "203471": { cooldown: 12, description: "予兆時に味方全体の防御・耐性UP・強化消去と短縮を無効化、ターン末即奥義・FCゲージ100%" },
  "7110": { cooldown: 7, damage: true, description: "5ターン後に自属性10倍ダメージ" },
  "202881": { cooldown: 15, damage: true, initialTurn: 4, dispel: true, description: "10倍・強化1個消去・攻防40%と連撃率50%と弱体耐性20%DOWN（6T）" },
  "202311": { cooldown: 12, description: "敵の属性ダメージを1T無効化・自分は2Tアビリティ使用不可" },
  "203191": { cooldown: 8, damage: true, description: "10倍ダメージと連撃率DOWN（累積）。八塩折Lv8で2回発動。フェイタルチェインで即時再使用可" },
  "203181": { cooldown: 6, chargeReady: true, description: "解除可能な予兆中、即奥義。八塩折Lv8で奥義再発動1回" },
  "203211": { cooldown: 6, description: "全体DA100・TA50、八塩折Lv5で属性攻撃20%、Lv8で追撃15%を追加（3T）" },
  "200401": { cooldown: 6, damage: true, description: "魔法陣合計数×2倍（最大10倍）、魔法陣は維持" },
  "202481": { cooldown: 10, damage: true, description: "全属性の魔法陣を各1消費し14＋7＋3hit、全体HP回復最大1万・全弱体解除" },
  "204071": { cooldown: 7, damage: true, description: "ターン経過なしで通常攻撃。神伝の槍手Lv5なら先に通常与ダメ30%UP（1T）" },
  "202061": { cooldown: 6, description: "剣・斧得意にDA／TA＋30%、追撃20%（4T）" },
  "200601": { cooldown: 5, description: "回避率50%・ゲージ上昇量30%UP、回避時に弱点属性4回（2T）" },
  "3570": { cooldown: 7, description: "味方全体の回避率＋35%、クリティカル発動40%・倍率40%（2T）" },
  "1530": { cooldown: 5, description: "スタディエイム180秒・自分のゲージ＋20%" },
  "200891": { cooldown: 5, damage: true, description: "自属性1倍×5・槍は自己回復、銃はCB性能UP累積" },
  "200901": { cooldown: 7, damage: true, description: "自属性3倍・槍はディスペル、銃はスロウ。人馬一体Lv3で2回" },
  "200911": { cooldown: 12, description: "気高き使命（被ダメージ2回まで）槍は反撃強化、銃は全体連撃強化" },
  "203391": { cooldown: 8, damage: true, description: "槍は8倍・攻撃大幅UP、銃は1倍×6・確定TAと通常与ダメ5万" },
  "203401": { cooldown: 7, description: "槍限定・全体かばう・有利軽減・弱体耐性・吸収・奥義封印3T" },
  "203411": { cooldown: 9, description: "銃限定・被ダメージなしでターン末3hitと累積弱体、他の味方を強化5T" },
  "9531": { cooldown: 8, description: "自分以外に攻撃＋50%・防御−20%、自分に献身3T" },
  "202171": { cooldown: 8, damage: true, description: "1倍×5＋槍斧本数（最大15）・両面攻防25%DOWN" },
  "202231": { cooldown: 0, description: "通常攻撃を停止・回避カウンター（暫定）、奥義発動可能。再使用で解除" },
  "202251": { cooldown: 8, description: "MP5消費・全体バリア5000、幻影1回、ブロック50%3T" },
  "202261": { cooldown: 1, once: true, description: "ターン末ゲージ50%以上なら30%消費・MP5、追撃30%、全体回復" },
  "202271": { cooldown: 1, once: true, description: "MP15消費・全体TA率100%UPと80%追撃（各1回）" },
  "200691": { cooldown: 5, description: "確定DA・TA率50%UP、ターン末に味方からゲージを各最大5%吸収。再使用で解除" },
  "200681": { cooldown: 9, description: "モッシュ5T・味方奥義時に敵CT＋1、敵特殊時に全体ゲージ40%UP" },
  "200701": { cooldown: 7, damage: true, description: "全員の魂の解放を消費し自属性3〜7倍と全体ゲージ15〜100%UP" },
  "202211": { cooldown: 5, damage: true, dispel: true, description: "弓のみ、自属性5倍・強化1個消去・ゲージ30%UP" },
  "202221": { cooldown: 12, damage: true, description: "自属性8倍・返し刀3T（追撃50%、通常攻撃後に8倍＋スロウ）" },
  "203521": { cooldown: 7, damage: true, description: "自属性7倍・防御25%DOWN（2T）・被ダメ30%UP（6回・1T）" },
  "202621": { cooldown: 8, description: "酷刑10%（20回）と命中率50%DOWN・2T" },
  "202601": { cooldown: 7, damage: true, description: "自属性2倍・劇毒と累積攻防DOWN、執行Lv5で通常攻撃後発動、Lv7で2回" },
  "200651": { cooldown: 12, description: "牢問5T・秘器使用回数で上限10〜50万、阻害率とHP割合は暫定" },
  "202861": { cooldown: 6, damage: true, description: "1.5倍×3の後、全体連撃・上限UP（累積）。木こりのうた中は通常攻撃後も発動" },
  "200861": { cooldown: 10, description: "バリア4000維持中、毎ターン全体の攻防＋4%（累積最大20%）・ゲージ＋10%" },
  "202841": { cooldown: 8, description: "全体の通常与ダメ20%UP、2回目から追撃20%、3回目から再攻撃" },
  "202851": { cooldown: 1, once: true, description: "毎ターン末に全体HP10%回復（基礎上限1000）、使用ターンを含め5Tごとにディスペルガード1回、敵特殊技に弱体1つ回復" },
  "200931": { cooldown: 5, damage: true, dispel: true, description: "2倍×4回の後、強化消去1個" },
  "200941": { cooldown: 6, damage: true, description: "3倍、自己防御・耐性各100%UP・敵対心100%（2T）" },
  "200951": { cooldown: 7, damage: true, description: "4倍、自属性追撃25%・ブロック30%・クリティカル（4T）" },
  "203061": { cooldown: 10, damage: true, description: "1.5倍×3・3T連撃、アビ与ダメ5万UP、武芸百般確定＋4hit" },
  "203031": { cooldown: 1, once: true, description: "不死身1回、通常攻撃後に4hit、瀕死時に全快・赤アビ再使用・即奥義" },
  "203041": { cooldown: 7, description: "武芸Lv5以上、5T被ダメ反撃・防御150%UP・敵特殊時全体回復と弱体短縮" },
  "390": { cooldown: 7, description: "敵対心UP（1T）・発動中のカウンター残数＋2" },
  "6131": { cooldown: 8, description: "被ダメージまで毎ターン終了時テンションUP（初回抽選は暫定）" },
  "203531": { cooldown: 7, description: "最大HP25%消費・逆境40〜120%と通常与ダメ・上限各20%UP（3T）" },
  "200591": { cooldown: 8, description: "通常与ダメ10%UP・逆境7〜20%とクリティカル（5T）" },
  "202571": { cooldown: 6, description: "全体に活性・確定クリティカル＋30%・上限10%UP（3T）" },
  "202581": { cooldown: 6, description: "不死身・敵対心100%（2T）、ターン終了時に瀕死なら再攻撃2T" },
  "201101": { cooldown: 0, damage: true, description: "マシンセル1個消費・即時通常攻撃（ターン経過なし）。残りがあれば通常攻撃でも1個消費" },
  "7228": { cooldown: 15, damage: true, description: "前衛全員が即時通常攻撃（ターン経過なし）" },
  "200451": { cooldown: 6, description: "全体ストレングス15〜45%・被回復上限＋1000（3T）" },
  "200471": { cooldown: 9, description: "全体ゲージ上昇量＋100%（2T）、終了時ショート（3T）" },
  "7200": { cooldown: 6, description: "3T後に味方全体の攻撃50%UP（3T）" },
  "202691": { cooldown: 10, description: "他の味方に永続強化。付与済みならHP回復・弱体全回復" },
  "202711": { cooldown: 12, description: "キュアポーション1個消費・全体に被ダメージ無効1Tと耐性・強化消去無効5T" },
  "200621": { cooldown: 6, description: "味方1人に敵対心100%（1T）と執行Lv×防御10%UP（3T）" },
  "200561": { cooldown: 7, damage: true, description: "自属性3倍・ゲージ20%UP、コンパニオン装備で2回" },
  "200511": { cooldown: 5, description: "全体40%カット・コンパニオン装備で自分にブロック60%" },
  "200521": { cooldown: 7, description: "確定TA2T、与ダメージ上昇2万3T" },
  "200541": { cooldown: 5, description: "奥義再発動2T" },
  "7211": { cooldown: 6, actionId: "ex1-sword-saint:fixed:2", description: "剣気消費で武器に応じた効果" },
  "7216": { cooldown: 3, chargeCost: 30, actionId: "ex1-sword-saint:fixed:3", description: "ゲージ30%消費・剣気全回復" },
  "7221": { cooldown: 4, actionId: "ex1-gunslinger:fixed:2", description: "次の攻撃TA・累積攻撃上昇と防御DOWN" },
  "7222": { cooldown: 8, actionId: "ex1-gunslinger:fixed:3", description: "全弾装填" },
  "90": { cooldown: 6, description: "属性ダメージ25%反射（1T・3回、暫定）" },
  "612": { cooldown: 5, chargeCost: 30, description: "ゲージ30%消費、自己防御70%・敵対心UP（3T・暫定）" },
  "201701": { cooldown: 6, description: "全体かばう1T・自己バリア10000" },
  "201711": { cooldown: 10, description: "全体弱体耐性200%UP・ディスペルガード（5T）" },
  "201721": { cooldown: 6, description: "味方全体の被ダメージを1hitごとに10000減少（1T）" },
  "716": { cooldown: 8, description: "味方全体に幻影1回と弱体無効1回" },
  "5020": { cooldown: 6, description: "トレハンLvでブレイクを15〜60秒延長（他の延長と併用可・暫定）。解除必要ダメージは閾値未確認" },
  "6009": { cooldown: 5, damage: true, description: "トレハン3回判定と自属性ダメージ（判定後のLv×0.5＋0.5倍・暫定）" },
  "200741": { cooldown: 5, description: "敵に強襲3T、味方にトレハンLvに応じた自属性追撃（1T、最大60%）" },
  "202731": { cooldown: 7, damage: true, description: "自属性8回ダメージと確定TA（1T）、トレハンLvに応じ最大5回の追加ダメージ" },
  "202741": { cooldown: 12, description: "味方全体のトレハン成功率UP（加算値は要指定）とLv別の攻撃性能UP。コンパニオン装備時は8Tとトレハン2回、通常3T" },
  "1910": { cooldown: 6, description: "睡眠3T・スロウ1、楽器で成功率UP。睡眠中の被ダメージ25%UP（暫定）" },
  "702": { cooldown: 6, description: "全体攻防5%UP（自編成のみ・3T）" },
  "3327": { cooldown: 6, description: "両面防御15%DOWN・自属性防御20%DOWN（180秒）" },
  "3334": { cooldown: 8, healing: true, description: "味方全体に死の祝福・活性（5T）。ターンダメージを回復に変換し、活性でHP回復（上限250）か満HP時にゲージ5%UP" },
  "3335": { cooldown: 5, description: "全体の連撃率UP・ゲージ上昇量35%DOWN（3T・楽器で連撃強化）" },
  "200791": { cooldown: 6, description: "楽器得意のDA・TA各30%UPと自属性追撃20%（4T）" },
  "203881": { cooldown: 3, healing: true, description: "味方全体に活性3T、回復性能・回避率累積UP（暫定）" },
  "203871": { cooldown: 7, damage: true, description: "自属性4倍・累積弱体耐性DOWNと調律。ソンブレロ中は通常攻撃後に自動発動" },
  "203435": { cooldown: 6, damage: true, description: "自属性1倍×3・累積攻防DOWN。追加で弱体耐性・DA・TA・特殊技ダメージの1種を累積低下、霊符3枚消費で即再使用可" },
  "203440": { cooldown: 9, description: "全体ゲージ30%UP・高揚3T。霊符7枚消費で即奥義・再発動1回" },
  "203443": { cooldown: 7, damage: true, dispel: true, description: "霊符7枚消費・自属性8倍×2・スロウ・強化消去。被ダメージ30%UP（6回・1T）、霊域Lv2で五行封印（18回）" },
  "852": { cooldown: 5, description: "初回Lv1、以後ブラストとフラップを交互に当ててLv上昇（最大20）。時間延長なし。ブラストの上限をLv×10万加算（暫定）" },
  "249": { cooldown: 4, description: "毎ターン攻撃20%UP（最大100%・被ダメージで解除。初回加算は暫定）" },
  "608": { cooldown: 6, description: "幻影2回、次の槍・斧分岐技で両方を発動（3T）" },
  "9532": { cooldown: 9, description: "味方全体のゲージ上昇量10%UP（3T）。槍でクリティカル（発動80%・倍率20%）、斧で吸収（上限800）と弱体成功率10%UP" },
  "200111": { cooldown: 6, description: "槍で味方全体にストレングス、斧で逆境（3T）。自身の弱体耐性50%UP（3T）" },
  "200801": { cooldown: 6, description: "槍得意は確定TA（1T）、斧得意は通常攻撃与ダメージ15%UP（3T）" },
  "5061": { cooldown: 5, description: "片面防御25%DOWN（180秒、基礎成功率90%を仮定）" },
  "2081": { cooldown: 7, damage: true, description: "敵の強化・弱体数に応じて自属性2.5＋0.7×個数倍（暫定）" },
  "200811": { cooldown: 12, damage: true, initialTurn: 4, description: "4T目から杖得意人数×自属性3倍、全体に人数×ゲージ20%UP（最大6人）" },
  "201851": { cooldown: 9, damage: true, description: "自属性4倍・確定TA2T、ゲージ50%以上なら50%消費して2回行動2T" },
  "201871": { cooldown: 1, initialTurn: 4, once: true, chargeReady: true, description: "4T目から1回。即奥義、奥義・アビリティのゲージ消費免除（6T）" },
  "1520": { cooldown: 6, description: "DA・TA率25%DOWN（180秒）" },
  "7290": { cooldown: 6, description: "両面攻防25%DOWN（180秒）とランダム弱体（一部対応）" },
  "977": { cooldown: 8, description: "指定した味方の攻撃50%・DA35%・高揚20%（3T・暫定）" },
  "6220": { cooldown: 9, description: "通常攻撃・奥義で1行動ごとに吸収（基礎上限500・回復性能反映・3T）。本体ダメージの5%と反撃時の発動は暫定" },
  "200091": { cooldown: 6, description: "味方全体の被ダメージの30%を回復（2T、各被弾後と仮定）" },
  "201661": { cooldown: 5, damage: true, description: "弱点属性2倍×2・片面防御25%DOWN。二刀流時は剣で4回、斧で自属性防御25%DOWNを追加" },
  "200021": { cooldown: 6, damage: true, description: "剣・刀の本数×1.5倍（最大15倍、暫定）" },
  "200031": { cooldown: 8, description: "自属性追撃30%・属性攻撃20%UP（3T）。剣気の命中補正は未対応" },
  "200041": { cooldown: 1, description: "攻撃・DA率20%UP、クリティカル強化。再使用で解除" },
  "200581": { cooldown: 7, description: "全弾で通常攻撃。4発以上は2回に分けて攻撃" },
  "202591": { cooldown: 7, description: "効果中に撃ち切ると自動リロード（3T）。使用時に残弾0なら装填しない" },
  "200431": { cooldown: 7, chargeCost: 30, description: "付与済みの魔法陣を各1つ追加、エレメンタルキャストを2T短縮" },
  "200411": { cooldown: 8, description: "魔法陣を全消費し全員に追撃（1T・最大80%）" },
  "200641": { cooldown: 10, description: "執行Lv10を消費、秘器の戦闘中の残数を各1回復" },
  "202631": { cooldown: 16, description: "秘器を選択し使用。戦闘中の残数を消費" },
  "7300": { cooldown: 4, description: "奥義ゲージを全消費し10%ごとにMP1（四捨五入）" },
  "200061": { cooldown: 8, description: "MP3消費、DA50%・TA30%・確定クリティカル倍率30%UP（3T・暫定）" },
  "200071": { cooldown: 4, description: "奥義ゲージをMPへ変換（15%換算、上限まで）" },
  "200081": { cooldown: 7, description: "陣を解除し再使用間隔3T延長、敵の攻撃性能・弱体耐性DOWN（180秒）" },
  "200141": { cooldown: 6, description: "味方単体に確定TA（1T）" },
  "9554": { cooldown: 9, initialTurn: 4, description: "味方が主人公の最終行動に合わせて攻撃（1T・対応する通常攻撃と奥義のみ）" },
  "9555": { cooldown: 16, description: "自分が2回行動（4T）" },
  "200171": { cooldown: 5, description: "自分のゲージ上昇量30%UP・敵対心UP（2T）" },
  "201021": { cooldown: 9, description: "全員の舞踏Lv10を消費。全員確定TA・2回行動・奥義封印（1T）" },
  "201031": { cooldown: 5, damage: true, description: "0.8倍×（6＋主人公の舞踏Lv）。味方の舞踏Lv＋1" },
  "203241": { cooldown: 6, damage: true, dispel: true, description: "1倍×6・ディスペル・特殊技ダメージ5%DOWN（累積上限20%）、舞踏Lv7以上で2回。主人公のTAで使用間隔1T短縮" },
  "7243": { cooldown: 8, description: "秘器アビリティが即時使用可能、自分の防御50%DOWN（1T、ミセリコルデ装備時は防御低下なしと仮定）" },
  "200201": { cooldown: 6, description: "回避・被ダメージカウンター2回（2T、特殊技は被ダメージ時）" },
  "200211": { cooldown: 7, chargeCost: 40, description: "ゲージ40%消費、3回行動（1T）" },
  "200221": { cooldown: 6, damage: true, chargeCost: 60, description: "ゲージ60%消費、自属性7倍、奥義ダメージ100%・上限20%UP（3T）" },
  "3108": { cooldown: 5, description: "自分がすべての攻撃を回避（1T）" },
  "201741": { cooldown: 10, description: "味方に弱体無効・確定TA各1回、敵特殊技後に全体回復を自動発動（2回）" },
  "201751": { cooldown: 8, description: "味方単体の攻防・連撃率・被回復上限UP（永続、数値暫定）" },
  "613": { cooldown: 8, description: "指定した味方への被ダメージ無効（1回・3T）" },
  "200161": { cooldown: 7, description: "味方単体のゲージ40%UP" },
  "201761": { cooldown: 10, damage: true, initialTurn: 11, once: true, description: "11T目以降1回、自属性10倍、全体HP・解除可能な弱体を全回復" },
  "3348": { cooldown: 5, chargeCost: 30, description: "ゲージ30%消費、他の前衛に合計30%を等分・ゲージ上昇量20%UP（3T）" },
  "3341": { cooldown: 6, chargeCost: 20, description: "ゲージ20%消費、自属性防御25%DOWN（180秒・命中率暫定）" },
  "200851": { cooldown: 5, damage: true, description: "自属性4倍・クリティカルUP（3T）。2回目から会心、3回目から上限15%UP" },
  "200871": { cooldown: 6, healing: true, heal: { percent: 10, flat: 0, cap: 1500 },
    description: "全体HP回復（基礎上限1,500）。2回目から弱体1つ回復、3回目から弱体無効1回" },
  "467": { cooldown: 7, description: "味方全体に自属性20%追撃（3T）" },
  "201071": { cooldown: 7, description: "味方全体にバリア（2,000＋セル数×500）・弱体無効1回・20%ブロック（3T）" },
  "201081": { cooldown: 12, description: "全セルを消費（セレン装備時は消費なし）、味方全体のゲージ＋25〜100%・奥義ダメージ25〜50%・上限5〜20%UP（1回）" },
  "7020": { cooldown: 7, chargeCost: 30, description: "ゲージ30%消費、防御UP。刀は幻影と攻撃DOWN、弓は攻撃UPと連撃不可（数値暫定）" },
  "7070": { cooldown: 8, damage: true, description: "自属性ダメージ（忍者で3倍、セージのEXで1倍と推定）、格闘で攻撃50%・DA30%UP（3T）。印・弐で敵の対応属性防御30%DOWN、主人公に印別の強化と別属性の防御DOWN" },
  "7100": { cooldown: 6, damage: true, description: "自属性3倍（刀と槍で推定）。刀はDA率UPと自身に暗闇、格闘は攻撃60%・ゲージ上昇量10%UPと回復不可の防御20%DOWN（3T、効果量と倍率は暫定）" },
  "7242": { cooldown: 8, description: "自分の敵対心を下げ、指定した他の前衛の敵対心を上げる（3T）" },
  "5070": { cooldown: 6, dispel: true, description: "敵の強化を1つ消去、自分が必ずTA（1T）" },
  "4594": { cooldown: 6, description: "スロウ、攻撃50%UP・防御35%DOWN（3T）" },
  "987": { cooldown: 8, description: "味方全体に高揚（10%・3T）。他参戦者は対象外" },
  "1422": { cooldown: 5, description: "攻防25%DOWN・毒9,999・暗闇（180秒）" },
  "200981": { cooldown: 6, damage: true, description: "自属性1.2倍×7、敵CTを1吸収してゲージ20%UP" },
  "200991": { cooldown: 7, description: "攻防25%DOWN、致命の緑霧（4T・弱体数に応じて与ダメージ加算）" },
  "201001": { cooldown: 9, description: "他のアビリティの再使用間隔をリセット、奥義ゲージ＋50%" },
  "202781": { cooldown: 6, damage: true, dispel: true, description: "自属性1倍×3・強化1つ消去。ターン終了時に敵の強化が5個以上で自動発動" },
  "200501": { cooldown: 6, damage: true, description: "敵に弱点属性1倍ダメージ5回、コンパニオンウェポン装備時10回（減衰は暫定）" },
  "120": { cooldown: 8, description: "自分の被ダメージ無効（1回・3T）・攻撃20%DOWN（1T）" },
  "302": { cooldown: 6, description: "自分にかばう（1T・全体攻撃を除く）。ホーリーセイバーとスパルタは自身のダメージ50%カット" },
  "3030": { cooldown: 12, healing: true, description: "戦闘不能の味方1人を復活（基礎25%・回復力補正）。ビショップ・セージは回復量UP、再使用を2T短縮" },
  "1701": { cooldown: 5, description: "魅了（180秒、楽器メインで性能UP・暫定）" },
  "1702": { cooldown: 5, description: "魅了（180秒、楽器メインで性能UP・暫定）" },
  "152": { cooldown: 8, healing: true, description: "味方全体に再生（5T、楽器で5%・上限300、他3%・上限150）" },
  "1900": { cooldown: 5, description: "敵の弱体耐性DOWN（180秒）、味方の弱体耐性UP（3T）。楽器30%、他5%（暫定）" },
  "266": { cooldown: 6, description: "味方全体のDA率UP（3T）。楽器60、他20ポイントを基準に試算" },
  "6000": hunt(1), "6001": hunt(2), "6002": hunt(3),
  "5010": { cooldown: 5, description: "OD中にモードゲージ残量を20%減少（暫定）" },
  "221": { cooldown: 5, description: "自身DA率100ポイントUP（1T）。槍で全体DA率UP、斧で敵DA率DOWN（暫定）" },
  "223": { cooldown: 5, description: "自身DA率100ポイントUP（1T）。槍で全体DA率UP、斧で敵DA率DOWN（中・暫定）" },
  "222": { cooldown: 5, description: "自身確定TA（1T）。槍で全体DA10・TA5～10ポイントUP（3T）、斧で敵DA・TA率DOWN（暫定）" },
  "4512": { cooldown: 5, damage: true, description: "自属性ダメージ後、自分のアビリティ倍率＋0.25（累積・6T、最大＋1.5は暫定）" },
  "2070": { cooldown: 7, damage: true, description: "自属性1倍、弱体中の敵には3倍ダメージ（暫定）" },
  "2080": { cooldown: 7, damage: true, description: "自属性1倍＋敵の弱体数×1倍ダメージ。サイドワインダーとハウンドドッグはさらに＋2倍・CT−1（暫定）" },
  "40": { cooldown: 6, description: "主人公の攻撃40%UP・防御30%DOWN（5T、暫定）" },
  "50": { cooldown: 6, description: "主人公のDA率20・TA率10ポイントUP（3T、暫定）" },
  "190": { cooldown: 12, description: "主人公のTA率25ポイントUP（4T、ホークアイ・義賊は40ポイント、暫定）" },
  "270": { cooldown: 8, description: "主人公の奥義ゲージ上昇量70%UP（3T、オーガ・レスラーは100%、暫定）" },
  "4100": { cooldown: 5, damage: true, description: "自属性2〜3倍ダメージ、主人公の奥義ゲージ20%UP（暫定）" },
  "4120": { cooldown: 5, damage: true, description: "敵全体に自属性1.5〜3倍ダメージ（暫定）" },
  "4121": { cooldown: 5, damage: true, description: "敵全体に自属性2〜3倍ダメージ、片面攻撃10%DOWN（180秒、暫定）" },
  "1410": { cooldown: 5, description: "暗闇（180秒、通常攻撃のミス率と付与成功率は暫定）" },
  "4000": { cooldown: 5, damage: true, description: "敵全体に光属性2〜3倍ダメージ（暫定）" },
  "4010": { cooldown: 5, damage: true, description: "敵全体に火属性ダメージ（倍率・減衰は暫定）" },
  "4020": { cooldown: 5, damage: true, description: "敵全体に水属性ダメージ（倍率・減衰は暫定）" },
  "200": { cooldown: 5, description: "味方全体のアビリティダメージUP（倍率に0.40加算・3T）" },
  "201": { cooldown: 5, description: "味方全体のアビリティダメージUP（倍率に0.60加算・3T）" },
  "220": { cooldown: 7, description: "味方全体のDA率・TA率UP（DA＋10・TA＋5ポイント、3T、上昇量は暫定）" },
  "2040": { cooldown: 6, damage: true, description: "自属性1.5倍ダメージ（OD時3倍・減衰は一部暫定）" },
  "2041": { cooldown: 6, damage: true, description: "自属性2倍ダメージ（OD時4倍・減衰暫定）" },
  "2043": { cooldown: 6, damage: true, description: "自属性2倍ダメージ（OD時5倍・減衰暫定）" },
  "3021": { cooldown: 4, healing: true, description: "味方全体の解除可能な弱体を1つ回復" },
  "3040": { cooldown: 5, dispel: true, description: "敵の消去可能な強化を1つ無効化" },
  "200491": { cooldown: 6, damage: true, description: "敵に自属性ダメージ2回（減衰は暫定）" },
  "3120": { cooldown: 7, healing: true, heal: { percent: 5, flat: 1000, cap: 1500, additiveCrest: true },
    description: "味方全体のHPを5%＋1,000回復（基礎上限1,500）" },
  "3130": { cooldown: 10, description: "味方全体の奥義ゲージ5%UP" },
  "1300": { cooldown: 5, damage: true, description: "自属性2〜3倍ダメージ、毒（毎ターン4,000・180秒）。倍率範囲・減衰・成功率は暫定" },
  "160": { cooldown: 3, description: "次のダメージアビリティの固有倍率を80%UP（累積最大300%）、使用ターン防御10%DOWN（暫定）" },
  "4500": { cooldown: 6, damage: true, description: "ゲージに応じて自属性1〜4倍ダメージ後、攻撃5〜30%・防御30〜5%UP（3T）、ターン終了時に最大HPの1〜10%減少（境界・防御・減衰は暫定）" },
  "7010": { cooldown: 1, chargeCost: 30, description: "ゲージ30%消費、攻撃60%UP・クリティカル発動率50%（暫定）・倍率＋50%（1T）、自分の解除可能な弱体を全回復" },
  "7233": { cooldown: 8, description: "現在HPの最大50%を消費し、主人公の奥義ゲージを100%まで上昇（HP250につき3%）" },
};

// Round the HP budget down, the cost to reach 100% up, then the actual gain down.
export function splittingSpirit(hp: number, gauge: number, mainId?: string, gaugeLocked = false) {
  if (gauge >= 100) return { issue: "上限100%に到達" } as const;
  const missing = Math.ceil(100 - gauge);
  const weapon = forgedWeapon(mainId);
  const denominator = weapon?.family === "kapilavastu" && weapon.stage !== "replica" ? 200 : 250;
  const hpCost = Math.min(Math.floor(hp / 2), Math.ceil(missing * denominator / 3));
  const gain = Math.floor(hpCost * 3 / denominator);
  if (!gain) return { issue: "HP不足（ゲージ上昇なし）" } as const;
  return { hpCost, charge: gaugeLocked ? gauge : Math.min(100, gauge + gain) } as const;
}

const healAll = { cooldown: 5, healing: true, heal: { percent: 20, flat: 100, cap: 1500 },
  description: "味方全体のHPを20%＋100回復（基礎上限1,500）" };
const burst = { cooldown: 5, chargeReady: true, description: "主人公が即座に奥義発動可能" };
const etherBlast = { cooldown: 5, damage: true, description: "自属性2〜3倍ダメージ（倍率範囲・減衰は暫定）" };
const dodgeAll = { cooldown: 5, description: "主人公が敵の全ての攻撃を回避（1T）" };
const leadDrive = { cooldown: 7, damage: true, description: "自属性2〜2.5倍ダメージ、槍でブレイク延長・斧でODゲージ減少（暫定）" };
const counter = { cooldown: 5, description: "通常攻撃を回避して2倍反撃（3回）・攻撃10%UP（2T、攻撃量は推定）" };
const delay = { cooldown: 5, damage: true, description: "自属性1〜1.25倍ダメージ後にスロウ（倍率分布・減衰・成功率は推定）" };
const phalanx = { cooldown: 5, phalanxCut: 50, description: "味方全体に全属性カット50%（1T）" } as const;

function fixedCopy(id: keyof typeof sharedActions, fixedJob: string) {
  return { ...sharedActions[id], fixedJob, actionId: id };
}

export const weaponAbilityActions: Readonly<Partial<Record<string, WeaponAbilityAction>>> = {
  ...debuffActions,
  ...statActions,
  ...sharedActions,
  "ex1-sword-saint:fixed:1": { fixedJob: "230201", cooldown: 10, description: "剣気全回復。武器固有の解放効果は一部のみ対応" },
  "ex2-the-glory:fixed:1": { fixedJob: "230301", cooldown: 8, description: "剣気全回復。ML30でCT6。武器固有の解放効果は一部のみ対応" },
  "ex1-sword-saint:fixed:2": { fixedJob: "230201", cooldown: 6, description: "メイン武器に応じて剣気を消費して共鳴" },
  "ex1-sword-saint:fixed:3": { fixedJob: "230201", cooldown: 3, chargeCost: 30, description: "ゲージ30%消費・剣気全回復" },
  "ex1-gunslinger:fixed:1": { fixedJob: "240201", cooldown: 4, description: "ターン経過なしで通常攻撃（共通の仮弾倉）" },
  "ex1-gunslinger:fixed:2": { fixedJob: "240201", cooldown: 4, description: "次の通常攻撃でTA、攻撃UP・防御DOWN（累積・6T）" },
  "ex1-gunslinger:fixed:3": { fixedJob: "240201", cooldown: 8, description: "弾を最大まで補充" },
  "ex2-soldier:fixed:1": { fixedJob: "240301", cooldown: 4, description: "確定TA（1T）とターン経過なしの通常攻撃。残弾数が上限" },
  "ex1-ninja:fixed:1": { fixedJob: "210201", cooldown: 6, description: "2方向の入力で忍術16種から選択。同じ印・弐を消費して追加効果" },
  "ex2-magic-warrior:fixed:1": { fixedJob: "210301", cooldown: 5, description: "ソード系は対応陣2個で全体強化。主人公の自属性攻撃UPに＋50ポイント（暫定）、ML30でゲージ30%UP" },
  "ex1-mechanic:fixed:1": { fixedJob: "290201", cooldown: 8, description: "コンパニオン起動・EN全回復。初回起動時にパーツを固定" },
  "ex1-mechanic:fixed:2": { fixedJob: "290201", cooldown: 4, damage: true, description: "起動時に設定したアクションマニューバを実行し、必要なENを消費" },
  "ex1-mechanic:fixed:3": { fixedJob: "290201", cooldown: 6, description: "味方全体の攻防15%UP（3T）、稼働中はEN＋5" },
  "class4-yamato:fixed:1": { fixedJob: "460301", cooldown: 6, damage: true, description: "解除可能な予兆の数値条件を入力して使用。自属性8倍、八塩折Lv＋1、解除条件を20%軽減（ML30で30%）" },
  "ex1-kenja:fixed:1": { fixedJob: "250201", cooldown: 2, description: "天眼陣を切替。攻撃時MP3を消費して全体を強化。解除時に自己弱体（量未確認）" },
  "ex1-kenja:fixed:2": fixedCopy("7300","250201"),
  "ex2-black-cat-sorcerer:fixed:1": { fixedJob: "250301", cooldown: 2, description: "ブラックチャームを切替。攻撃時MP3で全体を強化。ML30で解除時弱体なし" },
  "ex1-dancer:fixed:2": fixedCopy("9554","280201"),
  "ex1-dancer:fixed:3": fixedCopy("9555","280201"),
  "ex1-assassin:fixed:3": fixedCopy("7243","260201"),
  "origin1-wizard-origin:fixed:1": { fixedJob: "130501", cooldown: 6, damage: true, description: "刻印数＋1回攻撃後、味方に自属性刻印、自分のアビ性能UP（5T・暫定）" },
  "origin1-lancer-origin:fixed:1": { fixedJob: "190501", cooldown: 7, damage: true, description: "自属性3回。槍は弱点追撃・全員確定TA1回、斧は属性攻撃・連撃率DOWN。Lv50で両方" },
  "origin1-ranger-origin:fixed:1": { fixedJob: "170501", cooldown: 5, damage: true, dispel: true, description: "自属性3回・強化1つ消去・累積回避率UP（暫定）。Lv50で蒼箭傷3T" },
  "204601": { requiredJob: "170501", cooldown: 8, damage: true, description: "2倍＋弱体数×1倍（最大10倍）。強化消去・スロウ成功ターン終了時に再使用可能" },
  "204611": { requiredJob: "170501", cooldown: 5, damage: true, description: "1倍×5回・スロウ・ランダムな弱体2種（3T）" },
  "204621": { requiredJob: "170501", cooldown: 0, once: true, initialTurn: 31, description: "初回30T待機（味方アビ20hitごとに1T短縮）。使用時に自身の他アビ、毎ターン終了時に弱体アビが再使用可能（再使用不可を除く）" },
  "class5-panacea:fixed:1": { fixedJob: "120401", cooldown: 5, healing: true, heal: { percent: 30, flat: 150, cap: 5000, additiveCrest: true },
    description: "味方全体HP回復（最大HPの30%＋150・基礎上限5000、暫定）／弱体1つ回復／残り弱体を1T短縮" },
  "ex2-kengo:fixed:1": { fixedJob: "220301", cooldown: 5, description: "被ダメージまで必ずDA以上・TA率30%UP、クリティカル（3T）、ML30でゲージ50%UP" },
  "ex1-drum-master:fixed:1": { fixedJob: "270201", cooldown: 8, description: "味方全体の奥義ダメージ20%・上限10%・CB上限60%UP（1T）" },
  "ex1-drum-master:fixed:2": fixedCopy("3348","270201"),
  "ex1-drum-master:fixed:3": fixedCopy("3341","270201"),
  "ex2-rising-force:fixed:1": { fixedJob: "270301", cooldown: 7, description: "味方全体の奥義ダメージ30%・上限15%・CB上限70%UP（各1回）。ML30で全体テンション3T（初期Lv暫定）" },
  "ex1-samurai:fixed:1": { fixedJob: "220201", cooldown: 5, description: "敵からダメージを受けるまで必ず連続攻撃（TA率補正は未確認）" },
  "ex1-samurai:fixed:3": fixedCopy("7020","220201"),
  "ex1-ninja:fixed:2": fixedCopy("7070","210201"),
  "ex1-ninja:fixed:3": fixedCopy("7100","210201"),
  "ex1-assassin:fixed:2": fixedCopy("7242","260201"),
  "class4-apsaras:fixed:1": { fixedJob: "190301", cooldown: 6, damage: true,
    description: "自属性3回ダメージ・ブレイク延長。槍斧本数で倍率累積、ゲージ、2回発動、ML30は上限累積" },
  "class4-shieldsworn:fixed:1": { fixedJob: "470301", cooldown: 8,
    description: "攻撃行動なし・全体かばう・防御10倍UP・被ダメージ最大5,000・反撃6回（1T）、ML30は不死身1回。ターン末11倍・被ダメージUP20回" },
  "class4-lumberjack:fixed:1": { fixedJob: "410301", cooldown: 6,
    description: "木こりのうた（3T、ML30で4T）。味方がアビを3回使用するごとに反応（歌自体・CT0・自動発動を除く）。主人公奥義・被ダメージ、敵特殊技にも反応。強化版の確率未指定時は上振れのみ" },
  "class4-hound-dog:fixed:1": { fixedJob: "170301", cooldown: 5, damage: true,
    description: "自属性8倍（ML30で10倍）、完全回避・攻撃100%UP（1T）。回避時に5倍ダメージ・暗闇、ML30で強化1つ消去・スロウ" },
  "class4-cavalier:fixed:1": { fixedJob: "420301", cooldown: 7,
    description: "味方全体に自属性15%追撃（3T）。槍はブロックと敵対心UP、銃は被ダメ無効と敵対心DOWN" },
  "class5-viking:fixed:1": { fixedJob: "100401", cooldown: 6,
    description: "味方全体の通常攻撃与ダメージ20%UP（3T）。剣で確定TA、斧で30%追撃（1回）" },
  "class4-relic-buster:fixed:1": { fixedJob: "450301", cooldown: 5, heal: { percent: 20, flat: 0, cap: 2000, self: true, additiveCrest: true },
    description: "マシンセル5・HP回復。HP50%以上でストレングス、ML30は50%未満で逆境（3T）" },
  "class1-lancer:fixed:1": { ...leadDrive, fixedJob: "190001" },
  "class1-lancer:fixed:2": fixedCopy("221","190001"),
  "class2-dragoon:fixed:1": { ...leadDrive, fixedJob: "190101" },
  "class2-dragoon:fixed:2": fixedCopy("223","190101"),
  "class3-valkyrie:fixed:1": { ...leadDrive, fixedJob: "190201",
    description: "自属性3〜3.5倍ダメージ、槍でブレイク延長・斧でODゲージ減少（暫定）" },
  "class3-valkyrie:fixed:2": fixedCopy("222","190201"),
  "class3-valkyrie:fixed:3": fixedCopy("4512","190201"),
  "class1-grappler:fixed:1": { ...counter, fixedJob: "160001" },
  "class2-kung-fu:fixed:1": { ...counter, fixedJob: "160101" },
  "class3-ogre:fixed:1": { fixedJob: "160201", cooldown: 5,
    description: "通常攻撃を回避して3.5倍反撃（3回）・攻撃20%UP（2T、攻撃枠は推定）" },
  "class1-ranger:fixed:1": { ...dodgeAll, fixedJob: "170001" },
  "class2-marksman:fixed:1": { ...dodgeAll, fixedJob: "170101" },
  "class3-sidewinder:fixed:1": { ...dodgeAll, fixedJob: "170201",
    description: "主人公が敵の全ての攻撃を回避・攻撃100%UP（1T、攻撃枠暫定）" },
  "class2-marksman:fixed:3": fixedCopy("2070", "170101"),
  "class3-sidewinder:fixed:3": fixedCopy("2080", "170201"),
  "class1-grappler:fixed:2": fixedCopy("40", "160001"),
  "class3-weapon-master:fixed:2": fixedCopy("50", "100201"),
  "class3-hawkeye:fixed:3": fixedCopy("190", "140201"),
  "class3-ogre:fixed:2": fixedCopy("4100", "160201"),
  "class3-ogre:fixed:3": fixedCopy("270", "160201"),
  "class1-ranger:fixed:2": fixedCopy("4120", "170001"),
  "class2-marksman:fixed:2": fixedCopy("4121", "170101"),
  "201631": { cooldown: 10, description: "主人公の奥義ゲージ100%UP、さらにターン終了時に100%UP（2T）" },
  "ex1-samurai:fixed:2": fixedCopy("7010", "220201"),
  "class1-wizard:fixed:1": { ...etherBlast, fixedJob: "130001" },
  "class1-wizard:fixed:2": fixedCopy("4010", "130001"),
  "class2-sorcerer:fixed:1": { ...etherBlast, fixedJob: "130101" },
  "class2-sorcerer:fixed:2": fixedCopy("4020", "130101"),
  "class2-sorcerer:fixed:3": fixedCopy("1410", "130101"),
  "class2-cleric:fixed:3": fixedCopy("4000", "120101"),
  "class4-warlock:fixed:1": { fixedJob: "130301", cooldown: 5, damage: true,
    description: "自属性4〜5倍（暫定）。ML20でダメージアビリティの再使用を1T短縮、ML30で6倍と味方全体に主人公属性の刻印＋1" },
  "class3-hermit:fixed:1": { fixedJob: "130201", cooldown: 5, damage: true,
    description: "敵全体に自属性3〜4倍ダメージ（敵1体時4.5〜6倍・減衰暫定）" },
  "class3-hermit:fixed:2": fixedCopy("1300", "130201"),
  "class3-hermit:fixed:3": { ...fixedCopy("160", "130201"), cooldown: 2,
    description: "次のダメージアビリティの固有倍率を110%UP（魔力の奔流込み、累積最大300%）、使用ターン防御10%DOWN（暫定）" },
  "class2-dragoon:fixed:3": fixedCopy("4500", "190101"),
  "ex1-kenja:fixed:3": fixedCopy("7233", "250201"),
  "class1-enhancer:fixed:2": fixedCopy("200", "150001"),
  "class2-arcana-swordsman:fixed:2": fixedCopy("201", "150101"),
  "class2-arcana-swordsman:fixed:3": fixedCopy("220", "150101"),
  "202071": { requiredJob: "100301", cooldown: 7, damage: true, description: "4倍ダメージ後に片面攻防25%DOWN（180秒）・自己上限50%UP（2T）。ウールヴヘジン中は通常攻撃後に自動発動" },
  "200721": { cooldown: 5, chargeCost: 100, description: "4T攻防50%UP・確定TA・30%追撃・弱体耐性大幅UP（暫定で無効扱い）・アビリティ使用不可" },
  "class1-enhancer:fixed:1": { ...delay, fixedJob: "150001" },
  "class2-arcana-swordsman:fixed:1": { ...delay, fixedJob: "150101" },
  "class1-fighter:fixed:1": { ...burst, fixedJob: "100001" },
  "class2-warrior:fixed:1": { ...burst, fixedJob: "100101" },
  "class3-weapon-master:fixed:1": { ...burst, fixedJob: "100201", description: "主人公が即座に奥義発動可能・攻撃25%UP（1T・枠暫定）" },
  "class4-berserker:fixed:1": { ...burst, fixedJob: "100301", description: "即座に奥義発動可能・攻撃50%UP・CBダメージ30%UP（1T）。ML30で奥義ダメージ20%・上限10%UP（1回・暫定）" },
  "class1-knight:fixed:1": { ...phalanx, fixedJob: "110001" },
  "class1-knight:fixed:2": fixedCopy("2040", "110001"),
  "class2-fortress:fixed:2": fixedCopy("2041", "110101"),
  "class2-fortress:fixed:3": fixedCopy("120", "110101"),
  "class3-holy-saber:fixed:3": fixedCopy("302", "110201"),
  "class3-bishop:fixed:3": fixedCopy("3030", "120201"),
  "class3-holy-saber:fixed:2": fixedCopy("2043", "110201"),
  "class2-fortress:fixed:1": { ...phalanx, fixedJob: "110101" },
  "class3-holy-saber:fixed:1": { cooldown: 5, fixedJob: "110201", phalanxCut: 70, description: "味方全体に全属性カット70%（1T）。イージスブーンで主人公の別枠攻撃10%UP（1T・単独参戦を仮定）" },
  "class1-priest:fixed:1": { ...healAll, fixedJob: "120001" },
  "class2-cleric:fixed:1": { ...healAll, fixedJob: "120101" },
  "class2-cleric:fixed:2": fixedCopy("3021", "120101"),
  "class3-bishop:fixed:1": { cooldown: 5, fixedJob: "120201", healing: true, heal: { percent: 25, flat: 150, cap: 2000 },
    description: "味方全体のHPを25%＋150回復（基礎上限2,000・暫定）。救済の光で主人公の別枠攻撃10%UP（1T・単独参戦を仮定）" },
  "class3-bishop:fixed:2": fixedCopy("3040", "120201"),
  "class4-sage:fixed:1": { cooldown: 5, fixedJob: "120301", healing: true, heal: { percent: 30, flat: 150, cap: 3000, additiveCrest: true },
    description: "味方全体のHPを30%＋150回復。基礎上限は暫定3,000、ML30で推定5,000・弱体効果を2T短縮（最低1T）。希望の光で主人公の別枠攻撃10%UP（1T・単独参戦を仮定）" },
  "class3-gladiator:fixed:1": { fixedJob: "300201", cooldown: 5, description: "次の奥義を第2枠の同属性の剣・刀に変更、奥義ダメージ20%UP（1T・暫定）" },
  "class3-gladiator:fixed:2": fixedCopy("200491", "300201"),
  "class3-gladiator:fixed:3": fixedCopy("200501", "300201"),
  "ex1-alchemist:fixed:2": fixedCopy("3120", "200201"),
  "ex1-alchemist:fixed:3": { ...fixedCopy("3130", "200201"), description: "味方全体の奥義ゲージ10%UP（鼓舞の心得込み・各人の上昇量補正を適用）" },
  "130": { cooldown: 6, description: "味方全体に弱体無効1回" },
  "752": { cooldown: 7, description: "味方全体にバリア1,500（3T）" },
  "3219": { cooldown: 5, healing: true, description: "味方全体の弱体を1つ回復しバリア500（3T）" },
  "3048": { cooldown: 5, dispel: true, description: "敵全体の消去可能な強化を1つ無効化（単体戦対応）" },
  "class1-fighter:fixed:2": { ...statActions["10"], fixedJob: "100001", actionId: "10" },
  "class2-warrior:fixed:2": { ...statActions["11"], fixedJob: "100101", actionId: "11" },
  "class3-weapon-master:fixed:3": { ...statActions["15"], fixedJob: "100201", actionId: "15" },
  "class1-priest:fixed:2": { ...statActions["20"], fixedJob: "120001", actionId: "20" },
  "class2-kung-fu:fixed:2": { ...statActions["41"], fixedJob: "160101", actionId: "41" },
  "class2-kung-fu:fixed:3": { ...statActions["3050"], fixedJob: "160101", actionId: "3050" },
  "class2-warrior:fixed:3": { ...debuffActions["1000"], fixedJob: "100101", actionId: "1000" },
  "class3-dark-fencer:fixed:2": { ...debuffActions["1600"], fixedJob: "150201", actionId: "1600" },
  "class3-dark-fencer:fixed:3": { ...debuffActions["1500"], fixedJob: "150201", actionId: "1500" },
  "class3-dark-fencer:fixed:1": { fixedJob: "150201", cooldown: 5, damage: true, description: "自属性2〜2.5倍ダメージ後にスロウ（倍率分布・減衰・成功率は推定）" },
  "class3-sidewinder:fixed:2": { ...debuffActions["4122"], fixedJob: "170201", actionId: "4122" },
  "class4-spartan:fixed:1": { fixedJob: "110301", cooldown: 5, description: "全属性カット70%・弱体耐性40%UP・主人公の攻撃10%UP・ML30でブロック30%追加（1T）" },
  "203621": { cooldown: 6, damage: true, dispel: true, description: "1倍×6・両面攻防25%DOWN（180秒）・強化1つ消去・完全回避1回。敵特殊技で再使用可能" },
  "203631": { cooldown: 9, description: "被ダメージ無効2回、弱体無効・ディスペルガード各1回。闇の名声Lv5で全体化" },
  "203651": { cooldown: 6, description: "同属性の味方と最大HP10%ずつ消費・血の誓印でTA・アビ性能UP、防御DOWN、奥義後追加ダメージ。2人以上と契約中はターン末に全解除し主人公に現在HPの50%の無属性ダメージ（暫定）" },
  "class4-monk:fixed:1": { fixedJob: "430301", cooldown: 5, description: "カウンター3回（2T）・武芸Lv＋1（ML30で＋2）。専用武器で5回（3T）" },
  "class4-chrysaor:fixed:1": { fixedJob: "300301", cooldown: 4, description: "次の奥義を第2枠の同属性の剣・刀に変更、奥義ダメージ20%・上限10%UP。ML30でゲージ＋30%" },
  "class5-manadiver:fixed:1": { fixedJob: "130401", cooldown: 6, damage: true,
    description: "自属性7倍ダメージ・味方全体に主人公属性の刻印＋1・敵CT吸収成功時にゲージ30%UP（暫定）" },
  // knowledge/jobs/<tier>/<slug>.md, アビリティ1. These buttons simulate the weapon trigger only.
  "ex1-assassin:fixed:1": { fixedJob: "260201", description: "秘器を選択して使用（戦闘内の残数のみ消費）", cooldown: 1 },
  "class4-wrestler:fixed:1": { fixedJob: "160301", cooldown: 5,
    description: "被ダメージで3.5倍反撃（3回）・防御30%UP・敵対心UP（2T）。ML30で完全敵対心と逆境" },
  "class4-elysian:fixed:1": { fixedJob: "180301", cooldown: 7,
    description: "味方全体の回復量UP・回復上限UP（楽器20%／他10%、以降各＋5ポイントで最大30%／20%・3T）、属性攻撃UPと全体攻防5%UP（単独参戦・3T）。ML30では回復強化永続・弱体耐性UP" },
  "class4-chaos-ruder:fixed:1": { fixedJob: "150301", cooldown: 5, damage: true,
    description: "自属性3倍ダメージ・スロウ、ML30で累積攻防10%DOWN（最大30%・180秒）。倍率・減衰・成功率は暫定" },
  "class5-king:fixed:1": { fixedJob: "140401", cooldown: 5,
    description: "トレハン3回・弱点属性追撃30%（3T）、2T後に強襲・ブレイク攻撃UP・ダメージアビリティ再使用可" },
  "class5-sumahihito:fixed:1": { fixedJob: "160401", cooldown: 5,
    description: "被ダメージ時に反撃3回・敵対心大幅UP・防御150%UP（2T）、弱体無効1回。取組中は天割りに切り替え" },
  "class5-boogeyman:fixed:1": { fixedJob: "170401", cooldown: 9, damage: true,
    description: "自属性2倍×8、敵被ダメージ加算（1T）、暗夜の銃口（2T）。闇の名声Lv5で16hit・銃口3T・再攻撃1T" },
  "class5-mariachi:fixed:1": { fixedJob: "180401", cooldown: 7,
    description: "ソンブレロ（5T）・毎ターンFCゲージ＋20%。攻撃開始時にゲージ30%を消費して全体の攻防・連撃・通常ダメージUP" },
  "class1-thief:fixed:1": { fixedJob: "140001", cooldown: 5,
    description: "攻撃20%UP、ブレイク時に攻撃大幅UP（1回・1T、倍率は暫定）" },
  "class1-thief:fixed:2": fixedCopy("6000", "140001"),
  "class3-superstar:fixed:1": { fixedJob: "180201", cooldown: 7,
    description: "味方全体の回復量・回復上限UP（楽器メインで性能UP）と攻防5%UP（単独参戦・3T）" },
  "class3-superstar:fixed:2": fixedCopy("1900", "180201"),
  "class3-superstar:fixed:3": fixedCopy("266", "180201"),
  "ex1-dancer:fixed:1": { fixedJob: "280201", cooldown: 5, description: "自分の最大HP10%減少（累積）、完全回避・必ず連撃・TA率50%UP（1T）" },
  "ex2-tormentor:fixed:1": { fixedJob: "260301", description: "秘器を選択して使用（戦闘内の残数のみ消費）", cooldown: 1 },
  "ex2-doctor:fixed:1": { fixedJob: "200301", cooldown: 6, description: "キュアポーション1個生成・ターン終了時に味方全体の解除可能な弱体を全回復。ML30で攻防10%UP（累積30%）" },
  "class5-paladin:fixed:1": { fixedJob: "110401", cooldown: 5, description: "味方全体の被ダメージを主人公の有利対象の属性に変換し、同属性を80%カット（1T）" },
  "class1-harpist:fixed:1": { fixedJob: "180001", cooldown: 7,
    description: "味方全体の回復量・回復上限UP（楽器メインで性能UP・3T）" },
  "class1-harpist:fixed:2": fixedCopy("1701", "180001"),
  "class3-hawkeye:fixed:1": { fixedJob: "140201", cooldown: 5,
    description: "攻撃15%UP、ブレイク時に攻撃大幅UP（1回・1T、倍率は暫定）" },
  "class3-hawkeye:fixed:2": fixedCopy("6002", "140201"),
  "ex2-masquerade:fixed:1": { fixedJob: "280301", cooldown: 7, description: "完全回避1回・回避率と敵対心UP（3T）・回避で味方の舞踏Lv＋1、ML30で追加攻撃" },
  "class2-minstrel:fixed:1": { fixedJob: "180101", cooldown: 7,
    description: "味方全体の回復量・回復上限UP（楽器メインで性能UP・3T）" },
  "class2-minstrel:fixed:2": fixedCopy("1702", "180101"),
  "class2-minstrel:fixed:3": fixedCopy("152", "180101"),
  "class2-raider:fixed:1": { fixedJob: "140101", cooldown: 5,
    description: "攻撃20%UP、ブレイク時に攻撃大幅UP（1回・1T、倍率は暫定）" },
  "class2-raider:fixed:2": fixedCopy("6001", "140101"),
  "class2-raider:fixed:3": fixedCopy("5010", "140101"),
  "class5-onmyoji:fixed:1": { fixedJob: "150401", cooldown: 10,
    description: "霊符5枚消費、3回行動（1T）・霊符の陣（3T）。通常後に追加ダメージと累積属性防御DOWN、奥義後に追加ダメージと強化消去。CBでゲージUP・有利属性カット" },
  "class4-vigilante:fixed:1": { fixedJob: "140301", cooldown: 5,
    description: "攻撃20%UP、ブレイク時に攻撃大幅UP（1回・1T、倍率は暫定）・クリティカル確率UP" },
  "ex1-alchemist:fixed:1": { fixedJob: "200201", cooldown: 7, healing: true, description: "キュアポーションを1個生成。錬金術の知見で本人のキュア60%、オール42%（暫定）" },
  "200551": { cooldown: 8, description: "コンパニオンウェポン装備時・3T目以降ゲージ20%消費、再攻撃・20%追撃（2T）。天聖は開幕使用可" },
  "201861": { cooldown: 6, description: "敵CT＋3・全体に自属性20%追撃（3T）・奥義ゲージ＋30%・主人公属性の刻印＋1" },
  "class4-robin-hood:fixed:1": { fixedJob: "440301", cooldown: 5, damage: true,
    description: "自属性1倍×5、ランダム弱体1種（ML30で2種・3T）。矢があればフォックストロット" },
};

export function jobAbilityName(id: string, name = id, masterLevel = 0, jobLevel = 1) {
  if (id.startsWith("origin1-") && jobLevel >= 50 && !name.endsWith("＋")) return name + "＋";
  const upgraded = ["class4-yamato:fixed:1", "class4-spartan:fixed:1", "class4-berserker:fixed:1", "class4-sage:fixed:1", "class4-warlock:fixed:1", "ex2-black-cat-sorcerer:fixed:1",
    "class4-monk:fixed:1", "class4-chaos-ruder:fixed:1", "class4-vigilante:fixed:1", "class4-elysian:fixed:1",
    "class4-lumberjack:fixed:1", "class4-shieldsworn:fixed:1", "ex2-kengo:fixed:1", "ex2-rising-force:fixed:1",
    "class4-apsaras:fixed:1", "class4-hound-dog:fixed:1", "class4-relic-buster:fixed:1",
    "class4-cavalier:fixed:1", "class4-robin-hood:fixed:1", "class4-chrysaor:fixed:1"].includes(id);
  return upgraded && masterLevel < 30 ? name.replace(/＋$/, "") : name;
}

export function classFiveCompanion(jobId: string | undefined, main: string | undefined, second: string | undefined) {
  if (jobId === "140401") return (main === "2" && second === "6") || (main === "6" && second === "2");
  return jobId === "180401" && main === "9" && second === "9";
}

export function requiresAmmunition(id: string) {
  return id === "200131" || id === "200581" || id === "ex1-gunslinger:fixed:1" || id === "ex2-soldier:fixed:1";
}

export function isFreikugel(weaponId = "") {
  // Fire is 44. 45 belongs to a different weapon.
  return /^104050(?:44|4[6-9]|50)00$/.test(weaponId);
}

export function isWasserspeier(weaponId = "") {
  return /^1040018[1-6]00$/.test(weaponId);
}

// These weapons change ID at each forging stage. Level alone cannot distinguish SSR and Rebuild.
const forgedFamilies = [
  // family, replica, SSR, rebuild, six element-changed variants
  ["ipetam","1030102800","1040102900","1040104000",/^1040104[1-6]00$/],
  ["nirvana","1030401900","1040402800","1040404500",/^104040(?:4[6-9]|5[01])00$/],
  ["kapilavastu","1030404100","1040406000","1040406100",/^1040406[2-7]00$/],
  ["keraunos","1030402000","1040402900","1040405200",/^1040405[3-8]00$/],
  ["avenger","1030301900","1040302300","1040303500",/^104030(?:3[6-9]|4[01])00$/],
  ["oliver","1030501700","1040501600","1040502700",/^104050(?:2[89]|3[0-3])00$/],
  ["gauntlet","1030602500","1040601700","1040603200",/^1040603[3-8]00$/],
  ["skofnung","1030003300","1040003500","1040005100",/^1040005[2-7]00$/],
  ["langeleik","1030800700","1040801300","1040802800",/^104080(?:29|3[0-4])00$/],
  ["romulus","1030202800","1040203000","1040204200",/^1040204[3-8]00$/],
  ["murakumo","1030900300","1040900300","1040902800",/^104090(?:29|3[0-4])00$/],
  ["muramasa","1030900400","1040900400","1040903500",/^104090(?:3[6-9]|4[01])00$/],
  ["nebuchad","1030503800","1040503500","1040503600",/^104050(?:3[7-9]|4[0-2])00$/],
  ["faust","1030103000","1040103000","1040104700",/^104010(?:4[89]|5[0-3])00$/],
  ["misericorde","1030104400","1040105500","1040105600",/^104010(?:5[7-9]|6[0-2])00$/],
  ["arabesque","1030108700","1040113400","1040113500",/^104011(?:3[6-9]|4[01])00$/],
  ["soulDrum","1030804100","1040810100","1040810200",/^1040810[3-8]00$/],
  ["proximo","1030008500","1040017300","1040017400",/^104001(?:7[5-9]|80)00$/],
  ["rosenbogen","1030701500","1040701700","1040702600",/^104070(?:2[7-9]|3[0-2])00$/],
] as const;

export function forgedWeapon(id = "") {
  for (const [family, replica, standard, rebuild, elements] of forgedFamilies) {
    if (id === replica) return { family, stage: "replica" } as const;
    if (id === standard) return { family, stage: "ssr" } as const;
    if (id === rebuild) return { family, stage: "rebuild" } as const;
    if (elements.test(id)) return { family, stage: "elemental" } as const;
  }
}

export function moraleCharge(jobId?: string, mainId?: string) {
  if ((jobId === "200201" || jobId === "200301") && forgedWeapon(mainId)?.family === "faust") return 16;
  return jobId === "200201" ? 10 : 5;
}

export function focusEffect(jobId?: string, mainId?: string) {
  const staff = forgedWeapon(mainId);
  const enhanced = staff?.family === "keraunos" && staff.stage !== "replica" &&
    ["130001","130101","130201","130301"].includes(jobId ?? "");
  return { enhanced, amount: (["130201","130301"].includes(jobId ?? "") ? 110 : 80) + (enhanced ? 20 : 0) };
}

export function avengerRage(jobId: string | undefined, mainId: string | undefined, actionId: string) {
  if (!["10","11","15","9292"].includes(actionId) || !["100001","100101","100201","100301"].includes(jobId ?? "")) return;
  const weapon = forgedWeapon(mainId);
  if (weapon?.family === "avenger") return weapon.stage;
}

export function skofnungStage(jobId?: string, weaponId?: string) {
  if (!["110001","110101","110201","110301","110401"].includes(jobId ?? "")) return;
  const weapon = forgedWeapon(weaponId);
  if (weapon?.family === "skofnung") return weapon.stage;
}

export function murakumoStage(jobId?: string, weaponId?: string) {
  if (jobId !== "220201" && jobId !== "220301") return;
  const weapon = forgedWeapon(weaponId);
  if (weapon?.family === "murakumo") return weapon.stage;
}

export function rosenbogenStage(jobId?: string, weaponId?: string) {
  if (!["170001","170101","170201","170301","170401"].includes(jobId ?? "")) return;
  const weapon = forgedWeapon(weaponId);
  if (weapon?.family === "rosenbogen") return weapon.stage;
}

export function gauntletStage(jobId?: string, weaponId?: string) {
  if (!["160001","160101","160201","160301"].includes(jobId ?? "")) return;
  const weapon = forgedWeapon(weaponId);
  if (weapon?.family === "gauntlet") return weapon.stage;
}

export function ipetam(jobId?: string, weaponId = "") {
  if (!["150001","150101","150201","150301"].includes(jobId ?? "")) return;
  const weapon = forgedWeapon(weaponId);
  if (weapon?.family === "ipetam") return weapon.stage;
}

export function emblemWeapon(weaponId = "") {
  if (/^1040013[2-7]00$/.test(weaponId)) return "originalSin";
  if (/^10402(?:09[7-9]|10[0-2])00$/.test(weaponId)) return "helmwige";
  if (/^104041(?:1[6-9]|2[01])00$/.test(weaponId)) return "pilgrimage";
  if (/^1040413[4-9]00$/.test(weaponId)) return "broom";
  if (/^1040910[3-8]00$/.test(weaponId)) return "tetra";
  if (/^1040412[2-7]00$/.test(weaponId)) return "demonic";
  if (/^1040308[4-9]00$/.test(weaponId)) return "barrage";
  if (/^1040508[0-5]00$/.test(weaponId)) return "storyteller";
  if (/^1040609[1-6]00$/.test(weaponId)) return "belt";
  if (/^104001(?:2[6-9]|3[01])00$/.test(weaponId)) return "xiphos";
  if (/^104080(?:7[6-9]|8[01])00$/.test(weaponId)) return "chanteuse";
  if (/^104070(?:7[5-9]|80)00$/.test(weaponId)) return "maverick";
  if (/^1040909[3-8]00$/.test(weaponId)) return "kaneshige";
  if (/^104051(?:0[6-9]|1[01])00$/.test(weaponId)) return "johnDoe";
  if (/^1040114[2-7]00$/.test(weaponId)) return "rudolfina";
  if (/^104081(?:09|1[0-4])00$/.test(weaponId)) return "helmholtz";
  if (/^10405(?:09[7-9]|10[0-2])00$/.test(weaponId)) return "syringe";
}

export function emblemMainSkill(jobId?: string, weaponId?: string) {
  const weapon = emblemWeapon(weaponId);
  if (weapon === "storyteller") return jobId === "140301" || jobId === "140401" ? weapon : undefined;
  if (weapon === "xiphos") return jobId === "110301" || jobId === "110401" ? weapon : undefined;
  if (weapon && { originalSin: "150301", helmwige: "190301", pilgrimage: "120301", broom: "250301", tetra: "210301", demonic: "130301", barrage: "100301", belt: "160301", chanteuse: "180301", maverick: "170301", kaneshige: "220301", johnDoe: "240301", rudolfina: "280301", helmholtz: "270301", syringe: "200301" }[weapon] === jobId) return weapon;
}

// Class IV weapons forged directly at 5★ with two fixed skills.
const fixedJobWeapons = [
  [/^1040312[0-5]00$/, "410301", "tallTales", "煙霞痼疾", "Tall-Tale_Teller"],
  [/^1040812[1-6]00$/, "410301", "ripVanWinkle", "煙霞痼疾", "Rip_Van_Winkle"],
  [/^1040214[0-5]00$/, "420301", "vanguard", "高車駟馬", "Vanguard"],
  [/^104051(?:2[6-9]|3[01])00$/, "420301", "mezieres", "高車駟馬", "Mezieres"],
  [/^1040417[2-7]00$/, "430301", "kanabo", "涓滴岩穿", "Kanabo"],
  [/^1040613[1-6]00$/, "430301", "armguards", "涓滴岩穿", "Ringed_Armguards"],
  [/^1040021[1-6]00$/, "450301", "reboot", "機神共鳴", "Prototype_Reboot"],
  [/^104051(?:3[89]|4[0-3])00$/, "450301", "selene", "機神解放", "Selene"],
  [/^104091(?:4[6-9]|5[01])00$/, "460301", "kusanagi", "邪払三戒", "Kusanagi"],
  [/^104031(?:7[5-9]|80)00$/, "470301", "suppressor", "ボーライドクラッシュ", "Fight_Suppressor"],
] as const;

export function fixedJobWeapon(weaponId = "") {
  return fixedJobWeapons.find(([pattern]) => pattern.test(weaponId));
}

export function fixedMainSkill(jobId?: string, weaponId?: string) {
  const weapon = fixedJobWeapon(weaponId);
  return weapon && weapon[1] === jobId ? weapon[2] : undefined;
}

// Six elemental variants in weapons.v1.json. These weapons are created at 4★.
export function classFiveWeapon(weaponId = "") {
  if (/^104031(?:8[5-9]|90)00$/.test(weaponId)) return "norden";
  if (/^1040424[4-9]00$/.test(weaponId)) return "ravdos";
  if (/^1040917[3-8]00$/.test(weaponId)) return "reito";
  if (/^1040517[4-9]00$/.test(weaponId)) return "lux";
  if (/^1040817[3-8]00$/.test(weaponId)) return "guitarron";
  if (/^1040620[2-7]00$/.test(weaponId)) return "sumo";
  if (/^1040121[3-8]00$/.test(weaponId)) return "cometa";
  if (/^1040120[3-8]00$/.test(weaponId)) return "diadem";
}

export function classFiveMainSkill(jobId?: string, weaponId?: string) {
  const weapon = classFiveWeapon(weaponId);
  if (weapon && { norden: "100401", ravdos: "120401", reito: "150401", lux: "170401", guitarron: "180401", sumo: "160401", cometa: "130401", diadem: "140401" }[weapon] === jobId) return weapon;
}

export function bladeResonance(weaponId?: string) {
  if (weaponId === "1040016100") return { cost: 3, effect: "ushumgal", cooldown: 6 };
  if (weaponId === "1040908800") return { cost: 2, effect: "空蝉", cooldown: 6 };
  if (/^104001(?:1[3-9]|2[0-4])00$/.test(weaponId ?? "")) return { cost: 2, effect: "charge", cooldown: 5 };
}

// Saved battles store the remaining initial turn of Burst Refrain (normally turn 6).
// The same reduction applies to shorter red standbys, independently of recast timers.
export function wizardInitialTurn(id: string, initialTurn = 1, wizardBurst?: number) {
  if (!wizardBurst || jobCategories[id] !== "ダメージ") return initialTurn;
  return Math.max(1, initialTurn - (6 - wizardBurst));
}

export function equippedWeaponAction(id: string, protagonist: { jobId?: string; abilityIds?: (string | null)[] },
  main?: { weaponId: string; level?: number; emblem?: string }) {
  // Origin has its own shared cooldown and fighter-spirit state for this action.
  if (id === "200721" && protagonist.jobId === "100501") return;
  const action = Object.hasOwn(weaponAbilityActions, id) ? weaponAbilityActions[id] : undefined;
  if (!action || (action.requiredJob && protagonist.jobId !== action.requiredJob) ||
      (action.mainWeapon && main?.weaponId !== action.mainWeapon) || (main?.level ?? 1) < (action.minimumLevel ?? 1)) return;
  if (action.fixedJob) {
    if (protagonist.jobId !== action.fixedJob) return;
  } else if (!protagonist.abilityIds?.includes(id)) return;
  const hero = emblemMainSkill(protagonist.jobId, main?.weaponId);
  if (protagonist.jobId === "210201" && (id === "200431" || id === "200411"))
    return { ...action, description: id === "200431" ? "忍者は魔法陣なし・短縮対象なし。奥義ゲージ30%を消費" : "忍者は魔法陣なし・追撃付与なし" };
  if ((action.actionId ?? id) === "3130" && moraleCharge(protagonist.jobId, main?.weaponId) === 16)
    return { ...action, description: "森羅万象の理・味方全体の奥義ゲージ16%UP（各人の上昇量補正を適用・暫定）" };
  if ((action.actionId ?? id) === "7010") {
    const katana = murakumoStage(protagonist.jobId, main?.weaponId);
    if (katana && katana !== "replica")
      return { ...action, chargeCost: 20, description: action.description?.replace("ゲージ30%消費", "ゲージ20%消費（天叢雲剣）") };
  }
  if (hero === "maverick" && id === "class4-hound-dog:fixed:1")
    return { ...action, description: action.description + "・単体かばう1T・攻撃／被弾／回避でゲージ＋5（3T・暫定）" };
  if (hero === "chanteuse" && main?.emblem === "天聖" && id === "3335")
    return { ...action, description: "全体のDA率80%・TA率30%UP（3T・天聖でゲージ上昇量DOWNなし）" };
  if (hero === "xiphos" && main?.emblem === "天聖" && id === "612")
    return { ...action, description: action.description + "・かばう（1T）" };
  if (hero === "xiphos" && main?.emblem === "魔獄" && id === "613")
    return { ...action, description: action.description + "・指定した味方にバリア2000（3T、対象は暫定）" };
  if (["2040","2041","2043"].includes(action.actionId ?? id) && skofnungStage(protagonist.jobId, main?.weaponId))
    return { ...action, description: action.description + "・自身に防御20%UP（3T、暫定）" };
  if (hero === "belt" && id === "class4-wrestler:fixed:1")
    return { ...action, description: action.description + "・かばう（1T）" };
  if (hero === "belt" && main?.emblem === "天聖" && id === "987")
    return { ...action, description: action.description + "・全体にゲージ上昇量＋15%（3T仮定）" };
  if (hero === "belt" && main?.emblem === "魔獄" && id === "6131")
    return { ...action, description: action.description + "・被ダメージ無効（1回）" };
  if (hero === "storyteller" && id === "6009")
    return { ...action, description: action.description?.replace("トレハン3回", (main?.emblem === "天聖" ? "敵全体に" : "") + "トレハン4回") };
  if (hero === "barrage" && main?.emblem === "魔獄" && id === "9292")
    return { ...action, chargeCost: 0, description: "全体の攻撃40%UP（片面）・上限5%UP（3T）・ゲージ消費なし（暫定）" };
  if (hero === "barrage" && main?.emblem === "天聖" && id === "462")
    return { ...action, description: "味方全体のクリティカル発動率50%・倍率＋50%（3T、暫定）" };
  if (hero === "demonic" && main?.emblem === "魔獄" && id === "467")
    return { ...action, description: "味方全体に自属性20%追撃（5T）" };
  if (hero === "pilgrimage" && main?.emblem === "天聖" && id === "752")
    return { ...action, description: "味方全体にバリア2,000（3T）", cooldown: 6 };
  if ((action.actionId ?? id) === "160") {
    const focus = focusEffect(protagonist.jobId, main?.weaponId);
    return { ...action, description: "次のダメージアビリティの固有倍率を" + focus.amount +
      "%UP（累積最大300%）" + (focus.enhanced ? "、防御DOWNなし（武器補正は暫定）" : "、使用ターン防御10%DOWN（暫定）") };
  }
  if (hero === "demonic" && id === "class4-warlock:fixed:1")
    return { ...action, description: action.description + "・自身に弱点属性追撃20%（3T）" };
  if (hero === "demonic" && main?.emblem === "天聖" && id === "2081")
    return { ...action, description: action.description + "・防御25%DOWN（片面）" };
  const rage = avengerRage(protagonist.jobId, main?.weaponId, action.actionId ?? id);
  if (rage) return { ...action, cooldown: action.cooldown - Number(rage !== "replica"),
    description: action.description + "・主人公の攻撃UPのみ1T延長（暫定）" };
  const skill = classFiveMainSkill(protagonist.jobId, main?.weaponId);
  if (skill === "lux" && id === "203631") return { ...action, cooldown: 7 };
  if (skill === "lux" && id === "203621") return { ...action, description: action.description + "・弱体耐性20%DOWNと命中率50%DOWN" };
  if (skill === "lux" && id === "203651") return { ...action, description: action.description + "・TA後に2倍追加ダメージ" };
  if (skill === "guitarron" && id === "203891") return { ...action, description: action.description?.replace("アルパ3","アルパ2") };
  if (skill === "guitarron" && id === "203871") return { ...action, description: action.description + "・累積連撃率／自属性防御DOWN" };
  if (skill === "guitarron" && id === "203881") return { ...action, description: action.description + "・FC＋15%と累積上限UP" };
  if (skill === "sumo" && id === "203541") return { ...action, initialTurn: 6, description: action.description?.replace("初回10T","初回5T") };
  if (skill === "sumo" && id === "203531") return { ...action, description: "最大HP40%消費・ガッツ1回・追撃50%・逆境・通常与ダメと上限20%UP（3T）" };
  if (skill === "sumo" && id === "203521") return { ...action, description: "7倍×2・攻撃大幅UP1回（1T）・防御25%DOWN・被ダメ30%UP6回" };
  if (skill === "diadem" && id === "202731") return { ...action, description: action.description + "・コンパニオン装備時、バンクウェット中に通常攻撃後も発動" };
  if (skill === "diadem" && id === "202741") return { ...action, description: action.description + "・コンパニオン装備時、トレハンプラスLvでさらに強化（最大13T）" };
  if (skill === "cometa" && id === "201851") return { ...action, description: "4倍・確定TAと2回行動（2T）。ゲージ消費50%から自属性刻印1個につき10%軽減" };
  if (skill === "cometa" && id === "201861") return { ...action, description: action.description + "・通常与ダメ10%・DA50%・TA20%UP（3T）" };
  if (skill === "cometa" && id === "201871") return { ...action, description: action.description + "・アビと奥義の性能UP（6T）" };
  if (skill === "ravdos" && id === "201761") return { ...action, once: false, cooldown: 12,
    description: "11T目以降、10倍ダメージ・強化全消去・味方全体のHPと弱体全回復（波動の才覚・再使用12T）" };
  if (skill === "norden" && id === "201631") return { ...action,
    description: "奥義ゲージ＋100%・終了時ゲージ＋100%（4T）。使用時と効果終了時に奥義再発動1回" };
  if (skill === "norden" && id === "201661") return { ...action,
    description: action.description + "。味方全体で40hit以上のターン終了時に自動発動" };
  if (skill === "norden" && id === "201641") return { ...action, description: action.description + "。主人公の通常攻撃を3分割（1T）" };
  if (skill === "ravdos" && id === "201741") return { ...action, description: "弱体無効・確定TA・強化消去耐性・追撃30%各1回。特殊技後の回復3回" };
  if (skill === "ravdos" && id === "201751") return { ...action, description: action.description + "。自属性追撃10%追加" };
  if (skill === "reito" && id === "203435") return { ...action, description: action.description?.replace("霊符3枚", "霊符2枚") };
  if (skill === "reito" && id === "203440") return { ...action, description: "全体ゲージ30%UP・高揚3T。霊符を消費せず即奥義・再発動1回" };
  if (skill === "reito" && id === "203443") return { ...action,
    description: action.description + "。五行封印時は強化6個消去、DA・TA・命中率DOWN（6T）" };
  return action;
}
