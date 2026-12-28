import type { Payload } from "@gbf/ui/payload";
import { EnemyThumbnail } from "../shared/EnemyThumbnail";
import { elementMeta, percent } from "./Party.js";
import { numberFormat } from "./simulation.js";
import { modeNames, modePercent, type ModeBar } from "@gbf/battle/enemyMode.js";
import { prepareEnemyCt, type EnemyCt } from "@gbf/battle/enemyCt.js";

function ModeGauge({ bar, release }: { bar: ModeBar; release?: number }) {
  const value = modePercent(bar);
  return <div className="enemy-mode" data-mode={bar.mode}>
    <strong>{modeNames[bar.mode]}</strong>
    {bar.mode === 3 ? <span>あと{bar.remainingSeconds}秒{release && `（${release}T目の攻撃後に解除予定）`}</span> : <>
      <div className="hp-bar" role="progressbar" aria-label="敵モードゲージ" aria-valuenow={value}>
        <span style={{ width: value + "%" }} />
      </div>
      <span>{value}%</span>
    </>}
  </div>;
}

function Effects({ items }: { items: Payload[] }) {
  return items.length ? (
    items.map((e, i) => (
      <span key={i} className="effect-chip">
        {e.name ?? String(e)}{e.remaining ? " あと" + e.remaining : ""}
      </span>
    ))
  ) : (
    <span className="effect-chip empty">なし</span>
  );
}
export function Enemy({ enemy, modeSetting, ct = prepareEnemyCt(enemy.name), release }: {
  enemy: Payload; modeSetting: string; ct?: EnemyCt; release?: number;
}) {
  const hp = percent(enemy.hp, enemy.maxHp),
    element = elementMeta[enemy.elementCode] ?? { name: "不明", color: "#777" };
  return (
    <article className="enemy-card">
      <div id="enemy-emblem" aria-hidden="true">
        <EnemyThumbnail name={enemy.name} elementCode={enemy.elementCode}
          fallback={<span className="enemy-emblem">◆</span>} />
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
        <div className="hp-bar enemy-hp-bar" role="progressbar" aria-valuenow={Math.round(hp)} aria-label="敵HP">
          <span id="enemy-hp-fill" style={{ width: hp + "%" }}></span>
        </div>
        <div className="hp-numbers">
          <strong id="enemy-hp">{numberFormat.format(enemy.hp)}</strong>
          <span>/</span>
          <span id="enemy-max-hp">{numberFormat.format(enemy.maxHp)}</span>
          {ct && ct.max > 0 && <strong id="enemy-ct-value">CT {ct.current}/{ct.max}</strong>}
        </div>
        {enemy.hasModeGauge !== false && (modeSetting === "auto" && enemy.modeBar
          ? <ModeGauge bar={enemy.modeBar} release={release} />
          : <div className="enemy-mode">{modeSetting === "1" ? "オーバードライブ" : modeSetting === "break" ? "ブレイク" : "通常"}（固定）</div>)}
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
