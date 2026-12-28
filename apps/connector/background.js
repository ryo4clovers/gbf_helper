// GBF Helper Connector — background service worker.
//
// IMPORTANT (design intent): this extension only ever *reads* network traffic
// that Chrome already received as a result of the human's own manual play in
// the tab (via the Chrome DevTools Protocol's Network domain — the same
// mechanism the built-in DevTools Network panel uses). It never sends its own
// HTTP requests to game.granbluefantasy.jp. Attaching the debugger shows a
// visible "is debugging this browser" banner in Chrome by design; that's
// expected and confirms nothing is happening silently.

import { putApiCall, getCounts, clearJsonHistory, getInbox } from "./src/storage/db.js";
import { INBOX_ENABLED, jsonResponsePath, jsonBody, writeInboxFile } from "./src/storage/inbox.js";
import { afRequest } from "./src/artifacts/storage.js";
import { AfScan } from "./src/artifacts/scan.js";
import { isAfListPath, readAfPage, readOwnedArtifacts } from "./src/artifacts/page.js";

// One debugger connection per game tab, shared by its panel and the optional recorder.
const sessions = new Map();
let recordingTabId = null;
let saveError = "";
let receiveSequence = 0;
let controls = Promise.resolve();

function validCalculatorPort(port) {
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

function changeSession(operation) {
  const result = controls.then(operation);
  controls = result.catch(() => {});
  return result;
}

async function getSession(tabId) {
  if (sessions.has(tabId)) return sessions.get(tabId);
  const tab = await chrome.tabs.get(tabId);
  if (!tab.url?.startsWith("https://game.granbluefantasy.jp/")) throw new Error("グラブルのタブを選択してください。");
  await chrome.debugger.attach({ tabId }, "1.3");
  const session = { pending: new Map(), panels: new Set(), recorder: null, afSequence: 0, afState: { waiting: true } };
  sessions.set(tabId, session);
  try {
    await chrome.debugger.sendCommand({ tabId }, "Network.enable");
    if (sessions.get(tabId) !== session) throw new Error("タブとの接続が終了しました。");
    return session;
  } catch (error) {
    await releaseIfUnused(tabId);
    throw error;
  }
}

async function releaseIfUnused(tabId) {
  const session = sessions.get(tabId);
  if (!session || session.recorder || session.panels.size || session.scan?.active) return;
  sessions.delete(tabId);
  await chrome.debugger.detach({ tabId }).catch(() => {});
}

function publishAf(session, sequence, state) {
  if (sequence !== session.afSequence) return;
  session.afState = state;
  notifyPanels(session, state);
}

function notifyPanels(session, state) {
  for (const port of session.panels) {
    try { port.postMessage(state); } catch { /* onDisconnect releases the panel. */ }
  }
}

chrome.debugger.onEvent.addListener(({ tabId }, method, params) => {
  const session = sessions.get(tabId);
  if (!session) return;
  const { requestId } = params;
  if (method === "Network.responseReceived") {
    session.pending.delete(requestId);
    const { response, type } = params;
    const jsonPath = jsonResponsePath(response, type);
    const readingAf = session.panels.size > 0 || session.scan?.active;
    const path = jsonPath ?? (readingAf ? jsonResponsePath(response, type, true) : null);
    if (path === null) return;
    const af = isAfListPath(path);
    const recorder = jsonPath === null ? null : session.recorder;
    if (!af && !recorder) return;
    const sequence = ++receiveSequence;
    if (af) {
      session.afSequence = sequence;
      session.latestObservation = null;
    }
    session.pending.set(requestId, {
      af, sequence, scan: session.scan, recorder,
      metadata: { url: "https://game.granbluefantasy.jp" + path, status: response.status,
        mimeType: response.mimeType, resourceType: type, timestamp: Date.now() },
    });
  } else if (method === "Network.loadingFinished") {
    const info = session.pending.get(requestId);
    if (!info) return;
    session.pending.delete(requestId);
    const record = info.recorder && info.recorder === session.recorder;
    if (info.af || record) void handleBody(tabId, session, requestId, info, record);
  } else if (method === "Network.loadingFailed" || method === "Network.requestWillBeSent") {
    const info = session.pending.get(requestId);
    if (info?.af && method === "Network.loadingFailed") {
      publishAf(session, info.sequence, { error: "AF一覧を受信できませんでした。" });
    }
    session.pending.delete(requestId);
  }
});

async function handleBody(tabId, session, requestId, { af, sequence, scan, recorder, metadata }, shouldRecord) {
  const result = await chrome.debugger.sendCommand({ tabId }, "Network.getResponseBody", { requestId }).catch(() => null);
  const body = result ? jsonBody(result) : null;
  await Promise.all([
    af && observeAfPage(session, body, metadata, sequence, scan),
    shouldRecord && body !== null && recordResponse(recorder, metadata, body, sequence),
  ]);
}

async function observeAfPage(session, body, metadata, sequence, receivedScan) {
  let page;
  try {
    if (!body || metadata.status < 200 || metadata.status >= 300) throw new Error("AF一覧を読み取れませんでした。");
    page = readAfPage(body);
  } catch (error) {
    publishAf(session, sequence, { error: error.message });
    return;
  }
  publishAf(session, sequence, { page });
  try {
    const artifacts = readOwnedArtifacts(body);
    page.items.forEach((item, index) => { item.id = artifacts[index].id; });
    const observation = { page, sequence, rows: artifacts.map(artifact => ({ artifact, observedAt: metadata.timestamp, sequence })) };
    const latest = sequence === session.afSequence;
    if (latest) session.latestObservation = observation;
    const scan = session.scan;
    const saved = scan?.active && (latest || receivedScan === scan) && page.unfiltered
      ? await saveScanPage(session, scan, observation) : null;
    const candidates = saved ?? await afRequest({ action: "reviews", ids: artifacts.map(artifact => artifact.id) });
    publishAf(session, sequence, { page, candidates });
  } catch (error) {
    const inventoryError = "AF個体DBと連携できませんでした。" + error.message;
    publishAf(session, sequence, { page, inventoryError });
  }
}

async function saveScanPage(session, scan, observation) {
  try {
    return await scan.save(observation, afRequest);
  } finally {
    if (scan === session.scan) notifyPanels(session, { scan: scan.progress() });
  }
}

async function recordResponse(recorder, metadata, body, sequence) {
  const record = { ...metadata, bodyEncoding: "text", body };
  const [disk, db] = await Promise.allSettled([
    recorder.directory && writeInboxFile(recorder.directory, record, sequence), putApiCall(record),
  ]);
  if (disk.status === "rejected" || db.status === "rejected") {
    saveError = [
      disk.status === "rejected" && "一時フォルダーへの保存に失敗しました。空き容量とフォルダーのアクセス許可を確認してください。",
      db.status === "rejected" && "ビューアーへの保存に失敗しました。",
    ].filter(Boolean).join(" ");
    await chrome.storage.session.set({ saveError });
  }
}

chrome.debugger.onDetach.addListener(({ tabId }) => {
  const session = sessions.get(tabId);
  if (session?.scan) session.scan.active = false;
  if (recordingTabId === tabId) recordingTabId = null;
  sessions.delete(tabId);
  for (const port of session?.panels ?? []) port.disconnect();
});

chrome.runtime.onConnect.addListener((port) => {
  const match = /^af-panel:(\d+)$/.exec(port.name);
  if (!match || port.sender?.url !== chrome.runtime.getURL("af-panel.html")) return;
  const tabId = Number(match[1]);
  let closed = false;
  port.onDisconnect.addListener(() => {
    closed = true;
    void changeSession(async () => {
      sessions.get(tabId)?.panels.delete(port);
      await releaseIfUnused(tabId);
    });
  });
  void changeSession(async () => {
    if (closed) return;
    try {
      const session = await getSession(tabId);
      if (closed) return await releaseIfUnused(tabId);
      session.panels.add(port);
      port.postMessage({ ...session.afState, scan: session.scan?.progress() ?? null });
      port.onMessage.addListener(message => {
        if (message.type !== "SET_AF_SCAN" || typeof message.active !== "boolean") return;
        if (message.active === Boolean(session.scan?.active)) return;
        if (message.active) session.scan = new AfScan();
        else session.scan.active = false;
        const scan = session.scan;
        notifyPanels(session, { scan: scan.progress() });
        const observation = session.latestObservation;
        if (scan.active && observation?.page.unfiltered) {
          void saveScanPage(session, scan, observation).catch(error => {
            if (session.scan === scan) notifyPanels(session, { scanError: error.message });
          });
        }
      });
      const { page, candidates } = session.afState;
      if (page && candidates) {
        const sequence = session.afSequence;
        const ids = page.items.map(item => item.id);
        void afRequest({ action: "reviews", ids }).then(
          current => publishAf(session, sequence, { page, candidates: current }),
          error => publishAf(session, sequence, { page, inventoryError: error.message }),
        );
      }
    } catch (error) {
      if (!closed) port.postMessage({ error: "ゲームタブに接続できませんでした。" + error.message, retry: true });
    }
  });
});

async function startRecording(tabId, saveToInbox) {
  const directory = saveToInbox ? await getInbox() : null;
  if (saveToInbox && (!directory || await directory.queryPermission({ mode: "readwrite" }) !== "granted")) {
    throw new Error("「保存先設定・記録一覧」で一時フォルダーを選択し、書き込みを許可してください。");
  }
  await chrome.storage.session.remove("saveError");
  const session = await getSession(tabId);
  if (recordingTabId != null && recordingTabId !== tabId) await stopRecording();
  recordingTabId = tabId;
  session.recorder = { directory };
  saveError = "";
}

async function stopRecording() {
  const tabId = recordingTabId;
  recordingTabId = null;
  const session = sessions.get(tabId);
  if (!session) return;
  session.recorder = null;
  await releaseIfUnused(tabId);
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    switch (msg.type) {
      case "AF_CANDIDATES": {
        try {
          if (sender.url !== chrome.runtime.getURL("af-panel.html")) throw Error("AF管理から操作してください。");
          const result = await afRequest({ action: "reviews", ids: msg.ids });
          sendResponse({ ok: true, result });
        } catch (error) { sendResponse({ ok: false, error: error.message }); }
        break;
      }
      case "STOP_CALCULATOR": {
        try {
          const result = await chrome.runtime.sendNativeMessage("jp.gbfhelper.calculator", { action: "stop" });
          if (!result?.ok || typeof result.stopped !== "boolean") throw new Error(result?.error || "ランチャーの応答が無効です。");
          sendResponse({ ok: true, stopped: result.stopped });
        } catch (error) {
          sendResponse({ ok: false, error: "計算機を終了できませんでした。\n" + error.message +
            "\n旧版のランチャーを使用中の場合は launcher/register.ps1 で再登録してください。" });
        }
        break;
      }
      case "OPEN_CALCULATOR": {
        try {
          const { calculatorPort } = await chrome.storage.local.get("calculatorPort");
          const port = validCalculatorPort(calculatorPort) ? calculatorPort : 4174;
          await chrome.tabs.create({ url: `http://127.0.0.1:${port}/` });
          sendResponse({ ok: true });
        } catch (error) {
          sendResponse({ ok: false, error: "計算機のタブを開けませんでした。\n" + error.message });
        }
        break;
      }
      case "OPEN_AF_EDITOR":
      case "START_CALCULATOR": {
        const editor = msg.type === "OPEN_AF_EDITOR";
        try {
          const action = editor ? "openAfEditor" : "open";
          const result = await chrome.runtime.sendNativeMessage("jp.gbfhelper.calculator", { action });
          if (!result?.ok) throw new Error(result?.error || "ランチャーの応答が無効です。");
          if (!validCalculatorPort(result.port)) {
            throw new Error("ランチャーから返されたポート番号が無効です。");
          }
          await chrome.storage.local.set({ calculatorPort: result.port });
          if (editor) {
            await chrome.tabs.create({ url: `http://127.0.0.1:${result.port}/artifacts.html` });
          }
          sendResponse({ ok: true });
        } catch (error) {
          const target = editor ? "AFデータ一覧を開けませんでした。" : "計算機を起動できませんでした。";
          const hint = editor ? "AF管理対応版のGBF HelperとConnectorを用意し、Connectorの launcher/register.ps1 で再登録してください。開発版は -Checkout で作業先を指定します。" : "旧版のランチャーを使用中の場合は launcher/register.ps1 で再登録してください。";
          sendResponse({ ok: false, error: `${target}\n${error.message}\n${hint}\n拡張ID: ${chrome.runtime.id}` });
        }
        break;
      }
      case "START_RECORDING": {
        try {
          await changeSession(() => startRecording(msg.tabId, INBOX_ENABLED && msg.saveToInbox === true));
          sendResponse({ ok: true });
        } catch (e) {
          sendResponse({ ok: false, error: String(e.message || e) });
        }
        break;
      }
      case "STOP_RECORDING": {
        await changeSession(stopRecording);
        sendResponse({ ok: true });
        break;
      }
      case "GET_STATUS": {
        const counts = await getCounts();
        const session = await chrome.storage.session.get("saveError");
        sendResponse({ ok: true, recordingTabId, savingToInbox: Boolean(sessions.get(recordingTabId)?.recorder?.directory), counts, saveError: saveError || session.saveError });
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
