import type { Payload } from "@gbf/ui/payload";
import { useState, useEffect, useRef } from "react";
import { Button, send, mount } from "../shared/ui";
import { downloadBlob } from "@gbf/ui/download";
import { managementLabels } from "@gbf/ui/af-thumbnail.js";
import { Thumbnail } from "@gbf/ui/Thumbnail";
function scanText(scan: Payload | null | undefined, connected: boolean | undefined) {
  if (!scan) return connected ? "ONにすると、絞り込みなしで開いたページを保存します。" : "";
  const details = scan.next
    ? ` · 未取得の先頭は ${scan.next} ページ`
    : scan.total
      ? " · 全ページ取得済み"
      : "";
  return `保存済み ${scan.pages} / ${scan.total ?? "?"} ページ · AF ${scan.items}件${details}`;
}
function Card({ artifact, review }: {artifact:Payload;review?:Payload}) {
  const details = [
    artifact.level && `Lv.${artifact.level}`,
    artifact.locked && "ゲーム内お気に入り",
    artifact.unnecessary && "ゲーム内不要品",
    review && "管理内の" + managementLabels[review.candidate as keyof typeof managementLabels],
    review?.reason,
  ].filter(Boolean);

  return (
    <li>
      <Thumbnail item={artifact} candidate={review?.candidate} />
      <strong>{artifact.name}</strong>
      {details.map((text, i) => (
        <small key={i}>{text}</small>
      ))}
    </li>
  );
}
function pageState(page: Payload, candidates: Payload, warning?: string) {
  const { current, last, items, unfiltered } = page;
  return {
    page,
    candidates,
    retry: false,
    message:
      current +
      (last ? " / " + last : "") +
      " ページ · " +
      items.length +
      "件" +
      (unfiltered ? "" : " · 個体DBの対象外（絞り込み中または判定不能）") +
      (warning ? " · " + warning : ""),
  };
}
function usePanel() {
  const port = useRef<chrome.runtime.Port | null>(null);
  const [view, setView] = useState<{message:string;retry?:boolean;page?:Payload|null;candidates?:Payload;scan?:Payload;connected?:boolean}>({ message: "ゲームタブを確認しています…" });
  const [attempt, reconnect] = useState(0);
  useEffect(() => {
    let revision = 0,
      disposed = false,
      windowId: number | undefined,
      tabId: number | null | undefined;
    function disconnect() {
      const old = port.current;
      port.current = null;
      old?.disconnect();
    }
    function failed(e: Error) {
      if (!disposed) {
        disconnect();
        setView({ message: e.message, retry: true });
      }
    }
    async function follow() {
      const token = ++revision;
      const [tab] = await chrome.tabs.query({ active: true, windowId });
      if (disposed || token !== revision) return;
      const id = tab?.url?.startsWith("https://game.granbluefantasy.jp/") ? tab.id : null;
      if (id === tabId && port.current) return;
      disconnect();
      tabId = id;
      if (id == null) {
        setView({ message: "このウィンドウでグラブルのタブを選択してください。" });
        return;
      }
      setView({ message: "ゲームタブに接続しています…" });
      const connection = chrome.runtime.connect({ name: "af-panel:" + id });
      port.current = connection;
      connection.onMessage.addListener((state) => {
        if (port.current !== connection) return;
        setView((prev) => {
          const next = { ...prev };
          if ("scan" in state) {
            next.scan = state.scan;
            next.connected = true;
          }
          if (state.page) Object.assign(next, pageState(state.page, state.candidates, state.inventoryError));
          else if (state.error || state.waiting) {
            next.page = null;
            next.retry = state.retry;
            next.message = state.error || "ゲームでAF一覧を開くか、一覧のページを切り替えてください。";
          }
          if (state.scanError) next.message = "ページの保存に失敗しました。" + state.scanError;
          return next;
        });
      });
      connection.onDisconnect.addListener(() => {
        const error = chrome.runtime.lastError;
        if (port.current !== connection) return;
        port.current = null;
        setView({ message: error?.message || "ゲームタブとの接続が終了しました。", retry: true });
      });
    }
    function activated(info: {windowId:number}) {
      if (info.windowId === windowId) follow().catch(failed);
    }
    function updated(id:number, change:{status?:string;url?:string}, tab:chrome.tabs.Tab) {
      if (change.url && tab.active) activated(tab);
    }
    chrome.windows
      .getCurrent()
      .then((info) => {
        if (disposed) return;
        windowId = info.id;
        chrome.tabs.onActivated.addListener(activated);
        chrome.tabs.onUpdated.addListener(updated);
        return follow();
      })
      .catch(failed);
    return () => {
      disposed = true;
      disconnect();
      chrome.tabs.onActivated.removeListener(activated);
      chrome.tabs.onUpdated.removeListener(updated);
    };
  }, [attempt]);
  return { view, setView, port, reconnect };
}
async function requestDb(message: Payload) {
  return (await send(message)).result;
}
function Panel() {
  const { view, setView, port, reconnect } = usePanel();
  const { page, candidates, message, scan, connected, retry } = view;
  const [opening, setOpening] = useState(false),
    [exporting, setExporting] = useState(false),
    [exportStatus, setExportStatus] = useState("");
  async function openEditor() {
    setOpening(true);
    try {
      await send({ type: "OPEN_AF_EDITOR" });
    } catch (e) {
      setView((prev) => ({ ...prev, message: (e instanceof Error ? e.message : String(e)) }));
    } finally {
      setOpening(false);
    }
  }
  async function loadCandidates() {
    if (!page) return;
    const update = (data:Payload) => setView((prev) => (prev.page === page ? { ...prev, ...data } : prev));
    try {
      const data = await requestDb({ type: "AF_CANDIDATES", ids: page.items.map((item: Payload) => item.id) });
      update(pageState(page, data));
    } catch (e) {
      update({ message: (e instanceof Error ? e.message : String(e)) });
    }
  }
  async function exportAll() {
    setExporting(true);
    try {
      const artifacts = [];
      for (;;) {
        const rows = await requestDb({ type: "AF_EXPORT_PAGE", after: artifacts.at(-1)?.id });
        if (!rows.length) break;
        for (const row of rows) artifacts.push(row.artifact);
      }
      if (artifacts.length) {
        downloadBlob(
          new Blob([JSON.stringify(artifacts)], { type: "application/json" }),
          "gbf-af-inventory.json",
        );
      }
      setExportStatus(
        artifacts.length ? `${artifacts.length}件を書き出しました。` : "記録済みの個体はありません。",
      );
    } catch (error) {
      setExportStatus("書き出せませんでした。" + (error instanceof Error ? error.message : String(error)));
    } finally {
      setExporting(false);
    }
  }
  return (
    <main>
      <Button id="openEditor" disabled={opening} onClick={openEditor} type="button">
        AFデータ一覧を開く
      </Button>
      <section className="scan-card card" aria-labelledby="scanTitle">
        <div className="section-row">
          <h2 id="scanTitle">手動スキャン</h2>
          <Button
            variant="outline"
            id="scanToggle"
            type="button"
            aria-pressed={!!scan?.active}
            disabled={!connected}
            onClick={() => port.current?.postMessage({ type: "SET_AF_SCAN", active: !scan?.active })}
          >
            AFスキャン {scan?.active ? "ON" : "OFF"}
          </Button>
        </div>
        <progress
          id="scanMeter"
          aria-label="保存済みページの割合"
          hidden={!scan?.total}
          max={scan?.total || 1}
          value={scan?.pages || 0}
        ></progress>
        <div id="scanProgress" role="status">
          {scanText(scan, connected)}
        </div>
      </section>
      <section className="inventory card" aria-labelledby="pageTitle">
        <div className="section-row">
          <h2 id="pageTitle">表示中のAF</h2>
          <Button
            variant="ghost"

            id="loadCandidates"
            type="button"
            hidden={!page?.items.some((item: Payload) => item.id)}
            onClick={loadCandidates}
          >
            候補を再読み込み
          </Button>
        </div>
        <p id="status" role="status">
          {message}
        </p>
        <Button
          variant="outline"
          id="retry"
          type="button"
          hidden={!retry}
          onClick={() => reconnect((n) => n + 1)}
        >
          再接続
        </Button>
        <ol id="items" aria-label="このページのアーティファクト">
          {page?.items.map((item: Payload, i: number) => (
            <Card key={item.id || i} artifact={item} review={candidates?.[item.id]} />
          ))}
        </ol>
      </section>
      <div className="inventory-actions">
        <Button variant="outline" id="exportInventory" disabled={exporting} onClick={exportAll} type="button">
          観測済みのAFをJSONで保存
        </Button>
      </div>
      <p id="exportStatus" role="status">
        {exportStatus}
      </p>
    </main>
  );
}
mount(<Panel />);
