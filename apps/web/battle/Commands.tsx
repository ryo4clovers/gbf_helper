import { stageLabel } from "@gbf/calculator/summon/supportSummonLevels.js";
import type { BattleState } from "@gbf/battle/battleState.js";
import { shorted } from "@gbf/battle/statBuffs.js";
import { attack, consumeItem } from "./session.js";
import { PartyTargetButton } from "./Party.js";
import { ATHENA, THE_SUN, TRIPLE_ZERO, summonReady, sunPositions, tripleZeroMain } from "@gbf/battle/summonCalls.js";
import { FlaskConical, HeartPulse, Sparkles, Gem } from "lucide-react";

const summonSlots = ["deck:main:1", "deck:grid:2", "deck:grid:3", "deck:grid:4", "deck:grid:5", "support"];

export function Summons({ state, blocked, jobId }: { state: BattleState; blocked: boolean; jobId?: string }) {
  const gaugeLocked = jobId === "130501" || shorted(state.actionState,0,state.turn);
  const zeroEffect = gaugeLocked ? "主人公に奥義再発動1回（奥義ゲージ上昇不可）" : "主人公が即時奥義発動可能・奥義再発動1回";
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
          const sun = s.summonId === THE_SUN && id !== "support" ? sunPositions(s.uncapLevel, s.level) : 0;
          const zero = tripleZeroMain(s.summonId, id, s.uncapLevel, s.level);
          const used = zero && !!state.actionState?.athenaReadyOnTurn?.[id];
          const lost = zero && !!state.actionState?.tripleZeroLost;
          const supported = s.summonId === ATHENA || sun > 0 || zero;
          const wait = supported ? summonReady(s.id, state.turn, state.actionState?.athenaReadyOnTurn,
            sun, state.party[0].elementCode === "1") - state.turn : 0;
          return (
            <button key={s.id} type="button" className="summon-button"
              disabled={!supported || blocked || used || lost || wait > 0 || state.party[0].hp <= 0}
              title={lost ? "主人公の戦闘不能で羽を喪失" : used ? "初回召喚済み。変化後の召喚は未対応です" : zero ? zeroEffect
                : sun ? sun + "番目までの火属性キャラに再攻撃（1T・召喚ダメージ未計算）"
                : supported ? "神盾アイギス・全属性カット30%（召喚ダメージと再生は未計算）" : "召喚効果は未対応です"}
              onClick={() => attack(false, { kind: "summon", slot: s.id })}>
              {s.summonId && <img src={`/images/summon/${s.summonId}.jpg`} alt="" onError={e => { e.currentTarget.hidden = true; }} />}
              <span><small>{position}</small>{s.name}
              {s.level != null && " Lv" + s.level}
              {s.transcendenceStage ? " " + stageLabel(s.transcendenceStage) : s.uncapLevel != null && " " + s.uncapLevel + "凸"}
              {lost ? "（羽なし）" : used ? "（初回召喚済み）" : wait > 0 && "（あと" + wait + "T）"}</span>
            </button>
          );
        })}
      </div>
      <p className="section-note">アテナの30%カットとザ・サンの再攻撃に対応。召喚ダメージは未計算です。
        {state.summons.some(s => s.summonId === TRIPLE_ZERO) && `トリプルゼロは4凸メインの加護・羽12枚と初回召喚に対応。${zeroEffect}。サブの羽は未計算です。`}
        {state.summons.some(s => s.summonId === THE_SUN) && "ザ・サンは対象の火属性前衛に付与します。再攻撃のダメージ計算は火属性の主人公のみです。"}</p>
    </section>
  );
}

export function Recovery({ state, blocked }: { state: BattleState; blocked: boolean }) {
  const bout = state.actionState?.weaponCasts?.bout;
  blocked ||= !!bout;
  const potions = state.items.curePotion ?? 0;
  const doctor = state.doctorMasterLevel !== undefined && state.party[0].hp > 0;
  const alchemist = state.alchemist && state.party[0].hp > 0;
  const boost = doctor && (state.doctorMasterLevel ?? 0) >= 20 ? "・奥義ゲージUP（基本30%）" : "";
  const cure = alchemist ? "主人公60%・他の味方50%回復" : "味方1人を選んで" + (doctor ? 60 : 50) + "%回復" + boost;

  return (
    <section className="recovery-section">
      <div className="section-heading compact">
        <div><HeartPulse aria-hidden /><h2>回復</h2><small>{bout ? "取組中は使用不可" : "回復量は暫定"}</small></div>
      </div>
      <div className="item-actions">
        <PartyTargetButton
          data-item="cure"
          disabled={blocked || !potions}
          party={state.party}
          healing
          actionName="キュアポーション"
          description={cure}
          onTarget={slot => consumeItem("cure", slot)}
          className="item-button cure"
        >
          <span><FlaskConical aria-hidden /></span>
          <strong>キュアポーション</strong>
          <small>
            {potions
              ? "残り" + potions + "個・" + cure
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
          <small>味方全体を{doctor || alchemist ? 42 : 35}%回復{boost}</small>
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
