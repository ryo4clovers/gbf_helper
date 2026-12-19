import type { Payload } from "@gbf/ui/payload";
import { useSyncExternalStore } from "react";
import { artifactViewTools } from "../shared/calculator-webmcp.js";
import { elements, weapons, managementLabels } from "@gbf/ui/af-thumbnail.js";
const gameStates = { unclassified: "未分類", favorite: "お気に入り", unnecessary: "不要品" };
const artifactTypes = { normal: "通常", quirk: "クァーキー" };
const codes = (entries: string[][]) => entries.map(([, label], i) => [String(i + 1), label]);
async function request(action: string, input?: unknown) {
  const response = await fetch("/api/af/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "AFデータベースに接続できませんでした。");
  return result;
}

const routeLabels: Record<string, string> = { ideal: "理想構成", priority: "スキル別", quirk: "クァーキー固定" };
export function describeScore(score: Payload) {
  const reasons = score.reasons.map((r: Payload) => r.label + " " + (r.delta >= 0 ? "+" : "") + r.delta);
  return (
    score.total +
    "点（" +
    routeLabels[score.route] +
    "） · 理想構成 " +
    score.ideal +
    " / スキル別 " +
    score.priority +
    "\n" +
    reasons.join("、")
  );
}

export const slots = { firstSecondSlot: "第1・第2枠", thirdSlot: "第3枠", fourthSlot: "第4枠" };
const integerMap = (maximum: number) => ({
  type: "object",
  minProperties: 1,
  additionalProperties: { type: "integer", minimum: 0, maximum },
});
const keys = (max: number) => ({
  type: "array",
  minItems: 1,
  uniqueItems: true,
  items: { enum: Array.from({ length: max }, (_, i) => String(i + 1)) },
});
const changesSchema = {
  type: "object",
  minProperties: 1,
  additionalProperties: false,
  properties: {
    skillScores: {
      ...integerMap(25),
      description: "変更するスキルキーと配点だけを渡す。キー一覧は設定取得のcatalog。",
    },
    tableRankPenalties: { ...integerMap(25), description: "aからeまで単調非減少。aは0。" },
    idealMatchScores: { ...integerMap(100), description: "1〜4枠一致の点数。単調非減少。" },
    ideals: {
      type: "array",
      description: "属性・武器種別の理想構成リスト全体を置換。範囲の重複は不可。",
      maxItems: 60,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["attributeKeys", "kindKeys", "slots"],
        properties: {
          attributeKeys: keys(6),
          kindKeys: keys(10),
          slots: { type: "array", minItems: 4, maxItems: 4, items: { type: ["string", "null"] } },
        },
      },
    },
  },
};

export const options = {
  attributes: codes(elements),
  kinds: codes(weapons),
  gameStates: Object.entries(gameStates),
  managementStates: Object.entries(managementLabels),
  artifactTypes: Object.entries(artifactTypes),
};
export const pageSize = 30;
interface ArtifactView {
  page: {
    status: "loading" | "ready" | "error";
    items?: Payload[];
    total?: number;
    message?: string;
    page?: number;
    filters?: Payload;
  };
  groups: Payload[][];
  selected: string | null;
  record: Payload | null;
  profile: Payload | null;
  dirty: boolean;
  saving: boolean;
  busy: boolean;
  weightDirty: boolean;
  weightVersion?: number;
  editStatus: string;
  toolStatus: string;
  weightStatus: string;
  preview: string;
}
let view: ArtifactView = {
  page: { status: "loading" },
  groups: [[], [], []],
  selected: null,
  record: null,
  dirty: false,
  saving: false,
  editStatus: "",
  toolStatus: "",
  profile: null,
  weightDirty: false,
  busy: false,
  weightStatus: "",
  preview: "",
};
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const useView = () => useSyncExternalStore(subscribe, () => view);
function patch(values: Partial<ArtifactView>) {
  view = { ...view, ...values };
  listeners.forEach((fn) => fn());
}
let listRequest = 0,
  selectionRequest = 0,
  generation = 0,
  filters = {},
  pageNumber = 1;
export async function loadList(number = pageNumber, applied = filters) {
  filters = applied;
  const token = ++listRequest;
  patch({ page: { ...view.page, status: "loading" } });
  try {
    const { total, items, skillGroups } = await request("list", {
      ...applied,
      page: number,
      limit: pageSize,
    });
    if (token !== listRequest) return;
    const last = Math.max(1, Math.ceil(total / pageSize));
    if (number > last) return loadList(last);
    pageNumber = number;
    patch({ groups: skillGroups, page: { status: "ready", items, total, page: number, filters: applied } });
  } catch (error) {
    if (token === listRequest)
      patch({ page: { status: "error", message: error instanceof Error ? error.message : String(error) } });
  }
}
export function markDirty() {
  patch({ dirty: true });
}
export async function select(id: string | null) {
  if (view.saving || (view.dirty && !confirm("未保存の変更を破棄しますか？"))) return;
  const token = ++selectionRequest;
  patch({ selected: id, dirty: false, record: null, editStatus: "" });
  if (!id) return;
  try {
    const record = await request("get", { id });
    if (!record) throw Error("この個体は見つかりませんでした。");
    if (token === selectionRequest) patch({ record });
  } catch (error) {
    if (token === selectionRequest) patch({ editStatus: error instanceof Error ? error.message : String(error) });
  }
}
async function save(input: Payload, fromForm: boolean) {
  const result = await request("update", input);
  if (view.record && view.record.artifact.id === input.id && result.revision >= view.record.revision) {
    if (fromForm || !view.dirty) patch({ record: result, dirty: false, editStatus: "保存しました。" });
    else patch({ editStatus: "他の編集が保存されました。入力を控えてから、保存済みの値を読み直してください。" });
  }
  void loadList();
  return result;
}
export async function submitReview(changes: Payload) {
  if (view.saving || !view.record) return;
  patch({ saving: true });
  try {
    await save({ id: view.selected, expectedRevision: view.record.revision, changes }, true);
  } catch (error) {
    patch({ editStatus: error instanceof Error ? error.message : String(error) });
  } finally {
    patch({ saving: false });
  }
}
export async function loadWeights() {
  if (view.busy || (view.weightDirty && !confirm("未保存の採点設定を破棄しますか？"))) return;
  const token = ++generation;
  try {
    const profile = await request("settings", {});
    if (token === generation)
      patch({ weightVersion: token, profile, weightDirty: false, preview: "", weightStatus: "" });
  } catch (error) {
    if (token === generation) patch({ weightStatus: error instanceof Error ? error.message : String(error) });
  }
}
export function editWeights() {
  generation++;
  patch({ weightDirty: true, preview: "" });
}
async function saveWeights(input: Payload, fromForm = false) {
  const result = await request("save-settings", input);
  if (!view.profile || result.revision >= view.profile.revision) {
    generation++;
    if (fromForm || !view.weightDirty)
      patch({
        profile: { ...view.profile, ...result },
        weightDirty: false,
        preview: "",
        weightStatus: "採点設定を保存しました。",
      });
    else patch({ weightStatus: "別の設定が保存されました。編集中の値を控えてから設定を読み直してください。" });
  }
  void loadList(1);
  const id = view.record?.artifact.id;
  if (id)
    request("get", { id })
      .then((record) => {
        if (view.record && view.record.artifact.id === id && record.scoreRevision >= view.record.scoreRevision)
          patch({ record: { ...view.record, score: record.score, scoreRevision: record.scoreRevision } });
      })
      .catch((error) => {
        if (view.selected === id) patch({ editStatus: error instanceof Error ? error.message : String(error) });
      });
  return result;
}
export async function submitWeights(getChanges: () => Payload, preview: boolean) {
  if (!view.profile || view.busy) return;
  const token = ++generation;
  try {
    const id = view.record?.artifact.id;
    if (preview && !id) throw Error("比較するAFを一覧から選んでください。");
    const changes = getChanges();
    if (preview) {
      const {
        items: [item],
        revision,
      } = await request("preview", { ids: [id], changes });
      if (token !== generation || view.record?.artifact.id !== id) return;
      if (revision !== view.profile.revision)
        throw Error("採点設定が更新されています。設定を読み直してください。");
      patch({
        preview: "個体 " + id + "\n変更前 " + describeScore(item.before) + "\n変更後 " + describeScore(item.after),
        weightStatus: "保存前の比較",
      });
    } else {
      patch({ busy: true });
      await saveWeights({ expectedRevision: view.profile.revision, changes }, true);
    }
  } catch (error) {
    if (token === generation) patch({ weightStatus: error instanceof Error ? error.message : String(error) });
  } finally {
    if (!preview) patch({ busy: false });
  }
}
const scoreTools = [
  {
    name: "get_artifact_score_settings",
    description:
      "調整前に取得。guidanceの出典つきAF知識、用途別の判断例、全スキルのキー・枠・日本語名、設定とrevisionを返す。",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    execute: () => request("settings", {}),
  },
  {
    name: "preview_artifact_scores",
    description: "保存せず、指定個体の現在点・変更後の点数・内訳・点差と、比較に使った設定revisionを返す。",
    inputSchema: {
      type: "object",
      required: ["ids", "changes"],
      additionalProperties: false,
      properties: {
        ids: {
          type: "array",
          minItems: 1,
          maxItems: 30,
          items: { type: "string", pattern: "^[1-9][0-9]*$" },
        },
        changes: changesSchema,
      },
    },
    annotations: { readOnlyHint: true },
    execute: (input: Payload) => request("preview", input),
  },
  {
    name: "update_artifact_score_settings",
    description:
      "全所持AFに適用する配点の差分をSQLiteに保存する。比較時のrevisionを渡す。競合時は再取得して比較する。",
    inputSchema: {
      type: "object",
      required: ["expectedRevision", "changes"],
      additionalProperties: false,
      properties: {
        expectedRevision: { type: "integer", minimum: 0 },
        changes: changesSchema,
      },
    },
    annotations: { readOnlyHint: false },
    execute: (input: Payload) => saveWeights(input),
  },
];
async function registerTools() {
  const context = document.modelContext ?? navigator.modelContext;
  if (!context?.registerTool) {
    patch({ toolStatus: "このブラウザーではWebMCPを利用できません。" });
    return;
  }
  const id = { type: "string", pattern: "^[1-9][0-9]*$", description: "AFの個体ID（文字列）" };
  const schema = (properties: Payload, required: string[] = []) => ({
    type: "object",
    properties,
    required,
    additionalProperties: false,
  });
  const edits = schema({
    rating: { type: "integer", minimum: 0, maximum: 5, description: "0は未評価" },
    memo: { type: "string", maxLength: 2000 },
    candidate: { enum: ["favorite", "keep", "unnecessary", null] },
    reason: {
      type: ["string", "null"],
      maxLength: 1000,
      description: "候補を設定する場合は空でない理由が必要",
    },
  });
  const tools = [
    ...scoreTools,
    ...artifactViewTools(
      () => ({
        ...(view.page.status === "loading" ? { status: "loading" } : view.page),
        selectedId: view.record?.artifact.id ?? null,
        dirty: view.dirty,
      }),
      (id: string) => request("get", { id }),
    ),
    {
      name: "list_owned_artifacts",
      description:
        "AFを検索。属性・武器種・ゲーム内分類・管理内分類・AF種類はそれぞれOR。skillSetsはセット間AND、セット内OR。skillGroupsには通常AFで観測した候補をグループ1〜3の順に返す。続きは同条件でnextをafterに渡す。",
      inputSchema: schema({
        query: { type: "string", maxLength: 200 },
        after: id,
        limit: { type: "integer", minimum: 1, maximum: 100 },
        attributes: { type: "array", items: { enum: codes(elements).map(([value]) => value) } },
        kinds: { type: "array", items: { enum: codes(weapons).map(([value]) => value) } },
        gameStates: { type: "array", items: { enum: Object.keys(gameStates) } },
        managementStates: { type: "array", items: { enum: Object.keys(managementLabels) } },
        artifactTypes: { type: "array", items: { enum: Object.keys(artifactTypes) } },
        skillSets: {
          type: "array",
          maxItems: 3,
          items: {
            type: "array",
            items: schema(
              {
                group: { type: "integer", enum: [1, 2, 3] },
                name: { type: "string", minLength: 1, maxLength: 500 },
              },
              ["group", "name"],
            ),
          },
        },
        skills: { type: "array", items: { type: "string" } },
        skillMode: { enum: ["and", "or"] },
        sort: { enum: ["id-asc", "id-desc", "score-asc", "score-desc"] },
      }),
      annotations: { readOnlyHint: true },
      execute: (input: Payload) => request("list", input),
    },
    {
      name: "get_owned_artifact",
      description:
        "個体IDからAFの観測データと保存済みの評価・メモ・分類候補・revisionを取得する。未登録ならnull。",
      inputSchema: schema({ id }, ["id"]),
      annotations: { readOnlyHint: true },
      execute: (input: Payload) => request("get", input),
    },
    {
      name: "update_artifact_review",
      description:
        "指定したAFのローカル評価項目を部分更新する。取得したrevisionを渡す。競合時は再取得する。候補解除はcandidateにnullを指定する。",
      inputSchema: schema(
        { id, expectedRevision: { type: "integer", minimum: 0 }, changes: { ...edits, minProperties: 1 } },
        ["id", "expectedRevision", "changes"],
      ),
      annotations: { readOnlyHint: false },
      execute: (input: Payload) => save(input, false),
    },
  ];
  try {
    for (const tool of tools) {
      Object.assign(tool.annotations, { untrustedContentHint: true });
      await context.registerTool(tool);
    }
    patch({ toolStatus: "WebMCP 接続可能" });
  } catch (error) {
    patch({ toolStatus: "WebMCP登録エラー · " + (error instanceof Error ? error.message : String(error)) });
  }
}

void registerTools();
void loadList();

void loadWeights();
