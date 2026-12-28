import type { localMetrics } from "./computeLocalMetrics";
import { trialPresetById } from "../shared/trialPresets";
import { enemyPresetById } from "../shared/enemyPresets";
import { useSyncExternalStore } from "react";

const fields = {
  "player-rank": "1",
  "random-min": "0.95",
  "random-max": "1.05",
  "random-step": "0.001",
  "enemy-element": "1",
  "enemy-defense": "10",
  enemyBountyLevel: "0", enemyBlinded: "", enemyCharmed: "", enemyInOverdrive: "", flare: "",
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
  calculatedRequest?: ReturnType<typeof import("./state/request").buildRequest>;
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
      const currentPreset = enemyPresetById(fields["enemy-preset"]);
      const currentTrial = trialPresetById(fields["enemy-preset"]);
      if (id === "enemy-name" || (id === "enemy-defense" && currentTrial?.defense != null && currentTrial.maxHp == null)
        || (id === "enemy-element" && currentPreset && !currentPreset.elementCodes.includes(value))) patch["enemy-preset"] = "custom";
      if (id === "enemy-preset" && value !== "custom") {
        const preset = enemyPresetById(value);
        const trial = trialPresetById(value);
        if (trial) {
          patch["enemy-name"] = trial.name;
          if (trial.defense != null) patch["enemy-defense"] = String(trial.defense);
          if (trial.turret && fields["enemy-element"] === "7") patch["enemy-element"] = "1";
        } else if (preset) {
          patch["enemy-name"] = preset.name;
          patch["enemy-element"] = preset.elementCodes.includes(fields["enemy-element"])
            ? fields["enemy-element"] : preset.elementCodes[0];
        }
      }
      setFields(patch);
      if (id === "enemyBountyLevel" || id === "enemy-element" || id === "enemy-preset" || id === "enemyBlinded" || id === "enemyCharmed" || id === "enemyInOverdrive" || id === "flare") state.actions?.calculate();
      else state.actions?.schedulePersistence();
    },
    onBlur: () => {
      if (id === "player-rank" || id === "enemy-defense" || id.startsWith("random-")) state.actions?.calculate();
    },
  });
}
