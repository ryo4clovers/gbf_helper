import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateIlsaDamage } from "../../../../packages/calculator/character/ilsaDamage.ts";
import { calculateProfileDamage } from "../../../../packages/calculator/damage/ability/automaticAbilityDamage.ts";
import { calculateBattleHp } from "../../../../packages/calculator/damage/common/battleHpCalculator.ts";
import { PROVISIONAL_STANDARD_DAMAGE_ATTENUATION_PROFILES as tables } from "../../../../packages/calculator/damage/common/damageAttenuationCalculator.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";
import { calculateWeaponChargeDamage } from "../../../../packages/calculator/weapon/weaponChargeAttack.ts";

const rows = [
  ["2638", "1040028900", "1", 200, "2040094000"],
  ["2641", "1040122300", "2", 200, "2040100000"],
  ["2644", "1040220300", "3", 200, "2040084000"],
  ["2646", "1040621200", "4", 150, "2040098000"],
  ["2649", "1040714700", "5", 150, "2040080000"],
  ["2653", "1040817900", "6", 200, "2040090000"],
] as const;

function request(weaponId: string, level?: number) {
  const deckConfig: CalculatorDeckConfig = {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { attackOverride: 100000, hpOverride: 10000 },
    weapons: [{ slot: 1, position: "main", weaponId, level, skillLevel: 1, attackOverride: 2000, hpOverride: 200 }],
    characters: [], summons: [],
  };
  return { schemaVersion: 1 as const, deckConfig, enemy: { elementCode: "5", defense: 10, maxHp: 1e9 }, modifiers: {} };
}

for (const [id, weapon, element, observed, aura] of rows) {
  test("Godshield " + id + " shares the Lv100/150/200 stages, never an ID or boost across tiers", () => {
    for (const level of [99, 100, 149, 150, 199, 200]) {
      const input = request(weapon, level);
      input.deckConfig.summons.push({ slot: 1, position: "main", summonId: aura, level: 250, uncapLevel: 6 });
      const { deck } = resolveCalculatorDeckConfig(input.deckConfig);
      const second = deck.weapons[0].skills.find(s => s.sourceKey === "skill2");
      const known = level >= observed && (observed === 200 || level < 200);
      assert.equal(second?.id, known ? id : undefined);
      const effects = deck.effectiveWeaponSkillEffects!.filter(e => e.sourceSkillName.startsWith("再生の神守"));
      assert.deepEqual(effects.map(e => [e.kind, e.effectiveAmountPercent]), level < 100 ? [] :
        [["normal-hp-up", level === 200 ? 30 : 20], ["destruction-charge-pursuit", level === 200 ? 10 : 5]]);
      for (const e of effects) {
        assert.equal(e.elementCode, element);
        assert.equal(!!e.protagonistOnly, level < 150);
        assert.equal(e.sourceSkillId, known ? id : "unknown");
        assert.deepEqual(e.appliedModifiers, []);
      }
      assert.equal(calculateBattleHp(deck).protagonist?.weaponSkillHpPercent, level < 100 ? 0 : level === 200 ? 30 : 20);
    }
  });

  test("Godshield " + id + " adds a correlated hit to all 101 rolls of a matching charge profile", () => {
    // This fixture selects no real main weapon CA multiplier.
    const result = calculateProfileDamage(request(weapon, observed), "fixture", {
      name: "test", characterId: undefined, element: "character", multiplier: 5, fixedChargeDamage: 2000,
      attenuation: tables.chargeAttackMassive, source: "test", multiplierStatus: "test",
    }, 50, "charge");
    const divisor = observed === 200 ? 10 : 20;
    assert.equal(result.destructionChargePursuit?.effect.sourceSkillId, id);
    assert.equal(result.predictions.length, 101);
    for (const hit of result.predictions) assert.equal(hit.destructionChargePursuitDamage, Math.floor(hit.damage / divisor));
    assert.equal(result.total.minimum, result.perHit.minimum + Math.floor(result.perHit.minimum / divisor));
    assert.equal(result.total.maximum, result.perHit.maximum + Math.floor(result.perHit.maximum / divisor));
  });
}

test("Godshield shares one Destroyer slot and respects missing level and explicit uncaps", () => {
  const { deckConfig } = request("1040817900");
  deckConfig.weapons.unshift({ slot: 2, position: "grid", weaponId: "1040817900", level: 200 });
  const hp = () => calculateBattleHp(resolveCalculatorDeckConfig(deckConfig).deck).protagonist!.weaponSkillHpPercent;
  assert.equal(hp(), 0);
  for (const uncapLevel of [3, 4, 5]) {
    Object.assign(deckConfig.weapons[1], { level: 200, uncapLevel });
    assert.equal(hp(), uncapLevel === 5 ? 30 : 20);
  }
  deckConfig.weapons[1].weaponId = "1040028900";
  assert.equal(hp(), 30);
  assert.equal(resolveCalculatorDeckConfig(deckConfig).deck.weapons.find(w => w.slot === 2)?.skills.some(s => s.sourceKey === "skill2"), false);
});

test("MC-only Godshield never leaks to ally HP, abilities or a different element", () => {
  const input = request("1040014300", 150);
  const shield = { slot: 2, position: "grid" as const, weaponId: "1040817900", level: 100 };
  input.deckConfig.weapons.push(shield);
  input.deckConfig.characters.push({ slot: 1, position: "front", characterId: "3040456000", elementCode: "6",
    level: 80, attackOverride: 50000, hpOverride: 10000 });
  const ally = { ...input, attacker: { characterSlot: 1, currentHpPercent: 100 } };
  for (const level of [100, 149, 150, 199, 200]) {
    shield.level = level;
    const hp = calculateBattleHp(resolveCalculatorDeckConfig(input.deckConfig).deck);
    assert.equal(hp.characters[0].result?.weaponSkillHpPercent, level < 150 ? 0 : level === 200 ? 30 : 20);
    const mc = calculateWeaponChargeDamage(input);
    assert.equal(mc.destructionChargePursuit?.effect.effectiveAmountPercent, level === 200 ? 10 : 5);
    const charge = calculateIlsaDamage(ally, "charge", 1);
    assert.equal(charge.destructionChargePursuit?.effect.effectiveAmountPercent, level < 150 ? undefined : level === 200 ? 10 : 5);
    assert.equal(calculateIlsaDamage(ally, "ability", 1).destructionChargePursuit, undefined);
  }
  shield.weaponId = "1040028900";
  assert.equal(calculateWeaponChargeDamage(input).destructionChargePursuit, undefined);
  assert.equal(calculateBattleHp(resolveCalculatorDeckConfig(input.deckConfig).deck).characters[0].result?.weaponSkillHpPercent, 0);
});
