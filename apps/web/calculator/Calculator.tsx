import { Comparison, type Snapshot } from "./Comparison";
import { ChartColumn, X } from "lucide-react";
import { PageNavigation } from "../shared/PageNavigation";
import { Button } from "@gbf/ui/components/ui/button";
import { useScreen, useFields } from "./screen";
import { CrestToggle } from "./Environment";
import { LocalMetrics, PrimaryMetrics } from "./LocalMetrics";
import * as React from "react";
import { ConfirmationDialog, ProfilePicker } from "./Profiles";
import { FormationPanel, EnvironmentPanel, BattleConditions } from "./Editors";
import { EditorDialogs } from "./Dialogs";
import { Predictions, Breakdown } from "./Results";

function Header() {
  const { actions, openingBattle } = useScreen();
  return (
    <header className="top-app-bar">
      <PageNavigation current="/" openBattle={openingBattle ? undefined : actions?.openBattle} />
      <button type="button" className="theme-picker" aria-label="表示テーマを切り替え"></button>
    </header>
  );
}

function CalculationOptions() {
  const state = useScreen();
  const hp = useFields()("protagonist-hp-percent");
  return (
    <section className="surface result-group local-result-group">
      <div className="section-heading compact">
        <div>
          <h2>ダメージ計算の設定</h2>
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
    </section>
  );
}

function ResultPanel({ drawer }: { drawer: React.RefObject<HTMLDialogElement | null> }) {
  const { error, message } = useScreen();
  const [baseline, setBaseline] = React.useState<Snapshot>();
  const [compact, setCompact] = React.useState(false);
  React.useEffect(() => {
    const query = window.matchMedia?.("(max-width: 900px)");
    if (!query) return;
    const update = () => setCompact(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  const results = (
    <aside className="result-pane" aria-label="計算結果" aria-live="polite" tabIndex={0}>
      <Predictions />
      <PrimaryMetrics baseline={baseline} />
      <Comparison baseline={baseline} setBaseline={setBaseline} />
      {error && <p className="error-text" role="alert">{message}</p>}
      <div onInvalid={() => {
        if (drawer.current && !drawer.current.open) drawer.current.showModal();
      }}>
        <BattleConditions />
      </div>
      <CalculationOptions />
      <LocalMetrics />
      <Breakdown />
      <footer>ダメージはこの端末の計算機サーバーで計算します。計算結果は検証中です。ダメージ上限など一部の処理は未実装です。</footer>
    </aside>
  );
  if (!compact) return results;
  return (
    <>
      <button
        className="result-tab"
        type="button"
        aria-haspopup="dialog"
        aria-controls="result-drawer"
        onClick={() => drawer.current?.showModal()}
      >
        <ChartColumn size={18} />計算結果
      </button>
      <dialog
        id="result-drawer"
        ref={drawer}
        aria-label="計算結果"
        onClick={(event) => {
          if (event.target === event.currentTarget && event.clientX < event.currentTarget.getBoundingClientRect().left)
            event.currentTarget.close();
        }}
      >
        <div className="drawer-heading">
          計算結果
          <button type="button" aria-label="計算結果を閉じる" onClick={() => drawer.current?.close()}>
            <X size={20} />
          </button>
        </div>
        {results}
      </dialog>
    </>
  );
}

export function Calculator() {
  const { actions, busy } = useScreen();
  const drawer = React.useRef<HTMLDialogElement>(null);
  return (
    <>
      <Header />
      <main className="workspace">
        <form
          id="calculator-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (drawer.current && !drawer.current.open) drawer.current.showModal();
            actions?.calculate();
          }}
          className="input-pane" aria-label="編成と計算条件" tabIndex={0}
        >
          <FormationPanel />
          <EnvironmentPanel />
          <Button
            disabled={!actions || busy}
            className={busy ? "calculate-button loading" : "calculate-button"}
            type="submit"
          >
            <span aria-hidden="true">✦</span> ダメージを計算
          </Button>
        </form>
        <ResultPanel drawer={drawer} />
      </main>
      <ConfirmationDialog />
      <ProfilePicker kind="setting" />
      <ProfilePicker kind="profile" />
      <EditorDialogs />
    </>
  );
}
