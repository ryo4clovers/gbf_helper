import assert from "node:assert/strict";
import test from "node:test";
import { inboxPath, jsonResponsePath, jsonBody, writeInboxFile } from "../src/storage/inbox.js";

const origin = "https://game.granbluefantasy.jp";
const response = { url: origin + "/party/deck/123?token=private", mimeType: "application/json" };

test("a legacy saveToInbox request starts browser-only recording without looking up a directory", async t => {
  let receive, network;
  const ignored = { addListener() {} };
  const calls = [];
  globalThis.chrome = {
    runtime: { onConnect: ignored, onMessage: { addListener(fn) { receive = fn; } } },
    storage: { session: { remove: async () => {} } },
    tabs: { get: async () => ({ url: origin + "/" }) },
    debugger: {
      onEvent: { addListener(fn) { network = fn; } }, onDetach: ignored,
      attach: async () => calls.push("attach"),
      sendCommand: async (_, method) => calls.push(method),
      detach: async () => calls.push("detach"),
    },
  };
  t.after(() => { delete globalThis.chrome; });
  await import("../background.js");
  const send = message => new Promise(resolve => receive(message, {}, resolve));
  assert.deepEqual(await send({ type: "START_RECORDING", tabId: 3, saveToInbox: true }), { ok: true });
  for (const mimeType of ["text/html", "text/plain", "application/octet-stream", ""]) {
    const params = { requestId: "1", type: "XHR", response: { ...response, mimeType } };
    network({ tabId: 3 }, "Network.responseReceived", params);
    network({ tabId: 3 }, "Network.loadingFinished", params);
  }
  assert.deepEqual(await send({ type: "STOP_RECORDING" }), { ok: true });
  assert.deepEqual(calls, ["attach", "Network.enable", "detach"]);
});

test("recording accepts JSON MIME types only, including structured JSON suffixes", () => {
  assert.equal(jsonResponsePath(response, "XHR"), "/party/deck/123");
  for (const type of ["XHR", "Fetch", "Document"]) {
    for (const mimeType of ["application/json; charset=UTF-8", "Application/Problem+JSON", "text/json"]) {
      assert.equal(jsonResponsePath({ ...response, mimeType }, type), "/party/deck/123");
    }
    for (const mimeType of ["text/html", "text/plain", "application/octet-stream", "", undefined]) {
      assert.equal(jsonResponsePath({ ...response, mimeType }, type), null);
    }
  }
  for (const [type, mimeType] of [["Image", "image/png"], ["Script", "application/javascript"], ["Document", "text/html"], ["Fetch", "image/png"]]) {
    assert.equal(jsonResponsePath({ ...response, mimeType }, type), null);
  }
  assert.equal(jsonResponsePath({ ...response, url: "https://example.test/party/deck" }, "XHR"), null);
});

test("validates JSON and preserves the original UTF-8 body and numeric precision", () => {
  const body = '{"名前":"試験","id":12345678901234567890}';
  assert.equal(jsonBody({ body: "\uFEFF" + body }), body);
  assert.equal(jsonBody({ body: Buffer.from(body).toString("base64"), base64Encoded: true }), body);
  assert.equal(jsonBody({ body: "*invalid*", base64Encoded: true }), null);
  for (const text of ["", "<html>login</html>", "{truncated"]) assert.equal(jsonBody({ body: text }), null);
});

test("maps URL path segments to Windows-safe directories and filenames", async () => {
  const parts = (path) => inboxPath({ url: origin + path, status: 200 });
  assert.deepEqual(await parts("/weapon/list/1?ts=2#ignored"), ["weapon","list","1.json"]);
  assert.deepEqual(await parts("/weapon/list/2/"), ["weapon","list","2.json"]);
  assert.deepEqual(await parts("/"), ["~root.json"]);
  assert.deepEqual(await parts("/raid/start.json"), ["raid","start.json.json"]);
  for (const segment of ["con", "aux.txt", "%2F", "A", "a.", "x".repeat(300)]) {
    const [escaped] = await parts("/" + segment + "/1");
    assert.match(escaped, /^~[a-f0-9]{64}$/);
    assert.deepEqual(await parts("/" + segment + "/1"), [escaped,"1.json"]);
  }
  assert.notEqual((await parts("/item.json/child"))[0], (await parts("/item"))[0]);
});

test("repeated and out-of-order responses replace only the latest file for the same URL path", async () => {
  const files = new Map();
  const firstWrite = Promise.withResolvers();
  const releaseWrite = Promise.withResolvers();
  let failNext = false;
  const makeDirectory = (prefix) => ({
    async getDirectoryHandle(part, options) {
      assert.equal(options.create, true);
      return makeDirectory(prefix + part + "/");
    },
    async getFileHandle(name) {
      return { async createWritable(options) {
        assert.equal(options.keepExistingData, false);
        let contents;
        return {
          async write(body) {
            if (body === "1") { firstWrite.resolve(); await releaseWrite.promise; }
            if (failNext) throw Error("disk full");
            contents = body;
          },
          async close() { files.set(prefix + name, contents); },
          async abort() {},
        };
      } };
    }
  });
  const directory = makeDirectory("");
  const save = (sequence, path = "/party/deck/123", status = 200) =>
    writeInboxFile(directory, { url: origin + path, status, body: String(sequence) }, sequence);
  const pending = [save(1)];
  await firstWrite.promise;
  for (let i = 2; i <= 100; i++) pending.push(save(i, "/party/deck/123?ts=" + i));
  releaseWrite.resolve();
  await Promise.all(pending);
  await save(99); // Older response body arrived last.
  await save(101, "/party/deck/123", 500);
  await save(102, "/weapon/weapon/5");
  await save(103, "/weapon/list/1");
  await save(104, "/weapon/list/2");
  assert.deepEqual(Object.fromEntries(files), {
    "party/deck/123.json": "100", "~http-error.json": "101",
    "weapon/weapon/5.json": "102", "weapon/list/1.json": "103", "weapon/list/2.json": "104",
  });
  failNext = true;
  await assert.rejects(save(105), /disk full/);
  assert.equal(files.get("party/deck/123.json"), "100");
  failNext = false;
  await save(106);
  assert.equal(files.get("party/deck/123.json"), "106");
});
