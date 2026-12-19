import type { Payload } from "@gbf/ui/payload";
import { useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "@gbf/ui/components/ui/button";
import {
  undo,
  reset,
  save,
  restore,
  attack,
  changeMode,
  changeField,
  consumeItem,
  getSnapshot,
  subscribe,
  isIlsa,
  setupStatIssues,
  modeGuidance,
  fighterEnabled,
} from "./session.js";
import { PartyMember, elementMeta, percent } from "./Party.js";
import { numberFormat } from "./simulation.js";
function Effects({ items }: {items:Payload[]}) {
  return items.length ? (
    items.map((e, i) => (
      <span key={i} className="effect-chip">
        {e.name ?? String(e)}
      </span>
    ))
  ) : (
    <span className="effect-chip empty">なし</span>
  );
}
function Enemy({ enemy }: {enemy:Payload}) {
  const hp = percent(enemy.hp, enemy.maxHp),
    element = elementMeta[enemy.elementCode] ?? { name: "不明", color: "#777" };
  return (
    <article className="enemy-card">
      <div id="enemy-emblem" className="enemy-emblem" aria-hidden="true">
        ◆
      </div>
      <div className="enemy-main">
        <div className="unit-heading">
          <div>
            <span id="enemy-element" className="element-chip" style={{ background: element.color }}>
              {element.name}
            </span>
            <h2 id="enemy-name">{enemy.name}</h2>
          </div>
          <strong id="enemy-percent">{hp.toFixed(1)}%</strong>
        </div>
        <div
          className="hp-bar enemy-hp-bar"
          role="progressbar"
          aria-valuenow={Math.round(hp)}
          aria-label="敵HP"
        >
          <span id="enemy-hp-fill" style={{ width: hp + "%" }}></span>
        </div>
        <div className="hp-numbers">
          <strong id="enemy-hp">{numberFormat.format(enemy.hp)}</strong>
          <span>/</span>
          <span id="enemy-max-hp">{numberFormat.format(enemy.maxHp)}</span>
        </div>
        <div className="effect-lines">
          <div>
            <span className="effect-label">BUFF</span>
            <div id="enemy-buffs" className="effect-list">
              <Effects items={enemy.buffs} />
            </div>
          </div>
          <div>
            <span className="effect-label debuff">DEBUFF</span>
            <div id="enemy-debuffs" className="effect-list">
              <Effects items={enemy.debuffs} />
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
function Log({ events }: {events:Payload[]}) {
  return events.length ? (
    events.map((e, i) => (
      <article key={events.length - i} className={"log-entry " + e.kind}>
        <div className="log-topline">
          <span className="log-turn">TURN {e.turn}</span>
          <span className="log-amount">
            {e.amount == null ? "—" : (e.kind === "heal" ? "+" : "−") + numberFormat.format(e.amount)}
          </span>
        </div>
        <div className="log-copy">
          {e.actor} → {e.target}
        </div>
        <div className="log-note">{e.note}</div>
      </article>
    ))
  ) : (
    <div className="log-empty">行動すると、ダメージと回復がここへ時系列で記録されます。</div>
  );
}
function Rates({ rates, error }: {rates:Payload;error?:string}) {
  const scope = rates?.issues.includes("job-base-rate-unresolved")
    ? "ジョブ基礎率が未登録のため一部未反映"
    : "ジョブ基礎・コンプリート・育成・武器から自動計算" +
      (rates?.issues.includes("character-effects-unresolved") ? "（キャラ効果未反映）" : "");
  const title = rates?.contributions
    .map(
      (c: Payload) => c.sourceName + ": DA " + c.doubleAttackRatePercent + "% / TA " + c.tripleAttackRatePercent + "%",
    )
    .join("\n");
  return (
    <div className="multiattack-summary" aria-label="主人公の連続攻撃率">
      {["double", "triple"].map((key) => (
        <div key={key}>
          <span>主人公{key === "double" ? "DA" : "TA"}率</span>
          <strong id={key + "-attack-rate"}>
            {rates ? numberFormat.format(rates[key + "AttackRatePercent"]) + "%" : error ? "—" : "計算中"}
          </strong>
        </div>
      ))}
      <small id="multiattack-scope" title={title}>
        {rates ? scope : error || scope}
      </small>
    </div>
  );
}
function Battle() {
  const {
    state,
    fields,
    actionPending,
    simulationMode,
    error,
    canUndo,
    canRestore,
    calculatedMultiattackRates,
    rateError,
  }: Payload = useSyncExternalStore(subscribe, getSnapshot);
  const field = (id:string) => ({
    id,
    value: fields[id] ?? "",
    disabled: actionPending || state.events.length > 0,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => changeField(id, e.target.value),
  });
  const blocked = actionPending || setupStatIssues.length > 0,
    finished = state.enemy.hp === 0,
    potions = state.items?.curePotion ?? 0;
  return (
    <main className="battle-workspace">
      <section className="battle-stage surface">
        <div className="turn-strip">
          <div>
            <span className="turn-label">TURN</span>
            <strong id="turn-number">{state.turn}</strong>
          </div>
          <span id="battle-status" className="battle-status">
            {setupStatIssues.length
              ? "編成の入力が必要です"
              : finished
                ? "BATTLE FINISHED"
                : "BATTLE IN PROGRESS"}
          </span>
          <div className="history-actions">
            <Button
              variant="ghost"
              id="undo-action"

              type="button"
              onClick={undo}
              disabled={actionPending || !canUndo}
            >
              ↶ 元に戻す
            </Button>
            <Button
              variant="outline"
              id="reset-battle"
              className="danger-action"
              type="button"
              onClick={reset}
              disabled={actionPending}
            >
              リセット
            </Button>
            <Button
              variant="ghost"
              id="save-battle"

              type="button"
              onClick={save}
              disabled={actionPending}
            >
              戦闘を保存
            </Button>
            <Button
              variant="ghost"
              id="restore-battle"

              type="button"
              onClick={restore}
              disabled={actionPending || !canRestore}
            >
              保存を復元
            </Button>
          </div>
        </div>

        <Enemy enemy={state.enemy} />
        <div className="battle-actions">
          <button
            id="attack-ougi-off"
            disabled={blocked || finished}
            onClick={() => attack(false)}
            className="attack-button off"
            type="button"
          >
            <span>奥義 OFF</span>
            <strong>攻撃</strong>
          </button>
          <button
            id="attack-ougi-on"
            className="attack-button on"
            type="button"
            onClick={() => attack(true)}
            disabled={
              blocked || finished || !state.party.some((m: Payload) => (m.slot === 0 || isIlsa(m)) && m.hp > 0)
            }
          >
            <span>奥義 ON</span>
            <strong>攻撃</strong>
          </button>
        </div>
        <div className="simulation-controls" aria-label="シミュレート条件">
          <div className="mode-control">
            <span className="control-label">シミュレートモード</span>
            <div className="mode-segment" role="group" aria-label="シミュレートモード">
              <button
                className={"mode-button " + (simulationMode === "normal" ? "selected" : "")}
                data-simulation-mode="normal"
                type="button"
                disabled={blocked}
                aria-pressed={simulationMode === "normal"}
                onClick={() => changeMode("normal")}
              >
                通常
              </button>
              <button
                className={"mode-button " + (simulationMode === "downside" ? "selected" : "")}
                data-simulation-mode="downside"
                type="button"
                disabled={blocked}
                aria-pressed={simulationMode === "downside"}
                onClick={() => changeMode("downside")}
              >
                下振れ
              </button>
              <button
                className={"mode-button " + (simulationMode === "upside" ? "selected" : "")}
                data-simulation-mode="upside"
                type="button"
                disabled={blocked}
                aria-pressed={simulationMode === "upside"}
                onClick={() => changeMode("upside")}
              >
                上振れ
              </button>
            </div>
          </div>
          <Rates rates={calculatedMultiattackRates} error={rateError} />
        </div>
        <p id="action-guidance" className="action-guidance">
          {modeGuidance[simulationMode as keyof typeof modeGuidance]}
        </p>
        <p id="fighter-scope" className="section-note" hidden={!fighterEnabled}>
          オリファイLv50：装備したアビの発動・ゲージ・闘心・行動回数に対応。ファングは実測照合済み暫定曲線（数値ID未確認）の最終ダメージと自己上限UPに対応し、攻防DOWNは命中を明示したAPI入力で適用します。画面では命中を未確認として扱います。ウールヴの数値強化・追撃、無窮のダメージ・数値強化は未計算です。無窮の自己HP・弱体全回復は対応しています。表示ダメージと敵HPは対応済み成分のみです。アンリミ準備中は奥義OFFでも置換奥義を発動します。
        </p>
        <p className="section-note">
          選択した編成の順に通常攻撃・自動アビリティを実行します。編成を変更する場合は「編成・計算へ戻る」を使用してください。
        </p>
        <p className="section-note">
          「奥義
          ON」で主人公と浴衣イルザがゲージ100%時に発動します。武器奥義はフォールン・ソード4凸Lv150／エレシュキガルLv250に対応。浴衣イルザは1〜3アビも使用できます。他キャラの奥義・手動アビリティ、チェインバースト・召喚・交代・劇毒は未対応。ダメージは下書きで、2アビの減衰は実測候補です。木人の反撃先は主人公に固定しています。
        </p>
        <details className="battle-settings">
          <summary>連撃・開始時の強化</summary>
          <label>
            敵最大HP <input {...field("enemy-max-hp-setting")} type="number" min="1" step="1" />
          </label>
          <label>
            1ターンの経過秒数 <input {...field("seconds-per-turn")} type="number" min="1" max="3600" />
          </label>
          <p className="section-note">
            キャラ連撃率の自動合成は未対応です。通常モードは全補正込みのDA/TA率を入力してください。未入力の比較シナリオは既知の確定連撃だけを使います。ランダム強化は装備している場合だけ指定します。開始後は設定を固定します。
          </p>
          <div id="actor-settings">
            {state.party.slice(1).map((m: Payload) => (
              <fieldset key={m.slot}>
                <legend>{m.name}</legend>
                {!isIlsa(m) &&
                  ["da", "ta"].map((key) => (
                    <label key={key}>
                      {key.toUpperCase()}率 (%)
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="any"
                        placeholder="未指定"
                        {...field(key + "-" + m.slot)}
                      />
                    </label>
                  ))}
                <label>
                  開始時ランダム強化
                  <select {...field("artifact-" + m.slot)}>
                    <option value="">未指定</option>
                    <option value="none">攻撃・上限ともなし</option>
                    <option value="attack">攻撃UP</option>
                    <option value="cap">上限UP</option>
                    <option value="both">攻撃・上限UP</option>
                  </select>
                </label>
              </fieldset>
            ))}
          </div>
          <p className="section-note">
            主人公アビリティは編成画面でセットしたものを使用します。変更する場合は編成に戻り、戦闘を開き直してください。未実装の効果は発動しません。
          </p>
        </details>
        <details>
          <summary>対応状況・計算の注意点</summary>
          <ul id="battle-warnings">
            {state.warnings?.map((w: string, i: number) => <li key={i}>{w}</li>) ?? (
              <li>
                前衛はLv80以上の闇シンダラ・サリエル・浴衣イルザに対応。未対応キャラは攻撃時に通知します。
              </li>
            )}
          </ul>
        </details>
        <p id="battle-error" role="alert" className="error-text">
          {error}
        </p>
      </section>

      <div className="battle-columns">
        <section className="surface party-surface">
          <div className="section-heading compact">
            <div>
              <span className="step">P</span>
              <h2>パーティ</h2>
            </div>
          </div>
          <p className="section-note">回復対象にするメンバーを選択できます。</p>
          <div id="party-list" className="party-list">
            {state.party.map((member: Payload) => (
              <PartyMember key={member.id} {...{ member, state, actionPending }} />
            ))}
          </div>
        </section>

        <section className="surface command-surface">
          <div className="section-heading compact">
            <div>
              <span className="step">C</span>
              <h2>コマンド</h2>
            </div>
          </div>
          <div className="command-section">
            <div className="command-heading">
              <h3>召喚石</h3>
              <span>召喚ダメージは今後対応</span>
            </div>
            <div id="summon-actions" className="summon-actions">
              {state.summons.length ? (
                state.summons.map((s: Payload, i: number) => (
                  <button key={i} className="summon-button" disabled title="召喚効果は未対応です">
                    {s.name}
                    {s.used && "（使用済み）"}
                  </button>
                ))
              ) : (
                <span className="supporting-text">召喚石が設定されていません</span>
              )}
            </div>
          </div>
          <div className="command-section">
            <div className="command-heading">
              <h3>回復アイテム</h3>
              <span>回復量は暫定</span>
            </div>
            <div className="item-actions">
              <button
                data-item="cure"
                disabled={blocked || !potions}
                onClick={() => consumeItem("cure")}
                className="item-button cure"
                type="button"
              >
                <span>♥</span>
                <strong>キュアポーション</strong>
                <small>
                  {potions
                    ? "残り" + potions + "個・選択中の味方を50%回復"
                    : "所持していません（ポーションメーカーで追加）"}
                </small>
              </button>
              <button
                data-item="all"
                disabled={blocked}
                onClick={() => consumeItem("all")}
                className="item-button all"
                type="button"
              >
                <span>✚</span>
                <strong>オールポーション</strong>
                <small>味方全体を35%回復</small>
              </button>
              <button
                data-item="elixir"
                disabled={blocked}
                onClick={() => consumeItem("elixir")}
                className="item-button elixir"
                type="button"
              >
                <span>✦</span>
                <strong>エリクシール</strong>
                <small>全回復・奥義ゲージ100%</small>
              </button>
            </div>
          </div>
        </section>

        <section className="surface timeline-surface">
          <div className="section-heading compact">
            <div>
              <span className="step">L</span>
              <h2>ダメージ時系列</h2>
            </div>
            <span id="event-count" className="count-chip">
              {state.events.length} actions
            </span>
          </div>
          <div id="battle-log" className="battle-log" aria-live="polite">
            <Log events={state.events} />
          </div>
        </section>
      </div>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Battle />);
