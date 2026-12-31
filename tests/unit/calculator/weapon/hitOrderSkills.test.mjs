import assert from "node:assert/strict";
import test from "node:test";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { calculateBattleTurn } from "../../../../packages/battle/battleTurn.ts";
import { createInitialBattleState } from "../../../../packages/battle/battleState.ts";
import { simulateTurn } from "../../../../apps/web/battle/simulation.ts";
import { localMetrics } from "../../../../apps/web/calculator/computeLocalMetrics.ts";

import { calculateIlsaDamage } from "../../../../packages/calculator/character/ilsaDamage.ts";
import { calculateWeaponChargeDamage } from "../../../../packages/calculator/weapon/weaponChargeAttack.ts";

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
const horn = "1040313000", axe = "1040313100", spear = "1040217400";
const dragons = ["1040815900", "1040316500", "1040712800", "1040422200", "1040516500"];
const stage = (weapon, level = 200) => Object.assign(weapon, { level, uncapLevel: level > 200 ? 6 : 5 });
const normal = r => r.multiattackSupplements?.map(s => s.normal);

for (const [id, weapon, level, amounts] of [
  ["1554", horn, 150, [30000, 60000, 100000]], ["1754", axe, 120, [20000, 50000, 100000]],
]) {
  test(id + " gates per-swing supplements by level, element, enemy HP and combined cap", () => {
    const d = config(weapon);
    d.weapons[0].level = level - 1;
    assert.equal(normal(calc(d)), undefined);
    d.weapons[0].level = level;
    d.weapons[0].skillLevel = 1;
    const value = calc(d);
    assert.equal(value.bodyDamageAttenuation.supplementalDamagePerHit, 0);
    assert.deepEqual(normal(value), amounts);
    assert.match(localMetrics(value, false, false).values["body-note"], /誓約/);
    const input = request(d).calculation;
    input.enemy.maxHp = 100001;
    assert.deepEqual(normal(calculateNormalAttackFromRequest(input).result), [1001, 1001, 1001]);
    assert.deepEqual(normal(calc(config(weapon, weapon))), amounts.map(x => Math.min(100000, x * 2)));
    assert.equal(normal(calc(config("1040014300", weapon))), undefined);
  });
}

test("White Covenant shares 100k with Persistence and critical Craft only when active", () => {
  const r = calc(config(horn, "1040220500", "1040023400"));
  assert.equal(r.otherWeaponSkills.supplementalDamage.effectiveAmount, 30000);
  assert.deepEqual(normal(r), [30000, 60000, 70000]);
  assert.deepEqual(r.multiattackSupplements.map(s => s.critical), [30000, 50000, 50000]);
});

for (const [i, weapon] of dragons.entries()) {
  const id = ["2049", "2050", "2051", "2052", "2054"][i];
  test(id + " only amplifies against neutral targets with the correct Teluma", () => {
    const d = config(weapon);
    const input = request(d).calculation;
    const run = () => calculateNormalAttackFromRequest(input).result;
    input.enemy.elementCode = "7";
    const w = stage(d.weapons[0], 199);
    assert.equal(run().bodyDamageAttenuation.postAttenuationPercent, 0);
    w.level = 200;
    w.skill2Id = id;
    w.skillLevel = 1;
    const r = run();
    assert.equal(r.bodyDamageAttenuation.postAttenuationPercent, 10);
    assert.equal(r.normalAttackSkillFrames.neutralFoe.contributions[0].sourceSkillId, id);
    assert.match(localMetrics(r, false, false).values["body-note"], /威烈/);
    input.enemy.elementCode = ["4", "1", "2", "3", "5"][i];
    assert.equal(run().bodyDamageAttenuation.postAttenuationPercent, 0);
    input.enemy.elementCode = "7";
    for (const selected of ["1452", "2053", id === "2049" ? "2050" : "2049"]) {
      w.skill2Id = selected;
      assert.equal(run().bodyDamageAttenuation.postAttenuationPercent, 0);
    }
  });
}

test("only the first Draconic weapon contributes, including with a different Teluma", () => {
  const d = config(dragons[4], dragons[4]);
  d.weapons.forEach(w => stage(w));
  const input = request(d).calculation;
  input.enemy.elementCode = "7";
  const frame = () => calculateNormalAttackFromRequest(input).result.normalAttackSkillFrames.neutralFoe;
  assert.equal(frame().rawPercent, 10);
  d.weapons[0].skill2Id = "1452";
  assert.equal(frame().rawPercent, 0);
});

test("Judgment checks the actor for normals, abilities and charge attacks", () => {
  const d = config(horn, dragons[4]);
  stage(d.weapons[1]);
  d.characters.push({ slot: 1, position: "front", characterId: "3040456000", level: 80, attackOverride: 50000, hpOverride: 10000 });
  const input = { ...request(d).calculation, modifiers: {} };
  input.enemy.elementCode = "7";
  assert.equal(calculateNormalAttackFromRequest(input).result.bodyDamageAttenuation.postAttenuationPercent, 0);
  const ally = { ...input, attacker: { characterSlot: 1, currentHpPercent: 100 } };
  assert.equal(calculateNormalAttackFromRequest(ally).result.bodyDamageAttenuation.postAttenuationPercent, 10);
  for (const mode of ["charge", "ability"]) assert.equal(calculateIlsaDamage(ally, mode, 1).trace.amplificationPercent, 10);
  d.weapons[0].weaponId = "1040014300";
  assert.equal(calculateWeaponChargeDamage(input).trace.amplificationPercent, 10);
});

test("3005 requires main hand, level 230 and a further attack action", () => {
  const d = config(spear);
  const bonus = (deck, attackActionNumber) => calc(deck, { attackActionNumber, normalAttackCount: 3 })
    .bodyDamageAttenuation.supplementalDamagePerHit;
  stage(d.weapons[0], 229);
  assert.equal(bonus(d, 2), 0);
  stage(d.weapons[0], 230);
  assert.deepEqual([1, 2, 3].map(n => bonus(d, n)), [0, 50000, 50000]);
  const sub = config(axe, spear);
  stage(sub.weapons[1], 230);
  assert.equal(bonus(sub, 2), 0);
});

test("battle plan overwrites preview action numbers and counts each actor's actions, not splits", () => {
  // Synthetic action source to isolate the action counter from weapon/job compatibility.
  const d = config(spear, axe);
  stage(d.weapons[0], 230);
  const r = request(d, "upside");
  r.calculation.battleEffects = { attackActionNumber: 3 };
  Object.assign(d.protagonist, { jobId: "100501", jobLevel: 50 });
  r.fighterLoadout = ["beast-fang", "ulfhedinn", "unlimited-boost"];
  r.state = { turn: 2, protagonistHitCount: 0, mythicalLancerLevel: 0, otherSelfReady: false,
    chocolateStacks: 0, chocolateExpiresAt: 0, deathSentenceExpiresOnTurn: 0,
    fighterOrigin: { level: 5, consumedGaugeRemainder: 0, abilities: { loadout: r.fighterLoadout, endless: true, unlimitedUsed: true } } };
  const events = calculateBattleTurn(r).events.filter(e => e.kind === "normal");
  assert.deepEqual(events.map(e => [e.bodyHitCount, e.calculation.bodyDamageAttenuation.supplementalDamagePerHit]),
    [[9, 30000], [9, 80000]]);
});

test("simulation reuses the swing's supplement for every split, echo and fourth hit", async t => {
  const deck = config(spear, axe);
  const setup = { request: request(deck).calculation, enemyMaxHp: 1e9, protagonistMaxHp: 50000 };
  const state = createInitialBattleState(setup);
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    const turn = calculateBattleTurn(JSON.parse(options.body));
    const event = turn.events.find(e => e.kind === "normal");
    event.swings = Array.from({ length: 3 }, () => ({ split: 3, pursuitPercent: 20 }));
    event.addedHit = true;
    return new Response(JSON.stringify(turn));
  });
  const { next } = await simulateTurn(setup, state, "upside", { secondsPerTurn: 15, characters: [] }, undefined, false);
  for (const kind of ["damage", "pursuit"]) {
    const hits = next.events.filter(e => e.kind === kind).map(e => e.amount).reverse();
    assert.deepEqual(hits.slice(0, 9).map(x => x - hits[0]), [0, 0, 0, 20000, 20000, 20000, 50000, 50000, 50000]);
    if (kind === "damage") assert.ok(hits[9] >= 100000 && hits[9] < 110000);
  }
});
