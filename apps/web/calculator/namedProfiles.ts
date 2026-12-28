import type { Payload } from "@gbf/ui/payload";
import { downloadBlob } from "@gbf/ui/download";
import {
  CALCULATOR_PROFILES_STORAGE_KEY,
  CALCULATOR_FORMATION_STORAGE_KEY,
  CALCULATOR_ENVIRONMENT_STORAGE_KEY,
  parseCalculatorProfiles,
  serializeCalculatorFormation,
  parseCalculatorFormation,
  nextPartyName,
  formationFileName,
} from "@gbf/storage/calculatorStateStorage.js";

export function nextSettingName(names: string[]) {
  let max = 0;
  for (const name of names) {
    const match = /^setting_(\d+)$/i.exec(name);
    if (match && Number.isSafeInteger(Number(match[1]))) max = Math.max(max, Number(match[1]));
  }
  return "setting_" + (max + 1);
}

// Keep the original browser collection intact. A marker prevents deleted files from
// being recreated on the next visit, even after a partially completed migration.
export async function migrateBrowserProfiles(
  storage: Storage,
  api: (action: string, fields?: Payload) => Promise<Payload>,
  names: string[],
) {
  const original = storage.getItem(CALCULATOR_PROFILES_STORAGE_KEY);
  if (!original) return 0;
  let copied = 0;
  for (const profile of parseCalculatorProfiles(original)) {
    const key = CALCULATOR_PROFILES_STORAGE_KEY + ":copied:" + profile.id;
    if (storage.getItem(key)) continue;
    const data = serializeCalculatorFormation(profile.formation);
    let base = formationFileName(profile.name, [])
      .slice(0, -5)
      .replace(/[\x00-\x1f]/g, "_")
      .replace(/[. ]+$/, "");
    if (!base || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(base)) base = "_" + base;
    let name = base;
    for (let i = 2; ; i++) {
      const match = names.find((n: string) => n.toLowerCase() === name.toLowerCase());
      if (!match) {
        await api("save", { name, data });
        names.push(name);
        copied++;
        break;
      }
      const saved = await api("load", { name: match });
      if (serializeCalculatorFormation(parseCalculatorFormation(saved.data)) === data) break;
      const suffix = "_" + i;
      name = base.slice(0, 80 - suffix.length) + suffix;
    }
    storage.setItem(key, name);
  }
  return copied;
}

function download(data: string, name: string) {
  const content = JSON.stringify(JSON.parse(data), null, 2);
  downloadBlob(new Blob([content], { type: "application/json" }), formationFileName(name, []));
}

export function createProfileManager(storageKey: string) {
  const nameKey = storageKey + ":name";
  const listeners = new Set<() => void>();
  let state = {
    name: "",
    names: [] as string[],
    selected: "",
    open: false,
    message: "",
    error: false,
    ready: false,
  };
  function set(patch: Partial<typeof state> & Record<string, unknown>) {
    if (patch.name !== undefined && state.name !== patch.name) {
      try {
        if (patch.name) localStorage.setItem(nameKey, patch.name);
        else localStorage.removeItem(nameKey);
      } catch {
        // A full or disabled browser store must not block editing or saving a named file.
      }
    }
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  }
  const get = () => state;
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  function restoredName() {
    const saved = localStorage.getItem(storageKey);
    if (!saved) return {};
    return { saved, name: localStorage.getItem(nameKey) };
  }
  return { get, subscribe, set, restoredName };
}
export const profiles = {
  profile: createProfileManager(CALCULATOR_FORMATION_STORAGE_KEY),
  setting: createProfileManager(CALCULATOR_ENVIRONMENT_STORAGE_KEY),
};

interface ProfileBindings<T> {
  kind: "formations" | "settings";
  postJson: typeof import("./services/http.js").postJson;
  serialize: () => string;
  parse: (data: string) => T;
  apply: (data: T) => void;
  confirmAction: typeof import("./Profiles").confirmFormationAction;
  reset: () => void;
}

export function bindProfiles<T>({
  kind,
  postJson,
  serialize,
  parse,
  apply,
  confirmAction,
  reset,
}: ProfileBindings<T>) {
  const formation = kind === "formations";
  const label = formation ? "編成" : "環境設定";
  const { set, get, restoredName } = profiles[formation ? "profile" : "setting"];
  const api = (action: string, fields = {}) => postJson("/api/calculator-profiles", { kind, action, ...fields });
  const nextName = (names = get().names) =>
    formation ? nextPartyName(names.map((name) => ({ name }))) : nextSettingName(names);
  const status = (message: string, error = false) => set({ message, error });
  async function run(action: () => Promise<void> | void) {
    try {
      await action();
    } catch (error) {
      status(
        error instanceof SyntaxError
          ? "JSONの形式が正しくありません"
          : error instanceof Error
            ? error.message
            : String(error),
        true,
      );
    }
  }
  async function initialName(names: string[]) {
    const { saved, name } = restoredName();
    if (name || !saved) return name;
    // Older autosaves had no separate name. Never load a file over current edits.
    if (formation) {
      const deck = parseCalculatorFormation(saved).deckConfig;
      if ("name" in deck && typeof deck.name === "string" && names.includes(deck.name)) return deck.name;
    }
    if (names.length === 1) {
      const candidate = await api("load", { name: names[0] });
      if (candidate.data === saved) return names[0];
    }
  }
  async function refresh(migrate = false) {
    const { names } = await api("list");
    if (formation && migrate) await migrateBrowserProfiles(localStorage, api, names);
    const restored = migrate ? await initialName(names).catch(() => undefined) : undefined;
    const name = get().name || restored || nextName(names);
    set({ names, name, selected: names.includes(name) ? name : (names[0] ?? "") });
    status("保存済み " + names.length + "件");
  }
  async function save() {
    const data = serialize();
    await refresh();
    const name =
      get()
        .name.trim()
        .replace(/\.json$/i, "")
        .trim() || nextName();
    const existing = get().names.find((entry) => entry.toLowerCase() === name.toLowerCase());
    async function write(revision?: string) {
      const target = existing ?? name;
      await api("save", { name: target, data, revision });
      set({ name: target });
      await refresh();
      status("「" + target + "」を保存しました");
    }
    if (!existing) return write();
    const { revision } = await api("load", { name: existing });
    confirmAction(
      label + "の上書き",
      "保存済みの" + label + "「" + existing + "」を現在の内容で上書きしますか？",
      "上書き",
      () => run(() => write(revision)),
    );
  }
  async function selectedAction(remove: boolean) {
    const name = get().selected;
    const { data, revision } = await api("load", { name });
    if (!get().open || get().selected !== name) return;
    if (!remove) {
      apply(parse(data));
      set({ name, open: false });
      status("「" + name + "」を読み込みました");
      return;
    }
    confirmAction(
      label + "の削除",
      "保存済みの" + label + "「" + name + "」を削除しますか？\nこの操作は元に戻せません。",
      "削除",
      () =>
        run(async () => {
          await api("delete", { name, revision });
          if (get().name === name) set({ name: "" });
          await refresh();
          status("「" + name + "」を削除しました");
        }),
    );
  }
  set({
    reset,
    save: () => run(save),
    openPicker: () =>
      run(async () => {
        await refresh();
        set({ open: true });
      }),
    load: () => run(() => selectedAction(false)),
    remove: () => run(() => selectedAction(true)),
    exportJson: () => run(() => download(serialize(), get().name.trim() || nextName())),
    importJson: (file: File) =>
      run(async () => {
        if (!file) return;
        if (!/\.json$/i.test(file.name) || file.size > 1048576)
          throw Error("1 MiB以下の" + label + "JSONを選択してください");
        apply(parse(await file.text()));
        set({ name: file.name.slice(0, -5).trim().slice(0, 80) || nextName() });
        status(label + "を取り込みました");
      }),
  });
  void run(() => refresh(true)).finally(() => set({ ready: true }));
  return () => {
    set({ name: nextName() });
    status(label + "を初期値に戻しました");
  };
}
