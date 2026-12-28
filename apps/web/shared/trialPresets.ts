interface TrialPreset {
  id: string;
  name: string;
  defense?: number;
  turret?: boolean;
  maxHp?: number;
  defenseAt25?: number;
}

const training: TrialPreset[] = [
  { id: "old-training-dummy", name: "オールド・木人", defense: 10 },
  { id: "used-training-dummy", name: "ユーズド・木人", defense: 10 },
  { id: "extreme-training-dummy", name: "エクストリーム・木人＋" },
  { id: "swarm-training-dummy", name: "スウォーム・木人" },
  { id: "training-turret-alpha", name: "訓練用タレットα", turret: true },
  { id: "training-turret-beta", name: "訓練用タレットβ", turret: true },
  { id: "training-turret-gamma", name: "訓練用タレットγ", turret: true },
];

function hellDummy(level: number, maxHp: number, defense: number, defenseAt25?: number): TrialPreset {
  return { id: "hell-training-dummy-" + level, name: level + "HELL木人", maxHp, defense, defenseAt25 };
}

// 2026年11月 闇有利古戦場・デメテル。出典と250HELLの丸め差は calculator-current-spec.md 参照。
const hell = [
  hellDummy(90, 50_000_000, 14, 13),
  hellDummy(95, 131_250_000, 15, 14),
  hellDummy(100, 288_750_000, 15, 14),
  hellDummy(150, 288_750_000, 25),
  hellDummy(200, 877_800_000, 25),
  hellDummy(250, 2_326_170_000, 25),
];

export const trialPresetGroups = [
  { label: "トライアルバトル", enemies: training },
  { label: "古戦場HELL木人", enemies: hell },
];
const trialPresets = trialPresetGroups.flatMap(group => group.enemies);

export function trialPresetById(id: string) {
  return trialPresets.find(trial => trial.id === id);
}

export const randomTrialSuffix = "（属性ランダム）";

export function findTrial(name: string) {
  const normalized = name.normalize("NFKC").trim();
  return trialPresets.find(trial => trial.name.normalize("NFKC") === normalized ||
    (trial.turret && (trial.name + randomTrialSuffix).normalize("NFKC") === normalized));
}

export function trialImageId(name: string, elementCode: string) {
  const trial = findTrial(name);
  if (!trial) return undefined;
  if (!trial.turret) return /^[1-7]$/.test(elementCode) ? "training-dummy-" + elementCode : undefined;
  if (!/^[1-6]$/.test(elementCode)) return undefined;
  return "thumb_9903" + (name.includes("属性ランダム") ? "7" : elementCode);
}
