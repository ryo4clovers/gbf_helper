# 計算機の現行仕様・実装状況

2026-10-20に `CONTRIBUTING.md` から分離しました。移動元の内容は基点コミット `24df94e` の記載です。
この移動は再実測や機能追加ではなく、記載された確認範囲・暫定値・警告・保留をそのまま引き継ぎます。
数値や対応件数は記載時点の実装状況であり、恒久ルールや将来の実装許可ではありません。
恒久ルールは [AGENTS.md](../../AGENTS.md) と [CONTRIBUTING.md](../../CONTRIBUTING.md)、
出典と観測履歴は [収集メモ](../history/data-collection-notes.md)、未採用案は [将来案](../ideas/future-ideas.md) を参照します。

## 計算機のマスターキャッシュ（2026-12-27）

[共通の読み込み処理](../../packages/calculator/catalog/masterCache.ts)で、プロセス内の各ローダーが直近1組の検証済み構造を再利用する。対象は武器・スキルと効果量表、覚醒3種、召喚石と加護、ジョブ記事と自由アビリティ候補、初期装備、キャラクター記事と画像対応表。記事の検証状態は変更しない。編成・所持情報・計算結果は保存しない。

- 各呼び出し時に対象ファイルのパス・デバイス・ファイル番号・サイズ・更新時刻・状態変更時刻を比較する。ジョブとキャラクターは対象Markdownを再列挙し、追加・移動・削除も検出する。変更を検出したグループを次の参照で再構築する。常駐監視や定期実行はない。全メタデータが同一の書き換えは検出できない。
- 必須ファイルの欠落や不正な内容はエラーとして返し、次回に再試行する。共有レコードは再帰的に凍結し、検索用Mapと戦闘で変更するサポート加護は呼び出しごとに分離する。[回帰テスト](../../tests/unit/calculator/catalog/masterCache.test.ts)参照。
- サーバーの次の参照から反映する。すでにブラウザに取得済みの一覧は画面の再読み込みで更新する。

### 初期表示の処理時間

Windows・Node.js v26.15.1、同一作業ディレクトリで基点 `d56ab94e` と変更後をそれぞれビルド。[計算機の結合テスト](../../tests/integration/web/calculatorReact.test.mjs)と同様に空の保存状態から初期化し、既定編成で発生したカタログ5件と予測計算3件を使用。初回は各1回、再利用時は同一プロセスで予備実行後に各9回。通信・画像・実ブラウザの描画は含まない。応答JSONは8件とも変更前後で一致した。

| 測定対象 | 変更前 | 変更後 |
| --- | ---: | ---: |
| 初回の結果表示まで（JSDOM） | 695 ms | 412 ms |
| 再利用時のカタログ5件（中央値） | 137.94 ms | 35.35 ms |
| 再利用時の予測計算3件（中央値） | 310.32 ms | 17.90 ms |
| 再利用時のサーバー処理8件合計（中央値） | 452.23 ms | 53.53 ms |

再利用時は各ルートの処理とJSONシリアライズの合計を計測した。各行の中央値は個別に算出したため、内訳の和と合計には差がある。所要時間は環境依存であり、テストの合否条件には使わない。

## 未接続7件の再調査（2026-12-27）

[本家ID別の集計](../research/effect-inventory/README.md)は登録分接続748件、一部接続21件、未接続0件。今回の7件はすべて一部接続。2026-12-27に下記の二次資料と[各武器の効果文](../research/effect-inventory/weapon-skill-events.md)を照合した。追加実測なし。効果量と重複の扱いは下書き。

- 321 [熱狂の弾音](https://gbf.wiki/Way_Flyer)は全枠・前衛全体、826 [未完の錬金術](https://gbf.wiki/Mobius_Strip)はLv120以上メイン・主人公のみとして、同SLvの指定増分を加算。[OD中](https://gbf.wiki/Mode_Bar)の残量を無補正ダメージ換算で指定した場合だけ、CBを除く各ダメージごとに floor(ダメージ × (100 + 増分合計) / 100) を引く。下限0。HP・敵CTとは独立で、通常モードの増加抑制・ブレイク移行は扱わない。
- 538 [半獣の咆哮](https://gbf.wiki/Souval_Gauntlet)は[被ターゲット](https://kikumarogaming.com/granbluefantasy-souval-gauntlet/)を起点に、メイン主人公の回避・全吸収を含めて単体攻撃ごとに1回。次の5Tを再付与時に更新する仮定。同SLvの指定値でDAは min(回数 × 増分, 上限) を既存DA枠に加算。敵対心は基準100に1回分加算。入力がない項目は累積の記録のみ。
- 859 [トレジャートリック](https://gbf.wiki/Jolly_Starcracker)はLv120以上メイン主人公のDA、2882 [極金の輝き](https://gbf.wiki/Use_a_Gold_Brick)は風キャラの攻撃。敵の[トレハンLv](https://gbf.wiki/Bounty)1～10とSLvが両方一致した差分だけを使用。1本につき1条件を保存し、異なるLvへの補間なし。2882は指定した通常またはEX攻刃に本数分加算。別スキルの追撃は独立。
- 1275 [双剣の資質](https://gbf.wiki/Wasserspeier)はクリュサオルのメイン限定。[英勇](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/150388)はアビ倍率+0.5、上限+20%、敵最大HPの5%（最大5万、最大HP未設定なら上限）を各hitに加算。天聖は装備した[ディプティク](https://gbf.wiki/Chrysaor)を3T目から1T目へ前倒し。第2枠に同属性剣・刀が必要。ゲージ20消費、8T間隔、当ターン含む2Tの再攻撃と自属性追撃20%。再攻撃は既存の再行動回数と最大値を取る。魔獄はコンパニオンを含む主人公奥義ごとに5倍1hit、約63万型の減衰候補。
- 2654 闘争の輪廻は[風拳](https://gbf.wiki/Doombringer_Gauntlet)・[光弓](https://gbf.wiki/Doombringer_Bow)の[アンクレット](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/525968)を選択。破壊の標は先頭1本。武器属性の通常・方陣・禁呪のいずれか単独で加護280%以上、Lv150から主人公、Lv200から同属性全員。共通で有利与ダメージ+30%と有利属性被ダメージ軽減30%。神撃は通常上限+10%・特殊加算2万、神技はアビ上限+50%・特殊加算3万、神奥は奥義上限+50%・特殊加算30万。既存上限枠と合算し、特殊加算は別枠と仮定。武器奥義の追加効果は未反映。

### 未確認・要検証事項

[実測データ募集](../../apps/web/progress/measurementRequests.ts)にOD倍率・対象・重複、被ターゲット時の増分・上限・持続、トレハン別の係数・攻撃枠、装着後スキルID・追加効果を掲載。選択式2件は本家の空き枠IDを出所として残し、未指定では加算しない。手動選択は取込IDを上書きしない。[回帰テスト](../../tests/unit/battle/weaponBattleEvents.test.mjs)の「remaining seven」で使用する任意の入力例は実測値ではない。

## 一部接続18件の再調査（2026-12-27）

[本家ID別の集計](../research/effect-inventory/README.md)で登録分接続748件、一部接続14件、未接続7件。下記の資料は2026-12-27参照。追加実測なし。接続区分は計算経路を表し、推定枠と減衰は下書き。

### 追加した計算経路

- 1276 双剣の賦性。[クリュサオル](../../knowledge/jobs/class4/class4-chrysaor.md)・[ヴァッサーシュパイアー](https://gbf.wiki/Wasserspeier)を参照。火のメインと同属性で第2枠の剣・刀を対象に、ゲージ+30、奥義ダメージ+30%・上限+15%。ML30でも同じ合計値と仮定。通常攻撃・奥義保留では維持し、次の主人公奥義に1回適用して消費。再付与で重ねない。奥義倍率未登録時はエラー。今回はLv150以上の火の[ヴァッサーシュパイアー](https://kamigame.jp/グラブル/ゲーム知識/奥義倍率.html)と[ウシュムガル](https://gbf.wiki/Ushumgal)の奥義本体を追加。5凸5.5倍、4凸5倍、固定4000、特大標準表の候補。前者の4凸は同系列の倍率差からの推定。奥義追加ダメージ・累積強化・弱体は含まない。
- [1362](https://kikumarogaming.com/granbluefantasy-spirit-seeker/)・[1409](https://kikumarogaming.com/granbluefantasy-brand-of-binding-oath/) はLv120以上・SLv15のみ。斧／剣得意の各キャラに攻撃10%とTA5%。攻撃枠は得意武器条件を持つ1369の実測を参考に通常攻刃と仮定。加護なし、同種複数本は加算。枠・加護・重複・他SLvの実測待ち。
- 1788 焔の約定。[与ダメージ加算](https://gbf.wiki/Supplemental_Damage)の対象表に従い、先頭奥義属性の共通与ダメージ加算をCB減衰後に1回だけ加える。親奥義は実際の本体値を使用。通常の追撃・多段アビは独立hitごと、奥義本体は演出が多段でも1回。1本5万・合計10万は既存実測、敵最大HP1%とCB加算順は暫定。戦闘画面の使用可能な奥義と前衛には制限がある。

### 実測待ちの14件

- 37・497・579 は武器設定の `skillObservation` にスキルID・SLv・効果量を保存。37はLv100以下で回復タイプのみ、未入力時はSLv10の10%のみ採用。Lv101以降は変化先ID未照合。497・579は戦闘設定の発動率（0を含む）を優先し、未入力なら同一ID・SLvの実測値で抽選。両方空欄なら抽選なし。[暁の結界](https://gbf.wiki/Scarlet_Crest_Axe)と[血啜りの一閃](https://gbf.wiki/Mistilteinn)の固有確率は未確認。
- 808・825・833・1064・1127・[913](https://gbf.wiki/Tanzanite_Blade) は武器設定でDA・TA差分または現在HP率での奥義ダメージ差分を登録。武器ごとに1件。SLvと対象条件が一致するときのみ反映し補間しない。暗闇・魅了・フレアは戦闘条件で指定。913は4凸Lv120以上で奥義本体にも反映。
- [1755](https://gbf.wiki/Jitte) は極光の刻印5でターン末全体攻撃、[2949](https://gbf.wiki/Morning_Glory_Fan) は無被害のターン末に2hit。戦闘の検証条件で `jitteMultiplierPercent` または `fanMultiplierPercent` と `fanCapPerHit` を指定。倍率は1倍を100とする。約63万型の4ラインを1755はそのまま、2949は1hit上限に比例換算。未指定時は未計算表示とゲージ・ディスペルのみ。
- [2590](https://gbf.wiki/Lux_in_Tenebris) の耐性DOWN・命中率DOWNと [3017](https://gbf.wiki/Futsunomitama) の累積耐性DOWNは `debuffSettings` の `havenResistance`・`havenAccuracy`・`stackResistance` で個別設定。未指定時は共通値、さらに未指定なら100%を仮定。感電の判定とは独立。
- [3015](https://gbf.wiki/Futsunomitama) は布都御魂Lv220以上で[短剣ジョブ](../../knowledge/jobs)25件の1アビから発動。マナダイバー以外の24件は各記事の基本使用間隔と武器連動のみ。秘器・個別の発動制限やアビ本体は未反映。4hitと感電判定後、光キャラのアビに3T、1hitあたり3万と最終値10%切り捨ての冴手。再付与は期限更新。敵HP依存・他の冴手との重複は未確認。短剣25ジョブで追加発動と感電+2をローカル確認。強化状態は前衛の計算にも渡すが、現在の[前衛行動モデル](../../packages/calculator/character/characterNormalAttack.ts)は闇3人のみ。光の仲間は行動未対応で、戦闘計算の確認は光主人公まで。

[実測データ募集](../../apps/web/progress/measurementRequests.ts)に全18件を掲載。テストは[戦闘](../../tests/unit/battle/weaponBattleEvents.test.mjs)、[攻刃](../../tests/unit/calculator/weapon/basicAttackSkills.test.ts)、[CB](../../tests/unit/calculator/weapon/chainAndPursuit.test.mjs)、[掲載漏れ](../../tests/unit/calculator/weapon/weaponEvents.test.mjs)。テスト用の入力値を既定値に転用しない。

## 復讐者の巧匠と血の誓印（2026-12-27）

2588を一部接続から登録分接続へ変更。全769件中、登録分接続744件、一部接続18件、未接続7件。以下は本家ID辞書と2026-12-27参照の公開資料に基づく下書き。今回の新規実測はなし。

- [ブギーマン](../../knowledge/jobs/class5/class5-boogeyman.md)（170401）の自由枠に[ブラッド・オウス・マーカー](../../knowledge/abilities/free-slot-candidates.json)（203651）を装備。戦闘画面の主人公欄で同属性の生存前衛を選ぶ。APIでは `action.kind` を `weapon-ability`、`abilityId` を `203651`、`characterSlot` を1〜3に指定。両者の現在HPが各最大HPの10%を超える場合に対応。使用時は各最大HPの10%を切り捨てて消費し、バリアを消費しない。使用間隔は6ターン、手動アビ単独でターンを進めない。
- [血の誓印](../../knowledge/abilities/status-effects.json)は前衛枠ごとに `allyBuffs[slot]["6268_5"]` に1件保持。消去不可、永続。TA率+100%、アビ倍率+0.4、アビ上限+20%、防御−30%を適用する。主人公の戦闘不能時は全解除。契約相手の戦闘不能時はその枠を外すと仮定。別の生存前衛2人以上と契約中なら攻撃後のターン末に全解除し、主人公に現在HPの50%の無属性ダメージ（切り捨て、バリアを無視）を暫定適用。同じ枠への再付与で契約人数は増やさない。
- [ルクス・イン・デネブリス](https://gbf.wiki/Lux_in_Tenebris)をメイン装備し、誓印中の行動者がTAを行うと、行動ごとに自属性2倍・1hit（約47万の減衰候補）。分割と追撃は発動数に含めない。再行動は各回ごとに判定。戦闘設定の `weaponSkillState.oathmarked` は主人公の追加ダメージ条件だけを上書きし、空欄で自動に戻る。
- [回帰テスト](../../tests/unit/battle/weaponBattleEvents.test.mjs)は付与、属性、HP境界、再使用、再付与、複数契約、戦闘不能、保存復帰を検証。辞書の武器は水属性。現行の水属性前衛は「被攻撃のみ検証」で契約と被弾に対応し、通常攻撃は生成しない。仲間のTA・分割・再行動は対応済みの前衛に状態を与えた単独テストで確認。

### 未確認・要検証事項

- 反動は[海外Wiki](https://gbf.wiki/Boogeyman)と[既存の効果辞書](../../knowledge/abilities/ability-effects.json)が現在HP50%、[GameWith](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/489318)が最大HP40%。反動直前のHPが80%のとき両者は一致するため、80%以外での記録を募集。低HP時の可否、端数、バリア・解除順、パートナー離脱時の挙動も未確認。
- 誓印中の各自のTA発動数・ダメージ・再攻撃は実測待ち。誓印自体の奥義追加ダメージ、闇の名声による使用間隔短縮、交代は未対応。

## 懺禍魔爵の神性と敵CT（2026-12-27）

2428を一部接続から登録分接続へ変更。全769件中、登録分接続743件、一部接続19件、未接続7件。以下は2026-12-27参照の公開資料に基づく下書き。新規のゲーム内実測はなし。

- [神杖エクス・ハマルティア](https://gbf.wiki/Exo_Hamartia)（1040423200）を武器Lv100以上でメイン装備。戦闘ターンの攻撃開始時に敵CTが0なら生存中の闇属性主人公に1累積。闇属性攻撃・奥義ダメージ各10%、奥義上限5%をその攻撃から適用し、最大5累積。手動アビリティ、再行動、試算で重ねない。
- [敵CTの進行](../../packages/battle/enemyCt.ts)は[木人の行動表](https://gbf.wiki/Trial_Battles)と[通常のCT規則](https://gbf.wiki/Ougi)に従う。ユーズド・木人は最大3、初期0。通常は敵行動ごとに1増加し、満タンで敵行動を迎えると0に戻る。攻撃開始時は0→1→2→3→0。ブレイク時は維持、恐怖時は増加だけを止める。回避やバリアで被害が0でも進む。敵撃破後に次のCTを反映しない。特殊技の威力・対象・HPトリガーは未計算で、木人の被ダメージは既存の通常攻撃で試算。
- [戦闘画面](../../apps/web/battle/index.tsx)で最大CT（`weaponSkillState.enemyCtMax`）を指定すると他の単体敵でも自動更新し、0なら常時0扱い。敵CT欄がない場合や最大CT不明時は自動判定せず、攻撃開始時の指定（`enemyCt`）があれば毎回優先。空欄で自動に戻す。現在値と最大値は `endState.enemyCt` に保持し、戦闘ログと保存・復帰に対応する。
- [マナダイバー](https://gbf.wiki/Manadiver)のエーテルサクションは攻撃前にCTを1吸収し、シークレットトライアドは上限まで最大3増加。手動使用だけでは敵行動に進まない。[神杖奥義](../../packages/calculator/weapon/weaponChargeAttack.ts)は攻撃開始判定後にCTを1吸収。いずれの吸収もCTが正なら成功と仮定し、主人公のゲージに固定30を加算。CT0なら不発。CT自動更新中の2428編成が対象。
- [回帰テスト](../../tests/unit/battle/weaponBattleEvents.test.mjs)でCT周期、ブレイク・恐怖、最大値と指定値、保存復帰、武器Lv・配置、撃破、手動アビと奥義の判定順、奥義補正を確認。

### 未確認・要検証事項

- 受信済みの効果文の「主人公のみ」と海外Wikiの闇属性全員への付与の解釈に差がある。従来の主人公対象を維持し、オールド・木人などCT欄なしの敵での発動、再行動、満タン時の挙動と併せて実測データ募集に掲載。
- 吸収の失敗条件とゲージ、神杖奥義の倍率・減衰は実測待ち。現行カタログのLv100以上を対象に、3凸4.5倍・4凸5倍、固定4000・標準奥義減衰を仮置き。奥義後の追撃やカタログ外の5凸効果は未計算。

## グガル・アンナの奥義ゲージ上昇量（2026-12-27）

1936を一部接続から登録分接続へ変更。全769件中、登録分接続742件、一部接続20件、未接続7件。以下は2026-12-27参照の公開資料に基づく下書き。今回のゲーム内実測はなし。

- [GameWith](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/366914)・[GBF Wiki](https://gbf.wiki/Ereshkigal)の記載に従い、エレシュキガル（1040315100）をメイン装備したとき、武器Lv1から闇属性の主人公・仲間に `charge-bar-gain-down` 200%を適用。通常与ダメージ30%UPは従来どおり。
- [ゲージ計算](../../packages/calculator/damage/normal/weaponAttackSequence.ts)では武器・固有の上昇量補正を加算し、倍率を0以上に制限。対応中の通常攻撃・味方奥義と、武器反撃・闘心Lv5の反撃に適用。現在値や明示入力した被弾ゲージは減らさない。団サポートの初期値、テル・イブラームII（3031、Lv220以上）の開幕・ターン末、ウェポンバーストの即時奥義は別処理。エレシュキガルの奥義本体は引き続きLv250のみ。
- [賢者コンプリートの公開検証](https://note.com/aquila_gnxiv/n/n5ca1d65fd052)を採用。賢者取得済みの主人公は上昇量補正後にSA・DA・TAでそれぞれ+1・+2・+3。分割・追撃のhit数は使わない。上昇量−200%でもこの固定分は残る。
- [武器・奥義のテスト](../../tests/unit/calculator/weapon/chainAndPursuit.test.mjs)で属性、配置、武器Lv、合算、賢者選択、主人公と浴衣イルザの相互ゲージ、4〜5ターンの境界を確認。[反撃のテスト](../../tests/unit/calculator/protagonist/fighterOrigin.test.ts)でAPIとWebのゲージ一致を確認。

### 未確認・要検証事項

- 上昇量UP併用時の相殺、賢者の固定加算と反撃時の補正は実測データ募集に追加。被弾自体のゲージは自動推定しない。通常攻撃・奥義のゲージ追跡は主人公と浴衣イルザが対象。

## 攻撃大幅UPの付与と消費（2026-12-27）

一部接続23件から1831・1930を登録分接続へ変更。全769件中、登録分接続741件、一部接続21件、未接続7件。以下は2026-12-27参照の公開資料に基づく下書き。ゲーム内での新規実測は未実施。

- [共通状態](../../packages/battle/weaponAssassin.ts)は前衛枠別に1回型と1T型を管理。重複時は高い方を採用し上限を重ねない。[攻撃大幅UPの一般則](https://gbf.wiki/Assassin_(Buff))と[ダメアビで消費される例](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/366171)を参考に、通常攻撃1行動（DA・TA、分割、追撃を含む）、奥義またはダメージアビで1回型を消費する。再行動の2回目には1T型のみ残る。ダメージのないアビや試算で消費しない。ターン経過時に未使用分も失効。
- 1831 [隠者と節制の調和](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/245169)はメインまたは4凸Lv150以上のサブ。攻撃を休んだ風属性の生存前衛に翌ターン攻撃100%UPを1回付与。戦闘画面の「攻撃を休む」または `weaponSkillState.skipAttackSlots` で指定。主人公は `attacked: false` も使用可能。防御補正は含めない。[プレイ・オブ・テンペランス](https://gbf.wiki/Theater_of_Temperance)の奥義後は自動で翌ターンの攻撃を休む。行動未対応の仲間は明示的に休んだ場合に限り付与し、未対応の通常攻撃は生成しない。
- 1930 [稲妻の連撃](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/366910)はメイン限定。開幕と単体木人への40hit以上達成ターン末に主人公の稲妻Lv+1、攻撃30%UPを1T付与。Lv2に達する発動時はLv0に戻して風属性の生存前衛全体へ付与。武器Lv220以上で被ダメージ反撃3倍1回・3Tを同じ対象に付与し、Lv240以上でリセット時のみ主人公が2回行動。反撃は実HP減少後に生存している場合のみ。既存の単体通常攻撃モデルを使用。
- [実行したダメージ](../../packages/battle/battleState.ts)を手動アビからターン末まで合算。分割・追撃・奥義・反撃・チェインバースト・ターン末追加ダメージを含め、0ダメージと未計算のhitを除く。`targetHits` があれば合計を置換する。勝利後や手動アビ単独でターン末付与を行わない。[ロムフェーヤ](https://gbf.wiki/Rhomphaia)の5凸以上の奥義によるLv+1だけでLv2になった場合は次の40hit判定まで保持と仮定。
- 攻撃力は独立乗算。通常は[約116万に相当する減衰表](https://kamigame.jp/グラブル/ゲーム知識/ダメージ減衰.html)を候補として100・120・130・150万、通過率60・30・5・1%に置換した後に上限補正を適用。ダメアビは攻撃力のみ。奥義は一般則に従い攻撃上昇量の2/3を乗算し、武器別資料に従い各減衰ラインに50万加算。一般則の上限30%説や[奥義でも100%とする記述](https://kikumarogaming.com/granbluefantasy-theater-of-temperance/)との差は未検証。単発試算では装備と風属性を確認して `weaponSkillState.sharpSource` に本家スキルIDを指定できる。
- [武器奥義](../../packages/calculator/weapon/weaponChargeAttack.ts)の倍率はテンペランス杖が凸段階ごとに9.5・10・12・12.5倍、ロムフェーヤが10・10.5倍の候補。固定4000と標準奥義減衰ラインの1.5倍を仮置き。奥義由来の追撃・クリティカル・会心は未加算。

### 未確認・要検証事項

[実測データ募集](../../apps/web/progress/measurementRequests.ts)に非攻撃時とダメアビ・反撃の消費順、両効果の重複と奥義上限、40hitの集計範囲、超越時の反撃対象およびLvリセットの順序を登録。[回帰テスト](../../tests/unit/battle/weaponBattleEvents.test.mjs)は非攻撃・手動アビ・奥義・保存復元、39/40hit、Lv219/220と239/240、両効果の同時付与を対象とする。

## 刻印と強化効果数の自動集計（2026-12-27）

一部接続25件のうち1662・1829を登録分接続へ変更。1755は刻印判定とゲージまで接続し、倍率・減衰は一部接続。全769件中、登録分接続739件、一部接続23件、未接続7件。以下は2026-12-27参照の本家ID辞書と公開資料に基づく下書き。新たな実機確認は行っていない。

- [戦闘状態](../../packages/battle/weaponBuffs.ts)の `allyBuffs` は前衛枠と[本家ステータスID](../../knowledge/abilities/free-slot-candidates.json)で管理。火・水・土・風・光・闇の順で65271・65281・65291・65301・65311・65321。[刻印](https://gbf.wiki/Crests)は属性ごとに最大5、永続。手動アビを挟んでも開幕加護を再適用せず、戦闘不能者には新規付与しない。
- [スルト](https://gbf.wiki/Surtr)・[ヘイムダル](https://gbf.wiki/Heimdallr)・[ドグー](https://gbf.wiki/Dogu)ほか[刻印石6種](../../data/catalog/summons.v1.json)の4凸メインは同属性の前衛に1。凸数不明時はLv101以上を4凸と推定。辞書の「味方全体」と海外Wikiの属性限定に差がある。サポート石・召喚使用・他の付与源や消費は未対応。
- [マナダイバー](../../knowledge/jobs/class5/class5-manadiver.md)のエーテルサクションとシークレットトライアド（201861）は[主人公属性の刻印](https://gbf.wiki/Manadiver)を全員に各1。後者は追撃1383を強化1個として3T保持し、全員の奥義ゲージを30ポイント増加。追撃ダメージ・ゲージ上昇量補正は未計算。敵CT変化とCT吸収成功時のゲージは2428のCT自動更新時に対応。内功3050は防御UP1019を3T、強化数にのみ反映。
- [トロピカルフェアリー](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/191459)と[与力十手](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/219450)は4凸Lv120以上のメインで奥義発動ごとに対応刻印を全員に1。奥義本体は標準減衰・5倍・固定4000で暫定計算。火の5倍以外は[同じ4凸特大の例](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/134593)を参考にした候補。灼熱・幻影・刻印数に応じた追加hitは未計算。
- 1662は主人公の業火5、1755は極光5で、奥義で到達したターンから毎ターン消費なしと仮定。1662は火4倍1hitと生存前衛のHP回復、1755は生存前衛の奥義ゲージ+10。[破邪顕正](https://gbf.wiki/Official%27s_Jitte)の全体ダメージは概算上限63万のみ判明、倍率指定時のみ試算。観測値 `crest` は0も含め当該ターン末の判定だけを上書きし、消去後は自動集計に戻る。
- 1829 [愚者と刑死者の忍耐](https://gbf.wiki/Binds_of_The_Hanged_Man)はメインまたは4凸Lv150以上のサブで、敵行動と自傷の後、残り1Tの失効前に生存中の土属性前衛を個別判定。強化12個以上で本人の最大HP12%、基礎上限1200回復。累積刻印は属性ごとに1個。戦闘中の強化ID、バリア、弱体無効、回避・反撃、対応するジョブ・奥義の強化、アーティファクト50211の選択済み強化を集計し、弱体、消費済み効果、戦闘不能者、恒常の武器補正を除外。未対応の効果は `weaponSkillState.additionalBuffs` に枠別加算数を指定。従来の `buffCount` は合計指定として加算より優先。自動集計値は戦闘ログに表示する。

### 未確認・要検証事項

[実測データ募集](../../apps/web/progress/measurementRequests.ts)に奥義前後の刻印4→5、異属性前衛と開幕加護、1755の全体倍率、強化11→12、残り1T・バリア消費時の判定を登録。[戦闘テスト](../../tests/unit/battle/weaponBattleEvents.test.mjs)で属性別累積と上限、同ターン発動、保存復元、手動指定、強化の重複・消費・失効を確認。

## 武器の回復・吸収と回復性能（2026-12-27）

一部接続27件のうち1836・2354を登録分接続へ変更。全769件中、登録分接続737件、一部接続25件、未接続7件。以下は2026-12-27参照の公開資料と[2026-09-21の実測記録](../history/data-collection-notes.md#L747)に基づく下書き。新規の戦闘実測は行っていない。

- [補正計算](../../packages/calculator/weapon/weaponRecovery.ts)は回復率と上限を別々に算出し、[HP適用](../../packages/calculator/weapon/weaponEventRules.ts)で最大HP×補正後回復率を切り捨て、補正後上限と不足HPで制限。戦闘不能者には適用しない。[回復](https://gbf.wiki/Healing)の適用元に従い、1662・2354の全体回復は主人公の補正と各対象の最大HP、605・638・1829は対象本人、1827はディスペル使用者の補正を採用。刻印・強化数は対応する付与源から自動集計。1197の固定500と吸収は回復補正の対象外と仮定。
- 量は基礎率に回復力（主人公のジョブ成長・コンプリート・サポート・[LB](../../knowledge/mechanics/limit-bonus.md)の合計）と37を別々に乗算。上限は基礎上限に非Class.Vコンプリートと属性別の神滅の印章を順に乗算して一度切り捨て、さらにサポートとLBの合計、武器回復上限（加護適用後最大100%）を別々に乗算して切り捨てる。各補正倍率は1＋補正率。`healingCapPercent` を指定した場合は基礎上限にその合計補正だけを適用。
- [プリースト](https://gbf.wiki/Priest)・[クレリック](https://gbf.wiki/Cleric)・[ビショップ](https://gbf.wiki/Bishop)・[セージ](https://gbf.wiki/Sage)は回復力5%・上限20%、[パナケイア](https://gbf.wiki/Iatromantis)は上限20%とコンプリートで非Class.Vに上限3%。主人公の回復性能LBは4・90・101を参照。印章は明示された有効な該当属性のLv4・8・12・18で各3%。仲間固有のジョブ・LB・サポートは未計算。
- 37 癒しの力は[武器詳細](https://gbf.huijiwiki.com/wiki/Weapon/1040400300)と[GBFcalcの公開索引](https://gbfcalc.com/data)を参考に武器Lv100以下・SLv10の回復タイプに回復量のみ+10%、複数本でも1回と仮定。上記5ジョブと[アルケミスト](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/21334)・[ドクター](https://www.gamer.ne.jp/news/201812180028/)を判定し、単発の `healingType` 指定を優先。Lv101変化後の本家ID・他SLvが未確認のため一部接続。
- 1836 [教皇と太陽の祝福](https://gbf.wiki/Heat_of_The_Sun)はメインで有効。4凸Lv150以上でサブでも有効。[吸収](https://gbf.wiki/Drain)は単体敵に対し、再攻撃状態の火属性キャラの通常・奥義・反撃の本体与ダメージ100%を1行動最大1900まで回復。DA・TA・分割で回数を増やさず、追撃・アビリティ・CBは除外。通常の吸収との重複や回復上限の影響は未検証。通常攻撃の単発では `multistrike` と `dealtDamage`、現在・最大HPを指定。戦闘では対応する複数行動を検出し、主人公は再攻撃の手入力も可能。武器奥義による付与の自動化、未対応の仲間の行動、同ターン中の回復後HPによる攻撃力再計算は範囲外。
- 2354 [不死鳥の祈望](https://gbf.wiki/Phoenix%27s_Torch)は火傷7以上、基礎10%・上限500。回復力14%は量のみ。非Class.Vの3%と当時の記録にない印章12%を仮定すると中間上限576。武器66%・40.5%でソーサラー956・809、武器66%とサポート20%でプリースト1147を再現。[海外Wikiの上限式](https://gbf.wiki/Healing_Cap)のように印章とコンプリートを加算する場合は954・807・1145。過去の一致だけでは印章Lv・乗算順・丸め位置を確定できない。

### 未確認・要検証事項

[実測データ募集](../../apps/web/progress/measurementRequests.ts)に補正元、回復上限到達前後、吸収回数・重複、印章Lvを登録。[単発](../../tests/unit/calculator/weapon/weaponEvents.test.mjs)と[戦闘](../../tests/unit/battle/weaponBattleEvents.test.mjs)で暫定式、発動条件、HP差分を回帰確認。

## 被攻撃時の対象選択と反撃（2026-12-27）

一部接続31件から5件を更新。全769件のうち登録分接続735件、一部接続27件、未接続7件。486・945・1053・1197を登録分接続、579は指定時のみ抽選する一部接続。以下は2026-12-27に参照した公開情報と既存の武器辞書に基づく下書き。今回の実機照合は未実施。

### 単体攻撃の処理

- [攻撃先の選択](../../packages/battle/incomingAttack.ts)はユーズド・木人の単体通常攻撃1回が対象。[Hostility](https://gbf.wiki/Hostility)の基礎10を[敵対心の解説](https://kikumarogaming.com/granbluefantasy-bufflist9/)と同じ100単位に換算し、各生存者の値を生存前衛の合計で割る。通常モードは抽選、比較モードは主人公、戦闘不能時は生存する先頭の仲間を優先する。手動アビは抽選しない。APIで主人公の被弾観測を明示した場合は観測優先。
- 戦闘画面の「攻撃先と被攻撃時の効果」は /api/simulate-turn の任意の `reactionSettings` を使用する。`target` は auto、hostility（比較モードも抽選）、または編成枠の文字列0〜3。戦闘不能・空き枠の固定指定はエラー。変更するまで設定を維持し、戦闘保存に含める。`dodge` は枠ごとの追加の通常回避率、`extraCut` は加算可能な別枠カットの合計、`counterChance` は579の発動率。すべて0〜100%。
- [被攻撃処理](../../packages/battle/battleState.ts)は敵の命中率DOWN、主人公の確定回避・被ダメージ無効、入力した通常回避、修験の構え、七宝石の結界、武器の回避反撃の順で判定。成立時は後続抽選を止める。命中したらカット、バリア、実HPの順に処理。味方の被弾では主人公の反逆・闘心・被弾有無を更新しない。解除確認用弱体は攻撃対象本人の耐性と弱体無効を参照する。
- 仲間には[共通の被ダメージ式](../../packages/calculator/damage/common/incomingDamageCalculator.ts)で本人のHP率・属性・武器・召喚石補正を適用。主人公限定効果や主人公のLBは流用しない。個別LB・サポアビ等は未反映。通常行動に未対応の仲間は既定でエラー。`passiveAllies` 指定時のみ被攻撃の検証に参加できる。その場合も対象選択・回避・HP・反撃ゲージを処理し、通常行動と反撃ダメージは合計に含めず未計算を表示する。

| 本家ID・参照資料 | 効果と対象 | 未確認・要検証事項 |
| --- | --- | --- |
| 1053 [龍虎双滅拳](https://kikumarogaming.com/granbluefantasy-wyrmtiger-claw/) | メインLv120以上の主人公に防御80%と敵対心+150。4人生存なら250/550、2人なら250/350 | 他の敵対心補正、かばう、全体攻撃、特殊技は未対応 |
| 945 [ミトロンの弓](https://kikumarogaming.com/granbluefantasy-mittrons-bow/) | Lv120以上の光属性対象。回避率3%、他の回避反撃武器と合計最大20%。反撃上昇分のみ方陣加護を適用 | [回避反撃](https://gbf.wiki/Counters_on_Dodge)の倍率と競合優先順位、ゲージ端数 |
| 1197 [蒼紅之華刀](https://gbf.wiki/Crimson_Sapphire) | メインLv120以上で風属性の回避成功者本人を最大500回復。通常回避と回避反撃に対応 | 敵のMISSと被ダメージ無効を除外。回復上限補正と他の回復との順序 |
| 486 [閃刃の剣斧](https://kikumarogaming.com/granbluefantasy-windflash/) | メインLv120以上の主人公に10%で30%カット。[別枠カット](https://gbf.wiki/Damage_Cut)と加算して最大100% | 属性軽減適用後のダメージに掛けバリア前に切り捨て。個別の加算可否と端数は暫定 |
| 579 [ミストルテイン](https://kikumarogaming.com/granbluefantasy-mistilteinn/)・[海外Wiki](https://gbf.wiki/Mistilteinn) | メインLv120以上。主人公の実HP減少かつ生存で基礎1倍反撃、1T1回 | 固有発動率不明のため未指定時は抽選しない。全吸収・多段・他の反撃との重複は要確認 |

[回帰テスト](../../tests/unit/battle/weaponBattleEvents.test.mjs)と[実測データ募集](../../apps/web/progress/measurementRequests.ts)を参照。実測では被攻撃対象になった回数と実際にHPが減った回数を区別する。

## 武器による弱体効果（2026-12-27）

一部接続35件のうち7件を更新し、全769件中、登録分接続731件、一部接続31件、未接続7件。[共通判定](../../packages/battle/battleDebuffs.ts)と[武器別の処理](../../packages/battle/weaponDebuffs.ts)の範囲は、対応する主人公の行動と単体の敵。以下は2026-12-27参照の公開資料による下書き。実機一致は未確認。

- [弱体成功率](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/57569)・[弱体耐性](https://gbf.wiki/Debuff_Resistance)を参考に、成功率（%）を「（基礎成功率＋補正）×（100－実効耐性＋耐性低下）÷100」とし、最後に0〜100へ制限。弱体無効は独立。上振れ・下振れでは可能な結果のうち味方に有利・不利な方を選ぶ。耐性の属性相性は入力値に含める。敵別の累積耐性は未対応。ジョブコンプリート等の武器以外の成功率は自動合算せず、「主人公の追加弱体成功率」に手動指定する。
- `actionState.weaponDebuffs` に武器由来の敵弱体を付与順で保持。同枠は成功時に上限でも期限を更新し、失敗では変えない。通常・累積の耐性低下は別枠加算と仮定。期限は付与時の経過秒またはターンから数え、到達時に失効。手動アビ使用は時間を進めない。感電・天譴の明示値は自動累積より優先する。
- 戦闘画面の「弱体効果の検証条件」は /api/simulate-turn の任意の `debuffSettings` に対応。木人が反撃時に攻撃対象に試す弱体は解除確認専用で、3T・能力変化なし。武器の弱体耐性を適用し、通常ダメージへの回避判定とは独立。木人自身のターン末解除も任意。いずれも未指定では発生しない。
- [クリアの解除順](https://guraburu-kouryaku.net/mount)と[複数の弱体](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/38043)を参考に、1個解除では解除可能な最新1枠を累積ごと除く。クリアオールも各生存者から1個ずつ。全回復でも解除不可を残す。木人の解除対象は今回の武器弱体のみ。既存の菓製猛虎、刑死、火傷、キャラ・ジョブ固有の効果は従来の処理を維持。

| 本家ID | 発動・反映 | 未確認・要検証事項 |
| --- | --- | --- |
| [497](https://gbf.wiki/Scarlet_Crest_Axe) | Lv120以上。次ターン開始時に主人公の弱体を1個解除 | 一部接続。確率不明のため指定時のみ抽選。SLv・本数差と解除順 |
| [537](https://gbf.wiki/Hrotti) | Lv120以上。光属性の各生存者に[弱体無効](https://gbf.wiki/Veil)を1回。複数本でも1回 | 本家説明とWikiで時点が異なる。単発は開始時、戦闘は初回攻撃開始時。木人の付与成功時に消費と仮定 |
| [1114](https://kikumarogaming.com/granbluefantasy-arachne/) | メインLv120以上。主人公の通常攻撃後に発動10%、基礎成功100%。防御10%DOWN、累積最大30%、180秒。後続行動から反映 | DA・TAとも攻撃行動ごとに1回と仮定 |
| [2209](https://gbf.wiki/Opus) | 終末βの命中補正はLv210で5%、Lv240で10%に更新。536・620・921等の弱体成功率と加算 | 対応するアビ由来の弱体のみ。通常攻撃の発動率・アラクネには加算しない |
| [2590](https://gbf.wiki/Lux_in_Tenebris) | セイスヘイヴン追加の耐性20%DOWN（180秒）と命中率50%DOWN（3T）を付与前の耐性で個別判定 | 一部接続。基礎成功率は未指定なら各100%と仮定。成否の相関と上書き順 |
| [3017・3015](https://gbf.wiki/Futsunomitama) | 通常攻撃後の4hitで感電+1と弱体耐性10%DOWN（累積最大30%）、対応1アビの追加4hitでは感電+2。各180秒。感電は基礎10000%、上限10、解除不可 | 一部接続。耐性低下の基礎成功率は未指定なら100%と仮定。感電の明示値は指定時から180秒 |
| [3019](https://gbf.wiki/Futsunomitama) | 天譴10消費時の3hit後に被ダメージ20%UP。翌1T、解除・延長不可 | 他の同枠とは最大値。付与時点と持続は要確認 |

敵の弱体欄には武器弱体の残り秒数・ターン数を表示する。[回帰テスト](../../tests/unit/battle/weaponBattleEvents.test.mjs)で発動境界、補正の段階、付与失敗、累積上限と失効、解除、消費後のダメージ経路を確認。[実測データ募集](../../apps/web/progress/measurementRequests.ts)に必要な観測条件を記載。

## アビリティ使用時の武器効果（2026-12-27）

一部接続41件から9件を更新。全769件中、登録分接続727件、一部接続35件、未接続7件。接続状態は以下の手動アビリティと単体敵への対応を表す。数値・継続・処理順は下書き。[調査と根拠](../research/effect-inventory/weapon-skill-events.md)・[戦闘テスト](../../tests/unit/battle/weaponBattleEvents.test.mjs)を参照。

[戦闘処理](../../packages/battle/weaponAbilityCasts.ts)では /api/simulate-turn の action.kind に `weapon-ability`、abilityId に選択済みの本家アクションIDまたは対象ジョブの既存固定枠キーを渡す。対応する操作は[アビリティ定義](../../packages/calculator/protagonist/weaponAbilityActions.ts)を参照。手動操作はターンを進めず、使用ターン＋使用間隔から再使用可能。撃破後は残りhit・回復を中止。進行状態は actionState.weaponCasts に保存する。

| ID | 使用条件と実行結果 | 残る制約 |
| --- | --- | --- |
| 611 | クリアオール3021、内功3050を使用。光属性攻撃+10%ずつ最大5累積。使用ターンを含む7T、再使用で全累積を更新 | 光主人公の使用を対象。内功のHP回復・防御UPは未計算 |
| 1009 | ヘラクレスのメインLv100以上。アーマーブレイク1000、ツインサーキュラー200491、ロビンフッド1アビを各2回計算 | 再使用不可は対象外。武器の追加ダメージから再帰しない。基礎弱体、2回目への弱体反映は未対応 |
| 1276 | クリュサオル1アビ。第2枠を同属性の剣・刀のコンパニオンと仮定。4T、ゲージ+30、奥義強化1回を保持 | ML30も同じ合計値と仮定し次の登録済みコンパニオン奥義で1回消費 |
| 1557・1558 | モンク1アビで5回・3Tの反撃、主人公への単体通常攻撃を1.5倍で回避反撃。武芸Lv×10%でターン末6hit。下振れは確定時、上振れは発動可能時、通常は抽選 | 特殊技・多段被弾、闘魂演武・奥義による武芸Lv、瀕死時の順序は未検証 |
| 1827 | ディスペル3040、セイスヘイヴン203621使用時に水属性の使用者を最大HP10%・上限3000と武器回復上限補正で回復 | 強化消去対象なしでも発動と仮定 |
| 2589・2590 | コンチネンタル・テーラー203631は9Tを7Tに置換。主人公の被ダメージ無効2回と[弱体無効1回](https://gbf.wiki/Boogeyman)（2026-12-27参照、他の弱体無効と同枠と仮定）。セイスヘイヴンは6hit、強化1つ消去、本人の回避1回。追加弱体は耐性20%DOWNを180秒、命中率50%DOWNを3Tとして通常攻撃の命中判定に使用 | 追加弱体は上記の共通判定を使用。名声5、敵特殊技、アビ本体の攻防DOWN等は未対応 |
| 3015 | 短剣ジョブ1アビ後に4hit、感電+2。以後3Tは光のアビ各hitに3万加算、最終値の10%を冴手として追加 | 上限満額と端数処理は暫定。マナダイバー以外の1アビ本体、他の冴手との重複は未対応 |

手動ダメージと武器追加ダメージに既存のアビリティ計算を使用する。対応ジョブのうちモンク・ブギーマン・マナダイバーの基礎ジョブLvアビ倍率をジョブ記録から加算。サポート・マスターLv等の補正は網羅していない。単発計算では従来の weaponSkillState による発動指定も維持する。実測依頼は[実測データ募集](../../apps/web/progress/measurementRequests.ts)に集約した。

## 通常攻撃後とターン終了時の武器自動アビリティ（2026-12-27）

一部接続45件から10件を更新。単体敵のモデルで1663・1820・1830・2353を登録分接続に移し、全769件中721件が登録分接続、41件が一部接続、7件が未接続。[武器別出典・候補減衰表](../research/effect-inventory/weapon-skill-events.md)と[回帰テスト](../../tests/unit/battle/weaponBattleEvents.test.mjs)を参照。接続済みでも減衰と発動順は下書き。

- [単発の発動判定](../../packages/calculator/weapon/weaponSkillEvents.ts)から有効なスキルID・倍率・hit数を取得。[ダメージ計算](../../packages/calculator/damage/ability/automaticAbilityDamage.ts)でアビリティ補正・減衰・与ダメージ等を各hitに適用。ジョブLv補正はランサー・オリジンLv40以上とファイター・オリジンLv50に限定。同じIDは1本分、全体・ランダム攻撃は敵1体で計算。追加hitから同じ武器スキルを再発動しない。
- 通常攻撃後は主人公の1行動ごとに2353（HP50%以上で6hit）、3017（4hit）。2588は血の誓印を持つ行動者のTAごとに1hit。DA・TAや分割では発動回数を増やさない。火傷は付与成功と継続を仮定。感電は共通判定に従う。各1加算、最大10。火傷Lvはターン末の明示値を優先。未指定なら同ターンの火傷6→7で2354が発動する。ジョブによる回復補正は上記の暫定式に接続。
- 布都御魂は開始時感電10で2行動。Lv250の3019は感電10に達した行動を含む光属性の通常攻撃ごとに天譴+1、上限10。ターン末に10なら3hitとリセット。感電と天譴は開始時の指定値を優先し、空欄では前ターンから持ち越す。弱体耐性DOWNと被ダメージUPは上記の武器弱体で処理。
- 戦闘画面は /api/simulate-turn の weaponTurnEnd がある場合に、敵行動・反撃後の生存と主人公の実HPを確認し /api/calculate-turn-end-weapons を呼ぶ。1663はHP80%以上、1820と2949は実HP減少なし（全吸収を含む）、1830は3の倍数ターン、1662と1755は対応する刻印5。自傷・回復に先立って処理し、撃破後は後続hitと回復を止める。手動アビリティではターンを進めない。
- 1755・2949は倍率などの検証条件が未入力なら未計算ログを出し、全員ゲージ+10・強化1つ消去のみ実行。刻印と血の誓印は自動判定と手入力に対応。未確認の減衰・持続・処理順は[実測データ募集](../../apps/web/progress/measurementRequests.ts)に掲載。

## 武器スキルの戦闘イベント（2026-12-27）

一部接続69件から31件を更新。登録分接続に24件移行し、7件は一部接続のまま自動処理を追加した。全体では登録分接続717件、一部接続45件、未接続7件。接続状態は対応する戦闘モデルの範囲を表す。以下は実測一致を確認していない下書き。後続の同日付の節は単発計算導入時点の記録。

### 計算範囲

| 本家スキルID | 発動・重複・継続 | 対応範囲 |
| --- | --- | --- |
| 96、136、137、139、142、144〜147、389、927、935、941、946 | 見切・括目・不可侵。3%×有効本数、最大20%で1回抽選。ダメージ補正は既存の武器集計を使用 | 対象属性の前衛が敵単体通常攻撃を回避して1回反撃 |
| 458 | 通常攻撃行動ごとに10%で回避反撃を付与。反撃1.5倍、見切と併用しても実行1回 | 同一ターンの敵攻撃まで |
| 475、476、478、479 | 反逆の刃。同一IDは1本分。敵通常攻撃による実HP減少で1累積、上限5。被弾T1ならT2〜4に有効。再被弾で全累積の期限を更新 | 主人公。回避、全吸収、自傷、戦闘不能時は加算しない |
| 1080、1139 | 主人公のTA行動後、攻撃8%ずつ最大40%または与ダメージ1万ずつ最大3万（敵最大HPの2%まで） | 分割・追撃・追加hitでは増えない。同じターンの次の攻撃から反映 |
| 1828 | 新たな戦闘不能1人につき闇属性攻防15%、最大3累積 | 前衛ごとの差分を計上。保存復帰後の二重加算なし |
| 605、638 | 被弾とターン末HP消費の後、生存中の主人公に最大HP10%再生、素の上限200 | 605の割合は推定。最大HPを超えない |
| 486、1197 | 10%で30%カットをバリア前に適用、または風の回避成功者を500回復 | 被攻撃処理の共通化で別枠カットと仲間も対象 |
| 1662、1755、1829、2354 | 刻印5で全員回復またはゲージ+10、強化12個以上の土キャラ回復、火傷7以上で火キャラ回復・ゲージ+10 | 1755は全体倍率未確認。刻印・強化数は対応する付与源から自動集計。回復補正は暫定 |
| 2428 | 敵CT0の攻撃ターンに1累積。攻撃開始時から闇属性攻撃と奥義ダメージ各10%、奥義上限5%、最大5累積 | 登録分接続。単体のCT進行と吸収に対応。CT不明なら増やさない |

### 戦闘画面・API

- [戦闘画面](../../apps/web/battle/index.tsx)の「武器スキルの発動条件」は対象武器の編成時に表示する。敵CT・火傷Lv・刻印・強化数は変更まで維持し、空欄では編成入力を引き継ぐ。保存・復帰に対応。アビリティ単独使用や撃破後には敵の反撃・ターン末処理を実行しない。
- [ターン計算](../../packages/battle/battleTurn.ts)と[発動条件](../../packages/battle/weaponBattlePlan.ts)で装備・対象・状態を解決。`endState.weaponStacks` に本家ID別の累積と失効ターンを保存。`calculation.weaponSkillState.stacks` は自動管理対象では初期値にのみ使用する。主人公の状態を仲間に流用しない。
- 反撃・HP変動の確定は[戦闘状態の更新](../../packages/battle/battleState.ts)で行う。`/api/simulate-turn` が返す `weaponBattle` は被弾・回復処理の指定。API単体では実ダメージ・バリア後HPが未確定。明示の `protagonistIncoming` がある場合は再抽選・再加算しない。比較モードは下振れで確定発動のみ、上振れで発動率が正の効果を採用。
- [共通規則](../../packages/calculator/weapon/weaponEventRules.ts)、[武器イベント回帰テスト](../../tests/unit/battle/weaponBattleEvents.test.mjs)、[画面テスト](../../tests/integration/web/secondaryReact.test.mjs)を参照。実測条件は[実測データ募集](../../apps/web/progress/measurementRequests.ts)に集約。

### 未確認・要検証事項

2026-12-27参照。[GameWith クレティネ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71772)の回避率と倍率加算、[海外Wiki Counter](https://gbf.wiki/Counter)の通常攻撃上限とゲージ5、[GameWith ブラビューラ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71956)の同スキル非重複、[海外Wiki Levin Shooter](https://gbf.wiki/Levin_Shooter)の累積値を参照。ほかの数値と武器Lvは[武器別の資料](../research/effect-inventory/weapon-skill-events.md)を継承した。

- 見切系の反撃は基礎1倍に武器補正を加算し、通常攻撃の減衰経路で分割・追撃なしの1hitとして試算。七宝石優先、通常・方陣の混在時の加護処理、クリティカル・与ダメージ補正とゲージは暫定。木人の単体通常攻撃のみ。全体攻撃・特殊技・複数被弾には未対応。
- 反逆の失効・更新単位、自己HP消費の扱い、再行動での適用順、戦闘不能と回復の前後関係は未確認。回復上限補正は武器集計を用い、主人公には合計値の明示指定も可能。2354のソーサラーによる実測値956・809はジョブ等の補正を含み、武器分のみの試算では再現しない。

## 武器スキル56件の調査と実測データ募集（2026-12-27）

[56件の武器別資料・数値・採用条件・残課題](../research/effect-inventory/weapon-skill-events.md)を参照。登録分接続6件、一部接続43件、未接続7件。全体は769件のうち登録分接続693件、一部接続69件、未接続7件。接続状態とゲーム内検証状況は独立している。

### 画面とデータ

- 「データ」→「実測データ募集」（`/measurements.html`）には[個別の募集項目](../../apps/web/progress/measurementRequests.ts)を掲載。武器名やスキルIDで検索、属性・確認場所・優先度で絞り込める。新たな実測で解決した項目は削除または条件を限定する。記録のアップロードやゲームへの通信は行わない。
- カタログの「武器スキル一覧」は[スキル辞書](../../data/catalog/weapon-skills.v1.json)を本家ID別に表示。計算への接続、登録値、検証状態、出典、参照武器を確認できる。募集から `/progress.html?skill=277` 等で対象を開ける。両画面は読取専用の `GET /api/catalog/weapon-skills` を利用する。

### 単発計算

[通常攻撃リクエスト](../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts)の任意項目 `weaponSkillState` に、その攻撃者の現在の状態を指定する。例として `{"phase":"incoming","tookDamage":true,"stacks":{"475":2}}` は、反逆の氷刃が有効な水キャラで現在の2累積を攻撃に反映し、被ダメージ後の候補として3累積・3ターンを `weaponEvents` に返す。返却した候補は同じ計算に再加算しない。

- [状態と発動条件](../../packages/calculator/weapon/weaponSkillEvents.ts)の `phase` はターン開始、アビリティ、攻撃開始、通常攻撃、被攻撃、回避、ターン終了のいずれか。累積は現在有効な回数。無被ダメージは `tookDamage: false` の明示が必要。回復上限補正は合計の指定で自動計算を上書きできる。
- 37は武器Lv100以下・SLv10・`healingType: true` に限り回復性能10%を返す。Lv101以降には転用しない。2590はメイン主人公の `phase: "ability"`・`ability: "safe-haven"` で弱体耐性20%低下180秒・命中率50%低下3ターンを返す。両方とも下書き。
- 弱体成功率536・620・921は集計まで。1060は `foes`、1834は `fullMoon` が必要。3033は闇属性・メインLv250・1〜4ターンかつ連撃超過量がある場合を採用。確定TAは付与しない。
- [回帰テスト](../../tests/unit/calculator/weapon/weaponEvents.test.mjs)で発動・不成立、装備位置、累積上限、ターン・HP・武器Lv境界、募集とカタログIDの対応を検査する。

### 未確認・要検証事項

単発計算導入時点では、戦闘画面での自動発動、確率抽選、次ターンへの持ち越し、追加hitのダメージ合算、HP・ゲージ・弱体の自動更新は対象外。戦闘リクエストの主人公の状態は他の攻撃者に転用しない。公開資料のみの数値、同一IDでの最大値採用、反逆の系列内転用、1060の通常枠、3033の超過量0時の扱いは暫定。

## 天来・赤熱・ヴァリュアブル・極技の4件（2026-12-27）

2026-12-26〜27に二次資料を照合。4件の数値・重複判定は下書き。[辞書](../../data/catalog/weapon-skills.v1.json)の本家IDを[効果解決](../../packages/calculator/weapon/weaponEffectResolver.ts)に接続し、[回帰テスト](../../tests/unit/calculator/weapon/activeWeaponSkills.test.mjs)で確認。先制の結界の実測は[先制バリア](#先制バリア)を参照。

### 1832・1833 新世界の礎

メインなら育成途中も対象。サブはLv150以上、凸数が分かる場合は4凸以上。変化前の別IDは未照合。対応属性のEX攻刃特大は天来・赤熱の有無に関係なくSLv1/10/15/20で9/18/23/25.5%。加護対象外。重複入力時は同一IDの同じ効果を最大1つに制限する。

- 1832 [戦車と星の希望](https://gbf.wiki/Shooting_of_The_Star)は[ショット・オブ・ザ・スター](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/245162)。光属性の攻撃者自身が天来中なら通常攻撃に20%追撃。サポアビA枠で虚詐・ブロウ等と打ごとに最大値を取る。単発計算では `battleEffects.divinity`、戦闘では主人公と `characters[].divinity` を分ける。
- 1833 [力と悪魔の誘惑](https://gbf.wiki/Kiss_of_The_Devil)はキス・オブ・ザ・デビル。敵が赤熱中（`battleEffects.enemyRedHeat`）なら火属性の与ダメージに敵最大HPの1%、最大50,000を加算。[武器スキルA枠](https://gbf.wiki/Supplemental_Damage)で約定・果断等と合計100,000まで。通常・追撃・アビ・奥義の対応済みの各hitに適用する。火傷では発動しない。
- どちらも状態の有無を入力する。天来・赤熱の自動付与と残り時間の管理、天来自体のTA率・被ダメージ補正、赤熱の継続ダメージは対象外。

### 1954 ジェイド・ヴァリュアブル

[輝剣クラウ・ソラス・ディオン](https://gbf.wiki/Claíomh_Solais_Díon)は風属性の各キャラについて自身を含め15種類以上で発動。[効果量](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/381454)は1本ごとにEX攻撃40%、防御25%、特殊枠のダメージ上限7%。SLv・加護による増幅なし。複数本で加算し、特殊枠は合計20%まで。

[効果文による種類の比較](https://ameblo.jp/shynyleaf/entry-12781791569.html)を参考に、解放・SLv・加護等を解決した候補を対象者と属性で絞り、効果文を正規化して集計。効果文欠落時はIDを使う。複合スキルは1種類。通常・方陣も同じ文なら1種類。覚醒・AXは数えない。未登録効果、個別の戦闘条件や本家の表示単位により誤差があるため、結果の `activeWeaponSkillTypes` とWeb内訳で推定と指定を区別する。本家のキャラ別「発動中のスキル」を確認できたら `battleEffects.activeWeaponSkillTypeCount` または戦闘の `characters[].activeWeaponSkillTypeCount` を優先する。指定時も代表ID列は自動推定の内訳。

### 2228 神光の極技

[光の終末](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/147762)の絶対否定の剣（1040017000）か永遠拒絶の剣（1040017100）で `skill3Id: "2228"` を明示した場合に虚詐と入れ替える。未指定は従来の虚詐。超越済み（凸数不明ならLv201以上で推定）の先頭の終末のみ。光の通常・方陣・禁呪を別々に判定し、いずれかの対象加護が280%以上で発動。系統間の合算なし。

[窮理のペンデュラム](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/433002)と[終末の神器](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/146896)に基づき、光属性にEX攻撃40%、共通上限7%（邪等と合計20%まで）、アビ上限30%（通常のアビ上限枠と別）、アビ与ダメージ10%（減衰後の割合補正）。SLvや超過加護で増えない。アーマーブレイク予測と自動アビで同じ特殊枠を参照し、奥義にアビ専用分を加えない。

### 未確認・要検証事項

- 1832は天来の有無と虚詐・ブロウ併用時のTA各打。1833は赤熱前後の低HP敵での端数と、約定併用時の各hit。
- 1954は14種・15種の本家表示と武器構成、特に異なるIDが同じ表示になる組合せ。2228は第3スキル選択済みの光終末と加護279%・280%前後、アビ上限・与ダメージの内訳。今回の4件に実測済みの数値はない。

## 連撃・技巧系11件（2026-12-26）

[本家ID別明細](../research/effect-inventory/skills.csv)の分類名を使用。今回はDA・TAと付随効果が対象で、独立した技巧の追加はない。以下は2026-12-26参照の二次資料に基づく下書き。[回帰テスト](../../tests/unit/calculator/weapon/conditionalMultiattack.test.mjs)には合成入力を使い、新規のゲーム内実測は行っていない。

| ID | 武器と発動条件 | 採用値と重複 |
| --- | --- | --- |
| 493 乱気の疾駆・壱 | [青竜髭刃](https://gbf.wiki/Qinglong_Manewhip)の編成1番目を風主人公と解釈。サブ可 | [SLv15でTA7%・通常加護対象](https://kikumarogaming.com/granbluefantasy-qinglong-manewhip/)。攻撃減少は通常・方陣・禁呪・EXの積から0.15を引き、加護なし。[四象の同名制限](https://kamigame.jp/グラブル/武器/index-四象武器.html)で重複武器の両スキルを除外 |
| 842 古今無双の烈拳 | [梵天添甲](https://gbf.wiki/Brahma_Gauntlet) Lv120メイン、格闘得意 | DA15%。属性制限なし |
| 962 魔蛇の凶牙 | [メドゥシアナ★ステッキ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/93165) Lv120、主人公のみ。サブ可 | [TA大・石化無効](https://kikumarogaming.com/granbluefantasy-medusiana-staff/)。TA数列は全段階推定。石化無効は `otherWeaponSkills.petrificationImmune` に集約し、弱体耐性には足さない。敵の石化付与行動は未実装 |
| 998 ゼロ・トゥ・ヒーロー | [ヒロイックボウ](https://gbf.wiki/Heroic_Bow) Lv120、弓得意。サブ可 | [SLv15でTA7%](https://kikumarogaming.com/granbluefantasy-heroic-bow/)。属性制限なし |
| 1007 好機到来II | [フライクーゲル](https://gbf.wiki/Freikugel) Lv150メイン、主人公のみ。[ブレイクまたは強襲](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/75355) | 確定TAと敵最大HP2%（切り上げ、最大10万）。[武器加算A枠](https://gbf.wiki/Supplemental_Damage)を約定・クラフト・誓約等と共有。通常・追撃・既存アビリティ・奥義経路で合算。変化前の好機到来は対象外。確定TAは率に足さず、オーバースキルの超過量を増やさない |
| 1337 不可侵楽園 | [ニーベルン・グラス](https://gbf.wiki/Nibelung_Glas) Lv120メイン、土キャラ自身が水属性ダメージカット中 | [DA30%](https://kikumarogaming.com/granbluefantasy-nibelung-glas/)。常時軽減スキルからカット状態を推測しない |

493・998のSLv1〜14、962のSLv1〜15は[三手大の数列](../../data/catalog/weapon-skill-rate-tables.v1.json)（SLv1・10・15で1.2・5・7%）を暫定流用。表IDの `magna-trium-large` と加護判定は独立。842・1337はSLv非依存、493以外は加護なしと仮定。武器枠は[DA・TA各75%](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/286156)まで加算。962・998は複数本も率を加算する想定。対象の得意武器はジョブまたは登録キャラのいずれかの得意武器と一致すれば1回適用する。

### 実測値のみ計算する5件

すべてLv120以上のメインで発動。対応する武器の `multiattackObservation` に `skillId`（文字列）、`skillLevel`、`doubleAttackRatePercent`、825のTAは `tripleAttackRatePercent` を指定。単位はパーセントポイントで当該スキル単独の増分。ID・SLv不一致、未入力の率は計算から除外し、一部接続の警告を残す。

| ID | 対象 | 追加条件 |
| --- | --- | --- |
| [808 竜穿の一撃](https://gbf.wiki/Ascalon) | 主人公DA | なし |
| [825 雷迅卿の剣技](https://gbf.wiki/Hauteclaire) | 主人公DA・TA | なし |
| [833 叛逆の烽火](https://gbf.wiki/Shadow_Viperlance) | 主人公DA | 敵が暗闇 |
| [1064 夢へのトビラ](https://gbf.wiki/Melodic_Sphere) | 味方全体DA | 敵が魅了 |
| [1127 日輪の御導き](https://gbf.wiki/Starblaze_Rings) | 主人公DA | フレア発生中 |

戦闘条件は `battleEffects` の `enemyBlinded`、`enemyCharmed`、`flare`、`enemyInBreak`、`enemyOnslaught`、`waterDamageCut` を明示する。ターン中の付与や解除の自動判定は行わない。水属性カットは単発なら攻撃者、ターン計算では主人公と仲間の `characters[].waterDamageCut` を区別する。キャラの武器分は `characterWeaponRates` へ出力し、戦闘側で手入力済みの実効DA・TAには加算しない。新しい入力は計算リクエスト用で、専用の画面入力欄はない。

### 未確認・要検証事項

1. 808・825・833・1064・1127はSLvとDA・TA差分。前2本は未所持と連絡済み。条件付きは発動前後を比較し、表示がなければ未確認を維持する。
2. 962はSLv別TAと複数本、493・998はSLv15未満、842・1337はSLv依存と加護有無。493は主人公が別属性の場合と攻撃減少位置も照合する。
3. 1007はブレイク・強襲時の低HP敵への加算、約定併用、追撃・アビリティ・奥義への適用を照合する。

## 与ダメージ倍率・加算8件（2026-12-26）

[スキル辞書](../../data/catalog/weapon-skills.v1.json)の本家IDと[装備枠](../../data/catalog/weapons.v1.json)を照合。資料は2026-12-26参照。いずれも下書きで、今回の新規実測はない。8件ともSLv・加護で効果量を変えない。[回帰テスト](../../tests/unit/calculator/weapon/hitOrderSkills.test.mjs)は合成入力を使用。

| ID | 対象と条件 | 効果 |
| --- | --- | --- |
| 1554 白の誓約 | [ル・オー・ホーン](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/218580) Lv150、光キャラ | 通常攻撃の2・3・4打目に最大3万・6万・10万 |
| 1754 瑞風の誓約 | [第八綿羊行刃](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/219458) Lv120、風キャラ | 同じ順で最大2万・5万・10万 |
| 2049・2050・2051・2052・2054 威烈 | [ドラゴニックウェポン・オリジン](https://gbf.wiki/Draconic_Weapons) Lv200、第2スキルが冥烈のテルマ、順に火・水・土・風・闇キャラ | [無属性の敵に与ダメージ10%UP](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/190264) |
| 3005 裂天の鋒芒 | [ロムフェーヤ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/366910) [Lv230](https://kamigame.jp/グラブル/武器/index-ルミナスシリーズ.html) メイン、風キャラが同ターンの攻撃フェーズで2回目以降の攻撃行動 | 通常攻撃に最大5万。敵最大HPの1%・武技と合算10万は推定 |

- [白](https://gbf.wiki/Lu_Woh%27s_Horn)と[瑞風](https://gbf.wiki/Eighth_Point_of_the_Flock)は[武器の与ダメ加算A枠](https://gbf.wiki/Supplemental_Damage)。1打目は加算なし。同種複数本は打順ごとに上限を足し、約定・果断などと合算で10万か敵最大HPの1%の小さい方まで。クリティカル時はクラフト込みで残りを求める。端数は既存処理に合わせてHP側を切り上げ、HP未入力時は上限値。通常攻撃本体と各追撃に倍率適用後に加算する。
- [通常攻撃の計算](../../packages/calculator/damage/normal/normalAttackSkillFrames.ts)と[戦闘画面](../../apps/web/battle/simulation.ts)では分割前の打順を使う。追加hitはDA後を3打目、TA後を4打目と仮定。単発予測は初打基準で、`multiattackSupplements` に2〜4打目の差分を返す。裂天は同じ打順でも行動ごとに判定し直す。単発リクエストは `battleEffects.attackActionNumber`（省略時1）、戦闘は行動者ごとに実際の順番で上書き。再行動の付与やLv250で強化された別効果の追加hitは対象外。
- 威烈は通常・追撃・対応済みのアビリティ・奥義の減衰後補正に加算。無属性敵の入力は計算機の `enemy.elementCode = "7"`（本家コード未照合）。[クリティカル対象](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/questions/show/246865)に含める。有利相性の攻撃補正や通常の天司祝福は付かない。破壊属性の追撃は敵の実属性で威烈を判定。ドラポンは編成順の先頭1本だけ第2スキルを採用し、`skill2Id` 明示時は登録例より優先。黒の結界1452と排他。別属性の威烈や未登録の選択は除外し、光のIDは推測登録しない。

### 未確認・要検証事項

1. 裂天はLv230〜249で同一キャラの初回・再行動の本体と追撃を比較。敵最大HP500万未満、約定10万到達、通常攻撃専用加算併用の差分があるとHP係数と共有枠を切り分けられる。
2. 誓約はDA・TA直後の追加hitと分割追撃、敵最大HPが低い場合の複数本・クラフト併用を確認する。
3. 威烈は無属性相手でのテルマ有無と他の与ダメージUP・破壊属性追撃の併用を比較する。受信済みの敵属性値も照合対象。

## HP連動3件（2026-12-26）

[武器スキル辞書](../../data/catalog/weapon-skills.v1.json)の本家IDと[武器別スキル枠](../../data/catalog/weapons.v1.json)を照合。下記は2026-12-26参照の二次資料と既存記録を使った下書き。[回帰テスト](../../tests/unit/calculator/weapon/hpLinkedSkills.test.mjs)は合成データでの検査で、今回のゲーム内実測はない。

### 727 グラディウス・プレナム

[オメガスウォード](../../knowledge/weapons/omega/omega-ssr-sword.md)（1040011900）の第1スキル。属性、装備位置を問わず、得意武器に剣（武器種ID 1）を持つ本人だけに適用する。主人公はジョブ、仲間は既存キャラプロフィールの得意武器から判定。得意武器不明の仲間には適用しない。取込時は第1枠を skill1Id に保持。別IDの明示時は727を警告付きで除外、未指定時は辞書の登録構成を使用。第2・第3枠は独立。

[Ultima Weapons](https://gbf.wiki/Ultima_Weapons)と[GameWithの共通ガフスキー表](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/75403)の一致する基礎値を採用。いずれも加護対象外。[きくまろの表](https://kikumarogaming.com/granbluefantasy-weaponskills2/)は攻撃20%・HP10%と記載し、対応SLvが不明。今のSLv別の基礎値には採用していない。

| SLv | EX攻刃 | 最大HP | 通常渾身（HP100%時の概算） |
| --- | ---: | ---: | ---: |
| 10 | 15% | 10% | 13.13% |
| 15 | 20% | 15% | 17.79% |
| 20 | 25% | 20% | 20.40% |

[渾身の式と係数](<https://kamigame.jp/%E3%82%B0%E3%83%A9%E3%83%96%E3%83%AB/%E3%82%B2%E3%83%BC%E3%83%A0%E7%9F%A5%E8%AD%98/%E3%82%B9%E3%82%AD%E3%83%AB-%E6%B8%BE%E8%BA%AB.html>)を[既存処理](../../packages/calculator/damage/normal/hpDependentAttackCalculator.ts)へ接続。HP率を0〜100の値 h、SLvを L とし、L≦15では s = L、以降 s = 15 + 0.4 × (L − 15)。h≧25では 2.1 + (h / (53.7 − s))^2.9 %、25%未満は0%。SLv1〜20に適用。基礎2項目は上表以外のSLvで警告し、渾身だけを残す。[複数編成の報告](https://tkgranblue.com/archives/720)から同一727は効果別最大値を採用。異なる通常渾身とは同枠加算。別種オメガとの組み合わせは未確認。

### 913 シャル・ウイ・デュエル

[タンザナイトブレイド](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/86846)（1040908800）の第2スキル。Lv120以上のメイン装備、主人公のみ。[海外Wiki](https://gbf.wiki/Tanzanite_Blade)でもHP依存という記述までで係数を確認できなかった。メインは1本なので同名の複数加算はない。加護なし、奥義ダメージ枠への加算（合算120%まで）を実測入力用の仮説とした。

自動曲線は未接続。計算機編成の対象武器に任意の `chargeDamageObservation` を指定できる。項目は `skillId`（文字列の913）、`skillLevel`（SLv）、`hpPercent`（主人公の残HP率）、`amountPercent`（このスキル単独の差分）。SLvとHP率が両方一致するときだけ[奥義ダメージ集計](../../packages/calculator/weapon/otherWeaponSkillCalculator.ts)に反映する。未指定・不一致時は寄与なし。補間、上限への加算、他キャラへの転用はしない。実測値があっても自動算出の未対応警告は残す。タンザナイトブレイド4凸Lv120以上は[特大表記](https://gbf.wiki/Tanzanite_Blade)と他の4凸特大武器の例から5倍・固定4000を仮定。倍率・減衰要実測。奥義後の連撃と回避強化は未反映。

### 1530 アストラル・ピアースII

[ロンゴミニアド](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/187441)（1040213700）の第2枠はLv120から変化前をメイン限定で適用し、Lv200からサブも対象。光属性の攻撃者本人の残HP率を使う。加護・SLvに依存しない。[海外Wiki](https://gbf.wiki/Rhongomyniad)でも最小10%、最大50%、終末・オメガのβと非加算を確認。

中間値の式は不明。0%と100%を端点と仮定し、10 + 0.4 × h % で暫定補間する。HP率25/50/75%で20/30/40%は推定。これを[既存のβ枠](../../packages/calculator/weapon/weaponDamageCaps.ts)で比較し最大1件を採用し、他のアビ上限と合算して100%で制限する。HP0%は補間端点であり、戦闘不能者の攻撃は生成しない。

### HP連動3件の実測候補

1. 913はLv120以上のメイン装備時、武器Lv、SLv、主人公のHP率とこのスキル単独の奥義ダメージUP。HP100%、75%、50%、25%付近。加護、他の奥義ダメージ補正、上限到達の有無も分かれば記録する。
2. 1530は終末・オメガβなしで光キャラ本人の残HP率とアビ上限の変化。HP75%、50%、25%と最低HP付近。特にHP50%で30%か、一定区間で頭打ちかを確認する。
3. 727はSLv10・15・20以外の既存個体で剣得意のEX攻刃とHP上昇量。複数本の記録や、SLv20でHP25%前後の渾身の表示も参考になる。

## 共通・通常・複合上限12件（2026-12-26）

[武器辞書](../../data/catalog/weapons.v1.json)の17本と[スキル辞書](../../data/catalog/weapon-skills.v1.json)の本家IDを照合。以下は2026-12-26に参照した二次資料に基づく下書き。全12件とも加護とSLvに依存しない。[回帰テスト](../../tests/unit/calculator/weapon/conditionalCaps.test.mjs)で判定を検査。実機未照合。

| 本家ID | 効果・条件 | 重複処理 |
| --- | --- | --- |
| 1320 [理外の美少女](https://gbf.wiki/Only_for_a_Cutie) | [オンリー・プリティ・ガール](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/158977)Lv120以上をメインにした全員。クリティカル成立時のみ上限+5% | 通常の上限20%と別加算する仮説。複数の技巧が発動しても1回 |
| 1527 [アストラル・スラストII](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/187440) | 水、敵弱体数5以上で通常上限+10% | α |
| 1528 [アストラル・アーツII](https://gbf.wiki/Yggdrasil%27s_Bough) | 土、攻撃者の強化数×10%、最大アビ上限+50% | β |
| 1529 [アストラル・エコーII](https://gbf.wiki/Innocent_Love) | 風、攻撃者の強化数×1%、最大通常上限+10% | α |
| 1531 [アストラル・クローII](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/187437) | 闇、DA・TAのとき通常上限+10%。分割や再攻撃の回数は数えない | α |
| 1957〜1962 [セフィラマキシ](https://gbf.wiki/New_World_Foundation_Weapons) | 火・水・土・風・光・闇。初期からアーカルム内で同属性の上限+20%。Lv200から全エリアでさらに+5% | [エリア分は同属性で非加算](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/245163)。[5%は邪等と共通の20%枠](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/245162)。異なる礎武器の5%同士は加算と仮定 |
| 2208 [アルファ・リベレイション・ルベルII](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/146896) | 全属性。Lv120から超越前の通常上限+10%。[Lv210から](https://www.nanka-yoshi.com/post_2270)DA・TA各+2.5% | 通常上限のみα。DA・TAはそれぞれ独立、同名非加算 |

[アストラル](https://gbf.wiki/Astral_Weapons)はLv120〜199はメイン限定の変化前を同じ枠で扱い、Lv200でサブ解禁。登録された終末第2枠は skill2Id で2208・2209・2210を選択可能。未指定時は武器辞書の登録例。未知の指定は警告して除外。2209のアビ上限と戦闘時の命中補正は別々に集計する。

[α・βの競合処理](../../packages/calculator/weapon/weaponDamageCaps.ts)は攻撃者の属性と各条件を解決後、通常上限とアビ上限それぞれで最大1件を残す。ほかの通常・アビ上限と加算後、[通常20%、アビ100%の合算上限](https://gbf.wiki/Damage_Cap)を適用。セフィラマキシのエリア分とクリティカル限定分はオーバースキルの余剰に含めない。

単発計算の battleEffects に arcarum、enemyDebuffCount、buffCount、normalAttackCount（1〜3）を追加。省略時はエリア外、各0個、単発。戦闘では実際の連撃回数を採用し、主人公の強化数と前衛の characters[].buffCount を分離。エリア・個数はAPI明示値で、状態一覧からの自動集計や専用の画面入力は未対応。1320は通常と追撃、既存の奥義・自動アビ計算でクリティカルを解決した場合に減衰前の閾値に反映。非クリティカル前提のアーマーブレイク予測、CBには付けない。

### 上限12件の実測候補

1. 同属性の異なるLv200礎武器2本。アーカルム内外の上限表示を各1本と2本で比較。ほかの上限補正がなければ通常5→10%、エリア内25→30%と予測。
2. オンリー・プリティ・ガールLv120以上メイン。邪等の通常枠が20%に届いた編成で、クリティカル有無と減衰付近の本体・追撃値。別枠加算と適用範囲を判別。
3. 終末αまたはβと対応アストラル併用。強化数と弱体数、DA・TA、上限表示が分かる記録。上限が競合してもLv210以上のαの連撃補正が残るかを確認。

## 追撃・分割、先制バリア、奥義・CBの29件（2026-12-26）

本家IDの[武器スキル辞書](../../data/catalog/weapon-skills.v1.json)と[武器別スキル枠](../../data/catalog/weapons.v1.json)で44本を照合。参照日は2026-12-26。下記は二次資料から採用した下書きで、全29件を[回帰テスト](../../tests/unit/calculator/weapon/chainAndPursuit.test.mjs)の対象系列に含めた。登録分接続は全SLvや全武器奥義の実装を意味しない。

### 追撃と分割

[攻撃順ごとの判定](../../packages/calculator/damage/normal/weaponAttackSequence.ts)を単発予測と戦闘の行動生成で共有。追撃の割合は加護・SLv非依存。[襲刃](https://gbf.wiki/Weapon_Skills#Deathstrike)は同系列で合算し50%で制限後、サポアビA枠の他の候補と比較。各打で最も高い1件を選ぶ。同率でも1本分。アビリティ追撃と破壊属性追撃は独立。

| skill_id | 発動条件 | 採用値 |
| --- | --- | --- |
| 1361、1496〜1499 | [ブロウ](https://gbf.wiki/Category:Blow_Skill_Weapons)は闇・水・土・風・光の各属性でTAの3打目だけ | 20%。1496・1498はLv120、1497は第一子行鞭、1499はホープナックルのみLv120。その他は初期から |
| 1526 | [ソル・レムナント](https://gbf.wiki/Sol_Remnant)はLv120でメイン、Lv200でサブにも適用 | 火属性のTA全打に10%。Lv120〜199は同じ枠の変化前を再現 |
| 824、1155、1503 | [ローエングリン](https://gbf.wiki/Lohengrin)はLv120メイン主人公で恐怖、[ピンキーニードル](https://kikumarogaming.com/granbluefantasy-pinkie-needle/)はメイン主人公で魅了、[ハント](https://gbf.wiki/Weapon_Skills#Hunt)はトレハンLv1以上の敵に風属性キャラ | 各10%。battleEffects の enemyPetrified、enemyCharmed、enemyBountyLevel を明示した場合だけ。自動付与や残り時間は扱わない |
| 1726 | [虚詐のチェイン](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/284624)はLv200以上の登録済み第3枠。異なる skill3Id 指定時は除外、未指定時は辞書の登録構成 | 自属性20%、奥義ゲージ上昇量−100% |
| 1929 | [ロムフェーヤ](https://gbf.wiki/Rhomphaia)はメイン主人公 | 確定TA、各打3分割、ゲージ上昇量−35%。超越後の別効果、別IDの追加hitは今回の対象外 |
| 2471 | [アリトリエ](https://gbf.wiki/Aertire)はLv120メイン主人公 | 1/2/3打目を各1/2/3分割。TAを保証しない |

単発予測の表示は初打基準。可変時には weaponSwings とTAの注記を付ける。戦闘ではDA・TAの各打を分割し、追撃と固定与ダメージを各分割に適用。既存のジョブ分割と競合する場合は大きい回数を暫定採用。対象は現在の単体敵。複数敵への振り分けは未対応。追加攻撃は3打目に含めない。通常ゲージの計算は下記の奥義ゲージ上昇量を参照。先行奥義のゲージ供給にも適用。即時100%化や開幕ゲージは維持。

### 先制バリア

[開幕処理](../../packages/calculator/damage/common/battleHpCalculator.ts)で274水・275土・277光・278闇を各メンバーの属性で絞る。メイン・サブとも加護なし。同属性で最も枠番号の小さい1本のバリアを開始時に付与し、ターン制限なし。消費・上書き・再開には既存の戦闘状態を使い、毎ターン再付与しない。

2026-12-27に提供された武器詳細・編成・戦闘開始の受信済み応答で本家ID、名称、効果文と主人公の開幕耐久値を照合した。[回帰テスト](../../tests/unit/calculator/weapon/chainAndPursuit.test.mjs)は以下の6例と逆順入力、消費後の非再付与を含む。

| 枠1 | 枠2 | 枠3 | 開幕耐久値 |
| --- | --- | --- | ---: |
| ミトロンの籠手（277）Lv1・SLv1 | なし | なし | 300 |
| 星屑の聖杖（274）Lv40・SLv10 | なし | なし | 1,000 |
| ミトロンの籠手（277）Lv150・SLv15 | なし | なし | 1,250 |
| ミトロンの籠手 SLv1 | ミトロンの籠手 SLv15 | なし | 300 |
| ミトロンの籠手 SLv15 | ミトロンの籠手 SLv1 | なし | 1,250 |
| 黄龍拳 Lv200・SLv20 | ミトロンの籠手 Lv1・SLv1 | ミトロンの籠手 Lv150・SLv15 | 300 |

277の枠1・2入れ替えでは枠1の値になり、黄龍拳メインでは枠2の300になった。編成全体で対象となる最初の枠を優先する。サブ同士の逆配置や他属性・別武器への適用は未実測。SLv判定より先に武器を選び、先頭のSLvが未対応なら警告し後続の値は使わない。実測した3組だけを辞書の効果単位で検証済みとした。ほかの同系統にはSLv1で300、10で1,000、15で1,250を暫定適用。その他のSLvは未補間。

[GameWithのミトロンの籠手](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/94212)と[国内効果量表](https://kikumarogaming.com/granbluefantasy-weaponskills/)がSLv10で一致し、15は国内表を参照。[海外Wiki](https://gbf.wiki/Weapon_Skills#Preemptive_Barrier)はSLv1で300、10で900、15で1,350と記載し、掲載式と表の間にも差がある。今回の実測ではSLv1は海外表、10・15は国内表と一致した。

### 奥義・チェインバースト

数値はSLv1/10/15の順。奥義とCBは別枠。各ダメージ120%、各上限100%まで武器分を加算。英傑には対応する通常または方陣加護を適用。代表点の間は未補間。

| スキル | 奥義ダメージ / 上限 | CBダメージ / 上限 |
| --- | --- | --- |
| [英傑大](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/326448)1171・1172・1176、[方陣英傑III](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/452197)1738 | 5.5/10/12.5%、1.2/4.8/6.8% | 3/12/14.5%、1.2/4.8/6.8% |
| [英傑中](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/476056)1331 | 2.5/7/9.5%、0.8/3.5/5% | 1.8/9/11%、0.8/3.5/5% |
| [チェインフォース](https://gbf.wiki/Weapon_Skills#Chain_Force)783 | なし | 全属性、加護なし。4/40/50%、2/20/30%。SLv20は60%、40% |
| [黄龍槍](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71816)610 | メインのみ光キャラ各20%、奥義封印無効。加護・SLv非依存 | なし |

[チャージ・オブ・ソード](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/392822)（1994）はLv120以上。全属性で自身を含む剣1本につき奥義ダメージ5%、通常の奥義上限3%、奥義特殊上限1%。[剣5本まで](https://gbf.wiki/Siete_Sword)をスキルごとに数え、複数本では加算。各合算上限は120%、100%、30%。加護、SLvに依存しない。

[テル・イブラームII](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/366914)（3031）は[エレシュキガル](https://gbf.wiki/Eresh)のLv220以上、メイン装備の主人公のみ。開幕ゲージ+100%と1〜3ターン終了時の即時発動可能を各1回。Lv250の武器IDによる同じ処理を置き換えた。変更前の2ターン版は対象外。武器奥義自体の対応はLv250に限る。

[CB計算](../../packages/calculator/damage/common/chainBurst.ts)は[検証記事](https://resoleil.hatenablog.com/entry/2020/08/06/201436)に基づく。最初の最大4回の奥義本体を合計し、2/3/4チェインでそれぞれ1/4、1/3、1/2を掛ける。先頭奥義と敵の属性相性（有利+50%、不利−25%）とCBダメージ倍率を反映し、[専用減衰表](../../packages/calculator/damage/common/damageAttenuationCalculator.ts)にCB上限だけを適用して切り上げる。大事なもの等の chainBurstPerformancePercent は武器上限の後に両枠へ加算。通常上限、奥義追撃、独立乱数は加えない。

ターンAPIは計算済み奥義が2件以上のとき範囲を返す。Webではそのターンに選ばれた実際の奥義本体の値から1回だけ計算して敵HPへ反映。現行の奥義本体は対応メイン武器と浴衣イルザ。3、4チェインは関数単体で確認。黄龍槍はスキル集計と主人公の封印入力（protagonistCharge.sealed）に対応。白召刃そのものは未収録。

### 奥義ゲージ上昇量

| skill_id | 条件 | 上昇量 |
| --- | --- | --- |
| 498 [軍師の気構え](https://gbf.wiki/Dainsleif) | Lv120以上、主人公のみ、サブ可 | +7% |
| 1004 [胡蝶の剣舞](https://gbf.wiki/Venustas) | Lv120以上、メイン主人公のみ | +10% |
| 1880 [斬姫の如く](https://gbf.wiki/Onikiri_Yasutsuna) | Lv120以上、メイン主人公のみ | +50% |
| 1810 [フルゴル・エーラーティオ](https://gbf.wiki/Ultima_Weapons) | Lv200以上のオメガスウォードの第3枠、全員 | +10% |

上記は加護・SLv非依存。1810は武器記事にLv1とあるが、第3枠の解放条件Lv200を優先。ゲームには既定の第3スキルがない。計算機では skill3Id 未指定時に武器辞書の登録例を使い、異なるIDを明示した場合は除外する。

通常攻撃と先行奥義からのゲージ供給に反映する。対象はゲージ処理のある主人公と浴衣イルザ。上昇量は虚詐などの低下量と加算し倍率の下限は0。上昇時は[各打で切り上げ](https://greatsundome.hatenablog.com/entry/2015/10/02/012645)。通常攻撃は分割前の各打10/12/15に適用し、[固定ボーナス](https://gbf.wiki/Charge_Bar_Gain_Boosted)は補正後に加える。正味で低下する時は暫定で従来の合計後切り捨てを維持。被弾・カウンターへの補正、同名複数と低下時の丸めは未検証。

### 追撃・バリア・奥義の実測候補

1. 先制の結界は277の枠1・2、枠2・3で装備枠順と一致。追加確認の候補は他属性・別武器の重複、SLv2〜9・11〜14の開幕耐久値。
2. アリトリエLv120以上とイエロー・ブロウ併用のTA、またはロムフェーヤとランサー・オリジン併用。各打の本体・追撃hit数と攻撃前後のゲージ。ジョブ分割との優先関係と端数確認用。
3. 英傑またはチェインフォース装備時の2〜4チェイン。各奥義本体の表示値、CB表示値、先頭と敵の属性、加護とCB補正。上限付近の丸め、5回目以降の扱いを確認したい。
4. ヘルデンヒュムネとイエロー・ブロウ、または虚詐とブロウの併用時に、武器Lv・SLv、加護量、TA各打の追撃数と値。恐怖・魅了追撃との共存記録も参考になる。
5. ダーインスレイブの1本・2本や虚詐との併用時のSA/DA/TA前後のゲージ。主人公のジョブと固定ゲージボーナスの有無も必要。

### 今回の対象に関連する未接続分

- 913は[HP連動3件](#913-シャルウイデュエル)で実測値の集計を接続。自動曲線は未確認。
- 1832は[戦車と星の希望](#18321833-新世界の礎)に接続済み。天来の自動付与は未対応。
- 1755と2354はターン終了時の刻印・火傷条件によるゲージ供給、2428は敵CT依存の累積奥義性能。各条件の戦闘状態は上記の各実装で管理する。

## 血怒と未接続67件（2026-12-26）

本家 skill_id で[カタログ](../../data/catalog/weapon-skills.v1.json)から解決。新規53件と大地の血怒が登録分接続、回避カウンター14件は集計までの一部接続。以下の二次資料はすべて2026-12-26参照。107本・110枠のうち解放Lv記載は47枠。武器ごとの解放条件は[保存済みWikiの同一武器ID・同一枠](../../data/sources/weapons/wiki-catalog.v1.json)とも照合。実機確認の記載がある箇所以外は下書き。[回帰テスト](../../tests/unit/calculator/weapon/bloodrageAndSupplemental.test.ts)で計算・条件を確認。装備できる全段階や実測との一致を保証するものではない。

### ヘルデンヒュムネと関連スキル

- [ヘルデンヒュムネ](https://gbf.wiki/Heldenhymne)（1040028500）はメイン・サブとも土キャラ対象。[血怒](https://gbf.wiki/Weapon_Skills#Bloodrage)（2572）は初期から通常攻刃中・技巧中。SLv1/10/15で攻撃3/12/14.5%、技巧3.2/5/6.5%。通常加護を適用し本数加算。
- [防御の検証](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/501192)に従い、各10%の低下にSLv・加護は影響しない。被ダメージの除数は `(1 + (基礎補正 + min(武器防御,400) + 召喚石防御)/100) × (1 − 0.10 × 本数)`。属性軽減は別乗算。1〜3本で最終防御は0.9/0.8/0.7倍。4〜9本は外挿、10本以上は下限不明のため被ダメージだけ予測を保留。
- [襲刃](https://gbf.wiki/Weapon_Skills#Deathstrike)は土2578がLv120で1/2.35/3%、水2175がLv150で1.25/3.5/4.5%。各SLv1/10/15。通常加護対象、同系列加算50%上限。対象外属性には付与しない。他の未接続の同枠追撃との優先順は未検証。
- [戦技](https://gbf.wiki/Weapon_Skills#Stratagem)はLv150から土2584がSLv15で1.4%、[光2286](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/438379)がSLv1/10/15で0.5/1.4/1.8%。通常加護対象で20%まで加算。クリティカル成立時だけ減衰後の与ダメージUPに加算。通常・追撃・対応済みのアビリティと奥義のクリティカル分岐に適用。発動抽選は既存の経路に従い、非確定クリティカルを自動アビリティで新たに抽選しない。

### 固定与ダメージとHP依存

[武器別の合算枠](https://gbf.wiki/Supplement_DMG#Effect_Stacking)と[GameWithの早見表](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/255060)を参照。対象属性の攻撃者の残HP比を h（0〜1）とし、下表の値を武器ごとに算出。通常・方陣の技錬、通常の極意（大）だけ該当加護を掛ける。その他はSLv・加護非依存。各枠の合計と枠上限、敵最大HP比のうち最小値を採用。敵HP未指定は枠上限までで警告。通常本体・対応追撃・アビは各hit、対応奥義は1回。アビ・奥義の対象プロファイルは従来どおり。

| 系列とID | 1本の値 | 合算上限 / 敵最大HP比 |
| --- | --- | --- |
| [技錬](https://gbf.wiki/Weapon_Skills#Tempering) 小2010、中2012・2016、大1644・1646・1648・1649・方陣2338・2340 | SLv1/10/15で小5,500/10,000/12,500、中9,600/15,000/18,000、大11,000/20,000/25,000 | アビ20万 / 1% |
| [妙技](https://gbf.wiki/Weapon_Skills#Spectacle) 1744・1745・1747、[翠の誓約](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/302526)1552、[至妙](https://gbf.wiki/Weapon_Skills#Marvel)1867 | 妙技・翠10万、至妙5万＋10万×(1−h) | アビ20万 / 1% |
| [極意](https://gbf.wiki/Weapon_Skills#Crux) 大1664・1665・1668、属性1684・1685・1688、[金の誓約](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/218511)1550 | 大3万＋5,000×SLv（1〜15）、属性・金40万 | 奥義100万 / 5% |
| [洗礼](https://gbf.wiki/Weapon_Skills#Initiation)1821・1826、[慈雨](https://gbf.wiki/Weapon_Skills#Quenching)1869・1871〜1873、[黒の誓約](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/218602)1556 | 洗礼10万＋50万×(1−h)、慈雨・黒10万＋50万×h | 奥義100万 / 5% |
| [武技](https://gbf.wiki/Weapon_Skills#Maneuver)2558 | 5万 | 通常10万 / 1% |
| [剛毅](https://gbf.wiki/Weapon_Skills#Fortitude)1749〜1751・1753、[朱の誓約](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/218607)1546、[果断](https://gbf.wiki/Weapon_Skills#Persistence)1814・1816〜1819 | 剛毅・朱1万＋5万×(1−h)、果断1万＋2万×h | 約定等と共通10万 / 1% |
| [クラフト](https://gbf.wiki/Weapon_Skills#Craft)1656〜1661、[碧の誓約](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/218603)1548 | クリティカル時だけ各2万・5万。共通枠に残る差分を加算 | 約定等と共通10万 / 1% |

- 技錬はアビ上限も加算（既存合算100%）。同順に小0.7/2.5/3.5%、中1/3.2/4.5%、大1.3/4/5.5%。小2010と中2012はLv120から。代表SLvの間は未補間。
- [炎威の翼鎌](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/317299)は2026-09-21の既存記録でSLv15、両面アグニ170%ずつの表示46.2万と2hit奥義全体への1回加算を確認。今回この表示値を再現。武器固有奥義の新規実装は含まない。
- 誓約はLv150。極意・妙技・剛毅・果断・慈雨・クラフト等は同じスキルでも武器ごとに解放Lvが異なる。1871は1040315600がLv150、1040916400がLv120。条件付きの武器でLv不明なら発動しない。

### 連撃と回避カウンター

- [奮迅](https://gbf.wiki/Weapon_Skills#Surge)1852はDA・TA各5＋30×(1−h)%。[邁進](https://gbf.wiki/Weapon_Skills#Exertion)1857・1859は各5＋15×h%。加護・SLv非依存、複数加算。各75%上限と超過時の追加攻撃率に同じHPを使用。前衛の連撃率を手動指定する経路は従来どおり。
- [見切](https://gbf.wiki/Weapon_Skills#Clarity)小136・137・139、中142・144〜147・927・941、大96と、括目389・946（大）、不可侵935（小）は回避率3%ずつ、上限20%。反撃増加量のみ通常・方陣の対応加護を適用。SLv1/10/15/20で[小](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/219458)1/12/16/20%、[中](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/94212)3.2/16/23.5%（SLv20未登録）、[大](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72060)6.5/20/30/35%。[方陣括目](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/94217)のDAは0.25/2.5/3.5%（SLv1/10/15）。[不可侵](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/94218)はLv120から発動し方陣HP3/12/14%。回避判定・反撃行動は上記の武器スキルの戦闘イベントで主人公への単体攻撃に対応。

### 未確認・要検証事項

1. 見切小のSLv15はWikiの20%と個別ページの16%が相違。大も[別表](https://kikumarogaming.com/granbluefantasy-weaponskills/)の19.5/28.5%と差があり、武器別掲載値を優先。通常括目389のDAには方陣括目の値を暫定転用。
2. 複数本時の敵最大HP制限を枠ごとに適用するか、個々の武器に適用するかは低HP敵で未実測。残HPに伴う端数は与ダメ上限を切り上げ、連撃率は小数保持。与ダメ倍率と固定加算の順序は通常とアビ・奥義で既存の違いがある。至妙の敵HP比はアビ枠に準拠した暫定値。
3. 血怒4本以上の下限、戦技中の低SLv、代表点の間の技錬・襲刃、複数発動時の追撃と反撃は要実測。上記の状態を検証済みに変更しない。

### 今回の実測候補

所持済みの武器・記録に限る。スキル効果量は武器Lv・SLv、対象属性、加護合計を併記。加護なしが難しければ加護内訳が分かるものを使う。反撃倍率は表示がない場合、回避率だけから推定しない。

| 優先度 | 武器・条件 | 確認したい差分 |
| --- | --- | --- |
| 高 | ヘルデンヒュムネ Lv150、SLv1または10 | 大地の戦技のクリティカル時与ダメージUP、襲刃の追撃率。戦技中は現状SLv15のみ |
| 高 | 第八綿羊行刃 SLv15、コロッサスフィスト・マグナ SLv10または15 | 1本分のカウンターダメージUP。見切小・大の資料差を切り分ける |
| 高 | ホワイトホーク SLv1または10 | 括目によるDA率と反撃倍率。方陣から転用したDA率の照合 |
| 中 | 同じ属性の約定1本と2本、敵最大HP500万未満の記録 | 敵最大HP、通常攻撃の各hitと追撃。複数本の敵HP制限を枠単位とする仮定を検証 |
| 中 | 第十二猪行槍など技錬持ちの中間SLv（2〜9、11〜14） | アビ上限とアビ与ダメージの両方。SLv補間の根拠 |
| 中 | タァ・セネン、ウラエウスなど。残HPが最大の半分前後と1%付近 | 現HP、最大HP、DA・TA率が分かる記録。HP依存の端数を確認 |
| 低 | ヘルデンヒュムネ4本以上の既存編成 | 防御補正と同条件の被ダメージ。低下量の下限確認用 |

## 暴君・修羅III・乱舞・無双IIの4件（2026-12-26）

[武器スキル辞書](../../data/catalog/weapon-skills.v1.json)の一部接続4件について、395・1977の方陣攻刃、2915の通常攻刃、1031のDA率を追加。全4本とも第1スキルで武器Lv1からメイン・サブ共通、対応属性の味方に発動する。[武器表](../../data/sources/weapons/wiki-catalog.v1.json)の同一枠と下記の武器別資料を照合した。表は同名1本・加護なし。各列はSLv1 / 10 / 15の順で、最大4凸・SLv15。凸段階が指定された場合は3凸までSLv10を上限とする。公開資料は2026-12-26参照。

| skill_id | 武器と武器ID | 攻刃（%） | もう一方の効果（%） |
| --- | --- | --- | --- |
| 395 黒霧方陣・暴君 | [オールド・コルタナ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71756) `1040106400` | 闇・方陣 6 / 15 / 18 | 最大HP −10固定 |
| 1977 嵐竜方陣・修羅III | [ティアマトシュート・アウラ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/442643) `1040713400` | 風・方陣 6 / 15 / 18 | 開幕に最大HPの20%分のダメージ |
| 2915 霧氷の乱舞 | [絡繰刀・雲隠](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/549188) `1040918400` | 水・通常 6 / 15 / 18 | TA 1.2 / 3.45 / 4.2 |
| 1031 地裂の無双II | [刃鏡片](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/99661) `1040110600` | 土・通常 7 / 16 / 20 | DA 未確認 / 7 / 9 |

### 加護・重複・解放条件

- 攻刃は[共有表](../../data/catalog/weapon-skill-normal-attack-tables.v1.json)を各本のSLvで引き、対応する方陣または通常の加護を掛けて同枠に加算。395・1977は `magna-large`。2915は[乱舞大](https://gbf.wiki/Weapon_Skills#Fandango)とSLv25まで基礎値が一致する `normal-godmight-large` の攻撃力だけを参照し、HP効果は発生しない。1031は従来の `normal-ii` を維持する。
- [暴君](https://gbf.wiki/Weapon_Skills#Tyranny)の最大HP減少は1本10%・合算上限70%。[修羅](https://gbf.wiki/Weapon_Skills#Bloodshed)の開幕ダメージは1本20%で通常・方陣を合算し上限40%。いずれもSLv・加護の影響を受けない。修羅は戦闘最大HPを維持し、開始時の現在HPから一度だけ差し引く。1977と同じ武器の第2スキル（41）を合わせるとSLv15の方陣攻刃は18 + 14.5 = 32.5%。3本目でも攻刃は加算する。
- 2915のTAと1031のDAは神石・六竜石などの通常加護対象。同名複数・他の武器スキルを加算し、武器枠でDA・TAそれぞれ75%まで。絡繰刀・雲隠の第2スキル「水の鋭鋒」（2481）は武器Lv120から技巧とTAを解放し、TAは[鋭鋒小](https://gbf.wiki/Weapon_Skills#Spearhead)の0.18 / 1.35 / 2%に修正。SLv15の武器合計TAは4.2 + 2 = 6.2%。刃鏡片の第2スキル「土の刃界」（1037）は武器Lv150からHPと技巧を解放。いずれも対象の武器IDだけに条件を付け、武器Lv不明時は第2スキルを除外する。

### 未確認・要検証事項

- [無双IIの検証](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/100413)と[Primacy](https://gbf.wiki/Weapon_Skills#Primacy)でDA率のSLv10・15を照合。[DA率の表](../../data/catalog/weapon-skill-rate-tables.v1.json)はSLv11～14を0.4ポイント刻みで推定。SLv1～9は公開数値と実測がなく、`weapon-skill-level-unresolved` を出してDA率だけを除外する。
- 効果量・重複の追加分は二次情報による下書き。[開始HPの実測範囲](../../knowledge/mechanics/battle-start-hp.md)を拡大しない。絡繰刀・雲隠の第3スキル「霧氷の襲刃」（2175）の追撃は別IDで未接続。
- [回帰テスト](../../tests/unit/calculator/weapon/compoundAttackSkills.test.ts)で4本の主・副枠、無加護・片面・両面・対象外加護、異属性、凸制限、HP・連撃上限、解放境界、低SLvの警告を確認する。

## 方陣スキル加護20件（2026-12-26）

[辞書](../../data/catalog/weapon-skills.v1.json)で「方陣スキル加護」を未対応としていた20 ID・20本・21枠を[武器表](../../data/sources/weapons/wiki-catalog.v1.json)と照合。変更前から登録済み25効果（21枠で延べ27効果）はすべて `magna` で、対応属性のメイン加護170%で2.7倍に増えた。加護倍率を再度掛ける処理は追加していない。複合スキルの欠落、参照表、解放条件を修正し、20件から加護の未対応表示を削除。945は当時未対応だった回避・反撃行動を2026-12-27に接続した。公開資料の参照日は2026-12-26。各効果の実機照合は未実施。

表は無加護・SLv15の基礎値（%）。記載のない武器は初期から有効。メイン・サブ共通。対応属性・スキル名の接頭辞が一致するマグナ加護を加算し、同名複数も各枠に適用する。技巧は発動率を強化する。

| skill_id | 対象武器・weapon_id | 基礎値（%） |
| --- | --- | --- |
| 293 | [レヴィアンスピア・マグナ](https://gbf.wiki/Leviathan_Spear_Omega) `1040205100` | 技巧10 |
| 931 | [テュロスボウ](https://gbf.wiki/Tyros_Bow) `1040708300` | 攻刃14.5・TA2 |
| 934 | [ニーベルン・ホルン](https://gbf.wiki/Nibelung_Horn) `1040309300` | 技巧10 |
| 936 | [ラストストームブレイド](https://gbf.wiki/Last_Storm_Blade) `1040909000` | HP14・DA5 |
| 939 | [ラストストームハープ](https://gbf.wiki/Last_Storm_Harp) `1040808300` | 技巧10 |
| 942 | [ミトロンの宝剣](https://gbf.wiki/Mittron's_Treasured_Blade) `1040110400` | 攻刃12・技巧3 |
| 945 | [ミトロンの弓](https://gbf.wiki/Mittron's_Bow) `1040708400`（Lv120） | 技巧6.5・反撃ダメージ上昇23.5（回避率3は加護対象外） |
| 947 | [フォービドゥンアガスティ・リビルド](https://gbf.wiki/Forbidden_Agastia_Mk_II) `1040422300`（Lv120）、[アビスルック](https://gbf.wiki/Abyss_Gaze) `1040508900` | DA5・技巧6.5 |
| 1225 | [極神剣](https://gbf.wiki/Godsworn_Edge) `1040020600` | DA7・TA7 |
| 1571 | [スピリット・オブ・マナ](https://gbf.wiki/Spirit_of_Mana) `1040614100` | 攻刃12・技巧3 |
| 1574 | [輝羅煌閃杖](https://gbf.wiki/Coruscant_Crozier) `1040418000` | DA5・技巧6.5 |
| 1575 | [炎の柱](https://gbf.wiki/Pillar_of_Flame) `1040215200` | 技巧10 |
| 2309 | [シュヴァリエセイバー・クレド](https://gbf.wiki/Luminiera_Saber_Credo) `1040916200` | 攻刃18・TA4.2 |
| 2315 | [シュヴァリエセイバー・クレド](https://gbf.wiki/Luminiera_Saber_Credo) `1040916200` | DA3.5・TA3.5 |
| 2389 | [セレストダガー・アーテル](https://gbf.wiki/Celeste_Dagger_Ater) `1040119500` | 技巧6.5・回復上限10 |
| 2409 | [セレストセイバー・アーテル](https://gbf.wiki/Celeste_Saber_Ater) `1040916300` | 技巧3 |
| 2430 | [レヴィアンヘッド・マレ](https://gbf.wiki/Leviathan_Cranium_Mare) `1040318100` | TA2・技巧3 |
| 2436 | [レヴィアンブレード・マレ](https://gbf.wiki/Leviathan_Blade_Mare) `1040916500` | HP17・TA2.9 |
| 2455 | [世界樹の雫弦・アルボス](https://gbf.wiki/Yggdrasil_Dewdrop_Harp_Arbos) `1040816500` | TA2.9・回復上限10 |
| 2461 | [世界樹の幹甲・アルボス](https://gbf.wiki/Yggdrasil_Bark_Bracer_Arbos) `1040619000` | DA3.5・技巧3 |

### 接続・修正内容

- [刹那](https://gbf.wiki/Weapon_Skills#Celere)（942・1571）と[乱舞](https://gbf.wiki/Weapon_Skills#Fandango)（931・2309）に方陣攻刃を追加。931は[テュロスボウ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/94210)の攻刃中・TA小を別々に参照。2309のTAは三手大から乱舞大へ変更し、[同じ武器の2315と合計7.7%](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/442645)。1225は[三手大](https://gbf.wiki/Weapon_Skills#Trium)のDAを補い、DA・TA双方に既存の方陣三手大の表を適用。
- [軍神II](https://gbf.wiki/Weapon_Skills#Heroism)（936）と[鼓舞II](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/452195)（2436）に方陣HPを追加。[天賦II](https://gbf.wiki/Weapon_Skills#Precocity)（2389）と[聡慧II](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/452198)（2455）に回復上限中を追加し、既存の100%枠に合算。中のSLv11～14は回復上限が未確認のため除外し、警告を出す。2436・2455のTAは乱舞中相当、[鋭鋒](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/452194)（2430）のTAは乱舞小相当の表に修正。攻刃とHPの一部は基礎値が一致する通常表を共有し、計算枠と加護は方陣を使用。
- 947はフォービドゥンアガスティ・リビルドに限りDAと技巧を武器Lv120で解放。945は全効果がLv120で解放。いずれも該当武器Lvが不明・119以下なら適用しない。
- 945は[Resolve](https://gbf.wiki/Weapon_Skills#Resolve)と[ミトロンの弓の加護別資料](https://kikumarogaming.com/granbluefantasy-mittrons-bow/)を参照。回避カウンター発動率は固定3%を加算し上限20%。反撃ダメージ上昇はSLv1 / 10 / 15で3.2 / 16 / 23.5%に方陣加護を適用。`otherWeaponSkills.dodgeCounter` に発動率と上昇量を別々に集計し、通常攻撃には加算しない。未確認SLvは上昇量のみ除外し、解決済みの効果を維持する。

### 未確認・要検証事項

- 936は効果文がHP中。基礎値は[個別表](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/94222)と海外Wikiが一致する3 / 12 / 14%を使用。個別表のDA欄には神石対象とあるが、方陣名とWikiのOmega区分に基づきマグナ対象として扱う。
- 2461のDA小は[克己の表](https://gbf.wiki/Weapon_Skills#Restraint)に従いSLv1 / 10 / 15で0.4 / 2.2 / 3.5%を暫定採用。[武器別記事](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/452197)の0.25 / 2.5 / 3.5%と低SLvで相違する。各共有表の中間推定値は引き続き下書き。
- [回帰テスト](../../tests/unit/calculator/weapon/magnaSkillBoosts.test.ts)は全21枠で無加護、片面（メイン・サポート別）、両面、同属性神石、異属性マグナを比較。解放境界、回避上限、複合スキルの集計と通常攻撃APIも確認する。

## 通常恩寵9件（1177～1182・1429・1432・1433）（2026-12-26）

[武器スキル辞書](../../data/catalog/weapon-skills.v1.json)の既存の最大HP上昇に弱体耐性を追加。2026-09-13の本家武器詳細でスキルID・効果文を確認。解放条件は[保存済み武器表](../../data/sources/weapons/wiki-catalog.v1.json)の同じ武器ID・同じ枠と各武器ページを照合した。公開資料は2026-12-26参照。下表の18本のうちアークだけが武器Lv150解放。残り17本は初期から有効。

| skill_id | 属性・大きさ | 対象武器と武器ID |
| --- | --- | --- |
| 1177 業火の恩寵 | 火・中 | [オーナメントパドル](https://gbf.wiki/Ornamented_Paddle) `1040218800`、[ラカン](https://gbf.wiki/Blazing_Rakan) `1040816400` |
| 1178 渦潮の恩寵 | 水・中 | [クリスタルベルフラワー](https://gbf.wiki/Crystal_Bellflowers) `1040111400`、[第一子行霊杖](https://gbf.wiki/First_Fright_of_the_Mischief) `1040422100` |
| 1179 大地の恩寵 | 土・中 | [海の神秘](https://gbf.wiki/Mysteries_of_the_Ocean) `1040426000`、[メルヴェイユ](https://gbf.wiki/Merveilleux) `1040614900`、[ル・オー・フロート](https://gbf.wiki/Lu_Woh_Float) `1040817100` |
| 1180 竜巻の恩寵 | 風・中 | [天干地支像・丑之飾](https://gbf.wiki/Bovinius) `1040813500`、[慈愛の揺鈴](https://gbf.wiki/Affectionate_Bell) `1040818400` |
| 1181 雷電の恩寵 | 光・中 | [君と僕の桃色水平線](https://gbf.wiki/Into_the_Sunset) `1040419300`、[ウィルナス・オー・ランタン](https://gbf.wiki/Wilnas-o'-Lantern) `1040816900` |
| 1182 憎悪の恩寵 | 闇・中 | [サンクトリア](https://gbf.wiki/Sanctolia) `1040121000`、[紫紅ノ霆風](https://gbf.wiki/Thundergale_of_the_Crimson) `1040220100`、[アマラントス](https://gbf.wiki/Amaranthine) `1040423600` |
| 1429 水の恩寵 | 水・小 | [ベスちゃんにんぎょう](https://gbf.wiki/Plushie_Pal) `1040811700` |
| 1432 光の恩寵 | 光・小 | [アーク](https://gbf.wiki/Ivory_Ark) `1040112500`（第2・Lv150）、[ヴィオラ・ナストロ](https://gbf.wiki/Nastro_Viola) `1040422500`（第2・初期） |
| 1433 闇の恩寵 | 闇・小 | [ハーバル・バスケット](https://gbf.wiki/Herb_Basket) `1040316200` |

- [Grace](https://gbf.wiki/Weapon_Skills#Grace)、[アーク](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/182091)、[メルヴェイユ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/284497)を照合。弱体耐性はSLv1 / 10 / 15で小が1.2 / 3 / 4%、中が2.3 / 5 / 6.5%。指定された凸段階に応じて既存のSLv制限を適用する。最大HPの表は変更せず、アークの武器Lv不明・149以下は両効果を除外する。
- 対応属性の主人公・仲間が対象。メイン・サブ共通で、同名複数も加算。神石・六竜石などの通常スキル強化を適用し、[武器スキル弱体耐性枠](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/255060)で同属性の庇護・方陣恩寵と合算して上限30%。アビリティの耐性とは別枠。[既存の集計](../../packages/calculator/weapon/otherWeaponSkillCalculator.ts)で主人公限定の耐性と覚醒は引き続き暫定的に上限後に加算。表示する被弱体確率は基礎成功率100%の参考値で、個別の敵行動の命中判定は対象外。
- [回帰テスト](../../tests/unit/calculator/weapon/debuffResistanceSkills.test.ts)で9 ID・18本、アークのLv境界、同一IDの別武器、加護、主人公と仲間の属性、同名複数・庇護・方陣恩寵との合算と上限を確認した。

### 未確認・要検証事項

- [きくまろGaming](https://kikumarogaming.com/granbluefantasy-weaponskills/)は中のSLv15を6%とする。海外WikiとGameWithの一覧・個別記事で一致した6.5%を採用。
- [通常恩寵の表](../../data/catalog/weapon-skill-rate-tables.v1.json)は実機未照合のため下書き。SLv2～9・11～14は掲載3点が等差のため小は0.2、中は0.3ポイント刻みで推定した。機炎方陣・恩寵（2378）の実測済みSLv15・4%は既存の独立した表に保持し、推定値を流用しない。

## 通常冥護6件（518・520・521・2503・2505・2506）（2026-12-26）

[武器スキル辞書](../../data/catalog/weapon-skills.v1.json)の既存の最大HP上昇に回復上限上昇を接続。2026-09-13の本家武器詳細でID・名称・効果文を確認。武器ごとの解放条件は[保存済みWiki表](../../data/sources/weapons/wiki-catalog.v1.json)の同一枠と下記の公開資料で照合した（2026-12-26参照）。表の数値は登録済みの最大凸・加護なしでの回復上限上昇量。

| skill_id | 武器と武器ID | 位置・解放 | 回復上限 |
| --- | --- | --- | --- |
| 518 大地の冥護 | [ブラインド・アンド・ストレイン](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/512134) `1040425000` | 第3・Lv120 | 中・SLv15で10% |
| 520 雷電の冥護 | [均衡の聖杖](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/478823) `1040423800` | 第1・Lv1 | 中・SLv15で10% |
| 521 憎悪の冥護 | [守畏禍棒](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/457011) `1040318300` | 第1・Lv1 | 中・SLv10で7.5% |
| 2503 土の冥護 | [レディエント・ロッド](https://gbf.wiki/Radiant_Rod) `1040426300` | 第1・Lv1 | 小・SLv10で5% |
| 2505 光の冥護 | [揺光](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/450243) `1040119600` | 第3・Lv120 | 小・SLv15で7.5% |
| 2506 闇の冥護 | [タオタオ・フー](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/468426) `1040120200` | 第1・Lv1 | 小・SLv15で7.5% |

- [Auspice](https://gbf.wiki/Weapon_Skills#Auspice)の回復上限はSLv1 / 10 / 15で小が1 / 5 / 7.5%、中が3 / 7.5 / 10%。[通常治癒の共有表](../../data/catalog/weapon-skill-rate-tables.v1.json)を使用する。HPの効果量表は従来どおり。518・2505の2本は武器Lv不明・119以下で両効果を除外し、他スキルにはこの条件を適用しない。
- 対応属性の味方が対象。メイン・サブ共通で同名複数も加算。神石・六竜石など通常スキルを強化する加護を適用し、[治癒・方陣冥護を含む武器回復上限の合算枠](https://gbf.wiki/Weapon_Skills#Healing)で最大100%。[編成の回復上限表示](../../apps/web/calculator/computeLocalMetrics.ts)までが対象。回復力・固定回復量・ポーションは変更しない。
- [回帰テスト](../../tests/unit/calculator/weapon/healingWeaponSkills.test.ts)で6本の解放と最大凸、属性、神石と方陣加護の区別、同名複数と治癒・方陣冥護の合算、100%上限、未登録SLvでのHP維持を確認した。

### 未確認・要検証事項

- [レディエント・ロッドのGameWith記事](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/562123)は効果文が小、数値欄が中。本家ID 2503の効果文とWikiの両方が小のため、小を採用。[通常と方陣が別枠との記述](https://www.gamedictionaly.com/granblue-fantasy/granblue-damage-reduction-skill-guide/)もあるが、海外Wikiと揺光・タオタオ・フーの解説が一致する全武器同枠を採用した。
- 効果量・重複は実機未照合のため下書き。中間SLvは同区分の治癒表を準用。小はSLv1～15、中は1～10・15に対応。中のSLv11～14は値が未確認のため、解放後は `weapon-skill-level-unresolved` を出し、回復上限だけを除外する。

## 羅刹4件（383・384・385・387）（2026-12-26）

[武器スキル辞書](../../data/catalog/weapon-skills.v1.json)の通常攻刃（中）にDA率低下を接続。2026-09-13の武器詳細で本家IDと効果文を照合済み。各武器はLv1からメイン・サブを問わず対応属性に発動する。表は羅刹単独、加護なしの値。リンク先は2026-12-26参照。

| skill_id | 武器と武器ID | 位置・対象 | 登録された最終段階での攻刃 |
| --- | --- | --- | --- |
| 383 渦潮の羅刹 | [アイン・ソフ](https://gbf.wiki/Ain_Soph) `1040018700` | 第1・水 | 3凸・SLv10で12% |
| 384 大地の羅刹 | [ペルセウス](https://gbf.wiki/Perseus) `1040803600` | 第2・土 | 4凸・SLv15で14.5% |
| 385 竜巻の羅刹 | [イイルクーン](https://gbf.wiki/Yyrkoon) `1040009400` | 第2・風 | 3凸・SLv10で12% |
| 387 憎悪の羅刹 | [シリンジ・オア・トリート](https://gbf.wiki/Syringe_or_Treat) `1040516400` | 第2・闇 | 3凸・SLv10で12% |

- [公式の2018-05-15調整告知](https://game.granbluefantasy.jp/#news/detail/5316/3/0/507)（[保存記録](../history/notice-archive/2018.json)の5316）で4件ともDA率のみ10ポイント低下。[Haunt](https://gbf.wiki/Weapon_Skills#Haunt)と[スキル一覧](https://kikumarogaming.com/granbluefantasy-weaponskills/)を参照し、SLv・加護によらず固定値とした。TA率と確定連撃は維持する。
- 通常攻刃は既存の `normal-medium`（SLv1で3%、10で12%、15で14.5%）を本数分加算し、対応する通常加護を適用。ペルセウスは土の神威（376）も加わり、SLv15で計26.5%。SLv不明時も固定のDA率低下は適用する。
- 主人公の自動計算では、武器枠が負でもジョブ・LBなどに加算してから最終DA率を0～100%に収め、小数点以下を切り捨てる。仲間の手入力済み実効連撃率には再適用しない。[回帰テスト](../../tests/unit/calculator/weapon/haunt.test.ts)で4件の属性、SLv、加護、複数本、下限、確定連撃、上限前後と通常攻撃APIを確認。

### 未確認・要検証事項

通常羅刹の複数本と武器枠上限の適用順は実機未照合。[オールド・ペルセウス複数本の報告](https://www.reddit.com/r/Granblue_en/comments/hgj7n2)は方陣版の参考情報。暫定的に一致する1本につき10ポイントを武器DA率から引き、差引後の値に75%上限を適用する。オーバースキルのDA超過分も同じ差引後の値から求める。例えばDA上昇85%と羅刹1本なら武器枠75%、DA超過分0%。

## 通常呪印3件（770・1128・2519）（2026-12-26）

[武器スキル辞書](../../data/catalog/weapon-skills.v1.json)の一部接続3件について、既存の通常攻刃とターン終了時のダメージを接続。4本とも武器Lv1から第1スキルとしてメイン・サブで発動する。2026-09-13の武器詳細で本家IDと効果文を確認。数値と重複は2026-12-26に参照した下記二次資料による下書き。

| skill_id | 武器と武器ID | 対象 | 登録された最終段階での攻刃 |
| --- | --- | --- | --- |
| 770 紅蓮の呪印 | [ファイア・オブ・プロメテウス](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72024) `1040410100` / [セィワール・ラハブ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/502856) `1040620000` | 火属性 | 各4凸・SLv15で18% |
| 1128 奈落の呪印 | [ミスチェ・コクレアーレ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/563970) `1040123000` | 闇属性 | [3凸](https://gbf.wiki/Mixing_Spoon)・SLv10で15% |
| 2519 地裂の呪印 | [アルト・ナーゲル](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/482412) `1040619800` | 土属性 | [3凸](https://gbf.wiki/Uralter_Nagel)・SLv10で15% |

- 通常攻刃（大）はSLv1で6%、10まで1ポイントずつ、15まで0.6ポイントずつ上昇。既存の共通表を使用し、凸数指定時に段階別のSLv上限を適用する。属性が一致する通常スキル加護で強化し、他の通常攻刃と加算。セィワール・ラハブは[第3スキルの火の背水](https://gbf.wiki/Siwar_Al-Laahabi)のみ4凸Lv120で解放する。
- [呪印の重複とバリア](https://gbf.wiki/Fire_of_Prometheus#Inferno's_Insignia)に従い、敵の攻撃後、生存する主人公・前衛のうち属性と配置条件が合う各対象に `floor(最大HP × 5 × 適用本数 / 100)` のダメージを1回適用。SLvと加護は自傷に影響しない。バリア残量で吸収後にHPを減らし、翌ターンに引き継ぐ。
- 770を2本と494を1本なら、火属性の編成2番目は15%、他の火属性は10%。2519と1947を1本ずつなら土属性の自傷は10%、攻刃は通常枠と方陣枠で別集計。別IDを合算した場合、[戦闘ターン](../../packages/battle/battleTurn.ts)の `turnEndHpDamage` に本家IDの一覧 `skillIds` を返す。単一IDなら従来の `skillId` を維持する。
- [呪印テスト](../../tests/unit/battle/insignia.test.ts)で4本の加護とSLv、配置、混在、合算時の丸めとバリア、闇キャラの属性省略、後衛除外、背水の解放境界を検証した。

### 未確認・要検証事項

奈落の呪印の複数本は同系列の重複仕様を仮適用。異なるIDの同時装備、端数、HP0到達時の戦闘不能、極端な本数での上限は実機未照合。幻影や睡眠、ダメージ反転、被ダメージに反応する固有効果は未接続。火・土属性の仲間は行動モデルが未対応のため、攻撃補正と対象判定を個別にテストした。

## 呪印2件（494・1947）（2026-12-26）

[武器スキル辞書](../../data/catalog/weapon-skills.v1.json)の固定第1スキルを接続。武器Lv1からメイン・サブで発動。[既存の攻刃（大）の表](../../data/catalog/weapon-skill-normal-attack-tables.v1.json)をSLv15まで使い、SLv1で6%、10で15%、15で18%。途中はSLv10まで1ポイント、以後0.6ポイントずつ上昇。SLv不明なら攻撃補正だけを除外する。下記の公開資料は2026-12-26参照。数値は実機未照合のため下書き。

| skill_id | 武器ID | 対象 | 攻撃補正と重複 |
| --- | --- | --- | --- |
| 494 紅蓮の呪印・弐 | [朱雀翼弦](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72151) `1040805100` | 主人公を含めた2番目（前衛の `characterSlot=1`）が火属性のとき、その1人だけ | 通常攻刃に加算。アグニス等の対象。[四象同名1本制限](https://kamigame.jp/グラブル/武器/index-四象武器.html)に合わせ、重複入力は先頭の武器枠以外の両スキルを除外して警告 |
| 1947 創樹方陣・呪印III | [竜伐の剛牙](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/374313) `1040116400`、[竜伐の剛牙・再誕](../../knowledge/weapons/earth/earth-ssr-revans-ryubatsu-goga-saidan.md) `1040117700` | 主人公を含む土属性キャラ | 方陣攻刃に本数分加算。ユグドラシル・マグナ等の対象。通常版と再誕版の併用可 |

- 朱雀翼弦の第2スキル「紅蓮の攻刃」（25）はこの武器に限り4凸Lv120以上。無加護SLv15なら2番目の火属性キャラは合計36%、他の火属性キャラは18%。主人公や3番目以降に呪印の効果を移さない。
- [朱雀翼弦](https://gbf.wiki/Zhuque_Lyrewings)・[通常版](https://gbf.wiki/Fang_of_the_Dragonslayer)・[再誕版](https://gbf.wiki/Fang_of_the_Dragonslayer_Mk_II)の検証記録に基づき、攻撃補正と同じ対象に毎ターン最大HPの5%分のダメージ。加護・SLvで変動しない。同じ呪印を本数分加算し、敵の攻撃後に対象ごとに1回処理。残存バリアを消費し、超過分をHPから引く。戦闘不能者・後衛・ターンを進めない操作・敵撃破時には適用しない。
- [通常計算API](../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts)は対象の前衛がいるとき、配置限定の攻撃補正と毎ターンダメージを `positionWeaponEffects` に返す。攻撃補正は加護適用後の値。第2スキルの全体攻刃はこの一覧に含めない。
- [回帰テスト](../../tests/unit/battle/insignia.test.ts)でSLv、加護、配置と属性、Lv119／120、同名武器と再誕版の重複、端数、バリアを検証。1947は土属性主人公のターン処理まで、494は仲間の攻撃力と自傷の対象判定、通常計算APIでの数値出力まで確認。

### 未確認・要検証事項

本数加算後に小数点以下を切り捨て、HP0で戦闘不能とする処理は暫定。交代後の配置、幻影・睡眠・被ダメージ時のキャラ固有反応は未接続。火・土属性の仲間の行動モデルは現行の戦闘シミュレーターの対象外。同名の朱雀翼弦を複数入力した不正編成での除外はスキルに限定し、武器自体のステータスは変更しない。

## 皇帝と審判の覚醒（1835）（2026-12-26）

[メロディ・オブ・ジャッジメント](../../knowledge/weapons/wind/wind-ssr-nwf-melody-of-judgement.md)（武器ID `1040813300`）の固定第1スキルを接続。実機由来の本家ID `1835` は5凸Lv200の記録に基づく。下記資料は2026-12-26参照。

- [公式お知らせ9035](https://game.granbluefantasy.jp/#news/detail/9035/3/0/283)と[海外Wiki](https://gbf.wiki/Melody_of_Judgement)に従い、3効果ともメインは初期から、サブは4凸かつLv150以上で発動。サブで武器Lv不明なら除外し、凸数が不明ならLvで判定。アーカルム外も対象。いずれも風属性キャラに適用し、神石・マグナ加護は乗せない。
- [EX攻刃（特大）](https://kamigame.jp/グラブル/ゲーム知識/スキル-攻刃.html)はSLv1で9%、SLv15の23%まで1ポイントずつ上昇し、以降0.5ポイントずつ上昇してSLv20で25.5%。他の通常のEX攻刃と加算。SLvが未指定なら攻撃補正を除外し、固定2効果は維持する。
- [土属性ダメージ30%軽減](https://gbf.wiki/Melody_of_Judgement#Emperor-Judgement's_Awakening)は、ドラゴニックやローズクリスタルなどと同じ属性軽減枠。単独で上限30%に達する。被ダメージ予測は敵属性を使う。敵の攻撃が土属性以外でもHP消費は発生する。
- [公式お知らせ8494](https://game.granbluefantasy.jp/#news/detail/8494/3/0/315)に基づき、毎ターンのHP消費は最大HPの1%で上限なし。[戦闘ターン生成](../../packages/battle/battleTurn.ts)で対象と割合を返し、[状態更新](../../packages/battle/battleState.ts)で敵の攻撃後、次ターンに進む前に生存前衛へ1回適用する。バリア残量で吸収後、差分だけをHPから引く。敵撃破時、ターンを進めない単発アビリティ、戦闘不能者には適用しない。
- 取得可能本数は1本。同じ武器を重複指定した場合は、効果の種類ごとに最大値だけを採用する。別の礎武器はこの重複制御の対象外。
- [回帰テスト](../../tests/unit/battle/emperorJudgement.test.ts)でLv149／150、EX攻刃、加護、重複、属性、戦闘不能、バリア、ターン移行、既存上限800を超えるHP消費を確認。

### 未確認・要検証事項

Lv150未満は強化前のID未照合のため、同じ武器の第1枠に限り1835の効果を仮適用。個別SLv、HP消費の切り捨てとHP0到達を許す処理、敵攻撃との順序は実機未照合。幻影・睡眠などの反応は未接続。現行の行動モデルでは風属性は主人公で通し確認し、仲間の対象判定は合成編成で個別に検証した。第2スキル、奥義の防御変換・ブロックは今回の対象外。

## 属性ダメージ軽減5件（472・508・801・1284・1452）（2026-12-26）

[本家スキルID](../../data/catalog/weapon-skills.v1.json)から[SLv別の効果量](../../data/catalog/weapon-skill-rate-tables.v1.json)を引き、主人公の被ダメージ予測に適用する。以下の公開資料は2026-12-26参照。実測範囲は限定的なため5件とも下書き。

| skill_id・スキル | 武器・武器ID | 対象キャラ / 被ダメージ属性 | 適用する軽減率 |
| --- | --- | --- | --- |
| 472 氷晶宮の加護 | [氷晶杖](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71971) 1040400900 第3 | 水 / 火 | SLv1・10・15で3・7.5・10%。間は0.5ポイント刻みで推定 |
| 508 精霊の庇護 | [封鍵クラウストルム](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71972) 1040401000 第2 | 光 / 闇 | SLv1・10・15で2・6.5・7.5%。SLv10まで0.5、以降0.2ポイント刻みで推定 |
| 801 禁忌の悲恋 | [カーラウロプス](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71988) 1040403800 第3 | 闇 / 光 | SLv15のみ暫定10% |
| 1284 オブリガート・レゾナンス | [マイムールクローズ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/151226) 1040212800 第2 | 土 / 水 | SLv1で実測3%。SLv2～15は472と同じ表を仮適用 |
| 1452 黒の結界 | [叡智と廻生の煌き](../../knowledge/weapons/light/light-ssr-draconic-origin-katana.md) 1040915600 などの第2 | 全属性 / 闇 | [SLv10・15・20で20・25・30%](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/189686)。間は1ポイント刻みで推定 |

- 1284は2026-12-26のゲーム内武器詳細と編成で照合。4凸Lv150・SLv1で第2スキルの解放Lvは120。武器1本の編成で水属性軽減の表示は3%。[公開値10%](https://kikumarogaming.com/granbluefantasy-spymurs-clause/)をSLv15と仮定すると、472と両端が一致する。
- 固定4件は4凸Lv120から。1452は登録済みのドラゴニックウェポン・オリジンで[第2枠の解放条件](https://gbf.wiki/Radiance_of_Insightful_Rebirth)を5凸Lv200とする。第2スキルIDの指定があれば優先し、別のテルマなら黒の結界を除外。指定がなければ武器辞書の登録例を使う。ドラゴニックを複数指定した場合は先頭枠だけを対象とする。
- いずれもメイン・サブで発動し、加護倍率は掛けない。武器Lv不明なら除外し、凸数は入力がある場合だけ照合する。801のSLv1～14と1452のSLv1～9は未登録のため、警告して軽減を加えない。
- [同武器の重複](https://gbf.wiki/Ice_Crystal_Staff)を含め、対象キャラと被ダメージ属性が一致する武器分を加算し、合計30%を上限とする。[神撃](https://gbf.wiki/Weapon_Skills#Godstrike)も発動時にこの枠に含める。[別枠の軽減](https://kamigame.jp/グラブル/ゲーム知識/スキル-軽減系.html)は残ダメージに乗算する。武器30%と別枠30%なら合計51%軽減。
- [回帰テスト](../../tests/unit/calculator/weapon/elementalReduction.test.ts)で実測例、SLv、解放境界、属性、加護、重複上限、神撃との併用、テルマ変更を確認する。

### 未確認・要検証事項

- 508はGameWith本文の15%とSLv表が相違。[きくまろGaming](https://kikumarogaming.com/granbluefantasy-sealed-claustrum/)と一致する表の7.5%を採用。801も[きくまろGaming](https://kikumarogaming.com/granbluefantasy-kalaurops/)は7.5%だが、SLvと検証元を明記した[海外Wiki](https://gbf.wiki/Kalaurops)のSLv15で10%を暫定採用した。
- 1452の武器詳細は解放Lv1表示だが、観測個体はLv200。Lv200未満の挙動は未確認。強化前のドラゴニックは今回の対象外。
- 1284のSLv2以上、各表の補間値、神撃との合算、端数処理は実機未照合。被ダメージ属性には敵の属性を使うため、別属性の攻撃や属性変換を個別には判定しない。

## 再生の神守II・III（2638・2641・2644・2646・2649・2653）（2026-12-26）

破壊の標の固定第2スキルを[スキル辞書](../../data/catalog/weapon-skills.v1.json)に接続。武器詳細由来の本家IDは下記の段階のみ。闇も最大HPに加えて破壊属性奥義追撃に対応した。倍率と段階は [Godshield](https://gbf.wiki/Weapon_Skills#Godshield)・[Doom Sword](https://gbf.wiki/Doom_Sword)・[GameWith](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/525611)（2026-12-26参照、二次情報）に基づく下書き。

| skill_id | 武器と武器ID | 照合段階 |
| --- | --- | --- |
| 2638 | [万象尽滅の宝剣](../../knowledge/weapons/fire/fire-ssr-versacia-sword.md) 1040028900 | 火 III |
| 2641 | [万象尽滅の鋭刃](../../knowledge/weapons/water/water-ssr-versacia-dagger.md) 1040122300 | 水 III |
| 2644 | [万象尽滅の三又槍](../../knowledge/weapons/earth/earth-ssr-versacia-spear.md) 1040220300 | 土 III |
| 2646 | [万象尽滅の鎧腕](../../knowledge/weapons/wind/wind-ssr-versacia-fist.md) 1040621200 | 風 II |
| 2649 | [万象尽滅の貫弓](../../knowledge/weapons/light/light-ssr-versacia-bow.md) 1040714700 | 光 II |
| 2653 | [万象尽滅の楽弦](../../knowledge/weapons/dark/dark-ssr-versacia-harp.md) 1040817900 | 闇 III |

| 武器Lv | 対象 | 最大HP | 破壊属性奥義追撃 |
| --- | --- | ---: | ---: |
| 未指定・99以下 | 無効 | 0% | 0% |
| 100～149 | 同属性の主人公 | 20% | 5% |
| 150～199 | 同属性全員 | 20% | 5% |
| 200 | 同属性全員 | 30% | 10% |

- [神刃と共通の段階判定](../../packages/calculator/deck/resolution/catalog.ts)を使用。凸数が指定されていれば到達可能なLvまで。未照合段階はIDを付けず、警告付きで該当段階のみを適用。メイン・サブ共通。SLv・加護・第3スキルの選択と280%条件には依存しない。破壊の標は全属性で1本まで。複数入力時は最小スロットの1本のみ採用。
- [最大HP](../../packages/calculator/damage/common/battleHpCalculator.ts)は既存の武器HP枠に加算し、合算上限400%と超過分の処理を共用。主人公限定段階を仲間から除外。
- [奥義計算](../../packages/calculator/damage/ability/automaticAbilityDamage.ts)では本体の減衰・加算・増幅後の整数ダメージに5%または10%を掛け、切り捨てた破壊属性1ヒットを追加。奥義補正や与ダメージ加算は追撃に再適用しない。[与ダメージ上昇に関する解説](https://note.com/niwl/n/na3678a9f8018)も参照。通常の破壊追撃とは独立。perHit と predictions の damage は本体のみ、total は追撃込み。[戦闘シミュレーター](../../apps/web/battle/battleTurnClient.ts)は同じ乱数・クリティカル分岐の本体と追撃を順に処理し、本体で撃破したら追撃を打ち切る。
- [神守テスト](../../tests/unit/calculator/weapon/godshield.test.ts)で6属性の段階・HP・対象・加護・重複・奥義101乱数、[戦闘テスト](../../tests/unit/web/battleTurnClient.test.mjs)で本体との乱数共有と撃破時の処理を確認。

### 未確認・要検証事項

本体のどの丸め段階を参照するかと追撃の端数は実機未照合。対象は現行の単発奥義。6属性の共通計算はテスト用の奥義倍率で照合し、既存のフォールン・ソードとイルザでも確認。未対応の奥義本体やチェインバーストは計算しない。

## 闘争の神撃II（2656・2658・2660・2666）（2026-12-26）

破壊の標の通常攻撃型（崩焉のアンクレット）を[第3スキル](../../data/catalog/weapon-skills.v1.json)に接続。既存の闇も段階・選択判定と被ダメージ軽減を共通化。武器詳細由来のIDと選択例は属性別記事を参照。数値・段階は下書きで、公開資料は2026-12-26参照。

| skill_id | 武器と武器ID | 対象キャラ | 軽減する属性 | 公開資料 |
| --- | --- | --- | --- | --- |
| 2656 | [万象尽滅の宝剣](../../knowledge/weapons/fire/fire-ssr-versacia-sword.md) 1040028900 | 火 | 風 | [GameWith](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/525611) |
| 2658 | [万象尽滅の鋭刃](../../knowledge/weapons/water/water-ssr-versacia-dagger.md) 1040122300 | 水 | 火 | [GameWith](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/525612) |
| 2660 | [万象尽滅の三又槍](../../knowledge/weapons/earth/earth-ssr-versacia-spear.md) 1040220300 | 土 | 水 | [GameWith](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/525613) |
| 2666 | [万象尽滅の楽弦](../../knowledge/weapons/dark/dark-ssr-versacia-harp.md) 1040817900 | 闇 | 光 | [GameWith](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/525616) |

- [段階の解決](../../packages/calculator/deck/resolution/catalog.ts)では武器詳細の解放Lv1表示とアンクレットの習得段階を区別。武器Lv150未満・不明は無効。150～199は強化前の同属性主人公限定（本家ID未照合、IDなしで警告）、200で同属性キャラ全員。凸数指定時は到達可能なLvまで。メイン・サブ共通で、破壊の標を複数指定した場合は最小スロットの1本だけを神刃・神撃に使用する。
- 第3スキルID未指定は登録済みの選択例を使う。明示した skill3Id が違う場合は警告して神撃を除外。未照合の強化前IDや他のアンクレットをIDの並びから推測しない。
- [Godstrike](https://gbf.wiki/Weapon_Skills#Godstrike)・[Doom Sword](https://gbf.wiki/Doom_Sword) に基づき、同属性の通常・方陣・禁呪いずれか1系統のスキル強化量が280%以上で4効果すべて発動。既存の[加護判定](../../packages/calculator/weapon/weaponEffectResolver.ts)を使用。SLv・加護による数値の増幅なし。
- [通常攻撃上限](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/302426)は10ポイント加算、通常専用枠の合算上限20%。[通常与ダメージ上昇](https://gbf.wiki/Supplement_DMG)は特殊枠として1ヒット2万を暫定加算。煉の武技等の通常加算枠10万と別に扱う。
- 有利属性与ダメージUPは30%。祝福・トリアとの最大値のみを採用。破壊属性追撃では敵属性を問わず有効。[主人公の被ダメージ予測](../../packages/calculator/damage/common/incomingDamageCalculator.ts)では敵属性を受けるダメージの属性として扱い、指定属性の30%軽減を既存のLB等と乗算。例えば10%軽減との併用は合計37%軽減。
- [回帰テスト](../../tests/unit/calculator/weapon/godstrike.test.ts)で4属性、各系統279・280・340%、異系統混在、武器Lv・凸数・主人公制限、選択違い、重複装備、上限・加算の別枠、祝福との競合、軽減と破壊追撃の判定を確認。

### 未確認・要検証事項

通常加算の低HP時の係数、他の軽減武器との重複、端数は実機未照合。敵の属性と異なる属性の攻撃や仲間個別の被ダメージは現行予測の対象外。アンクレット選択による奥義効果変更は第3スキルの計算に含めない。

## 天司武器の祝福III系6件（1248～1253）（2026-12-26）

[武器辞書](../../data/catalog/weapons.v1.json)の4凸専用IDと[第1スキル](../../data/catalog/weapon-skills.v1.json)を対応付けた。属性コードは攻撃者 → 敵の順。武器詳細の効果文は各記事、倍率と重複は以下の二次資料（2026-12-26参照）に基づく下書き。

| skill_id | スキル | weapon_id | 属性条件 |
| --- | --- | --- | --- |
| 1248 | [ミカエルの祝福III](../../knowledge/weapons/fire/fire-ssr-seraphic-weapon.md) | 1040017200 | 火1 → 風4 |
| 1249 | [ガブリエルの祝福III](../../knowledge/weapons/water/water-ssr-seraphic-weapon.md) | 1040415300 | 水2 → 火1 |
| 1250 | [ウリエルの祝福III](../../knowledge/weapons/earth/earth-ssr-seraphic-weapon.md) | 1040611300 | 土3 → 水2 |
| 1251 | [ラファエルの祝福III](../../knowledge/weapons/wind/wind-ssr-seraphic-weapon.md) | 1040709100 | 風4 → 土3 |
| 1252 | [双子天司の導きIII](../../knowledge/weapons/light/light-ssr-seraphic-weapon.md) | 1040809600 | 光5 → 闇6 |
| 1253 | [堕落のすゝめIII](../../knowledge/weapons/dark/dark-ssr-seraphic-weapon.md) | 1040310800 | 闇6 → 光5 |

- [Seraphic Weapons](https://gbf.wiki/Seraphic_Weapons)・[Blessing](https://gbf.wiki/Weapon_Skills#Blessing) により4凸の第1スキルを固定23%として扱う。メイン・サブ共通、主人公限定なし、SLvや加護による増加なし。旧段階の10%・20%はこの6 IDには適用しない。
- [与ダメージ枠](../../packages/calculator/damage/normal/normalAttackSkillFrames.ts)で攻撃者の elementCode と対象の targetElementCode を照合し、条件を満たす武器効果の最大値のみを減衰後に適用する。トリア25%・[神撃](https://gbf.wiki/Weapon_Skills#Godstrike)30%と競合。神撃のほかの効果、召喚石・手入力の加算経路はこの比較に含めない。
- 通常攻撃・属性追撃・アビリティ・奥義で共用。[破壊属性](https://gbf.wiki/Destruction_Damage)でも祝福は実際の敵属性が条件。汎用の有利属性与ダメージUPは破壊属性なら全属性で有効。
- [回帰テスト](../../tests/unit/calculator/weapon/seraphicBlessing.test.ts)で6属性・Lv1～150・SLv1～15の代表点、別属性の主人公とキャラ、加護、同値・強弱と順序、闘争の神撃II（2666）の発動前後、通常追撃と破壊追撃を確認。

### 未確認・要検証事項

23%と競合時の端数処理は実機未照合。火の解放Lvは他5件の武器Lv1と同様と推定。トリアは本家ID未照合のため比較用の25%でテスト。未登録のキャラサポアビや手入力に含めた同枠効果は自動排他の対象外。

## 終炎禁呪・衝刃III（2807）（2026-12-26）

[禁栄の禍槍](../../knowledge/weapons/fire/fire-ssr-verboten-spear.md)（`weapon_id=1040220800`）の第2スキルを[本家ID 2807](../../data/catalog/weapon-skills.v1.json)で接続。既存の武器詳細記録では0凸・武器Lv1から固定スキルとして存在。以下の公開資料は2026-12-26参照。数値と枠は下書き。

### 効果量と発動条件

- [GameWithの禁栄の禍槍](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/537534)、[英語Wikiの武器詳細](https://gbf.wiki/Demonspear_of_Prosperity_Verboten)と[Empowerment](https://gbf.wiki/Weapon_Skills#Empowerment)を照合。火属性の主人公と仲間に常時適用。メイン・サブ武器共通で、敵属性による発動制限なし。与ダメージUPの割合を加算する。
- [効果量表](../../data/catalog/weapon-skill-rate-tables.v1.json)の `taboo-empowerment-big` はSLv1で0.12%、10で1.2%、15で1.8%。SLv2～9と11～14はSLv × 0.12%の推定値。0～3凸はSLv10、4凸はSLv15が上限。SLv不明時は警告して除外。
- [ベルメルヴォルク](https://gbf.wiki/Belmervolk)のメイン・サポート加護を第1スキル（2801）と同じ[加護処理](../../packages/calculator/weapon/weaponEffectResolver.ts)で適用。0～2・3・4・5凸の基礎値40・80・100・120%に、それぞれ火の禁禍武器の退魔Lv合計1ごとに1・2・2.5・3ポイントを加算（合計Lv20まで）。1本につき退魔Lvは1回だけ数える。未入力はLv1として警告。神石・マグナ・異属性の禁禍石・サブ配置の石では増幅しない。

### 合算上限と計算例

[武器集計](../../packages/calculator/weapon/otherWeaponSkillCalculator.ts)では各槍の基礎値に「1 + (メイン加護% + サポート加護%) / 100」を乗じてから同枠を合算。K与ダメの上限20%を適用した後で神醒などを加算する。[通常攻撃の既定・実験モデル](../../packages/calculator/damage/common/articleBaseDamageCalculator.ts)と[旧モデル](../../packages/calculator/damage/common/baseDamageCalculator.ts)も同じ集計を参照する。武器ごとの内訳と `uncappedPercent` には上限適用前の値を残す。

| 両面4凸、槍3本すべてSLv15 | 片面あたりの加護 | 衝刃合計 | 衝刃適用値 |
| --- | ---: | ---: | ---: |
| 退魔Lv合計14 | 135% | 19.98% | 19.98% |
| 退魔Lv合計15 | 137.5% | 20.25% | 20% |

### 未確認・要検証事項

[回帰テスト](../../tests/unit/calculator/weapon/empowerment.test.ts)でSLv、属性、加護、退魔Lv、重複、上限前後、神醒・手入力との併用、通常攻撃とアビリティの補正を確認。上限ちょうど20%は合成入力。実機での中間SLv、端数処理、上限と神醒の併用は未照合。ランダムな魔蝕の軽減やこの槍固有の奥義処理は対象外。

## 魔女の結界・光の庇護2件（2026-12-26）

[武器台帳](../../data/catalog/weapons.v1.json)と[スキル辞書](../../data/catalog/weapon-skills.v1.json)の第2スキルを照合。2026-09-13の既存武器詳細記録で確認したのはID・名称・効果文。以下の公開資料は2026-12-26参照。効果量と重複仕様は下書き。

| skill_id | 武器・weapon_id | 発動条件 | 弱体耐性 |
| --- | --- | --- | --- |
| 457 魔女の結界 | ウコンバサラ 1040300000 | 武器Lv120以上でメイン装備、主人公のみ | SLv1で5%、SLv15で10%。加護なし |
| 661 光の庇護 | アイオーン 1040709300 | 初期からメイン・サブともに光属性の主人公と仲間 | SLv1で1.2%、SLv10で3%。通常加護対象 |

- 457のSLv1は2026-12-26の実機確認報告で5%。添付記録に対象応答がなく、武器Lv・加護・他の耐性効果は未照合。[英語WikiのUkonvasara](https://gbf.wiki/Ukonvasara)で対象とSLv15の数値を確認。[GameWith](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71864)と[きくまろGaming](https://kikumarogaming.com/granbluefantasy-ukonvasara/)で解放条件とメイン条件を照合。サブの同名武器は加算しない。武器Lv不明・119以下では無効。発動条件を満たしてもSLv不明・2～14は未解決警告を出し、補間しない。
- 661は[英語WikiのEon](https://gbf.wiki/Eon)と[Refugeの表](https://gbf.wiki/Weapon_Skills#Refuge)、[きくまろGamingの加護別数値](https://kikumarogaming.com/granbluefantasy-eon/)を照合。[庇護（小）の表](../../data/catalog/weapon-skill-rate-tables.v1.json)でSLv2～9は0.2ポイント刻みの等差補間。ゼウス等の対応する通常強化を加算して適用し、マグナ加護は対象外。SLv10・両面170%なら1本あたり3% × 4.4 = 13.2%。機炎方陣・恩寵（2378）の実測済みSLv15の表とは分ける。

### 重複仕様と未確認・要検証事項

[GameWithの武器スキル上限表・通常恩寵](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/255060)に基づき、[耐性集計](../../packages/calculator/weapon/otherWeaponSkillCalculator.ts)では同属性の庇護・恩寵を同名複数も含め加護後に合計し、30%を上限とする。魔女の結界・深緑の装い（545）などの主人公限定効果と覚醒の耐性がこの上限に含まれるかは確認できず、暫定的に上限適用後に加算。全体の上限を示せない混在時は集計の `capPercent` を省略する。

[回帰テスト](../../tests/unit/calculator/weapon/debuffResistanceSkills.test.ts)でLv119・120、SLv未確認、メイン・サブ、主人公・仲間、属性、加護、複数本、上限前後、2378の実測行の維持を確認。処理範囲は武器由来の耐性集計と[基礎成功率100%を仮定した参考値](../../knowledge/mechanics/weapon-skill-effect-tables.md#弱体耐性)まで。個別の敵行動の弱体付与判定は未対応。

## 靂天の極致（616）（2026-12-26）

[麒麟弓](../../data/catalog/weapons.v1.json)（`weapon_id=1040706000`）の第2スキル「靂天の極致」（`skill_id=616`）を[スキル辞書](../../data/catalog/weapon-skills.v1.json)の `normal-frame-damage-cap-up` に接続。2026-09-13の既存の武器詳細記録でID・名称・効果文を確認。以下の公開資料は2026-12-26参照。

- [GameWithの最終前後のスキルと効果量表](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72082)と[英語WikiのQilin Bow](https://gbf.wiki/Qilin_Bow)を照合。入手時の3凸から5凸まで、メイン・サブを問わず闇属性の主人公・仲間に共通ダメージ上限10%を適用する。武器Lvによる追加解放条件なし。SLv1～20で固定、召喚石加護対象外。第1スキル「奈落の暴君II」（615）の攻撃・HPと独立して処理する。
- [通常攻撃](../../packages/calculator/damage/normal/normalAttackDamageCalculator.ts)と[アビリティ・奥義](../../packages/calculator/damage/ability/automaticAbilityDamage.ts)で、煉の真髄（1785）や黒霧の星醒（2304）などの有効な同枠効果と加算し、合計20%まで。通常攻撃専用上限や特殊枠は別集計。超過分は既存の[オーバースキル計算](../../packages/calculator/weapon/weaponOverskills.ts)に渡す。
- 英語Wikiでは入手可能数は1本。重複入力に対する計算機上の措置として、[効果解決](../../packages/calculator/weapon/weaponEffectResolver.ts)で `exclusiveGroup="616"` を使い、616だけを1回に制限する。武器自体の重複排除や第1スキルの変更は行わない。

### 未確認・要検証事項

[回帰テスト](../../tests/unit/calculator/weapon/qilinBow.test.ts)で入手直後、3～5凸の上限Lv、SLv省略、両面ハデス・セレスト、主人公と異属性の仲間、重複入力、同枠合計19～22%、各攻撃種別への反映を確認。効果量・枠は二次資料による下書きで、新規実機計測はない。麒麟弓自体の奥義「黒召刃」は今回の対象外。

## 破壊の神刃II・III 5件（2026-12-26）

破壊の標の第1スキルを[スキル辞書](../../data/catalog/weapon-skills.v1.json)と[武器台帳](../../data/catalog/weapons.v1.json)で照合。既存の闇IIIを含め、各属性で記録のある段階にだけ本家IDを使用する。以下の公開資料は2026-12-26参照。効果量は下書き。

| 属性 | 武器の記録 | weapon_id | skill_id | 登録段階 |
| --- | --- | --- | --- | --- |
| 火 | [万象尽滅の宝剣](../../knowledge/weapons/fire/fire-ssr-versacia-sword.md) | 1040028900 | 2620 | III |
| 水 | [万象尽滅の鋭刃](../../knowledge/weapons/water/water-ssr-versacia-dagger.md) | 1040122300 | 2623 | III |
| 土 | [万象尽滅の三又槍](../../knowledge/weapons/earth/earth-ssr-versacia-spear.md) | 1040220300 | 2626 | III |
| 風 | [万象尽滅の鎧腕](../../knowledge/weapons/wind/wind-ssr-versacia-fist.md) | 1040621200 | 2628 | II |
| 光 | [万象尽滅の貫弓](../../knowledge/weapons/light/light-ssr-versacia-bow.md) | 1040714700 | 2631 | II |
| 闇 | [万象尽滅の楽弦](../../knowledge/weapons/dark/dark-ssr-versacia-harp.md) | 1040817900 | 2635 | III（既存） |

### 効果量と発動条件

[英語Wikiの宝剣の段階表](https://gbf.wiki/Doom_Sword)と[破壊の標一覧](https://gbf.wiki/Destroyer_Weapons)、[GameWithの全属性共通仕様](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/525609)を照合。GameWithの取得時と完成時の間を、英語WikiのLv150の記載と風・光の効果文で補った。SLv強化なし。メイン装備条件なし。

| 武器Lv | 段階 | 武器と同属性の対象 | EX攻刃 | 通常攻撃の破壊属性追撃 |
| --- | --- | --- | ---: | ---: |
| 99以下 | 未解放 | なし | — | — |
| 100～149 | I | 主人公のみ | 25% | 15% |
| 150～199 | II | 主人公を含む全員 | 25% | 15% |
| 200 | III | 主人公を含む全員 | 35% | 20% |

[編成解決](../../packages/calculator/deck/resolution/catalog.ts)では明示された3凸・4凸・5凸の上限を考慮し、到達した最上位だけを採用。武器Lv不明時は警告して神刃を除外する。全属性のI、火・水・土・闇のII、風・光のIIIは本家ID未照合。効果を暫定適用し、警告を出す。風・光の初期設定Lv200でもIIのIDでIIIを出力しない。

### 重複仕様

- 破壊の標は属性をまたいで編成に1本まで。複数入力時はスロット番号最小の1本のみ神刃・神守・神撃を採用し、後続の神刃・神守・神撃を警告付きで除外する。これは不正編成に対する計算機の処理。武器ステータスの除外は行わない。
- 神石・マグナ加護による増幅は両効果ともなし。攻撃力は[通常のEX攻刃枠](../../packages/calculator/damage/normal/normalAttackPowerCalculator.ts)で加算。破壊追撃は[通常攻撃](../../packages/calculator/damage/normal/normalAttackDamageCalculator.ts)の自属性追撃と別に算出し、[破壊属性の性質](https://gbf.wiki/Destruction_Damage)に合わせた既存の有利補正・属性攻撃補正の処理を使う。第2スキルの奥義追撃は含めない。

### 未確認・要検証事項

[回帰テスト](../../tests/unit/calculator/weapon/godblade.test.ts)で6属性のLv境界、加護、主人公・仲間、異属性、通常追撃との共存、重複入力、終末との併用を確認。計算モードは既定の `article-2026-07` と実験版が破壊追撃に対応し、旧 `defense-first-provisional` ではEX攻刃のみ。今回の新規実測はなく、追撃の丸め順と各条件での実ダメージ一致は未検証。

## 通常神醒・方陣神醒III 10件（2026-12-26）

[スキル辞書](../../data/catalog/weapon-skills.v1.json)の終末の神器第1スキル10 IDを接続した。既存の2197・2198も同じ段階判定とSLv表に対応。下記の武器・スキルIDと属性は既存の[武器データ](../../data/catalog/weapons.v1.json)による。以下の公開資料は2026-12-26参照。

| 属性・武器 | 絶対否定（通常）weapon_id / skill_id | 永遠拒絶（方陣）weapon_id / skill_id |
| --- | --- | --- |
| 火・大鎌 | 1040310600 / 2192 | 1040310700 / 2198（既存） |
| 水・杖 | 1040415000 / 2193 | 1040415100 / 2199 |
| 土・竪琴 | 1040809400 / 2194 | 1040809500 / 2200 |
| 風・槍 | 1040212500 / 2195 | 1040212600 / 2201 |
| 光・剣 | 1040017000 / 2196 | 1040017100 / 2202 |
| 闇・太刀 | 1040911000 / 2197（既存） | 1040911100 / 2203 |

### 武器LvとSLvの判定

[終末の神器の強化段階](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/146896)、[永遠拒絶の剣](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/147763)、[絶対否定の杖の記録](../../knowledge/weapons/water/water-ssr-dark-opus-cane-normal.md)を照合。下表は加護前の代表値。武器Lvに応じて第1スキルを1つ選び、SLvで数値を決める。

| 武器Lv | 通常 / 方陣 | SLv | 攻撃・最大HP各 | 与ダメージUP |
| --- | --- | ---: | ---: | ---: |
| 219以下 | 神威 / 神威III | 20 | 20% | なし |
| 220～229 | 神威II / 神威IV | 20 | 22% | なし |
| 230以上 | 神醒 / 神醒III | 20 | 22% | 1.75% |
| 超越5段階目 | 神醒 / 神醒III | 25 | 24% | 2% |

- [海外Wikiの超越条件](https://gbf.wiki/Dark_Opus_Weapons)ではLv240から5段階目に進め、最大武器Lv250・最大SLv25となる。[編成解決](../../packages/calculator/deck/resolution/catalog.ts)では超越の各段階の個別指定がないため、Lv239以下ではSLv20を上限とし、Lv240以上でSLv21以上の指定があるときは最終段階とみなす。既存の凸制限も適用し、武器Lv250だけではSLv25にしない。武器Lv不明は警告して第1スキルを除外する。
- [神醒の効果量](https://gbf.wiki/Weapon_Skills#Apotheosis)のSLv1 / 10 / 15 / 20 / 25で攻撃・最大HPは各8 / 17 / 20 / 22 / 24%、与ダメージは0.1 / 1 / 1.5 / 1.75 / 2%。[読込処理](../../packages/calculator/weapon/weaponCatalog.ts)で[神威大の表](../../data/catalog/weapon-skill-normal-attack-tables.v1.json)に各2ポイントを加え、[与ダメージ表](../../data/catalog/weapon-skill-rate-tables.v1.json)を組み合わせる。SLv21～24の攻撃・最大HPは各22.4 / 22.8 / 23.2 / 23.6%、与ダメージは1.80 / 1.85 / 1.90 / 1.95%と推定した。

### 加護・重複仕様

- メイン・サブ共通で同属性の味方に適用。通常版は神石・オプティマスブースト、方陣版はマグナ加護・マグナブーストで3効果をそれぞれ増幅。攻撃は対応する攻刃枠、最大HPは既存のHP合算枠（400%上限）に加算。与ダメージUPは[共通のダメージ計算](../../packages/calculator/damage/common/articleBaseDamageCalculator.ts)の減衰後に適用し、固定与ダメージ加算と区別する。
- 終末の神器は通常・方陣合わせて編成に1本。重複入力は不正な編成なので警告し、スロット番号が最小の終末の第1スキルだけを使う。攻撃・HP・与ダメージごとに別の武器を選ばない。これは第1スキルに対する計算上の処置で、装備や第2・第3スキルの削除は行わない。

### 未確認・要検証事項

- Lv230未満の本家IDは未照合。神醒のIDを付けずに[神威の公開値](https://gbf.wiki/Weapon_Skills#Majesty)を基に暫定計算し、警告する。神威II・IVはSLv20の22%を確認、他のSLvは神醒の攻撃・HPと同じと仮定した。神醒の代表点の間は等差推定。既存2198のSLv25の実測3行は保持し、今回追加した数値はすべて下書き。
- [回帰テスト](../../tests/unit/calculator/weapon/opusApotheosis.test.ts)で全12本、Lv219・220・229・230・239・240・249・250、SLvの切り替え、異属性、加護と武器ブースト、重複入力、通常攻撃の与ダメージ枠を確認した。

## 六竜の背水・渾身2件（2026-12-26）

[武器スキル辞書](../../data/catalog/weapon-skills.v1.json)の2 IDを[HP依存の攻撃補正](../../packages/calculator/damage/normal/hpDependentAttackCalculator.ts)に接続。武器とスキルの対応は既存の実機由来データ。公開資料は2026-12-26参照。両方ともSLv1～15を[効果量表](../../data/catalog/weapon-skill-hp-dependent-attack-tables.v1.json)に登録。数値と重複は実機未照合のため下書き。

| skill_id | 武器と第1スキル | 対象・基準 | SLv1 | SLv10 | SLv15 |
| --- | --- | --- | ---: | ---: | ---: |
| 1545 | [ウィルナス・フィンガー](https://gbf.wiki/Wilnas%27s_Finger)（1040613800）炎威の背水 | 火・HP50% | 6% | 15% | 18.75% |
| 1555 | [フェディエル・スパイン](https://gbf.wiki/Fediel%27s_Spine)（1040020300）呪蝕の渾身 | 闇・HP100% | 10.81% | 18.15% | 22.42% |

### 発動と合算

- 武器Lv1からメイン・サブ共通で発動し、各キャラ本人の属性と残HPを参照。凸段階指定時は3凸までSLv10、4凸でSLv15が上限。武器Lv150で解放する第2スキルの朱の誓約（1546）・黒の誓約（1556）は今回の対象外。
- [炎威の背水](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/218607)と[呪蝕の渾身](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/218602)は神石・マグナ・武器ブーストの増幅対象外。[読込処理](../../packages/calculator/weapon/weaponCatalog.ts)で属性付きの通常背水・通常渾身の表にも `boostGroup: "none"` を指定可能にした。同名複数は加算し、加護対象の通常武器はその武器分を増幅してから合算。通常背水・方陣背水・通常渾身・方陣渾身は別々の倍率として乗算する。
- 個別武器記事には合算上限なしとの記載もある。炎威の背水は[スキル一覧](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/255060)の通常背水欄と[背水の枠別上限](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/301895)を優先し、既存の通常背水合算800%に含める。通常渾身の合算に上限は設けない。

### HP曲線と未確認・要検証事項

- 残HP率（%）を h、SLvを s とする。炎威は[きくまろGaming](https://kikumarogaming.com/granbluefantasy-weaponskills2/)のHP50%基準値 B と[背水式](https://gbf.wiki/Weapon_Skills#Enmity)を使用。欠損割合 x = 1 − h / 100 とすると、上昇量は B × x × (1 + 2x)%。満HPで0%、SLv15のHP25%で35.15625%。残HP1%の55.31625%と、残HPが0に近づく極限の56.25%は異なる。
- 呪蝕は h < 25 で0%、それ以外で **2.1 + (h / d)^2.9** %。[海外Wiki](https://gbf.wiki/Weapon_Skills#Stamina)の係数50.4を既存式で一律使用するとSLv15は一致するが、SLv10・満HPは15.95%となり、GameWithの18.14%と合わない。そこで分母 d を **SLv1～10は48.4 − s、11～15は38.4 − 0.6 × (s − 10)** と推定した。SLv10と15のHP25・50・75・100%を小数第2位まで切り捨てるとGameWithの8点に一致。テーブルは満HP値を小数第2位に四捨五入し、ダメージ計算では丸め前の曲線値を使う。
- きくまろGamingの満HP・半HP表とは小数第3位までの切り捨てで30点中27点が一致。不一致は満HPのSLv9（掲載15.995%、式16.995%）、半HPのSLv4（3.411%、3.511%）・12（4.487%、4.457%）。別のHPで整合する曲線を優先し、これらの掲載値で個別上書きしない。分母と端数処理は実測待ち。
- [回帰テスト](../../tests/unit/calculator/weapon/ancestralHpSkills.test.ts)で全SLvの表、SLv10前後、HP25%境界、加護、同名複数、通常・方陣との合算、通常背水800%、両基礎ダメージモデルとキャラ別HPを確認した。

## 三手2件（2026-12-26）

[スキル辞書](../../data/catalog/weapon-skills.v1.json)の2 IDを[武器スキルのDA・TA率](../../packages/calculator/damage/normal/multiattackRateCalculator.ts)に接続。IDと効果文は既存の編成・武器データ由来。下表の数値はDA・TAそれぞれの上昇幅。以下の公開資料は2026-12-26参照、効果量と重複は実機未照合のため下書き。

| skill_id | 対象武器とスキル | 属性 | SLv1 | SLv10 | SLv15 | 加護 |
| --- | --- | --- | ---: | ---: | ---: | --- |
| 402 | [オールド・コルタナ](https://gbf.wiki/Ancient_Cortana)（1040106400）第2・黒霧方陣・三手III | 闇 | 1.2% | 5% | 7% | 方陣 |
| 1553 | [ル・オー・ホーン](https://gbf.wiki/Lu_Woh%27s_Horn#Authority's_Trium)（1040313000）第1・威光の三手 | 光 | 2.8% | 10% | 14% | 対象外 |

### 発動・加護・重複

- どちらも初期解放でメイン・サブ共通、同属性の味方が対象。凸段階指定時は3凸までSLv10、4凸でSLv15が上限。ホーンのLv150条件は第2スキル「白の誓約」（1554）にのみ付く。
- [GameWithのオールド・コルタナ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71756)は方陣三手（大）。[Trium](https://gbf.wiki/Weapon_Skills#Trium)の大と代表値が一致。闇の方陣加護・マグナブーストを加算してから基礎値に掛ける。SLv15が2本で両面170%なら各 7% × (1 + 1.7 + 1.7) × 2 = 61.6%。
- [威光の三手](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/218580)は加護対象外。[辞書の読込](../../packages/calculator/weapon/weaponCatalog.ts)でDA・TAの表に `boostGroup: "none"` を許可。神石・方陣どちらでもSLv15が2本で各28%。
- [二手・三手の重複仕様](https://kamigame.jp/グラブル/ゲーム知識/スキル-連撃.html)に従い、同名複数・通常・方陣・加護対象外を武器枠で加算する。二手のDAや乱舞のTAも対応する側に加算し、DA・TAを独立して各75%に制限する。ジョブ基礎率等はこの上限の外。

### 未確認・要検証事項

- [効果量表](../../data/catalog/weapon-skill-rate-tables.v1.json)の `magna-trium-large` に神ゲー攻略の大のSLv1～15を登録。SLv2～9は旧共有表 `multiattack-large` の等差推定と異なる（例・SLv6は公開値3.2%、従来の推定3.3111%）。既存の二手・三手・乱舞には変更を加えていない。
- `authority-trium` は海外Wikiの個別武器表にあるSLv1・10・15だけを登録。SLv2～9・11～14は補間せず、該当枠に `weapon-skill-level-unresolved` を1件出し、ほかの装備の効果を残す。
- [回帰テスト](../../tests/unit/calculator/weapon/triumWeaponSkills.test.ts)で両IDのDA・TA行、初期解放と凸制限、異属性、両面加護、ブースト、同名・別枠混成、75%の前後、未掲載SLvを確認した。今回の計算結果の検証範囲は編成解決と主人公の通常攻撃時の連撃率。

## 治癒・冥護20件（2026-12-26）

[スキル辞書](../../data/catalog/weapon-skills.v1.json)の20 ID・41本を[回復上限の集計](../../packages/calculator/weapon/otherWeaponSkillCalculator.ts)に接続。冥護IIは[最大HP](../../packages/calculator/protagonist/protagonistHpCalculator.ts)にも接続した。本家ID・説明は既存の武器データ、解放条件は[保存済みWiki表](../../data/sources/weapons/wiki-catalog.v1.json)の同一武器・同一スキル枠と照合。以下の公開資料は2026-12-26参照。効果量・重複は実機未照合のため下書き。

| skill_id | 対象 | 武器数 | SLv1 | SLv10 | SLv15 | SLv20 | 加護 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| 255～260 | 通常治癒（小）火～闇 | 12 | 1% | 5% | 7.5% | — | 神石 |
| 261～266 | 通常治癒（中）火～闇 | 17 | 3% | 7.5% | 10% | — | 神石 |
| 268～272 | 通常治癒（大）水～闇 | 9 | 5% | 10% | 15% | — | 神石 |
| 68 | [レヴィアンセプター・マグナ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71976)・治癒III（大） | 1 | 5% | 10% | 15% | 17.5% | 方陣 |
| 2444 | [レヴィアンブレード・マレ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/452195)・治癒II（中） | 1 | 3% | 7.5% | 10% | — | 方陣 |
| 2321 | [シュヴァリエランス・クレド](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/442639)・冥護II（中） | 1 | 3% | 7.5% | 10% | — | 方陣 |

### 解放・重複仕様

- 同属性の味方が対象で、メイン・サブ共通。下記4本だけは武器Lv120で解放し、Lv不明・119以下では除外する。同じIDを持つ残り6本を含む37本は、対応枠に追加条件が見当たらず初期有効として扱う。凸段階が指定された場合は[既存のSLv制限](../../packages/calculator/deck/equipmentUncap.ts)を適用する。
  - 262 [オフィーリア](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/225704)（1040813000・第3）
  - 263 [砂城の宮樂弦](https://gbf.wiki/Sandcastle_Song-Lume)（1040801100・第3）、[ル・オー・フロート](https://gbf.wiki/Lu_Woh_Float)（1040817100・第3）
  - 271 [アスクレピオスの杖](https://gbf.wiki/Asclepius_Rod)（1040400300・第2）。第1スキルの回復力とは別。
- [Healing](https://gbf.wiki/Weapon_Skills#Healing)と[きくまろGaming](https://kikumarogaming.com/granbluefantasy-weaponskills/)を参照。同名複数・別武器を含め、各効果を対応する加護で強化し、通常・方陣を合算して最大100%。回復力、固定回復やポーションに乗算しない。[編成の回復上限表示](../../apps/web/calculator/computeLocalMetrics.ts)までが対象で、回復行動ごとの実回復量計算は範囲外。
- [Auspice](https://gbf.wiki/Weapon_Skills#Auspice)とGameWithが一致する冥護IIの最大HPはSLv1 / 10 / 15で6 / 15 / 17%。[HP表](../../data/catalog/weapon-skill-normal-hp-tables.v1.json)に独立して登録し、方陣加護を適用。方陣守護（中）の18%は変更しない。回復上限100%とは独立して既存のHP枠に加算する。

### 未確認・要検証事項

- [神ゲー攻略の表](https://kamigame.jp/グラブル/ゲーム知識/スキル-治癒.html)で「方陣治癒II」と記載された大は同ページの装備一覧でレヴィアンセプター・マグナに対応する。[効果量表](../../data/catalog/weapon-skill-rate-tables.v1.json)の既存キー `omega-healing-cap-ii` は本家ID 68のSLv1～20に使用。2444は中の表を使用する。通常大のSLv1は[フェアトラウエン](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/331153)と海外Wikiで5%を確認し共有表に追加。既存2373にも適用し、実測済みSLv15の個別行を優先する。
- 小はSLv1～15、中は1～10・15、通常大は1・10・15、冥護のHPは1・10・15に対応。空欄は補間せず、解放後に `weapon-skill-level-unresolved` を出して未登録の効果だけを除く。例えば冥護SLv5では回復上限5%だけが計上される。
- [回帰テスト](../../tests/unit/calculator/weapon/healingWeaponSkills.test.ts)で全41本、解放境界、加護の掛け分け、異属性、同名複数と合算100%の前後、冥護と方陣守護の併用、未登録SLvを確認した。

## ストライク4件（2026-12-26）

[武器スキル辞書](../../data/catalog/weapon-skills.v1.json)の本家ID4件を[通常攻撃上限](../../packages/calculator/damage/normal/normalAttackSkillFrames.ts)に接続した。7本の武器IDとスキルID・効果文は既存の武器詳細由来。下表のGameWithと海外Wikiは2026-12-26参照の二次情報。効果量と重複は実機未照合のため下書き。

| skill_id | スキル | weapon_id | 武器（GameWith） | 解放（海外Wiki） |
| --- | --- | --- | --- | --- |
| 2465 | ストライク・ファイア | 1040121100 | [デコル・シカリウス](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/478824) | [第2・初期](https://gbf.wiki/Decorus_Sicarius) |
| 2466 | ストライク・ウォータ | 1040518100 | [ブライドキーパー](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/505939) | [第2・初期](https://gbf.wiki/Bridekeeper) |
| 2467 | ストライク・アース | 1040517000 | [アリトリエ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/455533) | [第2・初期](https://gbf.wiki/Aertire) |
| 2467 | 同上 | 1040622200 | [神狼暗牙](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/572724) | [第2・初期](https://gbf.wiki/Hidden_Fang_of_the_Heavenly_Howl) |
| 2467 | 同上 | 1040621300 | [追熟の烈酒](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/531249) | [第3・Lv120](https://gbf.wiki/Ripening_Spirit) |
| 2469 | ストライク・ライト | 1040122000 | [ハッピーエンドクィル](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/507512) | [第2・初期](https://gbf.wiki/Quill_of_Happy_Endings) |
| 2469 | 同上 | 1040621100 | [第十一戌行袋爪](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/524441) | [第3・Lv120](https://gbf.wiki/Eleventh_Treat_of_the_Pack) |

### 効果量・条件・合算

- [Strike](https://gbf.wiki/Weapon_Skills#Strike)のSLv1 / 10 / 15で通常攻撃ダメージ上限 **2.75 / 5 / 7.5%**。同属性の味方にメイン・サブ共通で適用し、加護の増幅は受けない。[共有表](../../data/catalog/weapon-skill-rate-tables.v1.json)の `strike-cap` を4件で使用する。凸段階が指定された場合は[既存のSLv制限](../../packages/calculator/deck/equipmentUncap.ts)が先に適用され、3凸までの上限はSLv10。
- [辞書の読込](../../packages/calculator/weapon/weaponCatalog.ts)で `normalOnlyDamageCapAmountTable` を展開する。2467と2469は `unlock.weaponIds` で第3スキルの2本だけをLv120以上に限定する。対象武器のLvが不明または119以下なら効果を除外し、同じスキルIDの初期解放武器には影響しない。
- [通常攻撃上限の合算](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/531249)は同名複数・別武器・アーツストライク（2145・2147）・イクシードストライク（2161・2162）等と同枠で最大20%。単独版SLv15を2本と複合版の固定5%を1本でちょうど20%。共通ダメージ上限は別枠で、共通7%なら通常攻撃への加算は計27%。単独版は奥義・アビリティ上限と通常攻撃の与ダメージ倍率には加えない。

### 未確認・要検証事項

- SLv2～9、11～14は掲載値を確認できず、線形補間や前後の値への置換は行わない。解放済みで該当SLvの行がない場合は `weapon-skill-level-unresolved` で警告し、その効果だけを除外する。棚卸しの「登録分接続」は全SLvの実測を意味しない。
- [回帰テスト](../../tests/unit/calculator/weapon/strikeWeaponSkills.test.ts)で全7本、神石・マグナ加護、3凸SLv上限、武器Lv未指定・119・120、未確認SLv、異属性、同名・複合スキルとの合算、20%の前後、共通上限との併用を確認した。

## 方陣渾身II 3件（2026-12-26）

[武器スキル辞書](../../data/catalog/weapon-skills.v1.json)に3 IDを登録し、[HP依存表](../../data/catalog/weapon-skill-hp-dependent-attack-tables.v1.json)に方陣中専用の `magna-stamina-medium` を追加した。武器ID・スキルID・解放Lvは既存の武器詳細由来。外部資料は2026-12-26参照の二次情報。対象4本のHP別の表示と戦闘ダメージは実機未照合のため下書き。

| skill_id | スキル名 | weapon_id | 武器詳細 | 公開資料 |
| --- | --- | --- | --- | --- |
| 933 | 創樹方陣・渾身II | 1040309300 | [ニーベルン・ホルン](../../knowledge/weapons/earth/earth-ssr-regalia-nibelung-horn.md) | [GameWith](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/94214) |
| 938 | 嵐竜方陣・渾身II | 1040808300 | [ラストストームハープ](../../knowledge/weapons/wind/wind-ssr-regalia-last-storm-harp.md) | [GameWith](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/94220) |
| 944 | 騎解方陣・渾身II | 1040215200 | [炎の柱](../../knowledge/weapons/light/light-ssr-regalia-pillar-of-flame.md) | [GameWith](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/225789) |
| 944 | 騎解方陣・渾身II | 1040708400 | [ミトロンの弓](../../knowledge/weapons/light/light-ssr-regalia-mithra-bow.md) | [GameWith](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/94215) |

### HP・SLvと重複

- 4本とも第1スキル、武器Lv1からメイン・サブ共通。対象は同属性キャラ。ミトロンの弓の第2スキルのLv120条件は渾身に適用しない。
- [海外WikiのStamina](https://gbf.wiki/Weapon_Skills#Stamina)・[神ゲー攻略の係数表](https://kamigame.jp/グラブル/ゲーム知識/スキル-渾身.html)を参照。残HP率を0～100の百分率 `H`、SLvを1～15の `L` とすると、1本の基礎効果量はHP25%未満で0%、25%以上で `2.1 + (H / (60.4 - L)) ^ 2.9` %。通常中の係数65、方陣大の56.4と区別する。
- [方陣渾身の合算仕様](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/255060)に従い、同属性の方陣加護・マグナブーストを適用。神石・他属性の加護は対象外。同名複数・異なる武器の同じIDを含めて方陣渾身枠で加算し、合算上限は設けない。通常渾身と方陣渾身は別々に倍率を計算して乗算する。

| 加護なし | HP25%未満 | HP25% | HP50% | HP75% | HP100% |
| --- | ---: | ---: | ---: | ---: | ---: |
| SLv1 | 0% | 2.18% | 2.71% | 4.07% | 6.63% |
| SLv10 | 0% | 2.23% | 3.08% | 5.27% | 9.39% |
| SLv15 | 0% | 2.28% | 3.42% | 6.39% | 11.98% |

### 未確認・要検証事項

- SLv15で[炎の柱の比較表](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/225789)はHP50%時3.43%、[スキル一覧](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/255060)は3.42%、満HP時も11.98%と11.97%に分かれる。係数式では約3.422973%・11.975021%。上表と満HPの辞書値は小数第2位に丸めた。[HP別の再計算](../../packages/calculator/damage/normal/hpDependentAttackCalculator.ts)は表示値を合算せず、式の精度を保つ。防御先行の暫定モデルでは既存のダメージ段階ごとの小数6桁丸めを維持した。
- [回帰テスト](../../tests/unit/calculator/weapon/magnaStamina.test.ts)でSLv1～15の表、範囲外の警告、HP24.99%と25%、加護の属性・系統、同一武器と別武器での重複、マグナブーストとの併用、両面加護と通常渾身の乗算を確認。計算モデル2種の結果をそれぞれの丸め規則で検査する。

## ボルテージ・レイジ5件（2026-12-26）

[本家スキルID](../../data/catalog/weapon-skills.v1.json)で5件、[武器](../../data/catalog/weapons.v1.json)7本の8枠を接続。既存の武器詳細由来のID・名称・効果文に、以下の公開資料を照合した。外部資料は2026-12-26参照。効果量・発動境界・重複は実機で新規に確認していないため下書き。

| skill_id | スキル | weapon_id | 武器・効果量の参照先 | 解放 |
| --- | --- | --- | --- | --- |
| 1844 / 2605 | ボルテージ・オブ・スタッフII / レイジ・オブ・スタッフ | 1040425000 | [ブラインド・アンド・ストレイン](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/512134) | 第2 / 第1、いずれも初期 |
| 1881 | レイジ・オブ・ブレイド | 1040913000 | [白司雕竜](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/292899) | 第3、Lv120 |
| 1881 | 同上 | 1040914000 | [晴風番傘・花緑青](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/352087) | 第3、Lv120 |
| 1881 | 同上 | 1040913600 | [鬼切安綱](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/326442) | 第2、初期 |
| 1881 | 同上 | 1040915900 | [シュレディンガー・リビルド](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/347083) | 第1、初期 |
| 1942 | レイジ・オブ・アックス | 1040315600 | [トリート・アンド・ストレイン](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/367680) | 第1、初期 |
| 1993 | レイジ・オブ・ソード | 1040025200 | [セッテ・ディ・スパーダ・リビルド](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/392822) | 第1、初期 |

### 効果量と重複

- [本数の判定](../../packages/calculator/weapon/weaponEffectResolver.ts)はスキルを持つ武器と同じ武器種を、属性を問わず自身・メイン・サブ・追加枠も含めて数える。全属性の味方に適用する。メイン限定、主人公限定、SLv・加護による増幅はない。
- [ボルテージII](https://gbf.wiki/Weapon_Skills#Voltage)は発動1枠につき特殊EX攻刃 `8% × 杖本数`（1844）。同じ処理の斧版1794は既存のまま。既存の1794の実測は1844の実測には数えない。
- [レイジ](https://gbf.wiki/Weapon_Skills#Wrath)は発動1枠につき `n = min(対応武器本数, 10)` として特殊EX攻刃 `2% × n`、最大HP・DA率・TA率それぞれ `1% × n`。刀と剣は区別する。同名複数なら発動した枠ごとに加算する。
- [特殊EXの合計](../../packages/calculator/damage/normal/normalAttackPowerCalculator.ts)はボルテージ・レイジ等で80%を共有。通常のEX攻刃は別に加算する。80%に達してもレイジのHP、DA、TAは加算を続け、既存の武器HP400%とオーバースキル処理、DA・TA各75%上限を使用する。
- 例としてブラインド・アンド・ストレイン2本と他の杖2本で杖4本。特殊EXは `(8 + 2) × 4 × 2 = 80%`、レイジによるHP・DA・TAは各8%。さらにトリート・アンド・ストレイン1本と他の斧1本を加えると特殊EXの上限適用前は100%、適用後は80%、レイジのHP・DA・TAは各10%。

### 武器別の解放条件

[白司雕竜](https://gbf.wiki/Maiden%27s_Dragonblade)と[晴風番傘・花緑青](https://gbf.wiki/Vivid_Verdure)の1881はLv120以上。[鬼切安綱](https://gbf.wiki/Onikiri_Yasutsuna)と[シュレディンガー・リビルド](https://gbf.wiki/Schrodinger_Mk_II)の1881にはこの条件を掛けない。[辞書の読込](../../packages/calculator/weapon/weaponCatalog.ts)で直接効果にも共有表と同じ武器Lv条件を使用し、対象2本のみに `weaponIds` を指定した。Lv未指定・119以下はその武器からの4効果を無効にする。他の発動中の刀が参照する本数には残す。

### 未確認・要検証事項

[回帰テスト](../../tests/unit/calculator/weapon/levelGatedSkills.test.ts)で7本の発動、同じIDでのLv未指定・119・120、同名重複、異属性、11本編成、特殊EX80%到達・超過後のHPと連撃を確認。未解放の刀を他の刀が数える処理、追加枠での10本制限、上限超過時のHP・連撃は実機未照合。1993と同じ武器の1994（チャージ・オブ・ソード）は上記の奥義・CB対応で別途接続。

## インフォース6件（2026-12-26）

[スキル辞書](../../data/catalog/weapon-skills.v1.json)に第1スキルを登録。武器名のリンクは既存の武器詳細由来の記録。ID・解放Lv・対象名を照合し、効果量は表のGameWith各記事と[海外WikiのEnforcement](https://gbf.wiki/Weapon_Skills#Enforcement)を参照した。外部資料はすべて2026-12-26参照の二次情報。実機で効果量と重複を未検証のため下書き。

| skill_id | スキルと効果量の出典 | 武器 | weapon_id | 禁呪 |
| --- | --- | --- | --- | --- |
| 2103 | [スカーレット・インフォース](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/423929) | [必滅弓・再誕](../../knowledge/weapons/fire/fire-ssr-revans-hitsumetsu-yumi-saidan.md) | 1040713000 | 終炎禁呪 |
| 2104 | [コバルト・インフォース](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/423931) | [ラグランジュ・リビルド](../../knowledge/weapons/water/water-ssr-revans-lagrange-rebuild.md) | 1040618000 | 怪水禁呪 |
| 2105 | [アンバー・インフォース](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/423932) | [竜伐の撃爪・再誕](../../knowledge/weapons/earth/earth-ssr-revans-ryubatsu-gekiso-saidan.md) | 1040316700 | 餓金禁呪 |
| 2106 | [ジェイド・インフォース](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/423933) | [ビエント・ディ・スパーダ・リビルド](../../knowledge/weapons/wind/wind-ssr-revans-viento-di-spada-rebuild.md) | 1040316900 | 畏風禁呪 |
| 2107 | [ゴールデン・インフォース](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/423930) | [コンコルディア・リビルド](../../knowledge/weapons/light/light-ssr-revans-concordia-rebuild.md) | 1040117600 | 喪爛禁呪 |
| 2108 | [グラファイト・インフォース](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/423934) | [フォーセイクンアガスティ・リビルド](../../knowledge/weapons/dark/dark-ssr-revans-forsaken-agastia-rebuild.md) | 1040816100 | 冥堕禁呪 |

### 発動条件と重複

- 武器Lv1からメイン・サブ共通で同属性の味方が対象。[加護判定](../../packages/calculator/weapon/weaponEffectResolver.ts)では、対応する通常・方陣・禁呪のどれか1系統で加護の上昇量が280%以上なら発動する。対象名ごとに召喚石・武器・キャラの有効な補正を足す。通常170%と方陣170%の組合せは不発。複数系統で条件を満たしても1本につき1回。第2スキルの上限効果にこの条件は掛からない。
- 1本につき**EX攻刃20%・防御15%**。SLv、加護の超過分、ターン、残HPで変動しない。[武器スキル効果量表](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/255060)に従い、通常のEX攻刃に加算し、ボルテージ等の特殊EX上限80%とは分ける。防御は堅守等と武器枠400%を共有し、現行の[主人公の被ダメージ予測](../../packages/calculator/damage/common/incomingDamageCalculator.ts)に反映する。
- 同名排他や個別上限の記載は確認できず、同名2本ならEX攻刃40%・防御30%として加算する暫定仕様。覚醒による補正は別計算。今回6武器の覚醒テーブルは追加していない。

### 禁呪加護の補完

[パパルクルヴァ](https://gbf.wiki/Papahlukruva)（2040453000）と[ザマルヴォッチ](https://gbf.wiki/Zamalvoch)（2040454000）をメイン・サポート加護に接続。[火2本](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/537537)・[光3本](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/557991)・[闇3本](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/557992)に禁禍武器のシリーズ45を補い、同属性の退魔Lv集計に含めた。

- 0～2凸40%、3凸80%、4凸100%、5凸120%を基礎値とし、各石に `基礎値 × (1 + min(同属性の退魔Lv合計, 20) / 40)` を適用。凸指定のないサポートは4凸相当。両面4凸で退魔Lv合計15→16は275%→280%、メイン5凸・サポート4凸で10→11は275%→280.5%。
- [回帰テスト](../../tests/unit/calculator/weapon/enforcement.test.ts)で6属性×3系統の279/280/340%、混成、異属性、同名複数、他武器の覚醒との併用、防御上限、第2スキルの独立、退魔Lvの境界を検証。

### 未確認・要検証事項

[GameWithのザマルヴォッチ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/557992)は5凸の退魔Lv補正を1あたり2.5%と記載。海外Wikiの3%を採用すると退魔Lv合計20で120%から180%に達する。実機の5凸時の増分、同名2本時の加算、異系統混成時の実測は未確認。

## 神水・神土・神風の極破（2026-12-26）

[スキル辞書](../../data/catalog/weapon-skills.v1.json)に以下の第3スキルを接続。武器ID・スキルID・効果文は既存の武器詳細由来。リンクした公開資料は2026-12-26参照の二次情報。実機での発動・数値は未照合のため下書き。

| skill_id | 武器と参照先 | weapon_id | 通常 | 方陣 | 禁呪 |
| --- | --- | --- | --- | --- | --- |
| 2213 神水の極破 | [絶対否定の杖](../../knowledge/weapons/water/water-ssr-dark-opus-cane-normal.md) | 1040415000 | 水・渦潮・霧氷 | 海神方陣 | 怪水禁呪 |
| 2214 神土の極破 | [絶対否定の竪琴](../../knowledge/weapons/earth/earth-ssr-dark-opus-harp-normal.md) | 1040809400 | 土・大地・地裂 | 創樹方陣 | 餓金禁呪 |
| 2215 神風の極破 | [絶対否定の槍](../../knowledge/weapons/wind/wind-ssr-dark-opus-spear-normal.md) | 1040212500 | 風・竜巻・乱気 | 嵐竜方陣 | 畏風禁呪 |

### 発動条件と重複

- [絶涯のペンデュラム](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/432999)を超越済みの終末の神器の第3スキルに設定し、メインまたはサブに装備する。[超越第1段階](https://gbf.wiki/Opus)から使用可能。記事中の解放Lv1は個体の表示、外部表のLv200は第3スキル枠の解放。どちらも絶涯の選択だけを保証しない。計算では6凸以上かつ武器Lvが判明していれば200以上、凸未指定ならLv201以上から超越済みと推定する。5凸Lv200では発動しない。
- [編成取込](../../packages/calculator/deck/calculatorDeckConfig.ts)で本家の第3スキルIDを `skill3Id` に保持。終末の登録構成とIDが違う場合は第3スキルを除外し警告する。IDがない既存編成は[武器辞書](../../data/catalog/weapons.v1.json)の構成を使用する。任意のペンデュラムやチェインの付け替えには未対応。
- [加護の判定](../../packages/calculator/weapon/weaponEffectResolver.ts)は表の対象名ごとに武器・召喚石・キャラの有効分を加算し、通常・方陣・禁呪のいずれかが280%以上で5効果すべてを発動する。別系統を合算せず、通常3名称への共通加護も3回分には数えない。既存の同方式の条件も指定された禁呪名を判定できる。
- [終末武器は編成に1本](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/146896)。同一極破の重複入力時は効果種別ごとに1回だけ採用する。編成自体の装備制限は判定しない。該当属性のキャラに固定値を適用し、加護量やSLvで再増幅しない。

| 効果 | 効果量 | 加算先 |
| --- | ---: | --- |
| 攻撃力 | 40% | EX攻刃。星醒などと加算 |
| ダメージ上限 | 7% | 邪・星醒などと合算20% |
| DA率・TA率 | 各25% | [武器連撃枠](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/255060)の各75% |
| 通常攻撃与ダメージ | 10% | [アトスと同じ特殊枠](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/562122)で合算20%。衝破の30%枠とは別 |

### 禁呪加護と検証範囲

[ニフイヴィンテ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/537546)（2040447000）、[ナロフィルミダス](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/545948)（2040451000）、[マクタンマカル](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/545947)（2040452000）をメイン・サポート加護に接続。各石の掲載武器のうち、水5本・土3本・風3本をシリーズ45として集計する。スキルID未照合の武器も同属性なら退魔Lvを1本につき1回だけ数える。未入力は既存のLv1仮定と警告を使用する。

- 0～2凸40%、3凸80%、4凸100%、水5凸120%を基礎値とし、各石の加護は `基礎値 × (1 + min(同属性の退魔Lv合計, 20) / 40)`。両面4凸なら退魔Lv合計15で275%、16で280%。サポートの凸指定がない現行経路は辞書の基本値（4凸）を使う。
- [回帰テスト](../../tests/unit/calculator/weapon/opusExtremity.test.ts)で3属性×3系統の279/280/340%、異系統混成、超越、選択違い、属性、重複、星醒・衝破併用、両面禁禍石と退魔Lv境界を確認。

### 未確認・要検証事項

超越直後のLv200、加護表示の丸め、実機での重複と上限境界は未実測。禁禍武器の個別スキルは今回新たに接続していない。絶涯をメイン装備した際の奥義追加効果（通常攻撃の与ダメージ上昇）は武器スキルとは別で対象外。

## オプティマスブースト光とマグナブースト5属性（2026-12-26）

[武器辞書](../../data/catalog/weapons.v1.json)の第1スキルと[スキル辞書](../../data/catalog/weapon-skills.v1.json)を本家IDで照合。表の武器名はGameWith、対象名はgbf.wikiの武器別ページにリンクする。ともに2026-12-26参照。効果文と公開資料を照合した段階で、計算値は下書き。

| skill_id | weapon_id | 武器 | 加護対象のスキル名 | 1本 | 同名上限 |
| --- | --- | --- | --- | ---: | ---: |
| 2029 | 1040025900 | [エフェス](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/438379) | [光・雷電・天光](https://gbf.wiki/Efes) | 30% | 90%（3本） |
| 2292 | 1040423100 | [コロッサスケーン・イラ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/448534) | [機炎方陣](https://gbf.wiki/Colossus_Cane_Ira) | 20% | 100%（5本） |
| 2293 | 1040119700 | [レヴィアンゲイズ・マレ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/452193) | [海神方陣](https://gbf.wiki/Leviathan_Gaze_Mare) | 20% | 100%（5本） |
| 2294 | 1040026300 | [世界樹の晶剣・アルボス](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/452196) | [創樹方陣](https://gbf.wiki/Yggdrasil_Crystal_Blade_Arbos) | 20% | 100%（5本） |
| 2295 | 1040516800 | [ティアマトボルト・アウラ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/442642) | [嵐竜方陣](https://gbf.wiki/Tiamat_Bolt_Aura) | 20% | 100%（5本） |
| 2296 | 1040516900 | [シュヴァリエボルト・クレド](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/442641) | [騎解方陣](https://gbf.wiki/Luminiera_Bolt_Credo) | 20% | 100%（5本） |

### 発動・加算と適用範囲

- 6件とも武器Lv1からメイン・サブで常時発動。SLvによらず、対応召喚石の装備も不要。同じ武器の他のスキルにも有効。[効果解決処理](../../packages/calculator/weapon/weaponEffectResolver.ts)で対象属性、通常・方陣の区分、スキル名の先頭を照合する。ブースト自身や星醒に加護は乗らない。
- 同一skill_idの武器分は `min(本数 × 1本の効果量, 同名上限)`。この値に対象の召喚石・キャラの加護を加算する。光の通常と光の方陣は別々に集計する。280%などの加護条件も同じ区分で判定する。
- 例として、エフェス1本・SLv15で他の加護がなければ、光の刹那（849）は攻撃12% × 1.3 = 15.6%、技巧3% × 1.3 = 3.9%。クレド銃1本・SLv15の方陣攻刃III（101）は18% × 1.2 = 21.6%。
- ブースト自身の基礎値は上限到達後も保持し、実効値と対象スキルへの寄与は上限超過分を除く。既存の2028・2297も同様。上限を登録した同名ブーストだけが重なる場合は加算仮定の警告を出さない。異なるID間や上限未登録の重複には従来の警告を残す。

### 未確認・要検証事項

[回帰テスト](../../tests/unit/calculator/weapon/weaponBoosts.test.ts)で初期Lv、装備位置、複合スキル、対象外効果、通常・方陣混成、上限前後、召喚石との加算を確認。キャラ加護を模した入力で279%と280%の条件境界も検査した。対象6件の実機差分は未取得。キャラ固有の加護や未接続の天光の戦技（2286）は今回追加していない。

## 武器Lv条件付き14件と扇子の加護ブースト（2026-12-26）

[本家ID別明細](../research/effect-inventory/skills.csv)の単一Lv・既存経路の候補16件から、効果量不明の808・825を除く14件を接続。乱気の衝破の計算に必要な同じ武器の2028も接続し、既存の黒霧の星醒（2304）は対象属性を修正した。以下は2026-12-26参照の二次資料に基づく下書き。武器Lvはスキル解放条件で、未指定・未到達は発動しない。メイン・サブとも有効。

| skill_id | スキルと参照先 | weapon_id | 武器Lv | 効果・重複 |
| --- | --- | --- | ---: | --- |
| 541 | [大胆不敵](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71738) | 1040101800 | 120 | 主人公のみ、加護なし。通常背水小のHP50%基準値を推定適用。SLv1/10/15で0.5/6/7%。同名加算は暫定 |
| 545 | [深緑の装い](https://gbf.wiki/Far_Away) | 1040500700 | 120 | 主人公のみ弱体耐性25%。同名加算は暫定。耐性集計まで |
| 1318 | [レゾナンス・スタッフ](https://gbf.wiki/Woodland_Prayer) | 1040418500 | 120 | 杖1本ごとにDA・TA各1%（最大各10%）。同名は1回 |
| 1358 | [海神の予言](https://gbf.wiki/Nereus_Staff) | 1040416100 | 150 | 杖1本ごとに最大HP2%（最大20%）。同名は1回 |
| 1570 | [古代の闘術](https://gbf.wiki/Sphairai) | 1040613900 | 150 | 格闘1本ごとに通常攻刃1.8%（最大18%）。同名は1回 |
| 1690 | [ボルテージ・オブ・ソード](https://gbf.wiki/Embrasque_Demiclone) | 1040021800 | 120 | 剣1本ごとに特殊EX攻刃4%。同名加算 |
| 1697 | [ボルテージ・オブ・ボウ](https://gbf.wiki/Colomba) | 1040711000 | 120 | 弓1本ごとに特殊EX攻刃4%。同名加算 |
| 1995 | [レイジ・オブ・ガントレット](https://gbf.wiki/Imaginary_Knuckles) | 1040616700 | 120 | 格闘10本まで、1本ごとに特殊EX攻刃2%、最大HP・DA・TA各1%。同名加算 |
| 2034 | [乱気の衝破](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/417759) | 1040117200 | 150 | 風属性の通常攻撃与ダメージ。SLv1/10/15で1.6/2.5/3%。神石・六竜・武器ブースト対象、合算上限30% |
| 2299 | [機炎の星醒](https://gbf.wiki/Colossus_Cane_Ira) | 1040423100 | 120 | 機炎方陣の武器数 |
| 2300 | [海神の星醒](https://gbf.wiki/Leviathan_Gaze_Mare) | 1040119700 | 120 | 海神方陣の武器数 |
| 2301 | [創樹の星醒](https://gbf.wiki/Yggdrasil_Crystal_Blade_Arbos) | 1040026300 | 120 | 創樹方陣の武器数 |
| 2302 | [嵐竜の星醒](https://gbf.wiki/Tiamat_Bolt_Aura) | 1040516800 | 120 | 嵐竜方陣の武器数 |
| 2303 | [騎解の星醒](https://gbf.wiki/Luminiera_Bolt_Credo) | 1040516900 | 120 | 騎解方陣の武器数 |
| 2028 | [オプティマスブースト・ウィンド](https://gbf.wiki/Kaguya%27s_Folding_Fan) | 1040117200 | 初期 | 風・竜巻・乱気に1本30%、同名加算上限90%。召喚石・キャラの加護は別途加算 |

### 本数の数え方と合算上限

- 本数依存11件はSLv・加護に依存せず、装備自身を含む。対象の武器種または指定方陣の武器数で算出し、全属性に適用。同名1回の3件も、2本目以降を武器数に含む。同じ杖編成で1318と1358は共存できる。
- 1690・1697・1995の攻撃分はボルテージII等と特殊EX攻刃80%を共有。最大HPは武器HP合算400%とその超過処理、DA・TAは武器スキル各75%の既存集計に渡す。
- [星醒の係数と上限](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/442641)は対応する方陣スキルを1つ以上持つ武器1本につきEX攻刃2%・通常枠ダメージ上限1%。同じ武器に複数の対象スキルがあっても1本。発動した星醒ごとに加算し、上限UPは真髄等と20%を共有する。[黒霧の星醒](https://gbf.wiki/Celeste_Grace_Ater)も全属性対象。第1スキルのマグナブースト2292〜2296は上記のブースト調査で別途接続した。
- 扇子の第1スキルは第3スキルの解放前から有効。SLv15で扇子のみなら3% × 1.3、ゼピュロス170%を加えると3% × 3。武器ブーストの同名上限は[スキル辞書](../../data/catalog/weapon-skills.v1.json)に登録し、既存の2297も100%を維持する。

### 未確認・要検証事項

- 541は[通常背水](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/301895)の小とみなした推定値。541・545の複数本、星醒の複数本と追加枠、ボルテージの11本目以降、1995のHP・連撃分の重複は実機未確認。2034の中間SLvは1段階0.1ポイントの等差推定。
- [回帰テスト](../../tests/unit/calculator/weapon/levelGatedSkills.test.ts)で武器Lv・装備位置、主人公限定、残HP、異属性、本数・重複、加護と合算上限を検証。下書きの採用値を固定するテストであり、実機観測は追加していない。

## 方陣守護と聖騎士の誇り（2026-12-26）

[本家ID別明細](../research/effect-inventory/skills.csv)の基礎能力に残った7 ID・7本を既存の計算に接続。武器・枠は[武器辞書](../../data/catalog/weapons.v1.json)、効果と条件は[スキル辞書](../../data/catalog/weapon-skills.v1.json)を参照。リンク先の公開資料は2026-12-26に参照した二次情報。実機未照合のため下書き。

| skill_id | スキル | weapon_id | 武器と参照先 | 枠 | 武器Lv | SLv1 / 10 / 15 / 20（%） |
| --- | --- | --- | --- | ---: | ---: | --- |
| 44 | 嵐竜方陣・守護II | 1040300900 | [ティアマトアムード・マグナ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71871) | 1 | 1 | 6 / 15 / 18 / 20 |
| 67 | 海神方陣・守護II | 1040700700 | [レヴィアンボウ・マグナ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72107) | 1 | 1 | 6 / 15 / 18 / 20 |
| 95 | 機炎方陣・守護II | 1040500500 | [コロッサスカービン・マグナ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72031) | 1 | 1 | 6 / 15 / 18 / 20 |
| 102 | 騎解方陣・守護II | 1040301100 | [シュヴァリエブージ・マグナ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71873) | 1 | 1 | 6 / 15 / 18 / 20 |
| 115 | 黒霧方陣・守護 | 1040813100 | [ゼカリヤ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/225781) | 2 | 1 | 3 / 12 / 14.5 / — |
| 117 | 黒霧方陣・守護II | 1040800100 | [セレストハープ・マグナ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72131) | 1 | 1 | 6 / 15 / 18 / 20 |
| 534 | 聖騎士の誇り | 1040001600 | [輝剣クラウ・ソラス](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71674) | 2 | 120 | 2 / 6.5 / 7.5 / — |

### 発動と重複

- 全7件ともメイン・サブで有効。効果文の属性に一致するキャラが対象で、残HPと経過ターンによる変化はない。
- 方陣守護は[守護の効果量表](https://gbf.wiki/Weapon_Skills#Aegis)と武器別資料を照合。[HP表](../../data/catalog/weapon-skill-normal-hp-tables.v1.json)に小・中を追加。小のSLv15は14.5%で、既存の方陣恩寵の14%とは異なる。同名・異名とも本数分を加算し、対応属性のマグナ加護を各効果に一度適用。[主人公](../../packages/calculator/protagonist/protagonistHpCalculator.ts)と[味方](../../packages/calculator/damage/common/battleHpCalculator.ts)の最大HPに反映。通常・方陣・EXの合算上限は[現行の400%](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/255060)を採用。セレストハープ記事の旧記載340%は採用しない。[超過分](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/440222)は合計420%以上で既存の式 `400 × (1 + min(20, (合計 − 400) / 20) / 100)`（%）を適用し、最大480%とする。
- [聖騎士の誇り](https://gbf.wiki/Claiomh_Solais)は水属性の武器防御UP。神石・マグナ加護の対象外で、第1スキルの霧氷の守護には従来どおり神石加護が乗る。武器Lv未指定・119以下では第2スキルを適用しない。[主人公の被ダメージ予測](../../packages/calculator/damage/common/incomingDamageCalculator.ts)では武器防御を合算してから400%で制限し、他の防御補正・召喚石の防御を別途加算する。

### 未確認・要検証事項

- 方陣守護の表中のSLv間は区間ごとの等差で推定。534は表中の3点のみ登録し、中間SLvは未確認警告を出す。同名複数本の加算および堅守・先制の壁との上限共有は[武器スキルの共通上限](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/255060)と既存処理に基づく暫定仕様。534固有の重複実測はない。
- [回帰テスト](../../tests/unit/calculator/weapon/magnaAegis.test.ts)で属性、装備位置、解放Lv、加護、同名と異名の加算、HP超過、堅守との合算、未登録SLvを確認。暫定仕様も計算結果を固定するためにテストしている。

## 基礎攻撃系（2026-12-26）

[当初の未接続467 ID](../research/effect-inventory/unconnected-skills-467.csv)から、基礎能力のうち攻撃を含む31 ID・39本を調査。29 IDを登録分接続、2 IDを一部接続とした。守護だけの6 IDと防御だけの534は対象外。武器別の対応は[スキル辞書](../../data/catalog/weapon-skills.v1.json)と[本家ID別明細](../research/effect-inventory/skills.csv)を参照。公開資料は2026-12-26参照、既存実測を除き下書き。

### 効果量と発動条件

表内は加護なしの上昇率（%）。SLv列は係数の代表点で、装備できる上限は武器・凸段階ごとに異なる。通常・方陣の同量部分とEX中・大には[共通表](../../data/catalog/weapon-skill-normal-attack-tables.v1.json)を使用。テーブル名の接頭辞にかかわらず、効果種別と加護区分はスキルの設定から決める。

| 本家skill_id | 内容・条件 | SLv1 | SLv10 | SLv15 | SLv20 |
| --- | --- | ---: | ---: | ---: | ---: |
| 41・64・114 | 方陣攻刃II（中） | 3 | 12 | 14.5 | 16 |
| 43・66・71・94 | 方陣攻刃III（大） | 6 | 15 | 18 | 20 |
| 306・1573 | 方陣神威（小）、攻撃とHPが各同量 | 1 | 10 | 12 | 12.5 |
| 948 | 方陣神威II（中）、攻撃とHPが各同量 | 3 | 12 | 14.5 | — |
| 926・930 | 方陣攻刃（大）、火の格闘得意・水の杖得意 | 6 | 15 | 18 | — |
| 937・1254～1257 | 星晶（中）、風方陣・火水土風の通常 | 3 | 12 | 14.5 | — |
| 539・1586 | EX攻刃（大）、539のみ武器Lv100以上 | 6 | 15 | — | — |
| 1760 | EX攻刃（中）、武器Lv120以上 | 3 | 12 | 14.5 | — |
| 1472～1477 | アストラルウェポンのEX攻刃（極大） | 12※ | 25 | 33 | 37 |
| 1973 | 風のEX攻刃、金曜15:00から土曜0:00未満（日本時間） | — | 15 | — | — |
| 1369 | 無明衰滅、メイン装備・Lv120以上・弓得意 | 通常攻刃15 / HP7 | — | — | — |
| 2801 | 終炎禁呪・神威IV、攻撃とHPが各同量 | 9.6 | 20.4 | 24 | — |

- [ティア銃](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72040)・[セレ拳](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72076)・[テュロスビネット](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/94211)と[ティア拳](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72058)を比較。外部表記の数字が異なる場合は本家IDと中・大を優先。既存の火92・928・2198・2367は実測した攻撃量を変えず、通常攻刃から方陣攻刃に修正。92・2367には未実測SLvの共有表も接続。
- [シュヴァ剣](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71703)は306を最初から適用し、通常攻刃5のみ武器Lv120以上で加算。[輝羅煌閃杖](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/225792)・[アビススパイン](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/94221)の神威も方陣加護が攻撃とHPの両方に乗る。
- [拳武](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/94207)・[杖術](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/94209)は攻撃者の得意武器で判定。[星晶](https://gbf.wiki/Weapon_Skills#Essence)は対象属性の主人公と星晶獣に有効。主人公以外の種族「その他」は除く。仲間には対応キャラの個別プロフィールを使う。現行の仲間ダメージモデルは闇3人であり、他属性の条件の検証は合成入力による。
- [炎の背骨](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72088)、[シャインオブアームズ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/486167)、[フラッドオブネイルズ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/291269)と[支配者](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/187435)は通常のEX攻刃。[ブラックナイトフィーバー](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/381718)は編成の `battleAt`（オフセット付きISO日時、未指定時は計算時刻）で判定。メイン・サブ共通。
- [武器スキル効果量表](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/255060)を基に同一枠は加算し、通常・方陣・禁呪・EXを相互に乗算。対象の攻刃4枠には独自の合算上限を設けない。通常・方陣スキルは対応する属性・系列の加護を加算してから各効果に適用。EX攻刃は神石・方陣加護と特殊EXの80%上限の対象外。HPは武器スキルの共通400%上限と既存のオーバースキル処理を使用。編成可能本数の制限はこの計算とは別。

### アヤの弓の実機照合（2026-12-26）

提供された武器詳細と編成応答2件で、アヤの弓（1040709400）の第2スキル「無明衰滅」（1369）を照合。武器詳細の習得Lvは120で、効果文にメイン装備時・弓得意の指定がある。両編成とも武器はこの1本（Lv150・SLv1）で、マークスマン（170101、弓・銃）がメイン装備。通常・方陣・禁呪の武器スキル加護はすべて0%。2件は同一条件の観測であり、SLv差分は含まない。

- [編成取り込み](../../packages/calculator/deck/calculatorDeckConfig.ts)から計算し、2件とも通常攻刃15%と最大HP7%を再現。HPは ceil(2782 × 1.07) = 2977。第1スキル「雷電の克己」（373）の技巧3.2%・DA0.8%も既存計算と一致した。
- 攻撃・HPともキャラごとに得意武器を判定する。効果文に属性指定はない。主人公の得意武器はジョブ、仲間は登録済みプロフィールの武器種ID 8を参照。仲間への適用、武器Lv119と120の境界、サブ装備での不発は[回帰テスト](../../tests/unit/calculator/weapon/basicAttackSkills.test.ts)で確認した。

### 禁禍の加護

[禁栄の禍槍](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/537534)は既存記事でEXと推定していたが、公開表のK攻刃と計算例に従い独立枠に修正。[実機記事](../../knowledge/weapons/fire/fire-ssr-verboten-spear.md)の0凸SLv上限10と、4凸SLv15の公開値を区別。攻撃とHPに[ベルメルヴォルク](https://gbf.wiki/Belmervolk)（2040446000）のメイン・サポート加護を各1回適用。サブ配置は対象外。

- [段階別の加護](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/537537)は0～2凸・3凸・4凸・5凸でそれぞれ40・80・100・120%。各基礎値に「1 + min(対象武器の退魔Lv合計, 20) / 40」を乗算。最大60・120・150・180%。石ごとに計算して加算。サポート石のID指定は既存の登録既定値（4凸）。
- `param.odiant.exorcision_level` を編成の `weapons[].exorcisionLevel`（1～5）へ取り込む。未指定の該当武器はLv1として警告。退魔Lvは本数単位で合算し、攻撃とHPを別々の武器として数えない。[第2スキル2807](#終炎禁呪衝刃iii28072026-12-26)も同じ加護を参照。ランダムな魔蝕の軽減は未対応。

### 未確認・要検証事項

- ※ 支配者のSLv1は[海外Wiki](https://gbf.wiki/Weapon_Skills#Sovereign)の16%と[GameWith](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/187440)の12%が不一致。武器別表と[神ゲー攻略](https://kamigame.jp/グラブル/武器編成/火力計算式.html)の12%を暫定採用。極大と禁呪は表の記載点のみ、金曜限定はSLv10のみ接続。未登録SLvは補間せず警告。共通表の中間SLv、同名複数本の加算、端数処理は全組合せの実測をしていない。
- [スピリットシーカー](https://kikumarogaming.com/granbluefantasy-spirit-seeker/)（1362・斧）と[誓いと洗礼の剣](https://kikumarogaming.com/granbluefantasy-brand-of-binding-oath/)（1409・剣）は武器Lv120以上で得意武器一致時。資料に攻撃10%・TA5%とあり、SLv15でTA5%を加護なし、既存の75%上限内に暫定加算。攻撃の計算枠、SLv依存、重複は未確認。攻撃部分は通常攻刃10%と仮定して接続。
- [アヤの弓](https://gbf.wiki/Iridescent_Bow)（1369）はSLv1のみ登録。SLv2以上は補間せず未解決を通知する。加護による増幅は設定していない。別SLv、加護あり、仲間での実測、ほかの攻刃と同時に装備した場合の挙動は未確認。1362・1409は武器詳細のLv120条件を再照合したが、発動時の観測なし。
- [回帰テスト](../../tests/unit/calculator/weapon/basicAttackSkills.test.ts)は効果量・加護・重複・時刻・得意武器・退魔Lv・2つの基礎ダメージモデルを検査。[既存の実機照合](../../tests/unit/calculator/damage/normalAttackWeaponStats.test.ts)では火4 IDの表示値を維持。

## 方陣背水（2026-12-26）

[本家スキルID別明細](../research/effect-inventory/skills.csv)の9 ID・12本。対応する武器の個別ページと[保存済み武器表](../../data/sources/weapons/wiki-catalog.v1.json)でスキル位置を照合。表は加護なし、残HP50%での攻撃力上昇率（%）。外部資料は2026-12-26参照。実測未確認の下書き。

| 本家skill_id | スキル | 対象武器 | SLv1 | SLv10 | SLv15 | SLv20 |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| 73 | 創樹方陣・背水III（大） | [世界樹の蔦弓・マグナ](https://gbf.wiki/Yggdrasil_Bow_Omega) | 0.83 | 10 | 12.5 | 13.5 |
| 287 | 嵐竜方陣・背水（小） | [ティアマトボルト・マグナ](https://gbf.wiki/Tiamat_Bolt_Omega) | 0.5 | 6 | 7 | 7.5 |
| 292 | 機炎方陣・背水III（大） | [コロッサスブレード・マグナ](https://gbf.wiki/Colossus_Blade_Omega) | 0.83 | 10 | 12.5 | 13.5 |
| 318 | 黒霧方陣・背水（小） | [アビスストライカー](https://gbf.wiki/Abyss_Striker)・[セレストクロー・マグナ](https://gbf.wiki/Celeste_Claw_Omega) | 0.5 | 6 | 7 | 7.5（爪のみ） |
| 365 | 機炎方陣・背水（小） | [オールド・エッケザックス](https://gbf.wiki/Ancient_Ecke_Sachs) | 0.5 | 6 | 7 | — |
| 943 | 騎解方陣・背水（小） | [ミトロンの宝剣](https://gbf.wiki/Mittron%27s_Treasured_Blade)・[オールド・アルテミスボウ](https://gbf.wiki/Ancient_Bow_of_Artemis) | 0.5 | 6 | 7 | — |
| 950 | 創樹方陣・背水（小） | [極神剣](https://gbf.wiki/Godsworn_Edge)・[ニーベルン・メッサー](https://gbf.wiki/Nibelung_Messer) | 0.5 | 6 | 7 | — |
| 1312 | 海神方陣・背水（小） | [冬ノ霜柱](https://gbf.wiki/Winter%27s_Frostnettle) | 0.5 | 6 | 7 | — |
| 1572 | 海神方陣・背水II（中） | [スピリット・オブ・マナ](https://gbf.wiki/Spirit_of_Mana) | 0.66 | 8 | 10 | — |

- [gbf.wiki の背水式](https://gbf.wiki/Weapon_Skills#Enmity)に従い、攻撃者のHP減少率を x = 1 − 現在HP / 最大HP として、各武器の上昇率は **残HP50%の係数 × x × (1 + 2x) × (1 + 対応する方陣加護等の合計% / 100)**。HP100%では0%。生存中は1%未満でも実際のHP率を使う。属性一致が必要。12本ともメイン・サブで有効。冬ノ霜柱の背水のみ武器Lv120以上が必要で、Lv未指定時は適用しない。
- [GameWithの方陣背水表](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/301895)で加護・重複・上限を照合。神石加護は対象外。同一武器を含む方陣背水は加算して上限800%。通常背水も独立に800%で制限し、両者の倍率を乗算する。[HP依存計算](../../packages/calculator/damage/normal/hpDependentAttackCalculator.ts)から両方の基礎ダメージモデルに渡す。[回帰テスト](../../tests/unit/calculator/weapon/magnaEnmity.test.ts)で通常攻撃、対応する奥義・アビリティ、加護、HPと上限の境界を確認。

### 武器詳細との照合（2026-12-26）

受信済みの武器詳細7本で本家武器ID・枠・スキルIDを照合。コロッサスブレード・マグナの第1枠（292）は登録どおり。下記6本は背水6枠と第1スキル3枠を追加した。ティアマトボルト・マグナとセレストクロー・マグナの第2枠は従来のEX扱いを固定スキルに修正。名称・大小は受信した表記を優先した。公開資料の効果量と習得条件は実測未確認。

| 本家武器ID | 武器・効果量の参照先 | 背水の枠 / ID | ほかの枠 |
| --- | --- | --- | --- |
| 1040007000 | [オールド・エッケザックス](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71701) | 2 / 365 | 刹那II（364）を追加 |
| 1040111300 | [冬ノ霜柱](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/158278) | 2 / 1312（Lv120） | 刹那II（1311）を追加 |
| 1040700600 | [世界樹の蔦弓・マグナ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72106) | 1 / 73 | — |
| 1040502600 | [ティアマトボルト・マグナ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72040) | 2 / 287 | 攻刃II（41）はID照合済み、効果量未接続 |
| 1040703400 | [オールド・アルテミスボウ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72115) | 2 / 943 | 攻刃III（101）を追加 |
| 1040604300 | [セレストクロー・マグナ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72076) | 2 / 318 | 攻刃II（114）はID照合済み、効果量未接続 |

- 火・水の刹那IIはSLv1・10・15の順で方陣攻刃3・12・14.5%、技巧発動率0.8・5・6.5%。他のSLvは補間しない。いずれも対応する方陣加護の対象。
- 光の攻刃は[GameWith](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72115)に攻刃II表記もあるが、武器詳細の騎解方陣・攻刃III（大）に従い既存の方陣攻刃大の表を使用（SLv1・10・15・20で6・15・18・20%）。同じ101を参照するシュヴァリエボルト・マグナ、シュヴァリエボルト・クレド、シュヴァリエハープ・マグナにも適用される。

### 未確認・要検証事項

- SLv1〜15は[既存のHP依存係数表](../../data/catalog/weapon-skill-hp-dependent-attack-tables.v1.json)を共用。中のSLv1だけは[gbf.wiki](https://gbf.wiki/Weapon_Skills#Enmity)と[初心者向けWiki](https://w.atwiki.jp/gbf_beginner/pages/87.html)の0.66%を1572の個別定義で優先した。[神ゲー攻略](https://kamigame.jp/グラブル/ゲーム知識/スキル-背水.html)は0.7%で、丸めによる差かは不明。通常背水の既存値は維持した。
- 大・小のSLv16〜19は確かな係数を確認できず、補間せず未解決を通知。小のSLv20はティアマトボルト・マグナとセレストクロー・マグナで7.5%。中間SLvと加護適用時の端数処理は実測未確認。

## 堅守による被ダメージ補正（2026-12-26）

[武器スキル](../../data/catalog/weapon-skills.v1.json)の通常17 IDと方陣4 ID、参照元58本を対象とした。以下は二次資料に基づく下書き。表は防御上昇率に変換する前の[堅守係数](../../data/catalog/weapon-skill-rate-tables.v1.json)。

| サイズ | 通常 skill_id | 方陣 skill_id | SLv1 | SLv10 | SLv15 | SLv20 |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| 小 | 414〜419 | 2332 | 0.5 | 6 | 7 | 未確認 |
| 中 | 420〜422、424、425 | 2325、2327、2328 | 1 | 8 | 10 | 11 |
| 大 | 426〜431 | — | 3 | 10 | 12.5 | 13.5 |

- [gbf.wiki の堅守式と係数表](https://gbf.wiki/Weapon_Skills#Garrison)、[神ゲー攻略の効果量表](https://kamigame.jp/グラブル/ゲーム知識/スキル-堅守.html)を2026-12-26に参照。減少率 x = 1 − 現在HP / 最大HP として、各武器の防御上昇率（%）は **係数 × (1 + 対応加護等の合計% / 100) × (4x − x³)**。通常と方陣はそれぞれの加護対象。残HP100%で0、50%で係数の1.875倍、0%で3倍。0%は数式の境界試験のみ。例として無加護の大SLv15、残HP50%は23.4375%。
- 同属性のメイン・サブ武器が対象。同一武器や大小、通常・方陣の併用は加算。[GameWithの武器スキル効果量表](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/255060)（2026-12-26参照）の防御UP共通上限に従い、先制の壁など有効な武器防御を合算後に400%で制限する。武器別内訳は上限適用前。主人公の基礎補正と召喚石サブ加護の防御は別途加算し、属性軽減は従来通り乗算。
- [保存済み武器表](../../data/sources/weapons/wiki-catalog.v1.json)の全58枠を照合。Lv120解放は[メテオラ](https://gbf.wiki/Meteora)、フェアトラウエン、アームストロング家に代々伝わる名刀、ブラビューラ、慈愛の揺鈴、ランセット、君と僕の桃色水平線、[ドス](https://gbf.wiki/Gangsta_Knife)、愛々傘、エンシェントバンテージ、ウアス・セプトラ、醤箸玉杯。該当武器はLv未指定でも除外する。同じskill_idの別武器には適用しない。
- [ベルファスト](https://gbf.wiki/Belfast)（1040216400）はLv120で火の堅守（414）から紅蓮の堅守（426）に変化。Lv未指定時は変化前。変化後の本家IDは名称・属性から対応付けた暫定値。残る45本には追加の武器Lv条件を設定していない。各武器ページは2026-12-26参照。
- [被ダメージ予測](../../packages/calculator/damage/common/incomingDamageCalculator.ts)は主人公の現在HPを使用し、省略時は100%。攻撃力には加算しない。[回帰テスト](../../tests/unit/calculator/weapon/garrison.test.ts)で係数、装備Lv、加護、混成、属性、残HPと防御上限の境界を確認。

### 未確認・要検証事項

実機での係数、混成時の上限、覚醒防御と先制の壁を含めた上限判定、丸め順は未確認。表にないSLvは補間しない。SLv20の登録は各武器がそこまで強化できることを意味しない。仲間別の被ダメージ予測や連続被弾途中のHP更新は対象外。

## 経過ターンによる攻撃・連撃補正（2026-12-26）

[本家スキルID別明細](../research/effect-inventory/skills.csv)の16件・27本を調査。二次資料は2026-12-26参照。各攻撃者の属性に一致する効果をメイン・サブともに適用し、武器1本につき「ターン数 × 1ターンあたりの増分」と個別上限の小さい方を採る。加護対象は増分と個別上限を同じ倍率で増幅する。ターン数は単発計算の `turn`（省略時1）または戦闘・記録上のターン。ターン内の攻撃回数では増えない。

| 系統・出典 | 本家skill_id | 加護前の増分（%） | 個別上限と重複 |
| --- | --- | --- | --- |
| 進境（小） | 2356 / 2357 | SLv1で0.32、SLv10で0.50、SLv15で0.55。土は水から推定 | 通常加護対象。水の上限7%はSLv1（22ターン目）とSLv15（13ターン目）の戦闘記録から推定。SLv10（14ターン目）に暫定流用。土も同じ個別上限を推定適用 |
| [地裂の進境](https://gbf.wiki/Weapon_Skills#Progression) | 1201 | SLv1・10・15・20・25で0.55・1・1.2・1.5・1.8 | 15%。通常加護対象 |
| [進境（中）](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/255060) | 1352〜1357 | SLv1・10・15・20で0.43・0.7・0.8・1 | 10%。通常加護対象 |
| [六竜武器](https://gbf.wiki/Draconic_Weapons) | 1453〜1458 | SLv1〜20で0.1 × SLv | EX攻刃25%。加護なし。同属性の重複入力は最も強い1件のみ |
| [嵐竜方陣・暴風](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/94223) | 940 | SLv1・10・15でDA・TAそれぞれ0.04・0.175・0.25 | 方陣加護対象。[10ターン分](https://gbf.wiki/Weapon_Skills#Abandon)で止め、他の連撃と各75%まで加算。超過分は既存のオーバースキルへ |

- 進境は複数本を加算し、加護込みで合計75%まで。武器覚醒等の既存の属性攻撃40%枠とは別に集計する。通常攻撃・対応済みの奥義・アビリティの属性攻撃段階へ反映。六竜のEX攻刃はこの75%に含めない。
- [武器別の習得段階](../../data/sources/weapons/wiki-catalog.v1.json)と照合し、940と、1352のカラダンダ・レッドスフィア、1353の第九申行棒・ネーレウスの杖、1357のルーナトゥム・プサルテリウムはLv120以上が必要。同じIDでもそれ以外の参照武器にこの制限を広げない。
- [効果量表](../../data/catalog/weapon-skill-rate-tables.v1.json)は系列の値。個々の武器で到達できるSLvとは別に扱い、未掲載SLvを補間しない。[回帰テスト](../../tests/unit/calculator/weapon/turnGrowth.test.ts)で初回・上限・加護・解放・再開時を確認。手入力の実効連撃率には追加加算しない。

### 密偵の懐剣の土の進境（2026-12-26）

本家skill_id 2357に氷晶刃（2356）と同じ進境（小）の係数表を適用する。土の増分・個別上限はいずれも水からの推定値で、登録状態は下書き。武器Lv120以上・土属性が対象で、土の通常加護を増分と上限に適用する。SLv1・10・15にそれぞれ22・14・13ターン目から加護前7%の個別上限を適用。ティターン加護170%なら各18.9%。未登録SLvは補間しない。

10ターン分での暫定停止とその警告を廃止。未検証の効果量に対する警告は維持する。[回帰テスト](../../tests/unit/calculator/weapon/turnGrowth.test.ts)では水との無加護時の一致、個別上限の前後、土の加護と警告を確認。

### 氷晶刃の編成予測表示（2026-12-26）

提供された編成情報・武器詳細と画面3枚の通常・有利予測値を照合。武器は氷晶刃1本、武器Lv150、SLv1、第三スキル2356、解放Lv120。編成画面で選べる1・5・10ターンを照合した。11ターン目以降の水の推移は次の戦闘記録で検討した。

| 通常加護の合計 | 1ターン目 | 5ターン目 | 10ターン目 |
| --- | ---: | ---: | ---: |
| 0% | 0.32% | 未観測 | 未観測 |
| 170% | 0.86% | 未観測 | 未観測 |
| 340% | 1.41% | 7.04% | 14.08% |

両面の増分は0.32 × 4.4 = 1.408%。表示値1.41%をターンごとに足さず、丸め前の増分を使用する。

### 水の進境SLv10の増分（2026-12-26）

提供された氷晶刃Lv150・SLv10（2356）1本の編成応答4件を照合。メインは風鈴茸。通常・方陣とも武器スキル加護は0%。ターン指定は提供者の操作順、属性攻撃UPは編成予測の効果量欄に基づく。

| 操作順 | ターン | 水属性攻撃UP | 1ターンあたり |
| --- | ---: | ---: | ---: |
| 1 | 5 | 2.5% | 0.50% |
| 2 | 1 | 0.5% | 0.50% |
| 3 | 5 | 2.5% | 0.50% |
| 4 | 10 | 5% | 0.50% |

4件とも上限表示なし。SLv10の増分に0.50%を採用。上限はSLv1とSLv15の推定値7%を仮定し、加護なしで13ターン目6.5%、14ターン目以降7%と計算する。11ターン目以降と加護ありのSLv10は未観測。

### 水の進境SLv15の増分（2026-12-26）

提供された編成応答4件で氷晶刃Lv150・SLv15（2356）1本、メインは風鈴茸、通常・方陣の武器スキル加護はともに0%と確認。属性攻撃UPは0.55%、2.75%、5.50%、0.55%。応答に選択ターンの明記はない。提供者の申告した毎ターン0.55%と編成画面の選択肢（1・5・10ターン）から、順に1・5・10・1ターン目と推定した。

4件とも上限表示なし。

### 水の進境SLv15の上限推定（2026-12-26）

追加提供されたオールド・木人（火）の試用戦2戦で、メイン武器が氷晶刃、メイン召喚石が風鈴茸、サポートがカグヤであることを確認。戦闘応答に武器SLvの明記はなく、直前の編成観測と同じSLv15・武器スキル加護なし、毎ターン0.55%を前提とした。各戦の応答ターンは2から連続。主人公のみで69ターン159ヒットと22ターン46ヒット、計91ターン205ヒット。すべて非クリティカル、ミスなし。

- 下記SLv1と同じ乱数・切り上げ条件で、各ターンの乱数前ダメージ候補を求めた。1〜12ターン目の51ヒットは毎ターン約12.128〜12.152増える一次式、13〜69ターン目の154ヒットは約3750.524〜3750.716の一定値で説明できた。12ターン目から一定、または13ターン目まで同じ増分のモデルでは全件が一致しない。
- 増分0.55%から逆算した上限候補は約6.9918〜7.0089%。0.01%刻みでは7.00%だけが残るため、**加護前7%をSLv15でも採用**。12ターン目6.60%、13ターン目で7%に達する。[回帰テスト](../../tests/unit/calculator/weapon/turnGrowth.test.ts)では69ターン目まで確認。
- 照合例として計算機の進境効果量（%）を p、乱数前の値を 3596.111294125084 + 22.072757927060714 × p と置くと、[乱数候補](../../packages/calculator/damage/common/randomMultiplierInference.ts)が205/205ヒットで見つかる。同じ係数で上限なしでは72/205ヒット。この一次式は記録に合わせた照合用で、編成ステータスから独立に算出した値ではない。SLv15の加護ありの挙動、上限の直接表示、SLv10の上限は未確認。

### 水の進境SLv1の上限推定（2026-12-26）

提供済みの編成情報とオールド・木人（火）との試用戦4戦を照合。氷晶刃Lv150・SLv1の1本編成、メインとサポートはヴァルナ。水属性の主人公1人で31・34・24・27ターン、計116ターン。各戦闘開始後の応答ターンは2から連続し、攻撃したターンは応答の次ターン番号から1を引いた。主人公の通常攻撃181ヒットはすべて非クリティカルでミスなし。編成画面の増分を使い、通常加護合計340%と仮定した。

- [乱数候補の計算](../../packages/calculator/damage/common/randomMultiplierInference.ts)と同様に、観測ダメージを y、乱数を r（0.950〜1.050、0.001刻み）とし、切り上げ前の基礎値が (y−1)/r より大きく y/r 以下となる範囲を求めた。各ターン内で全ヒットに共通する候補を残した。
- 1〜21ターン目の139ヒットに共通の一次式を当てると、乱数前の増分は毎ターン約42.208〜42.215。22〜34ターン目の42ヒットは一定の基礎値約6709.514〜6709.519で説明できる。21ターン目を含めた一定値や、22ターン目まで同じ増分で伸びる一次式では全件を説明できない。
- この条件で増分0.32%を換算すると、加護前上限の推定範囲は約6.99967〜7.00041%。**水の進境（2356）SLv1の上限に7%を採用**。両面では21ターン目29.568%、22ターン目から30.8%。22ターン分の30.976%をそのまま使わない。
- 再照合の一例として、計算機が出力した進境の加護後%を p とし、乱数前を 5786.13421 + 29.97997 × p と置くと181/181ヒットに乱数候補が存在する。同じ係数で従来の10ターン停止は73/181、無制限の増加は145/181。係数はこの記録への当てはめに限り、計算機には登録しない。基礎攻撃力からの独立した再現やゲーム内上限の直接表示は未確認。

### 未確認・要検証事項

- [氷晶刃](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/381470)（2356）と[密偵の懐剣](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/543034)（2357）の進境（小）は武器Lv120で習得。公開表の小の増分・個別上限は空欄。土の実測値・上限、水のSLv1・10・15以外の増分とSLv10の上限、水の別加護での上限は未確認。
- [橄欖の弩の初ターン比較](https://kamigame.jp/グラブル/武器/SSR/橄欖の弩.html)と[ドラゴニックウェポンの最大到達ターン](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/189686)に合わせ、いずれも1ターン目から加算する暫定仕様とした。六竜SLv20は13ターン目に25%。初ターン0とする解説もあり、各系統の初回加算・重複・丸めは実機未照合。終末との装備可否は判定しない。

## 先制の刃・壁（2026-12-26）

[本家ID別明細](../research/effect-inventory/skills.csv)の11件・26本を[効果量表](../../data/catalog/weapon-skill-rate-tables.v1.json)に接続。属性は本家の効果文に従う。火・水・土・風・光・闇の順で、壁は光まで。未収録の闇の壁にIDは割り当てていない。

| 本家skill_id・根拠 | 参照武器 | SLv1 | SLv10 | SLv15 | 適用先 |
| --- | ---: | ---: | ---: | ---: | --- |
| [235〜240 先制の刃](https://gbf.wiki/Weapon_Skills#Preemptive_Blade) | 15本 | 5% | 15% | 20% | 通常攻刃に加算。通常攻撃と対応済みの奥義・アビリティに反映 |
| [241〜245 先制の壁](https://gbf.wiki/Weapon_Skills#Preemptive_Wall) | 11本 | 10% | 28% | 33% | 被ダメージ予測の防御補正に加算 |

- メイン・サブ共通。属性一致の攻撃者・被ダメージ予測対象に1〜8ターン目のみ適用。武器の解放Lvや主人公限定の追加条件は設定しない。加護の増幅なし。同じ属性・同じ種類は最大の1件を残し、刃と壁は併用できる。異属性の強い効果が他の属性を消さないよう、装備解決時の比較単位に属性を含める。
- 単発計算はリクエスト直下の `turn`（1以上の整数）を使用し、省略時は1ターン目とする。戦闘は `state.turn`、自動行動生成は進行中のターン、記録照合は記録上のターンを使用する。装備解決結果には有効期限を残し、9ターン目から攻撃・防御への集計を止める。
- [梵天添甲の解説](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72070)と[通常武器スキル効果量一覧](https://kikumarogaming.com/granbluefantasy-weaponskills/)も参照。後者の壁SLv15は空欄のためgbf.wikiを採用。[回帰テスト](../../tests/unit/calculator/weapon/preemptiveSkills.test.ts)にSLv、加護、異属性、同種最大値、攻防の併用、8→9ターンの継続を収録。

### 未確認・要検証事項

2026-12-26参照の二次資料による下書き。実機での数値・重複・失効タイミングの観測は未実施。未掲載SLvは補間せず未解決を通知する。武器ごとの到達可能なSLvは別条件。[保存済み武器表](../../data/sources/weapons/wiki-catalog.v1.json)でトーニーローズはLv120の変化後も開幕防御が残るため243の防御分を適用する。変化後の毒状態の敵に対するメイン限定軽減、楚歌や先制バリアなど別の効果は今回の対象外。

## 主人公の連撃・技巧とメイン限定アビ補正（2026-12-26）

[本家skill_idと参照武器](../research/effect-inventory/skills.csv)を[武器別の習得Lv](../../data/sources/weapons/wiki-catalog.v1.json)と照合。以下は2026-12-26参照の二次情報に基づく下書き。実機の数値観測なし。武器Lv未指定と解放前は対象外。指定SLv以外は補間しない。効果量のみ掲載の資料では各武器の最大SLvに限定して採用した。

| 本家ID・武器（効果量の出典） | 発動条件・対象 | 採用した効果量 |
| --- | --- | --- |
| [473 ピラム](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71774) | Lv120、主人公 | SLv15 DA約12% |
| [509 ウロボロス](https://kikumarogaming.com/granbluefantasy-ouroboros/) | Lv120、主人公 | SLv15 DA10% |
| [559 霧氷剣ペルソス](https://kikumarogaming.com/granbluefantasy-hoarfrost-blade-persius/) | Lv120、主人公 | SLv15 DA12.5% |
| [546 ヴァサーゴ](https://gbf.wiki/Vassago) | Lv120、主人公 | SLv1・10・15でTA0.5・6・7% |
| [558 ココ＆ミミ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72059) / [676 ラスト・シン](https://kikumarogaming.com/granbluefantasy-lyst-sin/) | Lv120、主人公 | SLv15 TA各7% |
| [961 ルーン](https://gbf.wiki/Luin) | Lv120、メイン、主人公 | SLv15 DA25%、TA15% |
| [580 ブリューナク](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71776) | Lv120、メイン、主人公 | SLv15 技巧6.5%。通常攻撃の有利判定に従う |
| [1003 不動国行](https://gbf.wiki/Fudo-Kuniyuki) | Lv120、メイン、闇属性の攻撃者 | SLv15 アビダメ20%、アビ上限10% |
| [1779 無明滅却杵](https://gbf.wiki/Bane_of_Avidya) | Lv100、メイン、主人公 | SLv10 アビダメ20% |
| [808 アスカロン](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71665) / [825 オートクレール](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71671) | Lv120、メイン、主人公 | 808のDAと825のDA・TAは効果量未確認。[実測値指定に対応](#連撃技巧系11件2026-12-26) |

[武器スキル調整まとめ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/286156)に基づき、連撃はDA・TA各75%、技巧は発動率を合算して1回判定する既存経路（基本倍率1.5倍）を使用。アビダメは武器分を合計100%に制限し、アビ上限100%と独立。メイン限定同士は同時発動しない。サブ可の6件は属性制限なしで本数分加算し、加護増幅は設定しない。[対象・配置の回帰試験](../../tests/unit/calculator/weapon/uniqueDamageSkills.test.ts)と[合算境界](../../tests/unit/calculator/weapon/otherWeaponSkillCalculator.test.ts)を参照。

### 未確認・要検証事項

- 473は[きくまろの10%](https://kikumarogaming.com/granbluefantasy-pilum/)とGameWithの約12%が相違。後者の概算を12%として採用。1003は[きくまろの30%](https://kikumarogaming.com/granbluefantasy-fudo-kuniyuki/)とgbf.wikiの20%が相違。保存済み武器表と同じgbf.wikiを採用した。どちらも資料間の差の原因は不明。
- 各武器のSLv依存性、加護対象外、複数本の加算は全組合せで実測していない。808・825は[Ascalon](https://gbf.wiki/Ascalon)・[Hauteclaire](https://gbf.wiki/Hauteclaire)にも数値なし。類似スキルの値や0%を登録せず、実測値限定の一部接続に変更。
- 対応範囲は装備効果と既存の攻撃計算。未対応の属性・行動そのものは追加していない。

## 雄飛・複合上限・共通上限16件（2026-12-26）

[本家ID別明細](../research/effect-inventory/skills.csv)の17本を[保存済み武器表](../../data/sources/weapons/wiki-catalog.v1.json)の同一武器・スキル枠と照合した。1875はフェディエル・フロートとシュレディンガー・リビルドの2本。武器Lv120以上で発動し、[1359 タミン・サリ](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/175315)のみLv150以上。Lv不明は不発。メイン・サブどちらでも属性一致の各攻撃者に適用し、通常・方陣の加護や280%条件は設定しない。

| 出典・本家skill_id | 1本の補正 | 加算先・上限 |
| --- | --- | --- |
| [雄飛](https://gbf.wiki/Weapon_Skills#Ascendancy) 1874 / 1875 / 1878 / 1879 | 奥義特殊10% | 30%。終末γの特殊分と加算。通常の奥義上限とは別 |
| [アーツストライク](https://gbf.wiki/Weapon_Skills#Striking_Art) 2145 / 2147 | アビ10%、通常5% | アビ100%、通常攻撃専用20% |
| [イクシードアーツ](https://gbf.wiki/Weapon_Skills#Zenith_Art) 2152 / 2154 | 奥義10%、アビ10% | 奥義100%、アビ100% |
| [イクシードストライク](https://gbf.wiki/Weapon_Skills#Zenith_Strike) 2161 / 2162 | 奥義10%、通常5% | 奥義100%、通常攻撃専用20% |
| [共通上限](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/302426) 487 / 678 / 996 / 1347 / 1359 / [1784](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/324709) | SLv10で5.5%、15で7%。1784のみ1で3%も登録 | 邪などと通常枠20%。通常攻撃・アビ・奥義に適用。通常攻撃専用枠・特殊枠とは別 |

同じスキルも本数分加算し、複合は効果ごとに既存の合算上限を適用する。終末・オメガγ相互の最大値選択には含めない。[必滅弓・再誕](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/423929)の280%条件は別スキル。[回帰テスト](../../tests/unit/calculator/weapon/uniqueDamageSkills.test.ts)で装備Lv・SLv・属性・加護・同時装備を確認。

### 未確認・要検証事項

2026-12-26に参照した二次資料に基づく下書き。雄飛・複合は定数表記に従いSLv非依存として扱う。共通上限の未掲載SLvは補間せず未解決を報告する。資料に残る旧奥義上限75%は採らず、既存の合算仕様を使用。全組合せの実機観測は未実施。装備効果の接続範囲に限り、個別の武器奥義・キャラ行動の対応範囲は変わらない。

## 固有の奥義・アビリティ補正（2026-12-26）

下書き。参照日2026-12-26。登録されたスキルIDと武器Lvを判定し、以下の8件は武器Lv120以上で発動する。Lv不明時は効果を付けない。加護なし。数値は百分率。表にないSLvは未解決とし、固定値として扱う822を除き補間しない。

| 本家IDと資料 | 条件 | 効果量 |
| --- | --- | --- |
| [535 魔女の真髄](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71974) | 火 | アビ上限 SLv15で暫定5 |
| [542 未来の幻視](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71784) | 土 | アビ上限 SLv15で5 |
| [803 天を統べる強風](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71747) | 風 | アビ上限 SLv1・10・15で2・4・5 |
| [822 狙撃の極意](https://gbf.wiki/Vlisragna) | メイン、主人公限定 | 奥義上限10。SLv依存は未確認 |
| [836 英雄たる証明](https://gbf.wiki/Dragon_Slayer) | メイン、風の味方 | 奥義ダメージ SLv10〜15で10 |
| [1069 壊崩の一撃](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72041) | 土 | アビ上限 SLv15で4 |
| [1115 魔導の熟達者](https://gbf.wiki/Roseate_Aetherial_Bow) | 火 | アビ上限 SLv1〜15の個別表。SLv1で1、10で3、15で4 |
| [1188 絶望の胎動](https://gbf.wiki/Disparia) | 闇 | アビ上限 SLv15で4 |

[760 スカンデレ・アルカヌム](https://gbf.wiki/Ultima_Weapons)は登録済みのオメガ第2スキルγで、属性・得意武器を問わず全員に奥義上限50%。[2210 終末γ](https://gbf.wiki/Dark_Opus_Weapons)の登録武器も第2スキルの段階に従いLv120から50%。同じ上限は編成順によらず最大1件。イクシード等と100%まで加算する。終末γの奥義特殊上限はLv210で2.5%、Lv240で5%に更新し、別枠で最大30%まで集計する。いずれも加護なし。登録された第2スキルの構成で計算し、任意の鍵への付け替えは未対応。

### 未確認・要検証事項

- 535は[きくまろGaming](https://kikumarogaming.com/granbluefantasy-illusion-scepter/)の5%と[Wiki](https://gbf.wiki/Illusion_Scepter)の約5%を採用。前回の[GameWith早見表](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/255060)調査値4%と差がある。SLv15の単体実測が必要。
- アビ上限6件はアーツ等と共通で100%まで加算。同名複数本も加算する暫定処理。個別の重複可否と上記数値の実機照合は未実施。メイン限定2件は武器補正まで対応し、その武器自体の奥義発動モデルは未対応。
- 回帰試験は `uniqueDamageSkills.test.ts`。編成からの発動判定、主人公と仲間の区別、γ併用と特殊上限の段階を検査する。

## アーツのアビリティダメージ上限（2026-12-26）

本家スキルIDは火1126、水1286、土1316、風1471、光1166、闇1302。同属性のアビリティダメージ上限に加護なしで加算し、技錬などと合わせて100%で制限する。奥義上限・アビリティ倍率・特殊上限には加算しない。

[武器スキル表](https://gbf.wiki/Weapon_Skills#Arts)と[ボンサイブレードの効果表](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/270277)を2026-12-26に参照。[共通表](../../data/catalog/weapon-skill-rate-tables.v1.json)の `arts-cap` にSLv1・10・15・20で順に5.5%・10%・15%・20%を下書き登録。武器固有のSLv上限は維持し、未登録段階では補間せず `weapon-skill-level-unresolved` を返す。実機未検証。回帰試験は `artsWeaponSkills.test.ts`。

## 武器の奥義補正とマグナ加護（2026-12-26）

- 武器の奥義ダメージUPは120%、奥義ダメージ上限UPは100%で制限する。属性判定・加護適用後に効果別に合算し、超過前の値も返す。特殊上限と与ダメージ加算は別扱い。[早見表の総覧](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/255060)と[2025年10月の変更報告](https://minigob-matome.blog.jp/archives/47668786.html)を採用。個別表の旧75%と相違する。覚醒との合算は実測待ち。
- [武器スキル辞書](../../data/catalog/weapon-skills.v1.json)の本家IDで秘奥17件、必殺13件、イクシード6件を[効果量表](../../data/catalog/weapon-skill-rate-tables.v1.json)に接続。通常秘奥と通常必殺は通常加護、方陣必殺IIは方陣加護、巌迫の秘奥とイクシードは加護対象外。必殺の倍率・上限に同じ加護を適用する。武器ごとの習得Lv・スキル変化は個別判定せず、登録済みのスキル構成を使用する。
- [武器スキル表](https://gbf.wiki/Weapon_Skills)と[比較実装](https://github.com/MotocalDevelopers/motocal/blob/master/src/global_const.js#L2083-L2124)をもとに31件はSLv1〜15を登録。通常必殺大のみ早見表のSLv20も登録し、武器ごとのSLv上限は変更しない。[通常必殺小](https://kikumarogaming.com/granbluefantasy-weaponskills/)5件はSLv1・10・15のみ。未登録段階は補間せず `weapon-skill-level-unresolved` を返す。数値は下書き。回帰試験は `chargeWeaponSkills.test.ts`。
- 初期6属性のマグナ石は本家IDで共通の段階表を選ぶ。対応方陣へのメイン・サポート加護は0〜2凸50%、3凸100%、4凸120%、5凸140%、超越後はLv230から150%、240から160%、250で170%。サポートの段階指定がない場合は既存の最大段階を使用する。[段階表](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/21713)と[6属性の超越一覧](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/431313)を参照。
- 通常サブ枠・サブ加護専用枠では同属性にLv210から攻撃10%を[通常攻刃へ加算](https://gbf.wiki/Leviathan_Omega)。Lv250で主人公の被ダメージ予測にも防御10%を加算する。同種のサブ効果は最大1件を採用する暫定処理。重複時の挙動、通常攻刃との混成、防御は実測未確認。
- 以上は参照日2026-12-26の暫定仕様。回帰試験は `otherWeaponSkillCalculator.test.ts`、`magnaAuras.test.ts`、`normalAttackAuras.test.ts` に収録。

## 読み分け

- UI・API・保存形式の説明は、現在文書化されている実装仕様です。
- 「暫定」「候補」「下書き」「未検証」の計算値は仮説のままです。ログ一致の範囲を一般化しません。
- 「未対応」「未接続」「保留」は実装状況です。実装するにはその時点の依頼と採用判断を参照します。
- 同じ段落に仕様と保留がある場合も、条件や根拠を切り離さずに読んでください。

### 2026-10-20：レンジャー・オリジンとリング・オブ・デス

- ジョブ一覧は81件。レンジャー・オリジン（170501）はコンプ用の最小登録で、Lv50のアビリティダメージ+2ポイント・弱体成功率+1ポイントを取得済み選択から加算します。旧保存・既定の80件には自動追加しません。使用中ジョブの成長値や既存集約値へ重複加算しません。新ジョブの自由アビ候補・戦闘アビリティは未実装です。
- 個人環境の「大事なもの」にリングHP・対光与ダメージの個別スイッチを追加。両方とも既定OFF。旧集約フラグからは復元せず、明示的な個別値だけ復元します。編成データと個人環境の既存の分離を維持します。
- HPは闇属性の戦闘HP補正枠へ30ポイント。対光与ダメージは闇→光の場合だけ既存枠へ10ポイントを加え、通常攻撃・既存アビリティ計算・武器奥義の共通入力から接続します。通常攻撃限定の既存補正は奥義へ流用しません。全最終値を一律1.1倍する方式や実測への係数合わせは行いません。
- 観測は闇主人公単独のHP・対光通常攻撃・初回フォールン奥義に限定。味方、アビリティ、追撃、固定加算、減衰境界、別条件は未検証として計算結果に警告を残します。既存の固定加算・丸め・減衰モデルの正確性を新たに保証しません。根拠は [大事なもの](../../knowledge/misc/memorial-items.md) と [収集メモ](../history/data-collection-notes.md)。
- 同日提供分と今後このユーザーから提供されるデータではシンボルム・アミキティアエ3.7%を条件とします。過去実測や全ユーザーの既定値は変更せず、個人環境の効果量として扱います。

### 計算機カタログ画面

- 召喚加護の`auraOverrides[].minimumLevel`は同じ解放段階内のLv条件です。選択された解放段階と一致する候補から、到達済みの最大Lv条件を使用します。神石6種（アグニス/ヴァルナ/ティターン/ゼピュロス/ゼウス/ハデス）のサブ加護は超越Lv210〜249で対応属性攻撃/HP各10%、Lv250で各20%。メイン/サポートの通常加護はLv230で160%、Lv250で170%、メイン限定の属性攻撃30%はLv240以降。通常サブ枠とサブ加護専用枠に適用し、同枠は最大値。従来の照合でハデス分の属性攻撃20%を手入力していた場合は、その分だけ外してください（他のバフは維持）。

- 編成画面は1920px・1440px・960pxで左右2カラム、900px以下で1カラムとします。外側グリッドの最小幅は0にし、保存欄の操作は折り返します。各パネル内のカード・入力欄は `inputs` / `results` のコンテナクエリで調整し、子要素の最小幅で隣のパネルへはみ出さないようにします。レイアウト変更時は設定欄を展開した状態でも3サイズの重なり・横スクロールを確認してください。

- 暴君は戦闘最大HP、修羅は最大HP確定後の開始時HPへ別々に適用します。`battleHp.protagonistStart` / `characters[].start` が開始HPとダメージ内訳を返し、戦闘設定の `protagonistInitialHp` / `characterInitialHp` へ渡します。戦闘中の再計算・回復では再適用しません。旧保存設定は編成画面から戦闘を開き直してください。効果量・実測範囲は `knowledge/mechanics/battle-start-hp.md` を参照。

- リミテッド武器30本の覚醒は `data/catalog/weapon-awakenings.v1.json` で、対象ID・選択可能な2タイプ・Lvごとの増分・出典を管理します。武器を右クリックして「覚醒タイプ」「覚醒Lv1〜4」を選択すると、加護対象外の効果を共通計算へ接続します。4凸Lv150未満は効果を停止して設定を保持。武器の表示HP/ATK自体へ割合効果を足しません。`awakening.formCode` の `limited-attack` / `limited-defense` / `limited-charge` / `limited-ability` / `limited-healing` / `limited-multiattack` は計算機用のIDです。実機番号はカタログの武器別 observedGameForms で確認済みの組合せのみ接続します（パラゾニウム1＝攻撃、フォールン7＝連撃）。元の番号は保持し、計算・選択画面の両方で解決します。他武器へ推測拡張せず、未知の設定は警告・選び直しへ誘導します。キャラ覚醒・他シリーズの武器覚醒とは別です。
- 編成済みキャラは左クリックで選択、右クリック（またはフォーカス後Shift+F10）でキャラクター情報ダイアログを開きます。Lv・＋・表示HP/ATK・自動算出設定・LB/指輪/覚醒の既存入力をダイアログ内で編集し、変更は即時計算・保存します。カードにはステータス要約だけを表示し、自動計算後にカードと開いているダイアログの値を同じ編成枠へ更新します。
- キャラの画像は`data/catalog/character-images.v1.json`のナレッジIDと公開マスターIDの対応表から、ローカルの`/images/character/{masterId}_01.jpg`を組み立てます。スタイル2は`styleId: 2`と`_01_st2.jpg`を使用し、同一マスターでも画像を分けます。選択ダイアログと編成枠で遅延読み込みし、未対応・読み込み失敗時はアイコンを残します。編成の既存IDは変更せず、数値IDの編成も画像・名称の表示に限って通常スタイルへ照合します。数値IDだけからスタイル2を推定しません。
- 画像対応表の再生成はリポジトリ直下から`node scripts/collection/import-character-images.mjs <Cargo JSONまたはJinaテキスト...> --date=YYYY-MM-DD --apply`を実行します。入力は公開Wikiの`characters`テーブルの`id,_pageName=name,element,rarity,jpname,link_gamewith,style_id`（Cargo出力の項目名は`link gamewith`/`style id`）を含む全ページで、スクリプトは通信しません。英名/既存出典URL・属性・レアリティによる照合に加え、`character-image-resolutions.v1.json`の個別照合結果を優先します。個別結果はページ名・ID・スタイル・日本語名・属性・レアリティ・指定したGameWith記事番号の整合を検査し、入力不足や不一致時は書き込み前にエラーにします。属性`Any`の例外も個別指定が必要です。同一マスター＋スタイルの重複は採用しません。画像表示のための二次情報であり、キャラの検証ステータスは更新しません。
- 編成画面のキャラ・武器・召喚石選択ダイアログは、属性・レアリティ・武器種（武器のみ）と検索語を、選択後・キャンセル後とも同じページ内で保持します。条件は種類別に独立し、召喚石は通常枠とサポート枠で共有します。別枠を開く際はその枠の候補を保持中の条件で再検索します。ページ再読み込み時は初期化します。
- ローカル計算機の `/progress.html` は、武器・召喚石・キャラクターの計算機カタログを実行時に集計し、登録進捗と登録済み一覧を表示します。
- 現時点の総数（進捗率の分母）は `data/catalog/calculator-catalog-targets.v1.json` で管理し、確認日と根拠を必ず併記します。
- 登録数が基準件数を超えた場合は、どちらかの対象範囲が異なる可能性があるため、画面上で要確認として表示します。
- 画面とAPIにはコミット済みのマスタデータだけを載せ、生レスポンス、個体ID、アカウント情報、ローカル保存先は含めません。

### 主人公の強化設定

- ローカル計算機の主人公を右クリックするか「強化設定」を押すと、ジョブLv・ML・極致と、ダメージ計算やバトルに影響する主人公LBを入力できます。計算接続済み43項目は個別フィールド、未接続45項目はゲーム内IDをキーとする`otherLimitBonusLevels`へ保存します。獲得EXP・RANKポイント系の2項目は画面に出しませんが、旧保存データとの互換性は維持します。LBは用途別のアイコン付きグループへ分け、各見出しに設定数と「計算接続済み」または「入力・保存のみ」を表示します。非対応のML・極致は無効表示です。
- LBは★0〜★3で、攻撃力は累計0/500/1500/3000、HP・HP II・味方全体HPの各項目は0/300/600/1000。全体コンプリート補正前の小計に加算します。HP IIは★0・★3の表示HP差分を実機確認済みで、★1・★2は実機LB一覧の表示効果量に基づきます。クリティカルLBは無印・II・IIIを各0/1/3/5%の独立抽選として扱い、発動時に同率のダメージを加算します。武器クリティカルとは別に抽選し、同時発動時は武器側のダメージボーナスへ加算します。通常技巧率は発動率100%を上限とし、クリティカルD表示を`min(技巧超過率÷2, 100%)`（2026-10-09の技巧101.4%・ファング6発は追加補正なしに一致するため、ファングに限り超過2%未満を0とする暫定モデル。他の攻撃は従来モデルを維持。発動境界は未確認）、武器クリティカルのダメージボーナスを`50% + クリティカルD表示×0.5`として扱います。味方全体HP LBは主人公と自動算出対象キャラの表示HPへ加算します。手入力の表示HPには既に含まれる前提で再加算しません。得意武器攻撃LBは各0/1/3/5%で、第1専用3項目、第2専用3項目、両方が対象の2項目を分け、同じ武器に有効な率を合算して武器単位で四捨五入します。連撃系LBはDA3項目・TA2項目を各0/1/3/5%として既存の非武器連撃率へ加算します。6属性の属性攻撃LBは各3項目あり、それぞれ累計0/1/3/5%を一致する属性の属性攻撃枠へ加算します。クリティカルLBは無印★1・★3、II★3、III★3、複数LBの同時発動、および武器技巧47.7%・82.15%・100%とIII★3の同時発動時の加算が実戦検証済みです。技巧47.7%ログでは両方不発・LBのみ・武器のみ・同時発動の4状態も確認済みです。無印★2、II・IIIの★1/2、オーバースキル変換率の別超過量と表示上限は下書きです。キャラクターへの味方全体HP LB、連撃系LBの実戦適用、第2専用LBの正方向、火以外の属性攻撃LBの計算モデルも下書きです。
- LB選択は編成に保存します。ジョブ変更時は接続済み・未接続とも★0へ戻します。deck単体には振り分けがないため、変換後は現在のLBを手動設定してください。戦闘ログ解析では、戦闘開始前に収録された同じジョブのLB一覧がある場合、割り当てだけを取り込みます。表示ATK/HPへLBを再加算しません。上限LBのID36/39/118はotherLimitBonusLevelsに保存し、下書き接続します。
- Rank・ジョブ・装備等を解決できない直接入力モードは、二重加算を避けるためLBを追加せず確認事項を返します。

## 実測戦闘ログとの照合

### 記録に依存しない行動生成

戦闘最大HPは武器HP補正の有無によらず割合補正後を切り上げ、固定HPを加える暫定モデルです。ハデスLv250のサブHP加護だけの保存記録でも整合しますが、他加護や久遠/御朱印帳だけの端数条件への一般化は未検証です。編成表示HPと区別し、`fractional-rounding-unresolved`を維持します。根拠とカバレッジは`knowledge/mechanics/battle-start-hp.md`を参照してください。

通常は編成・計算画面で編成を選び、「戦闘シミュレート」で進めます。浴衣イルザの1〜3アビはメンバー欄のボタン、奥義は「奥義 ON 攻撃」で使用します。`POST /api/simulate-turn`が編成の各構成要素から行動とダメージ候補を計算し、ブラウザーが行動順に敵HPへ適用します。行動を事前生成する操作は不要です。

- キャラの編成表示HP・ATKは浴衣イルザ・闇シンダラ・サリエルのLv80に限り自動算出します。`displayedStatMode: auto`では基礎値・＋・覚醒・LB固定値・指輪/アーティファクト固定値・武器/通常召喚石・得意武器20%を合成し、既存のoverride値を再利用しません。サポート/サブ加護石のステータスを除外します。キャラ欄で直接入力との切り替え、LB・覚醒・指輪固定値の編集、内訳の確認ができます。未設定の強化は0。対応外Lv/キャラ/装備は推測せず入力不足を案内します。
- 自動算出の入力となるキャラ強化設定は編成と一緒に端末保存し、算出済みHP/ATKは保存せず再計算します。戦闘へ移る直前にも現在の装備で再計算します。戦闘最大HPは`battleHp`で別計算し、解決済みの通常/方陣HPスキル、召喚HP加護（サポートはalwaysのみ）、固定HP加護、久遠、闇シンダラの御朱印帳を接続します。固定の覚醒/LB/指輪HPを再加算せず、武器HP400%上限とHPオーバースキルを暫定適用します。戦闘設定の`characterMaxHp`を前衛枠番号で引き渡し、表示値を上書きしません。旧戦闘設定は編成画面から開き直してください。未構造化加護・武器覚醒/AX・固有パッシブ等の全面対応は保留です。未対応キャラの表示値は引き続き実機値を入力します。
- 最大HP減少は、暴君の `weapon-hp-down`（武器合算70%上限・加護強化なし・別乗算）と召喚加護の `character-hp-down`（HP増加枠から減算）を分離します。ベリアルは0〜4凸サブ限定・重複不可・全属性、デスは3/4凸メイン限定・闇属性で、5凸には減少がありません。固定HPは減少計算後に加え、HP1を下限とします。表示HPは変えず、減少後も開始時は満HPです。枠・丸めは下書き、ベリアルメインのHP上限固定、誘惑等の未登録武器減少、戦闘中の最大HP低下やHP消費は別途対応です。
- 選択画面のナレッジIDは保存したまま、`characterIdentity.ts`の明示的な対応表を通して、実装済み3キャラの計算用マスターIDへ解決します。画像対応表だけで戦闘モデルを選んだり、同一マスターの別スタイルを推定したりしません。回帰テストには数値IDだけでなく選択カタログのIDも使用します。

- ジョブ・メイン武器・前衛キャラ・メイン召喚石の効果を個別判定します。人数や並び順を変えると、反応・弱体の適用順も変わります。未対応キャラを黙って省略せず、ターン全体を未確定のままエラーにします。
- 1ターンAPIは`calculation`（単発計算条件）、`characters`（枠別HP率・任意の実効連撃率と開始時ランダム強化）、`mode`、`secondsPerTurn`、任意の`state`を受け取ります。継続時は直前の`endState`を同じ編成・経過秒数条件で渡します。状態には神伝Lv・累計hit数・他化自在待機・菓製猛虎の累積と秒期限・刑死のターン期限を含みます。実測ログは入力しません。
- 画面の初期モードは下振れの比較シナリオです。キャラ連撃率未入力を0%とは断定しません。通常モードは実効DA/TA率が必要です（確定TAの行動を除く）。主人公の率は既存の編成計算を使用し、神伝Lvや開幕オーバースキルによる時間変化は未接続と明示します。画面の抽選はシード固定を行いません。
- 各攻撃の通常計算には、その時点の弱体・神伝Lvと現在HPを渡します。自動アビリティは武器技巧不発・乱数0.95〜1.05の候補値です。イルザ1アビの確定クリティカルは有利属性に適用します。アーティファクト開始時ランダム強化の装備者には選択を要求し、未指定を「効果なし」に変換しません。計算画面で選んだ単発の攻撃者・手入力弱体は戦闘初期状態に流用しません。
- 戦闘中のHP率は各人の現在HP÷戦闘最大HPから毎回計算し、表示HPや保存済みキャラ設定のHP率で置き換えません。生存時の単発/自動アビ計算は `0 < HP率 <= 100` を受け付け、1%へ切り上げません。HP0の人物は行動生成から除外します。バリア吸収後の実HP減少・回復・取り消しを次の渾身/背水へ反映します。
- 敵最大HP・経過秒数・キャラの率と強化条件は開始前に設定し、開始後は固定します。敵撃破後の後続hit・効果・反撃は適用しません。取り消し・リセットはHPと行動状態をまとめて戻します。計算中は回復・リセット等の競合する操作を無効化します。
- 浴衣イルザの手動使用は同じAPIへ追加の `action: { kind: "ilsa-ability", characterSlot, ability: 1|2|3 }` を送ります。`advancesTurn: false` の応答では敵反撃も発生しません。`state.ilsa` が不散花・アビ再使用可能ターン・強化/弱体期限・再行動数を保持します。通常ターンは `characters[].chargeGauge` と `ilsaChargeEnabled` でイルザの奥義を選択し、再行動の各行動で判定します。奥義後は2アビだけ再使用可能になります。
- 1アビの闇追撃は `battleEffects.abilityNormalPursuitPercent` のアビ通常枠として独立計算し、同枠は最大値。一般上限・確定クリティカルも有効な闇属性の攻撃者へ渡します。奥義とアビリティは通常3分割を適用せず1hit。2アビはダメージ計算後に防御DOWNを付与し、攻撃力25%DOWNは敵ダメージ計算前に適用します。
- 戦闘不能枠は `defeatedPositions` で指定し、行動から除外します。味方の新たな戦闘不能で、生存中のイルザは不散花+1（最大3）・全アビ再使用可能。同じ戦闘不能を継続要求で再加算しません。ブラウザーの敵反撃による戦闘不能も直ちに表示/状態を更新します。回復後の再戦闘不能は再び数え、交代は未実装です。
- 対応範囲は下書きです。他キャラの自動アビリティに実測未一致が残るため総ダメージも参考値です。奥義は下記のメイン武器と浴衣イルザに対応。浴衣イルザ以外の手動アビリティ、召喚・交代・劇毒は未対応。イルザTAのゲージ増加24%は暫定値で、追加上昇補正と端数処理は未検証。主人公は通常SA10/DA22/TA37%を接続し、メイン装備のエレシュキガルLv1以上で闇属性の主人公・イルザにゲージ上昇量−200%を適用します。他キャラのゲージ増加は未接続です。イルザ2アビは不散花別の実測4ライン候補、奥義は標準表を使用。奥義の覚醒ダメージ/上限と固定加算2000を接続し、固定加算は乱数乗算後・クリティカル/減衰前に適用します。奥義専用武器効果、アビ/奥義の武器技巧抽選と上限貫通、イルザの不死身は未接続。ユーズド・木人の反撃先は敵対心による抽選または指定枠。他の敵の行動は生成しません。主人公自動アビリティは闇ランサー・オリジンLv40以上に限ります。

武器奥義は戦闘画面の「奥義 ON」で主人公のゲージ100%時に発動します。対応段階はフォールン・ソード4凸Lv150、エレシュキガルLv250、トロピカルフェアリーと与力十手4凸Lv120以上、プレイ・オブ・テンペランス、ロムフェーヤ、神杖エクス・ハマルティアLv100以上、タンザナイトブレイド4凸Lv120以上、火のヴァッサーシュパイアーとウシュムガルLv150以上に限定し、未対応武器は発動時に明示エラーとします。武器プロフィールは `weaponChargeAttack.ts` に集約し、1276の奥義切替時は第2枠、通常はメイン枠から解決します。

- フォールンは標準表・倍率5・固定加算4000（既存4発で一致する候補）。自己闇攻撃10%累積/最大30%、クリティカル30%・倍率50%/3.5T、全体バリア1500/3.5Tを奥義ダメージ後に付与します。属性UPは破壊追撃へ乗せず、クリティカルは各hitで独立抽選します。
- エレシュキガルは倍率10.5・標準表1.5倍・固定加算2000の候補。消去可能な敵強化1個消去、自己確定TA/1.5T、他の闇キャラの再攻撃・通常与ダメ50000/当該ターンを適用します。複数回行動は最大値、通常固定与ダメは双子緒虎と最大値。確定TAはT1付与ならT2までです。
- 武器奥義は主人公の通常攻撃・通常後反応を置換し、論理hitは1。他化自在の発動条件は奥義回数とTA回数の合計で数えます。主人公が奥義のターンも敵反撃を計算し、バリアは吸収残量と期限を保存・復元します。
- 奥義計算にはアビリティ専用40%/20%・アビLB・アビコンプリートを含めません。主人公の奥義LB21/35/41/91は奥義だけへ加算。武器奥義のクリティカル分岐は基礎分岐と別に計算して各hitで抽選します。
- これらは下書き。対応奥義のチェインバーストと登録済み武器スキルは上記の範囲で反映します。ジョブ固有奥義補正、アビ/奥義の武器技巧抽選、被ダメージ時ゲージや追加上昇補正、他武器/他段階は未対応です。バリアは現在の木人反撃へ接続、敵強化の消去は状態リストまでで敵強化の数値計算は未対応です。

一括生成の検証には戦闘画面の「行動ルールの詳細検証」から`/actions.html`を開きます。同じ行動ルールをHTTPの`POST /api/generate-actions`、読み取り専用MCPの`generate_battle_actions`、CLIでも使用できます。

```powershell
pnpm run build
node scripts/generate-battle-actions.mjs examples/battle-actions-request.v1.json <新規ローカル出力.json>
```

- 入力例は合成編成です。ユーザーの設定・記録は含みません。実編成で使う場合は`deckConfig`を差し替え、出力は`%LOCALAPPDATA%/GBFHelper/development/captures/`等のGit管理外へ保存します。CLIは既存ファイルを上書きしません。
- 前衛はLv80以上の闇シンダラ・サリエル・浴衣イルザに対応し、0〜3人・空き枠・並び順を編成から解決します。主人公の通常行動は共通、ランサー・オリジンの分割・反応はLv40以上、テル・イブラームIIはメインエレシュキガルLv220以上、他化自在はメイン4凸ヴェルサシアの時だけ適用します。他ジョブの固有行動は未対応です。
- `chargeAttack: false`と`manualAbilities: false`を必須にし、1〜100ターンを生成します。通常攻撃、分割と武器追撃のhit数、サリエルの開幕3回行動、通常攻撃後の自動アビリティ、シンダラ/刑死/他化自在の適用順と期限、神伝の槍手Lvを下書き接続します。ターン終了時のテル・イブラームIIは奥義即時発動可能という効果イベントだけで、奥義OFFのままです。
- `multiattack.mode`は`minimum`/`maximum`/`sample`。連撃率未指定の前2者は既知の確定連撃だけに制約された比較シナリオで、総ダメージの上下限ではありません。抽選には`rates.protagonist`/`cidala`/`sariel`の`doubleAttackRatePercent`・`tripleAttackRatePercent`を全補正込みで明示します。`openingFourTurns`へ同じ2項目を指定すると開幕4ターンだけ置き換えます。イルザの確定TA、開幕サリエルの確定TA、シンダラの確定連撃を優先します。エレシュキガルのオーバースキル効果を無条件・永続の確定TAに置換しません。
- 連撃率の自動合成、神伝Lvに伴う連撃率変化は未対応です。神伝Lvの攻撃補正と反応hit数は進行しますが、率は入力した実効率を継続使用します。シードは32bit非負整数で既定1、抽選はバージョン固定のLCGです。ゲームの乱数列を再現するものではありません。
- `secondsPerTurn`は必須で、180秒弱体をターン数に読み替えません。各行動は当該ターン開始時刻で発生する仮定です。全員生存、単体敵、全攻撃命中、弱体成功、敵行動/解除なしのシナリオです。自動アビリティは計算条件未指定時に`damage: null`を返し、未計算を0ダメージと表現しません。敵HP・味方HP・毒・奥義ゲージ・アーティファクト抽選等を含む戦闘全体のシミュレーションは未完成です。
- 各`kind: "normal"`イベントの`calculationPatch`は、通常計算APIの`mythicalLancerLevel`、`battleEffects`、キャラ選択と双子緒虎の有無です。HP・アーティファクト条件は別途明示します。キャラの`attacker`は既存条件とマージし、主人公へ渡すときは`attacker`を外してください。パッチの弱体状態は生成時点の値であり、実測状態からのコピーではありません。
- 生成器は`recordedBattleParser`/`recordedNormalAttackState`に依存しません。記録は生成後の検証にだけ使用します。モデルの根拠・保留事項・未対応効果と編成解決の警告は、HTTP/MCP/CLIの全経路で保持します。

### 自動アビリティの候補ダメージ

`/actions.html`の「自動アビリティのダメージ計算」を有効にすると、各発動の1hit・合計範囲を表示します。**一部の減衰ライン・丸め・倍率は候補で、編成からの独立計算による既存ログとの一致は未達です。** 総ダメージによる編成順位の判定にはまだ使えません。

- 単発入口はHTTP `POST /api/calculate-automatic-ability`、読み取り専用MCP `calculate_automatic_ability_damage`。入力は`{ abilityId, calculation, criticalDamageBonusPercent? }`で、`abilityId`は`mythical-arms` / `mission-chocolate` / `scythe-of-execution` / `other-self`です。`calculation`には通常攻撃と共通の編成・敵・加護・HP・modifiers・攻撃者・発動直前の弱体を渡します。`random`と`calculationModel`は受け付けず、0.95〜1.05の0.001刻み、articleモデルの基礎攻撃式を使います。
- 対象はランサー・オリジンLv40以上、闇シンダラ、サリエル。他化自在はメイン4凸ヴェルサシアが必要です。イルザには今回の条件での自動アビリティがありません。主人公のジョブLv補正（アビダメ40%・上限20%）、アビリティLB、指輪のアビ上限、アーティファクトのアビダメを接続します。通常専用の上限・増幅・固定加算は含めません。貫破の防御無視は共通で適用します。
- `modifiers.abilityDamagePercent` / `abilityDamageCapPercent`は大事なもの等の共通追加補正で、主人公LB・コンプリート分を含めません。主人公LBは`otherLimitBonusLevels`の5/32/84/89を読み、`abilityDamageLimitBonusPercent` / `abilityDamageCapLimitBonusPercent`の明示入力時はその値で置き換えます（0も有効）。主人公だけに適用し、仲間には明示入力のLBも加算しません。`deckConfig.protagonist.completedJobIds`の選択済みジョブからアビダメ・上限のコンプリート補正を解決し、Class V条件を反映します。未入力時は全取得を仮定せず未反映の警告、空配列は取得なしです。
- この共通追加補正の入力規約は通常計算APIのアーマーブレイクにも適用します。2026-10-04より前の画面・通常APIで保存したリクエストや、主人公専用分を手加算した自動アビリティ入力を再利用する場合は、`abilityDamagePercent` / `abilityDamageCapPercent`から既に含めたLB・コンプリート分を除き、取得済みジョブを`completedJobIds`へ指定してください。古い合計値を自動判別して差し引く処理はありません。計算画面では保存編成を開いて再計算すると新規約で生成します。旧戦闘セッションを混用しないよう保存キーをv2に変更したため、戦闘画面は編成画面から開き直します（保存編成は維持）。
- 自動アビリティの`trace.damageContributions`と`trace.capContributions`で、共通入力・LB・コンプリート・ジョブLv等を個別に確認できます。モデル識別子は`automatic-ability-candidate-v4`（イルザは`ilsa-skill-candidate-v3`）。アビ/奥義は通常と同じ上限増加分ceilを使用し、`trace.thresholdRounding`に記録します。`基礎ライン + ceil(基礎ライン × (上限UP% / 100))`のNumber演算順を維持してください。通常/方陣渾身は効果量・加護乗算・同枠合計・倍率変換の途中で丸めず、表示整形は計算へ戻しません。2026-10-05の2戦の残差6件と旧測定1件の差1を解消しましたが、旧診断の未接続加護の明示入力や未観測区間があり、モデル全体の検証済み化ではありません。
- `attenuationEvidence`は減衰設定の出典を返します。菓製猛虎（5000001）・サリエル1アビ（6000001）はキャラ詳細でID・4ライン・通過率を確認済み、ミソロジックアームズ・他化自在は候補です。設定確認は境界の実測や倍率・補正・丸めの検証と区別し、全体の`verificationStatus`は下書きを維持します。数値変更はなくモデル識別子も維持します。
- クリティカルは単発APIの明示入力（既定0、不発条件）。発動率からの抽選や通常攻撃の確定クリティカルを流用しません。ミソロジックアームズの素倍率は資料で確定できず1倍を仮置きし、結果に必ず警告を残します。概算上限から減衰ラインを一意に決定したものではありません。
- 行動生成API/CLIへ任意の`automaticAbilityConditions`を追加できます。例は下記。各キャラのHPを明示し、開始時ランダム強化がある場合は`artifactStartBuffs`も指定します。全ターン同じHP・アーティファクト状態、クリティカル不発のシナリオです。生成器は`abilityId`と`calculationPatch`を自動発動イベントにも付け、菓製猛虎/刑死/他化自在が**今回付与する弱体は今回のダメージには適用しません**。

```json
{
  "enemy": { "elementCode": "5", "defense": 10, "maxHp": 1000000000 },
  "modifiers": { "shipAttackPercent": 10, "furnaceAttackPercent": 10 },
  "protagonistCurrentHpPercent": 100,
  "characters": [
    { "characterSlot": 1, "currentHpPercent": 100 },
    { "characterSlot": 2, "currentHpPercent": 100 },
    { "characterSlot": 3, "currentHpPercent": 100 }
  ]
}
```

ローカル照合用入力は`{ "schemaVersion": 1, "cases": [{ "label": "任意", "request": { ...単発API入力 }, "observedDamage": [整数の実測hit] }] }`。ビルド後に`node scripts/compare-automatic-abilities.mjs <入力.json> <新規出力.json>`で実測範囲内件数・101候補との完全一致数・最寄り差を保存します。既存出力は上書きしません。生exportやアカウント設定はGit管理外へ置き、記録から条件を復元する工程と予測式を分けてください。

GBF Helper Connectorのレコーダーによる書き出しはオフラインで解析し、実測トレースと予測計算を分けます。
ビルド後、以下のスクリプトで編成・戦闘の書き出しを読み込めます。
出力には個人の装備設定や表示ステータスが含まれるため、`%LOCALAPPDATA%/GBFHelper/development/captures/`などGit管理外へ保存します。

```powershell
node scripts/collection/analyze-recorded-battle.mjs --deck-capture <編成export.json> --battle-capture <戦闘export.json> --output <ローカルreport.json> --defense 10
```

船・炉や大事なものを明示し、特定ターンの主人公通常攻撃を比較する例:

```powershell
node scripts/collection/analyze-recorded-battle.mjs --deck-capture <編成export.json> --battle-capture <戦闘export.json> --output <ローカルreport.json> --defense 10 --ship 10 --furnace 10 --account-bonuses <ローカル大事なもの.json> --mythical-lancer-level 5 --compare-turn 29
```

`--mythical-lancer-level`はその時点の神伝の槍手Lvの明示入力です。通常モードの省略時は開始時の槍/斧本数から算出します。`normalAttackComparison`は本体・自属性追撃・破壊追撃ごとに、予測範囲、乱数候補との完全一致数、最寄り候補との差を記録します。未知の追撃は未対応のまま保持します。一致しても数値や丸め順を検証済みに変更しません。

序盤を含め、記録された各通常攻撃の直前状態で照合する例:

```powershell
node scripts/collection/analyze-recorded-battle.mjs --deck-capture <編成export.json> --battle-capture <戦闘export.json> --output <ローカルreport.json> --defense 10 --ship 10 --furnace 10 --account-bonuses <ローカル大事なもの.json> --recorded-state
```

- `--recorded-state`は主人公の通常攻撃ごとに、直前の神伝の槍手Lv・HPと、既知アビリティの発動/状態更新から累積した敵弱体を使います。`--compare-turn`を併用すると1ターンだけ照合できます。明示した`--mythical-lancer-level`は記録Lvより優先します。
- 現在の敵弱体モデルは闇シンダラの累積防御DOWN・被ダメージ上昇（最終適用から180秒）と、サリエルの刑死（記録の終了ターンを優先）です。状態アイコンの末尾数字から効果量を推定しません。累積回数は既知アビリティ後に対象状態が表示された場合に数える暫定モデルで、既存の状態が残る状況での失敗/耐性判定や未知キャラの効果には対応していません。
- ヴェルサシアの他化自在は、主人公の無名アビリティに続く既知の`windoweffect`と敵状態更新を確認した後だけ、同ターンの通常本体・自属性追撃・破壊追撃へ被ダメージ20%UPを適用します。共通アイコン`7368`だけでは付与元・効果量・回数を決めません。単発HTTP/MCP入力は`battleEffects.enemyDamageTakenAmplificationPercent`で、与ダメージ増幅とは別乗算し、固定与ダメージ加算には掛けません。数値・枠・丸めは下書きで、奥義/アビリティへの適用、効果の自動生成、他の被ダメージUPとの共存・最大値選択は未対応です。
- 神伝の槍手Lvは記録を優先し、別途40hitカウンタの暫定モデルと比較します。通常本体・追撃・アビリティの正のダメージパケットは各1、複数hit奥義は1コマンドで1と数えます。欠落・不整合は警告します。反応中のLv変化を含む行動列の自動生成は未対応です。
- `normalAttackComparison.states`に攻撃ごとの条件と計算結果が入ります。トップレベルの`calculation`は開始条件の比較用計算です。1〜4ターンの奥義とパーティ全体の予測は別途実装が必要です。対応キャラの単発照合は下記を参照してください。
- HTTP/MCPの単発計算にも任意の`mythicalLancerLevel`と`battleEffects`を渡せます。後者は`enemyDefenseDownPercent`、`enemyDefenseDownBeyondCapPercent`、`enemySupplementalDamage`、`supportSkillSupplementalDamage`です。一般防御DOWNは50%上限、下限超過分を加算後に武器の防御無視を乗算します。サポアビ与ダメージはSupport Skill Bの最大値を使います。これらの数値・枠・丸めは下書きです。

破壊追撃の丸めを比較するときは、上のコマンドへ`--compare-destruction-rounding`を追加します。

- 旧丸め順の乱数前切り上げ、採用中の増幅/分割後の切り上げ、通常攻刃直後と増幅/分割後の切り上げ、EX攻刃直後と増幅/分割後の切り上げの4候補を比較します。すべて現行の渾身/背水倍率の精度を使い、旧精度を含む旧版の再現とは区別します。追加費用と出力を診断時に限るため、このオプションは通常のHTTP/MCP入力スキーマには追加していません。
- `normalAttackComparison.destructionRoundingComparison.candidates`は一致数/最寄り差、`pairwise`は候補同士の全乱数予測の差を集計します。`--recorded-state`では各攻撃の`comparison.destructionRoundingComparison`に101通りの整数予測・丸め前後の武器枠・実測照合を残します。
- 実測に最も一致する候補を自動採用しません。全乱数予測が同一なら同じ条件の追加記録では識別できないため、ATKや武器枠などを変える測定を検討します。候補はすべて下書きで、診断オプションは既定の予測を書き換えません。
- 効果量(%)を倍率へ変換した後に桁数をさらに減らさないでください。2026-10-03の追加記録では、渾身倍率の二重丸めを外し、乱数前切り上げを外した親ダメージ切り上げモデルが旧/新記録の主人公3成分に一致しました。詳細と未確定事項は`knowledge/mechanics/damage-calculation.md`へ記録しています。
- 診断付きの解析も装備設定や表示値を含むローカル専用ファイルです。`%LOCALAPPDATA%/GBFHelper/development/captures/`などGit管理外に保存します。

通常本体・追撃の丸めは`packages/calculator/damage/normal/normalAttackRounding.ts`をサーバーと戦闘画面で共有します。通常経路は減衰ライン増加分を切り上げ、増幅・分割後の整数親から追撃を切り捨てて生成し、その整数hitに被ダメージUPの切り上げ増加分を加算します。固定与ダメージは最後です。`beforePursuitRounding: "ceil"`はこのhit処理を表し、非分割にも使います。減衰ライン計算では先に上限%を100で割り、IEEE-754の積を正規化しません。汎用減衰関数の`thresholdRounding`は既定`none`で、通常経路から`ceil-increase`を明示します。アビリティの丸めは別途検証が必要です。破壊追撃の4候補診断も現行の共通丸め処理を使用し、旧版全体の再現ではありません。2026-10-03の旧/追加記録5,460hitは全件一致しましたが、モデルは下書きを維持します。

闇シンダラ(バレンタイン)・サリエル・浴衣イルザも攻撃順ごとに照合する場合は、`--recorded-state --compare-characters`を指定します。主人公と各キャラを`actorComparisons`へ分け、本体・自属性追撃・破壊追撃を集計します。未知キャラや有効なキャラクリティカルLBはエラーとし、黙って省略しません。

- HTTP/MCPの同じ単発計算へ`attacker: { characterSlot: 1, currentHpPercent: 100, coupledConfectionActive: true }`を指定できます。`characterSlot`は前衛の編成枠1〜3です。`coupledConfectionActive`はシンダラだけ必須で、双子緒虎の有無を明示します。アビリティ未使用時の通常攻撃を対象とし、行動回数の生成や奥義は予測しません。
- 各キャラの`attackOverride`/`hpOverride`は表示総ATK/HPです。通常LBの攻撃力/HP、覚醒の固定ATK/HPを再加算しません。属性攻撃・渾身・クリティカルの割り当ては`characters[].limitBonuses`へ保存します。戦闘開始前の`npczenith/bonus_list/<キャラマスターID>`がある場合だけ取り込みます。指輪・耳飾り・アーティファクト効果をLB一覧から推測しません。
- `characters[].awakening`は`formCode`と`level`、`perpetuityRing`は久遠の指輪の有無です。編成レスポンスから覚醒タイプと久遠フラグを保持しますが、覚醒Lvはキャラ詳細による補完が必要です。連撃覚醒Lv9の通常増幅5%とLv10の通常上限5%、久遠の別枠攻撃10%と上限5%は二次情報に基づく下書きです。キャラ選択時には主人公のジョブ/LB・HP計算・連撃率・アーマーブレイクを流用しません。
- 記録に不足する設定は`--character-settings <ローカルJSON>`で補えます。形式は`[{ "characterId": "3040512000", "limitBonuses": { "elementAttackLevels": [3], "staminaLevel": 3, "criticalLevels": [0,0,0] }, "awakening": { "formCode": "4", "level": 10 }, "perpetuityRing": false }]`。これは形式例で、実測者の設定を表すものではありません。キャラIDで照合し、元の表示ATK/HPや装備＋値を上書きしません。
- `--character-capture <キャラ詳細export.json>`で別途収録したキャラ詳細・LB一覧・LB画面の現在の指輪/耳飾りを明示的に補完できます。マスターIDで照合し、編成にいないキャラは対象外にします。覚醒Lv・久遠フラグ・アーティファクトと指輪/耳飾りのマスター効果ID/名称/表示効果量だけを取り込み、所持個体ID・ユーザー情報・詳細画面の基礎ATK/HPは持ち込みません。後日記録を使う場合は測定時も同じ設定だったという入力仮定です。
- 指輪/耳飾りは`npczenith/content/index/<所持個体ID>`のURLエンコード済みHTMLを実行せず、非表示inputの`id-of-npc-master`で公開マスターIDを識別します。`option.npcaugment.param_data`の適用中効果だけを選び、保留中の抽選・選択肢・久遠の定型説明は参照しません。無関係な通信やCSSはJSON解析前に除外し、未知の装備枠はエラーで知らせます。
- `characters[].mastery`は`{"ring": [], "earring": [{"bonusId":"160002","name":"渾身","value":5,"unit":"rating"}]}`の形式です(合成例)。`unit`は`flat`/`percent`/`rating`を区別します。表示評価値の渾身をそのまま%とせず、HP別の曲線を使い、通常LB渾身・指輪渾身・耳飾り渾身を同枠で加算します。指輪の固定ATK/HPは表示総ステータスへ再加算しません。耳飾りの与ダメージ上昇(`160008`)は`flat`の加算上限値をそのまま保存し、内部`level`へ倍率を掛け直しません。
- 耳飾りの与ダメージ上昇は敵最大HPの1%(切り上げ)と装備上限の小さい方を、通常本体・自属性追撃・破壊追撃の各分割hitへ加算します。敵最大HPが未入力なら上限値を暫定使用し、`supplemental-damage-enemy-hp-cap-unresolved`を返します。既存の通常専用バフ入力`normalAttackSupplementalDamage`とは別加算する下書きモデルです。一般のStandard与ダメージバフとの最大値選択は未対応で、この通常専用入力へ代用しません。
- 双子緒虎の与ダメージ50,000はSupport Skill Bへ入れず、`normalAttackSupport.normalAttackSupplementalDamage`へ分離します。通常専用バフ入力(エレシュキガル奥義等)とは最大値を取り、サリエルのSupport Skill Bとは別加算します。`battleDamageEffects.normalAttackSupplementalDamageSources`に双方の入力値を残します。同額50,000同士の非加算とサリエル30,000の別加算は既存2記録に整合しますが、強度の異なる効果での最大値選択・上書き順・敵HP依存は未検証の下書きです。
- `characters[].artifact.skills`の形式は`[{"skillId":"30231","name":"HPが100%の時、与ダメージUP","effectValue":"+2.2%"}]`です。自属性攻撃、通常上限、通常与ダメージ上昇、HP満タン時増幅を下書き接続します。開始時ランダム強化は`attacker.artifactStartBuffs: { attackUp: true, damageCapUp: false }`のように抽選結果を明示します。記録照合では初ターンの状態ID1001/1469と既知スキルを対応させ、攻撃50%UP(通常攻刃枠)・上限10%UPを暫定適用します。個数から抽選結果を予測せず、未知スキルは不足項目として保持します。
- `modifiers.divineStampBookEnabled`は十二神将の御朱印帳の有無です。CLIは大事なものから取り込み、対応キャラのシンダラにだけ別枠攻撃10%を適用します。エレシュキガル奥義後の通常与ダメージ50,000は、記録の奥義後から同一ターンの後続キャラへ適用します。数値・枠は下書きで、一般のバフ共存・解除処理は未対応です。
- キャラ結果の`attacker.unresolvedInputs`に不足項目を残します。指輪/耳飾りは渾身・耳飾り与ダメージ上昇を接続し、未知の通常攻撃関連効果を未解決として保持します。指輪の防御とアーティファクトの弱体耐性は単発ダメージを直接変えません。敵から指定回数ターゲットにされた後のアーティファクト追撃など、状態生成が未実装の効果は未解決に残します。未入力を効果なしと断定せず、実測との差を補正倍率で埋めません。キャラのクリティカル発動記録は現在の照合モデルではエラーにします。`normalAttackSupport`が共通の効果情報で、旧`protagonistNormalAttackSupport`キーは互換性のため保持します。

- 戦闘開始は1件ずつ解析します。API通信は行わず、URLは記録の種類判定だけに使います。
- ダメージの数値キーオブジェクト（疎な配列）、複数回行動、通常攻撃・追撃・奥義・自動アビリティ・ターン終了時ダメージ、敵回復を保持します。表示用の合計や桁配列は二重計上しません。
- 被弾後のHP追跡は敵通常攻撃に加え、`super`・`target: player` の特殊技も対象です。記録の各hitの `hp` を優先し、表示ダメージの単純減算でバリア等を推定しません。後続の攻撃へだけ適用し、味方への被ダメージを与ダメージ集計や主人公hit数へ含めません。
- 各ダメージ・回復後の敵HPと照合し、欠落ターン・重複結果・HP不一致を報告します。
- 防御値はレスポンスから得られないため明示入力です。上例の10も検証済み値を意味しません。
- 主人公の既存通常攻撃計算は比較用の暫定値です。実測をコピーした結果を予測や戦闘シミュレーションの完成として扱いません。
