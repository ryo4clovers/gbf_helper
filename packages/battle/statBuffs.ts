import { grandeDaBonus, rosenbogenStage, skofnungStage, gauntletStage, focusEffect, avengerRage, fixedMainSkill, emblemMainSkill, forgedWeapon } from "@gbf/calculator/protagonist/weaponAbilityActions.js";
import { chipCount, type MechanicChip, type MechanicAction, type MechanicUnit } from "@gbf/calculator/protagonist/mechanic.js";
import { z } from "zod";

import { characterWeaponTraits } from "@gbf/calculator/character/characterCombatProfiles.js";
import type { BattleDamageEffects } from "@gbf/calculator/damage/common/battleDamageEffects.js";
import type { DeckSnapshot } from "@gbf/calculator/types/index.js";
import type { BattleActionState } from "./battleActionGenerator.js";

// The icon alone is not a stacking key. For example, Rage and Taking Chances II both use 1001.
const frames = {
  partyEcho: { status: "1383", label: "自属性追撃" },
  loggerCritical: { status: "1279", label: "大伐断・クリティカルUP（発動率約70%）" },
  songStrength: { status: "", label: "木こりのうた・ストレングス" },
  vanguardStrength: { status: "", label: "高車駟馬・ストレングス" },
  ripHealing: { status: "", label: "煙霞痼疾・回復性能UP" },
  octaviaCritical: { status: "", label: "オクタヴィア・確定クリティカル倍率" },
  octaviaCap: { status: "", label: "オクタヴィア・ダメージ上限UP" },
  octaviaAmp: { status: "", label: "オクタヴィア・通常攻撃の与ダメージUP" },
  norden: { status: "", label: "通常攻撃与ダメージUP" },
  axeEcho: { status: "1383", label: "ノルデン・ハル・追撃（1回）" },
  block: { status: "", label: "ブロック" },
  cavalryResistance: { status: "1003", label: "弱体耐性UP" },
  cavalrySafe: { status: "", label: "敵対心大幅DOWN" },
  cavalryTarget: { status: "", label: "敵対心大幅UP" },
  duty: { status: "", label: "被ダメージ無効" },
  apocryphaBase: { status: "", label: "アポクリファ・奥義ダメージUP" },
  limitBurst: { status: "", label: "奥義ダメージUP（1回）" },
  limitCap: { status: "", label: "奥義ダメージ上限UP（1回）" },
  samurai: { status: "1044", label: "画竜点睛・被ダメージまでDA率UP" },
  kingEcho: { status: "1383", label: "アペリティフ・弱点属性追撃" },
  successor: { status: "", label: "仮初めの継承者・攻防／連撃率／敵対心UP" },
  trueHeir: { status: "", label: "真の継承者・攻防／連撃率UP／使用間隔短縮" },
  backing: { status: "", label: "バッキングコマンド・強化消去無効／クリティカル／会心／通常与ダメージUP" },
  backingLead: { status: "", label: "バッキングコマンド・全体強化と攻撃後追加ダメージ" },
  bout: { status: "", label: "取組・2回行動／攻撃50%・防御500%UP／確定DA" },
  champ: { status: "", label: "白星・攻撃30%UP／確定TA" },
  boutAmp: { status: "", label: "武身納型・通常攻撃与ダメージUP" },
  boutEcho: { status: "", label: "武身納型・確定TA／追撃" },
  sumo: { status: "", label: "不知火の構え・防御150%UP" },
  muzzle: { status: "", label: "暗夜の銃口・乱撃2hit・通常攻撃後に3回追加ダメージ" },
  talisman: { status: "", label: "霊符の陣・必ず連撃・TA率＋50%・アビ与ダメージ上昇" },
  sombrero: { status: "", label: "ソンブレロ" },
  sombreroParty: { status: "", label: "ソンブレロ・攻防・連撃・通常攻撃ダメージUP" },
  stance: { status: "", label: "陣・攻撃と防御・連撃率・弱体耐性UP" },
  stanceEnd: { status: "", label: "陣解除・攻防／連撃率／弱体耐性DOWN・敵対心UP" },
  specialBomb: { status: "1279", label: "スペシャルボム・確定クリティカル倍率＋" },
  catEcho: { status: "", label: "黒猫道士・自属性追撃" },
  threeWisdoms: { status: "1044", label: "三明・確定TA" },
  waltz: { status: "", label: "ヴェニーズワルツ" },
  mitrahFire: { status: "1446", label: "赫灼菩薩の神性・火属性攻撃UP" },
  mitrahDamage: { status: "1984", label: "赫灼菩薩の神性・与ダメージ上昇" },
  waltzLevel: { status: "", label: "ワルツ・自属性攻撃／上限UP累積" },
  martial: { status: "", label: "マーシャル・コレオグラフィ" },
  danceSharp: { status: "", label: "仮面舞踏会・攻撃大幅UP（1回）" },
  velocity: { status: "", label: "ハイパーヴェロシティ・属性攻撃UP" },
  velocityDodge: { status: "", label: "回避率UP" },
  velocityGuard: { status: "", label: "有利属性ダメージ軽減" },
  enthusiasm: { status: "", label: "インスージアズム" },
  ties: { status: "", label: "エヴァーラスティングタイズ・バンド人数" },
  kenbun: { status: "", label: "見聞一刀・敵対心100%／完全回避" },
  gamble: { status: "7608", label: "参伍博戯・3分割" },
  chivalry: { status: "7724", label: "義侠の神髄" },
  hiding: { status: "", label: "ハイディング・回避率と連撃率UP" },
  choke: { status: "", label: "チョーク・通常攻撃全体化" },
  gloryVow: { status: "", label: "白の盟約" },
  gloryGuard: { status: "", label: "被ダメージ減少（3000）" },
  swordGuts: { status: "", label: "斬釘截鉄・HP25%以上でガッツ" },
  lapin: { status: "", label: "ブランシュラパン・復活待ち" },
  lapinBack: { status: "", label: "ブランシュラパン・復活後" },
  arcane: { status: "", label: "魔術結界" },
  jomsFlurry: { status: "", label: "ヨムスボルグ・通常攻撃3分割" },
  ravdosEcho: { status: "1383", label: "自属性追撃（1回）" },
  pneumaEcho: { status: "1383", label: "プネウマ・自属性追撃" },
  jomsCap: { status: "", label: "ヨムスボルグ・ダメージ上限UP（1回）" },
  jomsAccuracy: { status: "", label: "弱体成功率UP" },
  ipetamAccuracy: { status: "", label: "カウント・ゼロ・弱体成功率UP" },
  nirvanaHealing: { status: "", label: "アカシックレコード・回復性能UP" },
  reincarnation: { status: "", label: "自動復活・1回（武器）" },
  jomsElement: { status: "", label: "自属性攻撃UP" },
  swordElement: { status: "", label: "魔法陣・対応属性攻撃UP" },
  mechanicPower: { status: "1104", label: "パワー・攻撃UP（累積）" },
  mechanicDA: { status: "1004", label: "クイック・DA率UP（累積）" },
  mechanicTA: { status: "1044", label: "クイック・TA率UP（累積）" },
  mechanicGuard: { status: "", label: "コンパニオン・ガード" },
  mechanicHate: { status: "", label: "ヘイト・防御UP・敵対心UP" },
  swordGuard: { status: "", label: "ファイアソード・ガード" },
  swordIce: { status: "", label: "アイスソード・属性変換と軽減" },
  swordWind: { status: "", label: "ウィンドソード・アビリティ上限UP" },
  lava: { status: "", label: "ラーヴァシールド・弱体耐性UP" },
  flareCritical: { status: "", label: "フレアセイバー・クリティカル" },
  heatWind: { status: "", label: "ヒートウィンド・ゲージ上昇量UP" },
  heatReady: { status: "", label: "ヒートウィンド・特殊技待機" },
  madHealth: { status: "", label: "マッドバイタリティ・最大HP減少（累積・回復不可）" },
  madResistance: { status: "", label: "マッドバイタリティ・弱体耐性UP" },
  madCounter: { status: "", label: "マッドバイタリティ・反撃" },
  outperform: { status: "", label: "トランセンド・奥義再発動／性能UP（1回）" },
  outperformPower: { status: "", label: "トランセンド・奥義性能UP（1回）" },
  outperformLoss: { status: "", label: "トランセンド・ターン終了時HP減少（回復不可）" },
  tag: { status: "", label: "タッグチーム・奥義性能UP" },
  tagCharge: { status: "", label: "タッグチーム・奥義再発動" },
  match: { status: "", label: "エキサイトマッチ" },
  songSharp: { status: "", label: "ファイティングソング・攻撃大幅UP" },
  heel: { status: "", label: "ヒール・タイム" },
  falseFinish: { status: "1073", label: "受けの美学・ガッツ1回" },
  xiphosGuts: { status: "1073", label: "精兵の賦性・ガッツ1回" },
  xiphosStrength: { status: "", label: "英俊豪傑・ストレングス（10〜20%）" },
  diatonic: { status: "", label: "ダイアトニック" },
  minuet: { status: "", label: "アッチェレランド・メヌエット" },
  harmonyTA: { status: "", label: "ダイアトニック・確定TA" },
  harmonyGuard: { status: "", label: "ダイアトニック・被ダメージ減少" },
  harmonyEcho: { status: "", label: "ダイアトニック・追撃" },
  harmonySupp: { status: "", label: "ダイアトニック・与ダメージ上昇" },
  harmonyAttack: { status: "", label: "ダイアトニック・攻撃UP" },
  harmonyCap: { status: "", label: "ダイアトニック・上限UP" },
  heroes: { status: "", label: "英傑のアンサンブル" },
  warriors: { status: "", label: "戦神のアンサンブル" },
  dance: { status: "", label: "舞踏Lv" },
  masquerade: { status: "", label: "仮面舞踏会・攻防UP（累積）" },
  bounce: { status: "", label: "バウンス・シャッセ・確定TA・2回行動・奥義封印" },
  linger: { status: "6107", label: "リンガリング・セント・2回行動" },
  sereneDance: { status: "", label: "静謐の舞・回避率UP" },
  ferventDance: { status: "", label: "情熱の舞・DA率UP" },
  principal: { status: "", label: "プリンシパル・クラシック・後続が最後の攻撃を模倣" },
  salsa: { status: "", label: "アトラクト・サルサ・DA確定・TA率＋50%" },
  step: { status: "", label: "アトラクト・ステップ・回避率UP" },
  dodgeOnce: { status: "1405_21", label: "完全回避（1回）" },
  variation: { status: "", label: "ヴァリアシオン・奥義ゲージ上昇量UP" },
  tripleAction: { status: "", label: "無明斬・3回行動" },
  swordBurst: { status: "", label: "烈刀一閃・奥義ダメージUP（上限＋20%）" },
  leadEcho: { status: "1383", label: "リードドライブIII・弱点属性追撃" },
  onceTA: { status: "1044", label: "必ずトリプルアタック（1回）" },
  pneuma: { status: "", label: "プネウマ・攻防・連撃率・被回復上限UP" },
  primalDodge: { status: "", label: "プライマルアロー・累積回避率UP" },
  wizardPower: { status: "", label: "エーテルブラストIV・アビリティ倍率UP（上限＋30%）" },
  wizardSupplemental: { status: "", label: "アビリティ与ダメージ上昇（最大3万）" },
  kenZen: { status: "", label: "剣禅一如・被ダメージまでDA確定・TA率＋30%" },
  kengoCritical: { status: "1279", label: "剣禅一如・発動率50%・クリティカル倍率＋" },
  unyo: { status: "", label: "雲耀・攻撃と奥義ダメージUP" },
  drum: { status: "", label: "極点・奥義ダメージUP（上限＋10%）" },
  drumGauge: { status: "", label: "熱烈峻厳・奥義ゲージ上昇量UP" },
  micGauge: { status: "", label: "マイクパフォーマンス・奥義ゲージ上昇量UP" },
  murakumoGauge: { status: "1074", label: "草薙・奥義ゲージ上昇量UP" },
  kaneshigeGauge: { status: "1074", label: "五輪剣・奥義ゲージ上昇量UP" },
  forgedDefense: { status: "1019", label: "防御UP（奥義）" },
  chainCap: { status: "", label: "チェインバースト上限UP" },
  kengoChain: { status:"", label:"不動智神・攻防UP" },
  kengoMulti: { status:"", label:"不動智神・DA20%／TA10%UP" },
  kengoOver: { status:"", label:"不動智神・次の奥義性能UP" },
  noMulti: { status: "", label: "鴉雀無声・連撃不可" },
  colmillos: { status: "", label: "コルミロス・攻撃・DA率UP・クリティカル率UP" },
  doble: { status: "", label: "ドゥプレクス・属性攻撃20%UP・追撃" },
  trineCritical: { status: "", label: "トライン・確定クリティカル（通常攻撃1回まで）" },
  johnEcho: { status: "", label: "四宇和平・自属性追撃" },
  johnGuts: { status: "1073", label: "ジョン・ドゥ・即死回避（1回）" },
  muramasaDA: { status: "1043", label: "千子村正・DA率UP" },
  soulDrum: { status: "", label: "魂神楽・奥義ダメージUP（累積）" },
  ballroomGauge: { status: "1074", label: "仮面の極み・ゲージ上昇量UP" },
  taisaiEcho: { status: "", label: "冥助の破弓・水属性追撃" },
  rosesDA: { status: "1004", label: "ブルー・ローゼス・DA率UP" },
  rosesTA: { status: "1044", label: "ブルー・ローゼス・TA率UP" },
  reunionWind: { status: "", label: "スカイデパーチャー・風属性攻撃UP" },
  reunionStrength: { status: "", label: "スカイデパーチャー・ストレングス（5〜15%）" },
  rudolfinaTA: { status: "1044", label: "アマルガメーション・TA率UP" },
  trine: { status: "", label: "トライン・攻撃UP（累積）" },
  trineDown: { status: "", label: "トライン・防御DOWN（累積）" },
  burstTA: { status: "", label: "スリーラウンドバースト・確定TA" },
  burstAmp: { status: "", label: "スリーラウンドバースト・通常攻撃与ダメージUP" },
  jobDrain: { status: "1180", label: "吸収" },
  absorption: { status: "", label: "被ダメージ吸収" },
  upliftDA: { status: "", label: "アップリフト・DA率UP" },
  upliftAttack: { status: "", label: "アップリフト・攻撃UP" },
  magica: { status: "", label: "ワイルドマギカ・確定TA" },
  dualArts: { status: "", label: "デュアルアーツ・奥義再発動" },
  chaseTA: { status: "1044", label: "チェイスブレード・確定TA" },
  chaseBlade: { status: "", label: "チェイスブレード・与ダメージ最大2万上昇" },
  einherjar: { status: "", label: "エインフェリアル・累積攻撃UP" },
  swan: { status: "", label: "水鳥の歌詠・ゲージ上昇量UP" },
  swanCharge: { status: "", label: "雲水の極み・奥義ダメージUP（1回）" },
  bloodStrength: { status: "", label: "奸雄の極み・ストレングス（5〜15%）" },
  wasserAttack: { status: "", label: "金碧輝煌・攻撃/TA率UP（DA率は2倍・累積）" },
  chaosMulti: { status: "", label: "変幻自在・DA率30%／TA率20%UP" },
  helmTA: { status: "", label: "光芒一閃・確定TA" },
  swanCritical: { status: "", label: "水鳥の歌詠・クリティカル発動率80%／倍率20%" },
  maverickCritical: { status: "", label: "心堅石穿・クリティカル発動率80%／倍率20%" },
  maverickGauge: { status: "", label: "メース・攻撃／被弾／回避でゲージ＋5" },
  rosenGauge: { status: "", label: "ローゼンボーゲン・攻撃ごとにゲージ＋5" },
  defiance: { status: "", label: "ディファイアンス・不動の勇武強化" },
  feast: { status: "", label: "饗宴幻惑・カウンター" },
  feastSharp: { status: "", label: "饗宴幻惑・攻撃大幅UP" },
  circleLight: { status: "", label: "サークル・コーレス・光闇" },
  sneak: { status: "", label: "スニーキングタイプ" },
  sneakSharp: { status: "", label: "スニーキングタイプ・攻撃大幅UP（1回）" },
  sentinel: { status: "", label: "センチネル・冴手20%／確定クリティカル20%" },
  xenoglossia: { status: "", label: "無尽の蒼杖・与ダメージ上昇／軽減／冴手" },
  highChaser: { status: "", label: "ハイチェイサー・通常増幅／確定クリティカル" },
  highDouble: { status: "6107", label: "再攻撃" },
  release: { status: "", label: "魔紋解放・弱点属性追撃／通常増幅／上限UP" },
  boundlessSpear: { status: "", label: "無限の蒼槍・通常分割＋1／追撃20%（1回）" },
  boundlessAxe: { status: "", label: "無限の蒼斧・通常クリティカル強化（1回）" },
  hopliteStrength: { status: "", label: "ホプリテス・ストレングス（10〜20%）" },
  hopliteCap: { status: "1469", label: "ホプリテス・ダメージ上限UP" },
  hopliteAmp: { status: "", label: "ホプリテス・通常攻撃与ダメージUP" },
  molon: { status: "", label: "モローン・ラベ・逆境" },
  fortitudeOnce: { status: "", label: "モローン・ラベ・ガッツ1回" },
  cathedral: { status: "", label: "カテドラル・属性変換と20%軽減・残り被ダメージ回数" },
  pledge: { status: "", label: "宣誓Lv" },
  shout: { status: "", label: "アトラクト・シャウト・ストレングス" },
  regiment: { status: "", label: "レジメント・ウォール" },
  armsEcho: { status: "", label: "アームズ・ディスチャージ・追撃80%（1回）" },
  kagura: { status: "", label: "清祓乃神楽・連撃率UP" },
  ferocity: { status: "", label: "フェロシティロアー・連撃率UP" },
  unbound: { status: "", label: "アンバインドチャージ・通常与ダメージUP" },
  guerrilla: { status: "", label: "ゲリーリャ・回避率UP／ゲージ上昇量UP" },
  jamming: { status: "", label: "ジャミング・回避率UP／クリティカル" },
  mounted: { status: "", label: "人馬一体Lv" },
  drag: { status: "", label: "ドラグラクト・CB性能UP累積" },
  command: { status: "", label: "気高き使命・残り被ダメージ回数" },
  cavalryTA: { status: "", label: "ヴァロラスリー・確定TA／通常与ダメージUP" },
  cavalrySharp: { status: "", label: "ヴァロラスリー・攻撃大幅UP（1回）" },
  enmityCover: { status: "1075", label: "アトラクト・エンミティ・全体かばう／吸収／奥義封印" },
  commander: { status: "", label: "フィールドコマンダー" },
  underCommand: { status: "", label: "アンダーコマンド" },
  zeal: { status: "", label: "狂信演舞・攻撃UP／防御DOWN" },
  zealCover: { status: "", label: "狂信演舞・献身" },
  insight: { status: "", label: "達眼・通常攻撃を停止／回避カウンター" },
  catnip: { status: "", label: "木天蓼" },
  catnipEcho: { status: "", label: "木天蓼・自属性追撃" },
  scratch: { status: "", label: "スクラッチャー・TA／追撃（1回）" },
  feedback: { status: "", label: "魂の解放" },
  jet: { status: "", label: "ジェット・トゥ・ジェット" },
  returning: { status: "", label: "返し刀・追撃／通常攻撃後にダメージとスロウ" },
  woodpile: { status: "", label: "薪割り・DA率／TA率／上限UP" },
  leaf: { status: "", label: "落葉焚き・攻防UP（累積）" },
  greenMelody: { status: "", label: "緑の旋律・通常攻撃与ダメージUP" },
  birdsong: { status: "", label: "薫風とさえずり" },
  tailoring: { status: "10282", label: "コンチネンタル・テーラー・被ダメージ無効" },
  dispelGuard: { status: "", label: "ディスペルガード（1回）" },
  asceticDefense: { status: "", label: "剛耐の型・防御／弱体耐性UP" },
  rockCritical: { status: "1279", label: "岩崩拳・クリティカル発動率70%・倍率＋" },
  fervor: { status: "", label: "闘魂演武・連撃／アビ与ダメUP・武芸百般強化" },
  revival: { status: "", label: "回生の極意" },
  endure: { status: "", label: "不死身（1回）" },
  diligence: { status: "", label: "孜孜忽忽・反撃／敵対心／防御UP" },
  spirit: { status: "", label: "ファイティングスピリット" },
  highTension: { status: "", label: "微羽之操・ハイテンション" },
  hype: { status: "", label: "テンション" },
  hypePlus: { status: "", label: "テンションプラス" },
  tempest: { status: "", label: "風雲之志・逆境／通常与ダメージUP／上限UP" },
  tempestGuts: { status: "", label: "風雲之志・ガッツ1回" },
  sumoSharp: { status: "", label: "無双張手・攻撃大幅UP1回" },
  sumoSight: { status: "", label: "剛掌の古豪・慧眼／クリティカル／TA率UP" },
  cometaTrance: { status: "", label: "使役者の才覚・奥義／アビリティ性能UP" },
  cometaTriad: { status: "", label: "使役者の深淵・通常与ダメージ／連撃率UP" },
  guitarronCap: { status: "", label: "ダメージ上限UP（累積）" },
  passion: { status: "", label: "情熱の奏・乱撃（2ヒット）と追撃" },
  luxSkill: { status: "", label: "ヴェンジェンス・ローゼズ・アビリティ性能UP" },
  sumoAmp: { status: "", label: "破砕壊神撃・通常与ダメージUP" },
  fortitude: { status: "", label: "フォーティチュード・逆境／通常与ダメージUP" },
  fortitudeCritical: { status: "1279", label: "フォーティチュード・発動率70%・倍率＋" },
  rationCritical: { status: "1279", label: "コンバットレーション・確定クリティカル倍率＋" },
  commando: { status: "", label: "イモータルコマンドー・不死身／敵対心100%" },
  nutrients: { status: "", label: "ニュートリエント・ストレングス／被回復上限＋1000" },
  adrenaline: { status: "", label: "アドレナリンラッシュ・ゲージ上昇量＋100%" },
  shorted: { status: "", label: "ショート・奥義ゲージ上昇不可（回復不可）" },
  pillPrep: { status: "", label: "鬼神の丸薬・準備中" },
  pillAttack: { status: "", label: "鬼神の丸薬・攻撃UP" },
  primaryCare: { status: "", label: "プライマリ・ケア" },
  highImmunity: { status: "", label: "ハイ・イミューニティ・弱体耐性UP／強化消去無効" },
  linen1: { status: "", label: "火属性ダメージカット" },
  linen2: { status: "", label: "水属性ダメージカット" },
  linen3: { status: "", label: "土属性ダメージカット" },
  linen4: { status: "", label: "風属性ダメージカット" },
  linen5: { status: "", label: "光属性ダメージカット" },
  linen6: { status: "", label: "闇属性ダメージカット" },
  drachenschild: { status: "", label: "ドラッフェン・シルト・被ダメージ無効" },
  extinction: { status: "", label: "滅尽の覇気" },
  equilibrium: { status: "", label: "均衡の飛刃・与ダメージ上昇／被ダメージ減少" },
  daggerOD: { status: "", label: "OD時攻撃大幅UP（1回）" },
  immuneDamage: { status: "", label: "ハイ・イミューニティ・被ダメージ無効" },
  devotion: { status: "", label: "ディヴォーション・敵対心100%" },
  executionDefense: { status: "", label: "ディヴォーション・防御UP" },
  higanStrength: { status: "", label: "曼珠沙華・ストレングス" },
  higanEnmity: { status: "", label: "曼珠沙華・逆境" },
  spearTA: { status: "", label: "霹靂閃電・確定TA" },
  axeAmp: { status: "", label: "霹靂閃電・通常攻撃与ダメージUP" },
  reflect: { status: "1045", label: "反射25%" },
  guardian: { status: "", label: "ガーディアン・敵対心UP・防御UP" },
  nobless: { status: "1075", label: "ノブレス・プロテジー・全体かばう" },
  higanResist: { status: "", label: "曼珠沙華・弱体耐性UP" },
  resist: { status: "", label: "フルレジスト・ディスペルガード・弱体耐性UP" },
  sacred: { status: "", label: "セイクリッド・プロテクション・被ダメージ10000減少" },
  parfait: { status: "", label: "パルフェタムール" },
  knifeTA: { status: "", label: "ナイフロワイヤル・確定TA" },
  revitalise: { status: "", label: "活性" },
  deathGrace: { status: "1484", label: "死の祝福" },
  mornings: { status: "", label: "回復性能・回避率UP（累積）" },
  abyssDA: { status: "1004", label: "コール・オブ・アビス・DA率UP" },
  abyssTA: { status: "1044", label: "コール・オブ・アビス・TA率UP" },
  abyssDown: { status: "", label: "ゲージ上昇量DOWN" },
  oratorio: { status: "", label: "オラトリオ・連撃率UP" },
  voltageAttack: { status: "1001", label: "ハイボルテージ・攻撃UP" },
  voltageDefense: { status: "1019", label: "ハイボルテージ・防御UP" },
  // Pre-split sessions used one combined entry (tremor or festival).
  tremor: { status: "", label: "ハイボルテージ・攻防UP" },
  morale: { status: "", label: "モラールショット・攻防UP" },
  mirror: { status: "1313", label: "幻影（1回）" },
  ninjaCritical: { status: "", label: "始計・クリティカル率UP" },
  sealCritical: { status: "", label: "雷の印・クリティカル率UP" },
  sealSuppression: { status: "", label: "忍の印・モード抑制（暫定）" },
  tigerEye: { status: "1001", label: "虎眼・暗闇時攻撃UP" },
  hidden: { status: "", label: "狸退・狙われない" },
  selfBlind: { status: "1032", label: "自分に暗闇" },
  oboroGauge: { status: "", label: "奥義ゲージ上昇量UP" },
  vanishing: { status: "", label: "バニッシュ・敵対心DOWN" },
  diversion: { status: "", label: "バニッシュ・敵対心UP" },
  uplift: { status: "", label: "高揚" },
  foxDA: { status: "6031", label: "DA率UP（累積）" },
  foxTA: { status: "1511_90", label: "TA率UP（累積）" },
  thunderDamage: { status: "1034", label: "雷光水明・アビリティダメージUP（累積）" },
  thunderAbilityCap: { status: "", label: "雷光水明・アビリティダメージ上限UP（累積）" },
  thunderCap: { status: "1469", label: "雷光水明・ダメージ上限UP（累積）" },
  strength: { status: "", label: "ストレングス・残HPに応じて攻撃UP（15〜45%）" },
  chainDamage: { status: "1053", label: "チェインバーストダメージUP" },
  breakAssassin: { status: "6724", label: "ブレイク時攻撃大幅UP（1回）" },
  breakAttack: { status: "1001", label: "ブレイクアサシン・攻撃UP" },
  banditCritical: { status: "1279", label: "ブレイクアサシンIII・確定クリティカル倍率＋" },
  banditEcho: { status: "1383", label: "ブレイクアサシンIII＋・弱点属性追撃" },
  overture: { status: "1158_2", label: "回復アビリティ回復量UP" },
  overtureCap: { status: "1160_2", label: "回復アビリティ回復上限UP" },
  conclusion: { status: "1001", label: "主人公と同属性の攻撃UP" },
  conclusionResist: { status: "1003", label: "弱体耐性UP（累積）" },
  pilfer: { status: "1003", label: "ソウルピルファー・弱体耐性UP" },
  grande: { status: "1004", label: "ソング・オブ・グランデ・DA率UP" },
  songRegen: { status: "1002", label: "英雄武器・再生" },
  songVeil: { status: "1003", label: "弱体無効1回" },
  forgedTA: { status: "1044", label: "TA率UP（奥義）" },
  refresh: { status: "1002", label: "ミンストレルソング・再生" },
  broomRegen: { status: "1002", label: "黒猫の極み・再生" },
  reactiveSeal: { status: "", label: "リアクティブシール・ターン末ダメージ" },
  centurion: { status: "10281", label: "被ダメージ無効（1回）" },
  attackPenalty: { status: "1010", label: "攻撃DOWN" },
  substitute: { status: "1075", label: "かばう（全体攻撃を除く）" },
  hostility: { status: "", label: "敵対心UP（＋20）" },
  fullHostility: { status: "", label: "完全敵対心" },
  jammed: { status: "", label: "逆境・残HPに応じて攻撃UP（30〜90%）" },
  singleAttack: { status: "1001", label: "攻撃UP（片面）" },
  forgedAttack: { status: "1001", label: "攻撃UP（奥義）" },
  barrageCap: { status: "1469", label: "狂瀾怒濤・ダメージ上限UP" },
  barrageBurst: { status: "", label: "ベルセルク・オクス・奥義ダメージと上限UP" },
  forgedDamage: { status: "1066", label: "アビリティダメージUP（奥義）" },
  demonicCap: { status: "", label: "アビリティ上限UP（奥義）" },
  demonicEcho: { status: "", label: "デモンズシャフト・弱点属性追撃" },
  dualAttack: { status: "1001", label: "攻撃UP（両面）" },
  braveSoul: { status: "1240", label: "ブレイブソウル・残HPに応じて攻撃UP（最大150%）" },
  powerRaise: { status: "1279", label: "パワーレイズ・発動率50%（暫定）・クリティカル倍率＋" },
  meditationAttack: { status: "1001", label: "瞑想・攻撃UP" },
  meditationCritical: { status: "1279", label: "瞑想・発動率50%（暫定）・クリティカル倍率＋" },
  pileAttack: { status: "1001", label: "パイルリベレーション・攻撃UP" },
  pileDefense: { status: "1019", label: "パイルリベレーション・防御UP（暫定）" },
  vinland: { status: "1413_5", label: "ヴィンランド・ターン終了時に奥義ゲージ＋" },
  singleDefense: { status: "1019", label: "防御UP（片面）" },
  dualDefense: { status: "1019", label: "防御UP（両面）" },
  vaccine: { status: "6358", label: "ターン終了時に弱体を全回復（消去不可）" },
  syringeAttack: { status: "1104", label: "医術の賦性・攻撃UP（累積）" },
  syringeDefense: { status: "1378", label: "医術の賦性・防御UP（累積）" },
  syringeResist: { status: "", label: "医術の賦性・弱体耐性UP" },
  syringePower: { status: "", label: "医術の極み・攻撃UP" },
  syringeDown: { status: "", label: "医術の極み・防御DOWN（消去不可）" },
  doctorAttack: { status: "1104", label: "ポーションリファイン・攻撃UP（累積）" },
  doctorDefense: { status: "1378", label: "ポーションリファイン・防御UP（累積）" },
  stackedDefense: { status: "1378", label: "防御UP（累積）" },
  stackedAttack: { status: "1104", label: "攻撃UP（累積別枠）" },
  phalanx: { status: "1128", label: "攻撃UP（ファランクス）" },
  phalanxResistance: { status: "", label: "ファランクスIII・弱体耐性UP" },
  healAllAttack: { status: "1119", label: "攻撃UP（ヒールオール）" },
  festival: { status: "", label: "祭囃子・味方全体の攻防UP" },
  fever: { status: "", label: "熱気" },
  cap: { status: "1469", label: "ダメージ上限UP" },
  abilityDamage: { status: "1066", label: "アビリティダメージUP" },
  focus: { status: "1034", label: "フォーカス・次のアビリティ固有倍率＋" },
  partyDA: { status: "1004", label: "DA率UP" },
  partyTA: { status: "1044", label: "TA率UP" },
  selfDA: { status: "1004", label: "DA率UP（自身・暫定）" },
  selfTA: { status: "1044", label: "TA率UP（自身・暫定）" },
  chargeGain: { status: "1074", label: "奥義ゲージ上昇量UP" },
  dodgeAll: { status: "1019", label: "完全回避" },
  impulseDA: { status: "1004", label: "デュアルインパルス・DA率UP" },
  impulseTA: { status: "1044", label: "TA率UP" },
  lanceDA: { status: "1004", label: "槍・全体DA率UP（暫定）" },
  lanceTA: { status: "1044", label: "槍・全体TA率UP（暫定）" },
  resonance: { status: "1034", label: "レゾナンスサージ・アビリティダメージUP（累積）" },
  defensePenalty: { status: "1077", label: "防御DOWN" },
};
type Frame = keyof typeof frames;
const hoplites = [["hopliteStrength", 10], ["partyDA", 100], ["partyTA", 50], ["hopliteCap", 10], ["hopliteAmp", 10]] as const;

// Older saves stored all five effects in one row, sometimes alongside Quick.
export function splitSavedHoplites(rows: Array<Omit<z.infer<typeof entry>, "frame"> & { frame: Frame | "hoplite" }>, turn: number) {
  for (const old of rows.filter(b => b.frame === "hoplite")) {
    rows.splice(rows.indexOf(old), 1);
    if (old.expiresOnTurn <= turn) continue;
    for (const [frame, amount] of hoplites) {
      const other = rows.find(b => b.slot === old.slot && b.frame === frame);
      if (other && other.expiresOnTurn > turn && other.amount > amount) continue;
      const row = { ...old, frame, amount, status: frames[frame].status };
      if (other) rows.splice(rows.indexOf(other), 1, row);
      else rows.push(row);
    }
  }
}
const entry = z.object({
  slot: z.number().int().min(0).max(5),
  frame: z.enum(Object.keys(frames) as [Frame, ...Frame[]]),
  status: z.string(),
  amount: z.number().finite().min(0).max(1000),
  expiresOnTurn: z.number().int().positive(),
  singleTurn: z.boolean().optional(),
}).strict().refine(b => (b.status === frames[b.frame].status || (["jobDrain", "mirror", "dodgeOnce", "gamble", "chivalry"].includes(b.frame) && b.status === "")) &&
  (b.frame === "trine" ? b.amount <= 200 : b.frame === "daggerOD" ? b.amount === 280 : b.frame === "breakAssassin" ? [250,280,350,400].includes(b.amount) :
    b.frame === "focus" ? [80, 100, 110, 130, 160, 200, 220, 240, 260, 300].includes(b.amount) :
    b.frame === "resonance" ? b.amount >= 25 && b.amount <= 150 && b.amount % 25 === 0 : b.frame === "stackedDefense" || (b.frame === "revitalise" ? [200,250,500,700,1000].includes(b.amount) : b.frame === "resist" ? b.amount === 200 : b.frame === "jobDrain" ? [500,800,1000].includes(b.amount) : b.amount <= 100)) &&
  (b.frame !== "mounted" && b.frame !== "drag" || [1,2,3].includes(b.amount)) &&
  (b.frame !== "pledge" || [1,2,3,4,5].includes(b.amount)) &&
  (b.frame !== "cathedral" || [1,2].includes(b.amount)) &&
  (b.frame !== "command" || [1,2].includes(b.amount)) &&
  (b.frame !== "masquerade" || [6,12,18,24,30].includes(b.amount)) &&
  (b.frame !== "mitrahFire" || [10,20,30].includes(b.amount)) &&
  (!["feedback","mitrahDamage"].includes(b.frame) || [1,2,3].includes(b.amount)) &&
  (b.frame !== "hype" || [1,2,3,4].includes(b.amount)) &&
  (b.frame !== "hypePlus" || b.amount === 20) &&
  (b.frame !== "braveSoul" || b.amount === 0) &&
  (b.frame !== "chargeGain" || b.amount === 70 || b.amount === 100) &&
  (b.frame !== "dodgeAll" || b.amount === 0) &&
  (!["powerRaise", "meditationCritical"].includes(b.frame) || b.amount === 50) &&
  (b.frame !== "meditationAttack" || b.amount === 60) && (b.frame !== "vinland" || b.amount === 100) &&
  (!["pileAttack", "pileDefense"].includes(b.frame) || [5, 10, 15, 20, 30].includes(b.amount)) &&
  (b.frame !== "vaccine" || b.amount === 0) &&
  (!["doctorAttack","doctorDefense"].includes(b.frame) || [10,20,30].includes(b.amount)) &&
  (b.slot === 0 || b.frame.startsWith("linen") || b.frame.startsWith("octavia") || ["mitrahFire","mitrahDamage","rosesDA","rosesTA","reunionWind","reunionStrength","vanguardStrength","equilibrium","drachenschild","sentinel","kengoChain","kengoMulti","kengoOver","passion","cometaTriad","guitarronCap","phalanxResistance","ravdosEcho","pneumaEcho","festival","swordElement","swordGuard","swordIce","swordWind","lava","flareCritical","heatWind","heatReady","tailoring","successor","backing","backingLead","harmonyTA","harmonyGuard","harmonyEcho","harmonySupp","harmonyAttack","harmonyCap","heroes","warriors","madHealth","madResistance","madCounter","outperform","outperformPower","outperformLoss","tag","tagCharge","jomsCap","jomsAccuracy","jomsElement","thunderAbilityCap","arcane","gloryVow","gloryGuard","strength","choke","waltzLevel","masquerade","velocity","velocityDodge","velocityGuard","enthusiasm","ties","circleLight","sneakSharp","xenoglossia","release","highChaser","highDouble","boundlessSpear","boundlessAxe","regiment","shout","cathedral","hopliteStrength","hopliteCap","hopliteAmp","molon","fortitudeOnce","kagura","ferocity","jamming","underCommand","zeal","feedback","hype","hypePlus","scratch","woodpile","leaf","greenMelody","dispelGuard","rationCritical","nutrients","deathGrace","adrenaline","shorted","pillAttack","primaryCare","highImmunity","immuneDamage","devotion","executionDefense","resist","sacred","parfait","revitalise","mornings","abyssDA","abyssTA","abyssDown","oratorio","tremor","voltageAttack","voltageDefense","jobDrain","absorption","upliftDA","upliftAttack","swan","swanCritical","swanCharge","bloodStrength","chaosMulti","higanStrength","higanEnmity","spearTA","axeAmp","morale","mirror","sombreroParty","stance","threeWisdoms","dance","principal","bounce","centurion","pneuma","onceTA","drum","drumGauge","songStrength","norden","partyEcho","block","apocryphaBase","limitBurst","limitCap","diversion","uplift","singleAttack", "singleDefense", "cap", "abilityDamage", "partyDA", "partyTA", "lanceDA", "lanceTA",
    "syringeAttack", "syringeDefense", "syringeResist", "syringePower", "syringeDown", "vaccine", "doctorAttack", "doctorDefense", "overture", "overtureCap", "conclusion", "conclusionResist", "pilfer", "grande", "refresh", "songRegen", "songVeil", "maverickCritical", "broomRegen", "xiphosStrength", "micGauge", "kaneshigeGauge", "ballroomGauge", "rudolfinaTA", "powerRaise", "forgedAttack", "barrageCap", "forgedDamage", "demonicCap"].includes(b.frame)));
export const statBuffsSchema = z.array(entry).max(4 * Object.keys(frames).length)
  .refine(rows => new Set(rows.map(r => r.slot + ":" + r.frame)).size === rows.length);
type Owner = Pick<BattleActionState, "defeatedPositions" | "statBuffs" | "fighterOrigin" | "weaponCasts">;
export type DefenseBuffSettings = import("./bounty.js").BountySettings & { mechanicChips?: MechanicChip[]; mechanicAction?: MechanicAction; mechanicUnit?: MechanicUnit; energyManeuver?: boolean; tankChips?: number; omenRequirement?: number; chiDefense?: number; testudoDefense?: number; testudoMaximum?: number };

export function augmentMagia(state: Owner, turn: number, sword: boolean, plus: boolean, hpPercent: number) {
  const casts = state.weaponCasts ??= { readyOnTurn: {} };
  casts.cells = 5;
  if (sword) casts.swordCells = true;
  else delete casts.swordCells;
  const frame = hpPercent >= 50 ? "strength" : plus ? "jammed" : undefined;
  if (!frame) return "マシンセルを5に補充";
  const rows = state.statBuffs ??= [];
  const old = rows.find(b => b.slot === 0 && b.frame === frame);
  if (old) old.expiresOnTurn = turn + 3;
  else rows.push({ slot: 0, frame, amount: 0, status: frames[frame].status, expiresOnTurn: turn + 3 });
  return "マシンセルを5に補充・" + frames[frame].label + "（3T）";
}

export function activeStats(state: Owner, slot: number, turn: number) {
  // Arcane Field belongs to the caster. Ignore per-ally copies in older saves.
  return (state.statBuffs ?? []).filter(b => b.expiresOnTurn > turn && (b.frame === "arcane"
    ? b.slot === 0 && !state.defeatedPositions?.includes(0)
    : b.slot === slot));
}

export function spearHpBonus(rows: ReturnType<typeof activeStats>, hpPercent: number) {
  const strength = rows.some(b => ["shout","xiphosStrength","hopliteStrength"].includes(b.frame)) ? 10 + hpPercent / 10 : 0;
  return strength + (rows.some(b => b.frame === "molon") ? 90 - .6 * hpPercent : 0);
}

function feverTurns(state: Owner, slot: number, turn: number) {
  const end = state.statBuffs?.find(b => b.slot === slot && b.frame === "fever")?.expiresOnTurn ?? 0;
  return Math.max(0,Math.min(5,end - turn));
}

// Chain bursts resolve at turn end. A weaker burst cannot shorten an active Fever.
export function grantFever(state: BattleActionState, deck: DeckSnapshot, defeated: number[], duration: number) {
  const rows = state.statBuffs ??= [];
  for (const slot of [0, ...deck.characters.filter(c => c.position === "front").map(c => c.slot)]) {
    if (defeated.includes(slot)) continue;
    const expiresOnTurn = state.turn + duration + 1;
    const old = rows.find(b => b.frame === "fever" && b.slot === slot);
    if (old) old.expiresOnTurn = Math.max(old.expiresOnTurn,expiresOnTurn);
    else rows.push({ frame:"fever", slot, amount:1, status:"", expiresOnTurn });
  }
}

type TimedStat = { slot: number; frame: string; expiresOnTurn: number };
export function dispellableStat(buff: TimedStat, rows: readonly TimedStat[], turn: number) {
  if (buff.frame === "hypePlus" || (buff.frame === "hype" &&
      rows.some(b => b.slot === buff.slot && b.frame === "hypePlus" && b.expiresOnTurn > turn))) return false;
  return !["syringeDown","johnGuts","reactiveSeal","broomRegen","extinction","deathGrace","stanceEnd","successor","trueHeir","backing","backingLead","bout","champ","diatonic","minuet","madHealth","outperform","outperformPower","outperformLoss","tag","tagCharge","match","heel","falseFinish","arcane","lapin","lapinBack","gloryVow","chivalry","ties","defiance","sneak","xenoglossia","boundlessSpear","boundlessAxe","pledge","regiment","cathedral","mounted","drag","command","commander","underCommand","insight","catnip","jet","returning","feedback","birdsong","fervor","revival","endure","diligence","adrenaline","shorted","primaryCare","highImmunity","immuneDamage","parfait","abyssDown","trineDown","colmillos","muzzle","sombrero","talisman","dance", "pneuma", "pneumaEcho", "kenZen", "unyo", "defensePenalty", "attackPenalty", "vinland", "vaccine", "noMulti", "selfBlind"].includes(buff.frame);
}

export function gainDancerStack(state: Owner, frame: "sereneDance" | "ferventDance") {
  const rows = state.statBuffs ??= [];
  const existing = rows.find(b => b.frame === frame && b.slot === 0);
  if (existing) existing.amount = Math.min(100, existing.amount + 1);
  else rows.push({ frame, status:"", slot:0, amount:1, expiresOnTurn:Number.MAX_SAFE_INTEGER });
}

export function gainDance(state: Owner, slot: number, gain: number) {
  if (gain < 1) return;
  const rows = state.statBuffs ??= [];
  const old = rows.find(b => b.frame === "dance" && b.slot === slot);
  if (old) old.amount = Math.min(10, old.amount + gain);
  else rows.push({ frame: "dance", status: "", slot, amount: Math.min(10, gain), expiresOnTurn: Number.MAX_SAFE_INTEGER });
}

export function grantSyringePotion(state: Owner, slot: number, turn: number) {
  const rows = state.statBuffs ??= [];
  function apply(frame: "syringeAttack" | "syringeDefense" | "syringeResist" | "revitalise", amount: number, stack = false) {
    const old = rows.find(b => b.frame === frame && b.slot === slot);
    const current = old && old.expiresOnTurn > turn ? old.amount : 0;
    if (!stack && current > amount) return;
    const entry = { frame, status: frames[frame].status, slot,
      amount: stack ? Math.min(50, current + amount) : amount, expiresOnTurn: stack ? Number.MAX_SAFE_INTEGER : turn + 3 };
    if (old) Object.assign(old, entry);
    else rows.push(entry);
  }
  apply("syringeAttack", 10, true);
  apply("syringeDefense", 10, true);
  apply("syringeResist", 50);
  apply("revitalise", 500);
}

function raiseHype(rows: NonNullable<BattleActionState["statBuffs"]>, slot: number, turn: number, initial: number, duration: number) {
  const old = rows.find(b => b.slot === slot && b.frame === "hype");
  const current = old && old.expiresOnTurn > turn ? old.amount : 0;
  const amount = current ? Math.min(4, current + 1) : initial;
  const expiresOnTurn = Math.max(turn + duration, old?.expiresOnTurn ?? 0);
  if (old) Object.assign(old, { amount, expiresOnTurn });
  else rows.push({ slot, frame: "hype", status: "", amount, expiresOnTurn });
  if (current === 4) {
    const plus = rows.find(b => b.slot === slot && b.frame === "hypePlus");
    if (plus) plus.expiresOnTurn = turn + 2;
    else rows.push({ slot, frame: "hypePlus", status: "", amount: 20, expiresOnTurn: turn + 2 });
  }
  return { amount, expiresOnTurn, plus: current === 4 };
}

export function grantFeedback(state: Owner, slot: number, extend: boolean) {
  const rows = state.statBuffs ??= [];
  const old = rows.find(row => row.frame === "feedback" && row.slot === slot);
  if (old) old.amount = Math.min(3, old.amount + 1);
  else rows.push({ slot, frame: "feedback", status: "", amount: 1, expiresOnTurn: Number.MAX_SAFE_INTEGER });
  if (extend) for (const row of rows) if (row.frame === "hype") row.expiresOnTurn += 2;
}

export function lumberjackBuffs(state: Owner, slot: number, leaf: boolean, guard: boolean) {
  const rows = state.statBuffs ??= [];
  const expiresOnTurn = Number.MAX_SAFE_INTEGER;
  if (leaf) {
    const old = rows.find(b => b.frame === "leaf" && b.slot === slot);
    if (old) old.amount = Math.min(20, old.amount + 4);
    else rows.push({ slot, frame: "leaf", status: "", amount: 4, expiresOnTurn });
  }
  if (guard && !rows.some(b => b.frame === "dispelGuard" && b.slot === slot))
    rows.push({ slot, frame: "dispelGuard", status: "", amount: 1, expiresOnTurn });
}

export function endCombatBuffs(state: Owner & Pick<BattleActionState, "allyBuffs">, turn: number,
  hp: number, maxHp: number, mode: string, random: () => number) {
  if (hp <= 0 || !state.statBuffs) return;
  const active = activeStats(state, 0, turn);
  if (active.some(b => b.frame === "commando") && hp * 4 < maxHp) {
    const buffs = (state.allyBuffs ??= {})[0] ??= {};
    buffs["6107"] = { count: 1, expiresOnTurn: Math.max(turn + 3, buffs["6107"]?.expiresOnTurn ?? 0) };
  }
  const high = active.some(b => b.frame === "highTension");
  if (high || active.some(b => b.frame === "spirit")) {
    const old = active.find(b => b.frame === "hype");
    const initial = old || high || mode === "downside" ? 1 : mode === "upside" ? 4 : 1 + Math.floor(random() * 4);
    raiseHype(state.statBuffs, 0, turn, initial, 2);
  }
}

// These transitions occur after the enemy action and before ordinary expiry.
export function advanceJobBuffs(state: Owner, turn: number, living: number[]) {
  const rows = state.statBuffs;
  if (!rows) return;
  for (const row of rows.slice()) {
    if (row.expiresOnTurn > turn) continue;
    if (row.frame === "adrenaline") {
      row.frame = "shorted";
      row.expiresOnTurn += 3;
    } else if (row.frame === "pillPrep" && living.includes(0)) {
      for (const slot of living) rows.push({ frame: "pillAttack", slot, status: "", amount: 50, expiresOnTurn: row.expiresOnTurn + 3 });
    }
  }
}

export function shorted(state: Owner | undefined, slot: number, turn: number) {
  if (!slot && state?.weaponCasts?.wizardBurst) return true;
  return !!state?.statBuffs?.some(b => b.frame === "shorted" && b.slot === slot && b.expiresOnTurn > turn);
}

export function drumGaugeBoost(state: Owner | undefined, slot: number, turn: number) {
  if (shorted(state, slot, turn)) return -1000;
  return (state?.statBuffs ?? []).reduce((sum,b) => b.slot === slot && b.expiresOnTurn > turn &&
    (b.frame === "heatWind" || b.frame === "micGauge" || b.frame === "kaneshigeGauge" || b.frame === "ballroomGauge" || b.frame === "drumGauge" || b.frame === "primaryCare" || b.frame === "adrenaline" || b.frame === "swan" || b.frame === "abyssDown") ? sum + (b.frame === "abyssDown" ? -b.amount : b.amount) : sum, 0);
}

export function jobGaugeBoost(state: Owner | undefined, turn: number) {
  if (shorted(state, 0, turn)) return -1000;
  const passive = state?.weaponCasts?.arrowType === "拡散" ? -100 : state?.weaponCasts?.mana?.key === "luwoh" ? 30 : 0;
  return (state?.statBuffs ?? []).reduce((sum,b) =>
    b.expiresOnTurn > turn && (b.frame === "guerrilla" || b.frame === "chargeGain" || b.frame === "variation" || ((b.frame === "heatWind" || b.frame === "micGauge" || b.frame === "murakumoGauge" || b.frame === "kaneshigeGauge" || b.frame === "ballroomGauge" || b.frame === "adrenaline" || b.frame === "swan" || b.frame === "abyssDown") && b.slot === 0) || b.frame === "oboroGauge") ? sum + (b.frame === "abyssDown" ? -b.amount : b.amount) : sum, passive);
}

export function trainedJobSkill(id: string, job?: string) {
  return (id === "270" && (job === "160201" || job === "160301")) ||
    (id === "190" && (job === "140201" || job === "140301"));
}

// Sumaibito's negative base rates offset later buffs before the final floor at zero.
export function sumoRateBase(rates: {
  uncappedDoubleAttackRatePercent: number; uncappedTripleAttackRatePercent: number;
  guaranteedMinimumAttackCount: number;
}, forcedTA: boolean) {
  return {
    doubleAttackRatePercent: rates.guaranteedMinimumAttackCount >= 2 ? 100 : Math.floor(rates.uncappedDoubleAttackRatePercent),
    tripleAttackRatePercent: forcedTA || rates.guaranteedMinimumAttackCount === 3 ? 100 : Math.floor(rates.uncappedTripleAttackRatePercent),
  };
}

export function forestStacks(jobId: string | undefined, turn: number) {
  return jobId === "410301" ? Math.min(turn, 10) : 0;
}

// Quick and Rampage II coexist. Neither 1044 icon implies guaranteed TA.
export function multiattackBuffs(state: Owner, slot: number, turn: number, actionNumber = 1, eleganteCount = 0, gunCavalier = false, jobId?: string, dancerDA = 0) {
  const elegante = Math.min(10, eleganteCount);
  const rows = activeStats(state, slot, turn);
  const value = (frame: Frame) => rows.find(b => b.frame === frame)?.amount ?? 0;
  if (rows.some(b => b.frame === "noMulti")) return { da: 0, ta: 0, single: true, source: "鴉雀無声・連撃不可" };
  const execution = slot ? 0 : state.weaponCasts?.execution ?? 0;
  const ballroom = (state.weaponCasts?.ballroomUntil ?? 0) > turn;
  const multiChip = slot ? 0 : 5 * chipCount(state.weaponCasts?.companion, "multi");
  const party = value("partyDA") || value("partyTA");
  const heir = value("trueHeir") || value("successor");
  const exhausted = rows.some(b => b.frame === "stanceEnd");
  const daSource = ({ 20: "ランページ", 30: "風魔手裏剣", 50: "朧", 100: "ランページII" } as Record<number,string>)[value("selfDA")];
  const arrow = !slot ? state.weaponCasts?.arrowType : undefined;
  const allCircles = !slot && state.weaponCasts?.swellTurn && state.weaponCasts?.circles?.every(n => n > 0);
  const sword = slot === 0 && state.weaponCasts?.swordCells && (state.weaponCasts.cells ?? 0) >= actionNumber;
  const aim = value("selfTA") === 25 || value("selfTA") === 40;
  const impulse = value("impulseDA") || value("impulseTA") || value("lanceDA") || value("lanceTA");
  const aiding = state.weaponCasts?.panacea === "aiding" && !state.defeatedPositions?.includes(0);
  const purging = state.weaponCasts?.panacea === "purging" && !slot;
  const fever = feverTurns(state,slot,turn);
  const fervent = !slot && jobId === "280201" ? Math.min(100,value("ferventDance") * dancerDA) : 0;
  const glory = slot === 0 && jobId === "230301" && (state.weaponCasts?.bladeEnergy ?? 0) >= actionNumber;
  const forest = slot ? 0 : forestStacks(jobId, turn);
  const mounted = gunCavalier && !slot ? value("mounted") : 0;
  const command = gunCavalier && state.statBuffs?.some(b => !b.slot && b.frame === "command" && b.expiresOnTurn > turn);
  const forcedTA = !!(value("helmTA") || purging || value("champ") || value("boutEcho") ||
    (!slot && state.weaponCasts?.xiphosTurn === turn) || arrow === "拡散" || allCircles || value("circleLight") ||
    sword || value("cavalryTA") || value("knifeTA") || value("harmonyTA") || value("warriors") ||
    value("lapinBack") || value("martial") || value("magica") || value("chaseTA") || value("spearTA") || value("burstTA"));
  return {
    ...(!slot && jobId === "160401" ? { sumo: true, forcedTA } : {}),
    da: 4 * forest + value("rosesDA") + 2 * value("wasserAttack") + value("muramasaDA") + value("chaosMulti") + fervent + 10 * fever + (glory ? 10 : 0) + (ballroom ? 50 : 0) + multiChip + value("mechanicDA") + value("extinction") + value("kengoMulti") + (value("cometaTriad") ? 50 : 0) + (aiding ? 20 : 0) + mounted * 20 + (command ? 30 : 0) + (exhausted ? -100 : 0) + elegante * 3 + execution * 3 + (!slot && state.weaponCasts?.infamy !== undefined ? 100 : 0) + (heir ? 50 : 0) + (value("bout") ? 100 : 0) + value("gloryVow") + (value("arcane") ? 100 : 0) + (value("chivalry") ? 100 : 0) + value("hiding") + (arrow === "重撃" ? -50 : 0) + value("pledge") * 20 + value("ferocity") + (value("kagura") ? 100 : 0) + (value("underCommand") ? 100 : 0) + value("feedback") * 10 + (value("jet") ? 100 : 0) + value("woodpile") * 10 + (value("primaryCare") || value("fervor") ? 100 : 0) + value("abyssDA") + value("oratorio") + value("upliftDA") + (value("colmillos") ? 20 : 0) + value("partyDA") + value("selfDA") + value("impulseDA") + value("lanceDA") + value("grande") + value("foxDA") + (value("sombreroParty") ? 50 : 0) + (value("talisman") ? 100 : 0) + (value("stance") === 3 ? 100 : value("stance") ? 60 : 0) + (value("specialBomb") ? 50 : 0) + value("dance") * 3 + (value("salsa") ? 100 : 0) + value("pneuma") + value("samurai") + value("kenZen") + value("unyo") * 0.3,
    ta: forcedTA ? 100 : 2 * forest + value("rosesTA") + value("rudolfinaTA") + value("wasserAttack") + (value("chaosMulti") ? 20 : 0) + 5 * fever + (ballroom ? 30 : 0) + value("extinction") / 2 + value("kengoMulti") / 2 + (value("cometaTriad") ? 20 : 0) + value("sumoSight") + (aiding ? 10 : 0) + mounted * 6 + (command ? 20 : 0) + (exhausted ? -100 : 0) + elegante * 2 + execution * 3 + (heir ? 20 : 0) + (arrow === "重撃" ? -50 : 0) + (rows.some(b => b.frame === "match") ? 50 : 0) + (value("chivalry") ? 50 : 0) + value("hiding") / 2 + (value("arcane") ? 20 : 0) + value("ties") * 25 + value("pledge") * 10 + value("ferocity") + (value("kagura") ? 50 : 0) + (value("underCommand") ? 50 : 0) + [0,5,8,10][value("feedback")] + (value("jet") ? 50 : 0) + value("woodpile") * 5 + (value("fervor") ? 50 : 0) + value("forgedTA") + value("abyssTA") + value("oratorio") + multiChip + value("mechanicTA") + value("partyTA") + value("selfTA") + value("impulseTA") + value("lanceTA") + (value("sombreroParty") ? 30 : 0) + (value("talisman") ? 50 : 0) + value("threeWisdoms") + (value("stance") === 3 ? 30 : value("stance") === 2 ? 10 : 0) + value("specialBomb") + value("dance") * 2 + value("salsa") + value("pneuma") / 5 + value("foxTA") + (value("kenZen") ? 30 : 0) + value("unyo") * 0.3,
    source: [forest && "森と共に歩むもの", (value("rosesDA") || value("rosesTA")) && "ブルー・ローゼス", value("rudolfinaTA") && "アマルガメーション", value("wasserAttack") && "金碧輝煌", value("muramasaDA") && "千子村正", value("helmTA") && "光芒一閃", value("chaosMulti") && "変幻自在", fervent && "情熱の舞", fever && "熱気", glory && "栄光の象徴", ballroom && "ボールルーム", value("extinction") && "滅尽の覇気", value("kengoMulti") && "不動智神", value("cometaTriad") && "使役者の深淵", value("sumoSight") && "剛掌の古豪", value("champ") && "白星", value("boutEcho") && "取組", aiding && "扶翼の波動", purging && "破邪の波動", mounted && "人馬一体", command && "ハイ・コマンド", exhausted && "陣解除", elegante && "エレガンテ", party && (value("partyDA") === 100 || value("partyTA") === 50 ? "ホプリテス" : value("partyDA") === 10 || value("partyTA") === 5 ? "クイック" : "連撃率UP"), daSource, aim && "デッドリーエイム", impulse && "連撃率UP", value("grande") && "ソング・オブ・グランデ",
      value("foxDA") && "フォックストロット", value("sombreroParty") && "ソンブレロ", value("talisman") && "霊符の陣", value("stance") && "陣", value("threeWisdoms") && "三明", value("specialBomb") && "スペシャルボム", value("dance") && "舞踏", value("salsa") && "アトラクト・サルサ", value("pneuma") && "プネウマ", value("kenZen") && "剣禅一如", value("unyo") && "雲耀", value("samurai") && "画竜点睛", glory && "栄光の象徴", sword && "マシンセル（剣）"].filter(Boolean).join("・"),
  };
}

// Cap the HP scale before applying the live ratio. A wounded 25,123 HP actor
// at 19,289 HP gained 126.77825 points, even though the uncapped gain exceeds 150.
export function braveSoulPercent(maxHp: number, hpPercent: number) {
  return Math.min(20_000, maxHp) * (0.0025 + 0.005 * hpPercent / 100);
}

function statLabel(frame: Frame, amount: number) {
  if ((frame === "partyDA" && amount === 10) || (frame === "partyTA" && amount === 5))
    return frames[frame].label + "（クイック・暫定）" + amount + "%";
  if ((frame === "partyDA" && amount === 100) || (frame === "partyTA" && amount === 50))
    return "ホプリテス・" + frames[frame].label + amount + "%";
  if (frame === "sereneDance" || frame === "ferventDance") return frames[frame].label + "（発動" + amount + "回）";
  if (frame === "fever") return `熱気・攻撃+${5 + 5 * amount}% / DA+${10 * amount}% / TA+${5 * amount}%`;
  if (frame === "tailoring") return frames[frame].label + " 残り" + amount + "回";
  if (["reunionStrength","maverickGauge","rosenGauge","maverickCritical","chaosMulti","helmTA","bloodStrength","successor","trueHeir","backing","backingLead","bout","champ"].includes(frame)) return frames[frame].label;
  if (frame === "reflect") return "反射25%（残り" + amount + "回）";
  if (frame === "revitalise") return "活性（上限" + amount + "）";
  if (frame === "feedback") return "魂の解放Lv" + amount;
  if (["pledge","cathedral","mounted","drag","command"].includes(frame)) return frames[frame].label + amount;
  if (["extinction","equilibrium","drachenschild","defiance","feast","circleLight","sneak","sneakSharp","xenoglossia","release","highChaser","highDouble","boundlessSpear","boundlessAxe","regiment","shout","hopliteStrength","molon","fortitudeOnce","armsEcho","kagura","jamming","guerrilla","cavalryTA","cavalrySharp","enmityCover","commander","underCommand","zeal","zealCover"].includes(frame)) return frames[frame].label;
  if (["insight","catnip","jet","returning","scratch"].includes(frame)) return frames[frame].label;
  if (frame === "woodpile") return "薪割り・DA＋" + amount * 10 + "%／TA＋" + amount * 5 + "%／上限＋" + amount * 2 + "%";
  if (frame === "birdsong" || frame === "dispelGuard") return frames[frame].label;
  if (frame === "hype") return "テンションLv" + amount;
  if (frame === "hypePlus") return "テンションプラス・攻撃＋20%・テンションの消去／短縮を防止";
  if (["fervor","revival","endure","diligence","spirit","highTension","commando","tempest","fortitude"].includes(frame)) return frames[frame].label;
  if (["nutrients","adrenaline","shorted","pillPrep","primaryCare","immuneDamage","devotion","nobless","sacred","parfait","knifeTA"].includes(frame)) return frames[frame].label;
  if (frame === "jobDrain") return "吸収（基礎上限" + amount + "）";
  if (["higanStrength","higanEnmity","magica","dualArts","chaseTA","chaseBlade","spearTA"].includes(frame)) return frames[frame].label;
  if (frame === "mirror") return "幻影（残り" + (amount || 1) + "回）";
  if (frame === "duty") return "被ダメージ無効（残り" + amount + "回）";
  if (["noMulti","mirror","vanishing","diversion","strength","songStrength","cavalrySafe","cavalryTarget"].includes(frame)) return frames[frame].label;
  if (["burstTA","colmillos","sumo","talisman","sombreroParty","bounce","linger","jomsFlurry","onceTA","dodgeOnce","muzzle","salsa"].includes(frame)) return frames[frame].label;
  if (frame === "stance") return amount === 1 ? "天眼陣" : amount === 2 ? "ブラックチャーム" : "ブラックチャーム＋";
  if (frame === "ties") return "エヴァーラスティングタイズ・楽器得意" + amount + "人";
  if (frame === "mitrahDamage") return frames[frame].label + "＋" + amount + "万";
  if (frame === "waltzLevel") return "ワルツ・自属性攻撃＋" + amount * 10 + "%・上限＋" + amount * 2 + "%";
  if (frame === "minuet") return "アッチェレランド・メヌエットLv" + amount;
  if (frame === "diatonic" || frame === "heroes" || frame === "warriors" || frame.startsWith("harmony")) return frames[frame].label;
  if (frame === "madCounter") return "反撃・残り" + amount + "回";
  if (frame === "match") return "エキサイトマッチLv" + amount + "・TA率＋50%";
  if (["tagCharge","outperform","outperformLoss","heel","falseFinish","xiphosStrength","xiphosGuts","johnGuts","songSharp","feastSharp"].includes(frame)) return frames[frame].label;
  if (frame === "arcane") return "魔術結界Lv" + amount;
  if (["reactiveSeal","reincarnation","lapin","lapinBack","gloryVow","gloryGuard","swordGuts","kenbun","gamble","chivalry","hiding","choke","martial","waltz","enthusiasm"].includes(frame)) return frames[frame].label;
  if (frame === "dance") return "舞踏Lv" + amount;
  return frames[frame].label + (["songVeil","braveSoul","dodgeAll","vaccine","centurion","substitute","hostility","fullHostility","jammed"].includes(frame) ? "" : amount ? amount + "%" : "（数値未設定）");
}

function durationLabel(frame: Frame, turns: number) {
  if (frame === "focus") return "（1回）";
  if (turns > 100) return ["limitBurst","limitCap","duty","mirror","dodgeOnce","onceTA","kenZen","samurai"].includes(frame) ? "" : "（永続）";
  return " あと" + turns + "T";
}

// 7592 is displayed once for each of the five effects, even though they share one duration.
export const heelEffects = [
  "奥義温存中もゲージ100%で奥義発動",
  "被ダメージ時に1回反撃",
  "通常攻撃後に3回ダメージ・攻防DOWN（累積）",
  "奥義時に追加ダメージ・自属性追撃",
  "敵特殊技後に2回ダメージ・劇毒Lv上昇・暗闇",
] as const;

export const woodcutterEffects = ["アビリティ", "奥義時にストレングス", "被ダメージ時に全体回復", "敵特殊技後に暗闇"] as const;
export const birdsongEffects = ["ターン終了時に全体回復", "5ターンごとにディスペルガード", "敵特殊技後に弱体効果を1つ回復"] as const;
const tempestEffects = ["逆境", "通常攻撃・カウンター与ダメージUP20%", "ダメージ上限UP20%"] as const;
const chargePowerEffects = ["奥義ダメージUP（1回）", "奥義ダメージ上限UP（1回）"];
const groupedEffects: Partial<Record<Frame, readonly string[]>> = {
  lapinBack: ["通常攻撃後に自属性3回ダメージ", "ダメージ上限UP", "強化消去・短縮無効", "弱体耐性UP", "確定TA"],
  highImmunity: ["弱体耐性UP", "強化消去・短縮無効"],
  primaryCare: ["属性攻撃UP", "防御UP", "DA率UP", "ダメージ上限UP", "奥義ゲージ上昇量UP"],
  outperform: ["奥義再発動（1回）", ...chargePowerEffects],
  outperformPower: chargePowerEffects,
};

export function statBuffCount(frame: Frame) {
  if (["shorted","syringeDown","selfBlind","stanceEnd","defensePenalty","attackPenalty","outperformLoss","madHealth"].includes(frame)) return 0;
  if (frame === "heel") return heelEffects.length;
  if (frame === "tempest") return tempestEffects.length;
  if (frame === "birdsong") return birdsongEffects.length;
  return groupedEffects[frame]?.length ?? 1;
}

export function wrestlerOpening(heel: boolean) {
  const keys: Frame[] = heel ? ["falseFinish", "heel"] : ["falseFinish"];
  return keys.map(frame => ({ frame, status: frames[frame].status, slot: 0, amount: 1, expiresOnTurn: Number.MAX_SAFE_INTEGER }));
}

export function statStatuses(state: Owner, slot: number, turn: number, element?: string) {
  return activeStats(state, slot, turn).filter(b => b.frame !== "abyssDown").flatMap(b => {
    if (b.frame === "tempest") return tempestEffects.map(effect => ({
      status: b.status, label: "風雲之志・" + effect + durationLabel(b.frame, b.expiresOnTurn - turn),
    }));
    const effects = groupedEffects[b.frame];
    if (effects) {
      const name = b.frame === "lapinBack" ? "ルヴニールラパン" :
        b.frame === "highImmunity" ? "ハイ・イミューニティ" : b.frame === "primaryCare" ? "プライマリ・ケア" : "トランセンド";
      const remaining = b.frame === "highImmunity" ? durationLabel(b.frame, b.expiresOnTurn - turn) : "";
      return effects.map(effect => ({ status: b.status, label: name + "・" + effect + "（消去不可）" + remaining }));
    }
    if (b.frame === "birdsong") return birdsongEffects.map(effect => ({ status: b.status, label: "薫風とさえずり・" + effect + "（消去不可）" }));
    if (b.frame === "heel") return heelEffects.map(effect => ({ status: "7592", label: "ヒール・タイム・" + effect + "（消去不可）" }));
    return [{
      status: b.frame === "conclusion" && element && /^[1-6]$/.test(element) ? String(1066 + Number(element)) : frames[b.frame].status,
      label: statLabel(b.frame, b.frame === "fever" ? Math.min(5,b.expiresOnTurn - turn) : b.amount) + durationLabel(b.frame, b.expiresOnTurn - turn),
    }];
  });
}

// The damage, attack boost and single end-of-turn loss read the same pre-cast gauge.
export function battleScar(gauge: number) {
  if (gauge >= 100) return { multiplier: 4, attack: 30, defense: 5, overheat: 10 };
  if (gauge >= 67) return { multiplier: 3, attack: 20, defense: 10, overheat: 7 };
  if (gauge >= 34) return { multiplier: 2.5, attack: 15, defense: 15, overheat: 5 };
  if (gauge > 0) return { multiplier: 2, attack: 10, defense: 20, overheat: 3 };
  return { multiplier: 1, attack: 5, defense: 30, overheat: 1 };
}

export function consumeFocus(state: BattleActionState) {
  const index = state.statBuffs?.findIndex(b => b.frame === "focus" && b.expiresOnTurn > state.turn) ?? -1;
  if (index >= 0) return state.statBuffs!.splice(index, 1)[0].amount;
}

// Successful equal-strength reapplications refresh the timer. A rejected weaker cast never extends it.
// Upgraded Lead Drive has both effects intrinsically and does not need a charge.
export function spearAxeSource(state: BattleActionState, deck: DeckSnapshot, id: string) {
  if (id === "origin1-lancer-origin:fixed:1") {
    if ((deck.protagonist.job?.level ?? 1) >= 50) return "intrinsic";
  } else if (!["9532","200111","221","222","223","204081","202201"].includes(id)) return;
  if (emblemMainSkill(deck.protagonist?.job?.masterId, deck.weapons?.find(w => w.position === "main")?.masterId) === "helmwige") return "intrinsic";
  if (state.mythicalLancerLevel === 5 && !state.weaponCasts?.mythicalArmsSpent) return "mythical";
  if ((state.weaponCasts?.robe ?? 0) > state.turn) return "robe";
}

export function grantStats(state: BattleActionState, deck: DeckSnapshot, defeated: number[], id: string,
  settings: DefenseBuffSettings, warnings: Set<string>, pile?: ReturnType<typeof battleScar>, target?: number, buffsBeforeCast = 0) {
  const notes = new Set<string>();
  const weapon = deck.weapons?.find(w => w.position === "main");
  const dual = spearAxeSource(state, deck, id);
  const mainKind = weapon?.weaponKindCode;
  const hero = emblemMainSkill(deck.protagonist?.job?.masterId, weapon?.masterId);
  const fixedSkill = fixedMainSkill(deck.protagonist?.job?.masterId, weapon?.masterId);
  const rage = avengerRage(deck.protagonist?.job?.masterId, weapon?.masterId, id);
  const harp = mainKind === "9";
  const rosen = rosenbogenStage(deck.protagonist?.job?.masterId, weapon?.masterId);
  const instrument = forgedWeapon(weapon?.masterId);
  const langeleik = instrument?.family === "langeleik" && ["180001","180101","180201","180301"].includes(deck.protagonist?.job?.masterId ?? "");
  function highVoltage() {
    // Solo battle. Reapplying either source refreshes the same two effects.
    if (state.statBuffs) state.statBuffs = state.statBuffs.filter(b => b.frame !== "tremor" && b.frame !== "festival");
    add("voltageAttack", 5, 3, true);
    add("voltageDefense", 5, 3, true);
  }
  function add(frame: Frame, amount: number, turns: number, party = false, maximum?: number, increment = amount) {
    const targeted = target !== undefined && ["heroes","warriors","tagCharge","madHealth","madResistance","madCounter","outperform","outperformLoss","tag","hype","gloryVow","highDouble","ties","ferocity","oratorio","partyEcho","spearTA","axeAmp","upliftAttack","upliftDA","uplift","threeWisdoms","devotion","executionDefense","primaryCare","diversion","pneuma","pneumaEcho","centurion"].includes(frame);
    const slots = targeted ? [target] : party ? [0, ...deck.characters.filter(c => c.position === "front").map(c => c.slot)] : [0];
    const rows = state.statBuffs ??= [];
    for (const slot of slots) {
      if (defeated.includes(slot)) continue;
      if (["drumGauge","underCommand","zeal"].includes(frame) && !slot) continue;
      if (id === "9531" && frame === "partyEcho" && !slot) continue;
      if ((frame === "mitrahFire" || frame === "mitrahDamage") &&
          (slot ? deck.characters.find(c => c.slot === slot)?.elementCode : deck.protagonist.elementCode) !== "1") continue;
      if (frame === "swordElement" && (slot ? deck.characters.find(c => c.slot === slot)?.elementCode : deck.protagonist.elementCode) !== id.slice(-1)) continue;
      if ((frame === "conclusion" || frame === "jomsElement") && slot &&
          deck.characters.find(c => c.slot === slot)?.elementCode !== deck.protagonist.elementCode) continue;
      if (frame === "refresh" || frame === "songRegen") {
        const other = rows.findIndex(b => b.slot === slot && b.frame === (frame === "refresh" ? "songRegen" : "refresh"));
        if (other >= 0) {
          if (rows[other].expiresOnTurn > state.turn && (frame === "songRegen" ? rows[other].amount === 10 : amount < 10)) continue;
          rows.splice(other, 1);
        }
      }
      const old = rows.find(b => b.frame === frame && b.slot === slot);
      if (frame === "hype") {
        const hype = raiseHype(rows, slot, state.turn, amount, turns);
        notes.add((slot ? "前衛" + slot : "主人公") + " テンションLv" + hype.amount + "・" +
          (hype.expiresOnTurn - state.turn) + "T" + (hype.plus ? "・テンションプラス2T" : ""));
        continue;
      }
      const current = old && old.expiresOnTurn > state.turn ? old.amount : 0;
      const value = maximum === undefined ? amount : Math.min(maximum, current ? current + increment : amount);
      const label = frames[frame].label;
      // Taking Chances II wins 1077 in either order, even with only one turn left.
      const blocked = frame === "defensePenalty" && id !== "160" ? current === 20 && id === "51" : current > value;
      if (blocked) {
        notes.add(label + "・既存の" + current + "%を維持");
        continue;
      }
      const splitRage = rage && frame === "singleAttack";
      const duration = turns + (!slot && splitRage ? 1 : 0);
      const next = { frame, status: frames[frame].status, slot, amount: value, ...(turns === 1 ? { singleTurn: true } : {}), expiresOnTurn: duration ? state.turn + duration : Number.MAX_SAFE_INTEGER };
      if (old) { delete old.singleTurn; Object.assign(old, next); }
      else rows.push(next);
      notes.add((splitRage ? (slot ? "主人公以外 " : "主人公 ") : targeted && target ? "前衛" + target + " " : frame === "drumGauge" ? "自分以外 " : party ? "味方全体 " : "主人公 ") + statLabel(frame, value) +
        (!turns ? durationLabel(frame, next.expiresOnTurn - state.turn) : frame === "focus" ? "・1回" : "・" + duration + "T"));
    }
  }
  switch (id) {
    case "class1-thief:fixed:1": case "class2-raider:fixed:1":
    case "class3-hawkeye:fixed:1": case "class4-vigilante:fixed:1": {
      const hawk = id === "class3-hawkeye:fixed:1";
      const bandit = id === "class4-vigilante:fixed:1";
      add("breakAttack", hawk ? 15 : 20, 1);
      add("breakAssassin", hawk ? 400 : bandit ? 350 : 250, 1);
      if (bandit) {
        add("banditCritical", 50, 1);
        if ((deck.protagonist.job?.masterLevel ?? 0) >= 30) add("banditEcho", 30, 1);
      }
      warnings.add("ブレイクアサシンはブレイク・強襲中の最初の攻撃に適用。倍率、ダメージアビリティでの消費、他の攻撃大幅UPとの競合は暫定です。");
      break;
    }
    case "120": add("centurion", 0, 3); add("attackPenalty", 20, 1); break;
    case "302": add("substitute", 0, 1); break;
    case "class1-harpist:fixed:1": case "class2-minstrel:fixed:1":
    case "class3-superstar:fixed:1": case "class4-elysian:fixed:1": {
      const elysian = id === "class4-elysian:fixed:1";
      const advanced = elysian || id === "class3-superstar:fixed:1";
      const permanent = elysian && (deck.protagonist.job?.masterLevel ?? 0) >= 30;
      add("overture", harp ? (advanced ? 40 : 30) : 10, permanent ? 0 : 3, true);
      add("overtureCap", harp ? 20 : 10, permanent ? 0 : 3, true, harp ? 30 : 20, 5);
      if (elysian) add("conclusion", harp ? 20 : 10, 3, true);
      if (hero === "chanteuse" && elysian) {
        add("songRegen", 10, 3, true);
        add("songVeil", 1, 1, true);
      } else if (langeleik && instrument.stage !== "replica") {
        add("songRegen", 5, 3, true);
        warnings.add("ランゲレイクのオーヴァチュア系・コンクルージョンの追加再生は最大HP5%・上限300と仮定。10%とする資料もあります。");
      }
      if (advanced) highVoltage();
      if (permanent) add("conclusionResist", harp ? 10 : 5, 0, true, harp ? 30 : 15);
      warnings.add("回復性能UPは主人公の回復アビリティと再生・活性に適用。マルチ参戦人数と追加の回復量累積は未計算です。");
      break;
    }
    case "3341":
      if (deck.protagonist.job?.masterId === "270201") highVoltage();
      break;
    case "152": add("refresh", langeleik ? 10 : harp ? 5 : 3, 5, true); break;
    case "1900": add("pilfer", harp ? 30 : 5, 3, true); break;
    case "266": add("grande", grandeDaBonus(deck.protagonist.job?.masterId, mainKind), 3, true); break;
    case "syringe-heal": add("syringePower", 100, 2, true); add("syringeDown", 50, 2, true); break;
    case "ex2-doctor:fixed:1":
      add("vaccine", 0, 1, true);
      if ((deck.protagonist.job?.masterLevel ?? 0) >= 30) {
        add("doctorAttack", 10, 0, true, 30);
        add("doctorDefense", 10, 0, true, 30);
      }
      break;
    case "221": case "223": case "222":
      add(id === "222" ? "impulseTA" : "impulseDA", 100, 1);
      if (mainKind === "3" || dual) {
        add("lanceDA", id === "221" ? 5 : 10, 3, true);
        if (id === "222") add("lanceTA", 5 + Math.round(5 * Math.min(3, buffsBeforeCast) / 3), 3, true);
      }
      warnings.add("デュアルインパルスIIIの槍TA率は使用前の主人公の強化0～3個で5・7・8・10ポイントと仮定。DA率・斧の弱体は基礎値で計算します。");
      break;
    case "4512": add("resonance", 25, 6, false, 150); break;
    case "origin1-lancer-origin:fixed:1":
      if (mainKind === "3" || dual) {
        add("leadEcho", 30, 3); add("onceTA", 0, 0, true);
      }
      break;
    case "origin1-wizard-origin:fixed:1":
      add("wizardPower", 50, 5);
      if ((deck.protagonist.job?.level ?? 1) >= 50) add("wizardSupplemental", 0, 5);
      break;
    case "origin1-ranger-origin:fixed:1": add("primalDodge", 10, 0, false, 50); break;
    case "class5-king:fixed:1": add("kingEcho", 30, 3); break;
    case "banquet-end": add("breakAssassin", 280, 2); break;
    case "class5-mariachi:fixed:1": add("sombrero", 0, 5); break;
    case "sombrero-party": add("sombreroParty", 1, 1, true); break;
    case "203541": add("bout", 1, 4); break;
    case "bout-3": add("boutAmp", 50, 1); add("boutEcho", 80, 3); break;
    case "class5-sumahihito:fixed:1": add("sumo", 1, 2); add("fullHostility", 0, 2); break;
    case "class5-onmyoji:fixed:1": add("tripleAction", 0, 1); add("talisman", 1, 3); break;
    case "203631": {
      const party = state.weaponCasts?.infamy === 5;
      add("dispelGuard", 1, 0, party);
      if (party) {
        add("tailoring", 2, 0, true);
        state.statBuffs = state.statBuffs?.filter(b => b.frame !== "tailoring" || b.slot !== 0);
      }
      break;
    }
    case "class5-boogeyman:fixed:1": {
      const enhanced = state.weaponCasts?.infamy === 5;
      add("muzzle", 0, enhanced ? 3 : 2);
      if (enhanced) add("linger", 0, 1);
      break;
    }
    case "stance": {
      const job = deck.protagonist.job;
      add("stance", job?.masterId === "250201" ? 1 : (job?.masterLevel ?? 0) >= 30 ? 3 : 2, 1, true);
      if (hero === "broom" && weapon?.emblem === "魔獄") add("broomRegen", 5, 1, true);
      break;
    }
    case "stance-end": case "stance-expired":
      add("stanceEnd", 0, (deck.protagonist.job?.masterId === "250201" ? 1 : 3) + Number(id === "stance-expired"));
      warnings.add("陣解除時の攻撃別枠・防御各50%DOWN、連撃率各100%DOWN、敵対心＋50は暫定値です。");
      break;
    case "cat-echo": add("catEcho", (state.weaponCasts?.mystic?.mp ?? 0) * 5, 1); break;
    case "200061": add("specialBomb", 30, 3); break;
    case "200141": add("threeWisdoms", 100, 1); break;
    case "ex1-dancer:fixed:1": add("salsa", 50, 1); add("dodgeAll", 0, 1); break;
    case "mitrah-ta":
      add("mitrahFire", 10, 0, true, 30);
      add("mitrahDamage", 1, 0, true, 3);
      break;
    case "mitrah-ca": case "sherwood": add("dodgeOnce", 0, 0); break;
    case "ex2-masquerade:fixed:1": add("dodgeOnce", 0, 0); add("step", 50, 3); add("hostility", 0, 3); break;
    case "9554": add("principal", 0, 1); break;
    case "9555": add("linger", 0, instrument?.family === "arabesque" && instrument.stage !== "replica" ? 5 : 4); break;
    case "200171": add("variation", 30, 2); add("hostility", 0, 2); break;
    case "201021": add("bounce", 0, 1, true); break;
    case "7243": add("defensePenalty", 50, 1); break;
    case "joms-flurry": add("jomsFlurry", 0, 1); break;
    case "ravdos-veil": add("dispelGuard", 1, 0, true); add("ravdosEcho", 30, 0, true); break;
    case "ravdos-pneuma": add("pneumaEcho", 10, 0); break;
    case "201741": add("onceTA", 0, 0, true); break;
    case "201751": add("pneuma", 100, 0); break;
    case "613": add("centurion", 0, 3); break;
    case "3108": add("dodgeAll", 0, 1); break;
    case "200211": add("tripleAction", 0, 1); break;
    case "200221": add("swordBurst", 100, 3); break;
    case "ex2-kengo:fixed:1": add("kenZen", 100, 0); add("kengoCritical", 50, 3); break;
    case "202111": add("kenbun", 1, 1); add("dodgeAll", 0, 1); break;
    case "203131": add("gamble", 1, 1); break;
    case "203161": add("chivalry", 1, 5); break;
    case "200151": add("hiding", 20, 3); break;
    case "420": add("choke", 1, 3, true); break;
    case "202411": add("gloryVow", 100, 0); break;
    case "glory-strike": add("highDouble", 1, 1); break;
    case "glory-dispel": add("dispelGuard", 1, 0, true); break;
    case "glory-strength": add("strength", 0, 4, true); break;
    case "glory-drain": add("jobDrain", 1000, 4, true); break;
    case "glory-heal": add("revitalise", 1000, 4, true); break;
    case "glory-guard": add("gloryGuard", 1, 4, true); break;
    case "200121": add("swordGuts", 1, 2); add("hostility", 1, 2); break;
    case "202381": add("lapin", 1, 0); break;
    case "202891": add("arcane", 1, 0); break;
    case "joms-accuracy": add("jomsAccuracy", 10, 3, true); break;
    case "joms-multi": add("partyDA", 20, 3, true); add("partyTA", 10, 3, true); break;
    case "joms-ability": add("thunderAbilityCap", 10, 3, true); break;
    case "joms-element": add("jomsElement", 20, 3, true); break;
    case "joms-cap": add("jomsCap", 10, 0, true); break;
    case "joms-charge": add("limitBurst", 30, 0, true); add("limitCap", 15, 0, true); break;
    case "200461": add("madHealth", 10, 0, false, 90); add("madResistance", 70, 4); add("madCounter", 5, 4); break;
    case "mad-1": case "mad-2": case "mad-3": case "mad-4": add("hype", Number(id.at(-1)), 4, false, 4); break;
    case "202701":
      state.statBuffs = state.statBuffs?.filter(b => b.slot !== target || b.frame !== "outperformPower");
      add("outperform", 60, 0);
      add("outperformLoss", 10, 5);
      break;
    case "tag-start": add("tag", 0, 0); break;
    case "202501": add("match", 0, 0); break;

    case "heel-echo": add("partyEcho", 30, 5); break;
    case "202361": add("minuet", 0, 0); break;
    case "harmony-start": add("diatonic", 1, 0); break;
    case "英傑": add("heroes", 1, 1); add("tagCharge", 1, 0); break;
    case "戦神": add("warriors", 1, 1); add("highDouble", 1, 1); break;
    case "203231": add("waltz", 1, 3); break;
    case "203261": add("martial", 30, 3); break;

    case "velocity-1": add("rationCritical", 20, 5, true); break;
    case "velocity-2": add("velocity", 20, 5, true); break;
    case "velocity-3": add("velocityDodge", 20, 5, true); break;
    case "velocity-4": add("revitalise", 1000, 5, true); break;
    case "velocity-5": add("velocityGuard", 20, 5, true); break;
    case "202991": add("enthusiasm", 1, 5, true); add("uplift", 15, 5, true); break;
    case "ties-2": case "ties-3": case "ties-4": add("ties", Number(id.at(-1)), 0); break;
    case "unyo": add("unyo", 10, 0, false, 50); break;
    case "kengo-chain": add("kengoChain", 30, 4, true); break;
    case "kengo-multi": add("kengoMulti", 20, 4, true); break;
    case "kengo-over": add("kengoOver", 30, 0, true); break;
    case "ex1-drum-master:fixed:1": add("drum", 20, 1, true); add("chainCap", 60, 1); break;
    case "3348": add("drumGauge", 20, 3, true); break;
    case "ex2-rising-force:fixed:1":
      add("limitBurst", 30, 0, true); add("limitCap", 15, 0, true); add("chainCap", 70, 0);
      if ((deck.protagonist.job?.masterLevel ?? 0) >= 30) {
        add("hype", 1, 3, true, 4);
        warnings.add("ライジングフォースの初回テンションはLv1を仮定します。");
      }
      break;
    case "ex1-samurai:fixed:1": add("samurai", 100, 0); break;
    case "7020": {
      const samurai = deck.protagonist.job?.masterId === "220201";
      add("dualDefense", samurai ? 100 : 50, 2);
      if (mainKind === "10") { add("mirror", 0, 0); add("attackPenalty", 30, samurai ? 2 : 3); }
      if (mainKind === "8") { add("dualAttack", samurai ? 100 : 50, 3); add("noMulti", 0, 5); }
      warnings.add("鴉雀無声の攻防量・持続・侍サポートは暫定。幻影は単体攻撃を1回無効化し、全体攻撃で消去されます。");
      break;
    }
    case "seal-1": add("dualAttack", 30, 3); break;
    case "seal-2": add("dualDefense", 30, 3); break;
    case "seal-4": add("selfDA", 30, 3); break;
    case "seal-5": add("sealCritical", 50, 1); break;
    case "seal-6": add("sealSuppression", 20, 3); break;
    case "7070":
      if (mainKind === "7") { add("dualAttack", 50, 3); add("selfDA", 30, 3); }
      break;
    case "7100":
      if (mainKind === "10") { add("selfBlind", 50, 2); add("selfDA", 50, 1); }
      if (mainKind === "7") { add("dualAttack", 60, 3); add("oboroGauge", 10, 3); add("defensePenalty", 20, 3); }
      warnings.add("朧の格闘時の防御DOWNは非満タン時の被弾から20%を仮定。満HP時の1例は一致せず。倍率3倍は刀と槍での実測候補で、減衰は未確認です。");
      break;
    case "7242":
      if (!target || defeated.includes(target) || !deck.characters.some(c => c.slot === target && c.position === "front"))
        throw new Error("バニッシュは生存中の主人公以外の前衛を選択してください");
      add("vanishing", 0, 3); add("diversion", 0, 3); break;
    case "4594": add("singleAttack", 50, 3); add("defensePenalty", 35, 3); break;
    case "5070": add("impulseTA", 100, 1); break;
    case "987":
      add("uplift", 10, 3, true);
      if (hero === "belt" && weapon?.emblem === "天聖") add("micGauge", 15, 3, true);
      break;
    case "foxtrot": add("foxDA", 6, 0, false, 30); add("foxTA", 4, 0, false, 20); break;
    case "200851":
      add("loggerCritical", 30, 3);
      if ((state.weaponCasts?.logger ?? 0) >= (fixedSkill === "tallTales" ? 2 : 3)) add("cap", 15, 3);
      break;
    case "song-charge": case "song-charge-rare":
      add("songStrength", 0, 4, true);
      if (id === "song-charge-rare") add("partyEcho", 30, 3, true);
      break;
    case "song-skills-rare":
      add("limitBurst", 50, 0, true);
      add("limitCap", 15, 0, true);
      break;
    case "201071": add("block", 20, 3, true); break;
    case "201081": {
      const cells = state.weaponCasts?.cells ?? 0;
      add("limitBurst", 25 + cells * 5, 0, true);
      add("limitCap", 5 + cells * 3, 0, true);
      break;
    }
    case "467": add("partyEcho", 20, hero === "demonic" && weapon?.emblem === "魔獄" ? 5 : 3, true); break;
    case "class5-viking:fixed:1": {
      const weapons = deck.weapons.filter(w => w.position === "main" ||
        (w.position === "grid" && w.slot === 2 && w.elementCode === deck.protagonist.elementCode));
      add("norden", 20, 3, true);
      if (weapons.some(w => w.weaponKindCode === "1")) add("impulseTA", 100, 3);
      if (weapons.some(w => w.weaponKindCode === "4")) add("axeEcho", 30, 3);
      warnings.add("ノルデン・ハルは剣・斧のみ判定。専用武器の追加効果と他追撃との共存は未確認です。");
      break;
    }
    case "class4-cavalier:fixed:1": {
      const plus = (deck.protagonist.job?.masterLevel ?? 0) >= 30;
      add("partyEcho", 15, 3, true);
      if (mainKind === "3") {
        add("block", 30, 3);
        add(plus ? "fullHostility" : "cavalryTarget", 0, 1);
        if (plus) add("cavalryResistance", 100, 1);
      } else if (mainKind === "6") {
        add("duty", plus ? 2 : 1, 0);
        add("cavalrySafe", plus ? 99 : 90, 1);
      }
      warnings.add("ホースマンズデューティは敵対心・ブロック発動率と耐性が暫定。銃時は人馬一体LvごとにDA20・TA6ポイント、主人公のHP50%以上で全体渾身最大15%を仮定します。");
      break;
    }
    case "class4-hound-dog:fixed:1":
      add("dodgeAll", 0, 1); add("singleAttack", 100, 1);
      if (hero === "maverick") { add("substitute", 0, 1); add("maverickGauge", 5, 3); }
      if (rosen) add("rosenGauge", 5, 3);
      break;
    case "class4-apsaras:fixed:1": {
      const n = spearAxeCount(deck);
      if (n >= 1) add("thunderDamage", 10, 0, false, 40);
      if ((deck.protagonist.job?.masterLevel ?? 0) >= 30) {
        if (n >= 4) add("thunderAbilityCap", 5, 0, false, 20);
        if (n >= 5) add("thunderCap", 5, 0, false, 20);
      }
      break;
    }
    case "class1-grappler:fixed:1":
    case "class2-kung-fu:fixed:1":
    case "class3-ogre:fixed:1": {
      const stage = gauntletStage(deck.protagonist.job?.masterId, weapon?.masterId);
      if (stage && stage !== "replica") add("substitute", 0, 1);
      add("singleAttack", id === "class3-ogre:fixed:1" ? 20 : 10, 2);
      break;
    }
    case "class4-wrestler:fixed:1":
      if (hero === "belt") add("substitute", 0, 1);
      add("singleDefense", 30, 2);
      if ((deck.protagonist.job?.masterLevel ?? 0) >= 30) {
        add("fullHostility", 0, 2);
        add("jammed", 0, 2);
      } else add("hostility", 0, 2);
      break;
    case "class3-sidewinder:fixed:1":
      if (rosen) add("rosenGauge", 5, 3);
      add("singleAttack", 100, 1);
      add("dodgeAll", 0, 1);
      break;
    case "class1-ranger:fixed:1":
    case "class2-marksman:fixed:1":
      if (rosen) add("rosenGauge", 5, 3);
      add("dodgeAll", 0, 1); break;
    case "160": {
      const focus = focusEffect(deck.protagonist.job?.masterId, weapon?.masterId);
      add("focus", focus.amount, 101 - state.turn, false, 300);
      if (!focus.enhanced) add("defensePenalty", 10, 1);
      warnings.add("フォーカスは手動ダメージアビリティとビーストファングに対応。武器の自動発動との消費順は未対応です。");
      warnings.add(focus.enhanced ? "ケラウノス装備時は強化量＋20ptと防御DOWN削除を仮定。魔力の奔流との合算は未実測です。" : "フォーカスの防御10%DOWNは暫定です。");
      break;
    }
    case "200": add("abilityDamage", 40, 3, true); break;
    case "201": add("abilityDamage", 60, 3, true); break;
    case "220":
      add("partyDA", 10, 3, true);
      add("partyTA", 5, 3, true);
      warnings.add("クイックは3Tを実測。ハイテンションMC＋との相互上書きからDA＋10ポイントと推定。TA＋5ポイントは公開資料に基づく暫定値です。");
      break;
    case "202071": add("cap", 50, 2); break;
    case "class4-berserker:fixed:1":
      add("singleAttack", 50, 1);
      add("chainDamage", 30, 1);
      if (hero === "barrage") add("barrageBurst", 10, 1);
      break;
    case "class3-weapon-master:fixed:1": add("singleAttack", 25, 1); break;
    case "10": add("singleAttack", 15, 3, true); break;
    case "linen1": case "linen2": case "linen3": case "linen4": case "linen5": case "linen6":
      add(id, 25, 5, true); break;
    case "runnerBase": add("partyDA", 50, 3, true); break;
    case "burstSoul": add("chainDamage", 30, 1); break;
    case "burstSoulPlus": add("chainDamage", 30, 1); add("chainCap", 10, 1); break;
    case "apocryphaBase": add("apocryphaBase", 30, 1, true); break;
    case "daggerBreak": add("breakAttack", 20, 1); add("breakAssassin", 280, 1); break;
    case "daggerOD": add("breakAttack", 20, 1); add("daggerOD", 280, 1); break;
    case "drachenschild": add("drachenschild", 1, 1, true); break;
    case "extinction": add("extinction", 100, 0); break;
    case "equilibrium": add("equilibrium", 1, 1, true); break;
    case "ushumgal": add("breakAttack", 20, 1); add("breakAssassin", 250, 1); break;
    case "ex1-sword-saint:fixed:1": case "ex2-the-glory:fixed:1":
      if (deck.weapons.find(w => w.position === "main")?.masterId === "1040016100") {
        add("lanceDA", 30, 3, true); add("lanceTA", 10, 3, true);
      }
      break;
    case "200031": add("doble", 30, 3); break;
    case "200041": add("colmillos", 30, 0); break;
    case "ex1-gunslinger:fixed:2":
      if (instrument?.family === "nebuchad") {
        add("trine", 40, 6, false, 200);
        add("trineDown", 15, 6, false, 30, 5);
        if (instrument.stage !== "replica") add("trineCritical", 50, 6);
        warnings.add("ネブカドネザルの防御DOWNは初回15%・以後5%・上限30%で暫定計算。毎回5%・上限20%説もあります。");
      } else {
        add("trine", 30, 6, false, 150);
        add("trineDown", 7, 6, false, 20);
      }
      add("onceTA", 0, 6);
      break;
    case "ex2-soldier:fixed:1":
      add("burstTA", 100, 1);
      if ((deck.protagonist.job?.masterLevel ?? 0) >= 30) add("burstAmp", 20, 1);
      break;
    case "love": case "love-plus":
      add("rosesDA", id === "love" ? 15 : 35, 3, true);
      add("rosesTA", id === "love" ? 15 : 35, 3, true);
      break;
    case "benedia": case "benedia-plus": {
      const percent = id === "benedia" ? 10 : 15;
      add("forgedAttack", percent, 3, true);
      add("forgedDamage", percent, 3, true);
      break;
    }
    case "taisai": case "taisai-plus": add("taisaiEcho", 30, 4); break;
    case "reunion": case "reunion-plus":
      add("reunionWind", 20, 4, true);
      if (id === "reunion-plus") add("reunionStrength", 15, 3, true);
      break;
    case "wasser-ca": add("wasserAttack", 10, 0, false, 50); break;
    case "originalSin-ca": add("chaosMulti", 30, 3, true); break;
    case "ipetam-ca": add("ipetamAccuracy", 10, 4); break;
    case "nirvana-ca": add("nirvanaHealing", 25, 4); break;
    case "reincarnation": add("reincarnation", 1, 0); break;
    case "pilgrimage-ca": add("revitalise", 200, 4, true); break;
    case "suppressor-ca": add("onceTA", 0, 0); break;
    case "tetra-ca": add("reactiveSeal", 1, 2); break;
    case "zhuque-lyrewings": add("forgedAttack", 15, 4); break;
    case "avenger-ca": add("forgedAttack", 40, 4); break;
    case "barrage-ca": add("forgedAttack", 40, 4, true); add("barrageCap", 5, 4, true); break;
    case "belt-ca": add("forgedDefense", 80, 2); break;
    case "skofnung-ca": add("forgedDefense", 30, 4); break;
    case "langeleik-ca": add("forgedTA", 5, 4); break;
    case "murakumo-ca": add("murakumoGauge", 10, 4); break;
    case "muramasa-ca": add("muramasaDA", 10, 4); break;
    case "soulDrum-ca": add("soulDrum", 15, 0, false, 45); break;
    case "helmholtz-ca": add("highTension", 0, 3); break;
    case "rudolfina-ca":
      add("rudolfinaTA", 20, 3, true);
      for (const slot of [0,...deck.characters.filter(c => c.position === "front").map(c => c.slot)])
        if (!defeated.includes(slot)) gainDance(state, slot, 1);
      break;
    case "201051": if (hero === "rudolfina" && weapon?.emblem === "英勇") add("ballroomGauge", 30, 6, true); break;
    case "tallTales-ca": add("forgedDamage", 30, 3); add("demonicCap", 10, 3); break;
    case "ripVanWinkle-ca": add("ripHealing", 15, 3); break;
    case "vanguard-ca": add("vanguardStrength", 30, 3, true); break;
    case "mezieres-ca": add("velocityDodge", 30, 3, true); break;
    case "armguards-ca": add("absorption", 30, 3); break;
    case "proximo-ca": add("forgedDamage", 30, 3); break;
    case "arabesque-ca": add("forgedTA", 100, 2); break;
    case "johnDoe-start": add("johnGuts", 1, 0); break;
    case "johnDoe-ca": {
      const rounds = state.weaponCasts?.ammo?.left ?? 0;
      if (weapon?.emblem === "魔獄" && rounds) add("johnEcho", rounds * 5, 3);
      break;
    }
    case "kaneshige-ca": if (weapon?.emblem === "魔獄") add("kaneshigeGauge", 30, 3, true); break;
    case "maverick-ca": add("maverickCritical", 20, 4, true); break;
    case "romulus-ca": add("forgedAttack", 10, 4); add("forgedDefense", 10, 4); break;
    case "chanteuse-ca": add("conclusion", 20, 4, true); break;
    case "xiphos-ca": add("xiphosStrength", 0, 4, true); break;
    case "xiphos-start": add("xiphosGuts", 1, 0); break;
    case "indra": add("forgedDamage", 40, 4); break;
    case "indra-plus": add("forgedDamage", 50, 4); add("demonicCap", 15, 4); break;
    case "keraunos-ca": add("forgedDamage", 30, 4); break;
    case "demonic-ca": add("forgedDamage", 30, 4, true); add("demonicCap", 10, 4, true); break;
    case "demonic-echo": add("demonicEcho", 20, 3); break;
    case "helmwige-ca": add("helmTA", 100, 2); break;
    case "6220":
      if (hero === "originalSin" && weapon?.emblem === "天聖") {
        add("jobDrain", 1000, 3, true);
        add("bloodStrength", 0, 3, true);
      } else add("jobDrain", 500, 3);
      break;
    case "977": add("upliftAttack", 50, 3); add("upliftDA", 35, 3); add("uplift", 20, 3); break;
    case "200091": add("absorption", 30, 2, true); break;
    case "201851": add("magica", 100, 2); break;
    case "200521": add("chaseTA", 100, 2); add("chaseBlade", 1, 3); break;
    case "200541": add("dualArts", 1, 2); break;
    case "wild-double": add("linger", 0, 2); break;
    case "einherjar": add("einherjar", 20, 0, false, 100); break;
    case "608": add("mirror", 2, 0); break;
    case "9532":
      add("swan", 10, 3, true);
      if (hero === "helmwige" && weapon?.emblem === "天聖") add("swanCharge", 45, 0, true);
      if (mainKind === "3" || dual) add("swanCritical", 20, 3, true);
      if (mainKind === "4" || dual) {
        add("jobDrain", 800, 3, true);
        add("jomsAccuracy", 10, 3, true);
      }
      break;
    case "200111": {
      add("higanResist",50,3);

      if (mainKind === "3" || dual) add("higanStrength", 0, 3, true);
      if (mainKind === "4" || dual) add("higanEnmity", 0, 3, true);
      break;
    }
    case "spear-specialty": add("spearTA", 100, 1); break;
    case "axe-specialty": add("axeAmp", 15, 3); break;
    case "90": add("reflect", 3, 1); break;
    case "612":
      add("guardian", 70, 3);
      if (hero === "xiphos" && weapon?.emblem === "天聖") add("substitute", 0, 1);
      break;
    case "2040": case "2041": case "2043":
      if (skofnungStage(deck.protagonist.job?.masterId, weapon?.masterId)) add("singleDefense", 20, 3);
      break;
    case "201701": add("nobless", 0, 1); break;
    case "202981": add("uplift", 15, 5, true); break;
    case "203671": add("defiance", 20, 5); break;
    case "202201":
      add("fullHostility", 0, 1);
      add("feast", mainKind === "4" || dual ? 5 : 1, 1);
      if (mainKind === "3" || dual) add("feastSharp", 50, 1);
      warnings.add("饗宴幻惑は単体通常攻撃を回避、特殊技は実HPが減った打数まで反撃。斧は全力5回を一度で消費、反撃倍率2倍・羽衣併用は暫定。");
      break;
    case "203101": add("sneak", 1, 5); break;
    case "circleGuard": add("centurion", 0, 0, true); add("dispelGuard", 1, 0, true); break;
    case "circleLight": add("circleLight", 20, 2, true); break;
    case "sentinel": add("sentinel",20,3,true); break;
    case "204230": add("xenoglossia", 20, 1, true); break;
    case "204220":
      add("highChaser", 10, 5, true);
      add("partyEcho", 20, 5, true);
      break;
    case "high-double": add("highDouble", 1, 1, true); break;
    case "202941": add("release", 20, 3, true); add("partyTA", 100, 1, true); break;
    case "204081": {

      if (mainKind === "3" || dual) add("boundlessSpear", 20, 0, true);
      if (mainKind === "4" || dual) add("boundlessAxe", 1, 0, true);
      break;
    }
    case "202551": {
      const turns = Math.min(6, 1 + deck.characters.filter(c =>
        characterWeaponTraits(c.masterId).weaponKinds.some(k => k === "1" || k === "3")).length);
      for (const [frame, amount] of hoplites) add(frame, amount, turns, true);
      break;
    }
    case "202561": add("partyEcho", 20, 3, true); add("molon", 1, 8, true); add("fortitudeOnce", 1, 0, true); break;
    case "202391": add("cathedral", 2, 0, true); break;
    case "203461": add("shout", 1, 3, activeStats(state, 0, state.turn).some(b => b.frame === "pledge" && b.amount === 5)); break;
    case "203471": add("regiment", 1, 1, true); break;
    case "arms-discharge": add("armsEcho", 80, 0); break;
    case "203211": {
      const level = state.weaponCasts?.yashiori ?? 0;
      add("kagura", level >= 5 ? 20 : 1, 3, true);
      if (level >= 8) add("partyEcho", 15, 3, true);
      break;
    }
    case "ferocity": add("ferocity", 30, 4); add("partyEcho", 20, 4); break;
    case "204071": if (state.mythicalLancerLevel === 5) add("unbound", 30, 1); break;
    case "200601": add("guerrilla", 30, 2); break;
    case "3570": add("jamming", 35, 2, true); break;
    case "200891":
      if (mainKind === "6") add("drag", 1, 0, false, 3);
      if (fixedSkill === "vanguard") add("jobDrain", 800, 3);
      break;
    case "200911": add("command", 2, 0); break;
    case "203391": if (mainKind === "3") add("cavalrySharp", 50, 1); else add("cavalryTA", 1, 3); break;
    case "203401": add("enmityCover", 1, 3); add("jobDrain", 1000, 3); add("cavalryResistance", 100, 3); break;
    case "203411": add("commander", 1, 5); add("underCommand", Number(deck.protagonist.elementCode), 5, true); break;
    case "9531":
      add("zeal", 50, 3, true);
      add("zealCover", 1, 3);
      if (hero === "helmwige" && weapon?.emblem === "魔獄") add("partyEcho", 30, 3, true);
      break;
    case "202231": add("insight", 1, 0); break;
    case "202251": add("mirror", 1, 0, true); add("block", 50, 3, true); break;
    case "202261": add("catnip", 1, 0); break;
    case "202271": add("onceTA", 0, 0, true); add("scratch", 80, 0, true); break;
    case "200691": add("jet", 1, 0); break;
    case "202221": add("returning", 50, 3); break;
    case "202861": add("woodpile", 1, 0, true, 5); break;
    case "202841":
      add("greenMelody", 20, 3, true);
      if ((state.weaponCasts?.melody ?? 0) >= 2) add("partyEcho", 20, 3, true);
      break;
    // Store the cast turn within the five-turn cycle. Old saves with 1 retain the T1 cycle.
    case "202851": add("birdsong", (state.turn - 1) % 5 + 1, 0); break;
    case "200941": add("asceticDefense", 100, 2); add("fullHostility", 0, 2); break;
    case "200951": add("partyEcho", 25, 4); add("block", 30, 4); add("rockCritical", 30, 4); break;
    case "203061": add("fervor", 1, 3); break;
    case "203031": add("revival", 1, 0); add("endure", 1, 0); break;
    case "203041": add("diligence", 1, 5); break;
    case "390": add("hostility", 0, 1); break;
    case "6131":
      add("spirit", 0, 0);
      if (hero === "belt" && weapon?.emblem === "魔獄") add("centurion", 0, 0);
      break;
    case "203531": add("tempest", 20, 3); break;
    case "sumo-tempest": add("partyEcho", 50, 3); add("tempestGuts", 1, 0); break;
    case "sumo-slap": add("sumoSharp", 100, 1); break;
    case "sumo-awakened": add("sumoSight", 50, 3); break;
    case "sumo-ca": add("sumoAmp", 20, 2); break;
    case "lux-parabellum": add("partyEcho", 20, 3); break;
    case "lux-ca": add("luxSkill", 30, 4); break;
    case "guitarron-cap": add("guitarronCap", 2, 0, true, 10); break;
    case "guitarron-fc": add("linger", 0, 1); break;
    case "passion": add("passion", 30, 2, true); break;
    case "harmony": add("block", 20, 2, true); add("dispelGuard", 1, 0, true); break;
    case "cometa-triad": add("cometaTriad", 10, 3, true); break;
    case "cometa-trance": add("cometaTrance", 50, 6); break;
    case "200591": add("fortitude", 10, 5); add("fortitudeCritical", 50, 5); break;
    case "202571": add("revitalise", 1000, 3, true); add("rationCritical", 30, 3, true); add("cap", 10, 3, true); break;
    case "202581": add("commando", 0, 2); break;
    case "200451": add("nutrients", 0, 3, true); break;
    case "200471": add("adrenaline", 100, 2, true); break;
    case "7200": add("pillPrep", 0, 3); break;
    case "202691": add("primaryCare", 10, 0); break;
    case "202711": add("highImmunity", 100, 5, true); add("immuneDamage", 0, 1, true); break;
    case "200621":
      add("devotion", 0, 1);
      if (state.weaponCasts?.execution) add("executionDefense", state.weaponCasts.execution * 10, 3);
      break;
    case "201711": add("resist", 200, 5, true); break;
    case "201721": add("sacred", 0, 1, true); break;
    case "716": add("mirror", 1, 0, true); break;
    case "202731": add("knifeTA", 100, 1); break;
    case "parfait-long": add("parfait", 1, 8, true); break;
    case "parfait-diadem": add("parfait", 2, 8 + Math.floor((state.weaponCasts?.surplus ?? 0) / 2), true); break;
    case "parfait-short": add("parfait", 1, 3, true); break;
    case "200741": add("partyEcho", Math.min(60, 15 + (state.weaponCasts?.gateLevel ?? 0) * 5), 1, true); break;
    case "3334": add("deathGrace", 1, 5, true); add("revitalise", 250, 5, true); break;
    case "203881": add("revitalise", 1000, 3, true); add("mornings", 6, 0, true, 30); break;
    case "702": highVoltage(); break;
    case "3335":
      add("abyssDA", harp ? 80 : 40, 3, true); add("abyssTA", harp ? 30 : 10, 3, true);
      if (!(hero === "chanteuse" && weapon?.emblem === "天聖")) add("abyssDown", 35, 3, true);
      break;
    case "oratorio": add("oratorio", 30, 4); add("partyEcho", 20, 4); break;
    case "203440": add("uplift", 10, 3, true); break;
    case "smoke": add("mirror", 4, 0); break;
    case "smokeAll": add("mirror", 2, 0, true); break;
    case "morale": add("morale", 10, 5, true, 50); break;
    case "assassinBlade": add("partyEcho", 50, 5); break;
    case "runners": add("partyDA", 50, 3, true); add("partyTA", 30, 3, true); break;
    case "apocrypha": add("limitBurst", 30, 0, true); add("limitCap", 10, 0, true); break;
    case "overpower": add("cap", 20, 3, true); break;
    case "ラーヴァシールド": add("lava", 70, 2, true); break;
    case "クリアソル": add("jomsAccuracy", 15, 3, true); break;
    case "エナジーガスト": add("revitalise", 700, 3, true); break;
    case "gust-uplift": add("uplift", 10, 2); break;
    case "flare-critical": add("flareCritical", 30, 3, true); break;
    case "ヒートウィンド": add("heatWind", 15, 3, true); add("heatReady", 1, 3, true); break;
    case "sword-1": case "sword-2": case "sword-3": case "sword-4": case "sword-5": case "sword-6":
      add("swordElement", 30, 3, true);
      if (id === "sword-1") add("swordGuard", 30, 3, true);
      if (id === "sword-2") add("swordIce", 20, 3, true);
      if (id === "sword-3") { add("partyDA", 40, 3, true); add("partyTA", 15, 3, true); }
      if (id === "sword-4") { add("abilityDamage", 50, 3, true); add("swordWind", 20, 3, true); }
      if (id === "sword-5") add("mirror", 2, 0, true);
      if (id === "sword-6") { add("limitBurst", 50, 3, true); add("limitCap", 25, 3, true); }
      break;
    case "始計": add("ninjaCritical", 50, 1); break;
    case "虎眼": add("tigerEye", 80, 2); break;
    case "狸退": add("hidden", 1, 1); break;
    case "縮地": add("selfTA", 100, 2); break;
    case "空蝉": add("dodgeAll", 0, 1); break;
    case "200411": {
      const count = state.weaponCasts?.circles?.reduce((a, b) => a + b, 0) ?? 0;
      if (count) add("partyEcho", Math.min(80, 10 * count), 1, true);
      break;
    }
    case "mechanic-power": add("mechanicPower", 10, 4, false, 50); break;
    case "mechanic-quick": add("mechanicDA", 10, 4, false, 50); add("mechanicTA", 5, 4, false, 25); break;
    case "mechanic-guard": add("mechanicGuard", 50, 1); break;
    case "mechanic-hate": add("mechanicHate", 50, 1); break;
    case "mechanic-aura": add("revitalise", 500, 3, true); break;
    case "ex1-mechanic:fixed:3": add("singleAttack", 15, 3, true); add("singleDefense", 15, 3, true); break;
    case "11": add("singleAttack", 20, 3, true); break;
    case "15": add("singleAttack", 30, 3, true); break;
    case "9292": add("singleAttack", 40, 3, true); add("cap", 5, 3, true); break;
    case "40": add("dualAttack", 40, 5); add("defensePenalty", 30, 5); break;
    case "41": add("dualAttack", 60, 5); add("defensePenalty", 20, 5); break;
    case "50": add("selfDA", 20, 3); add("selfTA", 10, 3); break;
    case "190": add("selfTA", trainedJobSkill(id, deck.protagonist.job?.masterId) ? 40 : 25, 4); break;
    case "270": add("chargeGain", trainedJobSkill(id, deck.protagonist.job?.masterId) ? 100 : 70, 3); break;
    case "51":
      add("selfDA", 100, 3);
      add("selfTA", 50, 3);
      add("defensePenalty", 30, 3);
      warnings.add("ランページIIは3T、TA率差は対照15行動ずつで＋約47ポイント。DA＋100・TA＋50ポイント、防御30%DOWNを暫定採用。捨身の型II併用時は実測した期限に合わせて捨身の防御DOWNを優先します。");
      break;
    case "243": add("stackedAttack", 10, 5, false, 50); break;
    case "6184": add("braveSoul", 0, 3); break;
    case "201631": add("vinland", 100, 2); break;
    case "norden-vinland": add("vinland", 100, 4); break;
    case "7010":
      add("meditationAttack", 60, 1);
      add("meditationCritical", 50, 1);
      warnings.add("瞑想はクリティカル倍率＋50%。発動率は暫定50%で、通常攻撃・奥義・アビリティごとに抽選します。");
      break;
    case "4500":
      if (!pile) throw new Error("パイルリベレーションの発動時ゲージが必要です");
      add("pileAttack", pile.attack, 3);
      add("pileDefense", pile.defense, 3);
      warnings.add("パイルリベレーションはゲージ境界と減衰が暫定です。防御UPは低ゲージから30・20・15・10・5%と推定しています。");
      break;
    case "462":
      add("powerRaise", 50, 3, hero === "barrage" && weapon?.emblem === "天聖");
      warnings.add("パワーレイズは通常攻撃27行動中13回発動。発動率50%を仮定し、奥義・アビリティも行動単位で抽選します。");
      break;
    case "20": add("singleDefense", 15, 3, true); break;
    case "3050":
      add("dualDefense", settings.chiDefense ?? 50, 3);
      warnings.add("内功は最大HPの20%回復と推定。基礎上限1,500と未指定時の防御50%UPは暫定値です。");
      break;
    case "610":
      add("stackedDefense", settings.testudoDefense ?? 0, 5, false, settings.testudoMaximum ?? 1000);
      warnings.add("テストゥドの上昇量と上限は未確認です。指定値を使用し、上昇量未設定時は強化数のみ反映します。");
      break;
    case "class3-bishop:fixed:1":
    case "class4-sage:fixed:1": add("healAllAttack", 10, 1); break;
    case "class3-holy-saber:fixed:1":
    case "class4-spartan:fixed:1":
      add("phalanx", 10, 1);
      if (id === "class4-spartan:fixed:1") add("phalanxResistance", 40, 1, true);
      break;
  }
  return notes;
}

export function spearAxeCount(deck: DeckSnapshot) {
  return deck.weapons.filter(w => w.weaponKindCode === "3" || w.weaponKindCode === "4").length;
}

export function oneUseEcho(rows: ReturnType<typeof activeStats>) {
  return rows.reduce((max, b) => b.frame === "scratch" || b.frame === "armsEcho" || b.frame === "ravdosEcho" || b.frame === "axeEcho"
    ? Math.max(max, b.amount) : max, 0);
}

export function applyStats(state: Owner, slot: number, turn: number, effects?: BattleDamageEffects, trainingBlind = false): BattleDamageEffects | undefined {
  const rows = activeStats(state, slot, turn);
  const fighter = !slot ? state.fighterOrigin : undefined;
  const heart = fighter?.level ?? 0;
  const toughness = fighter?.toughness ?? 0;
  const skills = fighter?.abilities;
  const burst = skills && turn < skills.weaponBurstExpiresOnTurn ? skills.weaponBurstLevel ?? heart : undefined;
  const wool = slot === 0 && turn < (state.weaponCasts?.woolUntil ?? state.fighterOrigin?.abilities?.woolExpiresOnTurn ?? 0);
  const firstEcho = (effects?.attackActionNumber ?? 1) === 1 ? oneUseEcho(rows) : 0;
  const circles = !slot && state.weaponCasts?.swellTurn ? state.weaponCasts.circles : undefined;
  const arrow = !slot && state.weaponCasts?.arrowType;
  const hurl = !slot ? state.weaponCasts?.shieldHurl ?? 0 : 0;
  const surplus = rows.some(b => b.frame === "parfait" && b.amount === 2) ? state.weaponCasts?.surplus ?? 0 : 0;
  const execution = slot ? 0 : state.weaponCasts?.execution ?? 0;
  const crown = !slot ? state.weaponCasts?.crownLevel ?? 0 : 0;
  const sharp = !slot && (state.weaponCasts?.bloodSharp || state.weaponCasts?.xiphosTurn === turn);
  const companion = slot ? undefined : state.weaponCasts?.companion;
  const yashiori = slot ? 0 : state.weaponCasts?.yashiori ?? 0;
  const powerChip = 10 * chipCount(companion, "power");
  const attackChip = 5 * chipCount(companion, "attack");
  if (!yashiori && !powerChip && !attackChip && !rows.length && (slot || (state.weaponCasts?.infamy ?? 0) < 2) && !toughness && burst === undefined && !skills?.endless && !wool && !circles && !arrow && !hurl && !crown && !execution && !sharp) return effects;
  const value = (frame: Frame) => rows.find(b => b.frame === frame)?.amount ?? 0;
  const outperform = value("outperform") || value("outperformPower");
  // The caller may already have resolved a frame for this action. Never apply it twice.
  const heir = value("trueHeir") || value("successor");
  const backing = value("backing") || value("backingLead");
  const defense = value("forgedDefense") + value("voltageDefense") + value("masquerade") + value("extinction") + value("kengoChain") + value("festival") + toughness * 10 + (heir ? 50 : 0) + (value("bout") ? 500 : 0) + value("gloryVow") + (value("arcane") ? 100 : 0) + (circles?.[1] ? 100 : 0) + value("pledge") * 20 + (value("regiment") ? 1000 : 0) + value("leaf") + value("asceticDefense") + (value("diligence") ? 150 : 0) + value("executionDefense") + (value("primaryCare") ? 100 : 0) + value("guardian") + value("tremor") + value("morale") + (value("sumo") ? 150 : 0) + (value("sombreroParty") ? 50 : 0) + (value("stance") ? 80 : 0) + value("pneuma") + value("singleDefense") + value("dualDefense") + value("stackedDefense") + value("doctorDefense") + value("syringeDefense") + value("pileDefense") + (wool ? 50 : 0);
  const fever = feverTurns(state,slot,turn);
  const attack = value("syringePower") + (fever ? 5 + fever * 5 : 0) + attackChip + value("mechanicPower") + value("kengoChain") + (burst === undefined ? 0 : 50 + 10 * burst) + (trainingBlind || value("selfBlind") ? value("tigerEye") : 0) + (value("harmonyAttack") ? 50 : 0) + value("gloryVow") + value("pledge") * 10 + value("zeal") + value("pillAttack") + value("upliftAttack") + (value("colmillos") ? 20 : 0) + value("morale") + (value("sombreroParty") ? 30 : 0) + (value("stance") && value("stance") < 3 ? 30 : 0) + value("pneuma") + value("forgedAttack") + value("singleAttack") + value("dualAttack") + value("meditationAttack") + value("pileAttack") + value("breakAttack") + value("unyo");
  return {
    ...effects,
    ...(burst !== undefined ? { jobDefenseIgnorePercent: 10 + burst * 5 } : {}),
    ...(skills?.endless ? { jobAllAmpPercent: 20 } : {}),
    ...(value("bout") ? { sumoBout: true } : {}),
    // Anila's support checks the recipient's own debuffs (1077).
    ...(value("defensePenalty") > 0 || value("attackPenalty") > 0 ? { allyDebuffed: true } : {}),
    ...(rows.some(b => b.frame === "stanceEnd") ? { stancePenalty: true } : {}),
    ...(value("attackPenalty") ? { quirkPenalty: Math.max(effects?.quirkPenalty ?? 0, value("attackPenalty")) } : {}),
    normalBuffPercent: Math.max(effects?.normalBuffPercent ?? 0, attack),
    ...(value("mitrahFire") || value("swordElement") || value("jomsElement") || value("waltzLevel") || value("velocity") || value("kagura") === 20 || value("conclusion") || value("doble") ? { elementAttackPercent: Math.max(effects?.elementAttackPercent ?? 0, value("kagura") === 20 ? 20 : 0, value("conclusion"), value("doble") ? 20 : 0, value("swordElement"), value("jomsElement"), value("velocity")) + value("waltzLevel") * 10 + value("mitrahFire") } : {}),
    ...(value("mitrahDamage") ? { enemySupplementalDamage: (effects?.enemySupplementalDamage ?? 0) + value("mitrahDamage") * 10000 } : {}),
    ...(backing || arrow === "重撃" ? { criticalSupplementalDamage: 50000 } : {}),
    ...(value("sneakSharp") ? { jobAssassinPercent: 100 as const } : {}),
    ...(value("sumoSharp") && (effects?.attackActionNumber ?? 1) === 1 ? { jobAssassinPercent: 100 as const } : {}),
    ...(value("sumoSight") ? { piercingSight: true, criticalDamageBonusPercent: (effects?.criticalDamageBonusPercent ?? 0) + 20 } : {}),
    ...(value("warriors") || value("songSharp") || value("feastSharp") ? { jobAssassinPercent: 50 as const } : {}),
    ...(value("danceSharp") && !value("sneakSharp") ? { jobAssassinPercent: 30 as const } : {}),
    ...(value("daggerOD") && effects?.enemyInOverdrive && (effects.attackActionNumber ?? 1) === 1 ? { jobAssassinPercent: 280 as const } : {}),
    ...(value("martial") ? { normalAttackSupplementalDamage: Math.max(30000, effects?.normalAttackSupplementalDamage ?? 0) } : {}),
    ...(value("chivalry") || value("cavalryTA") ? { normalAttackSupplementalDamage: Math.max(50000, effects?.normalAttackSupplementalDamage ?? 0) } : {}),
    ...((sharp || value("cavalrySharp")) && (effects?.attackActionNumber ?? 1) === 1 ? { fallingMist: true } : {}),
    ...(crown ? { jobSupplementalDamage: crown * 30000 } : {}),
    ...(value("sentinel") ? { jobAbilityEchoPercent: 20 as const } : {}),
    ...(value("xenoglossia") ? { jobSupplementalDamage: 100000, jobAbilityEchoPercent: 20 as const }
      : circles?.[5] ? { jobSupplementalDamage: 50000 } : value("chaseBlade") ? { jobSupplementalDamage: 20000 } : {}),
    uniqueBuffPercent: Math.max(effects?.uniqueBuffPercent ?? 0, ([0,10,30,60,100][value("hype")] ?? 0) + value("hypePlus") + value("wasserAttack") + value("leaf") + value("voltageAttack") + value("tremor") + value("festival") + toughness * 10 + value("phalanx") + value("healAllAttack") + value("trine") + value("einherjar")),
    stackedBuffPercent: Math.max(effects?.stackedBuffPercent ?? 0, value("stackedAttack") + value("doctorAttack") + value("syringeAttack") + value("masquerade")),
    perpetuityBuffPercent: Math.max(effects?.perpetuityBuffPercent ?? 0, yashiori * 10 + (value("extinction") ? 30 : 0) + execution * 2 + (!slot && (state.weaponCasts?.infamy ?? 0) >= 2 ? 30 : 0) + (heir ? 20 : 0) + (value("bout") ? 50 : value("champ") ? 30 : 0) + (value("arcane") ? 30 : 0) + value("martial") + (circles?.[0] ? 30 : 0) + (value("parfait") ? ((effects?.enemyBountyLevel ?? 0) + surplus) * 5 : 0) + (wool ? 50 : 0) + (value("stance") === 3 ? 30 : 0)),
    defenseBuffPercent: Math.max(effects?.defenseBuffPercent ?? 0, defense),
    defensePenaltyPercent: Math.max(effects?.defensePenaltyPercent ?? 0, (rows.some(b => b.frame === "stanceEnd") ? 50 : 0) + (arrow === "病魔" ? 30 : 0) + value("defensePenalty") + value("trineDown") + value("syringeDown") + (value("zeal") ? 20 : 0)),
    damageCapPercent: Math.max(effects?.damageCapPercent ?? 0, value("guitarronCap") + toughness * 2 + (burst === undefined ? 0 : (burst + 1) * 10) + execution * 2 + (value("harmonyCap") ? 10 : 0) + value("jomsCap") + (value("lapinBack") ? 10 : 0) + (value("gloryVow") ? 10 : 0) + value("waltzLevel") * 2 + value("ties") * 5 + (circles?.[4] ? 20 : 0) + (value("release") || value("circleLight") ? 15 : 0) + value("hopliteCap") + (value("underCommand") ? 15 : 0) + (value("parfait") ? ((effects?.enemyBountyLevel ?? 0) + surplus) * 2 : 0) + value("woodpile") * 2 + value("tempest") + value("primaryCare") + value("barrageCap") + value("cap") + value("thunderCap") + (value("stance") === 3 ? 10 : 0)),
    ...(value("cometaTriad") || value("sumoAmp") || backing || value("boutAmp") || value("circleLight") || value("highChaser") || value("release") || value("pledge") === 5 || value("hopliteAmp") || value("unbound") || value("greenMelody") || value("fortitude") || value("tempest") || value("axeAmp") || value("norden") || value("burstAmp") || value("sombreroParty") ? { jobNormalAmpPercent: Math.max(effects?.jobNormalAmpPercent ?? 0, (backing ? 10 : 0) + value("cometaTriad") + value("sumoAmp") + value("boutAmp") + value("circleLight") + value("highChaser") + value("release") + (value("pledge") === 5 ? 30 : 0) + value("hopliteAmp") + value("unbound") + value("greenMelody") + value("fortitude") + value("tempest") + value("axeAmp") + value("burstAmp") + value("norden") + (value("sombreroParty") ? 10 : 0)) } : {}),
    ...(firstEcho || value("passion") || value("boutEcho") || value("harmonyEcho") || value("defiance") || value("returning") || value("catnipEcho") || value("doble") || value("catEcho") || value("partyEcho") || value("johnEcho") ? {
      abilityNormalPursuitPercent: Math.max(effects?.abilityNormalPursuitPercent ?? 0, firstEcho, value("passion"), value("boutEcho"), value("harmonyEcho") ? 30 : 0, value("defiance"), value("returning"), value("catnipEcho"), value("doble"), value("catEcho"), value("partyEcho"), value("johnEcho")),
    } : {}),
    ...(value("soulDrum") || value("barrageBurst") || value("kengoOver") || value("cometaTrance") || value("heroes") || value("tag") || outperform || value("ties") || circles?.[2] || value("apocryphaBase") || value("limitBurst") || value("limitCap") || value("drum") || value("unyo") || value("swordBurst") ? {
      jobChargePercent: value("soulDrum") + value("barrageBurst") + value("kengoOver") + (value("cometaTrance") ? 150 : 0) + (value("heroes") ? 50 : 0) + value("tag") + outperform + value("ties") * 15 + Math.max(circles?.[2] ? 50 : 0, value("apocryphaBase"), value("limitBurst"), value("drum"), value("swordBurst")) + value("unyo"),
      ...(value("cometaTrance") ? { jobSpecialChargeCapPercent: 30 } : {}),
      jobChargeCapPercent: value("barrageBurst") + value("kengoOver") / 3 + (value("cometaTrance") ? 90 : 0) + (value("heroes") ? 30 : 0) + value("tag") / 2 + (outperform ? 10 : 0) + value("ties") * 10 + Math.max(circles?.[2] ? 30 : 0, value("limitCap"), value("drum") / 2, value("swordBurst") / 5),
    } : {}),
    ...(value("harmonySupp") ? { jobSupplementalDamage: 50000 } : {}),
    ...(surplus ? { jobAbilitySupplemental: surplus * 10000 } : hurl ? { jobAbilitySupplemental: hurl * 10000 } : value("talisman") ? { jobAbilitySupplemental: 100000 } : value("fervor") ? { jobAbilitySupplemental: 50000 } : rows.some(b => b.frame === "wizardSupplemental") ? { jobAbilitySupplemental: 30000 } : {}),
    ...(value("cometaTrance") || value("luxSkill") || hurl || value("demonicCap") || value("swordWind") || value("thunderAbilityCap") || value("wizardPower") ? { jobAbilityCapPercent: (value("cometaTrance") ? 20 : 0) + (value("luxSkill") ? 10 : 0) + hurl * 6 + value("demonicCap") + value("swordWind") + value("thunderAbilityCap") + (value("wizardPower") ? 30 : 0) } : {}),
    ...(value("cometaTrance") || value("luxSkill") || hurl || powerChip || value("forgedDamage") || value("wizardPower") || value("abilityDamage") || value("resonance") || value("thunderDamage") ? {
      abilityBuffPercent: Math.max(effects?.abilityBuffPercent ?? 0, powerChip + value("forgedDamage") + value("cometaTrance") + value("luxSkill") + hurl * 10 + value("wizardPower") + value("abilityDamage") + value("resonance") + value("thunderDamage")),
    } : {}),
  };
}
