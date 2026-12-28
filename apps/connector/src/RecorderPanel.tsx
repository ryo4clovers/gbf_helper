import { useEffect, useState } from "react";
import { Circle, ExternalLink, Square } from "lucide-react";
import { Button, send } from "./shared/ui";
import { INBOX_ENABLED } from "./storage/inbox.js";
import { RecordList } from "./viewer/RecordList";

export function RecorderPanel() {
  const [status, setStatus] = useState<{ recordingTabId?: number; counts: { apiCalls: number } } | null>(null);
  const [inbox, setInbox] = useState(false);
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  const [error, fail] = useState("");
  const recording = status?.recordingTabId != null;

  useEffect(() => {
    if (pending) return;
    let disposed = false;
    let timer: number | undefined;
    async function refresh() {
      try {
        const info = await send({ type: "GET_STATUS" });
        const saving = INBOX_ENABLED && (info.recordingTabId != null
          ? !!info.savingToInbox
          : (await chrome.storage.local.get("saveToInbox")).saveToInbox === true);
        if (disposed) return;
        setInbox(saving);
        setStatus(info);
        if (info.saveError) fail(info.saveError);
        if (info.recordingTabId != null) timer = window.setTimeout(refresh, 3000);
      } catch (e) {
        if (!disposed) fail(e instanceof Error ? e.message : String(e));
      }
    }
    void refresh();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [pending, revision]);

  useEffect(() => {
    const reload = () => setRevision((n) => n + 1);
    window.addEventListener("focus", reload);
    return () => window.removeEventListener("focus", reload);
  }, []);

  async function changeInbox(e: React.ChangeEvent<HTMLInputElement>) {
    const value = e.target.checked;
    setPending(true);
    try {
      await chrome.storage.local.set({ saveToInbox: value });
      setInbox(value);
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(false);
    }
  }
  async function toggle() {
    setPending(true);
    fail("");
    try {
      const info = await send({ type: "GET_STATUS" });
      if (info.recordingTabId !== status?.recordingTabId) return;
      if (recording) await send({ type: "STOP_RECORDING" });
      else {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.url?.startsWith("https://game.granbluefantasy.jp/"))
          throw Error("グラブルのタブ(game.granbluefantasy.jp)をアクティブにしてから開始してください。");
        await send({ type: "START_RECORDING", tabId: tab.id, saveToInbox: inbox });
      }
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(false);
      setRevision((n) => n + 1);
    }
  }
  return (
    <main className="recorder" aria-label="レコーダー">
      <div>
        <div className="section-row">
          <Button variant="outline" id="toggle" onClick={toggle} disabled={!status || pending}
            data-recording={recording}
            title={recording ? "パネルを閉じても記録は続きます。" : "グラブルのタブを選択してから記録を開始してください。"}>
            {recording ? <Square aria-hidden fill="currentColor" /> : <Circle aria-hidden />}
            {recording ? "記録停止" : "記録開始"}
          </Button>
          <Button variant="ghost" size="icon-sm" id="openViewer"
            aria-label="記録一覧を別タブで開く" title="記録一覧を別タブで開く"
            onClick={() => chrome.tabs.create({ url: chrome.runtime.getURL("viewer.html") })}>
            <ExternalLink aria-hidden />
          </Button>
        </div>
        {INBOX_ENABLED && (
          <label className="inbox-option">
            <input
              type="checkbox"
              id="saveToInbox"
              disabled={!status || recording || pending}
              checked={inbox}
              onChange={changeInbox}
            />
            お任せ収集
          </label>
        )}
      </div>
      <div id="error" role="alert">
        {error}
      </div>
      {(status || error) && (
        <RecordList panel recordCount={status?.counts.apiCalls} onClear={() => setRevision((n) => n + 1)} />
      )}
    </main>
  );
}
