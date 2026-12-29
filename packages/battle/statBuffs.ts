import { z } from "zod";
import type { BattleDamageEffects } from "@gbf/calculator/damage/common/battleDamageEffects.js";
import type { DeckSnapshot } from "@gbf/calculator/types/index.js";
import type { BattleActionState } from "./battleActionGenerator.js";

// The icon alone is not a stacking key. For example, Rage and Taking Chances II both use 1001.
const frames = {
  singleAttack: { status: "1001", label: "攻撃UP（片面）" },
  dualAttack: { status: "1001", label: "攻撃UP（両面）" },
  singleDefense: { status: "1019", label: "防御UP（片面）" },
  dualDefense: { status: "1019", label: "防御UP（両面）" },
  stackedDefense: { status: "1378", label: "防御UP（累積）" },
  stackedAttack: { status: "1104", label: "攻撃UP（累積別枠）" },
  phalanx: { status: "1128", label: "攻撃UP（ファランクス）" },
  cap: { status: "1469", label: "ダメージ上限UP" },
  defensePenalty: { status: "1077", label: "防御DOWN（捨身の型II）" },
};
type Frame = keyof typeof frames;
const entry = z.object({
  slot: z.number().int().min(0).max(3),
  frame: z.enum(Object.keys(frames) as [Frame, ...Frame[]]),
  status: z.string(),
  amount: z.number().finite().min(0).max(1000),
  expiresOnTurn: z.number().int().positive(),
}).strict().refine(b => b.status === frames[b.frame].status &&
  (b.frame === "stackedDefense" || b.amount <= 100) &&
  (b.slot === 0 || ["singleAttack", "singleDefense", "cap"].includes(b.frame)));
export const statBuffsSchema = z.array(entry).max(4 * Object.keys(frames).length)
  .refine(rows => new Set(rows.map(r => r.slot + ":" + r.frame)).size === rows.length);
type Owner = Pick<BattleActionState, "statBuffs" | "fighterOrigin">;
export type DefenseBuffSettings = { chiDefense?: number; testudoDefense?: number; testudoMaximum?: number };

export function activeStats(state: Owner, slot: number, turn: number) {
  return (state.statBuffs ?? []).filter(b => b.slot === slot && b.expiresOnTurn > turn);
}

export function statStatuses(state: Owner, slot: number, turn: number) {
  return activeStats(state, slot, turn).map(b => ({
    status: b.status,
    label: frames[b.frame].label + (b.amount ? b.amount + "%" : "（数値未設定）") + " あと" + (b.expiresOnTurn - turn) + "T",
  }));
}

// Successful equal-strength reapplications refresh the timer. A rejected weaker cast never extends it.
export function grantStats(state: BattleActionState, deck: DeckSnapshot, defeated: number[], id: string,
  settings: DefenseBuffSettings, warnings: Set<string>) {
  const notes = new Set<string>();
  function add(frame: Frame, amount: number, turns: number, party = false, maximum?: number) {
    const slots = party ? [0, ...deck.characters.filter(c => c.position === "front").map(c => c.slot)] : [0];
    const rows = state.statBuffs ??= [];
    for (const slot of slots) {
      if (defeated.includes(slot)) continue;
      const old = rows.find(b => b.frame === frame && b.slot === slot);
      const current = old && old.expiresOnTurn > state.turn ? old.amount : 0;
      const value = maximum === undefined ? amount : Math.min(maximum, current + amount);
      const label = frames[frame].label;
      if (current > value) {
        notes.add(label + "・既存の" + current + "%を維持");
        continue;
      }
      const next = { frame, status: frames[frame].status, slot, amount: value, expiresOnTurn: state.turn + turns };
      if (old) Object.assign(old, next);
      else rows.push(next);
      notes.add((party ? "味方全体 " : "主人公 ") + label + (value ? value + "%" : "（数値未設定）") + "・" + turns + "T");
    }
  }
  switch (id) {
    case "10": add("singleAttack", 15, 3, true); break;
    case "11": add("singleAttack", 20, 3, true); break;
    case "15": add("singleAttack", 30, 3, true); break;
    case "9292": add("singleAttack", 40, 3, true); add("cap", 5, 3, true); break;
    case "41": add("dualAttack", 60, 5); add("defensePenalty", 20, 5); break;
    case "243": add("stackedAttack", 10, 5, false, 50); break;
    case "20": add("singleDefense", 15, 3, true); break;
    case "3050":
      add("dualDefense", settings.chiDefense ?? 0, 3);
      warnings.add("内功の防御UPは検証値を指定した場合のみ計算。本人のHP回復は未計算です。");
      break;
    case "610":
      add("stackedDefense", settings.testudoDefense ?? 0, 5, false, settings.testudoMaximum ?? 1000);
      warnings.add("テストゥドの上昇量と上限は未確認です。指定値を使用し、上昇量未設定時は強化数のみ反映します。");
      break;
    case "class4-spartan:fixed:1": add("phalanx", 10, 1); break;
  }
  return notes;
}

export function applyStats(state: Owner, slot: number, turn: number, effects?: BattleDamageEffects): BattleDamageEffects | undefined {
  const rows = activeStats(state, slot, turn);
  const wool = slot === 0 && turn < (state.fighterOrigin?.abilities?.woolExpiresOnTurn ?? 0);
  if (!rows.length && !wool) return effects;
  const value = (frame: Frame) => rows.find(b => b.frame === frame)?.amount ?? 0;
  // The caller may already have resolved a frame for this action. Never apply it twice.
  const defense = value("singleDefense") + value("dualDefense") + value("stackedDefense") + (wool ? 50 : 0);
  return {
    ...effects,
    // Taking Chances II inflicts 1077. Anila's support checks the recipient's own debuffs.
    ...(value("defensePenalty") > 0 ? { allyDebuffed: true } : {}),
    normalBuffPercent: Math.max(effects?.normalBuffPercent ?? 0, value("singleAttack") + value("dualAttack")),
    uniqueBuffPercent: Math.max(effects?.uniqueBuffPercent ?? 0, value("phalanx")),
    stackedBuffPercent: Math.max(effects?.stackedBuffPercent ?? 0, value("stackedAttack")),
    perpetuityBuffPercent: Math.max(effects?.perpetuityBuffPercent ?? 0, wool ? 50 : 0),
    defenseBuffPercent: Math.max(effects?.defenseBuffPercent ?? 0, defense),
    defensePenaltyPercent: Math.max(effects?.defensePenaltyPercent ?? 0, value("defensePenalty")),
    damageCapPercent: Math.max(effects?.damageCapPercent ?? 0, value("cap")),
  };
}
