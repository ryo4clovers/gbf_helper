import type { Payload } from "@gbf/ui/payload";
import { downloadBlob } from "@gbf/connector/download.js";
import { createRoot } from "react-dom/client";
import { useState, useRef } from "react";
import { Button } from "@gbf/ui/components/ui/button";
import { Input } from "@gbf/ui/components/ui/input";
import { BATTLE_SETUP_STORAGE_KEY } from "@gbf/battle/battle-state.js";
import { readTool, registerPageTools } from "../shared/calculator-webmcp.js";

const actors = [
  ["protagonist", "主人公"],
  ["cidala", "シンダラ"],
  ["sariel", "サリエル"],
];
let result: Payload | undefined;
registerPageTools([
  readTool(
    "get_generated_actions",
    "直近の生成済み行動を指定ターンから最大5ターン分、前提・未解決事項と共に取得する。下書きの試算。",
    ({ startTurn = 1 }) => {
      if (!result) return { status: "not-ready" };
      if (!Number.isSafeInteger(startTurn) || startTurn < 1) throw Error("開始ターンが不正です");
      const { turns, assumptions, unresolved, deckResolutionIssues } = result;
      return {
        status: "draft",
        total: turns.length,
        assumptions,
        unresolved,
        deckResolutionIssues,
        turns: turns.slice(startTurn - 1, startTurn + 4),
      };
    },
    { startTurn: { type: "integer", minimum: 1 } },
  ),
]);

const fields = ["da", "ta", "opening-da", "opening-ta"];
const pretty = (value:unknown) => JSON.stringify(value, null, 2);
function initialInput() {
  let deck = "",
    error = "";
  let damageConditions: Payload = {
    enemy: { elementCode: "5", defense: 10, maxHp: 1000000000 },
    modifiers: {},
    protagonistCurrentHpPercent: 100,
    characters: [1, 2, 3].map((characterSlot) => ({ characterSlot, currentHpPercent: 100 })),
  };
  try {
    const setup = JSON.parse(sessionStorage.getItem(BATTLE_SETUP_STORAGE_KEY) ?? "null");
    if (setup?.request?.deckConfig) deck = JSON.stringify(setup.request.deckConfig, null, 2);
    if (setup?.request?.enemy)
      damageConditions = {
        ...damageConditions,
        enemy: setup.request.enemy,
        supportSummon: setup.request.supportSummon,
        modifiers: setup.request.modifiers ?? {},
      };
  } catch {
    error = "保存済みの編成を読み込めませんでした。編成JSONを指定してください。";
  }

  return { deck, error, conditions: pretty(damageConditions) };
}
function readRates(controls: Record<string,HTMLInputElement>) {
  const anyInput = actors.some(([key]) => fields.some((field) => controls[`${key}-${field}`].value !== ""));
  if (!anyInput && controls["mode"].value !== "sample") return undefined;
  const rates: Record<string, Payload> = {};
  for (const [key, name] of actors) {
    const da = controls[`${key}-da`].value,
      ta = controls[`${key}-ta`].value;
    if (da === "" || ta === "") throw new Error(`${name}の実効DA率とTA率を両方入力してください。`);
    rates[key] = { doubleAttackRatePercent: Number(da), tripleAttackRatePercent: Number(ta) };
    const openingDa = controls[`${key}-opening-da`].value,
      openingTa = controls[`${key}-opening-ta`].value;
    if (openingDa !== "" || openingTa !== "") {
      if (openingDa === "" || openingTa === "")
        throw new Error(`${name}の開幕DA率とTA率を両方入力してください。`);
      rates[key].openingFourTurns = {
        doubleAttackRatePercent: Number(openingDa),
        tripleAttackRatePercent: Number(openingTa),
      };
    }
  }
  return rates;
}

function ActionRow({ event }: {event:Payload}) {
  let count = "—",
    state = "";
  if (event.kind === "normal") {
    count = `${["", "SA", "DA", "TA"][event.attackCount]}：本体${event.bodyHitCount} + 追撃${event.pursuitHitCount} hit`;
    const effects = event.calculationPatch.battleEffects;
    state = `神伝Lv${event.calculationPatch.mythicalLancerLevel} / 防御DOWN ${effects.enemyDefenseDownPercent}% + 刑死${effects.enemyDefenseDownBeyondCapPercent}% / 敵被ダメ加算${effects.enemySupplementalDamage} / 他化自在${effects.enemyDamageTakenAmplificationPercent}%`;
  } else if (event.kind === "automatic-ability") {
    count = `${event.hitCount} hit`;
    const range = (value: {minimum:number;maximum:number}) =>
      `${value.minimum.toLocaleString("ja-JP")}〜${value.maximum.toLocaleString("ja-JP")}`;
    state = event.damage
      ? `下書き：1hit ${range(event.damage.perHit)} ／ 1発動 ${range(event.damage.total)}`
      : "自動発動・ダメージ量未計算";
  } else {
    state = event.effect === "charge-ready" ? "奥義即時発動可能（奥義OFFを維持）" : `値 ${event.value}`;
  }

  return (
    <tr>
      <td>{event.name}</td>
      <td>{count}</td>
      <td>{state}</td>
    </tr>
  );
}
function Turn({ turn }: {turn:Payload}) {
  return (
    <details open={turn.turn <= 2}>
      <summary>
        ターン {turn.turn} ／ TA {turn.tripleAttackActions}回 ／ 終了時 神伝Lv
        {turn.endState.mythicalLancerLevel}
      </summary>
      <div className="actions-table-wrap">
        <table>
          <thead>
            <tr>
              <th>行動</th>
              <th>回数</th>
              <th>直前の状態 / ダメージ / 効果</th>
            </tr>
          </thead>
          <tbody>
            {turn.events.map((event: Payload, i: number) => (
              <ActionRow key={i} event={event} />
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
function limitations(plan: Payload) {
  const damageIssues = plan.turns.flatMap((turn: Payload) =>
    turn.events.flatMap((event: Payload) => event.damage?.issues ?? []),
  );
  return Array.from(
    new Set([
      ...plan.assumptions,
      ...plan.unresolved,
      ...damageIssues,
      ...plan.deckResolutionIssues.map((issue: Payload) => issue.message),
    ]),
  );
}
function download() {
  if (!result) return;
  downloadBlob(new Blob([pretty(result)], { type: "application/json" }), "generated-battle-actions.json");
}
function Actions() {
  const [initial] = useState(initialInput);
  const [deck, setDeck] = useState(initial.deck),
    [conditions, setConditions] = useState(initial.conditions);
  const [busy, setBusy] = useState(false),
    [plan, setPlan] = useState<Payload | null>(null),
    [message, setMessage] = useState({ text: initial.error, error: !!initial.error });
  const rates = useRef<HTMLDetailsElement>(null);
  const status = (text:string, error = false) => setMessage({ text, error });
  async function importFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 1_048_576)
        throw new Error(
          "1 MiB以下の編成JSONを選んでください。GBF Helper Connectorのレコーダーから書き出した生データは入力対象外です。",
        );
      const value = JSON.parse(await file.text());
      setDeck(pretty(value.deckConfig ?? value));
      if (value.automaticAbilityConditions) setConditions(pretty(value.automaticAbilityConditions));
      status("編成を読み込みました。条件を確認して生成してください。");
    } catch (error) {
      status((error instanceof Error ? error.message : String(error)), true);
    }
  }
  async function generate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const controls = event.currentTarget.elements as unknown as Record<string,HTMLInputElement>;
    setBusy(true);
    setPlan(null);
    result = undefined;
    try {
      const value = JSON.parse(controls["deck-json"].value);
      const request: Payload = {
        schemaVersion: 1,
        deckConfig: value.deckConfig ?? value,
        turns: Number(controls["turns"].value),
        secondsPerTurn: Number(controls["seconds"].value),
        chargeAttack: false,
        manualAbilities: false,
        multiattack: {
          mode: controls["mode"].value,
          seed: Number(controls["seed"].value),
          rates: readRates(controls),
        },
      };
      if (controls["calculate-abilities"].checked)
        request.automaticAbilityConditions = JSON.parse(controls["damage-conditions"].value);
      status("行動を生成しています…");
      const response = await fetch("/api/generate-actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "行動生成に失敗しました。");
      result = body;
      setPlan(body);
      status(`${body.turns.length}ターンを生成しました（下書き）。`);
    } catch (error) {
      status((error instanceof Error ? error.message : String(error)), true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="actions-workspace">
      <section className="surface actions-section">
        <h2>奥義OFF・手動アビリティなし</h2>
        <p>
          編成から行動をまとめて生成する検証用画面です。通常は編成を選んで戦闘画面の「攻撃」で進めます。対応するジョブ・武器・キャラ・召喚石の効果を個別に適用します。前衛はLv80以上の闇シンダラ・サリエル・浴衣イルザに対応し、人数・並び順を変更できます。自動アビリティのダメージは実測未一致の候補値です。
        </p>
        <form id="action-form" onSubmit={generate}>
          <label>
            編成JSONファイル{" "}
            <input id="deck-file" onChange={importFile} type="file" accept=".json,application/json" />
          </label>
          <label htmlFor="deck-json">
            編成JSON（編成・計算画面から戦闘画面へ渡した設定があれば読み込みます）
          </label>
          <textarea
            id="deck-json"
            value={deck}
            onChange={(e) => setDeck(e.target.value)}
            rows={5}
            required
            spellCheck="false"
            placeholder="CalculatorDeckConfig v1 または単発計算リクエスト"
          ></textarea>
          <div className="actions-controls">
            <label>
              ターン数 <input id="turns" type="number" min="1" max="100" defaultValue="6" required />
            </label>
            <label>
              1ターンの秒数{" "}
              <input id="seconds" type="number" min="0.1" max="3600" step="any" defaultValue="15" required />
            </label>
            <label>
              連撃シナリオ{" "}
              <select
                id="mode"
                onChange={(e) => {
                  if (e.target.value === "sample") rates.current!.open = true;
                }}
              >
                <option value="maximum">最大連撃</option>
                <option value="minimum">最低連撃</option>
                <option value="sample">確率で抽選</option>
              </select>
            </label>
            <label>
              乱数シード <input id="seed" type="number" min="0" max="4294967295" defaultValue="1" required />
            </label>
          </div>
          <details id="rates-details" ref={rates}>
            <summary>実効DA・TA率を指定する（抽選時は必須）</summary>
            <p>
              武器・神伝の槍手Lv・覚醒・大事なもの等を含めた実効率を入力してください。開幕4ターンの値はオーバースキル等を含める場合の置換値です。空欄なら通常の値を使います。神伝Lvによる率の変化は自動計算しません。
            </p>
            <div className="actions-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>対象</th>
                    <th>DA %</th>
                    <th>TA %</th>
                    <th>開幕DA %</th>
                    <th>開幕TA %</th>
                  </tr>
                </thead>
                <tbody id="rate-rows">
                  {actors.map(([key, name]) => (
                    <tr key={key}>
                      <th scope="row">{name}</th>
                      {fields.map((field) => (
                        <td key={field}>
                          <Input
                            id={key + "-" + field}
                            aria-label={name + " " + field.replace("opening-", "開幕 ").toUpperCase() + "率"}
                            type="number"
                            min="0"
                            max="100"
                            step="any"
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <details>
            <summary>自動アビリティのダメージ計算（下書き）</summary>
            <label>
              <input id="calculate-abilities" type="checkbox" /> 自動アビリティの候補ダメージを計算する
            </label>
            <p>
              敵・加護・大事なもの・固定HPの条件を確認してください。HPは全ターン同じ、クリティカルは不発として計算します。編成画面の設定があれば敵・加護・大事なものを引き継ぎます。主人公のジョブLv補正とLBは自動加算し、全体コンプリート等の追加補正は単発APIで個別に指定してください。
            </p>
            <label htmlFor="damage-conditions">計算条件JSON</label>
            <textarea
              id="damage-conditions"
              value={conditions}
              onChange={(e) => setConditions(e.target.value)}
              rows={8}
              spellCheck="false"
            ></textarea>
            <p>
              ランダム強化のアーティファクト装備者は、該当キャラに{" "}
              <code>{'artifactStartBuffs: {"attackUp": true/false, "damageCapUp": true/false}'}</code>{" "}
              を指定します。抽選結果は自動では決めません。
            </p>
          </details>
          <p>
            率が未指定の最低・最大連撃は、既知の確定連撃を含む比較用シナリオです。実戦の確率や総ダメージの上下限を示すものではありません。全員生存・全攻撃命中・弱体成功を仮定します。
          </p>
          <Button disabled={busy} id="generate" type="submit">
            行動を生成
          </Button>
          <Button
            variant="outline"
            id="download"

            type="button"
            disabled={!plan}
            onClick={download}
          >
            結果JSONを保存
          </Button>
        </form>
        <p id="action-status" role="status" aria-live="polite" className={message.error ? "error" : ""}>
          {message.text}
        </p>
      </section>
      <section id="result-section" className="surface actions-section" hidden={!plan}>
        <h2>生成された行動</h2>
        <p>
          通常攻撃のhit数は分割後の本体と武器追撃です。自動アビリティのダメージは1hitと1発動の範囲を表示し、未計算の場合はその旨を表示します。
        </p>
        <div id="action-result">
          {plan?.turns.map((turn: Payload) => (
            <Turn key={turn.turn} turn={turn} />
          ))}
        </div>
        <details>
          <summary>適用条件・未対応項目</summary>
          <ul id="limitations">{plan && limitations(plan).map((text) => <li key={text}>{text}</li>)}</ul>
        </details>
      </section>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Actions />);
