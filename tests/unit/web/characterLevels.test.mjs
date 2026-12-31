import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { characterDefaults, characterLevelCaps, characterStage } from "../../../apps/web/calculator/characterLevels.js";

test("character level caps distinguish rarity, edition and available transcendence stages", () => {
  const { maximumLevels } = JSON.parse(readFileSync(new URL("../../../data/catalog/character-level-caps.v1.json", import.meta.url)));
  const { entries } = JSON.parse(readFileSync(new URL("../../../data/catalog/character-images.v1.json", import.meta.url)));
  for (const [characterId, maximum] of Object.entries(maximumLevels)) {
    assert.ok(Object.hasOwn(entries, characterId), characterId);
    const master = { characterId, ...entries[characterId] };
    assert.equal(characterLevelCaps(master).at(-1), maximum, characterId);
  }
  const caps = characterId => characterLevelCaps({ characterId, ...entries[characterId] });
  assert.deepEqual(caps("wind-ssr-grimnir-valentine"), [40, 50, 60, 70, 80]);
  assert.deepEqual(caps("wind-ssr-grimnir-limited"), [40, 50, 60, 70, 80, 100]);
  assert.deepEqual(caps("fire-sr-lyria-normal"), [30, 40, 50, 60, 70, 90]);
  assert.deepEqual(caps("earth-r-walder-normal"), [20, 30, 40, 50]);
  assert.equal(caps("earth-ssr-caim-normal").at(-1), 120);
  assert.equal(caps("earth-ssr-robelia-normal").at(-1), 100);
  assert.deepEqual(caps("wind-ssr-siete-normal").slice(6), [110, 120, 130, 140, 150]);
  assert.equal(caps("wind-ssr-seofon-event").at(-1), 80);
});

test("character defaults and legacy stage inference preserve explicit stages at a shared level", () => {
  assert.equal(characterDefaults({ rarity: "R" }).level, 50);
  assert.equal(characterDefaults({ rarity: "SR" }).level, 70);
  const caps = characterLevelCaps({ characterId: "wind-ssr-siete-normal" });
  assert.equal(characterStage(caps, { level: 100 }), 5);
  assert.equal(characterStage(caps, { level: 100, uncapLevel: 6 }), 6);
  assert.equal(characterStage(caps, { level: 140, uncapLevel: 10 }), 10);
  assert.equal(characterStage(caps, { level: 25, uncapLevel: 0 }), 0);
});

test("each catalogued SSR starts on a supported level, including alternate styles", () => {
  const { entries } = JSON.parse(readFileSync(new URL("../../../data/catalog/character-images.v1.json", import.meta.url)));
  const stats = JSON.parse(readFileSync(new URL("../../../data/catalog/character-base-stats.v1.json", import.meta.url))).entries;
  const ids = new Set();
  for (const [characterId, image] of Object.entries(entries)) {
    if (!image.masterId.startsWith("304")) continue;
    const key = image.masterId + (image.styleId === 2 ? ":2" : "");
    assert.ok(!ids.has(key), characterId);
    ids.add(key);
    const levels = stats[key].points.map(point => point.level);
    const master = { characterId, ...image, autoStatLevels: levels };
    const caps = characterLevelCaps(master);
    assert.deepEqual(levels, [...new Set(levels)].sort((a, b) => a - b));
    assert.ok(levels.every(level => caps.includes(level)), characterId);
    const defaults = characterDefaults(master);
    assert.equal(defaults.displayedStatMode, "auto", characterId);
    assert.equal(defaults.level, levels[0], characterId);
  }
  assert.equal(ids.size, 673);
  assert.deepEqual(ids, new Set(Object.keys(stats)));
});
