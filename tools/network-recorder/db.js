import { jsonBody } from "./inbox.js";

const DB_NAME = "gbf_network_recorder";
const DB_VERSION = 4;
const API_CALLS_STORE = "apiCalls";
const FORMAT_INDEX = "historyFormat";

let dbPromise = null;

export function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("settings")) db.createObjectStore("settings");
      if (!db.objectStoreNames.contains(API_CALLS_STORE)) {
        const store = db.createObjectStore(API_CALLS_STORE, { keyPath: "id", autoIncrement: true });
        store.createIndex("url", "url", { unique: false });
        store.createIndex("timestamp", "timestamp", { unique: false });
      }
      const store = req.transaction.objectStore(API_CALLS_STORE);
      if (store.indexNames.contains(FORMAT_INDEX)) return;
      store.createIndex(FORMAT_INDEX, FORMAT_INDEX);
      // Mark only valid legacy JSON. Leave old assets and non-JSON rows in place.
      const scan = store.openCursor();
      scan.onsuccess = () => {
        const cursor = scan.result;
        if (!cursor) return;
        const record = cursor.value;
        const body = jsonBody({ body: record.body, base64Encoded: record.bodyEncoding === "base64" });
        if (body !== null) cursor.update({ ...record, body, bodyEncoding: "text", historyFormat: "json" });
        cursor.continue();
      };
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export async function getLegacyOwnedRows() {
  const db = await openDb();
  if (!db.objectStoreNames.contains("ownedArtifacts")) return [];
  return new Promise((resolve, reject) => {
    const req = db.transaction("ownedArtifacts").objectStore("ownedArtifacts").getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// The capture path validates and decodes the response with jsonBody before calling this.
export async function putApiCall(record) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(API_CALLS_STORE, "readwrite");
    tx.objectStore(API_CALLS_STORE).put({ ...record, historyFormat: "json" });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function setInbox(directory) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("settings", "readwrite");
    tx.objectStore("settings").put(directory, "inbox");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
}

export async function getInbox() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction("settings").objectStore("settings").get("inbox");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function publicRecord({ historyFormat, ...record }) { return record; }

export async function getAllApiCalls() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(API_CALLS_STORE).objectStore(API_CALLS_STORE).index(FORMAT_INDEX).getAll("json");
    req.onsuccess = () => resolve(req.result.map(publicRecord));
    req.onerror = () => reject(req.error);
  });
}

export async function getApiCallById(id) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(API_CALLS_STORE, "readonly");
    const req = tx.objectStore(API_CALLS_STORE).get(id);
    req.onsuccess = () => resolve(req.result?.historyFormat === "json" ? publicRecord(req.result) : undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function getCounts() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(API_CALLS_STORE).objectStore(API_CALLS_STORE).index(FORMAT_INDEX).count("json");
    req.onsuccess = () => resolve({ apiCalls: req.result, assets: 0 });
    req.onerror = () => reject(req.error);
  });
}

export async function clearJsonHistory() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(API_CALLS_STORE, "readwrite");
    const store = tx.objectStore(API_CALLS_STORE);
    const req = store.index(FORMAT_INDEX).openKeyCursor("json");
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return;
      store.delete(cursor.primaryKey);
      cursor.continue();
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
