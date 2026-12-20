import { test } from "node:test";
import assert from "node:assert/strict";
import { searchDocs } from "../../../packages/knowledge/search.ts";
import type { CharacterDoc } from "../../../packages/knowledge/types.ts";

function makeDoc(overrides: Partial<CharacterDoc> = {}): CharacterDoc {
  return {
    id: "dummy",
    filePath: "/dummy.md",
    frontmatter: {
      id: "dummy",
      name_jp: "ダミー",
      name_en: "Dummy",
      rarity: "SR",
      element: "火",
      has_ex_ability: false,
      status: "下書き",
      last_updated: "2026-01-01",
      source: "要検証",
    },
    title: "ダミー",
    body: "",
    sections: {},
    ...overrides,
  };
}

test("searchDocs ranks an exact name match above a body-only match", () => {
  const target = makeDoc({
    id: "katalina-sr",
    frontmatter: { ...makeDoc().frontmatter, id: "katalina-sr", name_jp: "カタリナ", name_en: "Katalina" },
    title: "カタリナ",
  });
  const other = makeDoc({
    id: "other",
    body: "この効果はカタリナの奥義と似ている",
    sections: { 概要: "この効果はカタリナの奥義と似ている" },
  });

  const { results } = searchDocs([other, target], "カタリナ", { limit: 10, offset: 0 });
  assert.equal(results[0].doc.id, "katalina-sr");
});

test("searchDocs respects limit and offset while reporting the true total", () => {
  const docs = Array.from({ length: 5 }, (_, i) =>
    makeDoc({
      id: `char-${i}`,
      body: "渾身について説明",
      sections: { 概要: "渾身について説明" },
    }),
  );
  const { results, total } = searchDocs(docs, "渾身", { limit: 2, offset: 1 });
  assert.equal(total, 5);
  assert.equal(results.length, 2);
});

test("searchDocs returns no results for an unmatched query", () => {
  const { results, total } = searchDocs([makeDoc()], "存在しないキーワード", { limit: 10, offset: 0 });
  assert.equal(results.length, 0);
  assert.equal(total, 0);
});

test("compound search matches across fields and respects exact filters and token order", () => {
  const fire = makeDoc({ body: "背水を強化", sections: { 効果: "背水を強化" } });
  const other = makeDoc({ body: "ダミー 火属性 背水", frontmatter: { ...fire.frontmatter, element: "水" } });
  const options = { limit: 1, offset: 0 };
  for (const query of ["火属性 sr ダミー 背水", "背水　ダミー 火 SR", "火 下書き 背水 背水"]) {
    const { results, total } = searchDocs([other, fire], query, options);
    assert.equal(total, 1);
    assert.equal(results[0].doc, fire);
    assert.match(results[0].snippet, /背水/);
  }
  assert.equal(searchDocs([fire], "背水", { ...options, name: "ダミ" }).total, 0);
  assert.equal(searchDocs([fire], "背水", { ...options, name: "DUMMY" }).total, 1);
  assert.equal(searchDocs([fire], "背水 HP", options).total, 0);
  assert.equal(searchDocs([fire], "SR", { ...options, rarity: "SSR" }).total, 0);
  assert.equal(searchDocs([fire], "  ", options).total, 0);
});
