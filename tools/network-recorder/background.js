// GBF Network Recorder — background service worker.
//
// IMPORTANT (design intent): this extension only ever *reads* network traffic
// that Chrome already received as a result of the human's own manual play in
// the tab (via the Chrome DevTools Protocol's Network domain — the same
// mechanism the built-in DevTools Network panel uses). It never sends its own
// HTTP requests to game.granbluefantasy.jp. Attaching the debugger shows a
// visible "is debugging this browser" banner in Chrome by design; that's
// expected and confirms nothing is happening silently.

import { putApiCall, getCounts, clearJsonHistory, getInbox } from "./db.js";
import { jsonResponsePath, jsonBody, writeInboxFile } from "./inbox.js";

// tabId -> Map(requestId -> {url, status, mimeType, resourceType, method})
const pending = new Map();
// tabId currently being recorded, or null.
let recordingTabId = null;
let recordingInbox = null;
let saveError = "";
let receiveSequence = 0;

function tabPending(tabId) {
  if (!pending.has(tabId)) pending.set(tabId, new Map());
  return pending.get(tabId);
}

chrome.debugger.onEvent.addListener((source, method, params) => {
  const tabId = source.tabId;
  if (tabId == null || tabId !== recordingTabId) return;

  if (method === "Network.responseReceived") {
    const { requestId, response, type } = params;
    // A redirect may reuse the same requestId.
    tabPending(tabId).delete(requestId);
    const path = jsonResponsePath(response, type);
    if (path === null) return;
    tabPending(tabId).set(requestId, {
      url: "https://game.granbluefantasy.jp" + path,
      status: response.status,
      mimeType: response.mimeType,
      resourceType: type,
      timestamp: Date.now(),
      sequence: ++receiveSequence,
    });
  } else if (method === "Network.loadingFailed" || method === "Network.requestWillBeSent") {
    tabPending(tabId).delete(params.requestId);
  } else if (method === "Network.loadingFinished") {
    const { requestId } = params;
    const info = tabPending(tabId).get(requestId);
    if (!info) return;
    tabPending(tabId).delete(requestId);

    const directory = recordingInbox;
    chrome.debugger.sendCommand({ tabId }, "Network.getResponseBody", { requestId }, async (result) => {
      if (chrome.runtime.lastError || !result) return; // body may be gone (e.g. cached/opaque); skip silently
      const body = jsonBody(result);
      if (body === null) return;
      const { sequence, ...metadata } = info;
      const record = { ...metadata, bodyEncoding: "text", body };
      const [disk, db] = await Promise.allSettled([directory && writeInboxFile(directory, record, sequence), putApiCall(record)]);
      if (disk.status === "rejected" || db.status === "rejected") {
        saveError = [
          disk.status === "rejected" && "一時フォルダーへの保存に失敗しました。空き容量とフォルダーのアクセス許可を確認してください。",
          db.status === "rejected" && "ビューアーへの保存に失敗しました。",
        ].filter(Boolean).join(" ");
        await chrome.storage.session.set({ saveError });
      }
    });
  }
});

chrome.debugger.onDetach.addListener((source, reason) => {
  if (source.tabId === recordingTabId) {
    recordingTabId = null;
    recordingInbox = null;
    pending.delete(source.tabId);
  }
});

async function startRecording(tabId, saveToInbox) {
  const directory = saveToInbox ? await getInbox() : null;
  if (saveToInbox && (!directory || await directory.queryPermission({ mode: "readwrite" }) !== "granted")) {
    throw new Error("「保存先設定・記録一覧」で一時フォルダーを選択し、書き込みを許可してください。");
  }
  if (recordingTabId != null) {
    await stopRecording();
  }
  await new Promise((resolve, reject) => {
    chrome.debugger.attach({ tabId }, "1.3", () => {
      if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
      resolve();
    });
  });
  recordingTabId = tabId;
  recordingInbox = directory;
  pending.set(tabId, new Map());
  try {
    await chrome.storage.session.remove("saveError");
    saveError = "";
    await chrome.debugger.sendCommand({ tabId }, "Network.enable", {});
  } catch (error) {
    await stopRecording();
    throw error;
  }
}

function stopRecording() {
  return new Promise((resolve) => {
    if (recordingTabId == null) return resolve();
    const tabId = recordingTabId;
    recordingTabId = null;
    recordingInbox = null;
    pending.delete(tabId);
    chrome.debugger.detach({ tabId }, () => resolve());
  });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    switch (msg.type) {
      case "OPEN_CALCULATOR": {
        try {
          const result = await chrome.runtime.sendNativeMessage("jp.gbfhelper.calculator", { action: "open" });
          if (!result.ok) throw new Error(result.error);
          if (!Number.isInteger(result.port) || result.port < 1 || result.port > 65535) {
            throw new Error("ランチャーから返されたポート番号が無効です。");
          }
          await chrome.tabs.create({ url: `http://127.0.0.1:${result.port}/` });
          sendResponse({ ok: true });
        } catch (error) {
          sendResponse({ ok: false, error: `計算機を開けませんでした。\n${error.message}\n初回または拡張の移動後は README のランチャー登録手順を確認してください。\n拡張ID: ${chrome.runtime.id}` });
        }
        break;
      }
      case "START_RECORDING": {
        try {
          await startRecording(msg.tabId, msg.saveToInbox === true);
          sendResponse({ ok: true });
        } catch (e) {
          sendResponse({ ok: false, error: String(e.message || e) });
        }
        break;
      }
      case "STOP_RECORDING": {
        await stopRecording();
        sendResponse({ ok: true });
        break;
      }
      case "GET_STATUS": {
        const counts = await getCounts();
        const session = await chrome.storage.session.get("saveError");
        sendResponse({ ok: true, recordingTabId, savingToInbox: Boolean(recordingInbox), counts, saveError: saveError || session.saveError });
        break;
      }
      case "CLEAR_ALL": {
        await clearJsonHistory();
        sendResponse({ ok: true });
        break;
      }
      default:
        sendResponse({ ok: false, error: "unknown message type" });
    }
  })();
  return true; // keep the message channel open for the async sendResponse
});
