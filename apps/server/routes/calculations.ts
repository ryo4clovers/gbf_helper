import { generateBattleActions } from "@gbf/battle/battleActionGenerator.js";
import { calculateTurnEndWeaponAbilities } from "@gbf/battle/weaponAutomaticAbilities.js";
import { calculateBattleTurn, resolveThermopylae } from "@gbf/battle/battleTurn.js";
import { calculateAutomaticAbilityDamage } from "@gbf/calculator/damage/ability/automaticAbilityDamage.js";
import { convertDeckResponseToCalculatorDeckConfig } from "@gbf/calculator/deck/calculatorDeckConfig.js";
import { calculateNormalAttackFromRequest } from "@gbf/calculator/damage/normal/normalAttackCalculationRequest.js";

export const calculations = new Map<string, (input: unknown) => unknown>([
  ["/api/calculate", calculateNormalAttackFromRequest],
  ["/api/calculate-turn-end-weapons", calculateTurnEndWeaponAbilities],
  ["/api/calculate-thermopylae", resolveThermopylae],
  ["/api/simulate-turn", calculateBattleTurn],
  ["/api/generate-actions", generateBattleActions],
  ["/api/calculate-automatic-ability", calculateAutomaticAbilityDamage],
  ["/api/convert-deck", convertDeckResponseToCalculatorDeckConfig],
]);
