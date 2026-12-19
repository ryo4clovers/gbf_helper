import type { Payload } from "@gbf/ui/payload";
import { BATTLE_SETUP_STORAGE_KEY } from "@gbf/battle/battle-state.js";

export const actors = [
  ["protagonist", "主人公"],
  ["cidala", "シンダラ"],
  ["sariel", "サリエル"],
];
export const fields = ["da", "ta", "opening-da", "opening-ta"];
export const pretty = (value: unknown) => JSON.stringify(value, null, 2);
export function initialInput() {
  let deck = "",
    error = "";
  let damageConditions: Payload = {
    enemy: { elementCode: "5", defense: 10, maxHp: 1000000000 },
    modifiers: {},
    protagonistCurrentHpPercent: 100,
    characters: [1, 2, 3].map((characterSlot) => ({ characterSlot, currentHpPercent: 100 })),
  };
  try {
    const setup = JSON.parse(sessionStorage.getItem(BATTLE_SETUP_STORAGE_KEY) ?? "null");
    if (setup?.request?.deckConfig) deck = JSON.stringify(setup.request.deckConfig, null, 2);
    if (setup?.request?.enemy)
      damageConditions = {
        ...damageConditions,
        enemy: setup.request.enemy,
        supportSummon: setup.request.supportSummon,
        modifiers: setup.request.modifiers ?? {},
      };
  } catch {
    error = "保存済みの編成を読み込めませんでした。編成JSONを指定してください。";
  }

  return { deck, error, conditions: pretty(damageConditions) };
}
export function readRates(controls: Record<string, HTMLInputElement>) {
  const anyInput = actors.some(([key]) => fields.some((field) => controls[`${key}-${field}`].value !== ""));
  if (!anyInput && controls["mode"].value !== "sample") return undefined;
  const rates: Record<string, Payload> = {};
  for (const [key, name] of actors) {
    const da = controls[`${key}-da`].value,
      ta = controls[`${key}-ta`].value;
    if (da === "" || ta === "") throw new Error(`${name}の実効DA率とTA率を両方入力してください。`);
    rates[key] = { doubleAttackRatePercent: Number(da), tripleAttackRatePercent: Number(ta) };
    const openingDa = controls[`${key}-opening-da`].value,
      openingTa = controls[`${key}-opening-ta`].value;
    if (openingDa !== "" || openingTa !== "") {
      if (openingDa === "" || openingTa === "") throw new Error(`${name}の開幕DA率とTA率を両方入力してください。`);
      rates[key].openingFourTurns = {
        doubleAttackRatePercent: Number(openingDa),
        tripleAttackRatePercent: Number(openingTa),
      };
    }
  }
  return rates;
}
