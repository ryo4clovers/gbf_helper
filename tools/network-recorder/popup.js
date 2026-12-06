const statusEl = document.getElementById("status");
const countsEl = document.getElementById("counts");
const saveToInbox = document.getElementById("saveToInbox");
const toggleBtn = document.getElementById("toggle");
const openViewerBtn = document.getElementById("openViewer");
const errorEl = document.getElementById("error");

function sendMessage(msg) {
  return new Promise((resolve) => chrome.runtime.sendMessage(msg, resolve));
}

async function refresh() {
  const res = await sendMessage({ type: "GET_STATUS" });
  if (!res || !res.ok) return;
  const recording = res.recordingTabId != null;
  statusEl.textContent = recording ? "記録中…" : "未記録";
  statusEl.className = recording ? "on" : "off";
  toggleBtn.textContent = recording ? "記録停止" : "記録開始";
  saveToInbox.disabled = recording;
  saveToInbox.checked = recording ? res.savingToInbox : (await chrome.storage.local.get("saveToInbox")).saveToInbox === true;
  countsEl.textContent = `JSON履歴: ${res.counts.apiCalls}件`;
  if (res.saveError) errorEl.textContent = res.saveError;
}

saveToInbox.addEventListener("change", () => chrome.storage.local.set({ saveToInbox: saveToInbox.checked }));

toggleBtn.addEventListener("click", async () => {
  errorEl.textContent = "";
  const res = await sendMessage({ type: "GET_STATUS" });
  if (res.recordingTabId != null) {
    await sendMessage({ type: "STOP_RECORDING" });
    await refresh();
    return;
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/^https:\/\/game\.granbluefantasy\.jp\//.test(tab.url || "")) {
    errorEl.textContent = "グラブルのタブ(game.granbluefantasy.jp)をアクティブにしてから開始してください。";
    return;
  }
  const startRes = await sendMessage({ type: "START_RECORDING", tabId: tab.id, saveToInbox: saveToInbox.checked });
  if (!startRes.ok) {
    errorEl.textContent = "記録開始に失敗しました: " + startRes.error;
  }
  await refresh();
});

openViewerBtn.addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("viewer.html") });
});

const calculatorBtn = document.getElementById("openCalculator");
calculatorBtn.addEventListener("click", async () => {
  calculatorBtn.disabled = true;
  calculatorBtn.textContent = "計算機を起動中…";
  errorEl.textContent = "";
  try {
    const result = await chrome.runtime.sendMessage({ type: "OPEN_CALCULATOR" });
    if (!result.ok) errorEl.textContent = result.error;
  } catch (error) {
    errorEl.textContent = String(error.message || error);
  } finally {
    calculatorBtn.disabled = false;
    calculatorBtn.textContent = "計算機を開く";
  }
});

// Resolve the window before the click so open() runs inside the user gesture.
const afPanelBtn = document.getElementById("openAfPanel");
chrome.windows.getCurrent().then(({ id }) => {
  afPanelBtn.addEventListener("click", async () => {
    try {
      await chrome.sidePanel.open({ windowId: id });
      window.close();
    } catch (error) {
      errorEl.textContent = "AF管理を開けませんでした。" + error.message;
    }
  });
  afPanelBtn.disabled = false;
}).catch((error) => {
  errorEl.textContent = "AF管理の起動先を確認できませんでした。" + error.message;
});

refresh();
