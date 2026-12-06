import { downloadBlob } from "./download.js";
import { artifactThumbnail } from "./af-thumbnail.js";

const status = document.getElementById("status");
document.getElementById("openEditor").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const result = await chrome.runtime.sendMessage({ type: "OPEN_AF_EDITOR" });
    if (!result?.ok) throw Error(result?.error || "AFデータ一覧を開けませんでした。");
  } catch (error) { status.textContent = error.message; }
  finally { button.disabled = false; }
});
const items = document.getElementById("items");
const retry = document.getElementById("retry");
let port;
let observedTab;
let selection = 0;
let displayedPage;
const loadCandidates = document.getElementById("loadCandidates");

function showStatus(message, canRetry = false) {
  displayedPage = null;
  loadCandidates.hidden = true;
  items.replaceChildren();
  status.textContent = message;
  retry.hidden = !canRetry;
}

function showPage(page, candidates = {}) {
  const { current, last, items: artifacts, unfiltered } = page;
  displayedPage = page;
  loadCandidates.hidden = !artifacts.some(item => item.id);
  const cards = artifacts.map((artifact) => {
    const card = document.createElement("li");
    const name = document.createElement("strong");
    name.textContent = artifact.name;
    card.append(artifactThumbnail(artifact), name);
    const review = candidates[artifact.id];
    const details = [
      artifact.level && `Lv.${artifact.level}`,
      artifact.locked && "ロック",
      artifact.unnecessary && "不要",
      review && (review.candidate === "favorite" ? "お気に入り候補" : "不要候補"),
      review?.reason,
    ].filter(Boolean);
    for (const text of details) {
      const line = document.createElement("small");
      line.textContent = text;
      card.append(line);
    }
    return card;
  });
  items.replaceChildren(...cards);
  status.textContent = `${current}${last ? " / " + last : ""} ページ · ${cards.length}件`;
  if (!unfiltered) status.textContent += " · 個体DBの対象外（絞り込み中または判定不能）";
  retry.hidden = true;
}

const { id: windowId } = await chrome.windows.getCurrent();

async function followActiveTab() {
  const revision = ++selection;
  const [tab] = await chrome.tabs.query({ active: true, windowId });
  if (revision !== selection) return;
  const tabId = tab?.url?.startsWith("https://game.granbluefantasy.jp/") ? tab.id : null;
  if (tabId === observedTab && port) return;
  port?.disconnect();
  port = null;
  observedTab = tabId;
  if (tabId == null) {
    showStatus("このウィンドウでグラブルのタブを選択してください。");
    return;
  }
  showStatus("ゲームタブに接続しています…");
  const connection = chrome.runtime.connect({ name: "af-panel:" + tabId });
  port = connection;
  connection.onMessage.addListener((state) => {
    if (port !== connection) return;
    if (state.page) {
      showPage(state.page, state.candidates);
      if (state.inventoryError) status.textContent += " · " + state.inventoryError;
    }
    else showStatus(state.error || "ゲームでAF一覧を開くか、一覧のページを切り替えてください。", state.retry);
  });
  connection.onDisconnect.addListener(() => {
    const error = chrome.runtime.lastError;
    if (port !== connection) return;
    port = null;
    showStatus(error?.message || "ゲームタブとの接続が終了しました。", true);
  });
}

chrome.tabs.onActivated.addListener((info) => {
  if (info.windowId === windowId) void followActiveTab();
});
chrome.tabs.onUpdated.addListener((_id, change, tab) => {
  if (change.url && tab.active && tab.windowId === windowId) void followActiveTab();
});
retry.addEventListener("click", () => {
  port?.disconnect();
  port = null;
  void followActiveTab();
});
await followActiveTab();

async function requestDb(message) {
  const response = await chrome.runtime.sendMessage(message);
  if (!response?.ok) throw new Error(response?.error || "AF個体DBに接続できませんでした。");
  return response.result;
}

loadCandidates.addEventListener("click", async () => {
  const page = displayedPage;
  if (!page) return;
  try {
    const candidates = await requestDb({ type: "AF_CANDIDATES", ids: page.items.map(item => item.id) });
    if (displayedPage === page) showPage(page, candidates);
  } catch (error) {
    if (displayedPage === page) status.textContent = error.message;
  }
});

const exportButton = document.getElementById("exportInventory");
exportButton.addEventListener("click", async () => {
  const result = document.getElementById("exportStatus");
  exportButton.disabled = true;
  try {
    const artifacts = [];
    for (;;) {
      const rows = await requestDb({ type: "AF_EXPORT_PAGE", after: artifacts.at(-1)?.id });
      if (!rows.length) break;
      for (const row of rows) artifacts.push(row.artifact);
    }
    if (artifacts.length) {
      downloadBlob(new Blob([JSON.stringify(artifacts)], { type: "application/json" }), "gbf-af-inventory.json");
    }
    result.textContent = artifacts.length ? `${artifacts.length}件を書き出しました。` : "記録済みの個体はありません。";
  } catch (error) {
    result.textContent = "書き出せませんでした。" + error.message;
  } finally {
    exportButton.disabled = false;
  }
});
