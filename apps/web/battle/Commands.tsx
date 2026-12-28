import { stageLabel } from "@gbf/calculator/summon/supportSummonLevels.js";
import type { BattleState } from "@gbf/battle/battleState.js";
import { attack, consumeItem } from "./session.js";
import { ATHENA, athenaReady } from "@gbf/battle/athena.js";

export function Commands({ state, blocked }: { state: BattleState; blocked: boolean }) {
  const potions = state.items.curePotion ?? 0;
  return (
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
          <span>アテナの全属性カット30%（1T）のみ対応</span>
        </div>
        <div id="summon-actions" className="summon-actions">
          {state.summons.length ? (
            state.summons.map(s => {
              const supported = s.summonId === ATHENA;
              const wait = supported ? athenaReady(s.id, state.turn, state.actionState?.athenaReadyOnTurn) - state.turn : 0;
              return (
                <button key={s.id} type="button" className="summon-button"
                  disabled={!supported || blocked || wait > 0 || state.party[0].hp <= 0}
                  title={supported ? "神盾アイギス・全属性カット30%（召喚ダメージと再生は未計算）" : "召喚効果は未対応です"}
                  onClick={() => attack(false, { kind: "summon", slot: s.id })}>
                  {s.id === "support" && "サポート・"}{s.name}
                  {s.level != null && " Lv" + s.level}
                  {s.transcendenceStage ? " " + stageLabel(s.transcendenceStage) : s.uncapLevel != null && " " + s.uncapLevel + "凸"}
                  {wait > 0 && "（あと" + wait + "T）"}
                </button>
              );
            })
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
  );
}
