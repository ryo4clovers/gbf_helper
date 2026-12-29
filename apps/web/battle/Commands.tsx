import { stageLabel } from "@gbf/calculator/summon/supportSummonLevels.js";
import type { BattleState } from "@gbf/battle/battleState.js";
import { attack, consumeItem } from "./session.js";
import { PartyTargetButton } from "./Party.js";
import { ATHENA, athenaReady } from "@gbf/battle/athena.js";
import { FlaskConical, HeartPulse, Sparkles, Gem } from "lucide-react";

const summonSlots = ["deck:main:1", "deck:grid:2", "deck:grid:3", "deck:grid:4", "deck:grid:5", "support"];

export function Summons({ state, blocked }: { state: BattleState; blocked: boolean }) {
  return (
    <section className="summon-section">
      <div className="section-heading compact">
        <div><Gem aria-hidden /><h2>召喚石</h2></div>
      </div>
      <div id="summon-actions" className="summon-actions">
        {summonSlots.map((id, index) => {
          const s = state.summons.find(summon => summon.id === id);
          const position = index === 0 ? "メイン" : id === "support" ? "サポート" : (index + 1) + "枠目";
          if (!s) return <span className="summon-empty" key={id}>{position}・空き</span>;
          const supported = s.summonId === ATHENA;
          const wait = supported ? athenaReady(s.id, state.turn, state.actionState?.athenaReadyOnTurn) - state.turn : 0;
          return (
            <button key={s.id} type="button" className="summon-button"
              disabled={!supported || blocked || wait > 0 || state.party[0].hp <= 0}
              title={supported ? "神盾アイギス・全属性カット30%（召喚ダメージと再生は未計算）" : "召喚効果は未対応です"}
              onClick={() => attack(false, { kind: "summon", slot: s.id })}>
              {s.summonId && <img src={`/images/summon/${s.summonId}.jpg`} alt="" onError={e => { e.currentTarget.hidden = true; }} />}
              <span><small>{position}</small>{s.name}
              {s.level != null && " Lv" + s.level}
              {s.transcendenceStage ? " " + stageLabel(s.transcendenceStage) : s.uncapLevel != null && " " + s.uncapLevel + "凸"}
              {wait > 0 && "（あと" + wait + "T）"}</span>
            </button>
          );
        })}
      </div>
      <p className="section-note">アテナの全属性カット30%（1T）のみ対応</p>
    </section>
  );
}

export function Recovery({ state, blocked }: { state: BattleState; blocked: boolean }) {
  const potions = state.items.curePotion ?? 0;
  return (
    <section className="recovery-section">
      <div className="section-heading compact">
        <div><HeartPulse aria-hidden /><h2>回復</h2><small>回復量は暫定</small></div>
      </div>
      <div className="item-actions">
        <PartyTargetButton
          data-item="cure"
          disabled={blocked || !potions}
          party={state.party}
          healing
          actionName="キュアポーション"
          description="味方1人のHPを最大HPの50%回復します。"
          onTarget={slot => consumeItem("cure", slot)}
          className="item-button cure"
        >
          <span><FlaskConical aria-hidden /></span>
          <strong>キュアポーション</strong>
          <small>
            {potions
              ? "残り" + potions + "個・味方1人を選んで50%回復"
              : "所持していません（ポーションメーカーで追加）"}
          </small>
        </PartyTargetButton>
        <button
          data-item="all"
          disabled={blocked}
          onClick={() => consumeItem("all")}
          className="item-button all"
          type="button"
        >
          <span><HeartPulse aria-hidden /></span>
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
          <span><Sparkles aria-hidden /></span>
          <strong>エリクシール</strong>
          <small>全回復・奥義ゲージ100%</small>
        </button>
      </div>
    </section>
  );
}
