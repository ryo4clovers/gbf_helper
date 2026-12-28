import { useState, useEffect } from "react";
import { Calculator, ExternalLink, FileJson, Gem, Info, Power, PowerOff } from "lucide-react";
import { panelKey, type PanelView } from "../shared/panel";
import { Button, mount, send } from "../shared/ui";

const defaultHelp = "GBF Helperの各機能にアクセスできます。";
const calculatorActions = [
  { action: "start", type: "START_CALCULATOR", icon: Power, label: "起動", help: "アプリを起動します。\n起動後、「開く」を押してください。" },
  { action: "open", type: "OPEN_CALCULATOR", icon: ExternalLink, label: "開く", help: "別タブでアプリを開きます。" },
  { action: "stop", type: "STOP_CALCULATOR", icon: PowerOff, label: "終了", help: "アプリを終了します。" },
] as const;
type CalculatorAction = typeof calculatorActions[number];

function helpFor(target: EventTarget | null) {
  return target instanceof HTMLElement ? target.closest<HTMLElement>("[data-help]")?.dataset.help : undefined;
}

function Popup() {
  const [recording, setRecording] = useState(false);
  const [error, fail] = useState("");
  const [operation, setOperation] = useState<CalculatorAction["action"] | null>(null),
    [notice, setNotice] = useState(""),
    [windowId, setWindowId] = useState<number | undefined>();
  const [help, setHelp] = useState(defaultHelp);
  useEffect(() => {
    send({ type: "GET_STATUS" }).then((info) => {
      setRecording(info.recordingTabId != null);
      if (info.saveError) fail(info.saveError);
    }).catch((e) => fail(e.message));
    chrome.windows.getCurrent()
      .then(({ id }) => setWindowId(id))
      .catch((e) => fail("サイドパネルの起動先を確認できませんでした。" + e.message));
  }, []);
  async function calculator({ action, type }: CalculatorAction) {
    if (action === "stop" && !window.confirm(
      "計算機のサーバーを終了しますか？\nAFデータ一覧も停止します。保存中の処理がないことを確認してください。タブは閉じません。",
    )) return;
    setOperation(action);
    setNotice("");
    fail("");
    try {
      const result = await send({ type });
      if (action === "start") setNotice("計算機は起動中です。「開く」で表示できます。");
      if (action === "stop") setNotice(result.stopped ? "計算機を終了しました。" : "計算機は起動していません。");
    } catch (e) {
      fail((e instanceof Error ? e.message : String(e)));
    } finally {
      setOperation(null);
    }
  }
  async function openPanel(view: PanelView) {
    try {
      if (windowId == null) return;
      // Keep open() in the click handler so it retains the user gesture.
      await Promise.all([
        chrome.storage.session.set({ [panelKey(windowId)]: view }),
        chrome.sidePanel.open({ windowId }),
      ]);
      window.close();
    } catch (e) {
      fail("サイドパネルを開けませんでした。" + (e instanceof Error ? e.message : String(e)));
    }
  }
  return (
    <main>
      <p className="tool-help" role="status">
        <Info size={17} aria-hidden />
        <span>{help}</span>
      </p>
      <div className="tool-list"
        onMouseOver={(e) => setHelp(helpFor(e.target) ?? defaultHelp)}
        onMouseLeave={() => setHelp(defaultHelp)}
        onFocus={(e) => setHelp(helpFor(e.target) ?? defaultHelp)}
        onBlur={() => setHelp(defaultHelp)}
      >
        <section className="card" aria-labelledby="calculatorTitle" data-help="ダメージ計算や戦闘シミュレーションができます。">
          <h2 id="calculatorTitle"><Calculator aria-hidden />計算機</h2>
          <div className="tool-actions">
            {calculatorActions.map((item) => (
              <Button key={item.action} id={item.action + "Calculator"}
                variant="outline" aria-label={"計算機を" + item.label} data-help={item.help}
                disabled={operation !== null} onClick={() => calculator(item)}>
                <item.icon aria-hidden />{item.label}
              </Button>
            ))}
          </div>
          <div className="tool-notice" role="status">
            {operation ? { start: "起動しています…", open: "開いています…", stop: "終了しています…" }[operation] : notice}
          </div>
        </section>
        <section className="card section-row" aria-labelledby="afTitle" data-help="現在所持しているAFを記録します。">
          <h2 id="afTitle"><Gem aria-hidden />AF管理</h2>
          <Button variant="outline" id="openAfPanel" aria-label="AF管理を開く" onClick={() => openPanel("af")} disabled={windowId == null}>
            <ExternalLink aria-hidden />開く
          </Button>
        </section>
        <section className="card section-row" aria-labelledby="recorderTitle" data-help="開発用機能です。AIに渡すデータを収集できます。">
          <h2 id="recorderTitle"><FileJson aria-hidden />レコーダー</h2>
          {recording && <span className="recording-label">記録中</span>}
          <Button variant="outline" id="openRecorder" aria-label="レコーダーを開く" disabled={windowId == null}
            onClick={() => openPanel("recorder")}>
            <ExternalLink aria-hidden />開く
          </Button>
        </section>
      </div>
      <div id="error" role="alert">{error}</div>
    </main>
  );
}
mount(<Popup />);
