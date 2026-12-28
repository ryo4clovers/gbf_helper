import { enemyPresetGroups } from "../shared/enemyPresets";
import { randomTrialSuffix, trialPresetGroups, trialPresetById } from "../shared/trialPresets";
import { useScreen, useFields, setFields } from "./screen";
import { Crew, JobCompletion, Memorial } from "./Environment";
import { CharacterEnvironment } from "./CharacterEnvironment";
import { JobCard } from "./Jobs";
import { EquipmentSlots } from "./Equipment";
import { Characters } from "./Characters";
import * as React from "react";
import { ProfileToolbar } from "./Profiles";

function EquipmentHeading({
  title,
  className = "",
}: {
  title: string;
  className?: string;
}) {
  return (
    <div className={("weapon-editor-heading " + className).trim()}>
      <div>
        <span className="field-label">{title}</span>
      </div>
      <span className="supporting-text context-click-hint">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <g>
            <rect x="5" y="2" width="14" height="20" rx="7" />
            <path d="M5 10h14M12 2v8" />
            <path d="M12 2a7 7 0 0 1 7 7v1h-7z" fill="currentColor" />
          </g>
        </svg>
        右クリックでLv・強化設定
      </span>
    </div>
  );
}

export function FormationPanel() {
  const { warning, message, error } = useScreen();
  return (
    <section className="surface deck-surface">
      <ProfileToolbar kind="profile" />
      <div id="visual-editor" className="visual-editor">
        <EquipmentHeading title="主人公" className="job-editor-heading" />
        <div id="job-editor" className="job-editor">
          <JobCard />
        </div>
        <div
          id="weapon-compatibility-warning"
          className="compatibility-warning"
          role="alert"
          hidden={!warning}
        >
          {warning}
        </div>
        <div className="equipment-divider"></div>
        <EquipmentHeading title="キャラクター" className="character-editor-heading" />
        <div className="character-layout">
          <div>
            <div id="front-character-grid" className="character-grid">
              <Characters slots={[1, 2, 3]} />
            </div>
          </div>
          <div>
            <div id="back-character-grid" className="character-grid back-character-grid">
              <Characters slots={[4, 5]} />
            </div>
          </div>
        </div>
        <div className="equipment-divider"></div>
        <EquipmentHeading title="武器" />
        <div className="weapon-layout">
          <div id="main-weapon-slot" className="main-weapon-slot">
            <EquipmentSlots slots={[1]} />
          </div>
          <div id="weapon-grid" className="weapon-grid">
            <EquipmentSlots slots={[2, 3, 4, 5, 6, 7, 8, 9, 10]} />
          </div>
        </div>
        <div className="equipment-divider"></div>
        <EquipmentHeading title="召喚石" className="summon-editor-heading" />
        <div className="summon-layout">
          <div id="main-summon-slot" className="main-summon-slot">
            <EquipmentSlots position="main" slots={[1]} />
          </div>
          <div>
            <div id="summon-grid" className="summon-grid">
              <EquipmentSlots position="grid" slots={[2, 3, 4, 5]} />
            </div>
          </div>
        </div>
        <div className="sub-summon-section">
          <span className="equipment-group-label">サブ加護召喚石</span>
          <div id="sub-summon-grid" className="sub-summon-grid">
            <EquipmentSlots position="sub" slots={[1, 2]} />
          </div>
        </div>
      </div>
      <div className="support-summon-section">
        <div className="weapon-editor-heading summon-editor-heading">
          <div>
            <span className="field-label">サポート召喚石</span>
          </div>
        </div>
        <div id="support-summon-slot" className="support-summon-slot">
          <EquipmentSlots position="support" slots={[1]} />
        </div>
      </div>
      <div className="field-footer">
        <span id="deck-state" className={error ? "supporting-text error-text" : "supporting-text"}>
          {message}
        </span>
      </div>
    </section>
  );
}

export function EnvironmentPanel() {
  const field = useFields();
  return (
    <section id="personal-environment-panel" className="surface settings-surface">
      <ProfileToolbar kind="setting" />
      <div className="field-grid modifier-grid">
        <label className="number-field">
          <span>Rank</span>
          <input
            id="player-rank"
            {...field("player-rank")}
            type="number"
            min="1"
            max="425"
            step="1"
            required
            title="Rank基礎値から主人公の表示ATK・HPを自動計算します"
          />
        </label>
      </div>

      <details className="advanced-settings job-completion-settings">
        <summary>ジョブコンプリートボーナス</summary>
        <p className="settings-help">
          コンプリート済みのジョブを選ぶと、主人公のボーナスを自動集計します。各項目の「計算へ反映」「集計のみ」で対応範囲を確認できます。レンジャー・オリジンはLv50コンプを選択した場合だけ加算します。出典・検証範囲はジョブナレッジを参照してください。
        </p>
        <JobCompletion />
      </details>

      <details className="advanced-settings crew-support-settings">
        <summary>騎空団サポート</summary>
        <p className="settings-help">所属状況に合わせて有効・無効を設定します。効果量は固定です。</p>
        <div id="crew-support-editor" className="crew-support-list">
          <Crew />
        </div>
      </details>

      <CharacterEnvironment />
      <details className="advanced-settings memorial-settings">
        <summary>大事なもの</summary>
        <p className="settings-help">
          所持状況に合わせて有効・無効、Lv、効果量を設定します。設定は個別環境として端末に保存されます。
        </p>
        <div id="memorial-item-editor">
          <Memorial />
        </div>
      </details>

      <details className="advanced-settings">
        <summary>乱数の詳細設定</summary>
        <div className="field-grid three-columns">
          <label className="number-field">
            <span>最小倍率</span>
            <input id="random-min" {...field("random-min")} type="number" min="0.001" step="0.001" />
          </label>
          <label className="number-field">
            <span>最大倍率</span>
            <input id="random-max" {...field("random-max")} type="number" min="0.001" step="0.001" />
          </label>
          <label className="number-field">
            <span>刻み</span>
            <input id="random-step" {...field("random-step")} type="number" min="0.001" step="0.001" />
          </label>
        </div>
      </details>
    </section>
  );
}

export function BattleConditions() {
  const field = useFields();
  const { fields, actions } = useScreen();
  const trial = trialPresetById(fields["enemy-preset"]);
  return (
    <div className="field-grid modifier-grid">
      <label className="select-field">
        <span>敵プリセット</span>
        <select id="enemy-preset" form="calculator-form" {...field("enemy-preset")}>
          {trialPresetGroups.map(group => (
            <optgroup key={group.label} label={group.label}>
              {group.enemies.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
            </optgroup>
          ))}
          {enemyPresetGroups.map(group => (
            <optgroup key={group.label} label={group.label + "（敵名・属性のみ）"}>
              {group.enemies.map(enemy => (
                <option key={enemy.imageId} value={enemy.imageId}>{enemy.name}</option>
              ))}
            </optgroup>
          ))}
          <option value="custom">手入力</option>
        </select>
      </label>
      <label className="select-field">
        <span>敵トレハンLv</span>
        <select id="enemy-bounty" {...field("enemyBountyLevel")}>
          {Array.from({ length: 11 }, (_, i) => <option key={i} value={i}>{i}</option>)}
        </select>
      </label>
      <label className="select-field">
        <span>敵のモード</span>
        <select id="enemy-od" {...field("enemyInOverdrive")}>
          <option value="">通常（戦闘時は敵に応じて自動）</option>
          <option value="1">オーバードライブ固定</option>
          <option value="none">ゲージなし</option>
        </select>
      </label>
      {([["enemyBlinded", "暗闇"], ["enemyCharmed", "魅了"], ["flare", "フレア"]] as const).map(([key, label]) =>
        <label className="select-field" key={key}>
          <span>{label}（武器条件）</span>
          <select {...field(key)}><option value="">なし</option><option value="1">あり</option></select>
        </label>)}
      <label className="text-field">
        <span>敵名（任意）</span>
        <input id="enemy-name" form="calculator-form" {...field("enemy-name")} type="text" maxLength={100} />
      </label>
      <label className="number-field">
        <span>敵防御値</span>
        <input
          id="enemy-defense" form="calculator-form"
          {...field("enemy-defense")}
          type="number"
          min="0.001"
          step="0.001"
          required
        />
      </label>
      <label className="select-field">
        <span>敵属性</span>
        <select id="enemy-element" form="calculator-form" {...field("enemy-element")}>
          <option value="1">火</option>
          <option value="2">水</option>
          <option value="3">土</option>
          <option value="4">風</option>
          <option value="5">光</option>
          <option value="6">闇</option>
          {(!trial?.turret || fields["enemy-element"] === "7") && <option value="7">無属性</option>}
        </select>
      </label>
      {trial?.maxHp != null && <div className="trial-target">
        <strong>最大HP {trial.maxHp.toLocaleString("ja-JP")}</strong>
        <small>2026年11月 闇有利古戦場・デメテル基準（防御値{trial.defense}）
          {Number(fields["enemy-defense"]) !== trial.defense
            ? "・防御値は手入力を優先"
            : trial.defenseAt25 != null && "・ターン開始時に残HP25%以下で防御値" + trial.defenseAt25}
        </small>
      </div>}
      {trial?.turret && <div className="trial-target">
        <label>
          <input type="checkbox" id="turret-random" checked={fields["enemy-name"].includes("属性ランダム")}
            onChange={event => {
              setFields({ "enemy-name": trial.name + (event.target.checked ? randomTrialSuffix : "") });
              actions?.calculate();
            }} />
          属性ランダム（？）
        </label>
        <small>計算は1体分です。ランダム時も対象の属性を手動で選んでください。</small>
      </div>}
    </div>
  );
}
