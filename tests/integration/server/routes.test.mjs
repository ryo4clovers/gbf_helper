import { test } from "node:test";
import assert from "node:assert/strict";
import { startServer } from "../../helpers/server.mjs";

test("profile and AF routes preserve local POST rules and error responses", async t => {
  const base = await startServer(t, "offline");
  const post = async (path, origin = base, type = "application/json") => {
    const response = await fetch(base + path, {
      method: "POST",
      headers: { origin, "content-type": type },
      body: JSON.stringify({ kind: "formations", action: "list" }),
    });
    return { status: response.status, data: await response.json() };
  };
  const profiles = "/api/calculator-profiles";
  for (const route of [profiles, "/api/af/list"]) {
    assert.equal((await post(route, "https://example.invalid")).status, 403);
  }
  assert.equal((await post(profiles, base, "text/plain")).status, 403);
  assert.equal((await post("/api/af/list", base, "text/plain")).status, 400);
  assert.equal((await post("/api/af/unknown")).status, 404);
  assert.equal((await post("/missing")).status, 405);
  assert.deepEqual(await post(profiles), { status: 200, data: { names: [] } });
});
