import { malletEffects } from "@gbf/battle/quirkTriggers.js";
import { ChartNoAxesCombined, Clock3, FolderOpen, Info, RotateCcw, Save, SlidersHorizontal, Swords, Undo2, UsersRound } from "lucide-react";
import { actionKeys, addSeconds, turnSeconds } from "@gbf/battle/battleTime.js";
import { predictedRelease, readTiming, trialDurations } from "./timing.js";
import { resolveCharacterModelId } from "@gbf/calculator/character/characterIdentity.js";
import { windActors } from "@gbf/calculator/character/windSupport.js";
import { characterMultiattackMode } from "@gbf/calculator/character/characterMultiattack.js";
import { PageNavigation } from "../shared/PageNavigation";
import type { Payload } from "@gbf/ui/payload";
import { useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "@gbf/ui/components/ui/button";
import {
  example as activeExample,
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
  isSpartan,
  protagonistAbilities,
  modeGuidance,
  fighterEnabled,
} from "./session.js";
import { PartyMember } from "./Party.js";
import * as React from "react";
import { Recovery, Summons } from "./Commands";
import { Enemy } from "./Enemy";
import { Log, Rates } from "./BattleLog";

const timeLabels = { ability: "アビリティ", sa: "SA", da: "DA", ta: "TA", charge: "奥義", enemy: "敵攻撃" };

function Battle() {
  const example = activeExample;
  const {
    state,
    fields,
    actionPending,
    simulationMode,
    error,
    canUndo,
    previousSeconds,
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
  const afField = (key: string) => ({ ...field("af-test-" + key), disabled: actionPending || state.enemy.hp === 0 });
  const rewards = state.rewardRules;
  const hasPotion = state.party.some((m: Payload) => m.af?.potion);
  const hasTrigger = state.party.some((m: Payload) => m.af?.quirk || m.af?.turnReduction || m.af?.dispelResistance || m.af?.knockout || m.af?.turnChance || m.backSlot);
  const exampleDone = !!example && state.turn > example.swings.length;
  const timing = readTiming(fields);
  const byAction = fields["time-mode"] === "actions";
  const elapsed = state.finishedAtSeconds ?? state.actionState?.elapsedSeconds ?? 0;
  const recorded = example?.turnDurations ?? trialDurations(state.enemy.name, state.enemy.elementCode);
  const release = !byAction && timing && fields["enemy-od"] === "auto" && state.enemy.modeBar?.mode === 3 && state.enemy.hp > 0
    ? predictedRelease(state.turn, state.enemy.modeBar.remainingSeconds, timing.secondsPerTurn, timing.turnDurations)
    : undefined;
  const missingRates = !example && state.turn === 1 && simulationMode === "normal" && state.party.slice(1).find((m: Payload) =>
    m.hp > 0 && characterMultiattackMode(m.id) === "manual" && ["da", "ta"].some(key => (fields[key + "-" + m.slot] ?? "") === ""));
  const canCharge = state.party.some((m: Payload) => m.hp > 0 &&
    (m.slot === 0 || isIlsa(m) || Object.hasOwn(windActors, resolveCharacterModelId(m.id))));
  const blocked = actionPending || setupStatIssues.length > 0 || !timing,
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
            {setupStatIssues.length ? "編成の入力が必要です" : finished ? "戦闘終了" : exampleDone ? "実測区間終了" : "戦闘中"}
          </span>
          <span className="battle-clock"><Clock3 aria-hidden />{elapsed}秒</span>
          <div className="history-actions">
            <Button
              variant="ghost"
              id="undo-action"
              type="button"
              onClick={undo}
              disabled={actionPending || !canUndo}
            >
              <Undo2 aria-hidden />元に戻す
            </Button>
            <Button
              variant="outline"
              id="reset-battle"
              className="danger-action"
              type="button"
              onClick={reset}
              disabled={actionPending}
            >
              <RotateCcw aria-hidden />リセット
            </Button>
            <Button variant="ghost" id="save-battle" type="button" onClick={save} disabled={actionPending}>
              <Save aria-hidden />戦闘を保存
            </Button>
            <Button
              variant="ghost"
              id="restore-battle"
              type="button"
              onClick={restore}
              disabled={actionPending || !canRestore}
            >
              <FolderOpen aria-hidden />保存を復元
            </Button>
          </div>
        </div>

        <div className="battle-overview">
          <Enemy enemy={state.enemy} modeSetting={fields["enemy-od"]} ct={state.actionState?.enemyCt} release={release} />
          <div className="battle-controls">
            {(example ? [example.charge] : [true, false]).map(charge => (
              <button className="attack-button" type="button" key={String(charge)}
                id={example ? "example-step" : charge ? "attack-ougi-on" : "attack-ougi-off"}
                disabled={blocked || finished || exampleDone || (charge && !canCharge)}
                onClick={() => attack(charge)}>
                <strong><Swords aria-hidden />{exampleDone ? "実測区間終了" : example ? state.turn + "T目を攻撃" : "攻撃"}</strong>
                <span>奥義 {charge ? "ON" : "OFF"}</span>
              </button>
            ))}
            {example && <Button variant="outline" id="example-run" disabled={blocked || finished || exampleDone}
              onClick={() => attack(example.charge, undefined, true)}>{example.swings.length}T目まで進める</Button>}
          </div>
        </div>
        <p id="battle-error" role="alert" className="error-text">{error}</p>
        <div className="battle-roster">
          <section className="party-surface">
            <div className="section-heading compact">
              <div>
                <UsersRound aria-hidden />
                <h2>パーティ</h2>
              </div>
            </div>
            <div id="party-list" className="party-list">
              {state.party.map((member: Payload) => (
                <PartyMember key={member.id} {...{ member, state, actionPending }} />
              ))}
            </div>
          </section>
          <Summons state={state} blocked={blocked || finished} />
        </div>
        <Recovery state={state} blocked={blocked || finished} />
        {example && !!state.turnSummaries?.length && <details className="example-results" open>
          <summary>行動と攻撃後の奥義ゲージ</summary>
          <div className="table-wrap">
            <table>
              <thead><tr><th>T</th>{state.party.map((m: Payload) => <th key={m.slot}>{m.name}</th>)}<th>通常＋追撃</th><th>CB試算</th></tr></thead>
              <tbody>{state.turnSummaries.map((row: Payload) => <tr key={row.turn}>
                <th>{row.turn}</th>
                {row.members.map((m: Payload, i: number) => <td key={i}>{m.label} {m.gauge}%</td>)}
                <td>{row.normalHits} hit</td><td>{row.burst?.toLocaleString("ja-JP") ?? "—"}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </details>}
      </section>
      <aside className="battle-sidebar" aria-label="シミュレート設定と戦闘ログ">
        <section className="surface simulation-panel">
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
            {example ? "実測編成ではダメージ乱数と敵のモードを切り替えられます。通常編成と実測ON・OFFは別々に保存できます。" : modeGuidance[simulationMode as keyof typeof modeGuidance]}
            {missingRates && <button type="button" className="rate-link" onClick={() => {
              const input = document.getElementById("da-" + missingRates.slot);
              input?.closest("details")?.setAttribute("open", "");
              input?.closest(".battle-config")?.setAttribute("open", "");
              input?.focus();
            }}>{missingRates.name}のDA・TA率を設定</button>}
          </p>
          {example && <p className="action-guidance">スパルタ・ロムフェーヤLv200・泡沫夢幻2本・両面ゼピュロス。アニラの連撃を実測に合わせ、奥義と追撃は戦闘中に判定します。ダメージはLBなどの一部補正を省いた試算です。</p>}
          <div className="battle-options">
            <details className="battle-settings battle-time">
              <summary>
                <Clock3 aria-hidden />戦闘時間　<span id="elapsed-time">経過 {elapsed}秒</span>
                {byAction && <span>　行動別{canUndo && `（直前 ＋${addSeconds(elapsed, -previousSeconds)}秒）`}</span>}
                {!byAction && timing && !finished && !exampleDone && state.turn <= 100 &&
                  <span>　{state.turn}T目 ＋{turnSeconds(state.turn, timing.secondsPerTurn, timing.turnDurations)}秒</span>}
                {!timing && <span role="alert">　秒数を確認してください</span>}
              </summary>
              <div className="timing-fields">
                <label>計算方式
                  <select {...field("time-mode")} disabled={actionPending || finished}>
                    <option value="actions">行動別の固定秒数</option>
                    <option value="turns">ターンごとの秒数</option>
                  </select>
                </label>
                {byAction ? actionKeys.map(key =>
                  <label key={key}>{timeLabels[key]}
                    <input {...field("seconds-" + key)} type="number" min="0" max="60" step="0.1"
                      disabled={actionPending || finished} />秒
                  </label>
                ) : <>
                <label>基本秒数
                  <input {...field("seconds-per-turn")} disabled={actionPending || finished} type="number" min="0" step="any" max="3600" />
                </label>
                <label className="turn-durations">1T目からの秒数
                  <input {...field("turn-durations")} disabled={actionPending || finished} placeholder="例　8, 9, 12, 8" />
                </label>
                {recorded && <Button variant="outline" disabled={actionPending || finished}
                  onClick={() => changeField("turn-durations", recorded.join(", "))}>風編成の実測値を入力（{recorded.length}T）</Button>}
                <Button variant="outline" disabled={actionPending || finished || !fields["turn-durations"]}
                  onClick={() => changeField("turn-durations", "")}>基本秒数に戻す</Button>
                </>}
              </div>
              {byAction ? <p className="section-note">
                各演出1回の目安です（0〜60秒）。再攻撃・自動アビリティは発動ごとに加算し、分割攻撃・追撃・多段ヒットはまとめて数えます。
                敵攻撃は特殊技も1回分です。召喚・チェインバースト・硬直・通信待ちは含みません。
              </p> : <p className="section-note">
                攻撃までの秒数を1T目から順にカンマ区切りで指定できます（各0秒超〜3600秒、最大100T）。
                未指定のターンは基本秒数を使います。変更は次の攻撃から有効で、アビリティや召喚だけでは時間は進みません。
              </p>}
            </details>
            <details className="battle-config">
              <summary><SlidersHorizontal aria-hidden />戦闘条件</summary>
              {state.enemy.hasModeGauge !== false && (
                <div className="battle-settings">
                  <label>敵のモード
                    <select {...field("enemy-od")} disabled={actionPending || finished}>
                      {state.enemy.modeBar && <option value="auto">自動（実測推定）</option>}
                      <option value="">通常固定</option>
                      <option value="1">オーバードライブ固定</option>
                      <option value="break">ブレイク固定</option>
                    </select>
                  </label>
                  <p className="section-note">{state.enemy.modeBar
                    ? "自動では攻撃終了時にモードが変わります。ブレイクは経過秒数で解除します。固定中も自動ゲージは裏で進みます。"
                    : "この敵のゲージは未設定です。モードを手動で指定できます。"}</p>
                </div>
              )}
              {weaponInputs.length > 0 && (
                <details className="battle-settings" open>
                  <summary>{weaponInputs.some(i => i.id.startsWith("skip-")) ? "武器スキル・AFの発動条件" : "武器スキルの発動条件"}</summary>
                  <p className="section-note">入力値は変更するまで維持します。火傷・感電・天譴・刻印は空欄で自動累積します。刻印と強化数の合計は指定値を優先します。</p>
                  {weaponInputs.some(i => i.id === "oathmarked") && <p className="section-note">
                    ブラッド・オウス・マーカーを装備し、主人公欄で同属性の前衛を選びます。双方が最大HPの10%を消費します。
                    行動未対応の仲間は「攻撃先と被攻撃時の効果」で被攻撃のみの検証を選んでください。
                    数値入力は主人公の追加ダメージの条件だけを上書きします。
                  </p>}
                  {weaponInputs.some(i => i.id === "enemyCt") && (
                    <p className="section-note" id="enemy-ct">
                      懺禍魔爵の神性 {state.actionState?.weaponStacks?.["2428"]?.count ?? 0}/5　
                      ユーズド・木人は最大CT3。ほかの敵は最大CTを指定すると0から自動更新します。
                      攻撃開始時のCTを固定すると毎回その値を優先します。空欄で自動更新に戻ります。特殊技のダメージはユーズド・木人のみ試算します。
                    </p>
                  )}
                  {weaponInputs.some(i => i.id.startsWith("skip-")) && <p className="section-note">攻撃を休む対象に1を指定します。防御補正はありません。翌ターンに攻撃する場合は空欄または0に戻してください。</p>}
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
              {(hasTrigger || hasPotion || rewards || state.reserves?.length > 0 || state.potionGauge !== undefined) &&
                <details className="battle-settings" open>
                  <summary>AFの発動条件・報酬試算</summary>
                  {state.party.some((m: Payload) => m.af?.quirk === "mallet") &&
                    <label>幻麗の小槌・1アビの効果（検証用）
                      <select {...afField("malletOutcome")}><option value="">ランダム（暫定・等確率）</option>
                        {malletEffects.map((name, i) => <option key={name} value={i}>{name}</option>)}
                      </select>
                    </label>}
                  {state.party.some((m: Payload) => m.af?.quirk === "crest") &&
                    <label>極彩の幻紋・最終無属性ダメージ（仮定値）
                      <input {...afField("crestPlain")} type="number" min="0" max="99999999" placeholder="1,000,000" />
                    </label>}
                  {(hasPotion || state.potionGauge !== undefined) && <p>FCゲージ（ポーション加算分） {state.potionGauge ?? 0}%</p>}
                  {state.reserves?.some((m: Payload) => m.period) && <p className="section-note">周期弱体は1回5%、最大30%の仮定値です。敵の連撃率低下は表示のみです。</p>}
                  {state.reserves?.map((m: Payload) => <p key={m.slot}>{m.name}（サブ）{m.period ? m.period + "Tごとに弱体" : m.af?.entry ? "登場時に与ダメージ+" + m.af.entry + "%" : ""}</p>)}
                  {(hasTrigger || state.reserves?.length > 0) && <>
                    <label>毎ターンの全体ターンダメージ（検証用）
                      <input {...afField("turnDamage")} type="number" min="0" max="99999999" placeholder="0" />
                    </label>
                    <label>毎ターンの強化消去（検証用）
                      <select {...afField("dispel")}><option value="">なし</option><option value="1">味方全員から各1個</option></select>
                    </label>
                  </>}
                  {!!rewards?.exp && <label>基礎経験値（AF +{rewards.exp}%）
                    <input {...afField("baseExp")} type="number" min="0" max="99999999" placeholder="未指定" />
                  </label>}
                  {!!rewards?.drop && <label>基礎ドロップ率（%・AF +{rewards.drop}%）
                    <input {...afField("baseDrop")} type="number" min="0" max="100" step="any" placeholder="未指定" />
                  </label>}
                  {!!rewards?.earring && <label>耳飾りLv{rewards.earring}の仮の入手率（%）
                    <input {...afField("earringRate")} type="number" min="0" max="100" step="any" placeholder="確率不明・未指定時は抽選しません" />
                  </label>}
                  {rewards && <p className="section-note">前衛・サブで効果ごとに最大値を採用。討伐時にAF分のみ試算します。</p>}
                  {state.rewards?.exp !== undefined && <p>獲得経験値 {state.rewards.exp.toLocaleString()}</p>}
                  {state.rewards?.drop !== undefined && <p>ドロップ率 {Number(state.rewards.drop.toFixed(6))}%</p>}
                  {state.rewards?.earring && <p>耳飾りの抽選結果　{state.rewards.earring}</p>}
                </details>}
              <details className="battle-settings">
                <summary>攻撃先と被攻撃時の効果</summary>
                <p className="section-note">ユーズド・木人の通常攻撃とOD特殊技「下段攻撃 ×３」（10ヒット）は、通常モードの自動設定で生存前衛から敵対心に応じて抽選します。比較モードでは生存する先頭の味方を優先します。「遠距離攻撃」は前衛全体が対象です。</p>
                <p className="section-note">無属性のユーズド・木人は各ヒットの攻撃属性を6属性から等確率で抽選します（確率は仮定）。上振れでは被ダメージが最小、下振れでは最大になる属性を使います。</p>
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
                <p className="section-note">主人公はジョブとLB、仲間は指輪・AFの回避率を通常攻撃・特殊技の各ヒットに適用します。手入力で上書きできます。武器と耳飾りの回避カウンターは別に判定します。</p>
                {state.party.map((m: Payload) => <label key={m.slot}>{m.name}の回避率（%）
                  <input {...reactionField("dodge-" + m.slot)} type="number" min="0" max="100" step="any" placeholder={m.slot === 0 ? "自動（ジョブ・LB）" : "自動（指輪・AF）"} />
                </label>)}
                {isSpartan && <label>窮地への抗拒の発動率（%）
                  <input {...reactionField("undauntable")} type="number" min="0" max="100" step="any" placeholder="未指定時は抽選なし" />
                  <small>主人公の被ダメージを50%カット。発動率は未確認です。</small>
                </label>}
                <label>追加のダメージカット（%）
                  <input {...reactionField("cut")} type="number" min="0" max="100" step="any" placeholder="0" />
                </label>
                {protagonistAbilities.some(a => a.id === "3050" || a.id === "class2-kung-fu:fixed:3") &&
                  <label>内功の防御UP（%・検証用）
                    <input {...reactionField("chiDefense")} type="number" min="0" max="100" step="any" placeholder="未設定時は強化数のみ" />
                    <small>使用時の値を3ターン適用します。</small>
                  </label>}
                {protagonistAbilities.some(a => a.id === "610") && <>
                  <label>テストゥドの防御UP（%／回・検証用）
                    <input {...reactionField("testudoDefense")} type="number" min="0" max="100" step="any" placeholder="未設定時は強化数のみ" />
                  </label>
                  <label>テストゥドの累積上限（%・検証用）
                    <input {...reactionField("testudoMaximum")} type="number" min="0" max="1000" step="any" placeholder="未設定時は入力上限の1000%" />
                  </label>
                </>}
                {canBloodsip && <label>血啜りの一閃の発動率（%）
                  <input {...reactionField("counter")} type="number" min="0" max="100" step="any" placeholder="未指定時は抽選なし" />
                </label>}
              </details>
              <details className="battle-settings">
                <summary>弱体効果の検証条件</summary>
                <p className="section-note">耐性は属性相性込みで指定します。武器補正は自動加算します。ミストの攻撃・防御DOWNはそれぞれ基礎成功率80%で個別に判定します。アーマーブレイクは80%、アローレインIIIは未設定時100%と仮定します。</p>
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
                <p className="section-note">
                  連撃率は対応キャラごとに自動計算します。通常モードでは入力欄があるキャラだけ、初回攻撃までに補正込みのDA・TA率を指定してください。敵最大HPと装備によるランダム強化は最初の行動で固定します。
                </p>
                <div id="actor-settings">
                  {state.party.slice(1).map((m: Payload) => (
                    <fieldset key={m.slot}>
                      <legend>{m.name}</legend>
                      {!example && characterMultiattackMode(m.id) === "manual" &&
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
                              disabled={actionPending || state.turn > 1}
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
            </details>
            <details className="battle-help">
              <summary><Info aria-hidden />対応状況・計算の注意点</summary>
              <p id="fighter-scope" className="section-note" hidden={!fighterEnabled}>
                オリファイLv50：装備したアビの発動・ゲージ・闘心・行動回数に対応。ファングは実測照合済み暫定曲線（数値ID未確認）の最終ダメージと自己上限UPに対応し、攻防DOWNは命中を明示したAPI入力で適用します。画面では命中を未確認として扱います。ウールヴの攻防UPを反映します。ウールヴの追撃、無窮のダメージ・数値強化は未計算です。無窮の自己HP・弱体全回復は対応しています。表示ダメージと敵HPは対応済み成分のみです。アンリミ準備中は奥義OFFでも置換奥義を発動します。
              </p>
              <p className="section-note">
                この端末で、選択した編成の順に通常攻撃・自動アビリティを計算します。編成を変更する場合は「編成・計算」を選んでください。
              </p>
              <p className="section-note">
                「奥義
                ON」で主人公・浴衣イルザ・水着アニラ・バレグリームニル・リミナルメアがゲージ100%時に発動します。武器奥義はフォールン・ソード4凸Lv150、エレシュキガルLv250、トロピカルフェアリー・与力十手・タンザナイトブレイド4凸Lv120以上、プレイ・オブ・テンペランス、ロムフェーヤ、神杖エクス・ハマルティアLv100以上、火のヴァッサーシュパイアー・ウシュムガルLv150以上に対応。双剣の賦性は第2枠の登録済み奥義に切り替わります。刻印武器は奥義本体と刻印付与のみ暫定計算します。水着アニラ・バレグリームニル・リミナルメア・浴衣イルザの1〜3アビ、風レナの3アビ（エスポワール）、主人公のミゼラブルミスト・アーマーブレイク・アローレインIII・ファランクスIIIなどを使用できます。チェインバーストはダメージのある奥義2回以上から試算します。召喚はアテナのカットに対応。サブAFの検証時のみ仲間の戦闘不能による交代に対応。劇毒は未対応。ダメージは下書きで、浴衣イルザ2アビの減衰は実測候補です。木人の単体攻撃は「攻撃先と被攻撃時の効果」で設定できます。
              </p>
              <ul id="battle-warnings">
                {state.warnings?.map((w: string, i: number) => <li key={i}>{w}</li>) ?? (
                  <li>前衛はLv80以上の闇シンダラ・サリエル・浴衣イルザ・水着アニラ・バレグリームニル・リミナルメアに対応。未対応キャラは攻撃時に通知します。</li>
                )}
              </ul>
            </details>
          </div>
        </section>
        <section className="surface timeline-surface">
          <div className="section-heading compact">
            <div>
              <ChartNoAxesCombined aria-hidden />
              <h2>ダメージ時系列</h2>
            </div>
            <span id="event-count" className="count-chip">
              {state.events.length}件
            </span>
          </div>
          <div id="battle-log" className="battle-log" aria-live="polite">
            <Log events={state.events} />
          </div>
        </section>
      </aside>
      <div className="battle-examples">
        <strong>ロムフェーヤの実測編成</strong>
        <a href="/battle.html?example=rhomphaia-on" aria-current={example?.charge ? "page" : undefined}>奥義ON・8T</a>
        <a href="/battle.html?example=rhomphaia-off" aria-current={example && !example.charge ? "page" : undefined}>奥義OFF・5T</a>
        {example && <a href="/battle.html">元の編成へ</a>}
      </div>
    </main>
  );
}
createRoot(document.getElementById("page-navigation")!).render(<PageNavigation current="/battle.html" />);
createRoot(document.getElementById("root")!).render(<Battle />);
