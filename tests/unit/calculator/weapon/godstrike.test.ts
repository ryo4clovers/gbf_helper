import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import { resolveBattleSupportSummon } from "../../../../packages/calculator/summon/summonCatalog.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";
import { resolveEffectiveWeaponSkillEffects } from "../../../../packages/calculator/weapon/weaponEffectResolver.ts";

// Skill, weapon, actor, incoming element, Optimus, Omega, Taboo.
const rows = [
  ["2656", "1040028900", "1", "4", "2040094000", "2040034000", "2040446000"],
  ["2658", "1040122300", "2", "1", "2040100000", "2040028000", "2040447000"],
  ["2660", "1040220300", "3", "2", "2040084000", "2040027000", "2040451000"],
  ["2666", "1040817900", "6", "5", "2040090000", "2040046000", "2040454000"],
] as const;

function config(weaponId: string, summonId: string, level = 200): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { attackOverride: 10000, hpOverride: 1000 },
    weapons: [{ slot: 1, position: "main", weaponId, level, skillLevel: 1, attackOverride: 2000, hpOverride: 200 }],
    characters: [], summons: [{ slot: 1, position: "main", summonId, level: 250, uncapLevel: 6 }],
  };
}

function predict(deckConfig: CalculatorDeckConfig, elementCode: string, ally = false) {
  return calculateNormalAttackFromRequest({
    schemaVersion: 1, deckConfig, supportSummon: { summonId: deckConfig.summons[0].summonId },
    enemy: { elementCode, defense: 10, maxHp: 1e9, attack: 10000 },
    modifiers: { incomingElementalDamageReductionPercents: [10] },
    ...(ally ? { attacker: { characterSlot: 1 } } : {}),
  }).result;
}

function support(masterId: string) {
  return resolveBattleSupportSummon({ schemaVersion: 1, enemies: [], supportSummon: { masterId } })!;
}

for (const [id, weapon, actor, foe, primal, magna, taboo] of rows) {
  test("Godstrike " + id + " compares each family to 280% and does not boost its four effects", () => {
    const input = config(weapon, primal);
    const mixed = resolveCalculatorDeckConfig(input, support(magna)).deck;
    assert.ok(!mixed.effectiveWeaponSkillEffects!.some(e => e.sourceSkillId === id));
    for (const stone of [primal, magna, taboo]) {
      for (const percent of [279, 280, 340]) {
        const aura = structuredClone(support(stone));
        aura.aura.effects.find(e => e.kind === "normal-skill-boost")!.amountPercent = percent;
        const effects = resolveEffectiveWeaponSkillEffects(mixed.weapons, [], aura).effects.filter(e => e.sourceSkillId === id);
        assert.deepEqual(effects.map(e => [e.kind, e.effectiveAmountFlat ?? e.effectiveAmountPercent]), percent < 280 ? [] : [
          ["normal-only-damage-cap-up", 10], ["separate-normal-supplemental-damage", 20000],
          ["elemental-superiority-damage-up", 30], ["elemental-damage-reduction", 30],
        ]);
        assert.ok(effects.every(e => e.elementCode === actor && e.appliedModifiers.length === 0));
        if (percent >= 280) assert.equal(effects[3].incomingElementCode, foe);
      }
    }
  });

  test("Godstrike " + id + " gates both stages, reserving the real ID for Lv200", () => {
    for (const level of [149, 150, 199, 200]) {
      const input = config(weapon, primal, level);
      const { deck } = resolveCalculatorDeckConfig(input, support(primal));
      const third = deck.weapons[0].skills.find(s => s.sourceKey === "skill3");
      assert.equal(third?.id, level === 200 ? id : undefined);
      assert.equal(third?.effects?.length ?? 0, level < 150 ? 0 : 4);
      const active = deck.effectiveWeaponSkillEffects!.filter(e => e.sourceSkillName.startsWith("闘争の神撃"));
      assert.equal(active.length, level < 150 ? 0 : 4);
      assert.ok(active.every(e => !!e.protagonistOnly === (level < 200)));
    }
  });

  test("Godstrike " + id + " checks the incoming element separately from destruction superiority", () => {
    const input = config(weapon, primal);
    for (const enemy of [foe, actor]) {
      const result = predict(input, enemy);
      assert.equal(result.normalAttackSkillFrames.damageCap.effectivePercent, 10);
      assert.equal(result.bodyDamageAttenuation.supplementalDamagePerHit, 20000);
      assert.equal(result.bodyDamageAttenuation.postAttenuationPercent, enemy === foe ? 30 : 0);
      assert.equal(result.destructionPursuitDamage?.stages?.postAttenuationPercent, 30);
      assert.deepEqual(result.incomingDamage?.elementalDamageReductionPercents, enemy === foe ? [10, 30] : [10]);
      assert.equal(result.incomingDamage?.nominalDamage, enemy === foe ? 6300 : 9000);
    }
  });
}

test("Godstrike shares the first Destroyer slot with Godblade, honors skill3Id and requires a known level", () => {
  const input = config("1040028900", "2040094000");
  input.weapons.unshift({ ...input.weapons[0], position: "grid", slot: 2 });
  const active = () => predict(input, "4").normalAttackSkillFrames.separateSupplementalDamage;
  assert.deepEqual(active().contributions.map(e => e.sourceWeaponSlot), [1]);
  input.weapons[1].skill3Id = "2654";
  assert.equal(active().effectiveAmount, 0);
  // Issue paths follow the slot-sorted config.
  assert.ok(resolveCalculatorDeckConfig(input).issues.some(i => i.path === "weapons.0.skill3Id"));
  input.weapons[1].skill3Id = "2656";
  input.weapons[1].uncapLevel = 3;
  assert.equal(active().effectiveAmount, 0);
  input.weapons[1].uncapLevel = 4;
  assert.equal(active().contributions[0].sourceSkillId, "unknown");
  input.weapons[1].level = undefined;
  assert.equal(active().effectiveAmount, 0);
});

test("Godstrike II applies to matching allies from Lv200 and excludes a different-element MC", () => {
  const input = config("1040817900", "2040090000");
  input.weapons[0].position = "grid";
  input.weapons[0].slot = 2;
  input.weapons.push({ weaponId: "1040007100", position: "main", slot: 1, level: 150, skillLevel: 15 });
  input.characters.push({ slot: 1, position: "front", characterId: "3040456000", level: 80, attackOverride: 10000, hpOverride: 1000 });
  for (const level of [150, 199, 200]) {
    input.weapons[0].level = level;
    const mc = predict(input, "5");
    assert.equal(mc.normalAttackSkillFrames.damageCap.effectivePercent, 0);
    assert.equal(mc.incomingDamage?.nominalDamage, 9000);
    const ally = predict(input, "5", true);
    assert.equal(ally.normalAttackSkillFrames.separateSupplementalDamage.effectiveAmount, level === 200 ? 20000 : 0);
  }
});

test("Godstrike adds to the 20% normal cap, keeps its own 20k and supersedes Blessing", () => {
  const input = config("1040817900", "2040090000");
  for (const weaponId of ["1040310800", "1040918100", "1040918100", "1040816100", "1040816100", "1040816100"]) {
    input.weapons.push({ weaponId, slot: input.weapons.length + 1, position: "grid", level: 150, skillLevel: 15 });
  }
  const result = predict(input, "5");
  const frames = result.normalAttackSkillFrames;
  assert.equal(frames.damageCap.rawPercent, 25);
  assert.equal(frames.damageCap.effectivePercent, 20);
  assert.equal(frames.supplementalDamage.effectiveAmount, 100000);
  assert.equal(frames.separateSupplementalDamage.effectiveAmount, 20000);
  assert.equal(result.bodyDamageAttenuation.supplementalDamagePerHit, 120000);
  assert.equal(frames.elementalSuperiority.rawPercent, 30);
});
