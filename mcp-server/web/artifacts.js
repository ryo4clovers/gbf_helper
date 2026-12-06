import { describeScore, setupScoreEditor } from "./artifact-weights.js";

const el = id => document.getElementById(id);
const candidates = { favorite: "お気に入り候補", unnecessary: "不要候補" };
let current = null;
let dirty = false;
let saving = false;
let selectionRequest = 0;
let listRequest = 0;
let query = "";
let cursors = [""];
let next = null;

async function request(action, input) {
  const response = await fetch("/api/af/" + action, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "AFデータベースに接続できませんでした。");
  return result;
}

function highlight() {
  for (const row of el("rows").rows) row.classList.toggle("selected", row.dataset.id === current?.artifact.id);
}

async function loadList() {
  const token = ++listRequest;
  next = null;
  el("next").disabled = true;
  el("prev").disabled = cursors.length === 1;
  el("pageNumber").textContent = String(cursors.length) + " ページ";
  el("rows").replaceChildren();
  el("listStatus").textContent = "読み込み中…";
  try {
    const page = await request("list", { query, after: cursors.at(-1) });
    if (token !== listRequest) return;
    for (const item of page.items) {
      const row = el("rows").insertRow();
      row.dataset.id = item.id;
      const button = document.createElement("button");
      button.textContent = item.name || "名称不明";
      button.addEventListener("click", () => select(item.id));
      const cell = row.insertCell();
      const identity = document.createElement("small");
      identity.textContent = [item.level && "Lv." + item.level, "ID " + item.id].filter(Boolean).join(" · ");
      cell.append(button, document.createElement("br"), identity);
      row.insertCell().textContent = item.score;
      row.insertCell().textContent = item.rating || "未評価";
      row.insertCell().textContent = candidates[item.candidate] || "なし";
    }
    highlight();
    next = page.next;
    el("next").disabled = !next;
    el("listStatus").textContent = page.items.length ? "このページは" + page.items.length + "件です。"
      : query ? "一致するAFはありません。" : "記録済みのAFはありません。ゲームで絞り込みを解除してAF一覧を開いてください。";
  } catch (error) {
    if (token === listRequest) el("listStatus").textContent = error.message;
  }
}

function toggleReason() {
  el("reason").disabled = !el("candidate").value;
  el("reason").required = !el("reason").disabled;
}

function showDetail(record) {
  current = record;
  dirty = false;
  const { artifact } = record;
  el("detail").hidden = false;
  el("selection").hidden = true;
  el("name").textContent = artifact.name || "名称不明";
  el("customScore").textContent = "カスタムスコア " + describeScore(record.score);
  el("identity").textContent = [artifact.level && "Lv." + artifact.level, "個体ID " + artifact.id,
    artifact.is_locked && "ロック中", artifact.is_unnecessary && "ゲーム内で不要"].filter(Boolean).join(" · ");
  el("skills").replaceChildren();
  for (let slot = 1; slot <= 4; slot++) {
    const skill = artifact["skill" + slot + "_info"];
    if (!skill?.name) continue;
    const li = document.createElement("li");
    li.textContent = [skill.name, skill.effect_value].filter(Boolean).join(" ");
    el("skills").append(li);
  }
  el("rating").value = record.rating;
  el("memo").value = record.memo;
  el("candidate").value = record.candidate || "";
  el("reason").value = record.reason || "";
  toggleReason();
  highlight();
}

async function select(id) {
  if (saving || (dirty && !confirm("未保存の変更を破棄して、保存済みの値を表示しますか？"))) return;
  const token = ++selectionRequest;
  el("fields").disabled = true;
  try {
    const record = await request("get", { id });
    if (!record) throw Error("この個体は見つかりませんでした。");
    if (token !== selectionRequest) return;
    showDetail(record);
    el("editStatus").textContent = "";
  } catch (error) {
    if (token === selectionRequest) el("editStatus").textContent = error.message;
  } finally {
    if (token === selectionRequest) el("fields").disabled = false;
  }
}

async function save(input, fromForm) {
  const result = await request("update", input);
  if (current?.artifact.id === input.id && result.revision >= current.revision) {
    if (fromForm || !dirty) {
      showDetail(result);
      el("editStatus").textContent = "保存しました。";
    } else {
      el("editStatus").textContent = "他の編集が保存されました。入力を控えてから、保存済みの値を読み直してください。";
    }
  }
  void loadList();
  return result;
}

el("search").addEventListener("submit", event => {
  event.preventDefault();
  query = el("query").value.trim();
  cursors = [""];
  void loadList();
});
el("prev").addEventListener("click", () => { if (cursors.length > 1) { cursors.pop(); void loadList(); } });
el("next").addEventListener("click", () => { if (next) { cursors.push(next); void loadList(); } });
el("review").addEventListener("input", () => { dirty = true; toggleReason(); });
el("reload").addEventListener("click", () => select(current.artifact.id));
el("review").addEventListener("submit", async event => {
  event.preventDefault();
  if (!current || saving) return;
  saving = true;
  el("fields").disabled = true;
  const candidate = el("candidate").value || null;
  try {
    await save({ id: current.artifact.id, expectedRevision: current.revision, changes: {
      rating: Number(el("rating").value), memo: el("memo").value, candidate, reason: candidate ? el("reason").value.trim() : null,
    } }, true);
  } catch (error) { el("editStatus").textContent = error.message; }
  finally { saving = false; el("fields").disabled = false; }
});

const scoreTools = setupScoreEditor(request, () => current?.artifact.id, async () => {
  void loadList();
  const id = current?.artifact.id;
  if (!id) return;
  try {
    const record = await request("get", { id });
    if (current?.artifact.id === id && record.scoreRevision >= current.scoreRevision) {
      current.scoreRevision = record.scoreRevision;
      current.score = record.score;
      el("customScore").textContent = "カスタムスコア " + describeScore(record.score);
    }
  } catch (error) { el("editStatus").textContent = error.message; }
});

async function registerTools() {
  const context = document.modelContext ?? navigator.modelContext;
  if (!context?.registerTool) { el("toolStatus").textContent = "このブラウザーではWebMCPを利用できません。"; return; }
  const id = { type: "string", pattern: "^[1-9][0-9]*$", description: "AFの個体ID（文字列）" };
  const schema = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
  const edits = schema({
    rating: { type: "integer", minimum: 0, maximum: 5, description: "0は未評価" },
    memo: { type: "string", maxLength: 2000 },
    candidate: { enum: ["favorite", "unnecessary", null] },
    reason: { type: ["string", "null"], maxLength: 1000, description: "候補を設定する場合は空でない理由が必要" },
  });
  const tools = [
    ...scoreTools,
    { name: "list_owned_artifacts", description: "ローカルに記録したAFを名前の部分一致または個体IDで検索。続きはnextをafterに指定する。",
      inputSchema: schema({ query: { type: "string", maxLength: 200 }, after: id, limit: { type: "integer", minimum: 1, maximum: 100 } }),
      annotations: { readOnlyHint: true }, execute: input => request("list", input) },
    { name: "get_owned_artifact", description: "個体IDからAFの観測データと保存済みの評価・メモ・分類候補・revisionを取得する。未登録ならnull。",
      inputSchema: schema({ id }, ["id"]), annotations: { readOnlyHint: true }, execute: input => request("get", input) },
    { name: "update_artifact_review", description: "指定したAFのローカル評価項目を部分更新する。取得したrevisionを渡す。競合時は再取得する。候補解除はcandidateにnullを指定する。",
      inputSchema: schema({ id, expectedRevision: { type: "integer", minimum: 0 }, changes: { ...edits, minProperties: 1 } },
        ["id", "expectedRevision", "changes"]), annotations: { readOnlyHint: false }, execute: input => save(input, false) },
  ];
  try {
    for (const tool of tools) {
      tool.annotations.untrustedContentHint = true;
      await context.registerTool(tool);
    }
    el("toolStatus").textContent = "WebMCP 接続可能";
  } catch (error) { el("toolStatus").textContent = "WebMCP登録エラー · " + error.message; }
}

void registerTools();
void loadList();
