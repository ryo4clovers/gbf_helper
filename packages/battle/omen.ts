import { z } from "zod";

export const omenGoalSchema = z.enum(["hits", "damage", "chargeAttacks", "tripleAttacks", "abilities"]);
type OmenGoal = z.infer<typeof omenGoalSchema>;

export const omenLabels: Record<OmenGoal, string> = {
  hits: "ヒット数", damage: "ダメージ", chargeAttacks: "奥義発動回数",
  tripleAttacks: "トリプルアタック回数", abilities: "アビリティ使用回数",
};

export function omenAmount(goal: OmenGoal, value: string) {
  switch (goal) {
    case "hits": return value + "hit";
    case "damage": return value + "ダメージ";
    case "chargeAttacks": return "奥義" + value + "回";
    case "tripleAttacks": return "TA" + value + "回";
    case "abilities": return "アビリティ" + value + "回";
  }
}
