# ゲームシステム ナレッジ 目次

グランブルーファンタジーの基本的なゲームシステム・仕様をまとめるカテゴリ。
キャラクターや武器などの個別データではなく、「仕組み」「ルール」「計算式」を扱う。

## ステータス凡例

- 未着手: ファイルとタイトルのみ作成済み
- 下書き: 内容を記入中(未検証)
- 検証済み: 公式情報等で内容を確認済み

## よく調べる仕様

- 攻撃の計算は [基本式](damage-calculation.md) → [上限補正](damage-cap-modifiers.md) → [減衰](damage-attenuation.md) の順に確認します。
- 編成の条件は [編成ルール](team-building-basics.md)、[武器スキル](weapon-skill-effect-tables.md)、[加護](summon-aura-types.md) を照合します。
- 戦闘の再現は [開始時HP](battle-start-hp.md)、[行動順](battle-flow.md)、[強化・弱体効果](buffs-debuffs.md) を参照します。

## トピック一覧

| ファイル | トピック | ステータス |
| --- | --- | --- |
| [elements.md](./elements.md) | 属性システム(火/水/土/風/光/闇、有利不利) | 下書き |
| [artifact-scoring.md](./artifact-scoring.md) | アーティファクト（AF）の装備条件・スキル・用途別の重み付けと採点 | 下書き |
| [damage-calculation.md](./damage-calculation.md) | ダメージ計算式 | 下書き |
| [damage-attenuation.md](./damage-attenuation.md) | 通常攻撃・奥義・チェインバースト・アビリティの多段階減衰 | 下書き |
| [charge-attack-chain-burst.md](./charge-attack-chain-burst.md) | 奥義ゲージ・チェインバースト | 下書き |
| [abilities.md](./abilities.md) | アビリティ・EXアビリティ・奥義効果 | 下書き |
| [job-master-level-kyokuchi.md](./job-master-level-kyokuchi.md) | ジョブのマスターレベル・極致の証(Class.IV/EX II限定の追加強化) | 下書き |
| [buffs-debuffs.md](./buffs-debuffs.md) | バフ・デバフの種類と重複ルール | 下書き |
| [damage-cap-modifiers.md](./damage-cap-modifiers.md) | 背水・渾身などダメージ上限/係数に関わるパッシブ | 下書き |
| [character-growth.md](./character-growth.md) | 上限開放(凸)・覚醒・ソウルバッジ・因子などの育成要素 | 下書き |
| [limit-bonus.md](./limit-bonus.md) | Limit Bonus(LB) — 主人公(ジョブ)側とキャラクター側の違い | 下書き |
| [protagonist-base-stats.md](./protagonist-base-stats.md) | 主人公のRank別基礎HP/攻撃力とステータス計算式 | 下書き |
| [equipment-level-stats.md](./equipment-level-stats.md) | 武器・召喚石のレベル別HP/攻撃力計算 | 下書き |
| [weapon-normal-attack-skills.md](./weapon-normal-attack-skills.md) | 通常攻刃系武器スキルの攻撃力上昇量 | 下書き |
| [weapon-skill-id-collection.md](./weapon-skill-id-collection.md) | 通常攻刃系weapon skill_idの属性別収集状況 | 下書き |
| [weapon-skill-id-other-collection.md](./weapon-skill-id-other-collection.md) | 通常攻刃系以外のweapon skill_idの属性別収集状況 | 下書き |
| [weapon-critical-skills.md](./weapon-critical-skills.md) | 通常技巧系武器スキルのクリティカル率 | 下書き |
| [weapon-skill-effect-tables.md](./weapon-skill-effect-tables.md) | 武器スキル種別ごとの効果量・計算枠・上限の横断表 | 下書き |
| [weapon-awakening.md](./weapon-awakening.md) | リミテッド武器30本の覚醒タイプ・Lv別効果と計算接続 | 下書き |
| [weapon-master-id.md](./weapon-master-id.md) | 武器マスターIDのレアリティ・武器種・内部番号構造 | 下書き |
| [summon-master-id.md](./summon-master-id.md) | 召喚石マスターIDのレアリティ・内部番号構造 | 下書き |
| [summon-aura-types.md](./summon-aura-types.md) | 召喚石の加護・召喚仕様 | 下書き |
| [team-building-basics.md](./team-building-basics.md) | パーティ編成の基本(サブ限・適正編成など) | 下書き |
| [new-player-tutorial.md](./new-player-tutorial.md) | 新規開始とチュートリアルの観察 | 下書き |
| [events-updates-2026-12.md](./events-updates-2026-12.md) | 2026年12月のイベント・キャンペーン・更新情報（確認日時点） | 下書き |
| [battle-flow.md](./battle-flow.md) | 戦闘の流れ(ターン制、行動順など) | 下書き |
| [battle-start-hp.md](./battle-start-hp.md) | 暴君の最大HP減少・修羅の開始時HPと実測カバレッジ | 下書き |
| [multi-battle.md](./multi-battle.md) | マルチバトル(参加人数、貢献度、報酬など) | 下書き |
| [glossary.md](./glossary.md) | 頻出用語・略語集(MC、サブ、フルオート等) | 未着手 |

## 運用ルール

- 1トピック = 1ファイルを基本とする。肥大化したら分割する。
- 各ファイルは下記のテンプレート形式に沿う(`_template.md`参照)。
- 数値やバランス調整に関わる内容は、公式発表や検証済みの一次情報を元に記載し、
  出典または確認日を明記する。不確かな情報は「要検証」と明記してから記載する。
