import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { startServer } from "../../helpers/server.mjs";

async function post(base, endpoint, body) {
  const response = await fetch(base + endpoint, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  const result = await response.json();
  assert.equal(response.status, 200, JSON.stringify(result));
  return endpoint === "/api/calculate" ? result.result : result;
}

test("only HTML permits the reviewed Codex annotation stylesheet", async t => {
  const base = await startServer(t, "offline");
  const chunks = await readdir(new URL("../../../dist/calculator-ui/ui/", import.meta.url));
  assert.ok(chunks.length);
  for (const route of [...chunks.map(name => "/ui/" + name), "/", "/artifacts.html", "/actions.html", "/battle.html", "/progress.html", "/measurements.html", "/app.js", "/named-profiles.js", "/calculator-webmcp.js", "/actions.js", "/progress.js", "/artifacts.js", "/battle.js", "/calculator.css"]) {
    const response = await fetch(base + route);
    assert.equal(response.status, 200);
    const policy = response.headers.get("content-security-policy");
    assert.match(policy, /script-src 'self'; style-src 'self';/);
    assert.match(policy, /img-src 'self' data:; connect-src 'self';/);
    assert.doesNotMatch(policy, /unsafe-inline/);
    const elements = policy.split("; ").find(rule => rule.startsWith("style-src-elem "));
    assert.equal(elements, route.endsWith(".js") || route === "/calculator.css" ? undefined :
      "style-src-elem 'self' 'sha256-ZzewhgBFITQeUHvM5w6+OEK1cxiNvPd1ERZK8Kga1C8='");
    await response.body.cancel();
  }
});

let expectedFangDistribution;
for (const mode of ["no-images", "failed", "offline", "pending"]) {
  test(`formation catalogs, Fang and battle simulation do not depend on images: ${mode}`, async t => {
    const base = await startServer(t, mode);
    const [jobs, characters, weapons, summons] = await Promise.all(["jobs", "characters", "weapons", "summons"]
      .map(async name => (await (await fetch(`${base}/api/catalog/${name}`)).json())[name]));
    assert.ok([jobs, characters, weapons, summons].every(entries => entries.length > 0));
    const job = jobs.find(j => j.jobId === "100501");
    const weapon = weapons.find(w => w.weaponId === "1040014300");
    assert.ok(job && weapon);
    const fangId = job.abilities.candidates.find(ability => ability.name === "ビーストファング")?.id;
    assert.ok(fangId);
    if (mode === "no-images") assert.ok([...jobs, ...characters, ...weapons, ...summons].every(entry => !entry.imageUrl));
    if (mode !== "no-images") assert.equal((await fetch(base + job.imageUrl, { signal: AbortSignal.timeout(5000) })).status, 404);
    const calculation = { schemaVersion: 1, deckConfig: { schemaVersion: 1, format: "gbf-helper-calculator-deck",
      protagonist: { elementCode: "6", jobId: job.jobId, jobLevel: 50, attackOverride: 50000, hpOverride: 1000,
        abilityIds: [fangId, null, null] },
      weapons: [{ slot: 1, position: "main", weaponId: weapon.weaponId, level: 150, uncapLevel: 4, skillLevel: 15 }],
      characters: [], summons: [] }, enemy: { elementCode: "5", defense: 10 }, modifiers: {} };
    const normal = await post(base, "/api/calculate", calculation);
    assert.ok(normal);
    const turn = { calculation, characters: [], mode: "downside", secondsPerTurn: 15,
      protagonistCharge: { enabled: true, gauge: 0 } };
    const fang = await post(base, "/api/simulate-turn", { ...turn, action: { kind: "fighter-ability", ability: "beast-fang" } });
    const event = fang.events.find(e => e.kind === "fighter-ability");
    assert.ok(event.damage.perHit.minimum > 0);
    expectedFangDistribution ??= event.damage.predictions;
    assert.deepEqual(event.damage.predictions, expectedFangDistribution, "image state must not affect damage");
    const attack = await post(base, "/api/simulate-turn", { ...turn, state: fang.endState });
    assert.ok(attack.events.some(e => e.kind === "normal"));
    assert.ok(attack.endState.turn > fang.endState.turn);
  });
}


test("HTTP serves local JPEG/PNG and distinct variants without contacting upstream", async t => {
  const normal = Buffer.from([255,216,1,2,255,217]);
  const low = Buffer.from([255,216,8,9,255,217]);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6Z8sAAAAASUVORK5CYII=", "base64");
  const assets = { "weapon/1040014300.jpg": normal, "weapon/1040014300_low.jpg": low, "ability/18_3.png": png };
  const base = await startServer(t, "offline", assets);
  for (const [key, bytes] of Object.entries(assets)) {
    const response = await fetch(base + "/images/" + key);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), key.endsWith("png") ? "image/png" : "image/jpeg");
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
    const head = await fetch(base + "/images/" + key, { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get("content-length"), String(bytes.length));
    assert.equal((await head.arrayBuffer()).byteLength, 0);
  }
  for (const target of ["/images/job/100501_01.jpg", "/images/weapon/1040014300.jpg:private", "/thumbnails/weapon/1040014300.jpg"]) {
    assert.equal((await fetch(base + target)).status, 404);
  }
});
