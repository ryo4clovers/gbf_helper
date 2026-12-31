import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateCharacterDisplayedStats, characterAwakeningBonuses } from "../../../../packages/calculator/character/characterDisplayedStats.ts";
import { resolveCalculatorDeckConfig } from "../../../../packages/calculator/deck/calculatorDeckResolver.ts";
import type { CalculatorDeckCharacterConfig } from "../../../../packages/calculator/types/types.ts";
import { characterBonusesFor } from "../../../../packages/calculator/environment/characterBonuses.ts";
import { CROSS_FATE_EPISODES, CROSS_FATE_REWARDS } from "../../../../packages/calculator/environment/crossFate.ts";
import { hasCharacterNormalAttackModel } from "../../../../packages/calculator/character/characterNormalAttack.ts";
import { catalogBonusId, characterStatCatalog } from "../../../../packages/calculator/character/characterCatalogView.ts";

const character = (): CalculatorDeckCharacterConfig => ({ slot: 1, position: "front", characterId: "dark-ssr-ilsa-yukata", level: 80,
  displayedStatMode: "auto", plusMark: 10, awakening: { level: 10, formCode: "4" },
  limitBonuses: { attackFlatBonus: 500, hpFlatBonus: 250 },
  mastery: { earring: [], ring: [{ bonusId: "10001", name: "攻撃力", value: 600, unit: "flat" }, { bonusId: "10002", name: "HP", value: 150, unit: "flat" }] } });

test("automatic stats compose base, strengthening and equipment without reusing cached totals", () => {
  const c = { ...character(), attackOverride: 1, hpOverride: 1 };
  const weapons = [{ weaponKindCode: "6", stats: { attack: 1003, hp: 23 } }];
  const actual = calculateCharacterDisplayedStats(c, weapons, [{ attack: 300, hp: 50 }]);
  assert.equal(actual.attack, 11200 + 30 + 3000 + 500 + 600 + 1003 + 200 + 300);
  assert.equal(actual.hp, 1266 + 10 + 250 + 150 + 23 + 50);
  assert.deepEqual(actual.issues, []);
  assert.equal(c.attackOverride, 1, "input is immutable");
  weapons[0].stats.attack += 5;
  assert.equal(calculateCharacterDisplayedStats(c, weapons, [{ attack: 300, hp: 50 }]).attack, actual.attack! + 6);
  assert.equal(calculateCharacterDisplayedStats({ ...c, displayedStatMode: "manual" }, weapons, []).attack, 1);
});

test("unknown levels, styles and unresolved equipment do not return stale cached values", () => {
  for (const c of [{ ...character(), level: 79 }, { ...character(), characterId: "unknown-style" }]) {
    const actual = calculateCharacterDisplayedStats({ ...c, attackOverride: 999 }, [], []);
    assert.equal(actual.attack, undefined); assert.ok(actual.issues.length);
  }
  assert.equal(calculateCharacterDisplayedStats(character(), [{}], []).attack, undefined);
  assert.equal(calculateCharacterDisplayedStats(character(), [], [undefined]).hp, undefined);
});

test("awakening types use their own flat and charge bonuses", () => {
  assert.deepEqual(characterAwakeningBonuses(10, "1"), { attack: 4000, hp: 2000, chargeDamagePercent: 20, chargeCapPercent: 0 });
  assert.deepEqual(characterAwakeningBonuses(10, "2"), { attack: 8000, hp: 0, chargeDamagePercent: 25, chargeCapPercent: 15 });
  assert.deepEqual(characterAwakeningBonuses(10, "3"), { attack: 1000, hp: 4000, chargeDamagePercent: 0, chargeCapPercent: 0 });
  assert.deepEqual(characterAwakeningBonuses(10, "4"), { attack: 3000, hp: 0, chargeDamagePercent: 5, chargeCapPercent: 0 });
  assert.deepEqual(characterAwakeningBonuses(), { attack: 0, hp: 0, chargeDamagePercent: 0, chargeCapPercent: 0 });
});

test("favorite applies once to the exact version, keeping manual totals and other versions intact", () => {
  const settings = { favoriteCharacterId: "3040288000", completedCrossFateIds: ["26030"] };
  const anila = { ...character(), characterId: "wind-ssr-anila-summer", attackOverride: 100, hpOverride: 10 };
  const base = calculateCharacterDisplayedStats(anila, [], []);
  const boosted = calculateCharacterDisplayedStats(anila, [], [], 0, settings);
  assert.equal(boosted.attack, base.attack! + 250);
  assert.equal(boosted.hp, base.hp! + 100);
  assert.equal(boosted.breakdown?.attack.crossFate, 0);
  const manual = calculateCharacterDisplayedStats({ ...anila, displayedStatMode: "manual" }, [], [], 0, settings);
  assert.equal(manual.attack, 100);
  assert.equal(manual.hp, 10);
  assert.deepEqual(characterBonusesFor("3040027000", settings).crossFate, { attack: 530, hp: 0 });
  assert.equal(characterBonusesFor("3040027000", settings).favorite.attack, 0);
  assert.notEqual(catalogBonusId("earth-ssr-shindara-super"), "3040377000");
});

test("cross-fate rewards use completion count for both partners, regardless of order, including skill unlocks", () => {
  assert.equal(Object.keys(CROSS_FATE_EPISODES).length, 101);
  for (const pair of Object.values(CROSS_FATE_EPISODES)) {
    assert.notEqual(pair[0], pair[1]);
    for (const id of pair) assert.ok(CROSS_FATE_REWARDS[id]?.length, id);
  }
  const bonus = (id: string, ...completedCrossFateIds: string[]) => characterBonusesFor(id, { completedCrossFateIds });
  assert.deepEqual(bonus("3040006000", "26025").crossFate, { hp: 270, attack: 0 });
  assert.deepEqual(bonus("3040006000", "26011"), bonus("3040006000", "26025", "26025"));
  assert.equal(bonus("3040044000", "26025").count, 1);
  assert.equal(bonus("3030037000", "26037").crossFate.attack, 400);
  assert.equal(bonus("3020006000", "26037").count, 0);
  assert.equal(bonus("3020029000", "26082").unlocksSkill, true);
  assert.deepEqual(bonus("3020029000", "26082", "26019", "26059").crossFate, { hp: 160, attack: 130 });
});

test("pre-bonus totals resolve by catalog ID, remain stable across recalculation, and never boost the protagonist", () => {
  const config = { schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { elementCode: "1", attackOverride: 1000, hpOverride: 1000,
      characterBonuses: { favoriteCharacterId: "3040006000", completedCrossFateIds: ["26025", "26011"] } },
    weapons: [], summons: [], characters: [{ slot: 1, position: "front", characterId: "fire-ssr-yuel-fire",
      displayedStatMode: "beforeBonuses", statsBeforeBonuses: { attack: 12000, hp: 2000 } }] };
  const result = resolveCalculatorDeckConfig(config);
  assert.equal(result.deck.protagonist.attack, 1000);
  assert.equal(result.deck.characters[0].attack, 12610);
  assert.equal(result.deck.characters[0].hp, 2370);
  Object.assign(config.characters[0], { attackOverride: 12610, hpOverride: 2370 });
  assert.deepEqual(resolveCalculatorDeckConfig(config).characterStats, result.characterStats);
});

test("resolver excludes support and sub summons from character display stats", () => {
  const result = resolveCalculatorDeckConfig({ schemaVersion: 1, format: "gbf-helper-calculator-deck",
    protagonist: { elementCode: "6", attackOverride: 1000, hpOverride: 1000 }, characters: [character()], weapons: [],
    summons: [
      { slot: 1, position: "main", summonId: "unknown-main", attackOverride: 100, hpOverride: 20 },
      { slot: 2, position: "grid", summonId: "unknown-grid", attackOverride: 200, hpOverride: 40 },
      { slot: 3, position: "sub", summonId: "unknown-sub", attackOverride: 5000, hpOverride: 5000 },
    ] });
  const expected = calculateCharacterDisplayedStats(character(), [], [{ attack: 300, hp: 60 }]);
  assert.equal(result.deck.characters[0].attack, expected.attack);
  assert.equal(result.deck.characters[0].hp, expected.hp);
});

test("SSR base points resolve by exact level without expanding the combat model", () => {
  const entries = characterStatCatalog();
  assert.equal(Object.keys(entries).filter(hasCharacterNormalAttackModel).length, 6);
  assert.equal(hasCharacterNormalAttackModel("3040036000"), false);
  const totals: Record<number, number> = {};
  for (const [characterId, profile] of Object.entries(entries)) {
    for (const { level, attack, hp } of profile.points) {
      const result = calculateCharacterDisplayedStats({ slot: 1, position: "front", displayedStatMode: "auto",
        characterId, level, hpOverride: 1, attackOverride: 1 }, [], []);
      assert.deepEqual([result.hp, result.attack], [hp, attack], characterId + " Lv" + level);
      totals[level] = (totals[level] ?? 0) + 1;
    }
  }
  assert.deepEqual(totals, { 80: 671, 100: 140, 150: 10 });
});

test("Seofon, Feena and Yngwie use only their own levels, source and proficiency", () => {
  const at = (characterId: string, level: number, weapons: { weaponKindCode: string; stats: { attack: number; hp: number } }[] = []) =>
    calculateCharacterDisplayedStats({ slot: 1, position: "front", displayedStatMode: "auto", characterId, level }, weapons, []);
  for (const [level, hp, attack] of [[80, 1477, 10777], [100, 1777, 12777], [150, 1977, 14777]]) {
    const result = at("wind-ssr-siete-normal", level);
    assert.deepEqual([result.hp, result.attack], [hp, attack]);
  }
  assert.equal(at("wind-ssr-siete-normal", 140).hp, undefined);
  assert.equal(at("wind-ssr-seofon-event", 100).attack, undefined);
  assert.equal(at("earth-ssr-caim-normal", 120).hp, undefined);
  assert.match(at("wind-ssr-feena-normal", 100).source!, /kamigame/);
  const sword = [{ weaponKindCode: "1", stats: { attack: 1003, hp: 50 } }];
  const normal = at("water-ssr-yngwie-normal", 100, sword);
  const shift = at("water-ssr-yngwie-shift", 100, sword);
  assert.deepEqual([normal.hp, normal.attack], [2260, 9903]);
  assert.deepEqual([shift.hp, shift.attack], [1490, 13003]);
  assert.equal(at("water-ssr-yngwie-shift", 80).hp, undefined);
});
