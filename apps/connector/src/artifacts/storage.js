import { getLegacyOwnedRows } from "../storage/db.js";

const pending = new Map();
let port, idleTimer, requestId = 0;

function native(request) {
  clearTimeout(idleTimer);
  if (!port) {
    const connection = chrome.runtime.connectNative("jp.gbfhelper.artifacts");
    port = connection;
    connection.onMessage.addListener(({ id, result, error }) => {
      const call = pending.get(id);
      if (!call) return;
      pending.delete(id);
      if (error) call.reject(new Error(error));
      else call.resolve(result);
      if (!pending.size) idleTimer = setTimeout(() => {
        port = null;
        connection.disconnect();
      }, 30000);
    });
    connection.onDisconnect.addListener(() => {
      const reason = chrome.runtime.lastError?.message || "切断されました。";
      if (port !== connection) return;
      port = null;
      for (const call of pending.values()) call.reject(new Error("AFランチャーの登録と配布版の更新を確認してください。" + reason));
      pending.clear();
    });
  }
  const id = ++requestId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    try { port.postMessage({ ...request, requestId: id }); }
    catch (error) { pending.delete(id); reject(error); }
  });
}

let migration;
async function importLegacy() {
  if ((await chrome.storage.local.get("afSqliteImported")).afSqliteImported) return;
  const rows = await getLegacyOwnedRows();
  for (let offset = 0; offset < rows.length; offset += 25) {
    await native({ action: "observe", rows: rows.slice(offset, offset + 25) });
  }
  // Only mark after every SQLite transaction commits. Keep the old store as backup.
  await chrome.storage.local.set({ afSqliteImported: true });
}

export async function afRequest(request) {
  if (request.action !== "reviews") {
    migration ??= importLegacy().catch(error => { migration = null; throw error; });
    await migration;
  }
  return native(request);
}
