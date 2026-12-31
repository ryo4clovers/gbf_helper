import { z } from "zod";

export function protagonistChargeLimit(jobId?: string) {
  return ["220201", "220301", "270301"].includes(jobId ?? "") ? 200 : 100;
}

const amount = z.number().int().nonnegative().safe();
export const turnSpendingSchema = z.object({
  hpCost: amount,
  damageTaken: amount,
  charge: amount,
}).strict();

type Spending = z.infer<typeof turnSpendingSchema>;
export type SpendingState = { turnSpending?: Spending; chargeSpentLastTurn?: number };

function record(member: SpendingState, kind: keyof Spending, value: number) {
  if (!value) return;
  const totals = member.turnSpending ??= { hpCost: 0, damageTaken: 0, charge: 0 };
  totals[kind] += value;
}

// Record only real HP loss. Overkill, barrier absorption and later healing do not change the total.
export function loseHp(member: SpendingState & { hp: number }, amount: number, kind: "hpCost" | "damageTaken") {
  const loss = Math.min(member.hp, Math.max(0, amount));
  member.hp -= loss;
  record(member, kind, loss);
  return loss;
}

// Gauge gains, resets and charge attacks without a cost must never count as spending.
export function setCharge(member: SpendingState & { charge: number }, value: number, cost = 0) {
  record(member, "charge", cost);
  member.charge = value;
}

export function finishSpending(member: SpendingState) {
  const totals = member.turnSpending;
  delete member.turnSpending;
  if (totals?.charge) member.chargeSpentLastTurn = totals.charge;
  else delete member.chargeSpentLastTurn;
  return (totals?.hpCost ?? 0) + (totals?.damageTaken ?? 0);
}
