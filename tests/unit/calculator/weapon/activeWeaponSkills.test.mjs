import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { calculateBattleTurn } from "../../../../packages/battle/battleTurn.ts";

import { resolveBattleSupportSummon } from "../../../../packages/calculator/summon/summonCatalog.ts";
import { resolveEffectiveWeaponSkillEffects } from "../../../../packages/calculator/weapon/weaponEffectResolver.ts";

function config(...ids) {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    weapons: ids.map((weaponId, i) => ({ weaponId, slot: i + 1, position: i ? "grid" : "main",
      level: 150, uncapLevel: 4, skillLevel: 15, attackOverride: 2000, hpOverride: 200 })),
    characters: [], summons: [],
  };
}

function request(deckConfig, mode = "downside") {
  return { calculation: { schemaVersion: 1, deckConfig, enemy: { elementCode: "5", defense: 10, maxHp: 1e9, attack: 10000 } },
    protagonistCharge: { enabled: false, gauge: 0 }, characters: deckConfig.characters.map(c =>
      ({ characterSlot: c.slot, currentHpPercent: 100, chargeGauge: 100 })), secondsPerTurn: 15, mode };
}
function calc(deck, battleEffects) {
  return calculateNormalAttackFromRequest({ ...request(deck).calculation, battleEffects }).result;
}

const star = "1040513700", devil = "1040614300", jade = "1040024200";
const resolved = d => resolveCalculatorDeckConfig(d).deck;
for (const [id, weapon] of [["1832", star], ["1833", devil]]) {
  test(id + " EX applies independently of combat state, main or fully uncapped sub at Lv150", () => {
    for (const [skillLevel, amount] of [[1, 9], [10, 18], [15, 23], [20, 25.5]]) {
      const d = config(weapon);
      const stage = skillLevel <= 10 ? [100, 3] : skillLevel === 15 ? [150, 4] : [200, 5];
      Object.assign(d.weapons[0], { level: stage[0], uncapLevel: stage[1], skillLevel });
      assert.equal(calc(d).attackPower.totalEffectiveExAttackPercent, amount);
    }
    const grid = config(jade, weapon);
    for (const [level, uncapLevel, active] of [[149, 4, false], [150, 3, false], [150, 4, true]]) {
      Object.assign(grid.weapons[1], { level, uncapLevel });
      const effects = resolved(grid).effectiveWeaponSkillEffects.filter(e => e.sourceSkillId === id);
      assert.equal(effects.length, active ? 2 : 0);
      assert.equal(calc(grid, { divinity: true, enemyRedHeat: true }).attackPower.totalEffectiveExAttackPercent, 0);
    }
    assert.equal(calc(config(weapon, weapon)).attackPower.totalEffectiveExAttackPercent, 23);
  });
}

test("1832 checks Divinity per attack and competes with Blow and Falsehood", () => {
  const d = config(star);
  assert.equal(calc(d).pursuitDamage, undefined);
  for (const other of [star, "1040426100", "1040017000"]) {
    const hit = calc(config(star, other), { divinity: true, normalAttackCount: 3 }).pursuitDamage;
    assert.equal(hit.effectivePursuitPercentage, 20);
    assert.equal(hit.pursuitEffects.length, 1);
  }
  const turn = request(d);
  const hits = () => calculateBattleTurn(turn).events.find(e => e.kind === "normal").pursuitHitCount;
  assert.equal(hits(), 0);
  turn.calculation.battleEffects = { divinity: true };
  assert.equal(hits(), 1);
});

test("1833 Red Heat uses 1% of enemy max HP, at most 50k and shares the 100k pool", () => {
  const input = request(config(devil, devil)).calculation;
  const damage = () => calculateNormalAttackFromRequest(input).result;
  assert.equal(damage().otherWeaponSkills.supplementalDamage.effectiveAmount, 0);
  input.battleEffects = { enemyRedHeat: true };
  for (const [hp, amount] of [[1000000, 10000], [5000000, 50000], [10000000, 50000]]) {
    input.enemy.maxHp = hp;
    assert.equal(damage().otherWeaponSkills.supplementalDamage.effectiveAmount, amount);
    assert.equal(damage().abilityDamage.supplementalDamagePerHit, amount);
  }
  input.deckConfig = config(devil, "1040217700", "1040217700");
  assert.equal(damage().otherWeaponSkills.supplementalDamage.effectiveAmount, 100000);
});

test("1954 counts itself, duplicates and a compound once each and activates at 15", () => {
  const ids = [jade, "1040022000", "1040024700", "1040026700", "1040115200"];
  for (const [last, count] of [[jade, 14], ["1040001300", 15]]) {
    const r = calc(config(...ids, last));
    assert.equal(r.activeWeaponSkillTypes.estimated, true);
    assert.equal(r.activeWeaponSkillTypes.count, count);
    assert.ok(r.activeWeaponSkillTypes.representativeSkillIds.includes("1954"));
    assert.equal(r.incomingDamage.weaponDefenseContributions.some(e => e.sourceSkillId === "1954"), count === 15);
    assert.equal(calc(config(...ids, last), { activeWeaponSkillTypeCount: 0 }).activeWeaponSkillTypes.count, 0);
  }
  const weapons = resolved(config(jade)).weapons;
  const copy = structuredClone(weapons[0].skills.find(s => s.id === "377"));
  copy.id = "99999";
  weapons[0].skills.push(copy);
  assert.equal(resolveEffectiveWeaponSkillEffects(weapons).activeWeaponSkillTypes.count, 2);
});

test("1954 explicit count overrides estimation and the special frame caps at 20%", () => {
  for (const count of [14, 15, 16]) {
    const r = calc(config(jade, jade, jade), { activeWeaponSkillTypeCount: count });
    assert.equal(r.activeWeaponSkillTypes.estimated, false);
    assert.equal(r.attackPower.totalEffectiveExAttackPercent, count < 15 ? 0 : 120);
    assert.equal(r.incomingDamage.weaponDefensePercent, count < 15 ? 0 : 75);
    assert.equal(r.bodyDamageAttenuation.damageCapUpPercent, count < 15 ? 0 : 20);
  }
});

const zeus = "2040080000", chev = "2040047000";
test("2228 matches recorded light Opus grids at 260%, 280% and 300% and the control without Opus", () => {
  for (const { hasOpus, hasLuWoh, boost, main, active } of [
    { hasOpus: false, hasLuWoh: true, boost: 300, main: zeus, active: false },
    { hasOpus: true, hasLuWoh: false, boost: 260, main: zeus, active: false },
    { hasOpus: true, hasLuWoh: true, boost: 280, main: "2040056000", active: true },
    { hasOpus: true, hasLuWoh: true, boost: 300, main: zeus, active: true },
  ]) {
    const d = config("1040609900", "1040025900", "1040025900", "1040025900", "1040017000");
    Object.assign(d.weapons[0], { level: 1, skillLevel: 14 });
    if (hasOpus) {
      Object.assign(d.weapons[4], { level: 250, uncapLevel: 6, skillLevel: 25, skill2Id: "2209", skill3Id: "2228" });
    } else d.weapons.pop();
    d.summons.push({ slot: 1, position: "main", summonId: main, level: 250, uncapLevel: 6 });
    if (hasLuWoh) d.summons.push({ slot: 6, position: "sub", summonId: "2040409000", level: 150, uncapLevel: 4 });
    let support;
    if (main !== zeus) {
      support = resolveBattleSupportSummon({ schemaVersion: 1, enemies: [], supportSummon: { masterId: zeus } });
      // Only the total was displayed. Subtract 90 from three Efes and 40 from Lu Woh.
      support.aura.effects.find(e => e.kind === "normal-skill-boost").amountPercent = 150;
    }
    const { summons, effectiveWeaponSkillEffects: effects } = resolveCalculatorDeckConfig(d, support).deck;
    const stones = support ? [...summons, support] : summons;
    const auraBoost = stones.flatMap(s => s.aura.effects).filter(e => e.kind === "normal-skill-boost")
      .reduce((total, e) => total + e.amountPercent, 0);
    const weaponBoost = effects.filter(e => e.kind === "normal-skill-boost")
      .reduce((total, e) => total + e.effectiveAmountPercent, 0);
    assert.equal(auraBoost + weaponBoost, boost);
    assert.deepEqual(effects.filter(e => e.kind === "ability-damage-cap-up")
      .map(e => [e.sourceSkillId, e.effectiveAmountPercent]), hasOpus ? [["2209", 50]] : []);
    const opus = effects.filter(e => e.sourceSkillId === "2228");
    assert.deepEqual(Object.fromEntries(opus.map(e => [e.kind, e.effectiveAmountPercent])), active ? {
      "ex-attack-up": 40, "normal-frame-damage-cap-up": 7,
      "special-ability-damage-cap-up": 30, "special-ability-damage-dealt-up": 10,
    } : {});
  }
});

for (const id of ["1040017000", "1040017100"]) {
  test("2228 on " + id + " requires selection, transcendence and 280% in one family", () => {
    const d = config(id);
    const w = d.weapons[0];
    Object.assign(w, { level: 250, skillLevel: 25, uncapLevel: 6 });
    const third = () => resolved(d).weapons[0].skills[2].id;
    assert.equal(third(), "1726");
    w.skill3Id = "2228";
    assert.equal(third(), "2228");
    const weapons = resolved(d).weapons;
    for (const masterId of [zeus, chev, "2040453000"]) {
      const aura = structuredClone(resolveBattleSupportSummon({ schemaVersion: 1, enemies: [], supportSummon: { masterId } }));
      for (const percent of [279, 280, 340]) {
        aura.aura.effects.find(e => e.kind === "normal-skill-boost").amountPercent = percent;
        const effects = resolveEffectiveWeaponSkillEffects(weapons, [], aura).effects.filter(e => e.sourceSkillId === "2228");
        assert.deepEqual(effects.map(e => e.effectiveAmountPercent), percent < 280 ? [] : [40, 7, 30, 10]);
      }
    }
    d.summons = [{ slot: 1, position: "main", summonId: zeus, level: 250, uncapLevel: 6 }];
    const run = summonId => calculateNormalAttackFromRequest({ ...request(d).calculation, supportSummon: { summonId } }).result;
    assert.equal(run(chev).otherWeaponSkills.specialAbilityDamageCap.effectivePercent, 0);
    for (const [level, uncapLevel, active] of [[200, 5, false], [200, 6, true], [200, undefined, false], [201, undefined, true]]) {
      Object.assign(w, { level, uncapLevel, skillLevel: 20 });
      const r = run(zeus);
      assert.equal(r.attackPower.totalEffectiveExAttackPercent, active ? 40 : 0);
      assert.equal(r.bodyDamageAttenuation.normalFrameDamageCapPercent, active ? 7 : 0);
      assert.equal(r.otherWeaponSkills.specialAbilityDamageCap.effectivePercent, active ? 30 : 0);
      assert.equal(r.abilityDamage.damageCapUpPercent, active ? 37 : 0);
      assert.equal(r.abilityDamage.postAttenuationPercent, active ? 10 : 0);
    }
  });
}
