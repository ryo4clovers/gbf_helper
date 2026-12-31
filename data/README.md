# 計算データと収集元資料

ゲーム内の説明や検証条件を探す場合は [ナレッジ総合案内](../knowledge/README.md) から始めます。計算で使う値や出典を照合する場合は、次の区分から対象ファイルを選びます。

| 場所 | 役割 | 参照例 |
| --- | --- | --- |
| [catalog](catalog/) | アプリで使うマスター・補助表 | [武器](catalog/weapons.v1.json)・[スキル](catalog/weapon-skills.v1.json)・[召喚石](catalog/summons.v1.json) |
| [sources/weapons](sources/weapons/) | 外部資料から収集した武器の索引 | [Wiki](sources/weapons/wiki-catalog.v1.json)・[GameWith](sources/weapons/gamewith-catalog.v1.json) |
| [sources/abilities](sources/abilities/) | アビリティの効果・減衰の調査資料 | [クラススキル](sources/abilities/gbfwiki-class-skills-2026-09-07.md)・[減衰表と注意点](sources/abilities/kikumaro-attenuation-2026-10-04.md) |
| [examples](examples/) | 動作確認に使う入力例 | [編成](examples/calculator-deck.v1.json)・[通常攻撃](examples/normal-attack-request.v1.json) |

## 記事とデータの対応

記事はカテゴリと `id` の組で識別します。ファイル名の拡張子を除いた文字列が記事IDです。フォルダー名や表示名に依存せず、ゲーム内の数値IDは文字列として扱います。

| 対象 | 対応方法 | 注意点 |
| --- | --- | --- |
| キャラ | 記事ID → [画像対応表](catalog/character-images.v1.json) の `entries[id]` | 同名の別バージョンは記事IDで区別。画像の対応は能力の検証範囲を示しません。 |
| キャラ基礎値 | [基礎値表](catalog/character-base-stats.v1.json) の `entries[masterId]`（別スタイルは末尾に `:2`） | `weaponKinds` は得意武器コード、`points` は補正前の `level/hp/attack`。各点の `source` を優先し、省略時はキャラごとの出典を使用。2026-12-30参照の下書き。未掲載Lvは補間せず、[上限表](catalog/character-level-caps.v1.json)で選択可能なLvと区別します。 |
| キャラアビリティ | `action_id` → [アイコン対応表](catalog/character-ability-icons.v1.json) の `icons[action_id]` | 値は画像ルートからの相対パス。表示時は `/images/` を先頭に付け、未登録・未保存の場合は画像を省略します。 |
| キャラのフルオート設定可否 | [観測表](catalog/character-full-auto.v1.json) の `entries[masterId][枠番号]` | 標準スタイルはマスターID、スタイル2は末尾に `:2` を付けます。未登録の枠は未確認です。 |
| 武器 | `weapon_id` → `weapons[].weaponId` → スキルの `skillId` | 外部カタログには説明用の行や未照合の行もあります。GameWithの `knowledge.file` は [武器フォルダー](../knowledge/weapons/) からの相対パスです。 |
| 召喚石 | `summon_id` → `summons[].summonId` | ID未確認の記事は項目を省略します。名前だけで対応を確定しません。 |
| ジョブ | 記事ID → [自由枠候補](../knowledge/abilities/free-slot-candidates.json) の `jobs[id]` | ゲーム内IDは `job_id`。Class I のファイター・ランサー・ウィザードは候補を導出し、レンジャー・オリジンは最小登録です。 |

データリストの[外部記事対応表](catalog/data-list-links.v1.json)は、武器・召喚石・ジョブをゲーム内ID、キャラを記事IDで参照します。武器は英語WikiとGameWithの索引、キャラは画像対応表と記事の出典も使います。`group: true` は複数属性・強化段階・同系列の共通記事です。属性変更武器の共通記事は英語Wikiの `anyWeapon` グループ内で記事IDが一意の場合のみ共有します。記事の対応は性能の検証状態に影響しません。

キャラとジョブは計算機もMarkdownを直接読み込みます。候補や説明は [アビリティ資料](../knowledge/abilities/README.md) と併用してください。計算への適用可否は対象レコードの `verificationStatus`、出典、計算処理の対応範囲を確認します。外部資料を更新しても計算値への採用は別途判断します。

将来の検索索引は元のMarkdown・JSONから再生成できるようにし、記事ID、出典、確認時点、検証状態、元ファイルの相対パスを保持します。未確認のIDは欠損として扱い、検索用の値で原資料を上書きしません。

## キャラのフルオート設定可否

2026-12-27・28・30（日本時間）に収録されたキャラ詳細を2026-12-30に確認しました。10ファイルの1,026応答から、978キャラ（スタイル別で980件）の3,004枠を収録しています。設定可能は2,713枠、設定不可は291枠です。

キャラ詳細の `ability` 直下の各枠から `action_id`（判明時）、`icon_type`、`full_auto_setting_flag` をそれぞれ `actionId`、`iconType`、`fullAutoSettingFlag` として記録します。`false` は設定を切り替えられないことを示します。戦闘中に発動するかどうかはこの値だけでは判定できません。ユーザーのON/OFF設定、戦闘中の状態、選択肢やフォーム変更先の派生アビリティは含めません。観測していない強化段階・スタイルへの適用は未確認です。

再生成には、リポジトリ直下から次のようにレコーダーのエクスポートをファイル単位で全件指定します。ゲームへの接続やフォルダーの自動探索は行いません。

```text
node scripts/collection/import-character-full-auto.mjs --reviewed-at YYYY-MM-DD <入力JSON> [追加の入力JSON...]
```

確認日を指定して件数を確認し、同じコマンドに `--apply` を追加すると観測表を更新します。同じスタイル・枠で値が競合した場合や、既存の枠・判明済みのアクションIDが欠落する場合は上書きしません。
