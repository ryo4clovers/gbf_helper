# ナレッジの探し方

まず質問に合う行から一覧を開き、対象の名前と版を確認して個別記事に進みます。計算機への収録や適用範囲を調べる場合は [データの案内](../data/README.md) も参照してください。

| 調べたいこと | 最初に開く資料 | さらに確認する資料 |
| --- | --- | --- |
| キャラの性能・別バージョン | [キャラ一覧](characters/README.md) | [成長](mechanics/character-growth.md)・[効果と減衰](abilities/damage-profiles.md) |
| 召喚石の加護・サブ加護 | [召喚石一覧](summons/README.md) | [加護の種類](mechanics/summon-aura-types.md)・[マスターID](mechanics/summon-master-id.md) |
| 武器の入手・性能 | [シリーズ別武器一覧](weapons/README.md) | [スキル効果量](mechanics/weapon-skill-effect-tables.md)・[覚醒](mechanics/weapon-awakening.md) |
| ジョブ・アビリティの取得条件 | [ジョブ一覧](jobs/README.md) | [セット可能なアビリティ](mechanics/abilities.md)・[効果資料](abilities/README.md) |
| ダメージや上限の計算 | [計算の流れ](mechanics/damage-calculation.md) | [減衰](mechanics/damage-attenuation.md)・[上限補正](mechanics/damage-cap-modifiers.md) |
| 戦闘・編成・用語 | [仕様一覧](mechanics/README.md) | [戦闘の流れ](mechanics/battle-flow.md)・[用語集](mechanics/glossary.md) |
| 開催時期・イベント・記念品 | [イベント](events/README.md)・[その他](misc/README.md) | [年別の告知](../docs/history/notice-archive/) |
| 画像の識別・保存先 | [画像の案内](_image/README.md) | [画像と参照記事の対応表](_image/manifest.json) |

## カテゴリが分からないとき

MCP の `search_knowledge` に `{"query":"防御DOWN"}` を渡すと、キャラ・召喚石・武器・ジョブ・アビリティ・ゲーム仕様をまとめて探せます。内訳を見てから、例えば `{"query":"防御DOWN","categories":["jobs","abilities"]}` で絞ります。イベントや画像は上の表から探してください。

各候補の検証状況と出典を確認し、表示された `get_*` と引数で詳細を開きます。元記事とそこから抽出したアビリティは別々に数えるため、同じ記述を複数の根拠として扱わないでください。

## 名前から記事を絞る

1. MCP の `search_characters`、`search_summons`、`search_mechanics` は空白区切りの全語を含む記事を探します。例は「火 SSR シオン」「闇 加護 HP」「背水 上限」です。キャラ・召喚石で名前だけを特定するには `list_characters` または `list_summons` の `name`（完全一致）と `element` を使います。
2. 属性、レアリティ、季節や衣装の違いを照合し、記事IDで `get_character`、`get_summon`、`get_mechanics_topic` を呼びます。例えば「火のシオン」は`name="シオン"` と `element="火"` で探し、[火SSRの記事](characters/fire/fire-ssr-shion-normal.md) と [闇SSRの記事](characters/dark/dark-ssr-shion-normal.md) を区別します。
3. 武器は `search_weapons` → `get_weapon`、ジョブは `search_jobs` → `get_job` で記事を確認します。どちらも記事IDとマスターIDが使えます。計算機の候補は `list_calculator_weapons`、`list_calculator_jobs`、`list_calculator_summons` で別途確認します。候補にあっても、個別記事や全効果の実装があるとは限りません。

## アビリティの探し方

- `search_abilities` で名称や効果を探し、返されたIDを `get_ability` の `id_or_name` に指定します。候補を一覧にする場合は `list_abilities` を使います。
- 主人公の自由枠候補は `origin="free_slot"` で絞り込みます。IDは `action_id` です。`candidate_job="class4-berserker"` のようにジョブ記事IDを指定すると、観測された候補に限定できます。習得状況や追加条件は個別に確認してください。
- ジョブ記事は `origin="job"`、キャラ記事は `origin="character"` で探します。`owner` は所有者の日本語名か記事IDです。例えば `owner="fire-ssr-shion-normal"` で火SSRのシオンに限定できます。
- 記事由来のIDは「出典区分・記事ID・枠番号・必要に応じた連番」です。同名でも出典やスタイルが違う記録は分けて返します。番号付きの見出し以外の情報は元記事や[減衰の検証記録](abilities/damage-profiles.md)を確認します。

## 回答前に確認すること

- 個別記事の冒頭で検証状態・出典・更新日を読み、本文の「未確認・要検証事項」を確認します。一覧・検索・詳細に検証状況、最終更新、出典を表示します。更新直後は `refresh: true` で対象カテゴリを再読込できます。仕様記事では見出し直下の引用欄を使います。
- 「下書き」「未着手」は未検証です。実機で確認した範囲、外部資料の記載、計算機の挙動を区別し、情報が食い違う場合は条件と日付を添えます。
- 記事IDが分かる場合、キャラ・武器・召喚石・ジョブは `カテゴリ/IDの最初のハイフンより前の部分/ID.md` で開けます。属性は fire・water・earth・wind・light・dark、オメガ武器は omega、ジョブはクラスで分類しています。
- 追加時はカテゴリ直下の `_template.md` を使い、記事の深さに合わせて相対リンクを調整し、カテゴリREADMEの該当欄に登録します。
