import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { runInventory } from "../../packages/artifacts/af-inventory.mjs";
import { applyScoreChanges, defaults, evaluateScore } from "../../packages/artifacts/af-score.mjs";

test("AF scoring keeps the old ideal, skill and quirk routes and validates partial settings", () => {
  const raw = { attribute: "2", kind: "4",
    skill1_info: { name: "トリプルアタック確率", skill_quality: 1 },
    skill2_info: { name: "自属性攻撃力", skill_quality: 5 },
    skill3_info: { skill_id: 30133, skill_quality: 3 },
    skill4_info: { name: "テスト" } };
  const score = evaluateScore(raw, defaults);
  assert.deepEqual([score.route, score.total, score.priority], ["ideal", 94, 58]);
  const settings = applyScoreChanges(defaults, { ideals: [], skillScores: { triple_attack_rate: 2 } });
  assert.deepEqual(evaluateScore(raw, settings).total, 48);
  assert.equal(defaults.skillScores.triple_attack_rate, 14);
  assert.equal(evaluateScore({ ...raw, is_quirk: true }, settings).total, 100);
  const duplicate = { ...defaults.ideals[0], slots: ["element_attack", "element_attack", null, null] };
  assert.equal(evaluateScore(raw, applyScoreChanges(defaults, { ideals: [duplicate] })).ideal, 75);
  for (const bad of [{ skillScores: { attack_power: 26 } }, { skillScores: { typo: 1 } },
    { tableRankPenalties: { a: 1 } }, { idealMatchScores: { 1: 50 } }, { ideals: [duplicate, duplicate] }]) {
    assert.throws(() => applyScoreChanges(defaults, bad));
  }
});

test("SQLite merges legacy and live observations without overwriting newer data or AI candidates", t => {
  const folder = mkdtempSync(path.join(os.tmpdir(), "gbf-af-sqlite-test-"));
  const original = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = folder;
  t.after(() => {
    if (original === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = original;
    rmSync(folder, { recursive: true, force: true });
  });
  const cli = fileURLToPath(new URL("../../packages/artifacts/af-inventory.mjs", import.meta.url));
  const invoke = (...args) => JSON.parse(execFileSync(process.execPath, [cli, ...args], { encoding: "utf8" }));
  const observe = (...rows) => runInventory({ action: "observe", rows });
  const row = (id, level, observedAt, sequence) => ({ artifact: { id, level }, observedAt, sequence });
  const id = "9007199254740993";

  assert.deepEqual(invoke("list"), []);
  assert.equal(existsSync(path.join(folder, "GBFHelper")), false);
  observe(row(id, 2, 100, 3));
  invoke("candidate", id, "favorite", "再検証用");
  observe(row(id, 1, 100, 2), row("2", 1, 90, 1));
  assert.equal(invoke("get", id).artifact.level, 2);
  observe(row(id, 3, 101, 1));
  assert.equal(runInventory({ action: "reviews", ids: [id] })[id].reason, "再検証用");
  assert.throws(() => observe(row(id, 4, 102, 1), row("bad", 1, 102, 2)));
  assert.equal(invoke("get", id).artifact.level, 3);

  const snapshot = path.join(folder, "snapshot.json");
  writeFileSync(snapshot, JSON.stringify([{ id, level: 1 }, { id: "9", level: 1 }]));
  invoke("import-json", snapshot);
  invoke("import-json", snapshot);
  assert.equal(invoke("list").length, 3);
  assert.equal(invoke("get", id).artifact.level, 3);
  assert.equal(invoke("get", id).candidate, "favorite");
  invoke("candidate", id, "clear");
  assert.equal(invoke("get", id).candidate, null);
});

test("existing version 1 reviews survive migration, observations and partial edits", t => {
  const original = process.env.LOCALAPPDATA;
  const folder = mkdtempSync(path.join(os.tmpdir(), "gbf-af-review-v1-"));
  process.env.LOCALAPPDATA = folder;
  t.after(() => {
    if (original === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = original;
    rmSync(folder, { recursive: true, force: true });
  });
  const user = path.join(folder, "GBFHelper", "user");
  mkdirSync(user, { recursive: true });
  const db = new DatabaseSync(path.join(user, "artifacts.sqlite"));
  db.exec(`CREATE TABLE artifacts (id TEXT PRIMARY KEY, data TEXT NOT NULL, observed_at INTEGER NOT NULL,
    sequence INTEGER NOT NULL, candidate TEXT, reason TEXT); PRAGMA user_version=1;`);
  const id = "9876543210987654321";
  const artifact = { id, name: "検証用" };
  db.prepare("INSERT INTO artifacts VALUES(?,?,1,1,'favorite','既存候補')").run(id, JSON.stringify(artifact));
  db.close();
  const get = () => runInventory({ action: "get", id });
  const save = (expectedRevision, changes) => runInventory({ action: "updateReview", id, expectedRevision, changes });
  assert.equal(get().revision, 0);
  assert.equal(runInventory({ action: "search", query: id }).items[0].rating, 0);
  const saved = save(0, { memo: "長期保管", rating: 3 });
  assert.equal(saved.reason, "既存候補");
  assert.equal(saved.revision, 1);
  assert.throws(() => save(0, { rating: 4 }), { name: "AfReviewConflict" });
  assert.throws(() => save(1, { rating: 6 }));
  assert.throws(() => save(1, { candidate: null, reason: 0 }));
  assert.throws(() => save(1, { name: "変更不可" }));
  runInventory({ action: "observe", rows: [{ artifact: { ...artifact, level: 4 }, observedAt: 2, sequence: 1 }] });
  const cleared = save(1, { candidate: null });
  assert.equal(cleared.artifact.level, 4);
  assert.equal(cleared.reason, null);
  assert.equal(cleared.memo, "長期保管");
  assert.equal(cleared.rating, 3);
});

test("version 3 migration preserves observations, reviews and scoring when saving keep", t => {
  const folder = mkdtempSync(path.join(os.tmpdir(), "gbf-af-keep-"));
  const original = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = folder;
  t.after(() => {
    if (original === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = original;
    rmSync(folder, { recursive: true, force: true });
  });
  const user = path.join(folder, "GBFHelper", "user");
  mkdirSync(user, { recursive: true });
  const db = new DatabaseSync(path.join(user, "artifacts.sqlite"));
  db.exec(`CREATE TABLE artifacts (id TEXT PRIMARY KEY, data TEXT NOT NULL, observed_at INTEGER NOT NULL,
    sequence INTEGER NOT NULL, candidate TEXT CHECK(candidate IN ('favorite','unnecessary')), reason TEXT,
    rating INTEGER NOT NULL DEFAULT 0, memo TEXT NOT NULL DEFAULT '', revision INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE af_score_settings(id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, settings TEXT NOT NULL);
    PRAGMA user_version=3`);
  const weights = applyScoreChanges(defaults, { skillScores: { attack_power: 21 } });
  db.prepare("INSERT INTO af_score_settings VALUES(1,5,?)").run(JSON.stringify(weights));
  const id = "9876543210987654321";
  db.prepare("INSERT INTO artifacts VALUES(?,?,12,3,'favorite','候補',4,'保管メモ',7)").run(id, JSON.stringify({ id, level: 4 }));
  db.close();
  const result = runInventory({ action: "updateReview", id, expectedRevision: 7, changes: { candidate: "keep", reason: "保留" } });
  assert.deepEqual([result.candidate, result.rating, result.memo, result.observedAt, result.revision], ["keep", 4, "保管メモ", 12, 8]);
  runInventory({ action: "observe", rows: [{ artifact: { id, level: 1 }, observedAt: 12, sequence: 2 }] });
  assert.equal(runInventory({ action: "get", id }).artifact.level, 4);
  const profile = runInventory({ action: "scoreSettings" });
  assert.equal(profile.revision, 5);
  assert.deepEqual(profile.settings, weights);
});
