# 既存の計算処理を流用できる57件の接続状況

2026-12-27、基点 `25b1e8a5` に[武器スキル56件の調査](weapon-skill-events.md)と最後の7件の接続を含めて再集計。[未接続](unconnected-skills.csv)と[条件・重複候補](reuse-candidates.csv)はともに0件。

当初の57件から[ボルテージ・レイジ5件](../../specifications/calculator-current-spec.md#ボルテージレイジ5件2026-12-26)、[方陣渾身II 3件](../../specifications/calculator-current-spec.md#方陣渾身ii-3件2026-12-26)、[ストライク4件](../../specifications/calculator-current-spec.md#ストライク4件2026-12-26)、[治癒・冥護20件](../../specifications/calculator-current-spec.md#治癒冥護20件2026-12-26)、[三手2件](../../specifications/calculator-current-spec.md#三手2件2026-12-26)、[六竜の背水・渾身2件](../../specifications/calculator-current-spec.md#六竜の背水渾身2件2026-12-26)、[通常神醒・方陣神醒III 10件](../../specifications/calculator-current-spec.md#通常神醒方陣神醒iii-10件2026-12-26)、[破壊の神刃II・III 5件](../../specifications/calculator-current-spec.md#破壊の神刃iiiii-5件2026-12-26)、[靂天の極致（616）](../../specifications/calculator-current-spec.md#靂天の極致6162026-12-26)、[魔女の結界・光の庇護2件](../../specifications/calculator-current-spec.md#魔女の結界光の庇護2件2026-12-26)、[終炎禁呪・衝刃III（2807）](../../specifications/calculator-current-spec.md#終炎禁呪衝刃iii28072026-12-26)の計55件を接続した。残る2件は実測値を指定できる一部接続へ移した。

## 実測値限定の2件

| skill_id | 比較結果 |
| --- | --- |
| 808・825 | [既存調査](../../specifications/calculator-current-spec.md)に実測値の入力経路を追加。Lv120・メイン・主人公限定。808はDA、825はDA・TAの数値が不明。0%や三手表で埋めない |

## 未確認・要検証事項

- 創樹方陣・三手III（1225）は既存辞書でTAのみを検出した。当初の57件には含めない。実機のDA表示との照合は未実施。
- 公開資料で全SLv、全解放条件、同名複数時の適用順を網羅していない。数値例は既存関数による試算または公開値。接続時は同名複数・異属性・加護なし／片面／両面・上限直前／一致／超過を比較する。

## 再集計

[集計手順](weapon-skill-families.md#再集計)のコマンドで [reuse-series.csv](reuse-series.csv) も更新する。[集計スクリプト](../../../scripts/research/weapon-skill-reuse.mjs)で未分類の新規候補を検出する。CSVは現行の「流用候補のみ」に追随する。本文の件数は調査時点の値。
