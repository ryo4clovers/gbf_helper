import { PageNavigation } from "../shared/PageNavigation";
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
  getSnapshot,
  subscribe,
  isIlsa,
  setupStatIssues,
  weaponInputs,
  debuffInputs,
  canBloodsip,
  modeGuidance,
  fighterEnabled,
} from "./session.js";
import { PartyMember } from "./Party.js";
import * as React from "react";
import { Commands } from "./Commands";
import { Enemy } from "./Enemy";
import { Log, Rates } from "./BattleLog";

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
  const field = (id: string) => ({
    id,
    value: fields[id] ?? "",
    disabled: actionPending || state.events.length > 0,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => changeField(id, e.target.value),
  });
  const reactionField = (id: string) => ({ ...field("reaction-" + id), disabled: actionPending || state.enemy.hp === 0 });
  const blocked = actionPending || setupStatIssues.length > 0,
    finished = state.enemy.hp === 0;
  return (
    <main className="battle-workspace">
      <section className="battle-stage surface">
        <div className="turn-strip">
          <div>
            <span className="turn-label">TURN</span>
            <strong id="turn-number">{state.turn}</strong>
          </div>
          <span id="battle-status" className="battle-status">
            {setupStatIssues.length ? "編成の入力が必要です" : finished ? "BATTLE FINISHED" : "BATTLE IN PROGRESS"}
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
            <Button variant="ghost" id="save-battle" type="button" onClick={save} disabled={actionPending}>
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
          この端末で、選択した編成の順に通常攻撃・自動アビリティを計算します。編成を変更する場合は「編成・計算」を選んでください。
        </p>
        <p className="section-note">
          「奥義
          ON」で主人公と浴衣イルザがゲージ100%時に発動します。武器奥義はフォールン・ソード4凸Lv150、エレシュキガルLv250、トロピカルフェアリー・与力十手・タンザナイトブレイド4凸Lv120以上、プレイ・オブ・テンペランス、ロムフェーヤ、神杖エクス・ハマルティアLv100以上、火のヴァッサーシュパイアー・ウシュムガルLv150以上に対応。双剣の賦性は第2枠の登録済み奥義に切り替わります。刻印武器は奥義本体と刻印付与のみ暫定計算します。浴衣イルザの1〜3アビと、主人公の武器連動に対応したアビリティを使用できます。チェインバーストは2人以上の奥義から試算します。他キャラの奥義・手動アビリティ、召喚・交代・劇毒は未対応。ダメージは下書きで、2アビの減衰は実測候補です。木人の単体攻撃は「攻撃先と被攻撃時の効果」で設定できます。
        </p>
        {weaponInputs.length > 0 && (
          <details className="battle-settings" open>
            <summary>武器スキルの発動条件</summary>
            <p className="section-note">入力値は変更するまで維持します。火傷・感電・天譴・刻印は空欄で自動累積します。刻印と強化数の合計は指定値を優先します。</p>
            {weaponInputs.some(i => i.id === "oathmarked") && <p className="section-note">
              ブラッド・オウス・マーカーを装備し、主人公欄で同属性の前衛を選びます。双方が最大HPの10%を消費します。
              行動未対応の仲間は「攻撃先と被攻撃時の効果」で被攻撃のみの検証を選んでください。
              数値入力は主人公の追加ダメージの条件だけを上書きします。
            </p>}
            {weaponInputs.some(i => i.id === "enemyCt") && (
              <p className="section-note" id="enemy-ct">
                {state.actionState?.enemyCt && <>敵CT {state.actionState.enemyCt.current}/{state.actionState.enemyCt.max}　</>}
                懺禍魔爵の神性 {state.actionState?.weaponStacks?.["2428"]?.count ?? 0}/5　
                ユーズド・木人は最大CT3。ほかの敵は最大CTを指定すると0から自動更新します。
                攻撃開始時のCTを固定すると毎回その値を優先します。空欄で自動更新に戻ります。特殊技のダメージは未計算です。
              </p>
            )}
            {weaponInputs.some(i => i.id.startsWith("skip-")) && <p className="section-note">攻撃を休む風属性の前衛に1を指定します。防御補正はありません。翌ターンに攻撃する場合は空欄または0に戻してください。</p>}
            {weaponInputs.some(i => i.id === "buffCount") && <p className="section-note">強化数は各自のターン末に自動集計します。未対応の効果だけを未再現分に入力してください。合計指定時は加算しません。</p>}
            {weaponInputs.some(i => i.id === "overdriveCapacity") && <p className="section-note">
              ODの残量を指定すると、武器設定の実測率と攻撃ダメージからゲージの減少を試算します。残量は戦闘ログに表示し、0で停止します。再設定は戦闘をリセットしてください。
            </p>}
            {weaponInputs.some(i => i.id.endsWith("MultiplierPercent")) && <p className="section-note">
              ターン末ダメージの試算用です。倍率は1倍を100とし、与力十手は約63万、蕣花透扇は入力した1hit上限に合わせて同じ減衰表を比例換算します。空欄ならダメージを加算しません。
            </p>}
            {weaponInputs.map(({ id, label, max }) => (
              <label key={id}>{label}
                <input {...field("weapon-" + id)} disabled={actionPending || finished} type="number" min="0" max={max} step="1" placeholder={id === "enemyCt" ? "自動" : "未指定"} />
              </label>
            ))}
          </details>
        )}
        <details className="battle-settings">
          <summary>攻撃先と被攻撃時の効果</summary>
          <p className="section-note">ユーズド・木人の通常攻撃が対象です。自動では通常モードで生存前衛の敵対心に応じて抽選し、比較モードでは主人公、生存する先頭の仲間の順に選びます。</p>
          <label>木人の攻撃先
            <select {...reactionField("target")} value={fields["reaction-target"] || "auto"}>
              <option value="auto">自動</option>
              <option value="hostility">常に敵対心で抽選</option>
              {state.party.map((m: Payload) => <option key={m.slot} value={m.slot} disabled={m.hp <= 0}>{m.name}{m.hp <= 0 ? "（戦闘不能）" : ""}</option>)}
            </select>
          </label>
          {state.party.length > 1 && <label>行動未対応の前衛
            <select {...reactionField("passive")}>
              <option value="">攻撃を停止して通知</option>
              <option value="yes">被攻撃のみ検証（反撃ダメージ未加算）</option>
            </select>
          </label>}
          <p className="section-note">武器の回避カウンターは自動判定します。ほかの回避率や、加算できる別枠のダメージカットだけを入力してください。変更するまで維持します。</p>
          {state.party.map((m: Payload) => <label key={m.slot}>{m.name}の通常回避率（%）
            <input {...reactionField("dodge-" + m.slot)} type="number" min="0" max="100" step="any" placeholder="0" />
          </label>)}
          <label>追加のダメージカット（%）
            <input {...reactionField("cut")} type="number" min="0" max="100" step="any" placeholder="0" />
          </label>
          {canBloodsip && <label>血啜りの一閃の発動率（%）
            <input {...reactionField("counter")} type="number" min="0" max="100" step="any" placeholder="未指定時は抽選なし" />
          </label>}
        </details>
        <details className="battle-settings">
          <summary>弱体効果の検証条件</summary>
          <p className="section-note">耐性は属性相性込みで指定します。武器補正は自動加算します。基礎成功率はセイスヘイヴンと布都御魂の追加弱体用です。感電と防御DOWNは別判定です。</p>
          <p className="section-note">木人の反撃時に攻撃対象へ解除確認用の弱体（3T・能力変化なし）を試せます。ターン末の解除は木人自身の武器由来の弱体が対象です。入力値は変更するまで維持します。</p>
          {debuffInputs.map(({ id, label, max, placeholder }) => (
            <label key={id}>{label}
              <input {...field("debuff-" + id)} disabled={actionPending || finished} type="number" min="0" max={max} step={max === 1 ? 1 : "any"} placeholder={placeholder} />
            </label>
          ))}
        </details>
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
              <li>前衛はLv80以上の闇シンダラ・サリエル・浴衣イルザに対応。未対応キャラは攻撃時に通知します。</li>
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

        <Commands state={state} blocked={blocked} />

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
createRoot(document.getElementById("page-navigation")!).render(<PageNavigation current="/battle.html" />);
createRoot(document.getElementById("root")!).render(<Battle />);
