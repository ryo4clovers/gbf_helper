---
id: "light-ssr-seraphic-weapon"
name_jp: "永遠の知識求る竪琴"
name_en: "Harp of the Teachers"
weapon_id: "1040809600"
element: 光
rarity: SSR
weapon_type: "楽器"
series: "セラフィックウェポン"
obtain: "ショップ(トレジャー交換で作成・上限解放)"
status: 下書き
last_updated: 2026-12-26
source: "実機の武器詳細レスポンス(ユーザー提供、2026-09-08。Lv150・4凸・+0 の個体)。英語名は gbf.wiki『Seraphic Weapons』(2026-09-08 参照、刷新前の名称の可能性)。数値は未検証。"
---

# 永遠の知識求る竪琴(Harp of the Teachers)
![永遠の知識求る竪琴](../../_image/weapon/1040809600_low.jpg)

## 概要

光属性のセラフィックウェポン。編成に1本のみ装備でき、有利属性(光→闇)の敵に対する光パーティの与ダメージを底上げする特殊枠。グリッド火力より「与ダメージ上昇」と奥義の光属性攻撃UP/不利属性ダメージ軽減が目的で、有利古戦場・高難易度で1枠採用される。火版は [fire-ssr-seraphic-weapon.md](../fire/fire-ssr-seraphic-weapon.md)。

## 基本情報

| 項目 | 内容 |
| --- | --- |
| レアリティ | SSR |
| 属性 | 光 |
| 武器種 | 楽器 |
| シリーズ | セラフィックウェポン(`series_id` = 1) |
| 入手方法 | ショップ(トレジャー交換) |
| 最大レベル | 150 |
| スキルレベル上限 | 15 |
| 上限解放段階 | 4凸(`max_evolution_level` = 4) |
| 編成本数制限 | 編成に1本まで(`limit` は空だが本数制限あり) |

## ステータス

| 段階 | Lv | HP | ATK | 備考 |
| --- | --- | --- | --- | --- |
| 初期 | 1 | 要検証 | 要検証 | |
| 最終上限解放・最大 | 150 | 270 | 2660 | 実機実測(`param.hp`/`param.attack`、+0、evolution 4) |
| 超越 | — | — | — | 非対応(`can_release_transcendence` = false) |

## 武器スキル

### スキル1: 双子天司の導きIII

- skill_id: `1252`
- 解放レベル: 武器Lv1
- 選択式: いいえ(固定)
- 系統/カテゴリ: セラフィック(有利属性の敵に対する与ダメージ上昇)。image `skill_seraphic_5_3`
- 枠(frame): 天司武器・トリア・神撃の有利属性与ダメージUPは、発動条件を満たす武器効果の最大値のみ適用。
- 効果(実機 comment): 光属性のキャラが闇属性の敵に対して与ダメージUP
- 4凸の第1スキルはSLvにかかわらず23%。加護対象外。破壊属性攻撃でも下記の属性条件が必要。
- 発動条件: 光属性キャラ かつ 敵が闇属性のとき
- image: `skill_seraphic_5_3`
- 出典: 武器詳細の効果文と [Blessing](https://gbf.wiki/Weapon_Skills#Blessing)・[Godstrike](https://gbf.wiki/Weapon_Skills#Godstrike)・[Destruction Damage](https://gbf.wiki/Destruction_Damage)（2026-12-26参照。倍率・重複は二次情報）。
- ステータス: 未検証

### スキル2: 光の神威

- skill_id: `378`
- 解放レベル: 武器Lv1
- 選択式: いいえ(固定)
- 系統/カテゴリ: 神威(EX攻刃 + 最大HP UP、小)。image `skill_god_5`
- 枠(frame): EX攻刃枠(攻撃力) + HP。通常攻刃・方陣攻刃とは別枠(要検証)
- 効果(実機 comment): 光属性キャラの攻撃力と最大HPが上昇(小)
- スキルレベル別の数値: 「(小)」表記。具体値は**要検証**
- 発動条件: 常時(光属性キャラ)
- image: `skill_god_5`
- 出典: 実機レスポンス
- ステータス: 未検証

<!-- skill3 / skill4 は null。この武器のスキルは2つ。 -->

## 奥義(チャージアタック)

- 名称: エターナルグレイス
- 効果(実機 comment): 光属性ダメージ(特大)/味方全体の光属性攻撃UP/闇属性ダメージ軽減
- 数値/スケーリング: 奥義倍率、光属性攻撃UP・闇属性ダメージ軽減の % とターン数は**要検証**
- 出典: 実機レスポンス
- ステータス: 未検証

## 上限解放・強化要素

- 上限解放: 4凸(トレジャー交換)。段階ごとの解放内容は要検証。
- スキルレベル: 上限15。
- **装備制限**: セラフィックウェポンは編成に1本まで([team-building-basics.md](../../mechanics/team-building-basics.md))。
- 覚醒 / 超越 / オーディアント: 非対応。`augment_skill` は空。
- `master.archaic` = "1"(刷新後形態のマーカー)。

## 編成での役割

- 使用グリッド: 編成に1本のみの特殊枠。オメガ/神石どちらの編成でも1枠を使う。
- メイン装備時の恩恵: 基本的にメイン装備しない。
- 使い分け: 有利属性の敵と戦うコンテンツで採用。不利・等倍ではスキル1が発動せず非採用。

## 関連トピック

- [damage-calculation.md](../../mechanics/damage-calculation.md)
- [damage-cap-modifiers.md](../../mechanics/damage-cap-modifiers.md)
- [team-building-basics.md](../../mechanics/team-building-basics.md)

## 未確認・要検証事項

- 刷新後の正式英語名(gbf.wiki が旧版名のままか要確認。武器種も旧版と異なる可能性: 弓↔リング、斧↔サイズ)。
- Lv1・上限解放途中のステータス。
- スキル1の23%と同枠の最大値採用の実測、スキル2の攻撃力/最大HP UP%。
- 奥義『エターナルグレイス』の倍率・各効果の値とターン数。
- スキルの正確な枠(frame)。
