import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { applyScoreChanges, catalog, defaults, evaluateScore } from "./af-score.mjs";

function ownedId(value) {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) throw Error("個体IDが不正です。");
  return value;
}

function openInventory(write) {
  const folder = path.join(process.env.LOCALAPPDATA, "GBFHelper", "user");
  const file = path.join(folder, "artifacts.sqlite");
  if (!write && !existsSync(file)) return null;
  if (write) mkdirSync(folder, { recursive: true });
  const db = new DatabaseSync(file, { readOnly: !write, timeout: 5000 });
  try {
    const version = db.prepare("PRAGMA user_version").get().user_version;
    if (version > 3) throw Error("このAFデータベースには新しいGBFHelperが必要です。");
    if (version < 3 && write) {
      db.exec(`PRAGMA journal_mode=WAL;
        BEGIN IMMEDIATE;
        CREATE TABLE IF NOT EXISTS artifacts (
          id TEXT PRIMARY KEY, data TEXT NOT NULL, observed_at INTEGER NOT NULL, sequence INTEGER NOT NULL,
          candidate TEXT CHECK(candidate IN ('favorite','unnecessary')), reason TEXT
        );`);
      if (db.prepare("PRAGMA user_version").get().user_version < 2) {
        db.exec(`ALTER TABLE artifacts ADD COLUMN rating INTEGER NOT NULL DEFAULT 0 CHECK(rating BETWEEN 0 AND 5);
          ALTER TABLE artifacts ADD COLUMN memo TEXT NOT NULL DEFAULT '';
          ALTER TABLE artifacts ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
          PRAGMA user_version=2;`);
      }
      db.exec(`CREATE TABLE IF NOT EXISTS af_score_settings (
        id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, settings TEXT NOT NULL
      ); PRAGMA user_version=3;`);
      db.exec("COMMIT");
    }
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

function reviewColumns(db) {
  return db.prepare("PRAGMA user_version").get().user_version >= 2
    ? "rating, memo, revision" : "0 AS rating, '' AS memo, 0 AS revision";
}

function scoreSettings(db) {
  const row = db && db.prepare("PRAGMA user_version").get().user_version >= 3
    ? db.prepare("SELECT settings, revision FROM af_score_settings WHERE id=1").get() : null;
  return row ? { settings: JSON.parse(row.settings), revision: row.revision } : { settings: defaults, revision: 0 };
}

function changeScores(db, { expectedRevision, changes }) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const current = scoreSettings(db);
    if (current.revision !== expectedRevision) {
      const error = Error("採点設定が更新されています。設定を再取得してください。");
      error.name = "AfReviewConflict";
      throw error;
    }
    const settings = applyScoreChanges(current.settings, changes);
    const revision = current.revision + 1;
    db.prepare("INSERT INTO af_score_settings VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision, settings=excluded.settings")
      .run(revision, JSON.stringify(settings));
    db.exec("COMMIT");
    return { settings, revision };
  } catch (error) { db.exec("ROLLBACK"); throw error; }
}

function getArtifact(db, id, profile = scoreSettings(db)) {
  ownedId(id);
  if (!db) return null;
  const row = db.prepare(`SELECT data, observed_at AS observedAt, candidate, reason, ${reviewColumns(db)}
    FROM artifacts WHERE id=?`).get(id);
  if (!row) return null;
  const { data, ...review } = row;
  const artifact = JSON.parse(data);
  return { artifact, ...review, score: evaluateScore(artifact, profile.settings), scoreRevision: profile.revision };
}

function searchArtifacts(db, { query = "", after = "", limit = 30 }) {
  if (typeof query !== "string" || query.length > 200 ||
      !Number.isInteger(limit) || limit < 1 || limit > 100) throw Error("検索条件が不正です。");
  if (after !== "") ownedId(after);
  if (!db) return { items: [], next: null };
  const rows = db.prepare(`SELECT id, data,
      candidate, ${reviewColumns(db)} FROM artifacts
      WHERE id > ? AND (?='' OR id=? OR instr(json_extract(data,'$.name'),?) > 0)
      ORDER BY id LIMIT ?`).all(after, query, query, query, limit + 1);
  const more = rows.length > limit;
  if (more) rows.pop();
  const { settings, revision } = scoreSettings(db);
  const items = rows.map(({ data, ...row }) => {
    const artifact = JSON.parse(data);
    return { ...row, name: artifact.name, level: artifact.level, score: evaluateScore(artifact, settings).total, scoreRevision: revision };
  });
  return { items, next: more ? items.at(-1).id : null };
}

function updateReview(db, { id, expectedRevision, changes }) {
  ownedId(id);
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw Error("編集前のrevisionが必要です。");
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) throw Error("編集項目が不正です。");
  const keys = Object.keys(changes);
  if (!keys.length || keys.some(k => !["rating", "memo", "candidate", "reason"].includes(k))) throw Error("編集項目が不正です。");
  db.exec("BEGIN IMMEDIATE");
  try {
    const previous = getArtifact(db, id);
    if (!previous) throw Error("未観測の個体IDです。");
    if (previous.revision !== expectedRevision) {
      const error = new Error("別の編集が保存されています。最新の詳細を取得してから編集してください。");
      error.name = "AfReviewConflict";
      throw error;
    }
    const next = { ...previous, ...changes };
    if (!Number.isInteger(next.rating) || next.rating < 0 || next.rating > 5) throw Error("評価は0〜5の整数です。");
    if (typeof next.memo !== "string" || next.memo.length > 2000) throw Error("メモは2000文字以内で指定してください。");
    if (![null, "favorite", "unnecessary"].includes(next.candidate)) throw Error("候補の種別が不正です。");
    if (next.candidate === null) {
      if (changes.reason != null && changes.reason !== "") throw Error("理由を保存するには候補を選択してください。");
      next.reason = null;
    } else if (typeof next.reason !== "string" || !next.reason.trim() || next.reason.length > 1000) {
      throw Error("候補の理由を1〜1000文字で指定してください。");
    }
    db.prepare("UPDATE artifacts SET rating=?, memo=?, candidate=?, reason=?, revision=revision+1 WHERE id=?")
      .run(next.rating, next.memo, next.candidate, next.reason, id);
    const result = getArtifact(db, id);
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function reviews(db, ids) {
  const result = {};
  const query = db?.prepare("SELECT candidate, reason FROM artifacts WHERE id=? AND candidate IS NOT NULL");
  for (const id of ids) {
    const row = query?.get(ownedId(id));
    if (row) result[id] = row;
  }
  return result;
}

export function runInventory(request) {
  const { action } = request;
  const db = openInventory(["observe", "updateReview", "updateScoreSettings"].includes(action));
  try {
    if (action === "scoreSettings") return { ...scoreSettings(db), catalog,
      guidance: readFileSync(new URL("../knowledge/mechanics/artifact-scoring.md", import.meta.url), "utf8") };
    if (action === "updateScoreSettings") return changeScores(db, request);
    if (action === "previewScores") {
      if (!Array.isArray(request.ids) || !request.ids.length || request.ids.length > 30) throw Error("比較する個体IDを1〜30件指定してください。");
      const current = scoreSettings(db);
      const settings = applyScoreChanges(current.settings, request.changes);
      const items = request.ids.map(id => {
        const record = getArtifact(db, id, current);
        if (!record) throw Error("未観測の個体IDです: " + id);
        const after = evaluateScore(record.artifact, settings);
        return { id, before: record.score, after, delta: after.total - record.score.total };
      });
      return { revision: current.revision, items };
    }
    if (action === "observe") {
      if (!Array.isArray(request.rows) || request.rows.length > 100) throw Error("AFの取り込み件数が不正です。");
      const put = db.prepare(`INSERT INTO artifacts(id,data,observed_at,sequence) VALUES (?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET data=excluded.data, observed_at=excluded.observed_at, sequence=excluded.sequence
        WHERE (excluded.observed_at,excluded.sequence) > (artifacts.observed_at,artifacts.sequence)`);
      db.exec("BEGIN IMMEDIATE");
      try {
        for (const { artifact, observedAt, sequence } of request.rows) {
          if (!Number.isSafeInteger(observedAt) || observedAt < 0 || !Number.isSafeInteger(sequence) || sequence < 0) {
            throw Error("AFの観測時刻または受信順が不正です。");
          }
          put.run(ownedId(artifact.id), JSON.stringify(artifact), observedAt, sequence);
        }
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      return reviews(db, request.rows.map(row => row.artifact.id));
    }
    if (action === "reviews") return reviews(db, request.ids);
    if (action === "search") return searchArtifacts(db, request);
    if (action === "updateReview") return updateReview(db, request);
    if (action === "list") {
      // Keyset pagination bounds both memory use and native-message response size.
      const limit = request.limit ?? 50;
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw Error("取得件数が不正です。");
      const rows = [];
      let size = 0;
      const query = db?.prepare("SELECT data, observed_at AS observedAt, candidate, reason FROM artifacts WHERE id>? ORDER BY id LIMIT ?");
      for (const row of query?.iterate(request.after || "", limit) ?? []) {
        const value = { artifact: JSON.parse(row.data), observedAt: row.observedAt, candidate: row.candidate, reason: row.reason };
        const bytes = Buffer.byteLength(JSON.stringify(value));
        if (size + bytes > 900000) {
          if (!rows.length) throw Error("AF個体データが大きすぎます。");
          break;
        }
        rows.push(value);
        size += bytes;
      }
      return rows;
    }
    if (action === "get") return getArtifact(db, request.id);
    throw Error("未対応の操作です。");
  } finally {
    db?.close();
  }
}

function setCandidate(id, candidate, reason) {
  ownedId(id);
  if (!["favorite", "unnecessary", "clear"].includes(candidate)) throw Error("候補の種別が不正です。");
  if (candidate !== "clear" && (!reason?.trim() || reason.length > 1000)) throw Error("理由を1〜1000文字で指定してください。");
  const db = openInventory(true);
  try {
    const clear = candidate === "clear";
    const result = db.prepare("UPDATE artifacts SET candidate=?, reason=?, revision=revision+1 WHERE id=?").run(clear ? null : candidate, clear ? null : reason, id);
    if (!result.changes) throw Error("未観測の個体IDです。");
    return { updated: true };
  } finally { db.close(); }
}

function importSnapshot(filename) {
  const artifacts = JSON.parse(readFileSync(filename, "utf8").replace(/^\uFEFF/, ""));
  if (!Array.isArray(artifacts)) throw Error("旧AF管理の個体配列JSONを指定してください。");
  for (const artifact of artifacts) ownedId(artifact?.id);
  for (let offset = 0; offset < artifacts.length; offset += 100) {
    // Array exports have no reliable observation timestamp. Only fill missing IDs.
    runInventory({ action: "observe", rows: artifacts.slice(offset, offset + 100)
      .map(artifact => ({ artifact, observedAt: 0, sequence: 0 })) });
  }
  return { processed: artifacts.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [command, id, candidate, reason] = process.argv.slice(2);
    let result;
    if (command === "list") result = runInventory({ action: "list", after: id });
    else if (command === "get") result = runInventory({ action: "get", id });
    else if (command === "candidate") result = setCandidate(id, candidate, reason);
    else if (command === "import-json") result = importSnapshot(id);
    else throw Error("Usage: af-inventory.mjs list [afterId] | get <id> | candidate <id> favorite|unnecessary|clear [reason] | import-json <file>");
    console.log(JSON.stringify(result));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
