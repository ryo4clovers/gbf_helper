import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import { resolveEffectiveWeaponSkillEffects } from "../../../../packages/calculator/weapon/weaponEffectResolver.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";

const efes = "1040025900";
const credo = "1040516900";
const zeus = "2040080000";
const luminiera = "2040047000";

function resolve(ids: string[], summonId?: string, level = 150, skillLevel = 15) {
  const input: CalculatorDeckConfig = {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    characters: [],
    weapons: ids.map((weaponId, i) => ({
      weaponId, slot: i + 1, position: i ? "grid" : "main", level, skillLevel, attackOverride: 2000, hpOverride: 200,
    })),
    summons: summonId ? [{ slot: 1, position: "main", summonId, level: 250, uncapLevel: 6 }] : [],
  };
  const result = resolveCalculatorDeckConfig(input);
  assert.ok(!result.issues.some(i => i.code === "multiple-weapon-skill-boosts-assumed-additive"));
  return result.deck;
}

type Deck = ReturnType<typeof resolve>;
const effects = (deck: Deck, id: string) => deck.effectiveWeaponSkillEffects!.filter(e => e.sourceSkillId === id);
const values = (deck: Deck, id: string) => effects(deck, id).map(e => e.effectiveAmountPercent);
const copies = (id: string, n: number): string[] => Array(n).fill(id);

for (const [boostId, weaponId, attackId, starId, element] of [
  ["2292", "1040423100", "94", "2299", "1"],
  ["2293", "1040119700", "66", "2300", "2"],
  ["2294", "1040026300", "71", "2301", "3"],
  ["2295", "1040516800", "43", "2302", "4"],
  ["2296", credo, "101", "2303", "5"],
  ["2297", "1040618800", "116", "2304", "6"],
]) {
  test("Omega boost " + boostId + " starts at Lv1 and does not require its own summon", () => {
    const first = resolve([weaponId], undefined, 1, 1);
    assert.deepEqual(values(first, boostId), [20]);
    assert.equal(effects(first, boostId)[0].elementCode, element);
    assert.deepEqual(values(first, attackId), [7.2]);
    assert.deepEqual(values(first, starId), []);
    const grid = resolve([efes, weaponId]);
    assert.deepEqual(values(grid, attackId), [21.6]);
    assert.deepEqual(values(grid, starId), [2, 1]);
    assert.deepEqual(values(grid, "849"), [15.6, 3.9]);
    assert.deepEqual(effects(grid, boostId)[0].appliedModifiers, []);
  });

  test("Omega boost " + boostId + " stops at five sources, keeping base and effective values distinct", () => {
    for (const n of [4, 5, 6]) {
      const deck = resolve(copies(weaponId, n));
      const expected = Array.from({ length: n }, (_, i) => i < 5 ? 20 : 0);
      assert.deepEqual(values(deck, boostId), expected);
      assert.ok(effects(deck, boostId).every(e => e.baseAmountPercent === 20));
      assert.deepEqual(effects(deck, attackId)[0].appliedModifiers.map(m => m.amountPercent), expected);
      assert.deepEqual(values(deck, attackId), Array(n).fill(n === 4 ? 32.4 : 36));
    }
  });
}

test("Efes boosts both Celere components and all three normal prefixes, including in grid slots", () => {
  const first = resolve([efes], undefined, 1, 1);
  assert.deepEqual(values(first, "2029"), [30]);
  assert.deepEqual(values(first, "849"), [1.3, 1.43]);
  const deck = resolve(["1040000500", "1040116900", efes, credo]);
  assert.deepEqual(values(deck, "17"), [18.85]);
  assert.deepEqual(values(deck, "29"), [23.4]);
  assert.deepEqual(values(deck, "849"), [15.6, 3.9]);
  assert.deepEqual(values(deck, "101"), [21.6]);
});

test("Efes and Credo cap independently before adding the matching summon aura", () => {
  const ids = [...copies(efes, 4), ...copies(credo, 6)];
  for (const [summonId, normal, crit, magna] of [[zeus, 43.2, 10.8, 36], [luminiera, 22.8, 5.7, 66.6]] as const) {
    const deck = resolve(ids, summonId);
    assert.deepEqual(values(deck, "2029"), [30, 30, 30, 0]);
    assert.deepEqual(values(deck, "2296"), [20, 20, 20, 20, 20, 0]);
    assert.deepEqual(values(deck, "849").slice(0, 2), [normal, crit]);
    assert.deepEqual(values(deck, "101"), Array(6).fill(magna));
  }
});

test("normal boost limits also govern the 280% condition before and after a character passive", () => {
  const deck = resolve([...copies(efes, 4), credo], zeus);
  // Neither a fourth Efes nor a matching-element Omega boost can take 260% to 280%.
  deck.weapons[0].skills.push({ sourceKey: "skill4", name: "threshold", effects: [{
    kind: "ex-attack-up", elementCode: "5", amountPercent: 1,
    activationCondition: { kind: "skill-boost-range", boostGroup: "any",
      targetSkillNamePrefixes: ["光", "騎解方陣"], minimumPercent: 280 },
  }] });
  const run = (amountPercent: number) => resolveEffectiveWeaponSkillEffects(deck.weapons, deck.summons, undefined, [{
    characterSlot: 1, characterId: "test", characterName: "test", passiveName: "test", elementCode: "5",
    boostGroup: "normal", prefixes: ["光"], amountPercent, verificationStatus: "下書き", source: "test",
  }]).effects;
  assert.ok(!run(19).some(e => e.sourceSkillName === "threshold"));
  const at = run(20);
  assert.ok(at.some(e => e.sourceSkillName === "threshold"));
  assert.equal(at.find(e => e.sourceSkillId === "849" && e.kind === "normal-attack-up")?.effectiveAmountPercent, 45.6);
});
