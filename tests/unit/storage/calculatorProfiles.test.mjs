import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { calculatorProfiles } from "../../../packages/storage/calculatorProfiles.ts";
import { DEFAULT_CALCULATOR_DECK } from "../../../apps/web/calculator/calculator-default-deck.js";
import { migrateBrowserProfiles, nextSettingName } from "../../../apps/web/calculator/named-profiles.js";
import {
  CALCULATOR_PROFILES_STORAGE_KEY, createCalculatorFormation, serializeCalculatorFormation,
  serializeCalculatorProfiles, serializeCalculatorEnvironment, parseCalculatorEnvironment,
} from "../../../packages/storage/calculator-state-storage.js";

function store(t, kind) {
  const dir = mkdtempSync(path.join(tmpdir(), "gbf-profiles-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return { dir, api: (action, fields) => calculatorProfiles(dir, { kind, action, ...fields }) };
}
const environment = rank => serializeCalculatorEnvironment({
  schemaVersion: 1, protagonist: { rank, completedJobIds: ["100001"] },
  modifiers: {}, random: { minimum: 0.95, maximum: 1.05, step: 0.001 },
});
const formation = createCalculatorFormation({ schemaVersion: 1, deckConfig: DEFAULT_CALCULATOR_DECK });

test("named settings are separate JSON files with revision-checked overwrite and deletion", t => {
  const { dir, api } = store(t, "settings");
  const name = nextSettingName(api("list").names);
  assert.equal(name, "setting_1");
  api("save", { name, data: environment(25) });
  assert.equal(nextSettingName(api("list").names), "setting_2");
  assert.equal(parseCalculatorEnvironment(readFileSync(path.join(dir, "settings", name + ".json"), "utf8")).protagonist.rank, 25);
  assert.deepEqual(calculatorProfiles(dir, { kind: "formations", action: "list" }).names, []);
  const { revision } = api("load", { name });
  assert.throws(() => api("save", { name, data: environment(88) }));
  api("save", { name, revision, data: environment(88) });
  assert.throws(() => api("delete", { name, revision }));
  const updated = api("load", { name });
  assert.equal(updated.data, environment(88));
  api("delete", { name, revision: updated.revision });
  assert.deepEqual(api("list").names, []);
});

test("wrong JSON type, invalid settings and unsafe filenames cannot be saved", t => {
  const { api } = store(t, "settings");
  for (const name of ["../tmp", "a\\b", "NUL", "file:stream", "."]) {
    assert.throws(() => api("save", { name, data: environment(1) }));
  }
  assert.throws(() => api("save", { name: "a", data: serializeCalculatorFormation(formation) }));
  assert.throws(() => api("save", { name: "a", data: environment(1).replace('"step":0.001', '"step":0') }));
  assert.deepEqual(api("list").names, []);
});

test("browser migration preserves originals, avoids collisions and does not restore deleted files", async t => {
  const { api } = store(t, "formations");
  const original = serializeCalculatorProfiles([{ id: "original", name: "party_1", updatedAt: new Date().toISOString(), formation }]);
  const values = new Map([[CALCULATOR_PROFILES_STORAGE_KEY, original]]);
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  const other = structuredClone(formation);
  other.deckConfig.protagonist.jobId = "100001";
  api("save", { name: "party_1", data: serializeCalculatorFormation(other) });
  assert.equal(await migrateBrowserProfiles(storage, api, api("list").names), 1);
  assert.equal(storage.getItem(CALCULATOR_PROFILES_STORAGE_KEY), original);
  assert.equal(api("load", { name: "party_1" }).data, serializeCalculatorFormation(other));
  const name = "party_1_2";
  const saved = api("load", { name });
  assert.equal(saved.data, serializeCalculatorFormation(formation));
  api("delete", { name, revision: saved.revision });
  assert.equal(await migrateBrowserProfiles(storage, api, api("list").names), 0);
  assert.deepEqual(api("list").names, ["party_1"]);
});
