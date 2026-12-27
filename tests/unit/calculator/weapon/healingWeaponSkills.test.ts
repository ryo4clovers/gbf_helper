import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import { calculateProtagonistHp } from "../../../../packages/calculator/protagonist/protagonistHpCalculator.ts";
import type { CalculatorDeckConfig } from "../../../../packages/calculator/types/types.ts";
import { calculateOtherWeaponSkills } from "../../../../packages/calculator/weapon/otherWeaponSkillCalculator.ts";
import { loadIncrementalWeaponCatalog } from "../../../../packages/calculator/weapon/weaponCatalog.ts";

const scepter = "1040401400";
const mare = "1040916500";
const credo = "1040219100";
const vertrauen = "1040420100";
const gated = new Set(["1040813000", "1040801100", "1040817100", "1040400300"]);

function config(...ids: string[]): CalculatorDeckConfig {
  return {
    schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
    weapons: ids.map((weaponId, i) => ({ weaponId, slot: i + 1, position: i ? "grid" : "main",
      level: 150, skillLevel: 15, attackOverride: 2000, hpOverride: 200 })),
    characters: [], summons: [],
  };
}

function resolve(input: CalculatorDeckConfig, summonId?: string) {
  const { deck, issues } = resolveCalculatorDeckConfig(summonId ? { ...input,
    summons: [{ slot: 1, position: "main", summonId, level: 250, uncapLevel: 6 }] } : input);
  return { deck, issues, cap: calculateOtherWeaponSkills(deck).healingCap };
}

const { skills } = loadIncrementalWeaponCatalog();
for (const [id, element, weapons, amounts] of [
  ["255", "1", "1040406800", [1, 5, 7.5]],
  ["256", "2", "1040421500", [1, 5, 7.5]],
  ["257", "3", "1040619800 1040621300", [1, 5, 7.5]],
  ["258", "4", "1040213100 1040408200 1040620800", [1, 5, 7.5]],
  ["259", "5", "1040220500 1040423000 1040818000", [1, 5, 7.5]],
  ["260", "6", "1040123000 1040816800", [1, 5, 7.5]],
  ["261", "1", "1040408100 1040914000", [3, 7.5, 10]],
  ["262", "2", "1040122100 1040813000", [3, 7.5, 10]],
  ["263", "3", "1040028600 1040213900 1040801100 1040806100 1040813200 1040817100", [3, 7.5, 10]],
  ["264", "4", "1040422000 1040808500", [3, 7.5, 10]],
  ["265", "5", "1040020100 1040029300 1040813800", [3, 7.5, 10]],
  ["266", "6", "1040027600 1040616800", [3, 7.5, 10]],
  ["268", "2", vertrauen, [5, 10, 15]],
  ["269", "3", "1040316400 1040404400 1040420800", [5, 10, 15]],
  ["270", "4", "1040419800", [5, 10, 15]],
  ["271", "5", "1040114900 1040400300", [5, 10, 15]],
  ["272", "6", "1040409200 1040713200", [5, 10, 15]],
  ["68", "2", scepter, [5, 10, 15, 17.5]],
  ["2444", "2", mare, [3, 7.5, 10]],
  ["2321", "5", credo, [3, 7.5, 10]],
] as const) {
  test("Healing " + id + " applies to the matching element at each weapon's unlock level", () => {
    const group = ["68", "2321", "2444"].includes(id) ? "magna" : "normal";
    const effects = skills.get(id)!.effects.filter(e => e.kind === "healing-cap-up");
    assert.deepEqual(effects.filter(e => [1, 10, 15, 20].includes(e.skillLevel!)).map(e => e.amountPercent), amounts);
    assert.ok(effects.every(e => e.elementCode === element && e.boostGroup === group &&
      !e.protagonistOnly && !e.mainWeaponOnly && e.verificationStatus === "下書き" && e.source));
    const ids = weapons.split(" ");
    const input = config(...ids);
    const levels = ids.some(w => gated.has(w)) ? [undefined, 1, 119, 120] : [1];
    for (const level of levels) {
      for (const weapon of input.weapons) Object.assign(weapon, { level, skillLevel: 1 });
      const { cap } = resolve(input);
      const active = ids.filter(w => !gated.has(w) || (level ?? 0) >= 120);
      assert.deepEqual(cap.contributions.map(e => e.sourceWeaponId), active);
      assert.equal(cap.effectivePercent, amounts[0] * active.length);
      assert.ok(cap.contributions.every(e => e.sourceSkillId === id));
    }
  });
}

// Shade and Suffering also grants HP from Wrath, independently of Auspice.
function auspiceHp(deck: ReturnType<typeof resolve>["deck"], id: string) {
  return calculateProtagonistHp(deck)!.appliedWeaponSkillEffects
    .filter(effect => effect.sourceSkillId === id).map(effect => effect.effectiveAmountPercent);
}

for (const [id, weaponId, element, aura, unlock, uncap, hp, heal] of [
  ["518", "1040425000", "3", "2040084000", 120, 4, 17, 10],
  ["520", "1040423800", "5", "2040080000", 1, 4, 17, 10],
  ["521", "1040318300", "6", "2040090000", 1, 3, 15, 7.5],
  ["2503", "1040426300", "3", "2040084000", 1, 3, 12, 5],
  ["2505", "1040119600", "5", "2040080000", 120, 4, 14, 7.5],
  ["2506", "1040120200", "6", "2040090000", 1, 4, 14, 7.5],
] as const) {
  test("Normal Auspice " + id + " unlocks both effects together and applies primal boosts", () => {
    const input = config(weaponId);
    const weapon = input.weapons[0];
    const medium = hp >= 15;
    for (const level of unlock === 120 ? [undefined, 119, 120] : [1]) {
      Object.assign(weapon, { level, skillLevel: 1 });
      const { deck, cap } = resolve(input);
      const active = level !== undefined && level >= unlock;
      assert.equal(deck.protagonist.elementCode, element);
      assert.deepEqual(auspiceHp(deck, id), active ? [medium ? 6 : 3] : []);
      assert.equal(cap.effectivePercent, active ? (medium ? 3 : 1) : 0);
    }
    Object.assign(weapon, { level: uncap === 4 ? 150 : 100, uncapLevel: uncap, skillLevel: 15 });
    const { deck, cap, issues } = resolve(input, aura);
    assert.deepEqual(auspiceHp(deck, id), [hp * 27 / 10]);
    assert.equal(cap.effectivePercent, heal * 27 / 10);
    assert.deepEqual(cap.contributions.map(c => c.sourceSkillId), [id]);
    assert.ok(!issues.some(i => i.code === "weapon-skill-partially-supported" && i.message.includes(id)));
    deck.protagonist.elementCode = "1";
    assert.equal(calculateOtherWeaponSkills(deck).healingCap.effectivePercent, 0);
  });
}

test("Normal Auspice copies stack with Healing and Omega Auspice in one cap", () => {
  const staff = "1040423800";
  const input = config(staff, staff, "1040119600", credo, "1040423000");
  assert.equal(resolve(input).cap.effectivePercent, 45);
  assert.equal(resolve(input, "2040047000").cap.effectivePercent, 62);
  const { cap } = resolve(input, "2040080000");
  assert.equal(cap.uncappedPercent, 104.5);
  assert.equal(cap.effectivePercent, 100);
});

test("A missing medium Auspice healing row preserves HP and other healing after unlock", () => {
  const input = config("1040426300", "1040425000");
  Object.assign(input.weapons[0], { level: 100, skillLevel: 10 });
  input.weapons[1].skillLevel = 12;
  for (const level of [119, 120]) {
    input.weapons[1].level = level;
    const { deck, issues, cap } = resolve(input);
    assert.equal(cap.effectivePercent, 5);
    assert.deepEqual(auspiceHp(deck, "518"), level === 120 ? [15.8] : []);
    assert.equal(issues.some(i => i.code === "weapon-skill-level-unresolved" && i.message.includes("518")), level === 120);
  }
});

test("normal and Omega Healing scale separately, then share the 100% cap", () => {
  const input = config(vertrauen, mare, scepter, credo);
  assert.equal(resolve(input).cap.effectivePercent, 40);
  assert.equal(resolve(input, "2040100000").cap.effectivePercent, 65.5);
  assert.equal(resolve(input, "2040028000").cap.effectivePercent, 82.5);
  const copies = config(vertrauen, vertrauen, vertrauen, vertrauen, scepter, scepter, mare);
  assert.equal(resolve(copies).cap.effectivePercent, 100);
  const { cap } = resolve(copies, "2040028000");
  assert.equal(cap.uncappedPercent, 168);
  assert.equal(cap.effectivePercent, 100);
});

test("Auspice II boosts both HP and healing, with a distinct HP curve from Omega Aegis", () => {
  const input = config(credo, credo);
  for (const [skillLevel, hp, heal] of [[1, 6, 3], [10, 15, 7.5], [15, 17, 10]]) {
    for (const weapon of input.weapons) weapon.skillLevel = skillLevel;
    const { deck, cap } = resolve(input, "2040047000");
    assert.equal(calculateProtagonistHp(deck)!.weaponSkillHpPercent, hp * 54 / 10);
    assert.equal(cap.effectivePercent, heal * 54 / 10);
  }
  const mixed = resolve(config(credo, "1040301100"), "2040080000");
  assert.equal(calculateProtagonistHp(mixed.deck)!.weaponSkillHpPercent, 35);
  assert.equal(mixed.cap.effectivePercent, 10);
});

test("Scepter uses the large table at SLv20 and respects uncap limits", () => {
  const input = config(scepter);
  for (const [uncapLevel, expected] of [[3, 10], [4, 15], [5, 17.5]]) {
    Object.assign(input.weapons[0], { uncapLevel, skillLevel: 20, level: 200 });
    assert.equal(resolve(input).cap.effectivePercent, expected);
  }
});

test("Auspice resolves only documented effects independently at intermediate levels", () => {
  const input = config(credo);
  input.weapons[0].skillLevel = 5;
  const { deck, issues, cap } = resolve(input);
  assert.equal(cap.effectivePercent, 5);
  assert.equal(calculateProtagonistHp(deck)!.weaponSkillHpPercent, 0);
  assert.ok(issues.some(i => i.code === "weapon-skill-level-unresolved" && i.message.includes("2321")));
});

test("unlisted Healing levels only warn for active copies and preserve other contributions", () => {
  const input = config(scepter, "1040813000", vertrauen);
  input.weapons[1].skillLevel = 12;
  input.weapons[2].skillLevel = 9;
  for (const level of [119, 120]) {
    input.weapons[1].level = level;
    const { cap, issues } = resolve(input);
    const missing = issues.filter(i => i.code === "weapon-skill-level-unresolved");
    assert.equal(missing.some(i => i.message.includes("262")), level === 120);
    assert.ok(missing.some(i => i.message.includes("268")));
    assert.equal(cap.effectivePercent, 15);
  }
});
