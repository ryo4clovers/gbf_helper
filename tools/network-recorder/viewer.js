import { getAllApiCalls, getApiCallById, clearJsonHistory, getInbox, setInbox } from "./db.js";
import { URL_FILTER_PRESETS, collectUrlFilters, filterRecordsByUrl } from "./viewer-filters.js";
import {
  createRecorderState,
  findRecordedWeaponSkills,
  registerRecorderWebMcpTools,
  searchRecordedApiCalls,
  serializeRecordedApiCall,
} from "./viewer-webmcp.js";

const theadRow = document.getElementById("theadRow");
const tbody = document.getElementById("tbody");
const summary = document.getElementById("summary");
const filterInput = document.getElementById("urlFilter");
const presetContainer = document.getElementById("filterPresets");
const presetInputs = [];
const inboxStatus = document.getElementById("inboxStatus");
async function showInbox() {
  const directory = await getInbox();
  inboxStatus.textContent = directory ? `次回の記録先: ${directory.name}` : "未設定。記録開始前に専用の空フォルダーを選んでください。";
}
document.getElementById("chooseInbox").addEventListener("click", async () => {
  try {
    const directory = await window.showDirectoryPicker({ id: "gbf-inbox", mode: "readwrite", startIn: "downloads" });
    await setInbox(directory);
    await showInbox();
  } catch (error) {
    if (error.name !== "AbortError") inboxStatus.textContent = `フォルダーを設定できませんでした: ${error.message}`;
  }
});
showInbox().catch((error) => { inboxStatus.textContent = error.message; });
for (const group of new Set(URL_FILTER_PRESETS.map((preset) => preset.group))) {
  const fieldset = document.createElement("fieldset");
  const legend = document.createElement("legend");
  legend.textContent = group;
  fieldset.append(legend);
  for (const preset of URL_FILTER_PRESETS.filter((entry) => entry.group === group)) {
    const label = document.createElement("label");
    label.className = "preset";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = preset.value;
    const caption = document.createElement("span");
    caption.textContent = preset.label;
    const path = document.createElement("code");
    path.textContent = preset.value;
    caption.append(path);
    label.append(input, caption);
    fieldset.append(label);
    presetInputs.push(input);
  }
  presetContainer.append(fieldset);
}
let apiCalls = [];

function fmtTime(ts) {
  return new Date(ts).toLocaleString("ja-JP");
}

function baseNameFor(record) {
  try {
    const u = new URL(record.url);
    const last = u.pathname.split("/").filter(Boolean).pop() || "download";
    return last.replace(/\.[a-zA-Z0-9]+$/, "").replace(/[^a-zA-Z0-9_-]/g, "_") || "download";
  } catch {
    return "download";
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function exportRecord(record) {
  downloadBlob(new Blob([record.body], { type: "application/json" }), `${baseNameFor(record)}.json`);
}

async function copyRecord(record, statusEl) {
  try {
    await navigator.clipboard.writeText(record.body);
    statusEl.textContent = "コピーしました";
  } catch (e) {
    statusEl.textContent = "コピー失敗: " + e.message;
  }
  setTimeout(() => (statusEl.textContent = ""), 2500);
}

async function loadAll() {
  apiCalls = await getAllApiCalls();
  apiCalls.sort((a, b) => b.timestamp - a.timestamp);
  render();
}

function currentFilters() {
  return collectUrlFilters(filterInput.value, presetInputs.filter((input) => input.checked).map((input) => input.value));
}

function filteredList(list) {
  return filterRecordsByUrl(list, currentFilters());
}

function render() {
  const list = filteredList(apiCalls);
  summary.textContent = `JSON履歴: ${list.length} / ${apiCalls.length}件`;
  theadRow.innerHTML = "<th>時刻</th><th>status</th><th>type</th><th>mimeType</th><th class='url'>URL</th>";
  tbody.innerHTML = "";
  for (const record of list) {
    const row = document.createElement("tr");
    row.className = "row";
    for (const value of [fmtTime(record.timestamp), record.status, record.resourceType, record.mimeType, record.url]) {
      row.insertCell().textContent = value ?? "";
    }
    row.lastElementChild.className = "url";
    const detail = document.createElement("tr");
    detail.className = "detail";
    const detailCell = document.createElement("td");
    detailCell.colSpan = 5;
    detail.appendChild(detailCell);

    row.addEventListener("click", () => {
      const showing = detail.style.display === "table-row";
      detail.style.display = showing ? "none" : "table-row";
      if (!showing && !detailCell.dataset.filled) {
        detailCell.dataset.filled = "1";

        const actions = document.createElement("div");
        actions.className = "actions";

        const copyBtn = document.createElement("button");
        copyBtn.textContent = "コピー";
        const statusEl = document.createElement("span");
        statusEl.className = "action-status";
        copyBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          copyRecord(record, statusEl);
        });

        const exportBtn = document.createElement("button");
        exportBtn.textContent = "この項目をエクスポート";
        exportBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          exportRecord(record);
        });

        actions.appendChild(copyBtn);
        actions.appendChild(exportBtn);
        actions.appendChild(statusEl);
        detailCell.appendChild(actions);

        const pre = document.createElement("pre");
        pre.textContent = record.body;
        detailCell.appendChild(pre);
      }
    });

    tbody.appendChild(row);
    tbody.appendChild(detail);
  }
}

filterInput.addEventListener("input", render);
for (const input of presetInputs) input.addEventListener("change", render);
document.getElementById("reload").addEventListener("click", loadAll);

document.getElementById("export").addEventListener("click", async () => {
  const exportObj = {
    exportedAt: new Date().toISOString(),
    apiCalls,
    assets: [],
  };
  const blob = new Blob([JSON.stringify(exportObj)], { type: "application/json" });
  downloadBlob(blob, `gbf-network-recorder-export-${Date.now()}.json`);
});

document.getElementById("exportFiltered").addEventListener("click", () => {
  const exportObj = {
    exportedAt: new Date().toISOString(),
    apiCalls: filteredList(apiCalls),
    assets: [],
  };
  const blob = new Blob([JSON.stringify(exportObj)], { type: "application/json" });
  downloadBlob(blob, `gbf-network-recorder-filtered-export-${Date.now()}.json`);
});

document.getElementById("clear").addEventListener("click", async () => {
  if (!confirm("ビューアー内のJSON履歴を削除します。一時フォルダーのJSONは残ります。よろしいですか？")) return;
  await clearJsonHistory();
  await loadAll();
});

registerRecorderWebMcpTools({
  modelContext: document.modelContext,
  getRecorderState: async () => {
    return createRecorderState({
      apiCalls: await getAllApiCalls(),
      assets: [],
      filters: currentFilters(),
    });
  },
  searchApiCalls: async (input) => searchRecordedApiCalls(await getAllApiCalls(), input),
  getApiCall: async ({ recordId }) => serializeRecordedApiCall(await getApiCallById(recordId)),
  findWeaponSkills: async (input) => findRecordedWeaponSkills(await getAllApiCalls(), input),
  onRegistrationError: (error) => console.warn("WebMCP tool registration failed", error),
});

loadAll();
