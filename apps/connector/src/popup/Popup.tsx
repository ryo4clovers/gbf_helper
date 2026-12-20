import { useState, useEffect } from "react";
import { Button, mount, send } from "../shared/ui";
function Popup() {
  const [status, setStatus] = useState<{recordingTabId?:number;counts:{apiCalls:number}} | null>(null),
    [inbox, setInbox] = useState(false),
    [error, fail] = useState("");
  const [pending, setPending] = useState(false),
    [operation, setOperation] = useState<"open" | "stop" | null>(null),
    [notice, setNotice] = useState(""),
    [windowId, setWindowId] = useState<number | undefined>();
  const recording = status?.recordingTabId != null;
  async function refresh() {
    const info = await send({ type: "GET_STATUS" });
    setInbox(
      info.recordingTabId != null
        ? !!info.savingToInbox
        : (await chrome.storage.local.get("saveToInbox")).saveToInbox === true,
    );
    setStatus(info);
    if (info.saveError) fail(info.saveError);
  }
  useEffect(() => {
    refresh().catch((e) => fail(e.message));
    chrome.windows
      .getCurrent()
      .then(({ id }) => setWindowId(id))
      .catch((e) => fail("AF管理の起動先を確認できませんでした。" + e.message));
  }, []);
  async function changeInbox(e: React.ChangeEvent<HTMLInputElement>) {
    const value = e.target.checked;
    setPending(true);
    try {
      await chrome.storage.local.set({ saveToInbox: value });
      setInbox(value);
    } catch (e) {
      fail((e instanceof Error ? e.message : String(e)));
    } finally {
      setPending(false);
    }
  }
  async function toggle() {
    setPending(true);
    fail("");
    try {
      const info = await send({ type: "GET_STATUS" });
      if (info.recordingTabId != null) await send({ type: "STOP_RECORDING" });
      else {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.url?.startsWith("https://game.granbluefantasy.jp/"))
          throw Error("グラブルのタブ(game.granbluefantasy.jp)をアクティブにしてから開始してください。");
        await send({ type: "START_RECORDING", tabId: tab.id, saveToInbox: inbox });
      }
      await refresh();
    } catch (e) {
      fail((e instanceof Error ? e.message : String(e)));
    } finally {
      setPending(false);
    }
  }
  async function calculator(action: "open" | "stop") {
    if (action === "stop" && !window.confirm(
      "計算機のサーバーを終了しますか？\nAFデータ一覧も停止します。保存中の処理がないことを確認してください。タブは閉じません。",
    )) return;
    setOperation(action);
    setNotice("");
    fail("");
    try {
      const result = await send({ type: action === "open" ? "OPEN_CALCULATOR" : "STOP_CALCULATOR" });
      if (action === "stop") setNotice(result.stopped ? "計算機を終了しました。" : "計算機は起動していません。");
    } catch (e) {
      fail((e instanceof Error ? e.message : String(e)));
    } finally {
      setOperation(null);
    }
  }
  async function openPanel() {
    try {
      if (windowId == null) return;
      await chrome.sidePanel.open({ windowId });
      window.close();
    } catch (e) {
      fail("AF管理を開けませんでした。" + (e instanceof Error ? e.message : String(e)));
    }
  }
  return (
    <main>
      <div className="tool-actions">
        <Button variant="outline" id="openAfPanel" onClick={openPanel} disabled={windowId == null}>
          AF管理
        </Button>
        <Button variant="outline" id="openCalculator" disabled={operation !== null} onClick={() => calculator("open")}>
          {operation === "open" ? "計算機を起動中…" : "計算機を開く"}
        </Button>
        <Button variant="outline" id="stopCalculator" disabled={operation !== null} onClick={() => calculator("stop")}>
          {operation === "stop" ? "計算機を終了中…" : "計算機を終了"}
        </Button>
      </div>
      {notice && <div role="status">{notice}</div>}
      <section className="card recorder" aria-labelledby="recorderTitle">
        <div className="section-row">
          <h2 id="recorderTitle">レコーダー</h2>
          <span id="status" className={recording ? "on" : "off"} role="status">
            {recording ? "記録中…" : "未記録"}
          </span>
        </div>
        <div id="counts">JSON履歴: {status?.counts.apiCalls ?? 0}件</div>
        <label className="inbox-option">
          <input
            type="checkbox"
            id="saveToInbox"
            aria-describedby="note"
            disabled={!status || recording || pending}
            checked={inbox}
            onChange={changeInbox}
          />{" "}
          お任せ収集
        </label>
        <p id="note">
          通常はブラウザー内に記録します。お任せ収集では、選択したフォルダーにもJSONを保存します。
        </p>
        <Button id="toggle" onClick={toggle} disabled={!status || pending}>
          {recording ? "記録停止" : "記録開始"}
        </Button>
        <Button
          variant="ghost"

          id="openViewer"
          onClick={() => chrome.tabs.create({ url: chrome.runtime.getURL("viewer.html") })}
        >
          保存先設定・記録一覧
        </Button>
      </section>
      <div id="error" role="alert">
        {error}
      </div>
    </main>
  );
}
mount(<Popup />);
