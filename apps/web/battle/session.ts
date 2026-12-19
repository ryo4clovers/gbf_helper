import type { BattleState } from "@gbf/battle/battle-state.js";
import type { Payload } from "@gbf/ui/payload";
import { battleTools, registerPageTools } from "../shared/calculator-webmcp.js";
import {
  BATTLE_SETUP_STORAGE_KEY,
  battleSetupStatIssues,
  SIMULATION_MODES,
  applyItem,
  createInitialBattleState,
  selectPartyMember,
  serializeBattleSession,
  restoreBattleSession,
} from "@gbf/battle/battle-state.js";
import {
  FIGHTER_ACTION_IDS,
  fighterLoadoutFromDeck,
  validateAbilitySelection,
} from "@gbf/calculator/protagonist/protagonist-abilities.js";

import { postCalculation, simulateTurn } from "./simulation.js";
const itemDefinitions: Record<string, Payload> = {
  cure: {
    name: "キュアポーション",
    scope: "single",
    healPercent: 50,
    inventoryKey: "curePotion",
    note: "選択中の味方を最大HPの50%回復（暫定）",
  },
  all: { name: "オールポーション", scope: "all", healPercent: 35, note: "味方全体を最大HPの35%回復（暫定）" },
  elixir: {
    name: "エリクシール",
    scope: "all",
    healPercent: 100,
    fullHeal: true,
    fullCharge: true,
    note: "味方全体を全回復し奥義ゲージを100%にする（暫定）",
  },
};

function loadSetup() {
  const saved = sessionStorage.getItem(BATTLE_SETUP_STORAGE_KEY);
  if (saved) return JSON.parse(saved);
  return {
    schemaVersion: 1,
    enemyMaxHp: 1_000_000,
    request: {
      schemaVersion: 1,
      deckConfig: {
        schemaVersion: 1,
        format: "gbf-helper-calculator-deck",
        protagonist: { elementCode: "1", jobNameHint: "主人公", attackOverride: 1, hpOverride: 1 },
        weapons: [],
        summons: [],
        characters: [],
      },
      enemy: { name: "敵", elementCode: "4", defense: 10 },
      modifiers: {},
      random: { minimum: 0.95, maximum: 1.05, step: 0.001 },
    },
  };
}

const setup = loadSetup();
// Missing choices in old battle setups mean empty free slots, never all abilities.
if (setup.request.deckConfig.protagonist.abilityIds === undefined)
  setup.request.deckConfig.protagonist.abilityIds = [];
let jobAbilityConfig,
  errorMessage = "";
try {
  const response = await fetch("/api/catalog/jobs");
  if (!response.ok) throw new Error("ジョブのアビリティ情報を取得できませんでした");
  const catalog = await response.json();
  jobAbilityConfig = catalog.jobs.find(
    (job: Payload) => job.jobId === setup.request.deckConfig.protagonist.jobId,
  )?.abilities;
} catch (error) {
  errorMessage = error instanceof Error ? error.message : String(error);
}
const setupStatIssues = battleSetupStatIssues(setup.request.deckConfig);
try {
  validateAbilitySelection(setup.request.deckConfig.protagonist, jobAbilityConfig);
} catch (error) {
  setupStatIssues.push(error instanceof Error ? error.message : String(error));
}
const formationFighterLoadout = fighterLoadoutFromDeck(setup.request.deckConfig.protagonist) ?? [];
const protagonistAbilities = jobAbilityConfig
  ? [
      ...jobAbilityConfig.fixed.map((a: Payload) => ({
        ...a,
        engineId: fighterEnabledForSetup() ? "weapon-burst" : undefined,
      })),
      ...Array.from({ length: jobAbilityConfig.freeSlots }, (_, slot) => {
        const id = setup.request.deckConfig.protagonist.abilityIds[slot];
        const a = jobAbilityConfig.candidates.find((a: Payload) => a.id === id);
        return a
          ? { ...a, engineId: fighterEnabledForSetup() ? FIGHTER_ACTION_IDS[id] : undefined }
          : { name: "未装備", battleStatus: "未装備" };
      }),
    ]
  : [{ name: "候補未登録", battleStatus: "戦闘効果未実装" }];
function fighterEnabledForSetup() {
  return (
    ["100501", "origin1-fighter-origin"].includes(setup.request.deckConfig.protagonist.jobId) &&
    setup.request.deckConfig.protagonist.jobLevel === 50
  );
}
if (!setup.initialHpResolved) {
  setupStatIssues.push("開始時HPの補正が未計算です。編成画面から「戦闘シミュレート」を開き直してください。");
}
if (
  setup.request.deckConfig.characters.some(
    (c: Payload) => c.position === "front" && !Number.isSafeInteger(setup.characterMaxHp?.[c.slot]),
  )
) {
  setupStatIssues.push("戦闘最大HPが未計算です。編成画面から「戦闘シミュレーション」を開き直してください。");
}
// Single-hit actor selection is not the battle's protagonist.
delete setup.request.attacker;
delete setup.request.battleEffects;
delete setup.request.mythicalLancerLevel;
const initialState = createInitialBattleState(setup);
let state: BattleState = structuredClone(initialState);
let history: BattleState[] = [];
let actionPending = false;
let simulationMode: string = SIMULATION_MODES.downside;

let calculatedMultiattackRates: Payload | null = null,
  rateError = "";
const fighterEnabled = fighterEnabledForSetup();
const battleSaveKey = "gbf-helper-battle-session-v1";

const modeGuidance = {
  normal: "通常：連撃と通常攻撃のクリティカルを抽選。キャラの実効DA/TA率は追加設定が必要です。",
  downside: "比較シナリオ（下振れ）：最低攻撃乱数・既知の確定連撃を使用。総ダメージの厳密な下限ではありません。",
  upside: "比較シナリオ（上振れ）：最高攻撃乱数・可能な最大連撃を使用。総ダメージの厳密な上限ではありません。",
};

function isIlsa(member: Payload) {
  return ["3040456000", "dark-ssr-ilsa-yukata"].includes(member.id);
}

let fields: Record<string, string | number> = {
  "enemy-max-hp-setting": initialState.enemy.maxHp,
  "seconds-per-turn": 15,
};
const listeners = new Set<() => void>();
function snapshot() {
  return {
    state,
    fields,
    actionPending,
    simulationMode,
    calculatedMultiattackRates,
    rateError,
    error: setupStatIssues.join("\n") || errorMessage,
    canUndo: history.length > 0,
    canRestore: !!sessionStorage.getItem(battleSaveKey),
  };
}
let view = snapshot();
function publish() {
  view = snapshot();
  for (const notify of listeners) notify();
}
export const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => listeners.delete(notify);
};
export const getSnapshot = () => view;
export {
  setup,
  setupStatIssues,
  formationFighterLoadout,
  protagonistAbilities,
  fighterEnabled,
  modeGuidance,
  isIlsa,
  itemDefinitions,
};
export function select(id: string) {
  if (!actionPending) {
    state = selectPartyMember(state, id);
    publish();
  }
}
export function changeMode(mode: string) {
  if (!actionPending) {
    simulationMode = mode;
    publish();
  }
}
export function consumeItem(key: string) {
  if (!actionPending) commit(applyItem(state, itemDefinitions[key]));
}
function commit(nextState: BattleState) {
  if (nextState === state) return;
  history.push(structuredClone(state));
  state = nextState;
  publish();
}

export async function attack(ougiEnabled: boolean, action?: Payload) {
  if (setupStatIssues.length || actionPending || state.enemy.hp === 0) return;
  const selectedMode = simulationMode;
  actionPending = true;
  errorMessage = "";
  publish();
  try {
    const { next, protagonistResult } = await simulateTurn(
      setup,
      state,
      selectedMode,
      readSettings(),
      action,
      ougiEnabled,
    );
    if (protagonistResult) calculatedMultiattackRates = protagonistResult.multiattackRates;
    commit(next);
  } catch (error) {
    errorMessage =
      error instanceof Error ? (error instanceof Error ? error.message : String(error)) : "攻撃計算に失敗しました";
  } finally {
    actionPending = false;
    publish();
  }
}

function readSettings() {
  const enemyMaxHp = Number(fields["enemy-max-hp-setting"]);
  if (!Number.isSafeInteger(enemyMaxHp) || enemyMaxHp < 1) throw new Error("敵最大HPは正の整数で入力してください");
  const characters: Record<string, Payload> = {};
  for (const member of state.party.slice(1)) {
    const da = fields[`da-${member.slot}`] ?? "",
      ta = fields[`ta-${member.slot}`] ?? "";
    if ((da === "") !== (ta === "")) throw new Error(`${member.name}のDA率・TA率を両方入力してください`);
    const artifact = fields[`artifact-${member.slot}`] ?? "";
    characters[member.slot] = {
      ...(da === ""
        ? {}
        : { rates: { doubleAttackRatePercent: Number(da), tripleAttackRatePercent: Number(ta) } }),
      ...(artifact === ""
        ? {}
        : {
            artifactStartBuffs: {
              attackUp: artifact === "attack" || artifact === "both",
              damageCapUp: artifact === "cap" || artifact === "both",
            },
          }),
    };
  }
  return {
    characters,
    secondsPerTurn: Number(fields["seconds-per-turn"]),
    ...(fighterEnabled ? { fighterLoadout: formationFighterLoadout } : {}),
  };
}

export function undo() {
  if (!actionPending && history.length) {
    state = history.pop()!;
    errorMessage = "";
    publish();
  }
}
export function reset() {
  if (actionPending) return;
  state = structuredClone(initialState);
  history = [];
  fields = { ...fields, "enemy-max-hp-setting": state.enemy.maxHp };
  errorMessage = "";
  publish();
}
export function changeField(id: string, value: string) {
  if (actionPending || state.events.length) return;
  fields = { ...fields, [id]: value };
  if (id === "enemy-max-hp-setting") {
    const hp = Number(value);
    if (!Number.isSafeInteger(hp) || hp < 1) errorMessage = "敵最大HPは正の整数で入力してください";
    else {
      initialState.enemy.maxHp = initialState.enemy.hp = hp;
      state = { ...state, enemy: { ...state.enemy, maxHp: hp, hp } };
      history = [];
      errorMessage = "";
    }
  }
  publish();
}
export function save() {
  try {
    sessionStorage.setItem(
      battleSaveKey,
      serializeBattleSession(setup, state, history, readSettings(), simulationMode),
    );
    errorMessage = "";
  } catch (error) {
    errorMessage = error instanceof Error ? error.message : String(error);
  }
  publish();
}
export function restore() {
  try {
    const restored = restoreBattleSession(sessionStorage.getItem(battleSaveKey), setup, initialState);
    state = restored.state;
    history = restored.history;
    simulationMode = restored.mode;
    initialState.enemy.maxHp = initialState.enemy.hp = state.enemy.maxHp;
    fields = {};
    fields["enemy-max-hp-setting"] = state.enemy.maxHp;
    fields["seconds-per-turn"] = restored.settings.secondsPerTurn;
    for (const [slot, settings] of Object.entries<Payload>(restored.settings.characters ?? {})) {
      fields[`da-${slot}`] = settings.rates?.doubleAttackRatePercent ?? "";
      fields[`ta-${slot}`] = settings.rates?.tripleAttackRatePercent ?? "";
      const b = settings.artifactStartBuffs;
      fields[`artifact-${slot}`] = !b
        ? ""
        : b.attackUp && b.damageCapUp
          ? "both"
          : b.attackUp
            ? "attack"
            : b.damageCapUp
              ? "cap"
              : "none";
    }

    errorMessage = "";
  } catch (error) {
    errorMessage = error instanceof Error ? error.message : String(error);
  }
  publish();
}
void postCalculation(setup.request)
  .then((result) => {
    calculatedMultiattackRates ??= result.multiattackRates;
  })
  .catch((error) => {
    rateError = error instanceof Error ? error.message : String(error);
  })
  .finally(publish);
registerPageTools(
  battleTools(
    () => {
      const issues = [...setupStatIssues];
      let settings;
      try {
        settings = readSettings();
      } catch (error) {
        issues.push(error instanceof Error ? error.message : String(error));
      }
      const status = actionPending
        ? "busy"
        : issues.length
          ? "not-ready"
          : state.enemy.hp === 0
            ? "finished"
            : "ready";
      return { status, issues, mode: simulationMode, settings, state };
    },
    (before, mode, settings, action, ougi) => simulateTurn(setup, before, mode, settings, action, ougi),
  ),
);
