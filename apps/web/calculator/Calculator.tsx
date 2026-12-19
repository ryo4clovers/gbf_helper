import { Button } from "@gbf/ui/components/ui/button";
import { useScreen, useFields } from "./screen";
import { CrestToggle } from "./Environment";
import { LocalMetrics } from "./LocalMetrics";
import * as React from "react";
import { ConfirmationDialog, ProfilePicker } from "./Profiles";
import { FormationPanel, EnvironmentPanel, BattleConditions } from "./Editors";
import { EditorDialogs } from "./Dialogs";
import { Predictions, Breakdown } from "./Results";

function Header() {
  const { actions, openingBattle } = useScreen();
  return (
    <header className="top-app-bar">
      <div className="brand-mark" aria-hidden="true"></div>
      <div>
        <p className="eyebrow">GBF Helper</p>
        <h1>GBF Damage Lab</h1>
      </div>
      <div className="header-actions">
        <button type="button" className="theme-picker" aria-label="表示テーマを切り替え"></button>
        <span className="privacy-chip">
          <span aria-hidden="true">●</span> 端末内で処理
        </span>
        <a className="tonal-button nav-button" href="/progress.html">
          計算機カタログ
        </a>
        <a className="tonal-button nav-button" href="/artifacts.html">
          AFデータ一覧
        </a>
        <Button
          id="open-battle"
          disabled={!actions || openingBattle}
          onClick={actions?.openBattle}
          variant="outline"
          type="button"
        >
          戦闘シミュレート
        </Button>
      </div>
    </header>
  );
}

function LocalResults() {
  const state = useScreen();
  const hp = useFields()("protagonist-hp-percent");
  return (
    <section className="surface result-group local-result-group">
      <div className="section-heading compact">
        <div>
          <span className="step">B</span>
          <h2>ローカル計算機結果表示</h2>
        </div>
      </div>
      <div className="hp-slider-control">
        <div className="hp-slider-heading">
          <label htmlFor="protagonist-hp-percent">主人公の現在HP</label>
          <output id="protagonist-hp-percent-value" htmlFor="protagonist-hp-percent">
            {hp.value}%
          </output>
        </div>
        <input
          id="protagonist-hp-percent"
          type="range"
          {...hp}
          onPointerUp={() => state.actions?.calculate()}
          onKeyUp={() => state.actions?.calculate()}
          min="1"
          max="100"
          step="1"
        />
        <div className="hp-slider-scale" aria-hidden="true">
          <span>1%</span>
          <span>100%</span>
        </div>
        <small>通常渾身・通常背水の計算に反映します</small>
      </div>
      <label className="critical-switch" htmlFor="weapon-critical-toggle">
        <span className="switch-copy">
          <strong>武器クリティカル</strong>
          <small id="critical-switch-note">{state.weaponNote}</small>
        </span>
        <input
          id="weapon-critical-toggle"
          type="checkbox"
          role="switch"
          disabled={!state.weaponEnabled}
          checked={state.weapon}
          onChange={(e) => state.actions?.toggle("weapon", e.target.checked)}
        />
        <span className="switch-track" aria-hidden="true">
          <span></span>
        </span>
      </label>
      <label className="critical-switch" htmlFor="limit-bonus-critical-toggle">
        <span className="switch-copy">
          <strong>主人公LBクリティカル</strong>
          <small id="limit-bonus-critical-switch-note">{state.lbNote}</small>
        </span>
        <input
          id="limit-bonus-critical-toggle"
          type="checkbox"
          role="switch"
          disabled={!state.lbEnabled}
          checked={state.lb}
          onChange={(e) => state.actions?.toggle("lb", e.target.checked)}
        />
        <span className="switch-track" aria-hidden="true">
          <span></span>
        </span>
      </label>
      <label className="critical-switch" htmlFor="include-extinction-crest-local">
        <span className="switch-copy">
          <strong>神滅の印章をローカル結果に含める</strong>
          <small>本家ダメージ予測には含めません。古戦場では適用外です。</small>
        </span>
        <CrestToggle />
        <span className="switch-track" aria-hidden="true">
          <span></span>
        </span>
      </label>
      <LocalMetrics />
    </section>
  );
}

export function Calculator() {
  const { actions, busy } = useScreen();
  return (
    <>
      <Header />
      <main className="workspace">
        <form
          id="calculator-form"
          onSubmit={(e) => {
            e.preventDefault();
            actions?.calculate();
          }}
          className="input-pane"
        >
          <FormationPanel />
          <EnvironmentPanel />
          <BattleConditions />
          <Button
            disabled={!actions || busy}
            className={busy ? "calculate-button loading" : "calculate-button"}
            type="submit"
          >
            <span aria-hidden="true">✦</span> ダメージを計算
          </Button>
        </form>
        <aside className="result-pane" aria-live="polite">
          <Predictions />
          <LocalResults />
          <Breakdown />
        </aside>
      </main>
      <ConfirmationDialog />
      <ProfilePicker kind="setting" />
      <ProfilePicker kind="profile" />
      <EditorDialogs />
      <footer>計算結果は検証中です。ダメージ上限など一部の処理は未実装です。</footer>
    </>
  );
}
