import {
  CALCULATOR_PROFILES_STORAGE_KEY,
  parseCalculatorProfiles,
  serializeCalculatorFormation,
  parseCalculatorFormation,
  nextPartyName,
  formationFileName,
} from "../../../packages/storage/calculator-state-storage.js?v=15";

export function nextSettingName(names) {
  let max = 0;
  for (const name of names) {
    const match = /^setting_(\d+)$/i.exec(name);
    if (match && Number.isSafeInteger(Number(match[1]))) max = Math.max(max, Number(match[1]));
  }
  return "setting_" + (max + 1);
}

// Keep the original browser collection intact. A marker prevents deleted files from
// being recreated on the next visit, even after a partially completed migration.
export async function migrateBrowserProfiles(storage, api, names) {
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
      const match = names.find((n) => n.toLowerCase() === name.toLowerCase());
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

function download(data, name) {
  const content = JSON.stringify(JSON.parse(data), null, 2);
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(new Blob([content], { type: "application/json" }));
  anchor.download = formationFileName(name, []);
  anchor.click();
  URL.revokeObjectURL(anchor.href);
}

export function createProfileManager() {
  const listeners = new Set();
  let state = { name: "", names: [], selected: "", open: false, message: "", error: false, ready: false };
  function set(patch) {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  }
  const get = () => state;
  const subscribe = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return { get, subscribe, set };
}
export const profiles = { profile: createProfileManager(), setting: createProfileManager() };

export function bindProfiles({ kind, postJson, serialize, parse, apply, confirmAction, reset }) {
  const formation = kind === "formations";
  const label = formation ? "編成" : "環境設定";
  const { set, get } = profiles[formation ? "profile" : "setting"];
  const api = (action, fields = {}) => postJson("/api/calculator-profiles", { kind, action, ...fields });
  const nextName = (names = get().names) =>
    formation ? nextPartyName(names.map((name) => ({ name }))) : nextSettingName(names);
  const status = (message, error = false) => set({ message, error });
  async function run(action) {
    try {
      await action();
    } catch (error) {
      status(error instanceof SyntaxError ? "JSONの形式が正しくありません" : error.message, true);
    }
  }
  async function refresh(migrate = false) {
    const { names } = await api("list");
    if (formation && migrate) await migrateBrowserProfiles(localStorage, api, names);
    const name = get().name || nextName(names);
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
    async function write(revision) {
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
  async function selectedAction(remove) {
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
    importJson: (file) =>
      run(async () => {
        if (!file) return;
        if (!/\.json$/i.test(file.name) || file.size > 1048576)
          throw Error("1 MiB以下の" + label + "JSONを選択してください");
        apply(parse(await file.text()));
        set({ name: nextName() });
        status(label + "を取り込みました");
      }),
  });
  void run(() => refresh(true)).finally(() => set({ ready: true }));
  return () => {
    set({ name: nextName() });
    status(label + "を初期値に戻しました");
  };
}
