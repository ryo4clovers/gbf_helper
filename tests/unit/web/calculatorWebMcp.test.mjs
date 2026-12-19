import assert from "node:assert/strict";
import test from "node:test";
import { registerCalculatorWebMcpTools, profileTools, artifactViewTools, battleTools, registerPageTools } from "../../../apps/web/shared/calculator-webmcp.js";

test("registers two read-only calculator site tools without inputs", async () => {
  const tools = [];
  const state = { status: "ready", request: { schemaVersion: 1 } };
  const calculation = { status: "calculated", calculation: { status: "partial" } };

  const registered = registerCalculatorWebMcpTools({
    modelContext: { registerTool: (tool) => tools.push(tool) },
    getCalculatorState: () => state,
    calculateCurrentSetup: () => calculation,
  });

  assert.equal(registered, true);
  assert.deepEqual(tools.map((tool) => tool.name), ["get_calculator_state", "calculate_current_setup"]);
  for (const tool of tools) {
    assert.deepEqual(tool.inputSchema, {
      type: "object",
      properties: {},
      additionalProperties: false,
    });
    assert.deepEqual(tool.annotations, {
      readOnlyHint: true,
      destructiveHint: false,
      openWorldHint: false,
      idempotentHint: true,
    });
  }
  assert.equal(await tools[0].execute({}), state);
  assert.equal(await tools[1].execute({}), calculation);
});

test("does not register tools when the browser has no WebMCP implementation", () => {
  assert.equal(registerCalculatorWebMcpTools({
    modelContext: undefined,
    getCalculatorState: () => undefined,
    calculateCurrentSetup: () => undefined,
  }), false);
});

test("calculator WebMCP does not apply arbitrary inputs to the UI", async () => {
  const app = await import("node:fs/promises").then(({ readFile }) =>
    readFile(new URL("../../../apps/web/calculator/services/webmcp.js", import.meta.url), "utf8"));

  assert.match(app, /registerCalculatorWebMcpTools/u);
  const calculation = await import("node:fs/promises").then(({ readFile }) =>
    readFile(new URL("../../../apps/web/calculator/services/calculation.js", import.meta.url), "utf8"));
  assert.match(calculation, /rememberSuccessfulCalculation\(request, response, predictions\)/u);
  assert.doesNotMatch(app, /name:\s*["']calculate_normal_attack_damage["']/u);
  assert.doesNotMatch(app, /applyRequestToForm\(input\)/u);
  assert.doesNotMatch(app, /persistRequest\(input\)/u);
});

test("named profiles can only be listed and loaded, defense preview accepts positive values", async () => {
  const actions = [];
  const tools = profileTools(async (url, body) => {
    assert.equal(url, "/api/calculator-profiles");
    actions.push(body.action);
    return { data: '{"environment":{}}', names: ["setting_1"] };
  }, defense => ({ defense }));
  const registered = [];
  registerPageTools(tools, { registerTool: tool => registered.push(tool) });
  assert.ok(registered.every(t => t.annotations.readOnlyHint && !t.annotations.destructiveHint));
  await tools[0].execute({ kind: "settings", action: "delete" });
  assert.deepEqual(await tools[1].execute({ kind: "settings", name: "setting_1" }), { environment: {} });
  await assert.rejects(tools[0].execute({ kind: "anything" }));
  assert.deepEqual(actions, ["list", "load"]);
  await assert.rejects(tools[2].execute({ defense: 0 }));
  assert.equal((await tools[2].execute({ defense: 15 })).defense, 15);
});

test("AF comparison handles absent records and changes to scoring weights", async () => {
  const view = { items: [{ name: "sample" }] };
  const [read, compare] = artifactViewTools(() => view, id => id === "4" ? null :
    { artifact: { id }, scoreRevision: id === "3" ? 1 : 0, score: { total: Number(id) * 3 } });
  (await read.execute()).items.pop();
  assert.equal(view.items.length, 1);
  const results = await compare.execute({ ids: ["1", "2", "3", "4"] });
  assert.equal(results[1].delta, 3);
  assert.equal(results[2].delta, null);
  assert.equal(results[3].missing, true);
  await assert.rejects(compare.execute({ ids: ["1", "1"] }));
});

test("battle previews never commit a turn and skip incomplete setups", async () => {
  const state = { turn: 2, party: [{ hp: 100 }], enemy: { hp: 200 }, events: [{ turn: 1 }] };
  const original = structuredClone(state);
  let status = "ready";
  const [get, preview] = battleTools(() => ({ state, status, mode: "downside" }), async (copy, mode) => {
    assert.equal(mode, "upside");
    copy.party[0].hp = 10;
    return { next: { ...copy, enemy: { hp: 50 }, events: [{ turn: 2 }, ...copy.events] } };
  });
  const result = await preview.execute({ mode: "upside" });
  assert.equal(result.enemyHpLost, 150);
  assert.deepEqual(result.events, [{ turn: 2 }]);
  assert.deepEqual((await get.execute()).state, original);
  await assert.rejects(preview.execute({ mode: "invalid" }));
  status = "not-ready";
  assert.equal((await preview.execute()).status, "not-ready");
});
