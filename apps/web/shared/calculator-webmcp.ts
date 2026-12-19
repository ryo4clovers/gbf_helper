import type { Payload } from "@gbf/ui/payload";
import { EMPTY_INPUT_SCHEMA, READ_ONLY_ANNOTATIONS, registerTool } from "@gbf/ui/webmcp";

export function registerCalculatorWebMcpTools({
  modelContext,
  getCalculatorState,
  calculateCurrentSetup,
  onRegistrationError = () => undefined,
}: {
  modelContext?: WebModelContext;
  getCalculatorState: () => unknown;
  calculateCurrentSetup: () => unknown;
  onRegistrationError?: (error: unknown) => void;
}) {
  if (typeof modelContext?.registerTool !== "function") return false;

  registerTool(
    modelContext,
    {
      name: "get_calculator_state",
      title: "現在の計算機状態を取得",
      description:
        "画面で最後に正常計算された編成、敵条件、環境設定と計算結果を読み取る。画面や保存データは変更しない。",
      inputSchema: EMPTY_INPUT_SCHEMA,
      annotations: READ_ONLY_ANNOTATIONS,
      execute: async () => getCalculatorState(),
    },
    onRegistrationError,
  );

  registerTool(
    modelContext,
    {
      name: "calculate_current_setup",
      title: "現在の編成を再計算",
      description:
        "画面で最後に正常計算された条件を使い、通常攻撃ダメージを再計算して返す。画面や保存データは変更しない。",
      inputSchema: EMPTY_INPUT_SCHEMA,
      annotations: READ_ONLY_ANNOTATIONS,
      execute: async () => calculateCurrentSetup(),
    },
    onRegistrationError,
  );

  return true;
}

// Page adapters only pass read operations. No arbitrary HTTP endpoint or write action is exposed.
export function readTool(
  name: string,
  description: string,
  execute: (input: Payload) => unknown,
  properties = {},
  required: string[] = [],
) {
  return {
    name,
    description,
    inputSchema: { type: "object", properties, required, additionalProperties: false },
    annotations: { ...READ_ONLY_ANNOTATIONS, idempotentHint: true as boolean, untrustedContentHint: true },
    execute: async (input = {}) => structuredClone(await execute(input)),
  };
}

export function registerPageTools(
  tools: ReturnType<typeof readTool>[],
  modelContext = document.modelContext ?? navigator.modelContext,
) {
  if (typeof modelContext?.registerTool !== "function") return;
  for (const tool of tools) registerTool(modelContext, tool, (error: unknown) => console.warn(tool.name, error));
}

export function profileTools(
  postJson: (url: string, body: unknown) => Promise<Payload>,
  previewDefense: (defense: number) => unknown,
) {
  const kind = { type: "string", enum: ["formations", "settings"] };
  const request = (action: string, kind: string, name?: string) => {
    if (!["formations", "settings"].includes(kind)) throw Error("保存種別を指定してください");
    return postJson("/api/calculator-profiles", { action, kind, name });
  };
  return [
    readTool(
      "list_saved_profiles",
      "保存済みの編成（formations）または環境設定（settings）の名前一覧を取得する。",
      ({ kind }) => request("list", kind),
      { kind },
      ["kind"],
    ),
    readTool(
      "get_saved_profile",
      "指定した保存済み編成または環境設定のJSONを取得する。画面に適用しない。名前は拡張子なし。",
      async ({ kind, name }) => JSON.parse((await request("load", kind, name)).data),
      { kind, name: { type: "string", minLength: 1, maxLength: 80 } },
      ["kind", "name"],
    ),
    readTool(
      "preview_enemy_defense",
      "最後に計算した編成で敵防御値だけを変え、通常攻撃の試算と元の結果を比較する。",
      ({ defense }) => {
        if (!Number.isFinite(defense) || defense < 0.001) throw Error("敵防御値が不正です");
        return previewDefense(defense);
      },
      { defense: { type: "number", minimum: 0.001 } },
      ["defense"],
    ),
  ];
}

export function artifactViewTools(getView: () => Payload, getArtifact: (id: string) => Promise<Payload>) {
  return [
    readTool(
      "get_artifact_view",
      "AF管理で表示中の絞り込み、ページ、一覧、選択中のID、未保存変更の有無を取得する。",
      getView,
    ),
    readTool(
      "compare_owned_artifacts",
      "所持AFを2〜10件指定し、スキル・評価・配点内訳を先頭の個体と比較する。未登録はmissingで返す。",
      async ({ ids }) => {
        if (
          !Array.isArray(ids) ||
          ids.length < 2 ||
          ids.length > 10 ||
          new Set(ids).size !== ids.length ||
          ids.some((id) => typeof id !== "string" || !/^[1-9][0-9]*$/.test(id))
        )
          throw Error("異なるAF個体IDを2〜10件指定してください");
        const records = await Promise.all(ids.map(getArtifact));
        const first = records[0];
        return records.map((record, i) => {
          if (!record) return { id: ids[i], missing: true };
          const { artifact, skills, rating, candidate, score, scoreRevision, observedAt } = record;
          const delta = first && first.scoreRevision === scoreRevision ? score.total - first.score.total : null;
          return {
            id: ids[i],
            name: artifact.name,
            skills,
            rating,
            candidate,
            score,
            scoreRevision,
            observedAt,
            delta,
          };
        });
      },
      {
        ids: {
          type: "array",
          minItems: 2,
          maxItems: 10,
          uniqueItems: true,
          items: { type: "string", pattern: "^[1-9][0-9]*$" },
        },
      },
      ["ids"],
    ),
  ];
}

export function battleTools(
  snapshot: () => Payload,
  simulate: (
    before: import("@gbf/battle/battle-state.js").BattleState,
    mode: string,
    settings: Payload,
    action: Payload | undefined,
    ougi: boolean,
  ) => Promise<{ next: Payload }>,
) {
  const modes = ["downside", "normal", "upside"];
  const tools = [
    readTool(
      "get_battle_state",
      "戦闘のターン、敵と味方のHP、ゲージ、効果、警告、直近30件のログを取得する。",
      () => {
        const { state, ...context } = snapshot();
        return {
          ...context,
          state: { ...state, events: state.events.slice(0, 30) },
          eventCount: state.events.length,
        };
      },
    ),
    readTool(
      "preview_battle_turn",
      "現在の戦闘を進めず、攻撃1ターンを試算する。通常は抽選、下振れはdownside、上振れはupside。省略時は画面のモード、奥義OFF。",
      async ({ mode, ougiEnabled = false }) => {
        const context = snapshot();
        if (context.status !== "ready") return { status: context.status, issues: context.issues };
        const selected = mode ?? context.mode;
        if (!modes.includes(selected) || typeof ougiEnabled !== "boolean") throw Error("戦闘条件が不正です");
        const before = structuredClone(context.state);
        const { next } = await simulate(before, selected, context.settings, undefined, ougiEnabled);
        return {
          status: "preview",
          mode: selected,
          ougiEnabled,
          turn: before.turn,
          enemyHpLost: before.enemy.hp - next.enemy.hp,
          enemy: next.enemy,
          party: next.party,
          warnings: next.warnings ?? [],
          events: next.events.slice(0, next.events.length - before.events.length),
        };
      },
      { mode: { type: "string", enum: modes }, ougiEnabled: { type: "boolean" } },
    ),
  ];
  tools[1].annotations.idempotentHint = false;
  return tools;
}
