import { artifactConditionsSchema } from "@gbf/battle/artifactTriggers.js";
import { artifactBattleEffects } from "@gbf/calculator/character/characterArtifact.js";
import { actionKeys, defaultActionSeconds } from "@gbf/battle/battleTime.js";
import { defaultTurnSeconds, readTiming } from "./timing.js";
import { windExample, exampleRates } from "./windExample.js";
import { characterMultiattackMode } from "@gbf/calculator/character/characterMultiattack.js";
import type { BattleState } from "@gbf/battle/battleState.js";
import type { Payload } from "@gbf/ui/payload";
import { battleTools, registerPageTools } from "../shared/calculatorWebMcp.js";
import {
  BATTLE_SETUP_STORAGE_KEY,
  battleSetupStatIssues,
  SIMULATION_MODES,
  applyItem,
  createInitialBattleState,
  migrateTrainingDummyHp,
  serializeBattleSession,
  restoreBattleSession,
} from "@gbf/battle/battleState.js";
import {
  FIGHTER_ACTION_IDS,
  fighterLoadoutFromDeck,
  validateAbilitySelection,
} from "@gbf/calculator/protagonist/protagonistAbilities.js";

import { postCalculation, simulateTurn } from "./simulation.js";
const itemDefinitions: Record<string, Payload> = {
  cure: {
    name: "キュアポーション",
    scope: "single",
    healPercent: 50,
    inventoryKey: "curePotion",
    note: "味方1人を最大HPの50%回復（暫定）",
  },
  all: { potion: "all", name: "オールポーション", scope: "all", healPercent: 35, note: "味方全体を最大HPの35%回復（暫定）" },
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
  if (saved) {
    const setup = JSON.parse(saved);
    migrateTrainingDummyHp(setup);
    return setup;
  }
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

export const example = windExample(window.location.search);
const setup = example?.setup ?? loadSetup();
export const isSpartan = setup.request.deckConfig.protagonist.jobId === "110301";
export const canBloodsip = setup.request.deckConfig.weapons.some((w: Payload) =>
  w.position === "main" && w.weaponId === "1040003100" && w.level >= 120);
export const debuffInputs = [
  { id: "enemyResistance", label: "敵の実効弱体耐性（%）", max: 100, placeholder: "0" },
  { id: "immune", label: "敵の弱体無効（なし0・あり1）", max: 1, placeholder: "0" },
  { id: "bonus", label: "主人公の追加弱体成功率（%）", max: 100, placeholder: "0" },
  { id: "baseAccuracy", label: "命中率・弱体耐性DOWNの基礎成功率（%）", max: 10000, placeholder: "仮定 100" },
  { id: "rainAccuracy", label: "アローレインIIIの基礎成功率（%）", max: 10000, placeholder: "仮定 100" },
  ...(setup.request.deckConfig.weapons.some((w: Payload) => w.position === "main" && w.weaponId === "1040517500")
    ? [{ id: "havenResistance", label: "才賢・弱体耐性DOWNの基礎成功率（%）", max: 10000, placeholder: "共通値" },
       { id: "havenAccuracy", label: "才賢・命中率DOWNの基礎成功率（%）", max: 10000, placeholder: "共通値" }] : []),
  ...(setup.request.deckConfig.weapons.some((w: Payload) => w.position === "main" && w.weaponId === "1040115700" && w.level >= 240)
    ? [{ id: "stackResistance", label: "追討・累積耐性DOWNの基礎成功率（%）", max: 10000, placeholder: "共通値" }] : []),
  { id: "incomingChance", label: "木人の弱体付与率（%）", max: 100, placeholder: "付与なし" },
  { id: "clearEnemy", label: "木人のターン末弱体解除（なし0・1個1）", max: 1, placeholder: "0" },
  ...(setup.request.deckConfig.weapons.some((w: Payload) => w.weaponId === "1040300700" && w.level >= 120)
    ? [{ id: "cleanseChance", label: "暁の結界の発動率（%）", max: 100, placeholder: "抽選なし" }] : []),
];
// Only expose observations the engine can use for this deck. Eligibility is rechecked by the server.
const skipArtifactInputs = new Set(setup.request.deckConfig.characters
  .filter((member: Payload) => member.position === "front" && artifactBattleEffects(member)?.actions?.skipCount)
  .map((member: Payload) => "skip-" + member.slot));
export const weaponInputs = [
  ...(setup.request.enemy.hasModeGauge !== false && setup.request.deckConfig.weapons.some((w: Payload) => w.weaponId === "1040304200" || (w.weaponId === "1040802100" && w.position === "main" && w.level >= 120))
    ? [{ id: "overdriveCapacity", label: "OD開始残量（無補正ダメージ換算）", weaponId: "", max: 1e12, level: 1 }] : []),
  { id: "jitteMultiplierPercent", label: "与力十手・ターン末倍率（%）", weaponId: "1040020400", max: 10000, level: 120 },
  { id: "fanMultiplierPercent", label: "蕣花透扇・1hit倍率（%）", weaponId: "1040122900", max: 10000, level: 120 },
  { id: "fanCapPerHit", label: "蕣花透扇・1hit概算上限", weaponId: "1040122900", max: 10000000, level: 120 },
  { id: "targetHits", label: "稲妻の連撃・全員の合計hit数（空欄で自動）", weaponId: "1040217400", max: 9999, level: 1 },
  ...[0, ...setup.request.deckConfig.characters.filter((c: Payload) => c.position === "front").map((c: Payload) => c.slot)]
    .map(slot => ({ id: "skip-" + slot, label: (slot ? "前衛" + slot : "主人公") + "の攻撃を休む（休む1／攻撃0）",
      weaponId: "1040418200", max: 1, level: 1, sub: true })),
  { id: "enemyCtMax", label: "敵の最大CT", weaponId: "1040423200", max: 99, level: 100 },
  { id: "enemyCt", label: "攻撃開始時の敵CT（固定）", weaponId: "1040423200", max: 99, level: 100 },
  { id: "multistrike", label: "主人公の再攻撃（なし0・あり1）", weaponId: "1040912600", max: 1, level: 1, sub: true },
  { id: "oathmarked", label: "主人公の巧匠の条件（空欄で自動・なし0・あり1）", weaponId: "1040517500", max: 1, level: 1 },
  { id: "thunderstruck", label: "攻撃開始時の感電Lv", weaponId: "1040115700", max: 10, level: 240 },
  { id: "retribution", label: "攻撃開始時の天譴Lv", weaponId: "1040115700", max: 10, level: 250 },
  { id: "burn", label: "ターン末の敵火傷Lv", weaponId: "1040422700", max: 10, level: 150 },
  { id: "crest", label: "主人公の業火の刻印", weaponId: "1040416800", max: 5, level: 120 },
  { id: "crest", label: "主人公の極光の刻印", weaponId: "1040020400", max: 5, level: 120 },
  ...[0, ...setup.request.deckConfig.characters.filter((c: Payload) => c.position === "front").map((c: Payload) => c.slot)]
    .map(slot => ({ id: "extra-" + slot, label: (slot ? "前衛" + slot : "主人公") + "の未再現分の強化数", weaponId: "1040215500", max: 999, level: 1, sub: true })),
  { id: "buffCount", label: "主人公の強化数（合計を指定）", weaponId: "1040215500", max: 999, level: 1, sub: true },
].filter(input => skipArtifactInputs.has(input.id) || input.id === "overdriveCapacity" || setup.request.deckConfig.weapons.some((w: Payload) => w.weaponId === input.weaponId &&
  (w.position === "main" ? (w.level ?? 1) >= input.level : "sub" in input && input.sub && w.level >= 150)));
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
let simulationMode: string = SIMULATION_MODES.normal;

let calculatedMultiattackRates: Payload | null = null,
  rateError = "";
const fighterEnabled = fighterEnabledForSetup();
const battleSaveKey = "gbf-helper-battle-session-v1" + (example ? "-" + example.key : "");

const modeGuidance = {
  normal: "通常：編成に応じて連撃と通常攻撃のクリティカルを抽選します。",
  downside: "比較シナリオ（下振れ）：最低攻撃乱数・既知の確定連撃を使用。総ダメージの厳密な下限ではありません。",
  upside: "比較シナリオ（上振れ）：最高攻撃乱数・可能な最大連撃を使用。総ダメージの厳密な上限ではありません。",
};

function isIlsa(member: Payload) {
  return ["3040456000", "dark-ssr-ilsa-yukata"].includes(member.id);
}

const fixedEnemyMode = setup.request.battleEffects?.enemyInOverdrive ? "1"
  : setup.request.battleEffects?.enemyInBreak ? "break" : "";
let fields: Record<string, string | number> = {
  "enemy-od": fixedEnemyMode || (initialState.enemy.modeBar ? "auto" : ""),
  "enemy-max-hp-setting": initialState.enemy.maxHp,
  "time-mode": example ? "turns" : "actions",
  ...Object.fromEntries(actionKeys.map(key => ["seconds-" + key, defaultActionSeconds[key]])),
  "seconds-per-turn": defaultTurnSeconds(initialState.enemy.name),
  "turn-durations": example?.turnDurations.join(", ") ?? "",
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
    previousSeconds: history.at(-1)?.actionState?.elapsedSeconds ?? 0,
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
export function changeMode(mode: string) {
  if (!actionPending) {
    simulationMode = mode;
    publish();
  }
}
export function consumeItem(...[key, slot]: ["cure", number] | ["all" | "elixir"]) {
  if (!actionPending) commit(applyItem(state, itemDefinitions[key], slot));
}
function commit(nextState: BattleState) {
  if (nextState === state) return;
  history.push(structuredClone(state));
  state = nextState;
  publish();
}

export async function attack(ougiEnabled: boolean, action?: Payload, throughEnd = false) {
  if (setupStatIssues.length || actionPending || state.enemy.hp === 0) return;
  const selectedMode = simulationMode;
  actionPending = true;
  errorMessage = "";
  publish();
  try {
    const last = example && throughEnd && !action ? example.swings.length : state.turn;
    for (let turn = state.turn; turn <= last && state.enemy.hp > 0; turn++) {
      const { next, protagonistResult } = await simulateTurn(
        setup, state, selectedMode, readSettings(), action, ougiEnabled,
      );
      if (protagonistResult) calculatedMultiattackRates = protagonistResult.multiattackRates;
      commit(next);
    }
  } catch (error) {
    errorMessage =
      error instanceof Error ? (error instanceof Error ? error.message : String(error)) : "攻撃計算に失敗しました";
  } finally {
    actionPending = false;
    publish();
  }
}

function readReactionSettings() {
  function rate(id: string, max = 100) {
    const value = fields["reaction-" + id];
    if (value === undefined || value === "") return undefined;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > max) throw Error("被攻撃時の効果は0〜" + max + "で入力してください");
    return n;
  }
  const dodge: Record<number, number> = {};
  for (const member of state.party) {
    const value = rate("dodge-" + member.slot);
    if (value !== undefined) dodge[member.slot] = value;
  }
  return {
    target: fields["reaction-target"] || "auto", dodge, extraCut: rate("cut"),
    counterChance: canBloodsip ? rate("counter") : undefined,
    undauntableChance: isSpartan ? rate("undauntable") : undefined,
    chiDefense: rate("chiDefense"), testudoDefense: rate("testudoDefense"), testudoMaximum: rate("testudoMaximum", 1000),
    passiveAllies: fields["reaction-passive"] === "yes",
  };
}

function readSettings() {
  const timing = readTiming(fields);
  if (!timing) throw Error(fields["time-mode"] === "actions" ? "各演出の秒数は0〜60で入力してください"
    : "各ターンの秒数は0より大きく3600以下で、最大100ターン分を入力してください");
  const enemyMaxHp = Number(fields["enemy-max-hp-setting"]);
  if (!Number.isSafeInteger(enemyMaxHp) || enemyMaxHp < 1) throw new Error("敵最大HPは正の整数で入力してください");
  const characters: Record<string, Payload> = {};
  for (const member of state.party.slice(1)) {
    const manual = characterMultiattackMode(member.id) === "manual";
    const da = manual ? fields[`da-${member.slot}`] ?? "" : "",
      ta = manual ? fields[`ta-${member.slot}`] ?? "" : "";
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
  if (example) characters[1].rates = exampleRates(example.swings[state.turn - 1] ?? 1);
  const debuffSettings: Record<string, number> = {};
  for (const { id, label, max } of debuffInputs) {
    const value = fields["debuff-" + id];
    if (value === undefined || value === "") continue;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > max || (max === 1 && !Number.isInteger(n)))
      throw Error(label + "は0〜" + max + "で入力してください");
    debuffSettings[id] = n;
  }
  const weaponSkillState: Record<string, number | boolean | number[] | Record<string, number>> = {};
  const skipAttackSlots: number[] = [];
  const additionalBuffs: Record<string, number> = {};
  for (const { id, label, max } of weaponInputs) {
    const value = fields["weapon-" + id];
    if (value === undefined || value === "") continue;
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0 || n > max) throw Error(label + "は0〜" + max + "の整数で入力してください");
    if ((id.endsWith("MultiplierPercent") || id === "fanCapPerHit" || id === "overdriveCapacity") && !n) throw Error(label + "は1以上で入力してください");
    if (id.startsWith("skip-")) {
      if (n === 1) skipAttackSlots.push(Number(id.slice(5)));
    } else if (id.startsWith("extra-")) additionalBuffs[id.slice(6)] = n;
    else weaponSkillState[id] = id === "oathmarked" || id === "multistrike" ? n === 1 : n;
  }
  if (!!weaponSkillState.fanMultiplierPercent !== !!weaponSkillState.fanCapPerHit)
    throw Error("蕣花透扇は1hit倍率と概算上限を両方入力してください");
  if (skipAttackSlots.length) weaponSkillState.skipAttackSlots = skipAttackSlots;
  if (Object.keys(additionalBuffs).length) weaponSkillState.additionalBuffs = additionalBuffs;
  const inputs = Object.entries(fields).filter(([id, value]) => id.startsWith("af-test-") && value !== "");
  const artifactConditions = artifactConditionsSchema.safeParse(Object.fromEntries(inputs.map(([id, value]) => [id.slice(8), Number(value)])));
  if (!artifactConditions.success) throw Error("AF検証条件の数値を確認してください。確率は0～100%、ダメージと経験値は0以上の整数です。");
  return {
    characters,
    ...(inputs.length ? { artifactConditions: artifactConditions.data } : {}),
    reactionSettings: readReactionSettings(),
    ...(Object.keys(debuffSettings).length ? { debuffSettings } : {}),
    ...(Object.keys(weaponSkillState).length ? { weaponSkillState } : {}),
    ...timing,
    ...(fields["enemy-od"] === "auto" ? {} : {
      enemyInOverdrive: fields["enemy-od"] === "1", enemyInBreak: fields["enemy-od"] === "break",
    }),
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
  if (initialState.party.some(m => m.af?.quirk === "mallet") || initialState.reserves?.some(m => m.af?.quirk === "mallet")) {
    const fresh = createInitialBattleState(setup);
    fresh.enemy.maxHp = fresh.enemy.hp = initialState.enemy.maxHp;
    state = fresh;
  } else state = structuredClone(initialState);
  history = [];
  fields = { ...fields, "enemy-max-hp-setting": state.enemy.maxHp };
  errorMessage = "";
  publish();
}
export function changeField(id: string, value: string) {
  const timing = id === "time-mode" || id.startsWith("seconds-") || id === "turn-durations";
  const openingRates = state.turn === 1 && /^(da|ta)-\d+$/.test(id);
  if (actionPending || (state.events.length && !timing && !id.startsWith("af-test-") && !openingRates && id !== "enemy-od" && !id.startsWith("reaction-") && !debuffInputs.some(input => id === "debuff-" + input.id) && !weaponInputs.some(input => id === "weapon-" + input.id))) return;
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
    fields["time-mode"] = restored.settings.actionSeconds ? "actions" : "turns";
    for (const key of actionKeys)
      fields["seconds-" + key] = (restored.settings.actionSeconds ?? defaultActionSeconds)[key];
    fields["turn-durations"] = restored.settings.turnDurations?.join(", ") ?? "";
    fields["enemy-od"] = restored.settings.enemyInBreak ? "break" : restored.settings.enemyInOverdrive ? "1"
      : restored.settings.enemyInOverdrive === false ? "" : state.enemy.modeBar ? "auto" : fixedEnemyMode;
    for (const key of Object.keys(artifactConditionsSchema.shape))
      fields["af-test-" + key] = restored.settings.artifactConditions?.[key] ?? "";
    const reaction = restored.settings.reactionSettings;
    fields["reaction-target"] = reaction?.target ?? "auto";
    fields["reaction-passive"] = reaction?.passiveAllies ? "yes" : "";
    fields["reaction-counter"] = reaction?.counterChance ?? "";
    fields["reaction-undauntable"] = reaction?.undauntableChance ?? "";
    fields["reaction-cut"] = reaction?.extraCut ?? "";
    for (const key of ["chiDefense", "testudoDefense", "testudoMaximum"]) fields["reaction-" + key] = reaction?.[key] ?? "";
    for (const m of state.party) fields["reaction-dodge-" + m.slot] = reaction?.dodge?.[m.slot] ?? "";
    for (const { id } of debuffInputs) fields["debuff-" + id] = restored.settings.debuffSettings?.[id] ?? "";
    for (const { id } of weaponInputs) {
      const observed = restored.settings.weaponSkillState;
      const value = id.startsWith("skip-") ? (observed?.skipAttackSlots?.includes(Number(id.slice(5))) ? 1 : "")
        : id.startsWith("extra-") ? observed?.additionalBuffs?.[id.slice(6)] : observed?.[id];
      fields["weapon-" + id] = typeof value === "boolean" ? Number(value) : value ?? "";
    }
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
