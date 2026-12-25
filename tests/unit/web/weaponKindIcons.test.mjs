import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WEAPON_KIND_FILTER_OPTIONS } from "../../../apps/web/calculator/catalogPickerFilter.ts";
import { weaponKindIcons } from "../../../apps/web/shared/weaponKindIcons.ts";

test("each catalog weapon kind has a distinct scalable icon", () => {
  const icons = WEAPON_KIND_FILTER_OPTIONS.map(({ code, name }) => {
    const Icon = weaponKindIcons[code];
    assert.ok(Icon, name);
    const svg = renderToStaticMarkup(createElement(Icon, { size: 21 }));
    assert.match(svg, /width="21"/, name);
    assert.match(svg, /stroke="currentColor"/, name);
    return Icon;
  });
  assert.equal(new Set(icons).size, icons.length);
});
