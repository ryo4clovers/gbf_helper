import { forgedWeapon } from "./weaponAbilityActions.js";

export const skyRealm = "ex1-kenja:fixed:1";
export const blackCharm = "ex2-black-cat-sorcerer:fixed:1";

type Job = { jobId?: string; masterLevel?: number };
export type MysticState = { mp: number; active: boolean };

export function mysticStart(job: Job): MysticState | undefined {
  if (job.jobId !== "250201" && job.jobId !== "250301") return;
  return { mp: job.jobId === "250301" && (job.masterLevel ?? 0) >= 20 ? 15 : 0, active: false };
}

// One calculation serves both the button and the engine, including the rounding boundaries.
export function mysticCast(job: Job, previous: MysticState | undefined, id: string, gauge: number, mainId?: string) {
  const state = previous ?? mysticStart(job);
  if (!state) return;
  const { active, mp } = state;
  const cat = job.jobId === "250301";
  const limit = cat ? 15 : 10;
  const stance = cat ? blackCharm : skyRealm;
  const mastered = cat && (job.masterLevel ?? 0) >= 30;
  let cost = 0, issue = "", penalty = false;
  const next = { ...state };
  if (id === stance) {
    next.active = !active;
    penalty = active && !mastered;
  } else if (id === "7300" || id === "200071") {
    const moon = id === "200071";
    if (moon && mp >= limit) issue = "MP満タン";
    cost = moon ? Math.min(gauge, Math.ceil((limit - mp) * 100 / 15)) : gauge;
    const costPerMp = forgedWeapon(mainId)?.family === "kapilavastu" ? 8 : 10;
    next.mp = Math.min(limit, mp + Math.round(moon ? cost * 15 / 100 : cost / costPerMp));
  } else if (id === "202251" || id === "202271") {
    const required = id === "202251" ? 5 : 15;
    if (mp < required) issue = "MP" + required + "必要";
    else next.mp -= required;
  } else if (id === "200061") {
    if (mp < 3) issue = "MP3必要";
    next.mp -= 3;
  } else if (id === "200081") {
    if (!active) issue = "天眼陣かブラックチャームが必要";
    next.active = false;
  } else return;
  return { next, cost, issue, penalty, stance };
}
