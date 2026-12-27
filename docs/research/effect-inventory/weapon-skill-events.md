# 未接続だった武器スキル56件の調査

2026-12-27 参照。武器名から海外Wikiへ移動できる。武器とスキルの対応は[本家ID別の辞書](../../../data/catalog/weapon-skills.v1.json)に従った。公開値・同系列からの推定は下書き。ゲーム内で確認済みの範囲は辞書の出典を参照。

- 登録分接続41件は、弱体成功率の集計3件、敵数・満月・連撃超過時の計算3件、[戦闘イベント対応](../../specifications/calculator-current-spec.md)の35件。一部接続15件、未接続0件。[最後の7件](../../specifications/calculator-current-spec.md#未接続7件の再調査2026-12-27)は実測入力5件と選択式2件。
- 表のLvは武器Lv。「メイン」はメイン装備限定。「新世界」はメイン装備またはサブLv150・4凸以上（凸数判明時）。新世界7件は対応属性のEX攻刃特大を併用する。表には固有効果のみ記載した。
- 2654は加護条件あり。321・2882は本数加算を仮定。その他の同一ID・同種の重複は最大1つを採用する暫定処理。メイン限定は1枠。累積回数と装備本数は別に扱い、未登録のSLvは補間しない。効果量が未確定のものは判明した項目だけを返す。
- [回帰テスト](../../../tests/unit/calculator/weapon/weaponEvents.test.mjs)と[発動処理](../../../packages/calculator/weapon/weaponSkillEvents.ts)を参照。[武器自動アビリティ](../../../packages/battle/weaponAutomaticAbilities.ts)は通常攻撃後・ターン末の8件と武芸百般・雷神の威光IIの計10件の候補ダメージを戦闘合計に算入。1755・2949は検証条件の入力時のみ暫定減衰で算入。武器の回避反撃は暫定ダメージを算入。

| skill_id | スキル / 武器・出典 | 条件・採用値 | 接続範囲・残課題 |
| ---: | --- | --- | --- |
| 37 | 癒しの力 / [アスクレピオスの杖](https://gbf.wiki/Asclepius_Rod) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71969) [中国語Wiki](https://gbf.huijiwiki.com/wiki/Weapon/1040400300) | 武器Lv100以下で回復タイプの回復性能SLv10で10%。 | 一部。回復量のみ増加と仮定。他SLvとLv101変化後のIDを要照合。 |
| 321 | 熱狂の弾音 / [フライアウェイ](https://gbf.wiki/Way_Flyer) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71950) | 全枠・同SLv指定倍率を前衛全体に加算。 | 一部。OD残量指定時のみ。倍率・対象・重複枠は要実測。 |
| 458 | 七宝石の結界 / [ケーリュケイオン](https://gbf.wiki/Kerykeion) [補足](https://kikumarogaming.com/granbluefantasy-kerykeion/) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71968) | Lv120以上・主人公。通常攻撃後10%で回避反撃1回・1.5倍。 | 登録分接続（戦闘処理は暫定） |
| 475 | 反逆の氷刃 / [プロエリウム](https://gbf.wiki/Proelium) [補足](https://kikumarogaming.com/granbluefantasy-proelium/) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/194152) | 水属性。被ダメージ1回につき通常攻撃力SLv1/10で2/6%。3T、最大5回。同系最大。 | 登録分接続（戦闘処理は暫定） |
| 476 | 反逆の地刃 / [ブラビューラ](https://gbf.wiki/Mettle) [補足](https://kikumarogaming.com/granbluefantasy-mettle/) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71956) | 土属性。被ダメージ1回につき通常攻撃力SLv1/10/15で2/6/10%。3T、最大5回。同系最大。 | 登録分接続（戦闘処理は暫定） |
| 478 | 反逆の光刃 / [アミュナ・サイフォス](https://gbf.wiki/Amyna_Xiphos) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/426006) | 光属性。反逆系列のSLv1/10の2/6%を推定適用。3T、最大5回。同系最大。 | 登録分接続（戦闘処理は暫定） |
| 479 | 反逆の闇刃 / [双竜槍](https://gbf.wiki/Skyrend_Spear) [補足](https://kikumarogaming.com/granbluefantasy-skyrend-spear/) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71804) | 闇属性。被ダメージ1回につき通常攻撃力SLv1/10で2/6%。3T、最大5回。同系最大。 | 登録分接続（戦闘処理は暫定） |
| 486 | 呪われし矜持 / [閃刃の剣斧](https://gbf.wiki/Windflash) [補足](https://kikumarogaming.com/granbluefantasy-windflash/) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71868) | Lv120以上・メイン・主人公。被弾時10%で全属性30%カット。 | 登録分接続。加算可能な別枠を指定し、合計100%まで。バリア前の切り捨ては暫定 |
| 497 | 暁の結界 / [緋紋の絢斧](https://gbf.wiki/Scarlet_Crest_Axe) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71869) | Lv120以上・主人公。次ターン開始時に解除可能な弱体を新しい順に1個回復。 | 一部。発動率は指定時のみ抽選 |
| 536 | 艶美の術数 / [エーテリアルボウ](https://gbf.wiki/Aetherial_Bow) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72104) | Lv120以上・主人公。主人公の弱体成功率10%。同名最大。 | 登録分接続 |
| 537 | 貴顕の防衛策 / [フロッティ](https://gbf.wiki/Hrotti) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71677) | Lv120以上・光属性。初回攻撃開始時に光キャラへ弱体無効1回。複数本でも1回と推定。 | 登録分接続。木人の検証用弱体で消費 |
| 538 | 半獣の咆哮 / [スヴァルガントレット](https://gbf.wiki/Souval_Gauntlet) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72088) | メイン主人公が狙われた後5T。DA累積、敵対心は更新。 | 一部。増分・上限・敵対心は同SLv指定値。回避時・再付与は要実測。 |
| 579 | 血啜りの一閃 / [ミストルテイン](https://gbf.wiki/Mistilteinn) [補足](https://kikumarogaming.com/granbluefantasy-mistilteinn/) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71682) | Lv120以上・メイン・主人公。被ダメージ反撃1倍、ターン1回。実HP減少後の生存が条件。 | 一部。固有発動率が未確認。指定時のみ自動判定 |
| 605 | 聖女の行進 / [カラドボルグ](https://gbf.wiki/Caladbolg) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71669) | Lv120以上・メイン・主人公。ターン終了時再生、最大200。最大HPの10%と推定。 | 登録分接続（戦闘処理は暫定） |
| 611 | 震天の祈り / [黄龍刀](https://gbf.wiki/Huanglong_Katana) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72190) | 光属性。回復アビ使用後、光属性攻撃10%ずつ最大50%。7T。 | 登録分接続（対応アビ・単体敵の範囲） |
| 620 | 跳姫の妙技 / [グランテピエ](https://gbf.wiki/Turpin_Spear) [補足](https://kikumarogaming.com/granbluefantasy-turpin-spear/) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/71778) | Lv120以上・風属性。風キャラの弱体成功率7%。SLv15を暫定採用。 | 登録分接続 |
| 638 | 肉体修復 / [ブラック・ウロボロス](https://gbf.wiki/Black_Ouroboros) [補足](https://kikumarogaming.com/granbluefantasy-black-ouroboros/) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72022) | メイン・主人公。ターン終了時再生、最大HPの10%、最大200。 | 登録分接続（戦闘処理は暫定） |
| 826 | 未完の錬金術 / [メビウス](https://gbf.wiki/Mobius_Strip) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72139) | Lv120以上メイン主人公。OD残量と同SLv倍率を指定。 | 一部。倍率・重複枠・通常モードの影響を要確認。 |
| 859 | トレジャートリック / [セイントスタークラッカー](https://gbf.wiki/Jolly_Starcracker) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/84852) | Lv120以上メイン主人公。敵トレハンLv・SLv一致時にDA加算。 | 一部。Lv別の効果量と重複枠は要実測。 |
| 921 | 神秘の前奏曲 / [神授のリラ](https://gbf.wiki/Cords_of_Heaven_Lyre) [補足](https://kikumarogaming.com/granbluefantasy-cords-of-heaven-lyre/) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/72142) | Lv120以上・メイン。味方全体の弱体成功率。SLv15で8%。 | 登録分接続 |
| 1009 | 不死をも殺す神弓II / [ヘラクレス](https://gbf.wiki/Hercules) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/75431) | Lv100以上・メイン・主人公。ダメアビを再使用不可以外2回発動。アビダメ40%、アビ上限20%。 | 登録分接続（対応アビ・単体敵の範囲） |
| 1053 | 老境の流儀 / [龍虎双滅拳](https://gbf.wiki/Wyrmtiger_Claw) [補足](https://kikumarogaming.com/granbluefantasy-wyrmtiger-claw/) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/106693) | Lv120以上・メイン・主人公。防御80%と敵対心+150。 | 登録分接続。基礎100に加算し、生存前衛から単体攻撃先を選ぶ |
| 1060 | 闇夜の訪問者 / [マスターキー](https://gbf.wiki/Master_Key) [補足](https://kikumarogaming.com/granbluefantasy-master-key/) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/109524) | Lv120以上・メイン・主人公。敵1/2/3体以上で攻撃10/5/0%。通常枠と仮定。 | 登録分接続 |
| 1080 | 逆鱗の槍術 / [ドラグホーン](https://gbf.wiki/Draco_Horn) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/116723) | Lv120以上・メイン・主人公。TA後に攻撃8%累積、最大40%。 | 登録分接続（戦闘処理は暫定） |
| 1114 | ファム・ファタール / [アラクネ](https://gbf.wiki/Arachne) [補足](https://kikumarogaming.com/granbluefantasy-arachne/) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/119706) | Lv120以上・メイン・主人公。通常攻撃後10%で防御10%DOWN、累積30%、180秒。 | 登録分接続。基礎成功率100%と発動抽選を分離。成功時のみ期限更新 |
| 1139 | 三矢一体 / [レヴィオンシューター](https://gbf.wiki/Levin_Shooter) [補足](https://kikumarogaming.com/granbluefantasy-levin-shooter/) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/130596) | Lv120以上・メイン・主人公。TAごとに1万、最大3万。敵最大HPの2%まで。 | 登録分接続（戦闘処理は暫定） |
| 1197 | 深山遊狐 / [蒼紅之華刀](https://gbf.wiki/Crimson_Sapphire) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/145522) | Lv120以上・メイン・風属性。風キャラが回避した時に500回復。 | 登録分接続。通常回避・回避反撃で発動。敵のMISS・被ダメージ無効は対象外と仮定 |
| 1275 | 双剣の資質(エンブレム枠 / Dual Blade's ―) / [ヴァッサーシュパイアー](https://gbf.wiki/Wasserspeier) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/150388) | クリュサオルのメイン。英勇・天聖・魔獄を手動選択。 | 一部。装着後ID未照合。空き枠は加算なし。 |
| 1276 | 双剣の賦性(Dual Blade's Nature) / [ヴァッサーシュパイアー](https://gbf.wiki/Wasserspeier) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/150388) | メイン・主人公。アナザーブレードIIに奥義ゲージ30%と奥義性能30%/15%。強化後の合計値。 | 登録分接続。ML30を含め1回分と仮定。次の登録済みコンパニオン奥義で消費 |
| 1557 | 修めし僧兵の賦性 / [金砕棒](https://gbf.wiki/Kanabo) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/214854) | メイン・主人公。修験の構えで回避・被ダメ反撃5回、1.5倍、3T。 | 登録分接続（対応アビ・単体敵の範囲） |
| 1558 | 修めし僧兵の極み / [金砕棒](https://gbf.wiki/Kanabo) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/214854) | メイン・主人公。武芸百般のhit数を4から6に変更。武芸Lv×10%でターン末に2倍×6、約18万/回。 | 登録分接続（対応アビ・単体敵の範囲） |
| 1662 | 癒紅の薫風 / [トロピカルフェアリー](https://gbf.wiki/Tropical_Fairy) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/191459) | Lv120以上・メイン・主人公。業火の刻印5でターン末に火4倍全体ダメージ（上限約63.5万）と全員HP10%回復、最大1000。 | 登録分接続。業火を自動集計し、到達ターンに発動と仮定 |
| 1663 | ルージュ・ピエール・テンペスト / [ルペルカリア](https://gbf.wiki/Lupercalia) [補足](https://kikumarogaming.com/granbluefantasy-lupercalia/) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/186877) | Lv120以上・メイン・主人公。HP80%以上でターン末に風1倍×4、約13.5万/回。 | 登録分接続（単体敵・減衰候補） |
| 1755 | 破邪顕正 / [与力十手](https://gbf.wiki/Official%27s_Jitte) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/219450) | Lv120以上・メイン・主人公。極光の刻印5でターン末に全体ダメージ（上限約63万）、全員ゲージ10%。 | 一部。極光を自動集計。倍率指定時は約63万型で試算。倍率・固有減衰が未確認 |
| 1820 | チックホーリーナイト / [第十酉行杖](https://gbf.wiki/Tenth_Crest_of_the_Clutch) [補足](https://kikumarogaming.com/granbluefantasy-tenth-crest-of-the-clutch/) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/312028) | Lv120以上・メイン・主人公。無被ダメージ時のターン末に光0.8倍×4、約8.5万/回、ランダム。 | 登録分接続（単体敵・減衰候補） |
| 1827 | 女帝と正義の善意 / [ライズ・オブ・ジャスティス](https://gbf.wiki/Rise_of_Justice) | 新世界・水属性。ディスペル系アビ使用者の最大HP10%、最大3000回復。 | 登録分接続（対応アビ・単体敵の範囲） |
| 1828 | 恋人と死の終焉 / [ペイン・オブ・デス](https://gbf.wiki/Pain_of_Death) | 新世界・闇属性。戦闘不能ごとに闇攻防15%ずつ最大45%。攻撃は別乗算。 | 登録分接続（戦闘処理は暫定） |
| 1829 | 愚者と刑死者の忍耐 / [タイ・オブ・ザ・ハングドマン](https://gbf.wiki/Binds_of_The_Hanged_Man) | 新世界・土属性。ターン末に強化12個以上の土キャラが最大HP12%、最大1200回復。 | 登録分接続。対応する強化を被弾後に本人ごとに集計（暫定） |
| 1830 | 魔術師と塔の天災 / [クラッシュ・オブ・ザ・タワー](https://gbf.wiki/Collapse_of_The_Tower) | 新世界・主人公・土属性。3ターンごとに主人公が土3倍全体ダメージ、約40万。 | 登録分接続（単体敵・減衰候補） |
| 1831 | 隠者と節制の調和 / [プレイ・オブ・テンペランス](https://gbf.wiki/Theater_of_Temperance) | 新世界・風属性。非攻撃の風キャラに次ターン攻撃100%UP、1回。 | 登録分接続。次の攻撃行動かダメージアビで消費（暫定） |
| 1834 | 女教皇と月の幻惑 / [リフレクト・オブ・ザ・ムーン](https://gbf.wiki/Reflection_of_The_Moon) | 新世界・水属性。満月中の水キャラに久遠枠攻撃50%、上限30%。 | 登録分接続 |
| 1836 | 教皇と太陽の祝福 / [ヒート・オブ・ザ・サン](https://gbf.wiki/Heat_of_The_Sun) | 新世界・火属性。再攻撃中の火キャラに吸収、上限1900。 | 登録分接続。再攻撃中に本体与ダメージから1行動1回回復（暫定） |
| 1930 | 稲妻の連撃 / [ロムフェーヤ](https://gbf.wiki/Rhomphaia) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/366910) | メイン・主人公。開幕と40hit以上のターン末に稲妻Lv+1。2でリセットし風全体。攻撃30%UP。 | 登録分接続。1T持続、Lv220で反撃・240でリセット時の再行動（暫定） |
| 2353 | 神伐の焔 / [不死鳥の灯火](https://gbf.wiki/Phoenix%27s_Torch) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/441129) | Lv120以上・メイン・主人公。HP50%以上で通常攻撃後に火1倍×6、約14万/回、火傷+1。 | 登録分接続（単体敵・減衰候補） |
| 2354 | 不死鳥の祈望 / [不死鳥の灯火](https://gbf.wiki/Phoenix%27s_Torch) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/441129) | Lv150以上・メイン・主人公。火傷7以上でターン末に火属性HP10%（最大500）回復、ゲージ10%。 | 登録分接続。ジョブ・印章・武器の上限補正は暫定 |
| 2428 | 懺禍魔爵の神性 / [神杖エクス・ハマルティア](https://gbf.wiki/Exo_Hamartia) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/450852) | Lv100以上・メイン・主人公・闇属性。攻撃開始時にCT0で闇属性攻撃・奥義ダメージ各10%、奥義上限5%、各5累積。 | 登録分接続。単体の敵CT自動更新・吸収。CT欄なしの敵は要実測 |
| 2588 | 復讐者の巧匠 / [ルクス・イン・デネブリス](https://gbf.wiki/Lux_in_Tenebris) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/510825) | メイン。血の誓印中の各行動者のTAで自属性2倍×1、約47万。 | 登録分接続。203651で付与した6268_5を自動判定。複数契約時の反動は実測待ち |
| 2589 | 復讐者の矜持 / [ルクス・イン・デネブリス](https://gbf.wiki/Lux_in_Tenebris) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/510825) | メイン・主人公。コンチネンタル・テーラーの使用間隔を7ターンに置換。 | 登録分接続（対応アビ・単体敵の範囲） |
| 2590 | 復讐者の才賢 / [ルクス・イン・デネブリス](https://gbf.wiki/Lux_in_Tenebris) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/510825) | メイン主人公。セイスヘイヴンに敵全体の弱体耐性20%低下180秒と命中率50%低下3Tを追加。 | 一部。付与直前の耐性で個別判定。固有の基礎成功率は未確認 |
| 2654 | 闘争の輪廻 / [万象尽滅の鎧腕](https://gbf.wiki/Doombringer_Gauntlet) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/525614) | 風拳・[光弓](https://gbf.wiki/Doombringer_Bow)の神撃・神技・神奥を手動選択。Lv150・200、加護280%以上。 | 一部。装着後ID・武器奥義の追加効果が未対応。 |
| 2882 | 極金の輝き / [ヒヒイロカネ飾ってみた](https://gbf.wiki/Use_a_Gold_Brick) | 同SLv・敵トレハンLv一致時に風キャラの攻撃加算。 | 一部。通常・EX攻刃を指定。量・枠・複数本の重複は要実測。 |
| 2949 | 暑夏の黄昏 / [蕣花透扇](https://gbf.wiki/Morning_Glory_Fan) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/549192) | Lv120以上・メイン・主人公。無被ダメージのターン末に2hitと強化1つ無効化。 | 一部。倍率・1hit上限の指定時のみ2hit試算 |
| 3015 | 雷神の威光II / [布都御魂](https://gbf.wiki/Futsunomitama) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/366913) | Lv220以上・メイン・主人公。Lv220以上の1アビ時、光2倍×4、感電+2、アビ加算上限3万、冴手10%が3T。 | 一部。短剣25ジョブの1アビで発動。加算の敵HP依存と他の冴手との重複は未確認 |
| 3017 | 雷神の追討III / [布都御魂](https://gbf.wiki/Futsunomitama) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/366913) | Lv240以上・メイン・主人公。Lv240以上の通常攻撃時、光2倍×4、感電+1、弱体耐性10%DOWN累積最大30%。感電10で2回行動。 | 一部。感電と耐性DOWNは個別に判定し180秒。耐性DOWNの固有基礎成功率は未確認 |
| 3019 | 雷神の天譴II / [布都御魂](https://gbf.wiki/Futsunomitama) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/366913) | Lv250以上・メイン・光属性。Lv250で光キャラ通常攻撃時に感電10なら天譴+1。ターン末に10消費で光4倍×3、被ダメージ20%UP。 | 登録分接続。3hit後の翌1Tに適用。解除・延長不可と仮定 |
| 3033 | ニガル・イルカルラII / [エレシュキガル](https://gbf.wiki/Ereshkigal) [GW](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/366914) | Lv250以上・メイン・闇属性。Lv250以上、1〜4ターンに闇属性のオーバースキル・マルチ確定。 | 登録分接続。超過量が正の場合のみ。 |

## 武器自動アビリティの減衰候補（2026-12-27）

[減衰一覧](https://kikumarogaming.com/granbluefantasy-damegecaplist/)の[保存済みデータ](../../../data/sources/abilities/kikumaro-attenuation-2026-10-04.json)から、概算上限が近い行を仮採用。表と行は保存済みデータの sourceTable と sourceRow。実機の減衰IDは未確認。対象別の倍率・条件は上表の出典を参照。

| 本家スキルID | 表 / 行 | 各ライン（万、表示は概数） | 通過率（%） |
| --- | --- | --- | --- |
| 1662、3019 | 1 / 2 | 50、60、70、100 | 70、50、5、1 |
| 1663、2353 | 79 / 2 | 10、13.33、16.67、33.33 | 50、30、5、1 |
| 1820 | 115 / 6 | 3.33、6.67、10、33.33 | 70、50、5、1 |
| 1830 | 22 / 2 | 30、40、50、100 | 50、30、5、1 |
| 2588 | 2 / 6 | 30、40、50、100 | 80、60、5、1 |
| 3017 | 54 / 6 | 10、20、30、40 | 40、20、10、1 |

[布都御魂の補足](https://gbf.huijiwiki.com/wiki/Weapon/1040115700)では追討で感電10に達した行動から天譴が増える。2026-12-27参照。これを暫定採用し、再行動は攻撃開始時に判定。付与成功・持続・処理順は未実測。[戦闘テスト](../../../tests/unit/battle/weaponBattleEvents.test.mjs)で到達時と次ターンを区別する。

## 使用時の追加効果・再発動・使用間隔（2026-12-27参照）

[アクションとスキルの対応](../../../packages/calculator/protagonist/weaponAbilityActions.ts)、[発動処理](../../../packages/battle/weaponAbilityCasts.ts)、[対応範囲](../../specifications/calculator-current-spec.md)を参照。自由枠は[候補の本家ID](../../../knowledge/abilities/free-slot-candidates.json)、固定枠は既存のジョブカタログの枠を使用。使用間隔と倍率は[アビリティ効果辞書](../../../knowledge/abilities/ability-effects.json)と以下の資料に基づく下書き。

- [黄龍刀](https://gurabulu-kouryaku.com/6279)はHP回復を伴わないクリアオールも対象。7T更新・同一IDの複数本は暫定。[ライズ・オブ・ジャスティス](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/245166)はディスペル系の使用者のみ回復。消去対象なしでも発動する仮定。
- [ロビンフッド](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/221372)は1倍×5、上限約10万。減衰候補は上記保存データの表150行4。[ジョブ記録](../../../knowledge/jobs/class4/class4-robin-hood.md)の使用間隔5Tを使用。ヘラクレスでは2回分の乱数を別々に選択。弱体付与の順序・2回目の補正変化は未確認。アーマーブレイクは[既存の3段階候補](../../../packages/calculator/damage/ability/abilityDamageCalculator.ts)、ツインサーキュラーは表22行2。
- [モンク](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/206921)の武芸Lvはダメアビ使用で+1、修験の構えで+1（ML30で+2）。Lvごとに攻刃10%、上限1%、アビ倍率0.1、アビ上限2%、武芸百般発動率10%。上限10。金砕棒の6hitは表88行4（約18.5万）を暫定採用。[ジョブ記録](../../../knowledge/jobs/class4/class4-monk.md)の瀕死時-5は判定後に適用。
- [ヴァッサーシュパイアー](https://gbf.wiki/Wasserspeier_%28Earth%29)と[クリュサオル](../../../knowledge/jobs/class4/class4-chrysaor.md)のML30ゲージ上昇は合計30と仮定。強化が重なるかは未確認。
- [ブギーマン](https://gbf.wiki/Boogeyman)のセイスヘイヴンは1倍×6、約13.5万。表79行2。テーラー9T・セイス6Tの基本値は[ジョブ記録](../../../knowledge/jobs/class5/class5-boogeyman.md)を使用。闇の名声5と使用間隔変更の優先順は未確認。
- [布都御魂](https://gbf.wiki/Futsunomitama)の1アビ時4hitは表119行4。掲載値42万と第4ライン計算39.5万に差がある。[マナダイバー](https://gbf.wiki/Manadiver)のエーテルサクションは7倍・約73万を採用（表18行4）。[神ゲー攻略](https://kamigame.jp/グラブル/ジョブ/マナダイバー.html)の5倍表記と差があり、現行の倍率を要照合。アビ与ダメージ加算は上限3万を仮定、冴手は各hitから10%を切り捨て。

## 未確認・要検証事項

- [反逆の刃のSLv別資料](https://www.gamedictionaly.com/granblue-fantasy/granblue-attack-type-skill-guide/)を系列内で参照。多段被弾時の加算単位、同一IDの複数本、持続時間の更新方法は要照合。
- [オーバースキル](https://gbf.wiki/Overskills)の追加攻撃と確定TAは別。3033は超過量0でも発動するか、4→5ターンの差を確認したい。
- 2353・2354は従来の受信記録で通常攻撃後の6hit、ゲージ10ポイント等を確認済み。新規の倍率・減衰・回復補正は未検証。[回復量と上限を別々に計算](../../specifications/calculator-current-spec.md#武器の回復吸収と回復性能2026-12-27)し、上限補正は明示値を優先。
- 追加実測はGBFHelperの「データ」→「実測データ募集」に掲載。[募集内容](../../../apps/web/progress/measurementRequests.ts)は計算への接続状況と独立して管理する。
