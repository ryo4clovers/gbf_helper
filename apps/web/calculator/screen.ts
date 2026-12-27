import type { localMetrics } from "./computeLocalMetrics";
import { useSyncExternalStore } from "react";

const fields = {
  "player-rank": "1",
  "random-min": "0.95",
  "random-max": "1.05",
  "random-step": "0.001",
  "enemy-element": "1",
  "enemy-defense": "10",
  enemyBountyLevel: "0", enemyBlinded: "", enemyCharmed: "", flare: "",
  "enemy-preset": "old-training-dummy",
  "enemy-name": "オールド・木人",
  "protagonist-hp-percent": "100",
};
type Field = keyof typeof fields;
type Screen = {
  fields: typeof fields;
  busy: boolean;
  openingBattle: boolean;
  warning: string;
  message: string;
  error: boolean;
  persistence: string;
  persistenceError: boolean;
  prediction?: { normal: string; advantage: string; note: string };
  details?: { model: string; patterns: string; rows: string[][]; notices: string[] };
  metrics?: ReturnType<typeof localMetrics>;
  weapon: boolean;
  lb: boolean;
  weaponNote: string;
  lbNote: string;
  weaponEnabled: boolean;
  lbEnabled: boolean;
  actions?: {
    calculate: () => void;
    openBattle: () => void;
    schedulePersistence: () => void;
    toggle: (key: "weapon" | "lb", value: boolean) => void;
  };
};
let state: Screen = {
  fields,
  busy: false,
  openingBattle: false,
  warning: "",
  message: "登録済みジョブ・武器・召喚石を自動解決します",
  error: false,
  persistence: "",
  persistenceError: false,
  weapon: false,
  lb: false,
  weaponNote: "現在の条件では利用できません",
  lbNote: "現在の条件では利用できません",
  weaponEnabled: false,
  lbEnabled: false,
};
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
export const screenState = () => state;
export const useScreen = () => useSyncExternalStore(subscribe, screenState, screenState);
export function updateScreen(patch: Partial<Screen>) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
}
export function setFields(patch: Partial<typeof fields>) {
  updateScreen({ fields: { ...state.fields, ...patch } });
}
export function useFields() {
  const { fields } = useScreen();
  return (id: Field) => ({
    value: fields[id],
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const value = event.currentTarget.value;
      const patch: Partial<typeof fields> = { [id]: value };
      if (id === "enemy-name" || id === "enemy-defense") patch["enemy-preset"] = "custom";
      if (id === "enemy-preset" && value !== "custom") {
        patch["enemy-name"] = value === "used-training-dummy" ? "ユーズド・木人" : "オールド・木人";
        patch["enemy-defense"] = "10";
      }
      setFields(patch);
      if (id === "enemyBountyLevel" || id === "enemy-element" || id === "enemy-preset" || id === "enemyBlinded" || id === "enemyCharmed" || id === "flare") state.actions?.calculate();
      else state.actions?.schedulePersistence();
    },
    onBlur: () => {
      if (id === "player-rank" || id === "enemy-defense" || id.startsWith("random-")) state.actions?.calculate();
    },
  });
}
