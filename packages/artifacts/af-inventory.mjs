import { projectRoot } from "../shared/paths.mjs";
import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { applyScoreChanges, catalog, defaults, evaluateScore, skillQuality } from "./af-score.mjs";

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
    if (version > 4) throw Error("このAFデータベースには新しいGBFHelperが必要です。");
    if (write && version < 4) migrateInventory(db);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

function migrateInventory(db) {
  db.exec("PRAGMA journal_mode=WAL; BEGIN IMMEDIATE");
  try {
    const version = db.prepare("PRAGMA user_version").get().user_version;
    if (version > 4) throw Error("このAFデータベースには新しいGBFHelperが必要です。");
    if (version < 4) {
      db.exec(`CREATE TABLE artifacts_v4 (
        id TEXT PRIMARY KEY, data TEXT NOT NULL, observed_at INTEGER NOT NULL, sequence INTEGER NOT NULL,
        candidate TEXT CHECK(candidate IN ('favorite','keep','unnecessary')), reason TEXT,
        rating INTEGER NOT NULL DEFAULT 0 CHECK(rating BETWEEN 0 AND 5),
        memo TEXT NOT NULL DEFAULT '', revision INTEGER NOT NULL DEFAULT 0
      )`);
      if (db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='artifacts'").get()) {
        db.exec(`INSERT INTO artifacts_v4 (id,data,observed_at,sequence,candidate,reason,rating,memo,revision)
          SELECT id,data,observed_at,sequence,candidate,reason,${reviewColumns(db)} FROM artifacts;
          DROP TABLE artifacts`);
      }
      db.exec(`ALTER TABLE artifacts_v4 RENAME TO artifacts;
        CREATE TABLE IF NOT EXISTS af_score_settings (
          id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, settings TEXT NOT NULL
        ); PRAGMA user_version=4`);
    }
    db.exec("COMMIT");
  } catch (error) { db.exec("ROLLBACK"); throw error; }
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
  return { artifact, skills: describeSkills(artifact), ...review, score: evaluateScore(artifact, profile.settings), scoreRevision: profile.revision };
}

function describeSkills(artifact) {
  return [1, 2, 3, 4].flatMap(slot => {
    const raw = artifact["skill" + slot + "_info"];
    return raw ? [{ slot, group: Math.max(1, slot - 1), name: raw.name || "名称不明", effect: raw.effect_value ?? null, tier: skillQuality(raw)?.toUpperCase() ?? null }] : [];
  });
}

function compareIds(a, b) {
  return a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);
}

function searchArtifacts(db, { query = "", after = "", page = 1, limit = 30, sort = "id-asc",
  attributes = [], kinds = [], gameStates = [], managementStates = [], artifactTypes = [],
  skills = [], skillMode = "and", skillSets = [] }) {
  const valid = (values, pattern) => Array.isArray(values) && values.every(v => typeof v === "string" && pattern.test(v));
  const validSkill = skill => [1, 2, 3].includes(skill?.group) && typeof skill.name === "string" && /^.{1,500}$/su.test(skill.name);
  if (typeof query !== "string" || query.length > 200 ||
      !Number.isSafeInteger(page) || page < 1 || (after !== "" && page !== 1) ||
      !["id-asc", "id-desc", "score-asc", "score-desc"].includes(sort) ||
      !valid(attributes, /^[1-6]$/) || !valid(kinds, /^(?:[1-9]|10)$/) ||
      !valid(gameStates, /^(unclassified|favorite|unnecessary)$/) || !valid(skills, /^.{1,500}$/su) ||
      !valid(managementStates, /^(unclassified|favorite|keep|unnecessary)$/) || !valid(artifactTypes, /^(normal|quirk)$/) ||
      !Array.isArray(skillSets) || skillSets.length > 3 || !skillSets.every(set => Array.isArray(set) && set.every(validSkill)) ||
      !["and", "or"].includes(skillMode) ||
      !Number.isInteger(limit) || limit < 1 || limit > 100) throw Error("検索条件が不正です。");
  if (after !== "") ownedId(after);
  if (!db) return { items: [], next: null, total: 0, skillOptions: [], skillGroups: [[], [], []] };
  const skillGroups = [new Set(), new Set(), new Set()];
  const activeSets = skillSets.filter(set => set.length);
  const matches = [];
  const { settings, revision } = scoreSettings(db);
  const byScore = sort.startsWith("score");
  const direction = sort.endsWith("desc") ? -1 : 1;
  const rows = db.prepare(`SELECT id, data, candidate, ${reviewColumns(db)} FROM artifacts`);
  for (const { data, ...row } of rows.iterate()) {
    const artifact = JSON.parse(data);
    const descriptions = describeSkills(artifact);
    const names = descriptions.map(s => s.name);
    const artifactType = artifact.is_quirk === true ? "quirk" : "normal";
    if (artifactType === "normal") {
      for (const { group, name } of descriptions) skillGroups[group - 1].add(name);
    }
    if (query && row.id !== query && !artifact.name?.includes(query)) continue;
    if (attributes.length && !attributes.includes(String(artifact.attribute))) continue;
    if (kinds.length && !kinds.includes(String(artifact.kind))) continue;
    if (managementStates.length && !managementStates.includes(row.candidate ?? "unclassified")) continue;
    if (artifactTypes.length && !artifactTypes.includes(artifactType)) continue;
    if (!activeSets.every(set => set.some(choice => descriptions.some(skill =>
      skill.group === choice.group && skill.name === choice.name)))) continue;
    const favorite = artifact.is_locked === true;
    const unnecessary = artifact.is_unnecessary === true;
    if (gameStates.length && !(favorite && gameStates.includes("favorite") ||
        unnecessary && gameStates.includes("unnecessary") || !favorite && !unnecessary && gameStates.includes("unclassified"))) continue;
    if (skills.length) {
      const hasSkill = name => names.includes(name);
      if (!(skillMode === "and" ? skills.every(hasSkill) : skills.some(hasSkill))) continue;
    }
    matches.push({ row, artifact, skills: descriptions, score: byScore ? evaluateScore(artifact, settings).total : null });
  }
  matches.sort((a, b) => byScore
    ? direction * (a.score - b.score) || compareIds(a.row.id, b.row.id)
    : direction * compareIds(a.row.id, b.row.id));
  const lastPage = Math.max(1, Math.ceil(matches.length / limit));
  let start = (Math.min(page, lastPage) - 1) * limit;
  if (after) {
    start = byScore ? matches.findIndex(item => item.row.id === after) + 1
      : matches.findIndex(item => direction * compareIds(item.row.id, after) > 0);
    if (byScore && !start) throw Error("一覧が更新されました。先頭ページから読み直してください。");
    if (start < 0) start = matches.length;
  }
  const items = matches.slice(start, start + limit).map(({ row, artifact, skills, score }) => {
    return { ...row, name: artifact.name, level: artifact.level, artifactTypeId: artifact.artifact_id,
      attribute: artifact.attribute, kind: artifact.kind, skills,
      score: score ?? evaluateScore(artifact, settings).total, scoreRevision: revision };
  });
  const sortNames = names => [...names].sort((a, b) => a.localeCompare(b, "ja"));
  const groups = skillGroups.map(sortNames);
  return { items, next: start + items.length < matches.length ? items.at(-1).id : null,
    total: matches.length, skillGroups: groups, skillOptions: sortNames(new Set(groups.flat())) };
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
    if (![null, "favorite", "keep", "unnecessary"].includes(next.candidate)) throw Error("候補の種別が不正です。");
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
      guidance: readFileSync(path.join(projectRoot, "knowledge/mechanics/artifact-scoring.md"), "utf8") };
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
  if (!["favorite", "keep", "unnecessary", "clear"].includes(candidate)) throw Error("候補の種別が不正です。");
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
    else throw Error("Usage: af-inventory.mjs list [afterId] | get <id> | candidate <id> favorite|keep|unnecessary|clear [reason] | import-json <file>");
    console.log(JSON.stringify(result));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
