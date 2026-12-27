# 武器 ナレッジ

画像は[ローカル画像フォルダー](../_image/README.md)を相対参照します。通常版と _low 版を区別します。参照変換は --apply（通信なし）、収集はユーザーの明示依頼時だけ --collect を使用します。

グランブルーファンタジーの武器を、検証作業用Markdownと公開Wiki由来の構造化カタログでまとめるカテゴリ。
将来のダメージ計算機・グリッド編成ツールの素材とするため、**スキルの系統・枠・スキルレベル別の数値**を重視する。

## 収集方針

- 実機検証用MarkdownはSSRを中心とし、ユーザーが Network Recorder で武器詳細レスポンスを収集し `draft/武器/{シリーズ名}/` に配置 → シリーズ単位で一括処理する。2026-09-09から、公開Wikiだけで取得できるN〜SSRの基本情報は構造化カタログにも収録する。
- ステータスやスキル倍率は「まず実機の武器詳細レスポンスで骨格を作り、倍率・スキルレベル別の数値を gbf.wiki / GameWith から補完する」流れ(abilities カテゴリと同じ)。
- 数値が未取得の箇所は「要検証」と明記し、断定しない。

## 公開Wiki構造化カタログ

- [`wiki-catalog.v1.json`](../../data/sources/weapons/wiki-catalog.v1.json): gbf.wikiのCargo `weapons`テーブル3,066行を正規化した一括カタログ。日本語・英語名、レアリティ、属性、武器種、シリーズ、解放日、上限解放境界のHP/ATK、スキル文、奥義文を保持する。
- [`gamewith-catalog.v1.json`](../../data/sources/weapons/gamewith-catalog.v1.json): GameWith「全SSR武器一覧」の1,708件を索引化し、記事URL・属性・武器種・奥義名・スキル名・入手区分と、gbf.wiki武器ID・個別ナレッジ・計算機への接続状況を保持する。説明文の全文は複製せず、事実項目と検証進捗だけを収録する。
- 2,976行は10桁の実マスターID、90行は属性可変武器の説明用`*_note`行。後者は計算機の選択候補にはしない。
- コミュニティWiki由来の二次情報であり、全項目を`下書き`相当として扱う。実機で確認した個別Markdownがある場合は、そちらを優先する。
- 再生成: `node scripts/collection/import-wiki-weapon-cargo.mjs --input-dir <取得ファイルのフォルダ> --apply`
- GameWith索引の再生成: Chromeで通常表示した一覧から取得したJSONを入力し、`node scripts/collection/import-gamewith-weapon-catalog.mjs --input <browser-capture.json> --apply`。2026-09-21時点ではgbf.wiki IDと1,672件が一意一致、1件が複数候補、35件が未照合。1,670件は計算機の下書きカタログにも存在する。
- 本家図鑑は通常の画面遷移で1件ずつ確認し、自然に記録されたレスポンスだけを利用する。全件へのAPI直接リクエストや自動巡回は行わない。`archive/weapon_detail`に`skill_id`が無い場合は、所持品詳細・編成レスポンスをNetwork Recorderで取得して補完する。

## ファイル一覧

シリーズ別に掲載しています。ファイルは属性ごとに [火](./fire/)・[水](./water/)・[土](./earth/)・[風](./wind/)・[光](./light/)・[闇](./dark/) に分け、[オメガ武器](./omega/) は独立させています。計算機の登録内容は `weapon_id` で[武器マスター](../../data/catalog/weapons.v1.json)と照合してください。

個別Markdownは全191ファイル。シリーズ→属性順。すべて `status: 下書き`(数値未検証または一部のみ実機確認済み)。

### ルミナスシリーズ

| ファイル | 武器名 | 属性 |
| --- | --- | --- |
| [dark-ssr-illustrious-ereshkigal.md](./dark/dark-ssr-illustrious-ereshkigal.md) | エレシュキガル / Ereshkigal | 闇 |

### セラフィックウェポン

| ファイル | 武器名 | 属性 |
| --- | --- | --- |
| [fire-ssr-seraphic-weapon.md](./fire/fire-ssr-seraphic-weapon.md) | 赤き熾炎の剣 / Sword of Michael | 火 |
| [water-ssr-seraphic-weapon.md](./water/water-ssr-seraphic-weapon.md) | 美と慈愛の杖 / Wand of Gabriel | 水 |
| [earth-ssr-seraphic-weapon.md](./earth/earth-ssr-seraphic-weapon.md) | 揺るがぬ大地の拳 / Gauntlet of Uriel | 土 |
| [wind-ssr-seraphic-weapon.md](./wind/wind-ssr-seraphic-weapon.md) | 果てぬ風呼の魔弓 / Ring of Raphael | 風 |
| [light-ssr-seraphic-weapon.md](./light/light-ssr-seraphic-weapon.md) | 永遠の知識求る竪琴 / Harp of the Teachers | 光 |
| [dark-ssr-seraphic-weapon.md](./dark/dark-ssr-seraphic-weapon.md) | 闇の子の歯牙 / Scythe of Belial | 闇 |

### リミテッドシリーズ

| ファイル | 武器名 | 属性 |
| --- | --- | --- |
| [fire-ssr-limited-firestorm-scythe.md](./fire/fire-ssr-limited-firestorm-scythe.md) | 炎威の翼鎌 / Firestorm Scythe | 火 |
| [fire-ssr-limited-crimson-scale.md](./fire/fire-ssr-limited-crimson-scale.md) | クリムゾンスケイル / Crimson Scale | 火 |
| [fire-ssr-limited-phoenixs-torch.md](./fire/fire-ssr-limited-phoenixs-torch.md) | 不死鳥の灯火 / Phoenix's Torch | 火 |
| [fire-ssr-limited-benedia.md](./fire/fire-ssr-limited-benedia.md) | ベネディーア / Benedia | 火 |
| [fire-ssr-limited-lord-of-flames.md](./fire/fire-ssr-limited-lord-of-flames.md) | ロード・オブ・フレイム / Lord of Flames | 火 |
| [fire-ssr-limited-ixaba.md](./fire/fire-ssr-limited-ixaba.md) | イクサバ / Ixaba | 火 |
| [fire-ssr-limited-purifying-thunderbolt.md](./fire/fire-ssr-limited-purifying-thunderbolt.md) | 悪滅の雷 / Purifying Thunderbolt | 火 |
| [fire-ssr-limited-fist-of-destruction.md](./fire/fire-ssr-limited-fist-of-destruction.md) | 絶拳 / Fist of Destruction | 火 |
| [fire-ssr-limited-kerak.md](./fire/fire-ssr-limited-kerak.md) | ケラク / Kerak | 火 |
| [fire-ssr-limited-sennen-goji.md](./fire/fire-ssr-limited-sennen-goji.md) | 千年護持 / Sennen Goji | 火 |
| [fire-ssr-limited-overrider.md](./fire/fire-ssr-limited-overrider.md) | オーバーライド / Overrider | 火 |
| [water-ssr-limited-murgleis.md](./water/water-ssr-limited-murgleis.md) | ミュルグレス / Murgleis | 水 |
| [water-ssr-limited-knight-of-ice.md](./water/water-ssr-limited-knight-of-ice.md) | ナイト・オブ・アイス / Knight of Ice | 水 |
| [water-ssr-limited-gospel-of-water-and-sky.md](./water/water-ssr-limited-gospel-of-water-and-sky.md) | 水天の福音 / Gospel of Water and Sky | 水 |
| [water-ssr-limited-galileis-insight.md](./water/water-ssr-limited-galileis-insight.md) | ガリレオ・サイト / Galilei's Insight | 水 |
| [water-ssr-limited-atlantis.md](./water/water-ssr-limited-atlantis.md) | アトランティス / Atlantis | 水 |
| [water-ssr-limited-calamitous-aquashade.md](./water/water-ssr-limited-calamitous-aquashade.md) | 水禍の麗傘 / Calamitous Aquashade | 水 |
| [dark-ssr-limited-fallen-sword.md](./dark/dark-ssr-limited-fallen-sword.md) | フォールン・ソード / Fallen Sword | 闇 |
| [dark-ssr-limited-pain-and-suffering.md](./dark/dark-ssr-limited-pain-and-suffering.md) | ペイン・アンド・ストレイン / Pain and Suffering | 闇 |
| [dark-ssr-limited-causality-driver.md](./dark/dark-ssr-limited-causality-driver.md) | 因果の楔針 / Causality Driver | 闇 |
| [dark-ssr-limited-executioner.md](./dark/dark-ssr-limited-executioner.md) | エクセキューショナー / Executioner | 闇 |

### 恒常ガチャ武器

| ファイル | 武器名 | 属性 |
| --- | --- | --- |
| [fire-ssr-solomons-accelerator.md](./fire/fire-ssr-solomons-accelerator.md) | ソロモンアクセル / Solomon's Accelerator | 火 |

### プライマルシリーズ

| ファイル | 武器名 | 属性 |
| --- | --- | --- |
| [fire-ssr-primal-ecke-sachs.md](./fire/fire-ssr-primal-ecke-sachs.md) | エッケザックス / Ecke Sachs | 火 |
| [fire-ssr-erichthonius.md](./fire/fire-ssr-erichthonius.md) | エリクトニオス / Erichthonius | 火 |

### シリーズ未確認

| ファイル | 武器名 | 属性 |
| --- | --- | --- |
| [fire-ssr-mimlemel-doll.md](./fire/fire-ssr-mimlemel-doll.md) | ミムメモ人形 / Mimlemel Doll | 火 |

### 終末の神器

| ファイル | 武器名 | 属性 |
| --- | --- | --- |
| [fire-ssr-dark-opus-scythe-magna.md](./fire/fire-ssr-dark-opus-scythe-magna.md) | 永遠拒絶の大鎌 / Dark Opus Axe (Magna) | 火 |
| [fire-ssr-dark-opus-scythe-normal.md](./fire/fire-ssr-dark-opus-scythe-normal.md) | 絶対否定の大鎌 / Dark Opus Axe (Normal ATK) | 火 |
| [water-ssr-dark-opus-cane-magna.md](./water/water-ssr-dark-opus-cane-magna.md) | 永遠拒絶の杖 / Dark Opus Cane (Magna) | 水 |
| [water-ssr-dark-opus-cane-normal.md](./water/water-ssr-dark-opus-cane-normal.md) | 絶対否定の杖 / Dark Opus Cane (Normal ATK) | 水 |
| [earth-ssr-dark-opus-harp-magna.md](./earth/earth-ssr-dark-opus-harp-magna.md) | 永遠拒絶の竪琴 / Dark Opus Harp (Magna) | 土 |
| [earth-ssr-dark-opus-harp-normal.md](./earth/earth-ssr-dark-opus-harp-normal.md) | 絶対否定の竪琴 / Dark Opus Harp (Normal ATK) | 土 |
| [wind-ssr-dark-opus-spear-magna.md](./wind/wind-ssr-dark-opus-spear-magna.md) | 永遠拒絶の槍 / Dark Opus Spear (Magna) | 風 |
| [wind-ssr-dark-opus-spear-normal.md](./wind/wind-ssr-dark-opus-spear-normal.md) | 絶対否定の槍 / Dark Opus Spear (Normal ATK) | 風 |
| [light-ssr-dark-opus-sword-magna.md](./light/light-ssr-dark-opus-sword-magna.md) | 永遠拒絶の剣 / Dark Opus Sword (Magna) | 光 |
| [light-ssr-dark-opus-sword-normal.md](./light/light-ssr-dark-opus-sword-normal.md) | 絶対否定の剣 / Dark Opus Sword (Normal ATK) | 光 |
| [dark-ssr-dark-opus-katana-magna.md](./dark/dark-ssr-dark-opus-katana-magna.md) | 永遠拒絶の太刀 / Dark Opus Katana (Magna) | 闇 |
| [dark-ssr-dark-opus-katana-normal.md](./dark/dark-ssr-dark-opus-katana-normal.md) | 絶対否定の太刀 / Dark Opus Katana (Normal ATK) | 闇 |

### 破壊の標

| ファイル | 武器名 | 属性 |
| --- | --- | --- |
| [fire-ssr-versacia-sword.md](./fire/fire-ssr-versacia-sword.md) | 万象尽滅の宝剣 / Versacia Sword (Fire) | 火 |
| [water-ssr-versacia-dagger.md](./water/water-ssr-versacia-dagger.md) | 万象尽滅の鋭刃 / Versacia Dagger (Water) | 水 |
| [earth-ssr-versacia-spear.md](./earth/earth-ssr-versacia-spear.md) | 万象尽滅の三又槍 / Versacia Spear (Earth) | 土 |
| [wind-ssr-versacia-fist.md](./wind/wind-ssr-versacia-fist.md) | 万象尽滅の鎧腕 / Versacia Fist (Wind) | 風 |
| [light-ssr-versacia-bow.md](./light/light-ssr-versacia-bow.md) | 万象尽滅の貫弓 / Versacia Bow (Light) | 光 |
| [dark-ssr-versacia-harp.md](./dark/dark-ssr-versacia-harp.md) | 万象尽滅の楽弦 / Versacia Harp (Dark) | 闇 |

### ドラゴニックウェポン・オリジン

| ファイル | 武器名 | 属性 |
| --- | --- | --- |
| [fire-ssr-draconic-origin-harp.md](./fire/fire-ssr-draconic-origin-harp.md) | 雄渾と灼熱の調べ / Draconic Harp (Origin) | 火 |
| [water-ssr-draconic-origin-axe.md](./water/water-ssr-draconic-origin-axe.md) | 溟渤と激流の裁き / Draconic Axe (Origin) | 水 |
| [earth-ssr-draconic-origin-bow.md](./earth/earth-ssr-draconic-origin-bow.md) | 豊穣と恩愛の寿ぎ / Draconic Bow (Origin) | 土 |
| [wind-ssr-draconic-origin-cane.md](./wind/wind-ssr-draconic-origin-cane.md) | 狂飆と至高の祈り / Draconic Cane (Origin) | 風 |
| [light-ssr-draconic-origin-katana.md](./light/light-ssr-draconic-origin-katana.md) | 叡智と廻生の煌き / Draconic Katana (Origin) | 光 |
| [dark-ssr-draconic-origin-gun.md](./dark/dark-ssr-draconic-origin-gun.md) | 暁闇と葬送の蝕み / Draconic Gun (Origin) | 闇 |

### 新世界の礎

| ファイル | 武器名 | 属性 |
| --- | --- | --- |
| [fire-ssr-nwf-heat-of-the-sun.md](./fire/fire-ssr-nwf-heat-of-the-sun.md) | ヒート・オブ・ザ・サン / Heat of The Sun | 火 |
| [fire-ssr-nwf-kiss-of-the-devil.md](./fire/fire-ssr-nwf-kiss-of-the-devil.md) | キス・オブ・ザ・デビル / Kiss of The Devil | 火 |
| [water-ssr-nwf-reflection-of-the-moon.md](./water/water-ssr-nwf-reflection-of-the-moon.md) | リフレクト・オブ・ザ・ムーン / Reflection of The Moon | 水 |
| [water-ssr-nwf-rise-of-justice.md](./water/water-ssr-nwf-rise-of-justice.md) | ライズ・オブ・ジャスティス / Rise of Justice | 水 |
| [earth-ssr-nwf-binds-of-the-hanged-man.md](./earth/earth-ssr-nwf-binds-of-the-hanged-man.md) | タイ・オブ・ザ・ハングドマン / Binds of The Hanged Man | 土 |
| [earth-ssr-nwf-collapse-of-the-tower.md](./earth/earth-ssr-nwf-collapse-of-the-tower.md) | クラッシュ・オブ・ザ・タワー / Collapse of The Tower | 土 |
| [wind-ssr-nwf-melody-of-judgement.md](./wind/wind-ssr-nwf-melody-of-judgement.md) | メロディ・オブ・ジャッジメント / Melody of Judgement | 風 |
| [wind-ssr-nwf-theater-of-temperance.md](./wind/wind-ssr-nwf-theater-of-temperance.md) | プレイ・オブ・テンペランス / Theater of Temperance | 風 |
| [light-ssr-nwf-shooting-of-the-star.md](./light/light-ssr-nwf-shooting-of-the-star.md) | ショット・オブ・ザ・スター / Shooting of The Star | 光 |
| [dark-ssr-nwf-pain-of-death.md](./dark/dark-ssr-nwf-pain-of-death.md) | ペイン・オブ・デス / Pain of Death | 闇 |

### アストラルウェポン

| ファイル | 武器名 | 属性 |
| --- | --- | --- |
| [fire-ssr-astral-axe.md](./fire/fire-ssr-astral-axe.md) | ソル・レムナント / Sol Remnant | 火 |
| [water-ssr-astral-sword.md](./water/water-ssr-astral-sword.md) | フェイトレス / Fateless | 水 |
| [earth-ssr-astral-staff.md](./earth/earth-ssr-astral-staff.md) | ユグドラシル・ブランチ / Yggdrasil's Bough | 土 |
| [wind-ssr-astral-harp.md](./wind/wind-ssr-astral-harp.md) | イノセント・ラヴ / Innocent Love | 風 |
| [light-ssr-astral-spear.md](./light/light-ssr-astral-spear.md) | ロンゴミニアド / Rhongomyniad | 光 |
| [dark-ssr-astral-fist.md](./dark/dark-ssr-astral-fist.md) | 黒銀の滅爪 / Claws of Terror | 闇 |

### バハムートウェポン

| ファイル | 武器名 | 属性 |
| --- | --- | --- |
| [dark-ssr-bahamut-axe.md](./dark/dark-ssr-bahamut-axe.md) | バハムートアクス・フツルス / Axe of Bahamut Fyutlus | 闇 |
| [dark-ssr-bahamut-bow.md](./dark/dark-ssr-bahamut-bow.md) | バハムートボウ・フツルス / Bow of Bahamut Fyutlus | 闇 |
| [dark-ssr-bahamut-dagger.md](./dark/dark-ssr-bahamut-dagger.md) | バハムートダガー・フツルス / Dagger of Bahamut Fyutlus | 闇 |
| [dark-ssr-bahamut-fist.md](./dark/dark-ssr-bahamut-fist.md) | バハムートナックル・フツルス / Fist of Bahamut Fyutlus | 闇 |
| [dark-ssr-bahamut-gun.md](./dark/dark-ssr-bahamut-gun.md) | バハムートマズル・フツルス / Pistol of Bahamut Fyutlus | 闇 |
| [dark-ssr-bahamut-harp.md](./dark/dark-ssr-bahamut-harp.md) | バハムートハープ・フツルス / Harp of Bahamut Fyutlus | 闇 |
| [dark-ssr-bahamut-katana.md](./dark/dark-ssr-bahamut-katana.md) | バハムートブレイド・フツルス / Blade of Bahamut Fyutlus | 闇 |
| [dark-ssr-bahamut-spear.md](./dark/dark-ssr-bahamut-spear.md) | バハムートスピア・フツルス / Spear of Bahamut Fyutlus | 闇 |
| [dark-ssr-bahamut-staff.md](./dark/dark-ssr-bahamut-staff.md) | バハムートスタッフ・フツルス / Staff of Bahamut Fyutlus | 闇 |
| [dark-ssr-bahamut-sword.md](./dark/dark-ssr-bahamut-sword.md) | バハムートソード・フツルス / Sword of Bahamut Fyutlus | 闇 |

### アンセスタルシリーズ

| ファイル | 武器名 | 属性 |
| --- | --- | --- |
| [fire-ssr-ancestral-wilnas-finger.md](./fire/fire-ssr-ancestral-wilnas-finger.md) | ウィルナス・フィンガー / Wilnas' Finger | 火 |
| [water-ssr-ancestral-wamdus-naidaria.md](./water/water-ssr-ancestral-wamdus-naidaria.md) | ワムデュス・ナイダリア / Wamdus' Naiaderia | 水 |
| [earth-ssr-ancestral-galleon-jaw.md](./earth/earth-ssr-ancestral-galleon-jaw.md) | ガレヲン・ジョー / Galleon's Jaw | 土 |
| [wind-ssr-ancestral-ewiyar-beak.md](./wind/wind-ssr-ancestral-ewiyar-beak.md) | イーウィヤ・ビーク / Ewiyar's Beak | 風 |
| [light-ssr-ancestral-lu-woh-horn.md](./light/light-ssr-ancestral-lu-woh-horn.md) | ル・オー・ホーン / Lu Woh's Horn | 光 |
| [dark-ssr-ancestral-fediel-spine.md](./dark/dark-ssr-ancestral-fediel-spine.md) | フェディエル・スパイン / Fediel's Spine | 闇 |

### エニアドシリーズ

| ファイル | 武器名 | 属性 |
| --- | --- | --- |
| [fire-ssr-ennead-benbenet.md](./fire/fire-ssr-ennead-benbenet.md) | ベンベネト | 火 |
| [fire-ssr-ennead-lelabad.md](./fire/fire-ssr-ennead-lelabad.md) | レルアバド | 火 |
| [water-ssr-ennead-esna.md](./water/water-ssr-ennead-esna.md) | エスナ | 水 |
| [water-ssr-ennead-uraeus.md](./water/water-ssr-ennead-uraeus.md) | ウラエウス | 水 |
| [earth-ssr-ennead-ished.md](./earth/earth-ssr-ennead-ished.md) | イシェド | 土 |
| [earth-ssr-ennead-ta-senen.md](./earth/earth-ssr-ennead-ta-senen.md) | タァ・セネン | 土 |
| [wind-ssr-ennead-abu-simbel.md](./wind/wind-ssr-ennead-abu-simbel.md) | アブシンベル | 風 |
| [wind-ssr-ennead-mandet.md](./wind/wind-ssr-ennead-mandet.md) | マンデト | 風 |
| [light-ssr-ennead-harsiesis.md](./light/light-ssr-ennead-harsiesis.md) | ハルシエシス | 光 |
| [light-ssr-ennead-horakhty.md](./light/light-ssr-ennead-horakhty.md) | ホルアクティ | 光 |
| [dark-ssr-ennead-abydos.md](./dark/dark-ssr-ennead-abydos.md) | アビュドス | 闇 |
| [dark-ssr-ennead-bigeh-edfu.md](./dark/dark-ssr-ennead-bigeh-edfu.md) | ビガ・エドフ | 闇 |

### マリスシリーズ

| ファイル | 武器名 | 属性 |
| --- | --- | --- |
| [fire-ssr-malice-karadanda.md](./fire/fire-ssr-malice-karadanda.md) | カラダンダ | 火 |
| [water-ssr-malice-columba.md](./water/water-ssr-malice-columba.md) | コロンバ | 水 |
| [water-ssr-malice-hypnos-kris.md](./water/water-ssr-malice-hypnos-kris.md) | ヒュプノスクリス | 水 |
| [wind-ssr-malice-hatsuoi-ilhal.md](./wind/wind-ssr-malice-hatsuoi-ilhal.md) | ハツオイイルハル | 風 |
| [light-ssr-malice-seyfert.md](./light/light-ssr-malice-seyfert.md) | セイファート | 光 |
| [dark-ssr-malice-majestas.md](./dark/dark-ssr-malice-majestas.md) | マジェスタス | 闇 |

### メナスシリーズ

| ファイル | 武器名 | 属性 |
| --- | --- | --- |
| [fire-ssr-menace-magma-stream.md](./fire/fire-ssr-menace-magma-stream.md) | マグマストリーム | 火 |
| [water-ssr-menace-ougi-nuki.md](./water/water-ssr-menace-ougi-nuki.md) | 扇抜 | 水 |
| [earth-ssr-menace-kensei-fukuro-shinai.md](./earth/earth-ssr-menace-kensei-fukuro-shinai.md) | 剣聖の袋竹刀 | 土 |
| [earth-ssr-menace-no-face.md](./earth/earth-ssr-menace-no-face.md) | ノーフェイス | 土 |
| [wind-ssr-menace-black-whirlwind.md](./wind/wind-ssr-menace-black-whirlwind.md) | 黒旋風 | 風 |
| [dark-ssr-menace-agonize.md](./dark/dark-ssr-menace-agonize.md) | アゴナイズ | 闇 |

### レヴァンスウェポン

| ファイル | 武器名 | 属性 |
| --- | --- | --- |
| [fire-ssr-revans-hitsumetsu-yumi-saidan.md](./fire/fire-ssr-revans-hitsumetsu-yumi-saidan.md) | 必滅弓・再誕 | 火 |
| [fire-ssr-revans-messhin-ken-saidan.md](./fire/fire-ssr-revans-messhin-ken-saidan.md) | 滅尽剣・再誕 | 火 |
| [water-ssr-revans-lagrange-rebuild.md](./water/water-ssr-revans-lagrange-rebuild.md) | ラグランジュ・リビルド | 水 |
| [water-ssr-revans-schrodinger-rebuild.md](./water/water-ssr-revans-schrodinger-rebuild.md) | シュレディンガー・リビルド | 水 |
| [earth-ssr-revans-ryubatsu-gekiso-saidan.md](./earth/earth-ssr-revans-ryubatsu-gekiso-saidan.md) | 竜伐の撃爪・再誕 | 土 |
| [earth-ssr-revans-ryubatsu-goga-saidan.md](./earth/earth-ssr-revans-ryubatsu-goga-saidan.md) | 竜伐の剛牙・再誕 | 土 |
| [wind-ssr-revans-sette-di-spada-rebuild.md](./wind/wind-ssr-revans-sette-di-spada-rebuild.md) | セッテ・ディ・スパーダ・リビルド | 風 |
| [wind-ssr-revans-viento-di-spada-rebuild.md](./wind/wind-ssr-revans-viento-di-spada-rebuild.md) | ビエント・ディ・スパーダ・リビルド | 風 |
| [light-ssr-revans-concordia-rebuild.md](./light/light-ssr-revans-concordia-rebuild.md) | コンコルディア・リビルド | 光 |
| [light-ssr-revans-simmetria-rebuild.md](./light/light-ssr-revans-simmetria-rebuild.md) | シンメトリア・リビルド | 光 |
| [dark-ssr-revans-forbidden-agastia-rebuild.md](./dark/dark-ssr-revans-forbidden-agastia-rebuild.md) | フォービドゥンアガスティ・リビルド | 闇 |
| [dark-ssr-revans-forsaken-agastia-rebuild.md](./dark/dark-ssr-revans-forsaken-agastia-rebuild.md) | フォーセイクンアガスティ・リビルド | 闇 |

### オメガウェポン

| ファイル | 武器名 | 属性 |
| --- | --- | --- |
| [omega-ssr-sword.md](./omega/omega-ssr-sword.md) | オメガスウォード / Ultima Sword | 火 |

### マグナシリーズ

| ファイル | 武器名 | 属性 |
| --- | --- | --- |
| [fire-ssr-magna-colossus-blade.md](./fire/fire-ssr-magna-colossus-blade.md) | コロッサスブレード・マグナ | 火 |
| [fire-ssr-magna-colossus-cane.md](./fire/fire-ssr-magna-colossus-cane.md) | コロッサスケーン・マグナ / Colossus Cane Omega | 火 |
| [fire-ssr-magna-colossus-carbine.md](./fire/fire-ssr-magna-colossus-carbine.md) | コロッサスカービン・マグナ | 火 |
| [fire-ssr-magna-colossus-fist.md](./fire/fire-ssr-magna-colossus-fist.md) | コロッサスフィスト・マグナ | 火 |
| [water-ssr-magna-levian-bow.md](./water/water-ssr-magna-levian-bow.md) | レヴィアンボウ・マグナ | 水 |
| [water-ssr-magna-levian-gaze.md](./water/water-ssr-magna-levian-gaze.md) | レヴィアンゲイズ・マグナ | 水 |
| [water-ssr-magna-levian-scepter.md](./water/water-ssr-magna-levian-scepter.md) | レヴィアンセプター・マグナ | 水 |
| [water-ssr-magna-levian-spear.md](./water/water-ssr-magna-levian-spear.md) | レヴィアンスピア・マグナ | 水 |
| [earth-ssr-magna-yggdrasil-crystal-blade.md](./earth/earth-ssr-magna-yggdrasil-crystal-blade.md) | 世界樹の晶剣・マグナ | 土 |
| [wind-ssr-magna-tiamat-amood.md](./wind/wind-ssr-magna-tiamat-amood.md) | ティアマトアムード・マグナ | 風 |
| [wind-ssr-magna-tiamat-bolt.md](./wind/wind-ssr-magna-tiamat-bolt.md) | ティアマトボルト・マグナ | 風 |
| [wind-ssr-magna-tiamat-gauntlet.md](./wind/wind-ssr-magna-tiamat-gauntlet.md) | ティアマトガントレ・マグナ | 風 |
| [light-ssr-magna-chevalier-bhuj.md](./light/light-ssr-magna-chevalier-bhuj.md) | シュヴァリエブージ・マグナ | 光 |
| [light-ssr-magna-chevalier-bolt.md](./light/light-ssr-magna-chevalier-bolt.md) | シュヴァリエボルト・マグナ | 光 |
| [light-ssr-magna-chevalier-harp.md](./light/light-ssr-magna-chevalier-harp.md) | シュヴァリエハープ・マグナ | 光 |
| [light-ssr-magna-chevalier-sword.md](./light/light-ssr-magna-chevalier-sword.md) | シュヴァリエソード・マグナ | 光 |
| [dark-ssr-magna-celeste-claw.md](./dark/dark-ssr-magna-celeste-claw.md) | セレストクロー・マグナ | 闇 |
| [dark-ssr-magna-celeste-harp.md](./dark/dark-ssr-magna-celeste-harp.md) | セレストハープ・マグナ | 闇 |
| [dark-ssr-magna-celeste-horn.md](./dark/dark-ssr-magna-celeste-horn.md) | セレストホーン・マグナ | 闇 |
| [dark-ssr-magna-celeste-zaghnal.md](./dark/dark-ssr-magna-celeste-zaghnal.md) | セレストザグナル・マグナ | 闇 |

### レガリアシリーズ

| ファイル | 武器名 | 属性 |
| --- | --- | --- |
| [fire-ssr-regalia-brahman-gauntlet.md](./fire/fire-ssr-regalia-brahman-gauntlet.md) | ブラフマンガントレ | 火 |
| [fire-ssr-regalia-brahman-scimitar.md](./fire/fire-ssr-regalia-brahman-scimitar.md) | ブラフマンシミター | 火 |
| [fire-ssr-regalia-brahman-trident.md](./fire/fire-ssr-regalia-brahman-trident.md) | ブラフマントライデント | 火 |
| [fire-ssr-regalia-nilakantha.md](./fire/fire-ssr-regalia-nilakantha.md) | ニーラカンタ | 火 |
| [water-ssr-regalia-spirit-of-mana.md](./water/water-ssr-regalia-spirit-of-mana.md) | スピリット・オブ・マナ | 水 |
| [water-ssr-regalia-tyros-bow.md](./water/water-ssr-regalia-tyros-bow.md) | テュロスボウ | 水 |
| [water-ssr-regalia-tyros-vignette.md](./water/water-ssr-regalia-tyros-vignette.md) | テュロスビネット | 水 |
| [water-ssr-regalia-tyros-wand.md](./water/water-ssr-regalia-tyros-wand.md) | テュロスワンド | 水 |
| [earth-ssr-regalia-gokushinken.md](./earth/earth-ssr-regalia-gokushinken.md) | 極神剣 | 土 |
| [earth-ssr-regalia-nibelung-horn.md](./earth/earth-ssr-regalia-nibelung-horn.md) | ニーベルン・ホルン | 土 |
| [earth-ssr-regalia-nibelung-klinge.md](./earth/earth-ssr-regalia-nibelung-klinge.md) | ニーベルン・クリンゲ | 土 |
| [earth-ssr-regalia-nibelung-messer.md](./earth/earth-ssr-regalia-nibelung-messer.md) | ニーベルン・メッサー | 土 |
| [wind-ssr-regalia-kiragosensen.md](./wind/wind-ssr-regalia-kiragosensen.md) | 輝羅煌閃杖 | 風 |
| [wind-ssr-regalia-last-storm-blade.md](./wind/wind-ssr-regalia-last-storm-blade.md) | ラストストームブレイド | 風 |
| [wind-ssr-regalia-last-storm-harp.md](./wind/wind-ssr-regalia-last-storm-harp.md) | ラストストームハープ | 風 |
| [wind-ssr-regalia-last-storm-lance.md](./wind/wind-ssr-regalia-last-storm-lance.md) | ラストストームランス | 風 |
| [light-ssr-regalia-mithra-bow.md](./light/light-ssr-regalia-mithra-bow.md) | ミトロンの弓 | 光 |
| [light-ssr-regalia-mithra-gauntlet.md](./light/light-ssr-regalia-mithra-gauntlet.md) | ミトロンの籠手 | 光 |
| [light-ssr-regalia-mithra-sword.md](./light/light-ssr-regalia-mithra-sword.md) | ミトロンの宝剣 | 光 |
| [light-ssr-regalia-pillar-of-flame.md](./light/light-ssr-regalia-pillar-of-flame.md) | 炎の柱 | 光 |
| [dark-ssr-regalia-abyss-rook.md](./dark/dark-ssr-regalia-abyss-rook.md) | アビスルック | 闇 |
| [dark-ssr-regalia-abyss-spine.md](./dark/dark-ssr-regalia-abyss-spine.md) | アビススパイン | 闇 |
| [dark-ssr-regalia-abyss-striker.md](./dark/dark-ssr-regalia-abyss-striker.md) | アビスストライカー | 闇 |
| [dark-ssr-regalia-zechariah.md](./dark/dark-ssr-regalia-zechariah.md) | ゼカリヤ | 闇 |

### マグナ・リバースシリーズ

| ファイル | 武器名 | 属性 |
| --- | --- | --- |
| [fire-ssr-magna-reverse-colossus-bomber-ira.md](./fire/fire-ssr-magna-reverse-colossus-bomber-ira.md) | コロッサスボンバー・イラ | 火 |
| [fire-ssr-magna-reverse-colossus-buster-ira.md](./fire/fire-ssr-magna-reverse-colossus-buster-ira.md) | コロッサスバスター・イラ | 火 |
| [fire-ssr-magna-reverse-colossus-cane-ira.md](./fire/fire-ssr-magna-reverse-colossus-cane-ira.md) | コロッサスケーン・イラ | 火 |
| [water-ssr-magna-reverse-levian-blade-mare.md](./water/water-ssr-magna-reverse-levian-blade-mare.md) | レヴィアンブレード・マレ | 水 |
| [water-ssr-magna-reverse-levian-gaze-mare.md](./water/water-ssr-magna-reverse-levian-gaze-mare.md) | レヴィアンゲイズ・マレ | 水 |
| [water-ssr-magna-reverse-levian-head-mare.md](./water/water-ssr-magna-reverse-levian-head-mare.md) | レヴィアンヘッド・マレ | 水 |
| [earth-ssr-magna-reverse-yggdrasil-crystal-blade-arbos.md](./earth/earth-ssr-magna-reverse-yggdrasil-crystal-blade-arbos.md) | 世界樹の晶剣・アルボス | 土 |
| [earth-ssr-magna-reverse-yggdrasil-string-arbos.md](./earth/earth-ssr-magna-reverse-yggdrasil-string-arbos.md) | 世界樹の雫弦・アルボス | 土 |
| [earth-ssr-magna-reverse-yggdrasil-trunk-arbos.md](./earth/earth-ssr-magna-reverse-yggdrasil-trunk-arbos.md) | 世界樹の幹甲・アルボス | 土 |
| [wind-ssr-magna-reverse-tiamat-bolt-aura.md](./wind/wind-ssr-magna-reverse-tiamat-bolt-aura.md) | ティアマトボルト・アウラ | 風 |
| [wind-ssr-magna-reverse-tiamat-edge-aura.md](./wind/wind-ssr-magna-reverse-tiamat-edge-aura.md) | ティアマトエッジ・アウラ | 風 |
| [wind-ssr-magna-reverse-tiamat-shot-aura.md](./wind/wind-ssr-magna-reverse-tiamat-shot-aura.md) | ティアマトシュート・アウラ | 風 |
| [light-ssr-magna-reverse-chevalier-bolt-credo.md](./light/light-ssr-magna-reverse-chevalier-bolt-credo.md) | シュヴァリエボルト・クレド | 光 |
| [light-ssr-magna-reverse-chevalier-lance-credo.md](./light/light-ssr-magna-reverse-chevalier-lance-credo.md) | シュヴァリエランス・クレド | 光 |
| [light-ssr-magna-reverse-chevalier-saber-credo.md](./light/light-ssr-magna-reverse-chevalier-saber-credo.md) | シュヴァリエセイバー・クレド | 光 |
| [dark-ssr-magna-reverse-celeste-dagger-aeter.md](./dark/dark-ssr-magna-reverse-celeste-dagger-aeter.md) | セレストダガー・アーテル | 闇 |
| [dark-ssr-magna-reverse-celeste-grace-aeter.md](./dark/dark-ssr-magna-reverse-celeste-grace-aeter.md) | セレストグレース・アーテル | 闇 |
| [dark-ssr-magna-reverse-celeste-saber-aeter.md](./dark/dark-ssr-magna-reverse-celeste-saber-aeter.md) | セレストセイバー・アーテル | 闇 |

### 禁禍武器

| ファイル | 武器名 | 属性 |
| --- | --- | --- |
| [fire-ssr-verboten-spear.md](./fire/fire-ssr-verboten-spear.md) | 禁栄の禍槍 / Verboten Spear (Fire) | 火 |

### 英雄武器

| ファイル | 武器名 | 属性 |
| --- | --- | --- |
| [fire-ssr-job-chrysaor.md](./fire/fire-ssr-job-chrysaor.md) | ヴァッサーシュパイアー / Wasserspeier | 火 |
| [water-ssr-job-boogeyman.md](./water/water-ssr-job-boogeyman.md) | ルクス・イン・デネブリス / Lux in Tenebris | 水 |
| [earth-ssr-job-monk.md](./earth/earth-ssr-job-monk.md) | 金砕棒 / Kanabo | 土 |

## 命名規則

記事はIDの先頭区分と同名のフォルダーに置きます。テンプレートをコピーしたら、他カテゴリと画像へのリンクを記事の位置に合わせて `../../` から始めます。

- ファイル名(= frontmatter `id`)は `{属性}-{レアリティ}-{識別名}` の kebab-case。例: `fire-ssr-seraphic-weapon`、`wind-ssr-tenseiki-katana`。
- 同シリーズで全属性版がある武器(セラフィック等)は属性で区別できるため識別名にシリーズ名を使う。個体名で区別が必要な場合は識別名にローマ字名を使う。
- ジョブ専用の英雄武器(`job_weapon` = true)は識別名を `job-{ジョブ英名kebab}` とする。例: `fire-ssr-job-chrysaor`。属性は作成時選択のため代表個体のものを `element` に置く。
- frontmatter `weapon_id` にはゲーム内の武器 `master_id`(実機レスポンス `master.id`。数値文字列)。
- サムネイル画像は `weapon_id` から機械的に組み立てる。見出し(`# {武器名}({英名})`)の直後に貼る:
  - 低解像度(既定): `https://prd-game-a-granbluefantasy.akamaized.net/assets/img_low/sp/assets/weapon/m/{weapon_id}.jpg`
  - 中解像度: 上の `img_low` を `img` に置換 / 大サイズ: さらに `weapon/m/` を `weapon/ls/` に置換

## 実機「武器詳細」レスポンスのフィールド対応

ユーザーが実機の武器詳細画面で取得する JSON の主なフィールド:

| レスポンス | 意味 | テンプレの反映先 |
| --- | --- | --- |
| `master.id` | 武器 master_id | frontmatter `weapon_id` |
| `master.name` | 武器名 | `name_jp` |
| `master.attribute` | 属性コード(下表) | `element` |
| `master.rarity` | レアリティコード(下表) | `rarity` |
| `master.kind` | 武器種コード(下表) | `weapon_type` |
| `master.series_id` / `series_name` | シリーズ | `series` |
| `master.max_evolution_level` | 上限解放段階数 | 基本情報「上限解放段階」 |
| `master.max_weapon_skill_level` | スキルレベル上限 | 基本情報「スキルレベル上限」 |
| `param.attack` / `param.hp` | **その所持インスタンスの現在値**(Lv・スキルLv・凸・+ を反映済み) | ステータス表(+値は除いた素の値で) |
| `param.bonus_attack` / `param.bonus_hp` | + による増分 | ステータス表には含めない |
| `param.level` / `max_level` | レベル | ステータス表 |
| `param.evolution` | 現在の上限解放段階 | ステータス表の段階 |
| `param.arousal.is_arousal_weapon` | 覚醒対応シリーズか(リミテッド等) | 「覚醒」セクション有無 |
| `param.arousal.form` / `form_name` | 現在選択中の覚醒タイプ(攻撃/防御/連撃/回復/奥義/スキルダメージ 等) | 「覚醒」セクション |
| `param.arousal.level` / `max_level` | 現在の覚醒Lv / 上限(リミテッド等は通常4、ClassV英雄武器は15)。ClassV英雄武器は最大Lvで固有スキルを習得(`arousal.skill[].acquired_awakening_level`)、`release_conditions` に武器Lv200 等の条件 | 「覚醒」セクション |
| `param.arousal.total_bonus` | 各覚醒Lvで**追加**されるボーナスの内訳(`name` 攻刃/D上限 等、`effect_value`) | 覚醒タイプ別効果の「Lv別内訳」 |
| `param.arousal.skill[]` | 現タイプ・現Lvでの実効果(`skill_id` / `name` / `comment` / `effect_value`) | 覚醒タイプ別効果 |
| `param.odiant` | **退魔(オーディアント)** — `is_odiant_weapon` = true は禁禍武器。`exorcision_level` / `max_exorcision_level`(退魔Lv)、`reduction_effect_value`(デメリット軽減値)。禁禍武器のデメリットスキルを軽減する | 「退魔」セクション |
| `param.level` / `max_level` | 最大150 / 200 / 250。200・250 は超越 | 「超越」セクション |
| `param.phase` | 超越段階(0〜5) | 「超越」セクション |
| `master.max_evolution_level` / `param.evolution` | 上限解放段階数 / 現在段階(超越込みで 5〜6 になる) | 「基本情報」「超越」 |
| `master.over_evolution_type` / `awakening_phase` | 5★以上・特殊上限解放のマーカー | 「超越」「上限解放」 |
| `can_release_transcendence` / `transcendence_pu_flag` | さらに超越解放できるか / 超越強化を持つか | 「超越」セクション |
| `special_skill.name` / `.comment` | 奥義(`＋` `＋＋` は上限解放での進化形。「スキルに応じた追加効果」は選択スキル連動) | 「奥義」セクション |
| `skill1`〜`skill4` の `skill_id` / `name` / `comment` / `level.release_level` | 武器スキル(`release_level` = 解放される武器Lv、文字列/数値どちらもあり) | 「武器スキル」セクション(`skill_id` は名寄せキー) |
| `skillN_display` | 表示スロットのフラグ(0/1)。**空スロットでも 1、逆に有効スロットでも 0 のことがある(終末の第2スキル=0)。スキル有無の判定は `skillN.skill_id` の null 判定で行う** | — |
| `bullet_info.set_bullets` | 銃(kind=6)のバレットスロット(`max_set_count` / 各 `bullet_N.slot_type`) | 「バレット」セクション |
| `limit` | 配列 `[]`(なし)または オブジェクト `{ display_comment }`(装備制限文)。**文言が「[A]と[B]の武器は、いずれかひとつだけ」でも A と B が相互排他とは限らない** — 実ルールは [../mechanics/team-building-basics.md](../mechanics/team-building-basics.md)(同一シリーズ1本まで、ドラゴニックのみ無印+オリジン合算1本) | 「上限解放・強化要素」の装備制限 |
| `augment_id_list`(例 "44:84")/ `augment_skill`(2次元配列)/ `param.augment_image` | `augment_skill[0][]` の各要素に `skill_id` / `name` / `comment` / `level` / `effect_value`(例 "+7%")/ `depth`。**通常AUG(エレメント)**= プレイヤー付与の追加効果(奥義ダメージ・渾身・攻撃力・連撃 等、マグナ/アンセスタル/プライマル対象)。**禁禍武器のデメリットスキル**= ドロップ時ランダム付与の不利効果(毎ターンダメージ等、`depth` を持ち退魔Lvで軽減) | 「AUG / デメリットスキル」セクション |
| `omega`(=オメガウェポン/Ultima)/ `moon` / `is_xeno_weapon` / `job_weapon` / `is_rusted_weapon` / `is_origin_numbers_weapon` / `series_id` | 武器カテゴリ判定フラグ | 「編成での役割」(グリッド分類) |
| `job_weapon` / `job_weapon_category` / `unique_weapon[]` / `master.change_attribute` | **英雄武器(ジョブ専用、`series_id` 19)**。`job_weapon` = true。`job_weapon_category`(例 "104")はコンパニオンウェポン系のみ入り、多くは空配列。`unique_weapon[]` = `{name, image}` はこの武器の特殊形態名(例: コンパニオンウェポン「クリュサオル」/ ジョブ名そのまま)。`change_attribute` = "1" は作成後も属性変更可(ClassV系で確認)、"" は不可。`master.archaic` = "1"(刷新後)。スキルレベルは固定(`max_weapon_skill_level` 1)。売却・分解不可 | 「ジョブ専用武器」セクション |

**注意**: 武器詳細レスポンスは所持インスタンス固有情報(+値・スキルレベル・所持数・編成使用中フラグ等)を含む。ナレッジには武器定義に関わる部分だけを反映し、生レスポンスは `%LOCALAPPDATA%/GBFHelper/development/captures/`(git管理外)に保存する。

### コード表

| 属性 `attribute` | 1 火 / 2 水 / 3 土 / 4 風 / 5 光 / 6 闇 |
| --- | --- |
| **レアリティ `rarity`** | 1 N / 2 R / 3 SR / 4 SSR |
| **武器種 `kind`** | 1 剣(確認済) / 2 短剣 / 3 槍(確認済) / 4 斧(確認済) / 5 杖(確認済) / 6 銃(確認済) / 7 格闘 / 8 弓 / 9 楽器(確認済) / 10 刀(未確認分はジョブの `weapon1/2` コードと同じと推定) |
| **シリーズ `series_id`** | 1 セラフィック / 2 リミテッド / 3 終末の神器(Dark Opus)/ 5 プライマル / 7 レガリア(マグナII)/ 8 マグナ(旧マグナ。Omega)/ 13 オメガウェポン(Ultima)/ 14 バハムート / 19 英雄武器(ジョブ専用。Class Champion)/ 26 アストラル / 29 アンセスタル(六竜武器)/ 30 新世界の礎(賢者武器。NWF)/ 31 エニアド / 33 マリス / 34 メナス / 37 レヴァンス / 40 ドラゴニック・オリジン / 42 マグナ・リバース(マグナIII)/ 44 破壊の標(ヴェルサシア)/ 45 禁禍武器(Verboten)。連番ではないので実例で確認する |
| **`master.archaic`** | "1" = 刷新/進化後の形態のマーカー(セラフィック刷新版・ドラゴニックオリジンで確認)。進化前は取得不可のことがある |
| **`omega`(真偽値)** | true = **オメガウェポン(gbf.wiki『Ultima Weapons』)シリーズ**のフラグ。「マグナグリッド全般」の意味ではない |
| **`master.attribute`(オメガ)** | オメガウェポンは作成時に属性を選択(実質属性変更可能)。`attribute` はその選択結果。ファイルは武器種単位(`omega-ssr-{type}`)、`element` は代表個体のもの |

## スキル系統(damage-calc 用の軸)

武器スキルはダメージ計算上、系統(表示名)と枠(乗算グループ)で分類する。代表例:

- **攻刃系**: 通常攻刃(通常乗算枠 / 神石グリッドで乗る)、方陣攻刃(マグナ枠 / マグナグリッドで乗る。skill image に `_m_`)、神威(EX枠)、覚醒(神石で強化される枠)…
- **Exスキル**: 下記「Exスキル」節を参照。個体差のため各武器ファイルには記載しない。
- **AUG(エレメント)**: プレイヤーが素材で付与する別枠の追加効果(`augment_skill`)。Exスキルとは別。旧マグナ等では個体固有情報のため各武器ファイルには記載しない(禁禍武器のデメリットスキルのみ例外的に記載)。
- **特殊補正**: 背水(HPが低いほどUP)、渾身(HPが高いほどUP)、克己、技巧、真価、進境/プログレッション(経過ターンでUP)、神醒/神威(EX攻刃+守護の複合)…
- **守護・治癒・連撃・追撃・ダメージ上限(通常/アビ/奥義/CB)・クリティカル・与ダメージ上昇** など。
- **同一武器の「通常版」と「方陣(マグナ)版」**: 終末の神器・ドラゴニックウェポン等は、第1スキルの攻刃が通常攻刃か方陣攻刃かで**別の武器(別 `weapon_id`・別名)**として存在する。skill1 の image 接尾辞 `_m_` が方陣版の目印。ファイルは `-normal` / `-magna` で分ける。

正確な枠の対応は [../mechanics/damage-calculation.md](../mechanics/damage-calculation.md)・[../mechanics/damage-cap-modifiers.md](../mechanics/damage-cap-modifiers.md) を参照。各武器ファイルではスキルごとに「系統/カテゴリ」「枠」を明記する。

## Exスキル(ドロップ時ランダム付与スキル)

一部シリーズの武器は、**ドロップした時点でランダムな追加スキル(Exスキル)が付与されている**ことがある。個体ごとに内容が異なるため、**各武器の Markdown には記載しない**(武器固有スキルのみ記載する)。ここに付与シリーズと抽選パターンをまとめる。

### 付与されるシリーズ

| シリーズ | `series_id` | 備考 |
| --- | --- | --- |
| マグナシリーズ(旧マグナ / マグナ1) | 8 | 付与率 約60%(サンプル調査値)。レプリカルド・サンドボックスや旧マグナHLでExスキル付きがドロップ |
| アンセスタルシリーズ(六竜武器) | 未確認 | Exスキル2に六竜武器専用の候補(属性ダメージ軽減・アビ/奥義与ダメージ)が追加される |
| 六道武器 / ゼノ武器 | 未確認 | 神ゲー攻略・ゲーム乱舞が付与対象として記載 |
| プライマル / オールドプライマル | 未確認 | ユーザー談。二次サイトでは明示されず要確認 |

旧マグナでもティアマトボルト・マグナとセレストクロー・マグナの第2スキルは固定の方陣背水（2026-12-26の武器詳細で照合）。枠番号だけでExスキルと判定しない。

※ レガリアシリーズ(`series_id` 7、マグナII)・マグナ・リバースシリーズ(`series_id` 42、マグナIII)の第2スキル以降は**武器固有スキル**であり Exスキルではない(個体差なし)。

### 仕様(GameWith / 神ゲー攻略 / ゲーム乱舞)

- **付与数**: 1本につき Exスキルは **1〜2個**。付く場合、第1スキルが「Exスキル1」、第2スキルが「Exスキル2」の位置(旧マグナのように武器固有スキルが第1にある場合は第2スキル枠のみ)。
- **抽選**: ドロップ時に固定。武器固有スキルは変わらず、Exスキル枠のみランダム。
- **効果量**: **スキルレベルを上げても効果量は上昇しない**(入手時の値で固定)。
- **レベル継承**: 武器強化画面の「レベル継承」で、**同名武器から Lv / スキルLv / 上限解放状況を継承できる**(継承元の Exスキルは移らない)。= 良い Exスキルを引いた個体を、他の同名武器を食わせて安く育てられる。装備中の武器も継承可。保護中の武器は素材一覧に出ないので保護解除が必要。

### Exスキルの効果一覧(効果量レンジ)

**Exスキル1(第1スキル位置。旧マグナでは第2スキル枠にこの群が出ることもある):**

| 効果 | 効果量 | 枠(frame) |
| --- | --- | --- |
| HP | 1〜11% | HP |
| 攻撃力 | 1〜3.5% | **乗算枠。久遠の指輪と同枠で加算**(= EX/久遠枠) |
| 防御力 | 1〜8% | 防御 |
| 連続攻撃確率(DA/TA) | 1.5〜4% | 連撃 |
| 奥義ダメージ | 2〜8.5% | 奥義ダメージ |

**Exスキル2(第2スキル位置。通常武器):**

| 効果 | 効果量 | 枠(frame) |
| --- | --- | --- |
| 属性攻撃力 | 2〜5% | 要検証(EX系) |
| 渾身 | +1〜3 | 渾身(LB/ストレングス等と別、要検証) |
| 背水 | +1〜3% | 背水(LB/逆境等と別、要検証) |
| ダブルアタック / トリプルアタック(個別) | 1〜2% | 連撃 |
| 奥義ダメージ上限 / アビリティダメージ上限 | 1〜2% | 各ダメージ上限 |
| 回復性能 | 2〜5% | 回復 |
| 弱体耐性 | 1〜3% | 弱体耐性 |

**Exスキル2(六竜武器のみ追加):**

| 効果 | 効果量 |
| --- | --- |
| 属性ダメージ軽減 | 1〜5% |
| アビリティ与ダメージ上昇 / 奥義与ダメージ上昇 | +1〜5 |

### 補足

- 第1スキル(武器固有スキル)の系統ごとに Exスキルの抽選候補が絞られる可能性(tkグラン サンプル調査 n=120)。当リポジトリの旧マグナ19本でも第2スキル枠に「他属性の通常攻刃/守護/背水」「方陣見切/技巧」等が観測された。
- 攻撃力Exが「久遠枠加算」である点はダメージ計算上重要(久遠の指輪〈エンジェルウェポン〉と同じ枠に足し込まれる)。

出典: [GameWith EXスキル記事](https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/245175) / [神ゲー攻略 EXスキル](https://kamigame.jp/%E3%82%B0%E3%83%A9%E3%83%96%E3%83%AB/%E3%82%A2%E3%83%BC%E3%82%AB%E3%83%AB%E3%83%A0%E3%81%AE%E8%BB%A2%E4%B8%96/EX%E3%82%B9%E3%82%AD%E3%83%AB.html) / [ゲーム乱舞 EXスキルの仕様](https://gameranbu.jp/granblue/dcae66ba3e5ce337dbcb) / [tkグランのグラブル攻略日記(サンプル調査)](https://tkgranblue.com/archives/13539)(いずれも 2026-09-08 参照)

## 運用ルール

記事はIDの先頭区分と同名のフォルダーに置きます。テンプレートをコピーしたら、他カテゴリと画像へのリンクを記事の位置に合わせて `../../` から始めます。

- 各ファイルは [_template.md](./_template.md) の形式に沿う。該当しないセクション(覚醒・超越等)は省略してよい。
- 情報源・取得方法の詳細は [docs/history/data-collection-notes.md](../../docs/history/data-collection-notes.md)。
