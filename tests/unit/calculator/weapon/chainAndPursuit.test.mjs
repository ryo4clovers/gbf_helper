import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import { resolveEffectiveWeaponSkillEffects } from "../../../../packages/calculator/weapon/weaponEffectResolver.ts";
import { normalChargeGain, resolveWeaponAttackSequence } from "../../../../packages/calculator/damage/normal/weaponAttackSequence.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.ts";
import { calculateChainBurst } from "../../../../packages/calculator/damage/common/chainBurst.ts";
import { calculateOtherWeaponSkills } from "../../../../packages/calculator/weapon/otherWeaponSkillCalculator.ts";
import { calculateBattleTurn } from "../../../../packages/battle/battleTurn.ts";
import { createInitialBattleState } from "../../../../packages/battle/battleState.ts";
import { simulateTurn } from "../../../../apps/web/battle/simulation.ts";
import { localMetrics } from "../../../../apps/web/calculator/computeLocalMetrics.ts";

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
const boost = (deck, summonId) => {
  deck.summons = [{ slot: 1, position: "main", summonId, level: 250, uncapLevel: 6 }];
  return deck;
};
const party = JSON.parse(readFileSync(new URL("../../../../data/examples/battle-actions-request.v1.json", import.meta.url), "utf8")).deckConfig.characters;

test("Sword's Charge stacks per unlocked copy with a separate five-sword maximum", () => {
  const sword = "1040025200";
  const deck = boost(config("1040014300", sword, sword, "1010000000", "1010000000", "1010000000"), "2040094000");
  const effects = () => resolveCalculatorDeckConfig(deck).deck.effectiveWeaponSkillEffects
    .filter(e => e.sourceSkillId === "1994").map(e => e.effectiveAmountPercent);
  deck.weapons[1].level = 119;
  assert.deepEqual(effects(), [25, 15, 5]);
  deck.weapons[1].level = 120;
  assert.deepEqual(effects(), [25, 15, 5, 25, 15, 5]);
  assert.equal(calc(deck).otherWeaponSkills.chargeDamageCap.effectivePercent, 30);
  deck.weapons.length = 2;
  assert.deepEqual(effects(), [10, 6, 2]);
});

test("Gugalanna applies from Lv1 to dark allies only and stacks before the gain floor", () => {
  const id = "1040315100";
  const grid = config(id, "1040000000");
  Object.assign(grid.weapons[0], { level: 1, skillLevel: 1, uncapLevel: 0 });
  const deck = resolveCalculatorDeckConfig(grid).deck;
  const gain = (element, mc) => resolveWeaponAttackSequence(deck, {}, element, mc).gainModifier;
  assert.equal(gain("6", true), -193);
  assert.equal(gain("6", false), -200);
  assert.equal(gain("4", false), 0);
  assert.equal(gain("4", true), 7);
  const sub = resolveCalculatorDeckConfig(config("1040014300", id)).deck;
  assert.equal(resolveWeaponAttackSequence(sub, {}, "6").gainModifier, 0);
  for (const count of [1, 2, 3]) {
    assert.equal(normalChargeGain(count, gain("6", true)), 0);
    assert.equal(normalChargeGain(count, gain("6", true), 1), count);
  }
});

test("Gugalanna preserves stored charge through attacks, ally CAs and Tell Ibrahim II expiry", () => {
  const deck = config("1040315100");
  deck.protagonist.completedJobIds = ["250201"];
  deck.characters.push({ slot: 1, position: "front", characterId: "3040456000", level: 80, attackOverride: 40000, hpOverride: 10000 });
  const r = request(deck);
  r.protagonistCharge.gauge = 23;
  r.characters[0].chargeGauge = 31;
  const gauges = (turn, slot) => turn.events.filter(e => e.effect === "charge-ready" && e.actorPosition === slot).map(e => e.value);
  const first = calculateBattleTurn(r);
  assert.deepEqual(gauges(first, 0), [24]);
  assert.deepEqual(gauges(first, 1), [31]);
  r.ilsaChargeEnabled = true;
  r.characters[0].chargeGauge = 100;
  const ally = calculateBattleTurn(r);
  assert.ok(ally.events.some(e => e.kind === "charge-attack" && e.actorPosition === 1));
  assert.deepEqual(gauges(ally, 0), [24]);
  Object.assign(deck.weapons[0], { level: 250, uncapLevel: 6, skillLevel: 1 });
  r.characters[0].chargeGauge = 31;
  r.protagonistCharge.enabled = true;
  const opening = calculateBattleTurn(r);
  assert.deepEqual(gauges(opening, 0), [100, 0, 100]);
  assert.ok(gauges(opening, 1).length >= 2 && gauges(opening, 1).every(g => g === 31));
  r.state = { ...opening.endState, turn: 4 };
  r.protagonistCharge.gauge = 100;
  const fourth = calculateBattleTurn(r);
  assert.deepEqual(gauges(fourth, 0), [0]);
  r.state = fourth.endState;
  r.protagonistCharge.gauge = 0;
  assert.deepEqual(gauges(calculateBattleTurn(r), 0), [3]);
  deck.protagonist.completedJobIds = [];
  assert.deepEqual(gauges(calculateBattleTurn(r), 0), [0]);
});

test("Tell Ibrahim II applies once at start and once at the end of turns 1–3 from Lv220", () => {
  function charges(level, turn, main = true) {
    const id = "1040315100";
    const deck = main ? config(id) : config("1040014300", id);
    Object.assign(deck.weapons.at(-1), { level, uncapLevel: 6 });
    const r = request(deck);
    if (turn > 1) r.state = { ...calculateBattleTurn(r).endState, turn };
    return calculateBattleTurn(r).events.filter(e => e.name.includes("イブラーム")).map(e => e.value);
  }
  assert.deepEqual(charges(219, 1), []);
  assert.deepEqual(charges(220, 1), [100, 100]);
  assert.deepEqual(charges(250, 1), [100, 100]);
  assert.deepEqual(charges(250, 1, false), []);
  assert.deepEqual(charges(220, 3), [100]);
  assert.deepEqual(charges(250, 4), []);
});

test("Charge gain boosts use actual swings and apply only to eligible actors and third skills", () => {
  const dainsleif = "1040000000", venustas = "1040900100", onikiri = "1040913600", ultima = "1040011900";
  const deck = config(onikiri, dainsleif, venustas, ultima);
  const gain = (mc = true) => resolveWeaponAttackSequence(resolveCalculatorDeckConfig(deck).deck, {}, "6", mc).gainModifier;
  assert.equal(gain(), 57);
  assert.equal(gain(false), 0);
  deck.weapons[0].level = 119;
  assert.equal(gain(), 7);
  Object.assign(deck.weapons[3], { level: 200, uncapLevel: 5, skill3Id: "1810" });
  assert.equal(gain(false), 10);
  assert.equal(gain(), 17);
  deck.weapons[3].skill3Id = "1811";
  assert.equal(gain(), 7);
  assert.equal(normalChargeGain(3, 10, 1), 11 + 14 + 17 + 3);
  assert.deepEqual([1,2,3].map(n => normalChargeGain(n, -35)), [7,15,25]);
  assert.equal(normalChargeGain(3, -35, 1), 28);
  assert.equal(normalChargeGain(2, -100), 0);
  for (const [id, amount] of [[dainsleif, 11], [venustas, 11], [onikiri, 15]]) {
    const turn = calculateBattleTurn(request(config(id)));
    assert.equal(turn.events.find(e => e.effect === "charge-ready").value, amount);
  }
});

test("Glory uses the corresponding aura for four separate rates, Chain Force affects every element without aura", () => {
  for (const [id, summon, rate] of [
    ["1040515300", "2040094000", 2.7], ["1040319600", "2040100000", 2.7],
    ["1040913900", "2040090000", 2.7], ["1040619000", "2040027000", 2.7], ["1040619000", "2040084000", 1],
  ]) {
    const s = calc(boost(config(id, "1040011200"), summon)).otherWeaponSkills;
    const actual = [s.chargeDamage, s.chargeDamageCap, s.chainBurstDamage, s.chainBurstCap].map(x => x.effectivePercent);
    assert.deepEqual(actual, [12.5 * rate, 6.8 * rate, 14.5 * rate + 50, 6.8 * rate + 30].map(v => +v.toFixed(6)));
  }
  const medium = calc(config("1040817000")).otherWeaponSkills;
  assert.equal(medium.chainBurstDamage.effectivePercent, 11);
  assert.equal(medium.chainBurstCap.effectivePercent, 5);
  const capped = calc(config(...Array(4).fill("1040011200"))).otherWeaponSkills;
  assert.equal(capped.chainBurstDamage.effectivePercent, 120);
  assert.equal(capped.chainBurstCap.effectivePercent, 100);
  assert.equal(capped.chargeDamageCap.effectivePercent, 0);
});

test("Huanglong Spear is main only, unboosted and protects against seal", () => {
  const main = calc(boost(config("1040207900"), "2040080000")).otherWeaponSkills;
  assert.equal(main.chargeDamage.effectivePercent, 20);
  assert.equal(main.chargeDamageCap.effectivePercent, 20);
  assert.ok(main.chargeSealImmune);
  assert.equal(calc(config("1040609900", "1040207900")).otherWeaponSkills.chargeSealImmune, false);
});

test("two Crimson Scales fit the 22 low-HP normal hits with one 1% contribution per weapon", () => {
  const input = request(config("1040017200", "1040315900", "1040315900")).calculation;
  // One feasible pre-roll damage per actor and foe type, not measured base stats.
  for (const [hp, expected, base, hits] of [
    [240000, 4800, 16989, [22537, 21178, 21908, 21569, 21569, 22095, 21076, 21637]],
    [240000, 4800, 10005.5, [14506, 15226, 14516, 15016, 14766]],
    [4000, 80, 13068.3, [13698, 13410, 13149, 13057, 12600]],
    [4000, 80, 7689, [8000, 7554, 7385]],
    [6000, 120, 13068.3, [13359]],
  ]) {
    input.enemy.maxHp = hp;
    const result = calculateNormalAttackFromRequest(input).result;
    const addition = result.bodyDamageAttenuation.supplementalDamagePerHit;
    assert.equal(addition, expected);
    assert.equal(result.abilityDamage.supplementalDamagePerHit, expected);
    const rolls = new Set(Array.from({ length: 101 }, (_, i) => Math.ceil(base * (950 + i) / 1000) + addition));
    for (const hit of hits) assert.ok(rolls.has(hit), String(hit));
  }
});

test("1788 reproduces fire two-chains and adds once after three- and four-chain attenuation", () => {
  const records = [
    [0, [90_575, 36_779], 50_147],
    [1, [196_403, 120_942], 174_956],
    [2, [317_056, 222_522], 312_460],
    [2, [714_903, 497_268, 505_615], 1_001_839],
    [2, [455_188, 311_058, 312_154], 666_161],
    [2, [2_013_936, 1_176_119, 1_233_265], 1_582_723],
    [0, [2_149_091, 1_256_060, 1_520_329, 1_288_989], 1_791_939],
    [0, [2_762_101, 1_576_143, 1_724_980, 1_516_872], 1_802_694],
    [2, [2_041_450, 1_232_762, 1_247_024, 1_188_433], 1_887_964],
  ];
  const predicted = records.map(([copies, parents]) => {
    const deck = config("1040017200", ...Array(copies).fill("1040315900"));
    const skills = calculateOtherWeaponSkills(resolveCalculatorDeckConfig(deck).deck, 1_000_000_000);
    const supplementalDamage = skills.supplementalDamage.effectiveAmount;
    assert.equal(supplementalDamage, copies * 50_000);
    // Each recorded CA already includes its own supplemental damage.
    return calculateChainBurst(parents, {
      elementCode: "1", superiorityPercent: 50, damagePercent: 5, capPercent: 5, supplementalDamage,
    }).damage;
  });
  assert.deepEqual(predicted, records.map(([, , damage]) => damage));
});

test("Chain Burst uses only the first four actual parents and applies its own cap", () => {
  const modifiers = { elementCode: "3", superiorityPercent: 50, damagePercent: 0, capPercent: 0 };
  const burst = (...values) => calculateChainBurst(values, modifiers);
  assert.equal(burst(10), undefined);
  assert.equal(burst(100, 100).damage, 75);
  assert.equal(burst(100, 101).raw, 76.5);
  assert.equal(burst(100, 100, 101).raw, 151.5);
  assert.equal(burst(100, 100, 102).raw, 151.5);
  assert.equal(burst(100, 100, 103).raw, 151.5);
  assert.equal(burst(100, 100, 100, 101).raw, 300.75);
  for (const parents of [[100,100], [1e8,1e8,1e8,1e8]]) {
    const result = calculateChainBurst(parents, {...modifiers, supplementalDamage:50000});
    assert.equal(result.raw, burst(...parents).raw);
    assert.equal(result.damage, burst(...parents).damage + 50000);
  }
  assert.equal(burst(100, 100, 100).damage, 150);
  assert.equal(burst(100, 100, 100, 100, 99999).damage, 300);
  assert.equal(burst(1600000, 1600000).damage, 1120000);
  modifiers.capPercent = 30;
  assert.equal(burst(1600000, 1600000).damage, 1200000);
  modifiers.superiorityPercent = -25;
  modifiers.damagePercent = 50;
  assert.equal(burst(100, 100).damage, 57);
});

test("status echoes require the declared debuff and respect main hand conditions", () => {
  for (const [id, condition] of [["1040004400", { enemyPetrified: true }], ["1040211800", { enemyCharmed: true }],
    ["1040425700", { enemyBountyLevel: 1 }]]) {
    assert.equal(calc(config(id)).pursuitDamage, undefined);
    assert.equal(calc(config(id, id), condition).pursuitDamage.effectivePursuitPercentage, 10);
  }
  const deck = config("1040004400");
  deck.weapons[0].level = 119;
  assert.equal(calc(deck, { enemyPetrified: true }).pursuitDamage, undefined);
  assert.equal(calc(config("1040216000", "1040004400"), { enemyPetrified: true }).pursuitDamage, undefined);
});

test("Blow only on swing 3, strongest passive wins after adding Deathstrike", () => {
  for (const id of ["1040317200", "1040215900", "1040023300", "1040305600", "1040614600"]) {
    const result = calc(config(id, id));
    assert.deepEqual(result.weaponSwings.triple.map(x => x.pursuitPercent), [0, 0, 20]);
    assert.deepEqual(result.weaponSwings.double.map(x => x.pursuitPercent), [0, 0]);
  }
  const water = config("1040918400", "1040215900");
  assert.deepEqual(calc(water).weaponSwings.triple.map(x => x.pursuitPercent), [4.5, 4.5, 20]);
  const stronger = calc(boost(config("1040918400", "1040215900", "1040918400"), "2040100000"));
  assert.equal(stronger.pursuitDamage.effectivePursuitPercentage, 24.3);
  assert.equal(stronger.weaponSwings, undefined);
  const astral = config("1040216000", "1040311800");
  assert.equal(calc(astral).weaponSwings, undefined);
  Object.assign(astral.weapons[1], { level: 200, uncapLevel: 5 });
  assert.deepEqual(calc(astral).weaponSwings.triple.map(x => x.pursuitPercent), [10, 10, 10]);
  assert.ok(calc(config("1040311800")).weaponSwings);
});

test("Falsehood and Rhomphaia change charge gain once per action, independent of split count", () => {
  const wind = config("1040217400");
  const turn = () => calculateBattleTurn(request(wind));
  const first = turn();
  const attack = first.events.find(e => e.kind === "normal");
  assert.equal(attack.attackCount, 3);
  assert.equal(attack.bodyHitCount, 9);
  assert.equal(attack.calculation.multiattackRates.tripleAttackRatePercent, 100);
  assert.equal(first.events.find(e => e.effect === "charge-ready").value, 25);
  wind.weapons.push({ ...wind.weapons[0], weaponId: "1040212600", slot: 2, position: "grid", level: 200, uncapLevel: 5, skill3Id: "1726" });
  const suppressed = turn();
  assert.equal(suppressed.events.find(e => e.kind === "normal").pursuitHitCount, 9);
  assert.equal(suppressed.events.find(e => e.effect === "charge-ready").value, 0);
  wind.weapons[1].skill3Id = "2213";
  assert.equal(turn().events.find(e => e.kind === "normal").pursuitHitCount, 0);
});

function simulator(t, deck, reactionSettings) {
  const setup = { request: request(deck).calculation, enemyMaxHp: 1e9, protagonistMaxHp: 50000 };
  const hp = calculateNormalAttackFromRequest(setup.request).battleHp;
  setup.initialShields = { 0: hp.protagonistStart?.shield };
  const state = createInitialBattleState(setup);
  t.mock.method(globalThis, "fetch", async (_url, options) =>
    new Response(JSON.stringify(calculateBattleTurn(JSON.parse(options.body)))));
  return { state, step: async (snapshot, charge = false) =>
    (await simulateTurn(setup, snapshot, "upside", { secondsPerTurn: 15, characters: [], reactionSettings }, undefined, charge)).next };
}

test("Aertire splits by swing, including third-hit Blow on every split", async t => {
  const deck = config("1040517000", "1040023300");
  const result = calc(deck);
  assert.match(localMetrics(result, false, false).values["body-note"], /1\/2\/3hit/);
  const { state, step } = simulator(t, deck);
  const next = await step(state);
  assert.equal(next.events.filter(e => e.kind === "damage").length, 6);
  assert.equal(next.events.filter(e => e.kind === "pursuit").length, 3);
  deck.weapons[0].level = 119;
  assert.deepEqual(calc(deck).weaponSwings.triple.map(x => x.split), [1, 1, 1]);
});

const observedBarriers = [
  ["1040409100", 40, 1, 10, "274", 1000],
  ["1040609900", 1, 3, 1, "277", 300],
  ["1040609900", 1, 3, 2, "277", 375],
  ["1040609900", 1, 3, 3, "277", 450],
  ["1040609900", 1, 3, 4, "277", 525],
  ["1040609900", 1, 3, 5, "277", 600],
  ["1040609900", 1, 3, 6, "277", 675],
  ["1040609900", 1, 3, 7, "277", 750],
  ["1040609900", 1, 3, 8, "277", 825],
  ["1040609900", 1, 3, 9, "277", 900],
  ["1040609900", 1, 4, 11, "277", 1050],
  ["1040609900", 1, 4, 12, "277", 1100],
  ["1040609900", 1, 4, 13, "277", 1150],
  ["1040609900", 1, 4, 14, "277", 1200],
  ["1040609900", 150, 4, 15, "277", 1250],
];

test("observed opening barriers match the recorded single-weapon setups, independently of provisional levels", () => {
  for (const [weapon, level, uncapLevel, skillLevel, id, amount] of observedBarriers) {
    const d = config(weapon);
    Object.assign(d.weapons[0], { level, skillLevel, uncapLevel });
    const effect = resolveCalculatorDeckConfig(d).deck.effectiveWeaponSkillEffects.find(e => e.sourceSkillId === id);
    assert.equal(effect.verificationStatus, "検証済み");
    assert.equal(calculateNormalAttackFromRequest(request(d).calculation).battleHp.protagonistStart.shield, amount);
  }
});

test("277 follows slot 1 when two Mithra Gauntlets swap slots, even with unordered input", () => {
  for (const [first, second, amount] of [[1, 15, 300], [15, 1, 1250]]) {
    const d = config("1040609900", "1040609900");
    for (const [i, skillLevel] of [first, second].entries()) {
      Object.assign(d.weapons[i], { skillLevel, level: skillLevel === 1 ? 1 : 150, uncapLevel: skillLevel === 1 ? 3 : 4 });
    }
    d.weapons.reverse();
    assert.equal(calculateNormalAttackFromRequest(request(d).calculation).battleHp.protagonistStart.shield, amount);
  }
});

test("277 uses slot 2 over the stronger slot 3 with Huanglong Gauntlet in slot 1", () => {
  const d = config("1040607100", "1040609900", "1040609900");
  Object.assign(d.weapons[0], { level: 200, skillLevel: 20, uncapLevel: 5 });
  Object.assign(d.weapons[1], { level: 1, skillLevel: 1, uncapLevel: 3 });
  const shields = resolveCalculatorDeckConfig(d).deck.effectiveWeaponSkillEffects
    .filter(e => e.kind === "battle-start-shield");
  assert.deepEqual(shields.map(e => [e.sourceWeaponSlot, e.sourceSkillId]), [[2, "277"]]);
  assert.equal(calculateNormalAttackFromRequest(request(d).calculation).battleHp.protagonistStart.shield, 300);
});

test("sub-only barriers use the first same-element slot even if its SLv is unresolved", () => {
  const d = config("1040513700", "1040409100", "1040609900", "1040609900");
  const shield = () => calculateNormalAttackFromRequest(request(d).calculation).battleHp.protagonistStart.shield;
  for (const [weapon, , , skillLevel, , amount] of observedBarriers) {
    if (weapon !== "1040609900") continue;
    d.weapons[2].skillLevel = skillLevel;
    assert.equal(shield(), amount);
  }
  // All levels are now covered. Simulate an incomplete first shield without changing the catalog.
  const weapons = resolveCalculatorDeckConfig(d).deck.weapons.map((weapon, i) =>
    i === 2 ? { ...weapon, skillLevel: undefined } : weapon);
  const { effects, issues } = resolveEffectiveWeaponSkillEffects(weapons);
  assert.ok(issues.some(i => i.code === "weapon-skill-level-unresolved" && i.path === "weapons.2.skillLevel"));
  assert.ok(!effects.some(e => e.kind === "battle-start-shield" && e.elementCode === "5"));
});

test("Preemptive barriers apply once and are consumed before HP", async t => {
  const amounts = new Map(observedBarriers.map(([, , , level, , amount]) => [level, amount]));
  assert.equal(amounts.size, 15);
  for (const id of ["1040409100", "1040404400", "1040609900", "1040408700"]) {
    const deck = config(id);
    for (const [skillLevel, shield] of amounts) {
      deck.weapons[0].skillLevel = skillLevel;
      const effect = resolveCalculatorDeckConfig(deck).deck.effectiveWeaponSkillEffects.find(e => e.kind === "battle-start-shield");
      const observed = observedBarriers.some(([weapon, , , slv]) => weapon === id && slv === skillLevel);
      assert.equal(effect?.verificationStatus, observed ? "検証済み" : "下書き");
      assert.equal(calculateNormalAttackFromRequest(request(deck).calculation).battleHp.protagonistStart.shield, shield);
    }
  }
  const deck = boost(config("1040408700", "1040408700", "1040609900"), "2040090000");
  deck.weapons[0].skillLevel = 10;
  const { state, step } = simulator(t, deck, { greatShieldChance: 0 });
  assert.equal(state.party[0].shield.amount, 1000);
  state.enemy.attacks = true;
  const next = await step(state);
  assert.equal(next.party[0].shield.amount, 0);
  assert.equal(next.party[0].hp, 50000 - 9500 + 1000);
  assert.equal((await step(next)).party[0].hp, next.party[0].hp - 9500);
});

test("Web rolls both CA parents once and emits exactly one burst, never on a single CA", async t => {
  const deck = config("1040014300", "1040913900", "1040011200");
  deck.characters = party;
  const { state, step } = simulator(t, deck);
  state.party[0].charge = 100;
  assert.ok(!(await step(state, true)).events.some(e => e.kind === "chain-burst"));
  state.party[3].charge = 100;
  const next = await step(state, true);
  const charges = next.events.filter(e => e.kind === "charge-attack");
  const burst = next.events.filter(e => e.kind === "chain-burst");
  assert.equal(charges.length, 2);
  assert.equal(burst.length, 1);
  const sum = charges.reduce((n, e) => n + e.amount, 0);
  // The example party boosts normal skills by 20%. Chain Force remains unboosted.
  assert.equal(burst[0].amount, Math.ceil(Math.ceil(sum / 4) * 1.5 * (1 + (50 + 14.5 * 1.2) / 100)));
});
