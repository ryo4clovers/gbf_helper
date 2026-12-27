import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { BATTLE_SETUP_STORAGE_KEY } from "../../../packages/battle/battleState.js";
function mount(t, api, extra = {}) {
  const { window } = new JSDOM('<header><div id="page-navigation"></div></header><div id="root"></div>', { url: "https://ui.invalid/" });
  const { document, sessionStorage, FormData, HTMLElement, HTMLInputElement } = window;
  const tools = new Map();
  document.modelContext = {
    registerTool(tool) {
      tools.set(tool.name, tool);
    },
  };
  window.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  window.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  const fetch = async (url, opts) => ({
    ok: true,
    json: async () => api(url, opts && JSON.parse(opts.body)),
  });
  const globals = {
    window,
    document,
    sessionStorage,
    FormData,
    HTMLElement,
    HTMLInputElement,
    fetch,
    ...extra,
  };
  for (const [key, value] of Object.entries(globals)) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
    t.after(() => {
      if (before) Object.defineProperty(globalThis, key, before);
      else delete globalThis[key];
    });
  }
  t.after(() => window.close());
  const find = (s) => document.querySelector(s);
  const click = (s) => {
    assert.ok(find(s), s);
    find(s).click();
  };
  async function wait(check) {
    for (let i = 0; i < 200; i++) {
      if (check()) return;
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.fail(
      String(check) +
        " " +
        document.body.innerText +
        " " +
        (find("#battle-error")?.textContent ?? find("#listStatus")?.textContent),
    );
  }
  function input(selector, value) {
    const node = find(selector);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), "value").set.call(node, value);
    node.dispatchEvent(new window.Event(node.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
  }
  return { find, click, wait, input, tools };
}
test("AF filters, pagination, review revisions, WebMCP and score editor", async (t) => {
  const item = { id: "12", name: "AF", skills: [{ name: "A", tier: 1, effect: "5%" }], score: 10 };
  const score = { reasons: [], total: 10, ideal: 0, priority: 10, route: "priority" };
  let record = {
    artifact: item,
    skills: item.skills,
    score,
    scoreRevision: 1,
    revision: 0,
    rating: 0,
    memo: "",
  };
  const profile = {
    catalog: [{ group: "firstSecondSlot", key: "a", label: "A" }],
    revision: 1,
    settings: {
      skillScores: { a: 1 },
      tableRankPenalties: { a: 0, b: 1, c: 2, d: 3, e: 4 },
      idealMatchScores: { 1: 25, 2: 50, 3: 75, 4: 100 },
      ideals: [],
    },
  };
  let list, edit, weights;
  const { find, click, wait, input, tools } = mount(t, (url, body) => {
    switch (url.split("/").pop()) {
      case "settings":
        return profile;
      case "list":
        list = body;
        return { total: 31, items: [item], skillGroups: [["A"], [], []] };
      case "get":
        return record;
      case "update":
        edit = body;
        return (record = { ...record, ...body.changes, revision: 1 });
      case "save-settings":
        weights = body;
        return { ...profile, revision: 2 };
      default:
        throw Error(url);
    }
  });
  await import("../../../dist/calculator-ui/artifacts.js");
  await wait(() => find('#page-navigation [aria-current="page"]'));
  assert.equal(find('#page-navigation [aria-current="page"]').textContent, "AFデータ一覧");
  await wait(() => find(".artifact-button"));
  click("[name=next]");
  await wait(() => list.page === 2);
  click("#skillSets button");
  await wait(() => find("#skillPicker[open]"));
  assert.equal(find('#skillPicker [aria-label="閉じる"]').textContent, "×");
  click("#skillGroup1 input");
  click("#skillPicker .primary");
  await wait(() => list.skillSets?.[0]?.length === 1 && find(".artifact-button"));
  assert.equal(list.page, 1);
  click(".artifact-button");
  await wait(() => find("#review"));
  assert.ok(tools.has("get_artifact_view"));
  input("#candidate", "keep");
  await wait(() => find("#reason").required);
  input("#reason", "test");
  click("#review .primary");
  await wait(() => find("#editStatus")?.textContent === "保存しました。");
  assert.equal(edit.expectedRevision, 0);
  assert.equal(edit.changes.reason, "test");
  click('#drawer [aria-label="閉じる"]');
  await wait(() => !find("#drawer"));
  input("#weight-skillScores-a", "15");
  click("#weights .primary");
  await wait(() => weights);
  assert.deepEqual(weights, { expectedRevision: 1, changes: { skillScores: { a: 15 } } });
});
test("battle modes, attacks, undo, save, reset and restore", async (t) => {
  let request;
  const { find, click, wait, input, tools } = mount(t, (url, body) => {
    if (url === "/api/catalog/jobs") return { jobs: [] };
    if (url === "/api/calculate")
      return {
        result: {
          multiattackRates: {
            doubleAttackRatePercent: 20,
            tripleAttackRatePercent: 10,
            issues: [],
            contributions: [],
          },
        },
      };
    if (url === "/api/simulate-turn") {
      request = body;
      return { events: [{ actorPosition: 0, kind: "damage", damage: 100 }], endState: {}, turn: 1 };
    }
    throw Error(url);
  });
  sessionStorage.setItem(
    BATTLE_SETUP_STORAGE_KEY,
    JSON.stringify({
      schemaVersion: 1,
      enemyMaxHp: 1000,
      initialHpResolved: true,
      protagonistMaxHp: 200,
      request: {
        deckConfig: {
          protagonist: { elementCode: "1", attackOverride: 100, hpOverride: 200, abilityIds: [] },
          characters: [],
          weapons: [{weaponId:"1040423200", position:"main", level:150}],
          summons: [],
        },
        enemy: { elementCode: "4", name: "敵" },
        modifiers: {},
      },
    }),
  );
  await import("../../../dist/calculator-ui/battle.js");
  await wait(() => find('#page-navigation [aria-current="page"]'));
  assert.equal(find('#page-navigation [aria-current="page"]').textContent, "戦闘シミュレート");
  await wait(() => find("#attack-ougi-off"));
  assert.ok(tools.has("get_battle_state"));
  assert.equal(find("#attack-ougi-off").disabled, false, find("#battle-error").textContent);
  input("#enemy-max-hp-setting", "1200");
  input("#weapon-enemyCt", "0");
  click("[data-simulation-mode=upside]");
  await wait(() => find("[data-simulation-mode=upside]").getAttribute("aria-pressed") === "true");
  click("#attack-ougi-off");
  await wait(() => find("#turn-number").textContent === "2");
  assert.equal(request.calculation.weaponSkillState.enemyCt, 0);
  assert.equal(find("#weapon-enemyCt").disabled, false);
  input("#weapon-enemyCt", "1");
  assert.equal(find("#enemy-hp").textContent, "1,100");
  click("#save-battle");
  await wait(() => !find("#restore-battle").disabled);
  click("#undo-action");
  await wait(() => find("#turn-number").textContent === "1");
  click("#reset-battle");
  click("#restore-battle");
  await wait(() => find("#turn-number").textContent === "2");
  assert.equal(find("#weapon-enemyCt").value, "1");
  assert.equal(find("#enemy-hp").textContent, "1,100");
});

test("catalog keeps independent filters and exposes summon coverage", async (t) => {
  const cell = { status: "△", reason: "sample" };
  function category(id) {
    const item = {
      name: id,
      id,
      rarity: "SSR",
      elementCode: "1",
      verificationStatus: "下書き",
      facets: { series: [], weaponKind: [], skills: ["神威"], effectTypes: [] },
      coverage: {
        connection: "partial",
        missing: [],
        unknown: [],
        effects: [],
        matrix: { main: cell, sub: cell, stats: cell, call: cell },
      },
    };
    return { id, label: id, registeredCount: 1, targetCount: 1, items: [item], stateCounts: {} };
  }
  const { find, wait, click, input, tools } = mount(t, url => url === "/api/catalog/weapon-skills" ? [{
    id: "277", name: "先制の障壁", description: "バリア", connection: "connected", status: "下書き",
    effects: [], observations: [], weapons: [{ id: "123", name: "ミトロンの籠手", element: "5" }],
  }] : ({
    categories: ["weapons", "summons"].map(category),
  }));
  window.HTMLElement.prototype.scrollIntoView = () => {};
  await import("../../../dist/calculator-ui/progress.js");
  await wait(() => find('#page-navigation [aria-current="page"]'));
  assert.equal(find('#page-navigation [aria-current="page"]').textContent, "計算機カタログ");
  click('.header-support [aria-label="ヘルプ"]');
  assert.match(find(".header-support dialog[open]").textContent, /カテゴリを選び/);
  click(".header-support dialog[open] button");
  assert.equal(find(".header-support dialog[open]"), null);
  const repo = "https://github.com/ryo4clovers/gbf_helper";
  assert.equal(find('.header-support [aria-label="リリースノート"]').href, repo + "/releases");
  click('.header-support [aria-label="問い合わせ先"]');
  assert.deepEqual([...document.querySelectorAll(".header-support dialog[open] a")].map(a => a.href), [
    "https://discord.gg/SCrZAs7CBX", repo + "/issues/new/choose", repo + "/security/advisories/new", "https://x.com/games_ryo",
  ]);
  assert.equal(find('.contact-links a[href="https://x.com/games_ryo"]').textContent, "開発者（X @games_ryo）");
  assert.deepEqual([...document.querySelectorAll(".contact-links img")].map(img => img.getAttribute("src")), [
    "/brand/discord.svg", "/brand/github.svg", "/brand/github.svg", "/brand/x.svg",
  ]);
  for (const link of document.querySelectorAll(".header-support a")) {
    assert.equal(link.target, "_blank");
    assert.ok(link.relList.contains("noreferrer"));
  }
  click(".header-support dialog[open] button");
  assert.equal(find(".header-support dialog[open]"), null);
  const media = new window.EventTarget();
  window.matchMedia = () => media;
  const toggle = find(".page-menu-toggle");
  const expanded = () => toggle.getAttribute("aria-expanded") === "true";
  assert.equal(expanded(), false);
  for (const close of [
    () => toggle.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
    () => document.body.dispatchEvent(new window.Event("pointerdown", { bubbles: true })),
    () => media.dispatchEvent(new window.Event("change")),
  ]) {
    toggle.click();
    await wait(expanded);
    close();
    await wait(() => !expanded());
  }
  await wait(() => find("#filter-skills"));
  input("#filter-skills", "守護");
  await wait(() => find(".empty-state"));
  click("[role=tab]:nth-child(2)");
  await wait(() => find(".matrix-cell"));
  click(".matrix-cell");
  assert.ok(find(".coverage-details").open);
  click("[role=tab]");
  await wait(() => find(".empty-state"));
  assert.equal(find("#filter-skills").value, "守護");
  click("#clear-filters");
  await wait(() => find(".catalog-entry"));
  assert.ok(tools.has("search_calculator_catalog"));
  click("[role=tab]:last-child");
  await wait(() => find(".skill-row"));
  assert.match(find(".skill-row").textContent, /ミトロンの籠手/);
  const result = await tools.get("search_calculator_catalog").execute({ query: "２７７" });
  assert.equal(result.category, "weapon-skills");
  assert.equal(result.items[0].id, "277");
});
test("measurement requests have their own navigation and link to a skill", async (t) => {
  const { wait, find, input } = mount(t, url => {
    assert.equal(url, "/api/catalog/weapon-skills");
    return [{ id: "277", name: "先制の障壁", description: "バリア", effects: [], effectKinds: ["battle-start-shield"],
      weapons: [{ id: "1040609900", name: "ミトロンの籠手", element: "5", weaponKindCode: "7" }] }];
  });
  window.history.replaceState({}, "", "/measurements.html");
  await import("../../../dist/calculator-ui/progress.js?measurements");
  await wait(() => find(".request-target a"));
  assert.equal(find('#page-navigation [aria-current="page"]').textContent, "募集データ");
  const panel = find(".progress-workspace > .surface:only-child");
  assert.ok(panel.querySelector(".progress-intro .scope-note"));
  assert.ok(panel.querySelector(".skill-search"));
  assert.ok(panel.querySelector(".request-list .request-item"));
  assert.ok(find(".request-target a .request-skill-icon svg"));
  const thumbnail = find(".request-weapon-thumbnail img");
  assert.equal(thumbnail.getAttribute("src"), "/images/weapon/1040609900_low.jpg");
  assert.equal(thumbnail.getAttribute("loading"), "lazy");
  thumbnail.dispatchEvent(new window.Event("error"));
  await wait(() => find(".request-weapon-thumbnail svg"));
  assert.match(find(".request-target").textContent, /ミトロンの籠手.*1040609900/);
  assert.equal(find(".request-target a").getAttribute("href"), "/progress.html?skill=277");
  assert.equal(find(".catalog-tab"), null);
  input(".skill-search input", "別の武器");
  await wait(() => find(".empty-state"));
  input(".skill-search input", "ミトロン");
  await wait(() => find(".request-target a"));
});
test("actions validates rates, generates and displays draft results", async (t) => {
  let sent;
  const { find, wait, click, input, tools } = mount(t, (url, body) => {
    assert.equal(url, "/api/generate-actions");
    sent = body;
    return {
      turns: [
        {
          turn: 1,
          endState: { mythicalLancerLevel: 2 },
          tripleAttackActions: 1,
          events: [{ kind: "automatic-ability", name: "test", hitCount: 3 }],
        },
      ],
      assumptions: ["sample"],
      unresolved: [],
      deckResolutionIssues: [],
    };
  });
  sessionStorage.setItem(
    BATTLE_SETUP_STORAGE_KEY,
    JSON.stringify({ request: { deckConfig: { schemaVersion: 1 } } }),
  );
  await import("../../../dist/calculator-ui/actions.js");
  await wait(() => find('#page-navigation [aria-current="page"]'));
  assert.equal(find('#page-navigation [aria-current="page"]').textContent, "行動ルールの詳細検証");
  await wait(() => find("#generate"));
  input("#mode", "sample");
  click("#generate");
  await wait(() => find("#action-status").classList.contains("error"));
  assert.equal(sent, undefined);
  input("#mode", "minimum");
  click("#generate");
  await wait(() => find("#action-result tr"));
  assert.equal(sent.multiattack.mode, "minimum");
  assert.equal(sent.deckConfig.schemaVersion, 1);
  assert.match(find("#action-result").textContent, /3 hit/);
  assert.equal(find("#limitations").textContent, "sample");
  assert.ok(tools.has("get_generated_actions"));
});
function eventHub() {
  const listeners = new Set();
  return {
    addListener: (fn) => listeners.add(fn),
    removeListener: (fn) => listeners.delete(fn),
    emit: (...args) => listeners.forEach((fn) => fn(...args)),
  };
}
test("popup starts and stops recording through the extension API", async (t) => {
  let recordingTabId = null,
    opened;
  const chrome = {
    runtime: {
      sendMessage: async (msg) => {
        if (msg.type === "START_RECORDING") recordingTabId = msg.tabId;
        if (msg.type === "STOP_RECORDING") recordingTabId = null;
        return { ok: true, recordingTabId, counts: { apiCalls: 4 } };
      },
    },
    storage: { local: { get: async () => ({ saveToInbox: false }) } },
    windows: { getCurrent: async () => ({ id: 7 }) },
    tabs: { query: async () => [{ id: 3, url: "https://game.granbluefantasy.jp/" }] },
    sidePanel: {
      open: async (arg) => {
        opened = arg;
      },
    },
  };
  const { wait, click, find } = mount(t, null, { chrome });
  await import("../../../apps/connector/ui-dist/popup.js");
  await wait(() => find("#toggle")?.disabled === false);
  click("#toggle");
  await wait(() => find("#status").className === "on");
  assert.equal(recordingTabId, 3);
  click("#toggle");
  await wait(() => find("#status").className === "off");
  click("#openAfPanel");
  await wait(() => opened);
  assert.equal(opened.windowId, 7);
});
test("AF side panel ignores stale ports and requests scans only after a click", async (t) => {
  const ports = [],
    messages = [];
  let id = 1;
  const chrome = {
    runtime: {
      connect: ({ name }) => {
        const port = {
          name,
          onMessage: eventHub(),
          onDisconnect: eventHub(),
          disconnect() {},
          postMessage: (m) => messages.push(m),
        };
        ports.push(port);
        return port;
      },
    },
    windows: { getCurrent: async () => ({ id: 7 }) },
    tabs: {
      onUpdated: eventHub(),
      onActivated: eventHub(),
      query: async () => [{ id, url: "https://game.granbluefantasy.jp/" }],
    },
  };
  const { wait, click, find } = mount(t, null, { chrome });
  await import("../../../apps/connector/ui-dist/af-panel.js");
  await wait(() => ports.length);
  const page = { current: 1, last: 2, unfiltered: true, items: [{ id: "1", name: "sample" }] };
  ports[0].onMessage.emit({ scan: { active: false, pages: 1, total: 2, items: 1 }, page });
  await wait(() => find("#items li"));
  assert.equal(messages.length, 0);
  click("#scanToggle");
  assert.deepEqual(messages, [{ type: "SET_AF_SCAN", active: true }]);
  id = 2;
  chrome.tabs.onActivated.emit({ windowId: 7 });
  await wait(() => ports.length === 2);
  ports[0].onMessage.emit({ page });
  ports[1].onMessage.emit({ waiting: true });
  await wait(() => !find("#items li") && find("#status").textContent.includes("AF一覧"));
});
test("viewer uses OR search and expands only selected records", async (t) => {
  function request(result) {
    const req = { result };
    queueMicrotask(() => req.onsuccess());
    return req;
  }
  const rows = [
    { id: 1, url: "https://example.invalid/start.json", timestamp: 123, body: "{}" },
    { id: 2, url: "https://example.invalid/other", timestamp: 124, body: "[]" },
  ];
  const store = { get: () => request({ name: "test" }), index: () => ({ getAll: () => request(rows) }) };
  const indexedDB = { open: () => request({ transaction: () => ({ objectStore: () => store }) }) };
  const { wait, click, find, input } = mount(t, null, { indexedDB });
  await import("../../../apps/connector/ui-dist/viewer.js");
  await wait(() => find("#summary")?.textContent.includes("2 / 2"));
  input("#urlFilter", "other");
  await wait(() => find("#summary").textContent.includes("1 / 2"));
  click(".row");
  await wait(() => find(".detail pre"));
  assert.equal(find(".detail pre").textContent, "[]");
  click('input[value="start.json"]');
  await wait(() => find("#summary").textContent.includes("2 / 2"));
});
