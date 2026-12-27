import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateBattleTurn } from "../../../../packages/battle/battleTurn.ts";
import { calculateIlsaDamage } from "../../../../packages/calculator/character/ilsaDamage.ts";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { calculateWeaponChargeDamage } from "../../../../packages/calculator/weapon/weaponChargeAttack.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";

function weapon(weaponId: string, skillLevel = 10) {
  return { weaponId, level: 150, skillLevel, attackOverride: 2000, hpOverride: 200 };
}
function request(...items: ReturnType<typeof weapon>[]) {
  const deckConfig: CalculatorDeckConfig = {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { attackOverride: 10000, hpOverride: 1000, jobId: "110001", jobLevel: 20 },
    weapons: items.map((item, i) => ({ ...item, slot: i + 1, position: i ? "grid" : "main" })),
    characters: [{ slot: 1, position: "front", characterId: "3040456000", level: 80, attackOverride: 10000, hpOverride: 1000 }],
    summons: [],
  };
  return { schemaVersion: 1 as const, deckConfig, enemy: { elementCode: "5", defense: 10, maxHp: 1e9 }, modifiers: {} };
}
const fire = weapon("1040602900", 15);
const wall = weapon("1040004400");
const dark = weapon("1040116700");
const main = weapon("1040014300", 15);
const first = (input: ReturnType<typeof request>, turn?: number) => calculateNormalAttackFromRequest({ ...input, turn }).result;

for (const [id, weaponId, element] of [
  ["235", "1040602900", "1"], ["236", "1040312600", "2"], ["237", "1040116100", "3"],
  ["238", "1040425300", "4"], ["239", "1040115800", "5"], ["240", "1040116700", "6"],
  ["241", "1040004400", "1"], ["242", "1040215700", "2"], ["243", "1040110700", "3"],
  ["244", "1040426400", "4"], ["245", "1040011000", "5"],
]) {
  test(`preemptive ${id}: SLv breakpoints, no aura or interpolation`, () => {
    const isBlade = Number(id) <= 240;
    for (const [sl, attack, defense] of [[1, 5, 10], [10, 15, 28], [15, 20, 33], [11, 0, 0]]) {
      const { deckConfig } = request(weapon(weaponId, sl));
      deckConfig.summons = [{ slot: 1, position: "main", level: 250, uncapLevel: 6,
        summonId: ["2040094000", "2040100000", "2040084000", "2040098000", "2040080000", "2040090000"][Number(element) - 1] }];
      const { deck, issues } = resolveCalculatorDeckConfig(deckConfig);
      const effects = deck.effectiveWeaponSkillEffects?.filter(e => e.sourceSkillId === id) ?? [];
      assert.equal(issues.some(i => i.code === "weapon-skill-level-unresolved" && i.message.includes(id)), sl === 11);
      assert.equal(effects.length, sl === 11 ? 0 : 1);
      if (sl === 11) continue;
      const [effect] = effects;
      assert.equal(effect.elementCode, element);
      assert.equal(effect.kind, isBlade ? "normal-attack-up" : "weapon-defense-up");
      assert.equal(effect.effectiveAmountPercent, isBlade ? attack : defense);
      assert.equal(effect.activeThroughTurn, 8);
      assert.deepEqual(effect.appliedModifiers, []);
    }
  });
}

test("preemptive attack and defense use independent maxima through turn 8, then both expire", () => {
  const input = request(fire, weapon("1040009000"), fire, wall, wall, weapon("1040004400", 1));
  const expired = first(input, 9);
  for (const turn of [undefined, 1, 8]) {
    const result = first(input, turn);
    assert.equal(result.attackPower.totalEffectiveNormalAttackPercent, expired.attackPower.totalEffectiveNormalAttackPercent + 20);
    assert.equal(result.incomingDamage?.weaponDefensePercent, 28);
    assert.ok(result.incomingDamage!.nominalDamage < expired.incomingDamage!.nominalDamage);
  }
  assert.equal(expired.incomingDamage?.weaponDefensePercent, 0);
  assert.throws(() => first(input, 0));
});

test("a stronger off-element copy cannot suppress the attacker's bonus in either order", () => {
  for (const grid of [[fire, dark], [dark, fire]]) {
    const input = request(main, ...grid, wall);
    const result = first(input, 8);
    assert.equal(result.incomingDamage?.weaponDefensePercent, 0);
    assert.equal(result.attackPower.totalEffectiveNormalAttackPercent, first(input, 9).attackPower.totalEffectiveNormalAttackPercent + 15);
    const ally = { ...input, attacker: { characterSlot: 1, currentHpPercent: 100 } };
    const ability = (turn: number) => calculateIlsaDamage({ ...ally, turn }, "ability", 1).trace.commonPreAbilityDamage;
    const charge = (turn: number) => calculateWeaponChargeDamage({ ...input, turn }).trace.commonPreAbilityDamage;
    assert.ok(ability(8) > ability(9));
    assert.ok(charge(8) > charge(9));
  }
});

test("resumed battle uses state.turn instead of stale single-hit turn", () => {
  const input = { calculation: { ...request(main, dark), turn: 1 },
    mode: "downside", secondsPerTurn: 15, characters: [{ characterSlot: 1, currentHpPercent: 100 }] };
  const state = calculateBattleTurn(input).endState;
  const eighth = calculateBattleTurn({ ...input, state: { ...state, turn: 8 } });
  const ninth = calculateBattleTurn({ ...input, state: eighth.endState });
  for (const turn of [eighth, ninth]) {
    const normals = turn.events.filter(e => e.kind === "normal");
    assert.ok(normals.length);
    for (const event of normals) {
      assert.equal(event.calculation.attackPower.contributions.some(e => e.sourceSkillId === "240"), turn.turn === 8);
    }
  }
});
