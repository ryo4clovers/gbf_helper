import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("character action IDs resolve to normal, form-change and selectable ability images", () => {
  const { icons } = JSON.parse(readFileSync(new URL("../../../../data/catalog/character-ability-icons.v1.json", import.meta.url), "utf8"));
  assert.equal(icons["244471"], "ability/2584_1.png");
  assert.equal(icons["220461"], "ability/56_3.png");
  assert.equal(icons["244871"], "ability-item/16_1.jpg");
  for (const [id, key] of Object.entries(icons)) {
    assert.match(id, /^[1-9]\d*$/);
    assert.ok(typeof key === "string");
    assert.match(key, /^(?:ability\/\d+(?:_\d+)?\.png|ability-item\/\d+_\d+\.jpg)$/);
  }
});
