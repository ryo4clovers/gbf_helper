# 未接続だった武器スキル7件の計算内容

2026-12-27 更新。[当初の467件](unconnected-skills-467.csv)は登録分接続446件、一部接続21件、未接続0件。[直近56件の調査](weapon-skill-events.md)は戦闘イベント対応後で41件が登録分接続、15件が一部接続。[全769件の棚卸し](README.md)とは母数が異なる。

最後の3系統7件（参照元8本）は[実測値・選択式の一部接続](../../specifications/calculator-current-spec.md#未接続7件の再調査2026-12-27)へ移した。[未接続](unconnected-skills.csv)・[条件流用候補](reuse-candidates.csv)ともに0件。以下は接続時に必要だった処理。

| 主系統 | ID | 必要な処理 |
| --- | --- | --- |
| 反撃・敵対心 | 538 | 対象抽選と被ターゲット時のDA累積 |
| ゲージ・敵状態 | 321・826・859・2882 | モードゲージ、トレハンLvに応じたDA・攻撃 |
| ジョブ・選択式 | 1275・2654 | 選択後IDの照合 |

## 数え方

[計算項目](calculation-targets.csv)は現行の未接続分のみを集計する。今回は攻撃とDAの既存枠を使い、敵対心・累積・モード減少・選択式の判定を追加した。

効果量を決める入力や、計算結果を適用する段階・対象が異なる場合に分けた。属性、大小、SLv、係数だけの違いは原則同じ式で扱う。装備位置や残りターン等のオン・オフ条件、行動を起こす処理は別に記録した。

## これまでに接続した系列

今回の56件の調査前には、[467件](unconnected-skills-467.csv)から389件が登録分接続、22件（808・825・833・913・1064・1127・1362・1409と見切・括目・不可侵14件）が一部接続へ移った。登録分接続の内訳は秘奥・必殺・イクシード36件、アーツ6件、固有系9件、`2210`、連撃・技巧・アビ関連10件、上限関連16件、先制の刃・壁11件、[経過ターン16件、堅守21件、方陣背水5件、騎解方陣・攻刃III（101）、基礎攻撃系29件、方陣守護6件、聖騎士の誇り（534）、武器Lv条件付き14件、扇子の加護ブースト（2028）、光通常と方陣5属性のブースト6件、極破3件、インフォース6件、ボルテージ・レイジ5件、方陣渾身II 3件、ストライク4件、治癒・冥護20件、三手2件、六竜の背水・渾身2件、通常神醒・方陣神醒III 10件、破壊の神刃II・III 5件、靂天の極致（616）、魔女の結界・光の庇護2件、終炎禁呪・衝刃III（2807）、天司武器の祝福III系6件、闘争の神撃II 3件、再生の神守II・III 5件、属性ダメージ軽減5件、皇帝と審判の覚醒（1835）、呪印2件（494・1947）、与ダメージ・追撃・連撃関連53件、追撃・分割12件、先制バリア4件、奥義・CB・ゲージ13件、共通・通常・複合上限12件、HP連動2件（727・1530）、与ダメージ倍率・加算8件、連撃・技巧系6件、天来・赤熱・ヴァリュアブル・極技4件](../../specifications/calculator-current-spec.md)。関連資料は[奥義・アビリティ関連51件の効果量とSLv表](charge-ability-levels.md)を参照。

[呪印2件（494・1947）](../../specifications/calculator-current-spec.md#呪印2件49419472026-12-26)は皇帝と審判の覚醒のターン終了処理に接続。未接続分の計算項目から自傷を除外した。

1. **堅守**。[現行仕様](../../specifications/calculator-current-spec.md)で通常17件・方陣4件を[被ダメージ予測](../../../packages/calculator/damage/common/incomingDamageCalculator.ts)へ接続。
2. **経過補正**。[現行仕様](../../specifications/calculator-current-spec.md)で増分・加護・個別上限の処理を共通化。進境（小）は水と土のSLv1・10・15に対応。水の上限7%はSLv1・15の戦闘記録から推定。土の増分・上限と水のSLv10の上限は推定適用。
3. **与ダメージ加算**。技錬・極意等は[現行仕様](../../specifications/calculator-current-spec.md)を参照。誓約と裂天は打順と攻撃行動の回数を区別した。残る加算は累積、状態、加護量の条件を個別に確認する。
4. **本数・加護**。[武器効果解決](../../../packages/calculator/weapon/weaponEffectResolver.ts)に本数倍率、対象スキル名、加護範囲の判定がある。280%条件は通常・方陣・禁呪を別々に判定する現行設計を利用できる。武器種指定と自武器種が異なる場合、発動スキル種類数などの追加条件を確認する。
5. **奥義・アビ**。[既存の集計](../../../packages/calculator/weapon/otherWeaponSkillCalculator.ts)と[ダメージ処理](../../../packages/calculator/damage/ability/automaticAbilityDamage.ts)で倍率・上限・固定加算は異なる段階に入る。[CB](../../../packages/calculator/damage/common/chainBurst.ts)は奥義本体の合計と専用補正から計算。未対応の奥義本体は除外する。

## 未確認・要検証事項

実測で確認したい条件は[募集一覧](../../../apps/web/progress/measurementRequests.ts)に掲載した。既存の[固有系テスト](../../../tests/unit/calculator/weapon/uniqueDamageSkills.test.ts)と[条件別テスト](../../../tests/unit/calculator/weapon/weaponEvents.test.mjs)を参考に、武器Lv未指定・直前・到達、メインとサブ、主人公と他キャラ、同値・強弱逆順・異属性併用を検証する。抽出外の組合せにも重複制限が残る可能性がある。

## 再集計

リポジトリ直下で `node --import tsx scripts/research/weapon-skill-families.mjs` を実行する。[流用判定](../../../scripts/research/weapon-skill-reuse.mjs)は外部通信不要。旧467件CSVは再生成しない。[分類表と集計処理](../../../scripts/research/weapon-skill-families.mjs)は現行の未接続ID集合と分類の一致を検査し、重複・漏れ・未知の計算項目があれば停止する。接続状況や効果文を更新した場合は再分類し、本文の集計値も見直す。
