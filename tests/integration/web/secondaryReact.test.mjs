import { calculations } from "../../../apps/server/routes/calculations.js";
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { BATTLE_SETUP_STORAGE_KEY } from "../../../packages/battle/battleState.js";
import { windExample } from "../../../apps/web/battle/windExample.js";
import { createWeaponSkillDirectory } from "../../../packages/calculator/catalog/weaponSkillDirectory.js";
import { createSelectableJobCatalog } from "../../../packages/calculator/catalog/jobCatalogView.js";
function mount(t, api, extra = {}) {
  const { window } = new JSDOM('<header><div id="page-navigation"></div></header><div id="root"></div>', {
    url: "https://ui.invalid/",
    pretendToBeVisual: true,
  });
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
    requestAnimationFrame: window.requestAnimationFrame,
    cancelAnimationFrame: window.cancelAnimationFrame,
    getComputedStyle: window.getComputedStyle,
    Node: window.Node,
    CustomEvent: window.CustomEvent,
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
      characterMaxHp: {1:200,2:200,3:200},
      characterInitialHp: {1:40,2:100},
      request: {
        deckConfig: {
          protagonist: { elementCode: "1", attackOverride: 100, hpOverride: 200, abilityIds: [] },
          characters: ["wind-ssr-anila-summer","3040261000","dark-ssr-cidala-valentine"].map((characterId,i) => ({
            characterId, slot:i+1, position:"front", level:80, elementCode:i===2?"6":"4", hpOverride:200, attackOverride:100,
          })),
          weapons: [{weaponId:"1040423200", position:"main", level:150}],
          summons: [],
        },
        enemy: { elementCode: "4", name: "ティアマト・マグナＨＬ" },
        modifiers: {divineStampBookEnabled:true},
      },
    }),
  );
  await import("../../../dist/calculator-ui/battle.js");
  await wait(() => find('#page-navigation [aria-current="page"]'));
  assert.equal(find('#page-navigation [aria-current="page"]').textContent, "戦闘シミュレート");
  await wait(() => find("#attack-ougi-off"));
  assert.ok(find(".battle-overview #enemy-name"));
  assert.ok(find(".battle-controls #attack-ougi-off"));
  assert.ok(find(".battle-roster .party-member .ability-button"));
  const portrait = find(".battle-roster .party-member:nth-child(2) .member-art img");
  assert.equal(portrait.getAttribute("src"), "/images/character/3040288000_01.jpg");
  portrait.dispatchEvent(new window.Event("error"));
  assert.equal(portrait.hidden, true);
  const cure = '[data-item="cure"]';
  const allyHp = ".party-member:nth-child(2) .party-values";
  assert.equal(find(".member-select"), null);
  click(cure);
  assert.equal(find("dialog[open] h2").textContent, "キュアポーションの対象を選択");
  assert.equal(find('dialog[open] [data-target-slot="0"]').disabled, true);
  assert.match(find('dialog[open] [data-target-slot="1"]').textContent, /40 \/ 200/);
  click("dialog[open] > button");
  assert.equal(find("dialog[open]"), null);
  assert.equal(find("#undo-action").disabled, true);
  assert.match(find(cure).textContent, /残り2個/);
  click(cure);
  click('dialog[open] [data-target-slot="1"]');
  assert.equal(find("dialog[open]"), null);
  await wait(() => find(allyHp).textContent === "HP 140 / 200");
  assert.equal(find(".party-member:nth-child(3) .party-values").textContent, "HP 100 / 200");
  assert.match(find(cure).textContent, /残り1個/);
  assert.equal(find("#turn-number").textContent, "1");
  click(cure);
  click('dialog[open] [data-target-slot="1"]');
  await wait(() => find(cure).disabled);
  assert.equal(find(allyHp).textContent, "HP 200 / 200");
  click("#undo-action");
  await wait(() => !find(cure).disabled && find(allyHp).textContent === "HP 140 / 200");
  assert.match(find(cure).textContent, /残り1個/);
  click("#undo-action");
  await wait(() => find(allyHp).textContent === "HP 40 / 200");
  assert.match(find(cure).textContent, /残り2個/);
  assert.ok(find(".battle-roster #summon-actions"));
  assert.equal(find("#charge-toggle"), null);
  assert.equal(find("[data-simulation-mode=normal]").getAttribute("aria-pressed"), "true");
  assert.match(find("#attack-ougi-on").textContent, /奥義 ON/);
  assert.equal(document.querySelectorAll(".summon-empty").length, 6);
  assert.equal(find(".rate-link"), null);
  click(".battle-config > summary");
  assert.match(find("#attack-ougi-off").textContent, /奥義 OFF/);
  assert.equal(find(".battle-config").open, true);
  click(".battle-config > summary");
  assert.equal(find(".battle-config").open, false);
  assert.ok(tools.has("get_battle_state"));
  const tiamat = find("#enemy-emblem img");
  assert.equal(tiamat.getAttribute("src"), "/images/enemy/300441.png");
  tiamat.dispatchEvent(new window.Event("error"));
  await wait(() => find("#enemy-emblem .enemy-emblem"));
  assert.equal(find("#enemy-emblem img"), null);
  assert.equal(find("#attack-ougi-off").disabled, false, find("#battle-error").textContent);
  assert.equal(find("#reaction-undauntable"), null);
  assert.equal(find("#ta-1"),null);
  assert.equal(find("#ta-2"),null);
  assert.equal(find("#ta-3"), null);
  input("#enemy-max-hp-setting", "1200");
  click('[data-item="elixir"]');
  await wait(() => find("#enemy-max-hp-setting").disabled);
  assert.equal(find("#da-3"), null);
  click("#undo-action");
  await wait(() => !find("#enemy-max-hp-setting").disabled);
  input("#weapon-enemyCt", "0");
  click("[data-simulation-mode=upside]");
  await wait(() => find("[data-simulation-mode=upside]").getAttribute("aria-pressed") === "true");
  assert.equal(find("#turn-number").textContent, "1");
  click("#attack-ougi-on");
  await wait(() => find("#turn-number").textContent === "2");
  assert.equal(request.protagonistCharge.enabled, true);
  assert.equal(find("#da-3"), null);
  assert.equal(request.ilsaChargeEnabled, true);
  assert.deepEqual(request.characters.map(c=>c.chargeGauge),[40,30,undefined]);
  assert.equal(request.characters[2].rates, undefined);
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
  assert.equal(find("[data-simulation-mode=upside]").getAttribute("aria-pressed"), "true");
  click("#attack-ougi-off");
  await wait(() => find("#turn-number").textContent === "3");
  assert.equal(request.protagonistCharge.enabled, false);
  assert.equal(request.ilsaChargeEnabled, false);
});

test("Old training dummy uses observed HP for legacy setups and preserves manual HP", async t => {
  const { find, wait, input } = mount(t, () => ({jobs:[]}));
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify({
    schemaVersion: 1, enemyMaxHp: 1_000_000, protagonistMaxHp: 1000,
    request: {
      deckConfig: {
        protagonist: { elementCode: "4", attackOverride: 100, hpOverride: 1000 },
        weapons: [], characters: [], summons: [
          { position: "grid", slot: 4, nameHint: "アテナ", summonId: "2040021000" },
          { position: "main", slot: 1, nameHint: "ゼピュロス", summonId: "2040098000" },
        ],
      },
      enemy: { name: "オールド・木人", elementCode: "1", defense: 10 },
    },
  }));
  await import("../../../dist/calculator-ui/battle.js?old-lignoid");
  await wait(() => find("#enemy-max-hp"));
  assert.equal(find("#enemy-ct-value").textContent, "CT なし");
  assert.equal(find("#enemy-max-hp").textContent, "1,000,000,000");
  assert.match(find("#summon-actions > :nth-child(4)").textContent, /アテナ/);
  assert.equal(find("#summon-actions > :last-child").textContent, "サポート・空き");
  input("#enemy-max-hp-setting", "123456");
  await wait(() => find("#enemy-max-hp").textContent === "123,456");
});

test("Opening crest is visible only on allies of the main summon's element", async t => {
  const { find, wait } = mount(t, () => ({ jobs: [] }));
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify({
    schemaVersion: 1, enemyMaxHp: 1e9, initialHpResolved: true, protagonistMaxHp: 1000,
    request: {
      deckConfig: {
        protagonist: { elementCode: "4", attackOverride: 100, hpOverride: 1000 },
        weapons: [], summons: [{ position: "main", slot: 1, summonId: "2040344000", uncapLevel: 4 }],
        characters: [{ position: "front", slot: 1, characterId: "3040456000", elementCode: "6", hpOverride: 1000, attackOverride: 100 }],
      },
      enemy: { name: "オールド・木人", elementCode: "1", defense: 10 },
    },
  }));
  await import("../../../dist/calculator-ui/battle.js?opening-crest");
  await wait(() => find(".party-member"));
  const crest = '.member-effects img[src="/images/bufficon/status_65301.png"]';
  assert.match(find(".party-member:first-child " + crest).parentElement.textContent, /狂風の刻印 1/);
  assert.equal(find(".party-member:nth-child(2) " + crest), null);
});

test("Battle AF effects appear at entry, expire after one turn and reset on undo", async t => {
  const { find, click, wait } = mount(t, (url, body) =>
    url === "/api/catalog/jobs" ? { jobs: [] } : calculations.get(url)(body));
  const { setup } = windExample("?example=rhomphaia-off");
  delete setup.example;
  setup.request.deckConfig.characters[0].artifact = { skills: [
    { slot: 3, name: "再生", skillId: "0", effectValue: "+440" },
    { slot: 4, name: "バトル開始時から1ターンの間被ダメージ減少", skillId: "0", effectValue: "+1000" },
  ] };
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify(setup));
  await import("../../../dist/calculator-ui/battle.js?af-passives");
  const effects = ".party-member:nth-child(2) .effect-toggle";
  await wait(() => find(effects));
  click(effects);
  await wait(() => find(effects).getAttribute("aria-expanded") === "true");
  assert.match(find(effects).textContent, /AF・被ダメージ減少 1,000/);
  click("#attack-ougi-off");
  await wait(() => find("#turn-number").textContent === "2");
  assert.match(find(effects).textContent, /AF・再生 440/);
  assert.doesNotMatch(find(effects).textContent, /被ダメージ減少/);
  click("#undo-action");
  await wait(() => find("#turn-number").textContent === "1");
  assert.match(find(effects).textContent, /被ダメージ減少/);
});

test("AF ability stacks follow the wearer through a cast and undo", async t => {
  const { find, click, wait } = mount(t, (url, body) =>
    url === "/api/catalog/jobs" ? { jobs: [] } : calculations.get(url)(body));
  const { setup } = windExample("?example=rhomphaia-off");
  delete setup.example;
  setup.request.deckConfig.characters[0].artifact = { skills: [
    { slot: 4, name: "アビリティを一定回数使用する度に自分にダメージ上限UP(累積)", skillId: "0", effectValue: "1回" },
  ] };
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify(setup));
  await import("../../../dist/calculator-ui/battle.js?af-ability");
  const effects = ".party-member:nth-child(2) .effect-toggle";
  await wait(() => find(effects));
  click(effects);
  await wait(() => find(effects).textContent.includes("アビ使用0回"));
  click('[data-wind-ability="222311"]');
  await wait(() => find(effects).textContent.includes("ダメージ上限+1%（アビ使用1回）"));
  assert.equal(find("#battle-error").textContent, "");
  click("#undo-action");
  await wait(() => find(effects).textContent.includes("アビ使用0回"));
});

test("AF charge spending grants only the wearer's next-turn buff and undo restores it", async t => {
  const { find, click, wait } = mount(t, (url, body) =>
    url === "/api/catalog/jobs" ? { jobs: [] } : calculations.get(url)(body));
  const { setup } = windExample("?example=rhomphaia-off");
  delete setup.example;
  setup.request.deckConfig.characters[0].artifact = { skills: [
    { slot: 4, name: "ターン終了時、自分がそのターン中に消費した奥義ゲージ量に応じて自分に与ダメージ上昇", skillId: "0", effectValue: "+25000" },
  ] };
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify(setup));
  await import("../../../dist/calculator-ui/battle.js?af-spending");
  const effects = ".party-member:nth-child(2) .effect-toggle";
  await wait(() => find("#attack-ougi-on") && !find("#attack-ougi-on").disabled);
  click('[data-item="elixir"]');
  await wait(() => find("#enemy-max-hp-setting").disabled);
  click("#attack-ougi-on");
  await wait(() => find("#turn-number").textContent === "2" && find(effects));
  click(effects);
  await wait(() => find(effects).textContent.includes("奥義ゲージ100%消費・1T"));
  assert.match(find(effects).textContent, /AF・与ダメージ\+25,000/);
  click("#attack-ougi-off");
  await wait(() => find("#turn-number").textContent === "3");
  assert.ok(!find(effects)?.textContent.includes("奥義ゲージ100%消費"));
  click("#undo-action");
  await wait(() => find("#turn-number").textContent === "2");
  assert.match(find(effects).textContent, /奥義ゲージ100%消費/);
});

test("AF action conditions track a skipped turn and grant echo on the next attack after SA", async t => {
  const { find, click, wait, input } = mount(t, (url, body) =>
    url === "/api/catalog/jobs" ? { jobs: [] } : calculations.get(url)(body));
  const { setup } = windExample("?example=rhomphaia-off");
  delete setup.example;
  const [anila, grimnir] = setup.request.deckConfig.characters;
  anila.artifact = { skills: [
    { slot: 4, name: "1回攻撃発動時、自分に一定個数ランダムな強化効果", skillId: "0", effectValue: "5個" },
  ] };
  grimnir.artifact = { skills: [
    { slot: 4, name: "攻撃行動を行わなかった場合、ターン終了時に自分に一定個数ランダムな強化効果", skillId: "0", effectValue: "5個" },
  ] };
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify(setup));
  await import("../../../dist/calculator-ui/battle.js?af-actions");
  await wait(() => find("#weapon-skip-2") && !find("#attack-ougi-off").disabled);
  assert.equal(find("#weapon-skip-1"), null);
  click("[data-simulation-mode=downside]");
  input("#weapon-skip-2", "1");
  click("#attack-ougi-off");
  await wait(() => find("#turn-number").textContent === "2");
  const effects = ".party-member:nth-child(3) .effect-toggle";
  click(effects);
  await wait(() => find(effects).textContent.includes("非攻撃 1ターン"));
  assert.match(find(effects).textContent, /防御\+10%/);
  input("#weapon-skip-2", "0");
  click("#attack-ougi-off");
  await wait(() => find("#turn-number").textContent === "3");
  assert.equal([...document.querySelectorAll(".log-note")].filter(n => n.textContent.includes("AF・自属性追撃20%")).length, 2);
  assert.equal(find("#battle-error").textContent, "");
  click("#undo-action");
  await wait(() => find("#turn-number").textContent === "2");
  assert.doesNotMatch(find(".timeline-surface").textContent, /AF・自属性追撃/);
});

test("AF battle conditions apply turn damage, show adjusted rewards at victory and undo them", async t => {
  const { find, click, wait, input } = mount(t, (url, body) =>
    url === "/api/catalog/jobs" ? { jobs: [] } : calculations.get(url)(body));
  const { setup } = windExample("?example=rhomphaia-off");
  delete setup.example;
  const actors = setup.request.deckConfig.characters;
  const { options } = await import("../../../apps/web/calculator/artifactOptions.ts");
  const skill = (slot, key, effectValue) => ({ slot, name: options.find(o => o.key === key).label, skillId: "0", effectValue });
  actors[0].artifact = { skills: [skill(3, "turn_damage_reduction", "+20%"), skill(4, "experience_gain_up", "+5%")] };
  actors[1].artifact = { skills: [skill(4, "item_drop_rate_up", "+2.5%")] };
  actors[2].artifact = { skills: [skill(4, "random_earring_drop", "Lv5")] };
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify(setup));
  await import("../../../dist/calculator-ui/battle.js?af-rewards");
  await wait(() => find("#af-test-turnDamage") && !find("#attack-ougi-off").disabled);
  click("[data-simulation-mode=upside]");
  input("#af-test-turnDamage", "500");
  input("#af-test-baseExp", "2000");
  input("#af-test-baseDrop", "10");
  input("#af-test-earringRate", "0");
  click("#attack-ougi-off");
  await wait(() => find("#turn-number").textContent === "2");
  assert.match(find(".timeline-surface").textContent, /AF軽減20%/);
  click("#undo-action");
  await wait(() => find("#turn-number").textContent === "1");
  input("#enemy-max-hp-setting", "100");
  click("#attack-ougi-off");
  const panel = () => find("#af-test-baseExp").closest("details").textContent;
  await wait(() => panel().includes("獲得経験値 2,100"));
  assert.match(panel(), /ドロップ率 10.25%/);
  assert.match(panel(), /耳飾りの抽選結果　なし/);
  click("#undo-action");
  await wait(() => !panel().includes("獲得経験値 2,100"));
});

test("AF reserve arrival replaces a defeated ally, updates abilities and undoes the swap", async t => {
  const { find, click, wait, input } = mount(t, (url, body) =>
    url === "/api/catalog/jobs" ? { jobs: [] } : calculations.get(url)(body));
  const { setup } = windExample("?example=rhomphaia-off");
  delete setup.example;
  const actors = setup.request.deckConfig.characters;
  actors.push({ ...actors[2], position: "back", slot: 4, artifact: { skills: [
    { slot: 4, name: "バトル登場時に一度だけ自分の与ダメージUP", skillId: "0", effectValue: "+15%" },
  ] } });
  actors[2] = { characterId: "wind-ssr-lena-wind", position: "front", slot: 3, nameHint: "レナ",
    attackOverride: 20000, hpOverride: 4000, elementCode: "4", level: 80 };
  setup.characterInitialHp = { 3: 100 };
  setup.characterMaxHp[4] = 8691;
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify(setup));
  await import("../../../dist/calculator-ui/battle.js?af-reserve");
  const heal = '[data-wind-ability="espoir"]';
  const blade = '[data-wind-ability="225941"]';
  await wait(() => find(heal) && !find(heal).disabled);
  input("#reaction-passive", "yes");
  input("#af-test-turnDamage", "200");
  click("[data-simulation-mode=downside]");
  click("#attack-ougi-off");
  await wait(() => find(blade) && !find(blade).disabled);
  assert.match(find(".timeline-surface").textContent, /サブから登場/);
  click(blade);
  await wait(() => find(blade).textContent.includes("あと"));
  click("#undo-action");
  await wait(() => !find(blade).disabled);
  click("#undo-action");
  await wait(() => find(heal) && !find(heal).disabled);
  assert.equal(find(blade), null);
});

test("AF debuff begins after Divine Tempest and applies to exactly two rolled hits", async t => {
  const { find, click, wait } = mount(t, (url, body) =>
    url === "/api/catalog/jobs" ? { jobs: [] } : calculations.get(url)(body));
  const { setup } = windExample("?example=rhomphaia-off");
  delete setup.example;
  setup.request.deckConfig.characters[1].artifact = { skills: [
    { slot: 4, name: "弱体アビリティ使用時、敵に被ダメージUP(2回)", skillId: "0", effectValue: "+20%" },
  ] };
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify(setup));
  await import("../../../dist/calculator-ui/battle.js?af-debuff");
  const flash = '[data-wind-ability="220161"]', tempest = '[data-wind-ability="220181"]';
  await wait(() => find(flash) && !find(flash).disabled);
  click("[data-simulation-mode=upside]");
  for (let turn = 1; turn <= 7 && find(tempest).disabled; turn++) {
    click(flash);
    await wait(() => find(flash).textContent.includes("あと1T") && !find("#attack-ougi-off").disabled);
    click("#attack-ougi-off");
    await wait(() => find("#turn-number").textContent === String(turn + 1));
  }
  assert.equal(find(tempest).disabled, false);
  click(tempest);
  await wait(() => find("#enemy-debuffs").textContent.includes("AF・被ダメージ+20% あと2回"));
  const boosted = () => [...document.querySelectorAll(".log-note")].filter(n => n.textContent.includes("AF被ダメージUP")).length;
  assert.equal(boosted(), 0);
  click("#attack-ougi-off");
  await wait(() => boosted() === 2);
  assert.doesNotMatch(find("#enemy-debuffs").textContent, /AF・被ダメージ/);
  click("#undo-action");
  await wait(() => find("#enemy-debuffs").textContent.includes("AF・被ダメージ+20% あと2回"));
});

test("AF healing skill grants the adjacent ally one echo across every split of the next TA", async t => {
  const { find, click, wait, input } = mount(t, (url, body) =>
    url === "/api/catalog/jobs" ? { jobs: [] } : calculations.get(url)(body));
  const { setup } = windExample("?example=rhomphaia-off");
  delete setup.example;
  setup.request.deckConfig.characters[0] = {
    characterId: "wind-ssr-lena-wind", position: "front", slot: 1, nameHint: "レナ",
    attackOverride: 20000, hpOverride: 4000, elementCode: "4", level: 80, artifact: { skills: [
      { slot: 4, name: "回復アビリティ使用時、自分の次に配置されたキャラに自属性追撃効果(1回)", skillId: "0", effectValue: "+16%" },
    ] },
  };
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify(setup));
  await import("../../../dist/calculator-ui/battle.js?af-healing");
  const heal = '[data-wind-ability="espoir"]';
  await wait(() => find(heal) && !find(heal).disabled);
  input("#reaction-passive", "yes");
  click(heal);
  const effects = ".party-member:nth-child(3) .effect-toggle";
  await wait(() => find(effects) && find(heal).textContent.includes("あと3T"));
  click(effects);
  await wait(() => find(effects).textContent.includes("回復アビ自属性追撃16%"));
  click("#attack-ougi-off");
  await wait(() => find("#turn-number").textContent === "2");
  assert.equal([...document.querySelectorAll(".log-note")].filter(n => n.textContent === "AF・回復アビ自属性追撃16%").length, 9);
  assert.ok(!find(effects)?.textContent.includes("回復アビ自属性追撃"));
  click("#undo-action");
  await wait(() => find("#turn-number").textContent === "1");
  assert.match(find(effects).textContent, /回復アビ自属性追撃16%/);
});

test("A normal Wind battle samples Anila without manual fields or example rates", async t => {
  let turn;
  const { find, click, wait } = mount(t, (url, body) => {
    if (url === "/api/catalog/jobs") return { jobs: [] };
    if (url === "/api/simulate-turn") turn = body;
    return calculations.get(url)(body);
  });
  const { setup } = windExample("?example=rhomphaia-off");
  delete setup.example;
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify(setup));
  await import("../../../dist/calculator-ui/battle.js?wind-auto");
  await wait(() => find("#attack-ougi-off") && !find("#attack-ougi-off").disabled);
  assert.equal(find(".rate-link, #actor-settings input"), null);
  click("#attack-ougi-off");
  await wait(() => find("#turn-number").textContent === "2");
  assert.equal(turn.mode, "normal");
  assert.ok(turn.characters.every(c => !c.rates));
  assert.equal(find("#battle-error").textContent, "");
});

test("Wind damage abilities can be cast and undone from the party panel", async t => {
  const { find, click, wait } = mount(t, (url, body) =>
    url === "/api/catalog/jobs" ? {jobs:[]} : calculations.get(url)(body));
  window.history.replaceState(null, "", "/battle.html?example=rhomphaia-on");
  await import("../../../dist/calculator-ui/battle.js?wind-abilities");
  const anila = '[data-wind-ability="222311"]', flash = '[data-wind-ability="220161"]',
    tempest = '[data-wind-ability="220181"]';
  await wait(() => find(anila) && !find(anila).disabled);
  const icon = id => '.member-effects img[src="/images/bufficon/status_' + id + '.png"]';
  function checkOpening() {
    assert.match(find(icon("7687_1")).parentElement.textContent, /稲妻Lv1/);
    assert.match(find(icon("1053")).parentElement.textContent, /攻撃大幅UP 30%/);
    assert.equal(find(".party-member:nth-child(3) .member-effects"), null);
  }
  checkOpening();
  assert.match(find(tempest).textContent, /颶風Lv7必要/);
  click("[data-simulation-mode=upside]");
  click(anila);
  await wait(() => find(anila).textContent.includes("あと6T") && !find(flash).disabled);
  assert.equal(find("#turn-number").textContent, "1");
  assert.ok(document.body.textContent.includes("本体6hit合計"));
  const windDown = find('#enemy-debuffs img[src="/images/bufficon/status_1024.png"]');
  const enemyToggle = find("#enemy-debuffs .effect-toggle");
  assert.equal(enemyToggle.getAttribute("aria-expanded"), "false");
  assert.equal(find("#enemy-debuffs .effect-description:not([hidden])"), null);
  windDown.click();
  await wait(() => enemyToggle.getAttribute("aria-expanded") === "true");
  assert.equal(document.querySelectorAll("#enemy-debuffs .effect-description:not([hidden])").length, 6);
  assert.match(windDown.parentElement.textContent, /風属性防御.*180秒/);
  enemyToggle.click();
  await wait(() => enemyToggle.getAttribute("aria-expanded") === "false");
  click(flash);
  await wait(() => find(tempest).textContent.includes("あと1T"));
  assert.match(find(icon("67961")).parentElement.textContent, /颶風Lv1/);
  assert.equal(document.querySelectorAll(icon("1053")).length, 1);
  assert.ok(find(icon("7687_1")));
  assert.equal(find(icon("7687_2")), null);
  assert.ok(find(flash).disabled && find(tempest).disabled);
  click("#undo-action");
  await wait(() => !find(flash).disabled);
  assert.ok(find(anila).disabled);
  assert.match(find(tempest).textContent, /颶風Lv7必要/);
  checkOpening();
  click("#undo-action");
  await wait(() => !find(anila).disabled);
  checkOpening();
  click(flash);
  await wait(() => find(icon("67961")));
  click("#reset-battle");
  await wait(() => !find(flash).disabled);
  checkOpening();
});

test("Spartan can combine Rage, Chi, Phalanx and support Athena, undo the call and attack", async t => {
  const { find, click, wait, input } = mount(t, (url, body) =>
    url === "/api/catalog/jobs" ? createSelectableJobCatalog() : calculations.get(url)(body));
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify({
    schemaVersion: 1, enemyMaxHp: 1e9, initialHpResolved: true, protagonistMaxHp: 10000,
    request: {
      schemaVersion: 1,
      deckConfig: {
        schemaVersion: 1, format: "gbf-helper-calculator-deck",
        protagonist: { jobId: "110301", jobLevel: 20, masterLevel: 30, abilityIds: ["15", "3050"],
          attackOverride: 10000, hpOverride: 1000 },
        weapons: [], characters: [], summons: [],
      },
      supportSummon: { summonId: "2040021000", nameHint: "アテナ", uncapLevel: 4 },
      enemy: { name: "ユーズド・木人", elementCode: "3", defense: 10, maxHp: 1e9, attack: 2000 },
    },
  }));
  await import("../../../dist/calculator-ui/battle.js?phalanx");
  const button = ".ability-button";
  const summon = "#summon-actions button";
  await wait(() => find(button) && !find(button).disabled);
  assert.match(find(button).textContent, /ファランクス/);
  const ability = name => [...document.querySelectorAll(button)].find(b => b.textContent.includes(name));
  assert.equal(find("#reaction-testudoDefense"), null);
  input("#reaction-chiDefense", "18");
  ability("内功").click();
  await wait(() => document.body.textContent.includes("防御UP（両面）18% あと3T"));
  ability("レイジ").click();
  await wait(() => document.body.textContent.includes("攻撃UP（片面）30% あと3T"));
  assert.ok(find('.member-effects img[src="/images/bufficon/status_1001.png"]'));
  click(button);
  await wait(() => find(button).textContent.includes("あと5T"));
  assert.match(document.body.textContent, /攻撃UP（ファランクス）10% あと1T/);
  assert.ok(find('.member-effects img[src="/images/bufficon/status_1019_0_70.png"]'));
  click(summon);
  await wait(() => find(summon).textContent.includes("あと9T"));
  assert.equal(find(summon).disabled, true);
  click("#undo-action");
  await wait(() => !find(summon).disabled);
  assert.match(find(button).textContent, /あと5T/);
  click(summon);
  await wait(() => find(summon).textContent.includes("あと9T"));
  click("#attack-ougi-off");
  await wait(() => find(summon).textContent.includes("あと8T"));
  assert.match(document.body.textContent, /合計カット100%/);
  assert.match(document.body.textContent, /攻撃UP（片面）30% あと2T/);
  assert.match(document.body.textContent, /防御UP（両面）18% あと2T/);
  assert.doesNotMatch(document.body.textContent, /攻撃UP（ファランクス）10% あと/);
  assert.equal(find('.member-effects img[src="/images/bufficon/status_1019_0_70.png"]'), null);
});

test("Used Lignoid displays CT separately from its mode gauge without a CT weapon", async t => {
  const { find, click, wait } = mount(t, (url, body) =>
    url === "/api/catalog/jobs" ? { jobs: [] } : calculations.get(url)(body));
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify({
    schemaVersion: 1, enemyMaxHp: 1e9, initialHpResolved: true, protagonistMaxHp: 10000,
    request: {
      schemaVersion: 1,
      deckConfig: {
        schemaVersion: 1, format: "gbf-helper-calculator-deck",
        protagonist: { jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
        weapons: [], characters: [], summons: [],
      },
      enemy: { name: "ユーズド・木人", elementCode: "3", defense: 10, maxHp: 1e9, attack: 2000 },
    },
  }));
  await import("../../../dist/calculator-ui/battle.js?used-lignoid");
  await wait(() => find("#attack-ougi-off") && !find("#attack-ougi-off").disabled);
  assert.equal(find("#enemy-od").value, "auto");
  assert.equal(find("#enemy-ct-value").textContent, "CT 0/3");
  const filled = () => document.querySelectorAll('#enemy-ct-value [data-filled="true"]').length;
  assert.equal(document.querySelectorAll("#enemy-ct-value .ct-diamonds > span").length, 3);
  assert.equal(filled(), 0);
  click("#attack-ougi-off");
  await wait(() => find("#enemy-ct-value").textContent === "CT 1/3");
  assert.equal(filled(), 1);
  assert.ok(Number(find('[aria-label="敵モードゲージ"]').getAttribute("aria-valuenow")) > 0);
  click("#undo-action");
  await wait(() => find("#enemy-ct-value").textContent === "CT 0/3");
  assert.equal(filled(), 0);
});

test("Wind buffs select a target, share link cooldowns and undo without advancing the turn", async t => {
  const { find, click, wait, input } = mount(t, (url, body) =>
    url === "/api/catalog/jobs" ? {jobs:[]} : calculations.get(url)(body));
  window.history.replaceState(null, "", "/battle.html?example=rhomphaia-off");
  await import("../../../dist/calculator-ui/battle.js?wind-buffs");
  const button = id => '[data-wind-ability="' + id + '"]';
  await wait(() => find(button(222341)) && !find(button(222341)).disabled);
  assert.equal(document.querySelectorAll("[data-wind-ability] img").length, 9);
  assert.equal(find(button(222311) + " img").getAttribute("src"), "/images/ability/60_1.png");
  assert.equal(find(button(222311)).textContent, "森羅万象＋");
  assert.equal(find(button(222341)).textContent, "羊姿玉質");
  assert.equal(find(button(222341) + " img").getAttribute("src"), "/images/ability/1236_3.png");
  const slots = [...find("#summon-actions").children];
  assert.equal(slots.length, 6);
  assert.match(slots[0].textContent, /メインゼピュロス/);
  assert.deepEqual(slots.slice(1,5).map(s => s.textContent), ["2枠目・空き", "3枠目・空き", "4枠目・空き", "5枠目・空き"]);
  assert.match(slots[5].textContent, /サポートゼピュロス/);
  input("#time-mode", "actions");
  await wait(() => find("#seconds-ability"));
  input("#seconds-ability", "1.5");
  assert.equal(find("#reaction-undauntable").value, "");
  input("#reaction-undauntable", "25");
  input("#reaction-dodge-0", "0");
  click("#save-battle");
  await wait(() => !find("#restore-battle").disabled);
  input("#time-mode", "turns");
  await wait(() => find("#seconds-per-turn"));
  input("#reaction-undauntable", "0");
  input("#reaction-dodge-0", "");
  click("#restore-battle");
  await wait(() => find("#reaction-undauntable").value === "25" && find("#reaction-dodge-0").value === "0");
  assert.equal(find("#seconds-ability").value, "1.5");
  assert.match(find(button(220191)).textContent, /颶風Lv10必要/);
  click(button(222341));
  assert.equal(find("dialog[open] h2").textContent, "羊姿玉質の対象を選択");
  assert.equal(document.querySelectorAll("dialog[open] [data-target-slot]").length, 4);
  click("dialog[open] > button");
  assert.equal(find("dialog[open]"), null);
  assert.equal(find(button(222341)).disabled, false);
  click(button(222341));
  click('dialog[open] [data-target-slot="0"]');
  assert.equal(find("dialog[open]"), null);
  await wait(() => find(button(222341)).textContent.includes("あと7T") && !find(button(225941)).disabled);
  assert.equal(find("#elapsed-time").textContent, "経過 1.5秒");
  assert.equal(find("#enemy-od").disabled, false);
  find("#enemy-od").value = "1";
  find("#enemy-od").dispatchEvent(new window.Event("change", { bubbles: true }));
  assert.match(document.body.textContent, /主人公に弱点属性追撃30%/);
  const dodge = find('.party-member:first-child .member-effects img[src="/images/bufficon/status_1405_21.png"]');
  assert.ok(find('.party-member:first-child .member-effects img[src="/images/bufficon/status_1383.png"]'));
  const mcEffects = find(".party-member:first-child .effect-toggle");
  assert.equal(mcEffects.getAttribute("aria-expanded"), "false");
  dodge.click();
  await wait(() => mcEffects.getAttribute("aria-expanded") === "true");
  assert.match(mcEffects.textContent, /弱点追撃30% あと3T/);
  dodge.dispatchEvent(new window.Event("error"));
  assert.equal(dodge.getAttribute("src"), "/images/bufficon/status_1405_21_low.png");
  dodge.dispatchEvent(new window.Event("error"));
  assert.equal(dodge.hidden, true);
  assert.ok(dodge.parentElement.querySelector(".effect-fallback"));
  assert.equal(dodge.parentElement.querySelector(".effect-description").hidden, false);
  assert.match(dodge.parentElement.textContent, /完全回避 1回/);
  click(button(225941));
  await wait(() => find(button(225961)).textContent.includes("あと6T") && !find(button(225971)).disabled);
  assert.equal(find("#enemy-od").value, "1");
  assert.ok(find(button(225961)).disabled);
  assert.ok(find('.member-effects img[src="/images/bufficon/status_7122.png"]'));
  assert.equal(mcEffects.getAttribute("aria-expanded"), "true");
  assert.equal(find(".party-member:last-child .effect-toggle").getAttribute("aria-expanded"), "false");
  mcEffects.click();
  await wait(() => mcEffects.getAttribute("aria-expanded") === "false");
  assert.equal(find("#turn-number").textContent, "1");
  assert.equal(find("#elapsed-time").textContent, "経過 3秒");
  click("#undo-action");
  await wait(() => !find(button(225961)).disabled);
  assert.equal(find('.member-effects img[src="/images/bufficon/status_7122.png"]'), null);
  assert.equal(find("#elapsed-time").textContent, "経過 1.5秒");
  assert.ok(find(button(222341)).disabled);
});

for (const [mode, hits] of [["on",[72,65,72,12,90,87,87,65]],["off",[72,65,65,65,65]]]) {
  test("Rhomphaia example " + mode + " runs the actual simulator without replacing the current deck", async t => {
    const { find, click, wait, input } = mount(t, (url, body) =>
      url === "/api/catalog/jobs" ? {jobs:[]} : calculations.get(url)(body));
    window.history.replaceState(null,"","/battle.html?example=rhomphaia-" + mode);
    sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY,"{}");
    sessionStorage.setItem("gbf-helper-battle-session-v1","unchanged");
    await import("../../../dist/calculator-ui/battle.js?wind-" + mode);
    await wait(() => find("#example-step"));
    assert.equal(find("#charge-toggle"), null);
    assert.equal(find("#example-step span").textContent, "奥義 " + mode.toUpperCase());
    click("[data-simulation-mode=downside]");
    assert.equal(find("#enemy-od").value, "auto");
    assert.equal(find("#seconds-per-turn").value, "8");
    const recorded = find("#turn-durations").value;
    assert.equal(recorded.split(",").length, hits.length);
    const gauge = () => Number(find('[aria-label="敵モードゲージ"]').getAttribute("aria-valuenow"));
    assert.equal(gauge(), 0);
    const dummy = find("#enemy-emblem img");
    assert.equal(dummy.getAttribute("src"), "/images/enemy/training-dummy-3.png");
    dummy.dispatchEvent(new window.Event("error"));
    await wait(() => find("#enemy-emblem .enemy-emblem"));
    click("#example-step");
    await wait(() => find(".example-results tbody tr") && !find("#example-run").disabled);
    assert.ok(gauge() > 0);
    assert.equal(find("#elapsed-time").textContent, mode === "on" ? "経過 3秒" : "経過 7秒");
    click("#example-run");
    await wait(() => document.querySelectorAll(".example-results tbody tr").length === hits.length);
    const rows = [...document.querySelectorAll(".example-results tbody tr")];
    assert.deepEqual(rows.map(row => parseInt(row.cells[5].textContent)),hits);
    const galeId = mode === "on" ? "67969" : "67965";
    assert.ok(find('.party-member:nth-child(3) .member-effects img[src="/images/bufficon/status_' + galeId + '.png"]'));
    if (mode === "on") {
      click('[data-wind-ability="220161"]');
      await wait(() => find('.member-effects img[src="/images/bufficon/status_679610.png"]'));
      click("#undo-action");
      await wait(() => find('.member-effects img[src="/images/bufficon/status_67969.png"]'));
    }
    if (mode === "on") assert.deepEqual([...rows[3].cells].slice(1,5).map(c=>c.textContent),["奥義 0%","奥義 0%","奥義 0%","TA 60%"]);
    assert.ok(find("#example-step").disabled);
    click("#save-battle");
    click("#undo-action");
    await wait(() => !find("#example-step").disabled);
    if (mode === "off") {
      assert.equal(find("#elapsed-time").textContent, "経過 32秒");
      assert.match(find('.enemy-mode[data-mode="3"]').textContent, /あと60秒.*12T目/);
      input("#turn-durations", "1,,8");
      await wait(() => find("#example-step").disabled && find(".battle-time [role=alert]"));
      input("#turn-durations", "");
      input("#seconds-per-turn", "20");
      await wait(() => find('.enemy-mode[data-mode="3"]').textContent.includes("7T目"));
      assert.equal(find("#elapsed-time").textContent, "経過 32秒");
    }
    click("#restore-battle");
    await wait(() => find("#example-step").disabled && find("#turn-durations").value === recorded);
    assert.equal(find("#elapsed-time").textContent, mode === "on" ? "経過 67秒" : "経過 40秒");
    if (mode === "off") assert.match(find('.enemy-mode[data-mode="3"]').textContent, /あと52秒.*12T目/);
    assert.equal(sessionStorage.getItem(BATTLE_SETUP_STORAGE_KEY),"{}");
    assert.equal(sessionStorage.getItem("gbf-helper-battle-session-v1"),"unchanged");
  });
}

test("data list keeps independent filters, links skills, and displays all five categories", async (t) => {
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
  const weapons = category("weapons");
  weapons.items = Array.from({ length: 51 }, (_, i) => ({ ...weapons.items[0], id: String(123+i), name: "武器"+i }));
  Object.assign(weapons.items[0], {
    imageUrl: "/images/weapon/123.jpg", reference: { wikiPage: "Test & Sample", articleId: "12345" },
    levelStats: { maximumLevel: 100, points: [{ level: 1, attack: 0, hp: 0 }, { level: 100, attack: 1200, hp: 88 }] },
  });
  weapons.registeredCount = weapons.items.length;
  const { find, wait, click, input, tools } = mount(t, url => url === "/api/catalog/jobs" ? {
    jobs: [{ jobId: "110001", name: "ファイター", classTier: "ClassI", verificationStatus: "下書き",
      weaponKinds: [{ name: "剣" }], baseDoubleAttackRate: 0, maximumJobLevel: 20, jobLevelBonuses: [] }],
  } : url === "/api/catalog/weapon-skills" ? [{
    id: "277", imageUrl: "/images/skill/skill_barrier_5.png", name: "先制の障壁", description: "バリア", connection: "connected", status: "下書き",
    effects: [{ name: "バリア", amounts: ["SLv15 1250", "SLv1 300", "SLv10 1000"] }], observations: [], weapons: [{ id: "123", name: "ミトロンの籠手", element: "5" }],
  }] : ({
    categories: [weapons, category("summons"), category("characters")],
  }));
  window.HTMLElement.prototype.scrollIntoView = () => {};
  await import("../../../dist/calculator-ui/progress.js");
  await wait(() => find('#page-navigation [aria-current="page"]'));
  assert.equal(find('#page-navigation [aria-current="page"]').textContent, "データリスト");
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
  await wait(() => find(".catalog-entry"));
  assert.deepEqual([...document.querySelectorAll("#summary-grid button")].map(b => b.dataset.category),
    ["weapons", "weapon-skills", "summons", "characters", "jobs"]);
  assert.equal(find(".progress-intro"), null);
  const detail = () => find("#entry-details h2")?.textContent;
  assert.equal(detail(), "武器0");
  const portrait = find(".entry-portrait img");
  assert.equal(portrait.getAttribute("src"), "/images/weapon/123.jpg");
  portrait.dispatchEvent(new window.Event("error"));
  await wait(() => find(".entry-portrait svg"));
  assert.equal(find(".level-stats tbody td").textContent, "0");
  assert.equal(find(".level-stats tbody tr:last-child td").textContent, "1,200");
  const references = [...document.querySelectorAll(".entry-references a")];
  assert.equal(references[0].href, "https://gbf.wiki/Test_%26_Sample");
  assert.equal(references[1].href, "https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/12345");
  assert.ok(references.every(a => a.target === "_blank" && a.relList.contains("noreferrer")));
  click(".catalog-entry:nth-child(2)");
  await wait(() => detail() === "武器1");
  assert.equal(find(".level-stats"), null);
  assert.match(find(".entry-references").textContent, /GameWithをGoogleで検索/);
  click(".pagination button:last-child");
  await wait(() => detail() === "武器50");
  click('[aria-controls="catalog-filters"]');
  await wait(() => find("#filter-skills"));
  input("#filter-skills", "守護");
  await wait(() => find(".empty-state"));
  assert.equal(detail(), undefined);
  click('[data-category="summons"]');
  await wait(() => find(".coverage-matrix"));
  assert.match(find(".coverage-matrix").textContent, /メイン加護△ 一部対応sample/);
  click('[data-category="weapons"]');
  await wait(() => find(".empty-state"));
  click('[aria-controls="catalog-filters"]');
  await wait(() => find("#filter-skills"));
  assert.equal(find("#filter-skills").value, "守護");
  click("#clear-filters");
  await wait(() => detail() === "武器0");
  click(".related-skills button");
  await wait(() => detail() === "先制の障壁");
  const icon = find("#entry-details .request-skill-icon img");
  assert.equal(icon.getAttribute("src"), "/images/skill/skill_barrier_5.png");
  icon.dispatchEvent(new window.Event("error"));
  await wait(() => find("#entry-details .request-skill-icon svg"));
  assert.ok(find(".catalog-entry .request-skill-icon img"));
  assert.match(find("#entry-details").textContent, /ミトロンの籠手/);
  assert.deepEqual([...document.querySelectorAll(".skill-amounts th[scope=col]")].map(t => t.textContent), ["1", "10", "15"]);
  assert.deepEqual([...document.querySelectorAll(".skill-amounts td")].map(t => t.textContent), ["300", "1000", "1250"]);
  click(".skill-weapon button");
  await wait(() => detail() === "武器0");
  input('select[aria-label="データ種別"]', "characters");
  await wait(() => detail() === "characters");
  click('[data-category="jobs"]');
  await wait(() => detail() === "ファイター");
  assert.match(find(".entry-facts").textContent, /剣.*DA 0%/);
  assert.equal(find("tr.current-category td:nth-child(4)").textContent, "—");
  click('[aria-controls="catalog-filters"]');
  await wait(() => find("#filter-classTier"));
  assert.equal(find("#filter-element"), null);
  input("#filter-proficiency", "剣");
  assert.ok(tools.has("search_calculator_catalog"));
  const jobs = await tools.get("search_calculator_catalog").execute({ query: "１１０００１" });
  assert.equal(jobs.items[0].name, "ファイター");
  click('[data-category="weapon-skills"]');
  await wait(() => detail() === "先制の障壁");
  const result = await tools.get("search_calculator_catalog").execute({ query: "２７７" });
  assert.equal(result.category, "weapon-skills");
  assert.equal(result.items[0].id, "277");
});
test("data list explains Pact rounding and caps, then switches to the selected skill's rules", async t => {
  const directory = createWeaponSkillDirectory();
  const { find, wait, input } = mount(t, url => {
    if (url === "/api/catalog/weapon-skills") return directory;
    if (url === "/api/catalog/jobs") return [];
    return { categories: [{ id: "weapons", label: "武器", items: [], stateCounts: {} }] };
  });
  window.history.replaceState({}, "", "/progress.html?skill=1788");
  await import("../../../dist/calculator-ui/progress.js?skill-flow");
  const result = () => find(".pact-example output")?.textContent ?? "";
  await wait(() => find(".skill-explanation"));
  assert.equal(find(".skill-explanation").previousElementSibling.textContent, "火属性キャラの与ダメージ上昇");
  assert.equal(find(".skill-explanation").textContent, "火属性キャラに敵最大HPの1%（1本あたり最大5万、枠上限10万）の与ダメージ上昇");
  assert.equal(find("#entry-details h3").textContent, "計算方法");
  assert.equal(find(".skill-flow").closest("details"), null);
  assert.equal(find(".pact-example").closest("details"), null);
  assert.ok(result().includes("＋4,800"));
  assert.match(find(".skill-flow").textContent, /火属性.*敵最大HP × 1%.*50,000.*100,000/);
  assert.match(find(".skill-flow").textContent, /減衰後に1回加算。火属性の3・4チェインで2本分の＋10万を確認/);
  input(".pact-example input", "２４０，００１");
  await wait(() => result().includes("＋4,802"));
  input(".pact-example select", "3");
  await wait(() => result().includes("＋7,203"));
  input(".pact-example input", "");
  await wait(() => result().includes("150,000") && result().includes("＋100,000"));
  input(".pact-example input", "-1");
  await wait(() => result().includes("整数"));
  for (const [id, element] of [["1789","水"], ["1790","土"], ["1791","風"], ["1792","光"], ["1793","闇"]]) {
    input("#catalog-search", id);
    await wait(() => find(".skill-flow")?.textContent.includes(element + "属性キャラ"));
    assert.match(find(".skill-flow").textContent, /火属性の3・4チェインの実測に基づく推定/);
    assert.equal(find(".skill-explanation").textContent, element + "属性キャラに敵最大HPの1%（1本あたり最大5万、枠上限10万）の与ダメージ上昇");
    assert.ok(result().includes("＋4,800"));
  }
  input("#catalog-search", "1794");
  await wait(() => find(".skill-flow")?.textContent.includes("同じ武器種の本数"));
  assert.match(find(".skill-flow").textContent, /80%/);
  assert.match(find(".skill-explanation").textContent, /1本につきEX攻刃8%/);
  assert.equal(find(".pact-example"), null);
  input("#catalog-search", "1784");
  await wait(() => find(".skill-flow")?.textContent.includes("Lv150"));
  assert.match(find(".skill-flow").textContent, /Lv120.*1040814500.*Lv150.*20%/);
  assert.ok(find(".skill-amounts table"));
  input("#catalog-search", "2356");
  await wait(() => find(".skill-flow")?.textContent.includes("ターン数"));
  assert.match(find(".skill-flow").textContent, /7%.*通常スキル強化率.*75%/);
  for (const [id, formula] of [["414", /4x − x³.*400%/], ["73", /HP50%.*方陣/],
    ["502", /56\.4.*25%未満/], ["1248", /敵が風属性.*最大値/], ["277", /編成枠が最も前/]]) {
    input("#catalog-search", id);
    await wait(() => formula.test(find(".skill-flow")?.textContent ?? ""));
  }
});
test("data list follows measurement links even when the job directory is unavailable", async t => {
  const { find, wait, click } = mount(t, url => {
    if (url === "/api/catalog/jobs") throw Error("unavailable");
    if (url === "/api/catalog/weapon-skills") return ["1277", "277"].map(id => ({
      id, name: "スキル" + id, description: "バリア", connection: "connected", status: "下書き",
      effects: [], observations: [], weapons: [],
    }));
    return { categories: [{ id: "weapons", label: "武器", items: [], stateCounts: {} }] };
  });
  window.history.replaceState({}, "", "/progress.html?skill=277");
  await import("../../../dist/calculator-ui/progress.js?skill-link");
  await wait(() => find("#entry-details h2"));
  assert.equal(find("#entry-details h2").textContent, "スキル277");
  assert.equal(find("#catalog-search").value, "277");
  assert.equal(find("tr.current-category td:nth-child(4)").textContent, "2");
  click('[data-category="jobs"]');
  await wait(() => find(".directory-picker [role=alert]"));
  assert.equal(find("#entry-details h2"), null);
});
test("measurement requests have their own navigation and link to a skill", async (t) => {
  const { wait, find, input } = mount(t, url => {
    assert.equal(url, "/api/catalog/weapon-skills");
    return [{ id: "808", name: "竜穿の一撃", description: "ダブルアタック確率上昇", effects: [], effectKinds: ["double-attack-rate-up"],
      weapons: [{ id: "1040000300", name: "アスカロン", element: "3", weaponKindCode: "1" }] },
    { id: "277", name: "先制の白の結界", description: "バリア", effects: [], effectKinds: ["battle-start-shield"],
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
  assert.equal(thumbnail.getAttribute("src"), "/images/weapon/1040000300_low.jpg");
  assert.equal(thumbnail.getAttribute("loading"), "lazy");
  thumbnail.dispatchEvent(new window.Event("error"));
  await wait(() => find(".request-weapon-thumbnail svg"));
  assert.match(find(".request-target").textContent, /アスカロン.*1040000300/);
  assert.equal(find(".request-target a").getAttribute("href"), "/progress.html?skill=808");
  assert.equal(find(".catalog-tab"), null);
  input(".skill-search input", "AF");
  await wait(() => find(".request-list")?.textContent.includes("クリティカル確率と発動時の倍率"));
  assert.match(find(".request-list").textContent, /奥義ダメージ特殊上限UPとLBの重複/);
  input(".skill-search input", "仲間LB");
  await wait(() => find(".request-list")?.textContent.includes("回避・反射"));
  assert.equal(find(".request-target"), null);
  input(".skill-search input", "奥義ダメージ特殊上限");
  await wait(() => find(".request-list")?.textContent.includes("シエテ・オクトー"));
  input(".skill-search input", "ミトロン");
  await wait(() => find(".empty-state"));
  input(".skill-search input", "アスカロン");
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
test("popup guides calculator actions and opens the requested panel in the current window", async (t) => {
  const actions = [], panels = [], windows = [];
  const chrome = {
    runtime: {
      sendMessage: async (msg) => {
        if (msg.type.endsWith("_CALCULATOR")) actions.push(msg.type);
        return { ok: true, recordingTabId: 3 };
      },
    },
    storage: { session: { set: async (value) => panels.push(value) } },
    windows: { getCurrent: async () => ({ id: 7 }) },
    sidePanel: { open: async (arg) => windows.push(arg.windowId) },
  };
  const { wait, click, find } = mount(t, null, { chrome });
  let closed = 0;
  window.close = () => { closed++; };
  await import("../../../apps/connector/ui-dist/popup.js");
  await wait(() => find("#openAfPanel")?.disabled === false);
  const help = () => find(".tool-help").textContent;
  const initial = help();
  assert.match(initial, /各機能/);
  assert.equal(find("#toggle"), null);
  for (const [selector, pattern] of [
    ["#calculatorTitle", /戦闘シミュレーション/], ["#startCalculator", /起動後/],
    ["#openCalculator", /別タブ/], ["#stopCalculator", /終了/],
    ["#openAfPanel", /所持/], ["#openRecorder", /開発用/],
  ]) {
    find(selector).dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
    await wait(() => pattern.test(help()));
  }
  find("#openRecorder").dispatchEvent(new window.MouseEvent("mouseout", { bubbles: true }));
  await wait(() => help() === initial);
  find("#openCalculator").focus();
  await wait(() => help().includes("別タブ"));
  find("#openCalculator").blur();
  await wait(() => help() === initial);
  click("#startCalculator");
  await wait(() => find(".tool-notice").textContent.includes("開く"));
  click("#openCalculator");
  await wait(() => actions.length === 2 && !find(".tool-notice").textContent);
  window.confirm = () => false;
  click("#stopCalculator");
  assert.equal(actions.length, 2);
  window.confirm = () => true;
  click("#stopCalculator");
  await wait(() => actions.length === 3);
  assert.deepEqual(actions, ["START_CALCULATOR", "OPEN_CALCULATOR", "STOP_CALCULATOR"]);
  assert.ok(find(".recording-label"));
  click("#openRecorder");
  await wait(() => closed === 1);
  assert.equal(find("#toggle"), null);
  click("#openAfPanel");
  await wait(() => closed === 2);
  assert.deepEqual(panels, [{ "connectorPanel:7": "recorder" }, { "connectorPanel:7": "af" }]);
  assert.deepEqual(windows, [7, 7]);
});
function recorderDb() {
  function request(result) {
    const req = { result };
    queueMicrotask(() => req.onsuccess());
    return req;
  }
  const rows = [
    { id: 1, url: "https://example.invalid/start.json", timestamp: 123, body: "{}" },
    { id: 2, url: "https://example.invalid/other", timestamp: 124, body: "[]" },
  ];
  const store = {
    getAll: (after) => request(rows.filter(row => row.id > after).map(row => ({ ...row, historyFormat: "json" }))),
    index: () => ({ getAll: () => request(rows.slice()) }),
  };
  const indexedDB = { open: () => request({ transaction: () => ({ objectStore: () => store }) }) };
  return { rows, indexedDB };
}
test("side panel restores the recorder, switches per window and keeps recording across AF scans", async (t) => {
  const ports = [], messages = [], recordings = [];
  const newTabs = [];
  let tabUrl = "https://game.granbluefantasy.jp/";
  const { rows, indexedDB } = recorderDb();
  let id = 1, recordingTabId = null;
  const onChanged = eventHub();
  const chrome = {
    storage: {
      session: {
        onChanged,
        get: async () => ({ "connectorPanel:7": "recorder" }),
        set: async data => {
          onChanged.emit({ "connectorPanel:7": { newValue: data["connectorPanel:7"] } });
        },
      },
      local: { get: async () => ({ saveToInbox: true }) },
    },
    runtime: {
      sendMessage: async (msg) => {
        if (msg.type === "START_RECORDING") {
          assert.equal(msg.saveToInbox, false);
          recordingTabId = msg.tabId;
          rows.push({ id: 3, timestamp: 125, url: "https://example.invalid/new", body: "42" });
        }
        if (msg.type === "STOP_RECORDING") { recordingTabId = null; rows.pop(); }
        if (msg.type !== "GET_STATUS") recordings.push(msg.type);
        return { ok: true, recordingTabId, counts: { apiCalls: rows.length } };
      },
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
      query: async () => [{ id, url: tabUrl }],
      create: async (options) => newTabs.push(options),
    },
  };
  const IDBKeyRange = { lowerBound: (id) => id };
  const { wait, click, find, input } = mount(t, null, { chrome, indexedDB, IDBKeyRange });
  await import("../../../apps/connector/ui-dist/af-panel.js");
  await wait(() => find("#toggle")?.disabled === false);
  assert.equal(ports.length, 0);
  await wait(() => find("#summary")?.textContent.includes("1 / 2"));
  assert.equal(find("#saveToInbox, #chooseInbox, #inboxStatus"), null);
  assert.doesNotMatch(find("main").textContent, /お任せ収集/);
  const dataTab = '[data-variant="line"] [role="tab"]:first-child';
  const filterTab = '[data-variant="line"] [role="tab"]:last-child';
  assert.ok(find(`${dataTab} svg[aria-hidden="true"]`));
  assert.ok(find(`${filterTab} svg[aria-hidden="true"]`));
  assert.equal(find(dataTab).getAttribute("aria-selected"), "true");
  assert.equal(find("#toggle").textContent, "記録開始");
  assert.equal(find("#urlFilter"), null);
  click(filterTab);
  await wait(() => find("#urlFilter"));
  assert.ok(find('#selectAllPresets svg[aria-hidden="true"]'));
  assert.ok(find('#clearPresets svg[aria-hidden="true"]'));
  assert.equal(find("#selectAllPresets").disabled, true);
  assert.equal(find("#filterPresets input:not(:checked)"), null);
  click("#clearPresets");
  await wait(() => find("#summary").textContent.includes("2 / 2"));
  assert.equal(find("#filterPresets input:checked"), null);
  assert.equal(find("#clearPresets").disabled, true);
  input("#urlFilter", "start.json");
  await wait(() => find("#summary").textContent.includes("1 / 2"));
  click("#selectAllPresets");
  await wait(() => !find("#filterPresets input:not(:checked)"));
  assert.equal(find("#urlFilter").value, "start.json");
  click("#clearPresets");
  await wait(() => find("#clearPresets").disabled);
  click(dataTab);
  await wait(() => find(".row"));
  assert.equal(find(filterTab).textContent, "絞り込み（1）");
  click('[aria-controls="exportOptions"]');
  await wait(() => find("#export") && find("#exportFiltered"));
  click('[aria-controls="exportOptions"]');
  await wait(() => !find("#export"));
  let prompt;
  window.confirm = (message) => { prompt = message; return false; };
  click("#clear");
  assert.match(prompt, /すべて削除/);
  click("#reload");
  click(".row");
  await wait(() => find(".detail pre")?.textContent === "{}");
  for (const name of ["コピー", "この項目をエクスポート"]) {
    const button = find(`.detail button[aria-label="${name}"]`);
    assert.equal(button.title, name);
    assert.equal(button.textContent, "");
    assert.ok(button.querySelector("svg"));
  }
  click("#toggle");
  await wait(() => find("#toggle").textContent === "記録停止");
  assert.equal(recordingTabId, 1);
  await wait(() => find("#summary").textContent.includes("1 / 3"));
  assert.equal(find(".detail pre").textContent, "{}");
  click(filterTab);
  await wait(() => find("#urlFilter")?.value === "start.json");
  input("#urlFilter", "");
  click(dataTab);
  await wait(() => find(".row .url")?.textContent.endsWith("/new"));
  onChanged.emit({ "connectorPanel:8": { newValue: "af" } });
  assert.ok(find("#toggle"));
  const af = find('[role="tablist"][data-variant="browser"] [role="tab"]:first-child');
  const recorder = find('[data-variant="browser"] [role="tab"]:last-child');
  assert.equal(recorder.getAttribute("aria-selected"), "true");
  assert.equal(find('[role="tabpanel"]:not([hidden])').id, recorder.getAttribute("aria-controls"));
  tabUrl = "https://example.invalid/";
  recorder.focus();
  recorder.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
  await wait(() => find("#status")?.textContent.includes("本家AFページ"));
  assert.equal(find("#scanToggle").disabled, true);
  assert.equal(find("#openGameList").disabled, false);
  assert.equal(newTabs.length, 0);
  const gameAfUrl = "https://game.granbluefantasy.jp/#list/-1/1/0/4";
  click("#openGameList");
  await wait(() => newTabs.length === 1);
  assert.deepEqual(newTabs, [{ url: gameAfUrl }]);
  tabUrl = gameAfUrl;
  chrome.tabs.onActivated.emit({ windowId: 7 });
  await wait(() => ports.length);
  assert.equal(af.getAttribute("aria-selected"), "true");
  assert.equal(find('[role="tabpanel"]:not([hidden])').getAttribute("aria-labelledby"), af.id);
  assert.equal(find("#toggle"), null);
  const page = { current: 1, last: 2, unfiltered: true, items: [{ id: "1", name: "sample" }] };
  ports[0].onMessage.emit({ scan: null, page });
  await wait(() => find("#items li"));
  assert.equal(messages.length, 0);
  assert.equal(find("#exportInventory, #exportStatus"), null);
  assert.equal(find(".af-tools #openGameList").textContent, "本家AFページ");
  assert.equal(find(".af-tools #openEditor").textContent, "AFデータ一覧");
  assert.equal(find(".inventory #loadCandidates").getAttribute("aria-label"), "候補を更新");
  for (const id of ["openEditor", "openGameList", "scanToggle", "loadCandidates"]) {
    assert.ok(find(`#${id} svg[aria-hidden="true"]`));
  }
  click("#openGameList");
  await wait(() => newTabs.length === 2);
  assert.deepEqual(newTabs[1], { url: gameAfUrl });
  assert.equal(messages.length, 0);
  assert.equal(find("#scanToggle").textContent, "スキャン開始");
  click("#scanToggle");
  assert.deepEqual(messages, [{ type: "SET_AF_SCAN", active: true }]);
  const progress = { active: true, pages: 1, total: 2, items: 1, next: 2 };
  ports[0].onMessage.emit({ scan: progress });
  await wait(() => find("#scanToggle").textContent === "スキャン停止");
  assert.match(find("#scanProgress").textContent, /スキャン中.*1 \/ 2/);
  click("#scanToggle");
  assert.deepEqual(messages[1], { type: "SET_AF_SCAN", active: false });
  ports[0].onMessage.emit({ scan: { ...progress, active: false } });
  await wait(() => find("#scanToggle").textContent === "スキャン開始");
  assert.match(find("#scanProgress").textContent, /停止中.*1 \/ 2/);
  id = 2;
  chrome.tabs.onActivated.emit({ windowId: 7 });
  await wait(() => ports.length === 2);
  ports[0].onMessage.emit({ page });
  ports[1].onMessage.emit({ waiting: true });
  await wait(() => !find("#items li") && find("#status").textContent.includes("AF一覧"));
  assert.equal(find("#loadCandidates"), null);
  ports[1].onMessage.emit({ error: "接続できません", retry: true });
  await wait(() => find('#retry svg[aria-hidden="true"]'));
  assert.equal(find("#loadCandidates"), null);
  onChanged.emit({ "connectorPanel:7": { newValue: "recorder" } });
  await wait(() => find("#toggle")?.textContent === "記録停止");
  assert.deepEqual(recordings, ["START_RECORDING"]);
  click("#toggle");
  await wait(() => find("#toggle").textContent === "記録開始");
  assert.deepEqual(recordings, ["START_RECORDING", "STOP_RECORDING"]);
  af.click();
  await wait(() => find("#scanToggle"));
  assert.equal(af.getAttribute("aria-selected"), "true");
});
test("viewer uses OR search and expands only selected records", async (t) => {
  const { indexedDB } = recorderDb();
  const { wait, click, find, input } = mount(t, null, { indexedDB });
  const width = new window.EventTarget();
  width.matches = false;
  window.matchMedia = () => width;
  await import("../../../apps/connector/ui-dist/viewer.js");
  await wait(() => find("#summary")?.textContent.includes("1 / 2"));
  assert.equal(find("#chooseInbox, #inboxStatus"), null);
  assert.ok(find(".viewer-filters #urlFilter"));
  assert.ok(find(".viewer-data .row"));
  click('[aria-controls="exportOptions"]');
  await wait(() => find("#export") && find("#exportFiltered"));
  click('[aria-controls="exportOptions"]');
  assert.equal(find('input[value="start.json"]').checked, true);
  input("#urlFilter", "other");
  await wait(() => find("#summary").textContent.includes("2 / 2"));
  click("#clearPresets");
  await wait(() => find("#summary").textContent.includes("1 / 2"));
  click(".row");
  await wait(() => find(".detail pre"));
  assert.equal(find(".detail pre").textContent, "[]");
  click('input[value="start.json"]');
  await wait(() => find("#summary").textContent.includes("2 / 2"));
  width.matches = true;
  width.dispatchEvent(new window.Event("change"));
  await wait(() => find(".compact-records .row"));
  click('[data-variant="line"] [role="tab"]:last-child');
  await wait(() => find("#urlFilter")?.value === "other");
  assert.equal(find('input[value="start.json"]').checked, true);
  input("#urlFilter", "missing");
  click("#clearPresets");
  width.matches = false;
  width.dispatchEvent(new window.Event("change"));
  await wait(() => find(".viewer-data .record-empty"));
  assert.equal(find("#urlFilter").value, "missing");
  assert.equal(find("#summary").textContent.includes("0 / 2"), true);
});

test("quirk AF seals skills and applies the selected mallet outcome with undo", async t => {
  const { find, click, wait, input } = mount(t, (url, body) =>
    url === "/api/catalog/jobs" ? { jobs: [] } : calculations.get(url)(body));
  const { setup } = windExample("?example=rhomphaia-off");
  delete setup.example;
  const { quirks } = await import("../../../apps/web/calculator/artifactOptions.ts");
  for (const [i, key] of ["mallet", "fang", "crest"].entries()) {
    const preset = quirks.find(q => q.key === key);
    setup.request.deckConfig.characters[i].artifact = { skills: preset.effects.map((name, index) =>
      ({ slot: index + 1, name, skillId: "0", effectValue: preset.name })) };
  }
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify(setup));
  await import("../../../dist/calculator-ui/battle.js?quirk");
  await wait(() => find("#af-test-malletOutcome") && find("[data-wind-ability='222311']"));
  assert.equal(find("#af-test-malletOutcome").options.length, 11);
  assert.ok(find("#af-test-crestPlain"));
  assert.ok(find(".party-member:nth-child(3) .ability-button").disabled);
  input("#af-test-malletOutcome", "5");
  click("[data-wind-ability='222311']");
  await wait(() => find(".timeline-surface").textContent.includes("石化"));
  assert.ok(find("[data-wind-ability='222331']").disabled);
  click("#undo-action");
  await wait(() => !find("[data-wind-ability='222331']").disabled);
});
