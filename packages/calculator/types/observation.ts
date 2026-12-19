export type BattleActionKind =
  | "ability"
  | "charge-attack"
  | "mixed-attack"
  | "normal-attack"
  | "recovery-item"
  | "summon"
  | "unknown";

export interface ObservedDamage {
  sequence: number;
  sourceCommand: "attack" | "chain-burst" | "damage" | "loop-damage" | "special" | "summon" | "super";
  sourcePosition?: number;
  sourceName?: string;
  targetPosition?: number;
  elementCode?: string;
  value: number;
  remainingHp?: number;
  critical?: boolean;
  missed?: boolean;
  guarded?: boolean;
  /** Zero-based damage packet index reported as `attack_num`/`attack_count`. */
  hitIndex?: number;
  /** Zero-based simultaneous component index within one normal-attack swing. */
  concurrentIndex?: number;
  /** Number of normal-attack swings reported for this attacker (1=single, 2=double, 3=triple). */
  normalAttackCount?: number;
  /** Whether the packet belongs to the response's random-target attack mode. */
  randomAttack?: boolean;
}

export interface ObservedEnemyGauge {
  sequence: number;
  position?: number;
  hp?: number;
  elementCode?: string;
  chargeDiamonds?: number;
  maxChargeDiamonds?: number;
}

export interface ObservedStatusEffect {
  kind: "buff" | "debuff";
  statusId: string;
  baseId: string;
  parameters: string[];
  displayPriority?: number;
}

export interface ObservedConditionEvent {
  sequence: number;
  target?: string;
  targetPosition?: number;
  snapshotIndex?: number;
  effects: ObservedStatusEffect[];
}

export interface ObservedResourceEvent {
  sequence: number;
  kind: "chain-burst-gauge" | "charge-diamonds" | "charge-gauge" | "unknown";
  target?: string;
  targetPosition?: number;
  value?: number;
  maxValue?: number;
}

export interface ObservedRecoveryEvent {
  sequence: number;
  sourceCommand: "rematch";
  itemCount?: number;
  itemLimitRemaining?: number;
}

export interface ObservedHealing {
  sequence: number;
  target?: string;
  targetPosition?: number;
  value: number;
  resultingHp?: number;
  sourceKind?: string;
}

export interface ObservedChainBurst {
  sequence: number;
  memberCount?: number;
  name?: string;
  effectKind?: string;
  damageSequence?: number;
  totalDamage?: number;
}

export interface BattleActionResult {
  schemaVersion: 1;
  actionKind: BattleActionKind;
  actionName?: string;
  turn?: number;
  commands: string[];
  /** Damage dealt by the player party to enemies. */
  damage: ObservedDamage[];
  totalDamage: number;
  /** Damage dealt by enemies to the player party. */
  incomingDamage: ObservedDamage[];
  totalIncomingDamage: number;
  enemyGaugeEvents: ObservedEnemyGauge[];
  conditionEvents: ObservedConditionEvent[];
  resourceEvents: ObservedResourceEvent[];
  recoveryEvents: ObservedRecoveryEvent[];
  healing: ObservedHealing[];
  chainBursts: ObservedChainBurst[];
  enemyPassiveEffectCount: number;
}
