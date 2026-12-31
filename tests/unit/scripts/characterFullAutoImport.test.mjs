import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { assertCoverage, characterFullAutoCatalog } from "../../../scripts/collection/import-character-full-auto.mjs";

const date = "2026-12-30";
const url = "https://game.granbluefantasy.jp/npc/npc/99999999?private=secret";
const master = { id: "3040001000" };
const row = { action_id: "121", icon_type: "3", full_auto_setting_flag: true };
const detail = { master, style: 1, ability: { 1: row, 2: null } };
const collect = (...bodies) => characterFullAutoCatalog([{ apiCalls: bodies.map(body => ({ url, body })) }], date);

test("only character master fields and observed top-level slots leave the recorder export", () => {
  const body = {
    ...detail, id: "99999999", user_id: "secret", master: { ...master, name: "secret" },
    ability: {
      ...detail.ability,
      1: { ...row, user_full_auto_setting_flag: false, subaction: [{ ...row, action_id: "999" }] },
      4: { icon_type: "1", full_auto_setting_flag: false, user_full_auto_setting_flag: true },
    },
    support_ability: { 2: row }, backmember_ability: { 3: row },
  };
  const capture = { apiCalls: [
    { url, body: JSON.stringify(body) },
    { url: "https://example.com/npc/npc/1", body: "secret" },
    { url: "http://game.granbluefantasy.jp/npc/npc/1", body: "secret" },
    { url: url.replace("/npc/npc/", "/raid/start/"), body: "secret" },
  ] };
  const catalog = characterFullAutoCatalog([capture], date);
  assert.deepEqual(catalog.entries, {
    [master.id]: {
      1: { actionId: "121", iconType: "3", fullAutoSettingFlag: true },
      4: { iconType: "1", fullAutoSettingFlag: false },
    },
  });
  assert.doesNotMatch(JSON.stringify(catalog), /secret|999|user_|https:/);
});

test("default and shifted styles are distinct and repeated observations are order independent", () => {
  const shifted = { ...detail, style: 2, ability: { 1: { ...row, action_id: "122", icon_type: "2", full_auto_setting_flag: false } } };
  const missingId = { master, ability: { 1: { ...row, action_id: undefined } } };
  const catalog = collect(detail, shifted, missingId);
  assert.equal(JSON.stringify(catalog), JSON.stringify(collect(missingId, shifted, detail, detail)));
  assert.equal(catalog.entries[master.id][1].actionId, "121");
  assert.deepEqual(catalog.entries[master.id + ":2"][1], { actionId: "122", iconType: "2", fullAutoSettingFlag: false });
});

test("conflicting stages, malformed inputs and missing flags cannot silently replace the catalog", () => {
  for (const change of [{ action_id: "123" }, { icon_type: "4" }, { full_auto_setting_flag: false }]) {
    assert.throws(() => collect(detail, { ...detail, ability: { 1: { ...row, ...change } } }), /Conflicting/);
  }
  for (const change of [{ action_id: "secret" }, { icon_type: "0" }, { full_auto_setting_flag: 1 },
    { full_auto_setting_flag: undefined, user_full_auto_setting_flag: true }]) {
    assert.throws(() => collect({ ...detail, ability: { 1: { ...row, ...change } } }), /Invalid character/);
  }
  assert.throws(() => collect({ ...detail, style: 3 }), /style/);
  assert.throws(() => collect({ ...detail, master: {}, id: master.id }), /master/);
  assert.throws(() => collect("secret"), { message: "Invalid JSON in character input" });
  assert.throws(() => collect(), /No character/);
  assert.throws(() => characterFullAutoCatalog([], "2026-02-30"), /reviewed-at/);
});

test("partial exports cannot remove an existing style, slot or public action ID", () => {
  const previous = collect(detail);
  const shifted = { ...detail, style: 2 };
  assert.doesNotThrow(() => assertCoverage(previous, collect(detail, shifted)));
  assert.throws(() => assertCoverage(collect(detail, shifted), previous), /Missing previously/);
  assert.throws(() => assertCoverage(previous, collect({ ...detail, ability: { 2: row } })), /Missing previously/);
  assert.throws(() => assertCoverage(previous, collect({ ...detail, ability: { 1: { ...row, action_id: null } } })), /Missing previously/);
});

test("the published catalog contains only public IDs, icon types and configuration eligibility", () => {
  const file = new URL("../../../data/catalog/character-full-auto.v1.json", import.meta.url);
  const catalog = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(catalog.schemaVersion, 1);
  assert.ok(Object.keys(catalog.entries).length > 0);
  for (const [key, slots] of Object.entries(catalog.entries)) {
    assert.match(key, /^30[234]\d{7}(:2)?$/);
    for (const [slot, value] of Object.entries(slots)) {
      assert.match(slot, /^[1-4]$/);
      const { actionId, iconType, fullAutoSettingFlag } = value;
      if (actionId !== undefined) assert.match(actionId, /^[1-9]\d*$/);
      assert.match(iconType, /^[1-5]$/);
      assert.equal(typeof fullAutoSettingFlag, "boolean");
      assert.deepEqual(value, { ...(actionId && { actionId }), iconType, fullAutoSettingFlag });
    }
  }
});
