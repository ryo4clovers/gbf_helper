import assert from "node:assert/strict";
import test from "node:test";
import { isAfListPath, readAfPage, readOwnedArtifacts } from "../src/artifacts/page.js";
import { AfScan } from "../src/artifacts/scan.js";

test("manual scan counts committed distinct pages and IDs in the current ordering only", async () => {
  const scan = new AfScan();
  const observation = (current, sequence, ids, sort = 1) => ({
    page: { current, last: 3, unfiltered: true, sort }, sequence,
    rows: ids.map(id => ({ artifact: { id } })),
  });
  const write = async request => assert.equal(request.action, "observe");
  const page = observation(2, 2, ["a", "b"]);
  await scan.save(page, write);
  await scan.save(observation(1, 1, ["b", "c"]), write);
  await scan.save(page, write);
  assert.deepEqual(scan.progress(), { active: true, pages: 2, total: 3, items: 3, next: 3 });
  const last = observation(3, 3, ["d"]);
  await assert.rejects(scan.save(last, async () => { throw Error("sqlite unavailable"); }));
  assert.equal(scan.progress().pages, 2);
  await scan.save(last, write);
  assert.equal(scan.progress().next, null);

  let commit;
  const pending = scan.save(observation(1, 4, ["old"]), () => new Promise(resolve => { commit = resolve; }));
  await scan.save(observation(3, 5, ["new"], 2), write);
  commit();
  await pending;
  assert.deepEqual(scan.progress(), { active: true, pages: 1, total: 3, items: 1, next: 1 });
  await scan.save({ ...page, page: { ...page.page, unfiltered: false } }, assert.fail);
  scan.active = false;
  await scan.save(last, assert.fail);
  assert.equal(scan.progress().pages, 1);
});

test("owned IDs retain precision and distinguish copies of the same artifact type", () => {
  const rows = readOwnedArtifacts('{"list":[{"id":9007199254740993,"artifact_id":7},{"id":"9007199254740992","artifact_id":7}]}');
  assert.deepEqual(rows.map(row => row.id), ["9007199254740993", "9007199254740992"]);
  for (const list of [[{}], [{ id: 0 }], [{ id: 1 }, { id: "1" }]]) {
    assert.throws(() => readOwnedArtifacts(JSON.stringify({ list })));
  }
});

test("only a numbered AF list page matches", () => {
  assert.ok(isAfListPath("/rest/artifact/list/12"));
  assert.ok(isAfListPath("/rest/artifact/list/1/"));
  for (const path of ["/rest/artifact/detail/1", "/rest/artifact/list", "/rest/artifact/list/1/detail"]) {
    assert.equal(isAfListPath(path), false);
  }
});

test("retains page order and duplicate names, projecting only display fields", () => {
  const list = [
    { name: "乙", level: "4", is_locked: true, id: 1, artifact_id: 301010101, attribute: "6", kind: 10 },
    { name: "甲", level: "2", is_unnecessary: true, artifact_id: "../x", attribute: 9, kind: "constructor" },
    { name: "乙", level: "1", id: 3 },
  ];
  assert.deepEqual(readAfPage(JSON.stringify({ current: 2, last: 3, list })), {
    current: 2, last: 3, sort: undefined, unfiltered: false, items: [
      { name: "乙", level: "4", locked: true, unnecessary: false, artifactTypeId: "301010101", attribute: "6", kind: "10" },
      { name: "甲", level: "2", locked: false, unnecessary: true, artifactTypeId: "", attribute: "", kind: "" },
      { name: "乙", level: "1", locked: false, unnecessary: false, artifactTypeId: "", attribute: "", kind: "" },
    ],
  });
});

test("accepts an empty list and rejects incomplete or malformed responses", () => {
  assert.deepEqual(readAfPage('{"current":1,"last":0,"list":[]}'), { current: 1, last: null, sort: undefined, items: [], unfiltered: false });
  for (const body of ["bad", "{}", '{"current":1,"list":[{}]}']) assert.throws(() => readAfPage(body));
});

test("records only the observed cleared filter, independently of sort order or result count", () => {
  const clear = {
    6: "000000", 8: "0000000000", 25: 0, 26: 0, 39: 0, 40: 0, 47: 0, 48: 0,
    49: 0, 50: 0, 59: [], 60: [], 61: [], 62: 0, 63: 0,
  };
  const page = (filter) => readAfPage(JSON.stringify({ current: 1, list: [], options: { filter, sort: 3 } }));
  assert.equal(page(clear).unfiltered, true);
  for (const filter of [
    { ...clear, 59: [20, 22, 23, 24] }, { ...clear, 6: "100000" }, { ...clear, 26: 1 },
    { ...clear, 59: 0 }, { ...clear, 39: undefined }, { ...clear, newCondition: 0 },
    {}, [], null, undefined,
  ]) assert.equal(page(filter).unfiltered, false);
});
