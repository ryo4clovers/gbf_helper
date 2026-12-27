---
id: "fire-ssr-seraphic-weapon"
name_jp: "赤き熾炎の剣"
name_en: "Sword of Michael"
weapon_id: "1040017200"
element: "火"
rarity: SSR
weapon_type: "剣"
series: "セラフィックウェポン"
obtain: "ショップ(トレジャー交換で作成・上限解放)"
status: 下書き
last_updated: 2026-12-26
source: "実機の武器詳細レスポンス(ユーザー提供、2026-09-07)。英語名・スキル倍率は gbf.wiki『Sword of Michael (SSR)』『Seraphic Weapons』(2026-09-07 参照)で補完、ただし刷新後の数値は未確定。"
---

# 赤き熾炎の剣(Sword of Michael)
![赤き熾炎の剣](../../_image/weapon/1040017200_low.jpg)

## 概要

火属性のセラフィックウェポン。セラフィックウェポンは編成に1本のみ装備でき(どの属性グリッドにも入るがスキルは一致属性のみ有効)、有利属性の敵に対する火パーティの与ダメージを底上げする特殊枠の武器。グリッド火力そのものよりも「与ダメージ上昇」と奥義の火属性攻撃UP/不利属性ダメージ軽減を目的に、有利古戦場・高難易度で1枠採用される。

## 基本情報

| 項目 | 内容 |
| --- | --- |
| レアリティ | SSR |
| 属性 | 火 |
| 武器種 | 剣 |
| シリーズ | セラフィックウェポン |
| 入手方法 | ショップ(トレジャー交換で作成・上限解放) |
| 最大レベル | 150 |
| スキルレベル上限 | 15 |
| 上限解放段階 | 4凸(`max_evolution_level` = 4) |

## ステータス

<!-- 実機インスタンス(Lv150 / スキルLv15 / 4凸 / +0)の実測値: ATK 2980 / HP 250。
     Lv1 および途中段階は要検証。 -->

| 段階 | Lv | HP | ATK | 備考 |
| --- | --- | --- | --- | --- |
| 初期 | 1 | 要検証 | 要検証 | |
| 最終上限解放・最大 | 150 | 250 | 2980 | 実機実測(`param.hp` / `param.attack`、+0) |
| 超越 | — | — | — | 非対応(`can_release_transcendence` = false) |

## 武器スキル

### スキル1: ミカエルの祝福III

- skill_id: `1248`
- 系統/カテゴリ: セラフィック(有利属性の敵に対する与ダメージ上昇)
- 枠(frame): 天司武器・トリア・神撃の有利属性与ダメージUPは、発動条件を満たす武器効果の最大値のみ適用。
- 効果: 火属性のキャラが風属性の敵に対して与ダメージUP(実機 comment のまま)
- 4凸の第1スキルはSLvにかかわらず23%。加護対象外。破壊属性攻撃でも下記の属性条件が必要。
- 発動条件: 火属性キャラ かつ 敵が風属性のとき
- 出典: 武器詳細の効果文と [Blessing](https://gbf.wiki/Weapon_Skills#Blessing)・[Godstrike](https://gbf.wiki/Weapon_Skills#Godstrike)・[Destruction Damage](https://gbf.wiki/Destruction_Damage)（2026-12-26参照。倍率・重複は二次情報）。
- ステータス: 未検証

### スキル2: 火の神威

- skill_id: `375`
- 系統/カテゴリ: 神威(EX枠の攻撃力UP + 最大HP UP)
- 枠(frame): EX攻刃枠(攻撃力) + HP。EX枠は通常攻刃・方陣攻刃とは別枠で乗算(要検証)
- 効果: 火属性キャラの攻撃力と最大HPが上昇(小)
- スキルレベル別の数値: 「(小)」表記。具体値(Lv1 / Lv15)は**要検証**
- 発動条件: 常時(火属性キャラ)
- 出典: 実機レスポンス
- ステータス: 未検証

<!-- skill3 / skill4 は null(`skill_id` なし)。この武器のスキルは2つ。 -->

## 奥義(チャージアタック)

- 名称: アルハンゲリスク
- 効果: 火属性ダメージ(特大)/味方全体の火属性攻撃UP/風属性ダメージ軽減(実機 comment のまま)
- 数値/スケーリング: 奥義倍率、火属性攻撃UP・風属性ダメージ軽減の % とターン数は**要検証**(旧奥義『Iudicium Wildfire』は「全体に火属性攻撃UP 10% / 3.5ターン」だったが、刷新後は名称・効果とも変更)
- 出典: 実機レスポンス
- ステータス: 未検証

## 上限解放・強化要素

- 上限解放: 4凸まで(トレジャー交換)。段階ごとの解放内容(スキル強化・奥義変化・Lv上限)は要検証。
- スキルレベル: 上限15(`max_weapon_skill_level`)。
- **装備制限**: セラフィックウェポンは編成に1本まで(`limit` は空だが本数制限あり。[team-building-basics.md](../../mechanics/team-building-basics.md))。
- 覚醒: 非対応(`param.arousal.is_arousal_weapon` = false)。
- 超越: 非対応(`can_release_transcendence` = false)。
- オーディアント/AUG: `augment_skill` は空。

## 編成での役割

- 使用グリッド: **セラフィックウェポンは編成に1本のみ**装備可能な特殊枠([team-building-basics.md](../../mechanics/team-building-basics.md))。オメガ/神石どちらの編成でも同様に1枠を使う。
- メイン装備時の恩恵: 特筆事項なし(セラフィックはメイン装備しないのが基本)。
- 使い分け: 有利属性の敵と戦うコンテンツ(有利古戦場・一部高難易度)で採用。不利・等倍の敵にはスキル1が発動しないため非採用が基本。

## 関連トピック

- [damage-calculation.md](../../mechanics/damage-calculation.md)
- [damage-cap-modifiers.md](../../mechanics/damage-cap-modifiers.md)
- [team-building-basics.md](../../mechanics/team-building-basics.md)

## 未確認・要検証事項

- 英語名: 刷新後の正式英語名(gbf.wiki の該当ページが旧版『Sword of Michael』のままか要確認)。
- Lv1 ステータス、上限解放途中段階のステータス。
- スキル1の23%と同枠の最大値採用の実測。
- スキル2『火の神威』の攻撃力UP%・最大HP UP% の具体値。
- 奥義『アルハンゲリスク』の倍率、火属性攻撃UP・風属性ダメージ軽減の数値とターン数。
- `master.archaic` = "1" / `bonus_level` = "30" / `is_over_bonus_level` = true の意味(+上限や刷新フラグの可能性)。
- スキルの正確な「枠(frame)」(与ダメージ上昇枠・EX枠の乗算位置)。
