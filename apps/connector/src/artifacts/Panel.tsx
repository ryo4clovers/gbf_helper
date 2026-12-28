import type { Payload } from "@gbf/ui/payload";
import { useState, useEffect, useRef } from "react";
import { Button, send } from "../shared/ui";
import { Circle, ExternalLink, PlugZap, RefreshCw, Square } from "lucide-react";
import { managementLabels } from "@gbf/ui/af-thumbnail.js";
import { Thumbnail } from "@gbf/ui/Thumbnail";

const gameAfUrl = "https://game.granbluefantasy.jp/#list/-1/1/0/4";

function scanText(scan: Payload | null | undefined) {
  if (!scan) return "";
  const details = scan.next
    ? ` · 未取得の先頭は ${scan.next} ページ`
    : scan.total
      ? " · 全ページ取得済み"
      : "";
  return `${scan.active ? "スキャン中" : "停止中"} · 保存済み ${scan.pages} / ${scan.total ?? "?"} ページ · AF ${scan.items}件${details}`;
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
        setView({ message: "「本家AFページ」を開くか、グラブルのタブを選択してください。" });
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
export function ArtifactPanel() {
  const { view, setView, port, reconnect } = usePanel();
  const { page, candidates, message, scan, connected, retry } = view;
  const [opening, setOpening] = useState(false);
  async function openPage(target: "game" | "editor") {
    setOpening(true);
    try {
      if (target === "game") await chrome.tabs.create({ url: gameAfUrl });
      else await send({ type: "OPEN_AF_EDITOR" });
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
      const { result } = await send({ type: "AF_CANDIDATES", ids: page.items.map((item: Payload) => item.id) });
      update(pageState(page, result));
    } catch (e) {
      update({ message: (e instanceof Error ? e.message : String(e)) });
    }
  }
  return (
    <main className="af-panel" aria-label="AF管理">
      <div className="section-row">
        <Button variant="outline" id="scanToggle" type="button" data-scanning={!!scan?.active}
          title={scan?.active ? "スキャンを停止" : "絞り込みなしで開いたページを保存します"}
          disabled={!connected}
          onClick={() => port.current?.postMessage({ type: "SET_AF_SCAN", active: !scan?.active })}>
          {scan?.active ? <><Square aria-hidden fill="currentColor" />スキャン停止</> : <><Circle aria-hidden />スキャン開始</>}
        </Button>
      </div>
      <div className="af-tools">
        <Button variant="outline" id="openGameList" type="button" title="本家AFページを別タブで開く"
          disabled={opening} onClick={() => openPage("game")}>
          <ExternalLink aria-hidden />本家AFページ
        </Button>
        <Button variant="outline" id="openEditor" type="button" title="AFデータ一覧を別タブで開く"
          disabled={opening} onClick={() => openPage("editor")}>
          <ExternalLink aria-hidden />AFデータ一覧
        </Button>
      </div>
      <progress id="scanMeter" aria-label="保存済みページの割合" hidden={!scan?.total}
        max={scan?.total || 1} value={scan?.pages || 0} />
      <div id="scanProgress" role="status">{scanText(scan)}</div>
      <section className="inventory" aria-labelledby="pageTitle">
        <div className="section-row">
          <h2 id="pageTitle">表示中のAF</h2>
          {retry ? (
            <Button variant="outline" id="retry" type="button" onClick={() => reconnect((n) => n + 1)}>
              <PlugZap aria-hidden />再接続
            </Button>
          ) : page?.items.some((item: Payload) => item.id) && (
            <Button variant="ghost" size="icon-sm" id="loadCandidates" type="button"
              aria-label="候補を更新" title="候補を更新" onClick={loadCandidates}>
              <RefreshCw aria-hidden />
            </Button>
          )}
        </div>
        <p id="status" role="status">{message}</p>
        <ol id="items" aria-label="このページのアーティファクト">
          {page?.items.map((item: Payload, i: number) => (
            <Card key={item.id || i} artifact={item} review={candidates?.[item.id]} />
          ))}
        </ol>
      </section>
    </main>
  );
}
