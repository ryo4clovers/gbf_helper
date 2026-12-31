import { actionKeys, addSeconds, defaultActionSeconds, turnSeconds, validActionSeconds, validDuration, validDurations, type ActionSeconds } from "@gbf/battle/battleTime.js";

export function actionTimingFields(timing: ActionSeconds = defaultActionSeconds) {
  const seconds = { automaticAbility: timing.ability, specialExtra: 0, ...timing };
  return {
    "seconds-profile": timing.useCastMedians ? "individual" : "uniform",
    ...Object.fromEntries(actionKeys.map(key => ["seconds-" + key, seconds[key]])),
  };
}

// Median between attacks in the wind party trials. The opening delay is excluded.
export function defaultTurnSeconds(name: string) {
  switch (name.normalize("NFKC").trim()) {
    case "オールド・木人": return 8;
    case "ユーズド・木人": return 9;
    default: return 15;
  }
}

// Remaining battle timer deltas, including time from battle start to the first attack.
export function trialDurations(name: string, element: string) {
  switch (name.normalize("NFKC").trim() + element) {
    case "オールド・木人3": return [55,9,8,8,9,7,8,7,8,8,8,7,7,7,8,8,8,7,7,7,7,7,8,6,8,8,7,9,7];
    case "ユーズド・木人3": return [8,9,11,9,10,10,9,9,9,10,9,12,9,10,9,10,9,9,9,10,9,9,13,8,6,7];
    case "ユーズド・木人7": return [8,10,9,11,12,10,10,9,18,9,9,10,11,10,10,10,10,8,9,10,9,9,10];
  }
}

export function readTiming(fields: Record<string, string | number>) {
  const secondsPerTurn = Number(fields["seconds-per-turn"]);
  const list = String(fields["turn-durations"] ?? "").normalize("NFKC").trim();
  const turnDurations = list ? list.split(/\s*[,、]\s*|\s+/).map(Number) : [];
  if (fields["time-mode"] === "actions") {
    const actionSeconds = Object.fromEntries(actionKeys.map(key => {
      const value = fields["seconds-" + key];
      return [key, value === "" ? NaN : Number(value)];
    }));
    if (!validActionSeconds(actionSeconds)) return;
    return { secondsPerTurn: validDuration(secondsPerTurn) ? secondsPerTurn : 15,
      turnDurations: validDurations(turnDurations) ? turnDurations : [],
      actionSeconds: { ...actionSeconds, useCastMedians: fields["seconds-profile"] === "individual" } };
  }
  if (!validDuration(secondsPerTurn) || !validDurations(turnDurations)) return;
  return { secondsPerTurn, turnDurations };
}

export function predictedRelease(turn: number, remaining: number, base: number, durations: number[]) {
  for (; turn <= 100; turn++) {
    remaining = addSeconds(remaining, -turnSeconds(turn, base, durations));
    if (remaining <= 0) return turn;
  }
}
