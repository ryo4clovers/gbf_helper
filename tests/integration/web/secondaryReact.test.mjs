import { calculations } from "../../../apps/server/routes/calculations.js";
import test from "node:test";
import assert from "node:assert/strict";
import { resolveObjectURL } from "node:buffer";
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
  const chip = (slot, status) => find('.party-member:nth-child(' + slot + ') .member-effects img[src="/images/bufficon/status_' + status + '.png"]');
  assert.match(chip(3, "1314").parentElement.textContent, /バリア 4,000/);
  assert.match(chip(4, "6107").parentElement.textContent, /胡蝶刃・屠龍・2回行動/);
  for (const [slot, id, icon] of [[3, "1314", "shield"], [4, "6107", "repeat-2"]]) {
    const image = chip(slot, id);
    image.dispatchEvent(new window.Event("error"));
    assert.ok(image.src.endsWith("_low.png"));
    image.dispatchEvent(new window.Event("error"));
    assert.equal(image.hidden, true);
    assert.ok(image.parentElement.querySelector(".lucide-" + icon));
  }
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

let jobBattleInstance = 0;
async function mountJobBattle(t, jobId, abilityIds = [], configure = () => {}) {
  const calls = [];
  const ui = mount(t, (url, body) => {
    if (url === "/api/catalog/jobs") return createSelectableJobCatalog();
    if (url === "/api/simulate-turn") calls.push(body);
    return calculations.get(url)(body);
  });
  const { setup } = windExample("?example=rhomphaia-off");
  delete setup.example;
  delete setup.request.modifiers;
  setup.request.deckConfig.weapons = [];
  setup.request.deckConfig.protagonist = { jobId, jobLevel: 20, abilityIds, elementCode: "4", attackOverride: 10000, hpOverride: 10000 };
  configure(setup);
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify(setup));
  await import("../../../dist/calculator-ui/battle.js?command-" + jobId + "-" + abilityIds.join("-") + "-" + ++jobBattleInstance);
  await ui.wait(() => ui.find(".party-member .ability-button"));
  return { ...ui, calls };
}

test("Triple Zero UI: first call, undo, then Monk charge reactivation", async t => {
  const {find,click,wait} = await mountJobBattle(t,"430301",[],setup=>{
    const deck = setup.request.deckConfig;
    deck.protagonist.elementCode="1";
    deck.weapons=[{weaponId:"1040612700",slot:1,position:"main",level:1,uncapLevel:0,skillLevel:1}];
    deck.summons=[{summonId:"2040425000",slot:1,position:"main",level:150,uncapLevel:4,nameHint:"トリプルゼロ"}];
  });
  const main = "#summon-actions button";
  const hero = () => find(".party-member").textContent;
  assert.equal(find(main).disabled,false);
  assert.match(hero(), /約束の羽12枚/);
  click(main);
  await wait(()=>hero().includes("奥義再発動1回"));
  assert.match(hero(), /終末の羽12枚/);
  assert.match(find(main).textContent,/初回召喚済み/);
  assert.equal(find(main).disabled,true);
  click("#undo-action");
  await wait(()=>!find(main).disabled);
  assert.doesNotMatch(hero(),/奥義再発動/);
  assert.match(hero(), /約束の羽12枚/);
  click(main);
  await wait(()=>hero().includes("奥義再発動1回"));
  click("#attack-ougi-on");
  await wait(()=>find("#turn-number").textContent==="2");
  assert.match(hero(),/武芸Lv2/);
  assert.doesNotMatch(hero(),/奥義再発動/);
  assert.equal(find(main).disabled,true);
});

for (const level of [49,50]) test(`Fighter UI: Weapon Burst IV at level ${level}`, async t => {
  const {find,click,wait,calls} = await mountJobBattle(t,"100501",[],setup=>{
    setup.request.deckConfig.protagonist.jobLevel = level;
  });
  const button = ".party-member .ability-button";
  const name = level === 50 ? "ウェポンバーストIV＋" : "ウェポンバーストIV";
  assert.equal(find(button).textContent.trim(),name);
  assert.equal(find(button).disabled,false);
  click(button);
  await wait(()=>calls.length && !find("#undo-action").disabled);
  assert.equal(calls[0].action.ability,"weapon-burst");
  assert.equal(find(button).disabled,true);
  assert.ok(find(".party-member").textContent.includes(name+"・攻撃＋50%"));
  assert.ok(find(".party-member").textContent.includes("闘心Lv "+Number(level===50)));
  click("#undo-action");
  await wait(()=>!find(button).disabled);
});

test("Doctor UI: Mad Vitality offers allies at 20% HP but not below the threshold", async t => {
  const {find,click,wait,calls}=await mountJobBattle(t,"200301",["200461"],setup=>{
    setup.characterMaxHp={1:1000,2:1000,3:1000};
    setup.characterInitialHp={1:199,2:200,3:201};
  });
  find(".party-member").querySelectorAll(".ability-button")[1].click();
  assert.deepEqual([...document.querySelectorAll("dialog[open] [data-target-slot]")].map(b=>b.dataset.targetSlot),["2","3"]);
  click('dialog[open] [data-target-slot="2"]');
  await wait(()=>calls.length && !find("#undo-action").disabled);
  assert.equal(calls.at(-1).action.characterSlot,2);
});

test("Glory UI: Glorious Vow offers only the protagonist and sword or katana allies", async t => {
  const {find,click,wait,calls}=await mountJobBattle(t,"230301",["202411"],setup=>{
    Object.assign(setup.request.deckConfig.protagonist,{elementCode:"1",masterLevel:30,perfectionProofLevel:6});
    setup.request.deckConfig.weapons=[{weaponId:"1040016100",slot:1,position:"main",level:1,uncapLevel:0,skillLevel:1}];
    setup.swordOrKatanaMembers=calculations.get("/api/calculate")(setup.request).swordOrKatanaMembers;
  });
  const buttons=()=>find(".party-member").querySelectorAll(".ability-button");
  buttons()[0].click();
  await wait(()=>!buttons()[1].disabled);
  buttons()[1].click();
  assert.deepEqual([...document.querySelectorAll("dialog[open] [data-target-slot]")].map(b=>b.dataset.targetSlot),["0","3"]);
  click('dialog[open] [data-target-slot="3"]');
  await wait(()=>calls.length===2 && !find("#undo-action").disabled);
  assert.equal(calls.at(-1).action.characterSlot,3);
});

test("Wrestler UI: five Heel effects, seal and False Finish are visible before any attack and after undo",async t=>{
  const {find,click,wait,calls}=await mountJobBattle(t,"160301",["202511"],setup=>{
    setup.request.deckConfig.protagonist.masterLevel=30;
    setup.request.deckConfig.protagonist.perfectionProofLevel=6;
  });
  const check=()=>{
    const member=find(".party-member:first-child");
    assert.equal(member.querySelectorAll('img[src$="status_7592.png"]').length,5);
    assert.match(member.textContent,/受けの美学/);
    assert.match(member.textContent,/アビリティ封印/);
    assert.ok(member.querySelector(".ability-button").disabled);
  };
  check();
  click("#attack-ougi-off");
  await wait(()=>calls.length && !find("#undo-action").disabled);
  check();
  click("#undo-action");
  await wait(()=>find("#undo-action").disabled);
  check();
});

test("Alchemist UI: cure shows both percentages, restores the observed HP and supports undo", async t => {
  const {find,click,wait}=await mountJobBattle(t,"200201",[],setup=>{
    Object.assign(setup,{protagonistMaxHp:5782,protagonistInitialHp:1732,
      characterMaxHp:{1:4450,2:4009,3:3795},characterInitialHp:{2:1014}});
  });
  const cure='[data-item="cure"]';
  assert.match(find(cure).textContent,/主人公60%・他の味方50%/);
  for(const [slot,before,after] of [[0,"1,732","5,201"],[2,"1,014","3,018"]]) {
    const hp=".party-member:nth-child("+(slot+1)+") .party-values";
    await wait(()=>!find(cure).disabled && find(hp).textContent.includes(before));
    click(cure);
    click('dialog[open] [data-target-slot="'+slot+'"]');
    await wait(()=>find(hp).textContent.includes(after));
    click("#undo-action");
    await wait(()=>find(hp).textContent.includes(before));
  }
});

test("Tactics UI prevents exchanging two reserves but permits either selection order with a front member", async t => {
  const {find,click,wait,calls}=await mountJobBattle(t,"170301",["6205"],setup=>{
    setup.request.deckConfig.characters.push(
      {characterId:"3040456000",nameHint:"イルザ",slot:4,position:"back",level:80,hpOverride:5000,attackOverride:12000},
      {characterId:"3040001000",nameHint:"アルタイル",slot:5,position:"back",level:80,hpOverride:5000,attackOverride:12000});
  });
  const tactics=()=>[...find(".party-member").querySelectorAll(".ability-button")].find(b=>b.textContent.includes("タクティクス"));
  await wait(()=>tactics()&&!tactics().disabled);
  const target=i=>"dialog[open] div button:nth-child("+i+")";
  tactics().click();
  await wait(()=>find(target(6)));
  assert.equal(find(target(5)).disabled,false);
  assert.equal(find(target(6)).disabled,false);
  click(target(5));
  await wait(()=>find(target(5)).disabled);
  assert.equal(find(target(1)).disabled,false);
  assert.equal(find(target(6)).disabled,true);
  click(target(2));
  await wait(()=>calls.length===1&&!find("#undo-action").disabled);
  assert.deepEqual(calls[0].action.exchange,[4,1]);
  click("#undo-action");
  await wait(()=>!tactics().disabled);
  tactics().click();
  await wait(()=>!find(target(1)).disabled);
  click(target(1));
  await wait(()=>find(target(1)).disabled);
  assert.equal(find(target(6)).disabled,false);
});

test("Tactics UI selects two different members, reorders displayed party, and undoes the exchange", async t => {
  const { find, click, wait, calls } = await mountJobBattle(t, "170301", ["6205"]);
  const tactics = () => [...find(".party-member").querySelectorAll(".ability-button")].find(b => b.textContent.includes("タクティクス"));
  const members = () => [...document.querySelectorAll("#party-list .party-member")].map(m => m.textContent);
  await wait(() => tactics() && !tactics().disabled);
  tactics().click();
  click("dialog[open] div button:nth-child(2)");
  await wait(() => find("dialog[open] div button:nth-child(2)").disabled);
  assert.equal(calls.length,0);
  click("dialog[open] div button:nth-child(3)");
  await wait(() => calls.length === 1 && !find("#undo-action").disabled);
  assert.deepEqual(calls[0].action.exchange,[1,2]);
  assert.match(members()[1],/グリームニル/);
  click("#undo-action");
  await wait(() => members()[1].includes("アニラ"));
});

test("Rupie UI spends a selected virtual amount and undo rolls it back", async t => {
  const { find, click, wait, calls } = await mountJobBattle(t, "140301", ["7500"]);
  const flip = () => [...find(".party-member").querySelectorAll(".ability-button")].find(b => b.textContent.includes("ルピフリップ"));
  await wait(() => flip() && !flip().disabled);
  flip().click();
  click("dialog[open] div button:nth-child(2)");
  await wait(() => calls.length === 1 && !find("#undo-action").disabled);
  assert.equal(calls[0].action.command,"3000");
  assert.match(document.body.textContent,/仮想3000ルピ/);
  click("#undo-action");
  await wait(() => !document.body.textContent.includes("仮想3000ルピ"));
});

test("Fated Chain UI shows current charge, gates manual activation and restores the prior gauge", async t => {
  const { find, click, input, wait, calls } = await mountJobBattle(t, "460301", ["202131"], setup => {
    Object.assign(setup.request.deckConfig.protagonist,{masterLevel:30,perfectionProofLevel:6});
  });
  const hail = () => [...find(".party-member").querySelectorAll(".ability-button")].find(b => b.textContent.includes("白雹"));
  await wait(() => hail() && !hail().disabled && find("#fated-chain"));
  assert.equal(find("#fated-chain").disabled,true);
  hail().click();
  await wait(() => calls.length===1 && !find("#undo-action").disabled);
  assert.match(find("#fated-chain").textContent,/30%/);
  click("#undo-action");
  await wait(() => !hail().disabled);
  assert.doesNotMatch(find("#fated-chain").textContent,/30%/);
  input("#reaction-omenGoal","hits");
  input("#reaction-omenType","stance");
  input("#reaction-omenRequirement","3");
  const head=()=>find(".party-member .ability-button");
  await wait(()=>!head().disabled);
  head().click();
  await wait(()=>calls.length===2 && !find("#undo-action").disabled);
  assert.equal(calls[1].reactionSettings.omenGoal,"hits");
  assert.equal(calls[1].reactionSettings.omenType,"stance");
  assert.match(find(".party-member .member-effects").textContent,/予兆解除まで 1hit/);
  click("#undo-action");
  await wait(()=>!head().disabled);
  assert.doesNotMatch(find(".party-member .member-effects")?.textContent ?? "",/予兆解除まで/);
  for (const [goal, requirement, text] of [
    ["abilities", 12, "アビリティ7回"], ["chargeAttacks", 5, "奥義3回"], ["tripleAttacks", 18, "TA12回"],
  ]) {
    input("#reaction-omenGoal", goal);
    input("#reaction-omenRequirement", String(requirement));
    await wait(() => !head().disabled);
    head().click();
    await wait(() => calls.at(-1).reactionSettings.omenGoal === goal && !find("#undo-action").disabled);
    assert.ok(find(".party-member .member-effects").textContent.includes("予兆解除まで " + text));
    click("#undo-action");
    await wait(() => !head().disabled);
  }
});

test("Regiment Wall follows the omen setting and undo restores its availability", async t => {
  const { find, input, wait, calls, click } = await mountJobBattle(t, "470301", ["203471"]);
  const wall = () => [...find(".party-member").querySelectorAll(".ability-button")].find(b => b.textContent.includes("レジメント"));
  await wait(() => wall() && find("#reaction-omenRequirement"));
  assert.equal(wall().disabled, true);
  input("#reaction-omenRequirement", "16");
  await wait(() => !wall().disabled);
  wall().click();
  await wait(() => calls.length === 1 && wall().disabled && !find("#undo-action").disabled);
  assert.equal(calls[0].reactionSettings.omenRequirement, 16);
  assert.equal(calls[0].action.abilityId, "203471");
  click("#undo-action");
  await wait(() => !wall().disabled);
  input("#reaction-omenRequirement", "");
  await wait(() => wall().disabled);
});

test("Secret Gear UI keeps the tool picker when target selection is canceled and sends one target", async t => {
  const {find,click,calls,wait}=await mountJobBattle(t,"260301",[],setup=>{
    setup.request.deckConfig.weapons=[{slot:1,position:"main",weaponId:"1040111900",level:200,uncapLevel:5,skillLevel:1}];
  });
  click(".party-member .ability-button");
  assert.match(find("dialog[open] .gear-medicine").textContent,/残り11回/);
  assert.match(find("dialog[open]").textContent,/0\/8種類/);
  click("dialog[open] .gear-medicine");
  click("dialog[open] dialog[open] > button");
  assert.equal(calls.length,0);
  click("dialog[open] .gear-medicine");
  click('dialog[open] dialog[open] [data-target-slot="2"]');
  await wait(()=>calls.length===1 && find(".party-member .ability-button").disabled);
  assert.equal(calls[0].action.command,"medicine");
  assert.equal(calls[0].action.characterSlot,2);
  assert.equal(find("dialog[open]"),null);
  click("#undo-action");
  await wait(()=>!find(".party-member .ability-button").disabled);
  click(".party-member .ability-button");
  assert.match(find("dialog[open]").textContent,/0\/8種類/);
  const tools = [...find("dialog[open] > div").children].filter(el=>el.matches("button"));
  assert.equal(tools.length,46);
  tools.find(b=>b.textContent.includes("イルジオーネ・スパーダ")).click();
  await wait(()=>calls.length===2 && !find("#fated-chain").disabled);
  assert.equal(calls[1].action.command,"spada");
  click("#fated-chain");
  await wait(()=>calls.length===3 && find("#fated-chain").disabled);
  assert.equal(calls[2].action.kind,"fated-chain");
});

test("Onmyoji can spend seven seals on opening, see the remainder and undo", async t => {
  const { find, wait, click, calls } = await mountJobBattle(t, "150401", ["203443"]);
  const first = ".party-member .ability-button";
  const seal = () => [...document.querySelectorAll(".party-member .ability-button")].find(b => b.textContent.includes("呪々相乗"));
  assert.equal(seal().disabled, false);
  seal().click();
  await wait(() => find(first).textContent.includes("霊符3/5枚"));
  assert.equal(calls[0].action.abilityId,"203443");
  assert.equal(find(first).disabled,true);
  click("#undo-action");
  await wait(() => !find(first).disabled);
  assert.equal(seal().disabled,false);
});

test("Ninjutsu selection can be canceled, ordered pairs reach the calculation and undo removes cooldown", async t => {
  const { find, click, wait, calls } = await mountJobBattle(t, "210201");
  const first = ".party-member .ability-button";
  assert.match(find(first).textContent, /忍術/);
  click(first);
  click("dialog[open] > button");
  assert.equal(calls.length, 0);
  click(first);
  const dark = [...find("dialog[open]").querySelectorAll("div button")].find(b => b.textContent.includes("呪縛"));
  assert.match(dark.textContent, /←→/);
  dark.click();
  await wait(() => find(first).textContent.includes("あと6T"));
  assert.equal(calls[0].action.command, "←→");
  assert.match(document.body.textContent, /呪縛/);
  click("#undo-action");
  await wait(() => !find(first).disabled);
  assert.equal(find("dialog[open]"), null);
});

test("Lancer UI shows opening Lv5, consumes both effects on Infinite and restores them on undo",async t=>{
  const {find,click,wait,calls}=await mountJobBattle(t,"190501",["204081"],setup=>{
    setup.initialLancerLevel=5;
    setup.request.deckConfig.protagonist.jobLevel=50;
    setup.request.deckConfig.weapons=Array.from({length:5},(_,i)=>({
      weaponId:"1040315100",level:250,uncapLevel:5,skillLevel:1,slot:i+1,position:i?"grid":"main",
    }));
  });
  const statuses=()=>find(".party-member .member-effects").textContent;
  const infinite=()=>[...find(".party-member").querySelectorAll(".ability-button")].find(b=>b.textContent.includes("インフィニット"));
  await wait(()=>infinite()&&!infinite().disabled);
  assert.match(statuses(),/神伝の槍手Lv5/);
  assert.match(statuses(),/次の対象アビリティ/);
  infinite().click();
  await wait(()=>calls.length===1&&!find("#undo-action").disabled);
  assert.doesNotMatch(statuses(),/次の対象アビリティ/);
  assert.match(statuses(),/無限の蒼槍/);
  assert.match(statuses(),/無限の蒼斧/);
  click("#undo-action");
  await wait(()=>!infinite().disabled);
  assert.match(statuses(),/次の対象アビリティ/);
  assert.doesNotMatch(statuses(),/無限の蒼/);
});

test("Ranger UI shows three observed limit skills, standby, Sentinel hits and undo", async t => {
  const {find,wait,calls,click}=await mountJobBattle(t,"170501",["204601","204611","204621"],setup=>{
    setup.request.deckConfig.protagonist.jobLevel=50;
  });
  const buttons=()=>[...find(".party-member").querySelectorAll(".ability-button")];
  await wait(()=>buttons()[3]?.textContent.includes("フォーカス"));
  assert.ok(buttons()[3].disabled);
  assert.match(buttons()[3].textContent,/30T/);
  buttons()[0].click();
  await wait(()=>calls.length===1 && !find("#undo-action").disabled);
  assert.match(find("body").textContent,/蒼箭傷/);
  assert.match(find("body").textContent,/センチネル/);
  buttons()[2].click();
  await wait(()=>calls.length===2 && buttons()[2].disabled && !find("#undo-action").disabled);
  assert.match(buttons()[3].textContent,/30T/);
  buttons()[1].click();
  await wait(()=>calls.length===3 && buttons()[1].disabled && !find("#undo-action").disabled);
  assert.match(buttons()[3].textContent,/30T/);
  const anila = find(".party-member:nth-of-type(2) .ability-button");
  anila.click();
  await wait(()=>calls.length===4 && !find("#undo-action").disabled);
  assert.equal(calls[1].action.abilityId,"204611");
  assert.match(buttons()[3].textContent,/29T/);
  click("#undo-action");
  await wait(()=>!find(".party-member:nth-of-type(2) .ability-button").disabled);
  assert.match(buttons()[3].textContent,/30T/);
});

test("Manatura UI: Octavia shows each remaining buff after discharge, save, expiry and restore",async t=>{
  const {find,click,input,wait}=await mountJobBattle(t,"130401",[],setup=>{
    setup.request.deckConfig.protagonist.elementCode="2";
    setup.request.deckConfig.weapons=[{weaponId:"1040400900",slot:1,position:"main",level:100,uncapLevel:3,skillLevel:10}];
  });
  const effects=()=>find(".party-member .member-effects")?.textContent??"";
  input("#reaction-manatura","octavia");
  await wait(()=>find("#reaction-manatura").value==="octavia");
  click(".party-member .ability-button");
  await wait(()=>effects().includes("予備電源"));
  const attack=async turn=>{
    click("#attack-ougi-off");
    await wait(()=>find("#turn-number").textContent===String(turn+1));
  };
  for(let turn=1;turn<=3;turn++)await attack(turn);
  assert.match(effects(),/蓄電3/);
  assert.doesNotMatch(effects(),/オクタヴィア・確定/);
  await attack(4);
  assert.match(effects(),/オクタヴィア・確定クリティカル倍率50% あと1T/);
  assert.match(effects(),/オクタヴィア・ダメージ上限UP30% あと1T/);
  assert.match(effects(),/オクタヴィア・通常攻撃の与ダメージUP30% あと1T/);
  assert.doesNotMatch(find(".party-member:nth-child(2)").textContent,/オクタヴィア・/);
  click("#save-battle");
  await wait(()=>!find("#restore-battle").disabled);
  await attack(5);
  assert.doesNotMatch(effects(),/オクタヴィア・/);
  click("#restore-battle");
  await wait(()=>effects().includes("オクタヴィア・確定クリティカル倍率50% あと1T"));
});

test("Manatura UI selects one familiar, locks after the first cast and unlocks on undo", async t => {
  const { find, click, input, wait, calls } = await mountJobBattle(t, "130401");
  const select = "#reaction-manatura";
  assert.equal(find(select).options.length, 19);
  input(select, "ouroboros");
  await wait(() => find(select).value === "ouroboros");
  click(".party-member .ability-button");
  await wait(() => find(select).disabled && calls.length === 1 && !find("#undo-action").disabled);
  assert.equal(calls[0].reactionSettings.manatura, "ouroboros");
  click("#undo-action");
  await wait(() => !find(select).disabled);
  assert.equal(find(select).value, "ouroboros");
});

test("V2 Guard UI saves selected members, keeps them through a cast and resets on attack", async t => {
  const { find, click, input, wait, calls } = await mountJobBattle(t,"470301");
  input("#reaction-guard-0","yes");
  input("#reaction-guard-2","yes");
  click("#save-battle");
  await wait(()=>!find("#restore-battle").disabled);
  input("#reaction-guard-0","");
  click("#restore-battle");
  await wait(()=>find("#reaction-guard-0").value==="yes");
  click(".party-member .ability-button");
  await wait(()=>calls.length===1&&!find("#attack-ougi-off").disabled);
  assert.equal(find("#reaction-guard-2").value,"yes");
  assert.equal(find("#reaction-guard-0").disabled,true);
  assert.equal(find("#reaction-guard-0").value,"");
  click("#attack-ougi-off");
  await wait(()=>document.body.textContent.includes("ガード・攻撃行動なし"));
  assert.deepEqual(calls.at(-1).reactionSettings.guardSlots,[2]);
  assert.equal(find("#reaction-guard-0").value,"");
  assert.equal(find("#reaction-guard-2").value,"");
});

test("Bounty UI: King settings persist and affect the first Parfait attempt",async t=>{
  const {find,click,input,wait,calls}=await mountJobBattle(t,"140401",["202741"],setup=>{
    setup.request.deckConfig.protagonist.elementCode="1";
    setup.request.deckConfig.weapons=["1040120300","1040500200"].map((weaponId,i)=>({
      weaponId,slot:i+1,position:i?"grid":"main",level:1,skillLevel:1,uncapLevel:0
    }));
  });
  const values = {bountyResistance:50,kingBountyBonus:16,parfaitBonus:30,parfaitBase:50,aperitifBase:100,diademBase:150};
  assert.equal(find("#reaction-gambleBase"),null);
  for (const [key,value] of Object.entries(values)) input("#reaction-"+key,String(value));
  click("#save-battle");
  await wait(()=>!find("#restore-battle").disabled);
  for (const key of Object.keys(values)) input("#reaction-"+key,"0");
  click("#restore-battle");
  await wait(()=>find("#reaction-parfaitBonus").value==="30");
  find(".party-member").querySelectorAll(".ability-button")[1].click();
  await wait(()=>document.body.textContent.includes("60%"));
  await wait(()=>calls.length && !find("#undo-action").disabled);
  for (const [key,value] of Object.entries(values)) assert.equal(calls.at(-1).reactionSettings[key],value);
  assert.match(document.body.textContent,/トレハン2回.*60%(成功|失敗)/);
});


test("Bounty UI: dedicated resistance affects all three rolls and survives restore",async t=>{
  const {find,click,input,wait,calls}=await mountJobBattle(t,"140201");
  input("#reaction-bountyResistance","100");
  click("#save-battle");
  await wait(()=>!find("#restore-battle").disabled);
  input("#reaction-bountyResistance","0");
  click("#restore-battle");
  await wait(()=>find("#reaction-bountyResistance").value==="100");
  find(".party-member").querySelectorAll(".ability-button")[1].click();
  await wait(()=>document.body.textContent.includes("0%失敗、0%失敗、0%失敗"));
  assert.equal(calls.at(-1).reactionSettings.bountyResistance,100);
});

test("Revive UI restores a defeated substitute target from a save, revives in back and undoes it",async t=>{
  const {find,click,input,wait,calls}=await mountJobBattle(t,"120301",["3030"],setup=>{
    setup.request.deckConfig.characters.push({characterId:"3040456000", nameHint:"イルザ", slot:4, position:"back",
      level:80, hpOverride:5000, attackOverride:12000});
    setup.characterMaxHp[4]=5000;
    setup.characterInitialHp={1:100};
  });
  const revive=()=>[...find(".party-member").querySelectorAll(".ability-button")].find(b=>b.textContent.includes("リヴァイヴ"));
  await wait(()=>revive()?.disabled);
  input("#reaction-passive","yes");
  input("#af-test-turnDamage","200");
  click("#attack-ougi-off");
  await wait(()=>revive()&&!revive().disabled);
  click("#save-battle");
  await wait(()=>!find("#restore-battle").disabled);
  click("#undo-action");
  await wait(()=>revive().disabled);
  click("#restore-battle");
  await wait(()=>!revive().disabled);
  revive().click();
  const target='dialog[open] [data-target-slot="1"]';
  assert.match(find(target).textContent,/アニラ/);
  assert.equal(document.querySelectorAll("dialog[open] [data-target-slot]").length,1);
  click(target);
  await wait(()=>find(".timeline-surface").textContent.includes("リヴァイヴ・復活"));
  assert.equal(calls.at(-1).revivableReserve,1);
  assert.match(find("#party-list").textContent,/イルザ/);
  assert.match(document.body.textContent,/アニラ（サブ）/);
  click("#undo-action");
  await wait(()=>!revive().disabled);
  revive().click();
  assert.match(find(target).textContent,/アニラ/);
});

test("High Voltage UI: Concludere shows elemental attack and the two timed effects separately",async t=>{
  const {find,click,wait}=await mountJobBattle(t,"180301",[],setup=>{
    setup.request.deckConfig.protagonist.masterLevel=30;
  });
  const effects = () => find(".party-member .member-effects");
  click(".party-member .ability-button");
  await wait(()=>effects()?.textContent.includes("ハイボルテージ"));
  for (const id of [1001,1019,1070])
    assert.ok(effects().querySelector('img[src="/images/bufficon/status_'+id+'.png"]'),String(id));
  assert.match(effects().textContent,/ハイボルテージ・攻撃UP.*あと3T/);
  assert.match(effects().textContent,/ハイボルテージ・防御UP.*あと3T/);
  click("#undo-action");
  await wait(()=>!effects()?.textContent.includes("ハイボルテージ"));
});


for (const job of ["300201","300301"]) test(`Another Blade UI: missing companion metadata for ${job}`,async t=>{
  const {find,calls}=await mountJobBattle(t,job,[],setup=>{
    delete setup.hasCompanion;
    setup.request.deckConfig.protagonist.elementCode="1";
    setup.request.deckConfig.weapons=["1040016100",...(job==="300301"?["1040908800"]:[])].map((weaponId,i)=>({
      weaponId,slot:i+1,position:i?"grid":"main",level:1,skillLevel:1,uncapLevel:0
    }));
  });
  const button=find(".party-member .ability-button");
  assert.equal(button.disabled,true);
  assert.match(button.textContent,job==="300301"?/編成画面から開き直し/:/第2枠に同属性/);
  button.click();
  assert.equal(calls.length,0);
});

test("Mail Break UI restores trigger chance and shows the cumulative defense debuff",async t=>{
  const {find,click,input,wait,calls}=await mountJobBattle(t,"300301",[],setup=>{
    setup.request.deckConfig.protagonist.elementCode="1";
    setup.request.deckConfig.weapons=["1040016100","1040908800"].map((weaponId,i)=>({
      weaponId,slot:i+1,position:i?"grid":"main",level:1,skillLevel:1,uncapLevel:0
    }));
  });
  click("[data-simulation-mode=upside]");
  input("#reaction-mailBreak","100");
  click("#save-battle");
  await wait(()=>!find("#restore-battle").disabled);
  input("#reaction-mailBreak","0");
  click("#restore-battle");
  await wait(()=>find("#reaction-mailBreak").value==="100");
  click("#attack-ougi-off");
  await wait(()=>document.body.textContent.includes("メイルブレイク・防御"));
  assert.equal(calls.at(-1).reactionSettings.mailBreakChance,100);
});

test("Dancer UI: both stack rates survive restore and show the matching buffs on a dodge",async t=>{
  const {find,click,input,wait,calls}=await mountJobBattle(t,"280201",[],setup=>{
    Object.assign(setup.request.enemy,{name:"ユーズド・木人",attack:1000});
  });
  input("#reaction-target","0");
  input("#reaction-dancerDA","9");
  input("#reaction-dancerDodge","7");
  click("#save-battle");
  await wait(()=>!find("#restore-battle").disabled);
  input("#reaction-dancerDA","0");
  input("#reaction-dancerDodge","0");
  click("#restore-battle");
  await wait(()=>find("#reaction-dancerDA").value==="9"&&find("#reaction-dancerDodge").value==="7");
  find(".party-member .ability-button").click();
  await wait(()=>calls.length>0 && !find("#attack-ougi-off").disabled);
  click("#attack-ougi-off");
  await wait(()=>document.body.textContent.includes("静謐の舞")&&document.body.textContent.includes("情熱の舞・回避成功"));
  assert.equal(calls.at(-1).reactionSettings.dancerDA,9);
  assert.equal(calls.at(-1).reactionSettings.dancerDodge,7);
});

test("Rare job UI: Berserker passes its rate and displays counter damage",async t=>{
  const {find,click,input,wait,calls}=await mountJobBattle(t,"100301",[],setup=>{
    Object.assign(setup.request.enemy,{name:"ユーズド・木人",attack:1000});
  });
  input("#reaction-target","0");
  input("#reaction-dodge-0","0");
  assert.equal(find("#reaction-jobReaction").placeholder,"暫定3%（0で無効）");
  input("#reaction-jobReaction","100");
  click("#attack-ougi-off");
  await wait(()=>document.body.textContent.includes("逆襲・回避カウンター"));
  assert.equal(calls[0].reactionSettings.jobReactionChance,100);
  assert.ok(!find("#reaction-greatShield"));
});


test("Shield Commander UI: shield count comes from formation and rate is sent for Guard",async t=>{
  const {find,click,input,wait,calls}=await mountJobBattle(t,"470301",[],setup=>{
    Object.assign(setup.request.deckConfig.protagonist,{masterLevel:20,shieldCount:16});
    Object.assign(setup.request.enemy,{name:"ユーズド・木人",attack:1000});
  });
  assert.match(find("#reaction-resistancePerShield").parentElement.textContent,/所持盾16個/);
  input("#reaction-resistancePerShield","2.5");
  input("#debuff-incomingChance","100");
  input("#reaction-guard-0","yes");
  input("#reaction-target","0");
  click("#attack-ougi-off");
  await wait(()=>calls.length>0);
  assert.equal(calls[0].reactionSettings.resistancePerShield,2.5);
  assert.deepEqual(calls[0].reactionSettings.guardSlots,[0]);
  assert.ok(!find("#debuff-sabotage"));
});

test("Training debuffs UI: select ability seal, disable skills, restore status and change the next hit",async t=>{
  const {find,click,input,wait,calls}=await mountJobBattle(t,"100301",[],setup=>{
    Object.assign(setup.request.enemy,{name:"ユーズド・木人",attack:1000});
  });
  const skill=()=>find(".party-member:first-child .ability-button");
  const field="#debuff-incomingKind";
  assert.equal(find(field).value,"");
  assert.equal(skill().disabled,false);
  input("#reaction-target","0");
  input("#reaction-dodge-0","0");
  input("#reaction-jobReaction","0");
  input(field,"abilitySeal");
  input("#debuff-incomingChance","100");
  click("#attack-ougi-off");
  await wait(()=>calls.length===1&&skill().disabled&&!find("#undo-action").disabled);
  assert.equal(calls[0].debuffSettings.incomingKind,"abilitySeal");
  assert.match(find(".party-member:first-child").textContent,/アビリティ封印/);
  click("#save-battle");
  await wait(()=>!find("#restore-battle").disabled);
  click("#undo-action");
  await wait(()=>!skill().disabled);
  input(field,"blind");
  click("#restore-battle");
  await wait(()=>find(field).value==="abilitySeal"&&skill().disabled);
  input(field,"blind");
  click("#attack-ougi-off");
  await wait(()=>calls.length===2&&!skill().disabled);
  assert.equal(calls[1].trainingDebuffs[0].status,"1111");
  assert.match(find(".party-member:first-child").textContent,/暗闇/);
});

test("Training UI: buff duration cut is available without artifacts and retained on restore",async t=>{
  const {find,click,input,wait,calls}=await mountJobBattle(t,"120301",["202391"],setup=>{
    Object.assign(setup.request.deckConfig.protagonist,{masterLevel:30,perfectionProofLevel:6});
  });
  const field="#af-test-dispel";
  assert.equal(find(field).value,"");
  input(field,"2");
  click("#attack-ougi-off");
  await wait(()=>calls.length===1&&!find("#attack-ougi-off").disabled);
  assert.equal(calls[0].artifactConditions.dispel,2);
  click("#save-battle");
  await wait(()=>!find("#restore-battle").disabled);
  input(field,"1");
  click("#restore-battle");
  await wait(()=>find(field).value==="2");
});

test("Boogeyman UI: passive hiding is visible even before gaining Infamy",async t=>{
  const {find}=await mountJobBattle(t,"170401");
  assert.match(find(".party-member:first-child").textContent,/潜伏・味方がいる間は単体攻撃の対象外/);
  assert.match(find(".party-member:first-child").textContent,/復讐の鎮魂歌・不死身1回/);
  assert.doesNotMatch(find(".party-member:nth-child(2)").textContent,/潜伏|復讐の鎮魂歌/);
});

test("Boogeyman UI: solo Requiem disappears on a lethal hit and returns on undo", async t => {
  const {find, click, input, wait} = await mountJobBattle(t, "170401", [], setup => {
    setup.request.deckConfig.characters = [];
    Object.assign(setup.request.enemy, { name: "ユーズド・木人", attack: 500000 });
  });
  const effects = () => find(".party-member .member-effects")?.textContent ?? "";
  assert.match(effects(), /復讐の鎮魂歌・不死身1回/);
  assert.doesNotMatch(effects(), /潜伏/);
  input("#reaction-dodge-0", "0");
  click("#attack-ougi-off");
  await wait(() => document.body.textContent.includes("復讐の鎮魂歌・不死身を消費"));
  assert.doesNotMatch(effects(), /不死身1回/);
  click("#undo-action");
  await wait(() => effects().includes("復讐の鎮魂歌・不死身1回"));
});

test("Lumberjack UI: Woodcutter chance is optional, accepts zero, and restores on reload",async t=>{
  const {find,click,input,wait,calls}=await mountJobBattle(t,"410301");
  const field="#reaction-songChance";
  assert.equal(find(field).value,"");
  input(field,"0");
  click(".party-member:first-child .ability-button");
  await wait(()=>calls.length===1&&!find("#undo-action").disabled);
  assert.equal(calls[0].reactionSettings.songChance,0);
  input(field,"25");
  click("#attack-ougi-off");
  await wait(()=>calls.length===2&&!find("#attack-ougi-off").disabled);
  assert.equal(calls[1].reactionSettings.songChance,25);
  click("#save-battle");
  await wait(()=>!find("#restore-battle").disabled);
  input(field,"100");
  click("#restore-battle");
  await wait(()=>find(field).value==="25");
});

test("Sabotage UI: Dark Fencer can specify the job bonus separately from additional accuracy",async t=>{
  const {click,input,wait,calls}=await mountJobBattle(t,"150201");
  input("#debuff-sabotage","5");
  input("#debuff-bonus","3");
  click("#attack-ougi-off");
  await wait(()=>calls.length>0);
  assert.equal(calls[0].debuffSettings.sabotage,5);
  assert.equal(calls[0].debuffSettings.bonus,3);
});


test("Great Shield UI: a Knight can override the default and see its cut on an enemy hit",async t=>{
  const {find,click,input,wait,calls}=await mountJobBattle(t,"110001",[],setup=>{
    Object.assign(setup.request.enemy,{name:"ユーズド・木人",attack:1000});
  });
  input("#reaction-target","0");
  input("#reaction-dodge-0","0");
  assert.equal(find("#reaction-greatShield").placeholder,"15（暫定）");
  input("#reaction-greatShield","100");
  click("#attack-ougi-off");
  await wait(()=>document.body.textContent.includes("大盾50%カット"));
  assert.equal(calls[0].reactionSettings.greatShieldChance,100);
  assert.ok(!find("#reaction-undauntable"));
});

test("Enemy multiattack UI sends the base rates, shows three hits and restores saved settings", async t => {
  const { find, click, input, wait, calls } = await mountJobBattle(t,"150301",["1520"],setup=>{
    Object.assign(setup.request.enemy,{name:"ユーズド・木人",attack:1000});
  });
  input("#reaction-enemyDA","12");
  input("#reaction-enemyTA","100");
  click("#attack-ougi-off");
  await wait(()=>document.body.textContent.includes("通常攻撃3回（DA12%・TA100%）"));
  assert.equal(calls[0].reactionSettings.enemyTA,100);
  click("#save-battle");
  await wait(()=>!find("#restore-battle").disabled);
  input("#reaction-enemyTA","0");
  click("#restore-battle");
  await wait(()=>find("#reaction-enemyTA").value==="100");
  assert.equal(find("#reaction-enemyDA").value,"12");
});

test("Mechanic chooses tank chips and Energy Maneuver, locks after activation, undo unlocks parts", async t => {
  const { find, click, input, wait, calls } = await mountJobBattle(t, "290201");
  const first = ".party-member .ability-button";
  input("#reaction-mechanic", "energy");
  input("#reaction-chip0", "tank");
  input("#reaction-chip1", "tank");
  await wait(() => find("#reaction-chip1").value === "tank");
  assert.equal(find('#reaction-chip2 option[value="tank"]').disabled,true);
  click(first);
  await wait(() => find(first).textContent.includes("あと8T"));
  assert.equal(calls[0].reactionSettings.energyManeuver, true);
  assert.equal(calls[0].reactionSettings.tankChips, 2);
  assert.equal(find("#reaction-mechanic").disabled, true);
  const arts = () => [...find(".party-member").querySelectorAll(".ability-button")][1];
  arts().click();
  await wait(() => calls.length === 2 && !find("#undo-action").disabled);
  await wait(() => document.body.textContent.includes("120%"));
  click("#undo-action");
  await wait(() => !arts().disabled);
  click("#undo-action");
  await wait(() => !find("#reaction-chip0").disabled);
  input("#reaction-mechanicUnit","quick");
  await wait(() => !!find('#reaction-mechanic option[value="weak"]'));
  input("#reaction-mechanic","weak");
  input("#reaction-chip2","agility");
  await wait(() => arts().textContent.includes("ウィーク"));
  input("#reaction-mechanicUnit","shield");
  await wait(() => arts().textContent.includes("オーラ"));
  assert.equal(find("#reaction-chip2").value,"none");
  assert.equal(find("#reaction-chip0").value,"tank");
});

test("Sumo full auto UI: switches into independent bout slots without casting salt, restores on undo",async t=>{
  const {find,click,wait,input,calls}=await mountJobBattle(t,"160401",["203541"],setup=>{
    setup.request.deckConfig.protagonist.jobLevel=50;
    setup.request.deckConfig.weapons=[{weaponId:"1040612700",level:100,uncapLevel:3,slot:1,position:"main",skillLevel:1}];
  });
  click(".auto-options summary");
  const fourth='[data-auto-key="job/bout-4"]';
  assert.ok(find('[data-auto-key="job/bout-2"]').disabled);
  click(fourth);
  input("#auto-turns","7");
  click("#auto-charge");
  await wait(()=>!find(fourth).checked&&!find("#auto-charge").checked);
  click("#run-full-auto");
  await wait(()=>find("#turn-number").textContent==="8"&&find("#run-full-auto"));
  const actions=calls.map(b=>b.action?.abilityId??"attack");
  assert.ok(actions.includes("203541"));
  assert.deepEqual(actions.slice(actions.indexOf("203541")),["203541","bout-3","bout-1","attack","attack"]);
  click("#undo-action");
  await wait(()=>find("#turn-number").textContent==="1");
  assert.equal(find(fourth).checked,false);
  click(fourth);
});

test("full auto honors per-slot settings, category order, linked skills and undo for the entire run", async t => {
  const calls = [];
  const { find, click, input, wait } = mount(t, (url, body) => {
    if (url === "/api/catalog/jobs") return createSelectableJobCatalog();
    if (url === "/api/simulate-turn") calls.push(body);
    return calculations.get(url)(body);
  });
  const { setup } = windExample("?example=rhomphaia-off");
  delete setup.example;
  setup.request.deckConfig.protagonist.abilityIds = ["15", "1600"];
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify(setup));
  await import("../../../dist/calculator-ui/battle.js?full-auto");
  await wait(() => find("#run-full-auto") && !find("#run-full-auto").disabled);
  click(".auto-options summary");
  assert.equal(find('[data-auto-key="3040288000/3"]').disabled, true);
  const first = '[data-auto-key="3040335000/1"]';
  click(first);
  input("#auto-turns", "2");
  click("#auto-charge");
  await wait(() => !find(first).checked && !find("#auto-charge").checked);
  click("#run-full-auto");
  await wait(() => find("#turn-number").textContent === "3" && find("#run-full-auto"));
  assert.deepEqual(calls.map(b => b.action?.abilityId ?? "attack"), [
    "class4-spartan:fixed:1", "15", "222331", "225961", "225971", "1600", "222311", "220161", "attack",
    "220161", "attack",
  ]);
  assert.ok(calls.every(b => !b.protagonistCharge.enabled));
  click("#undo-action");
  await wait(() => find("#turn-number").textContent === "1" && find("#undo-action").disabled);
  assert.equal(find(first).checked, false);
  assert.equal(find('[data-wind-ability="225941"]').disabled, false);
});

test("full auto stops on lethal skill damage before the attack and can undo it", async t => {
  const calls = [];
  const { find, input, click, wait } = mount(t, (url, body) => {
    if (url === "/api/catalog/jobs") return createSelectableJobCatalog();
    if (url === "/api/simulate-turn") calls.push(body.action?.abilityId);
    return calculations.get(url)(body);
  });
  const { setup } = windExample("?example=rhomphaia-off");
  delete setup.example;
  setup.enemyMaxHp = setup.request.enemy.maxHp = 1;
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify(setup));
  await import("../../../dist/calculator-ui/battle.js?lethal-auto");
  await wait(() => find("#run-full-auto") && !find("#run-full-auto").disabled);
  input("#auto-turns", "0");
  await wait(() => find("#run-full-auto").disabled);
  input("#auto-turns", "3");
  await wait(() => !find("#run-full-auto").disabled);
  click("#run-full-auto");
  await wait(() => find(".auto-controls").textContent.includes("敵を撃破"));
  assert.deepEqual(calls, ["class4-spartan:fixed:1", "222331", "225941", "225971", "222311"]);
  click("#undo-action");
  await wait(() => !find("#run-full-auto").disabled);
});

test("stopping full auto waits for the current cast and never issues a second action", async t => {
  let resume;
  const pending = new Promise(resolve => { resume = resolve; });
  const calls = [];
  const { find, click, wait } = mount(t, async (url, body) => {
    if (url === "/api/catalog/jobs") return createSelectableJobCatalog();
    if (url === "/api/simulate-turn") {
      calls.push(body.action);
      await pending;
    }
    return calculations.get(url)(body);
  });
  window.history.replaceState(null, "", "/battle.html?example=rhomphaia-on");
  await import("../../../dist/calculator-ui/battle.js?stop-full-auto");
  await wait(() => find("#run-full-auto") && !find("#run-full-auto").disabled);
  click("#run-full-auto");
  await wait(() => find("#stop-full-auto") && calls.length);
  assert.equal(find("#example-step").disabled, true);
  click("#stop-full-auto");
  resume();
  await wait(() => find("#run-full-auto") && !find("#undo-action").disabled);
  assert.equal(calls.length, 1);
  assert.equal(find("#turn-number").textContent, "1");
  assert.match(find(".auto-controls").textContent, /フルオートを停止/);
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

test("Warrior's four observed buttons share manual and full-auto cooldowns and restore saved charge", async t => {
  const casts = [];
  const { find, click, wait } = mount(t, (url, body) => {
    if (url === "/api/catalog/jobs") return createSelectableJobCatalog();
    if (body.action) casts.push(body.action.abilityId);
    return calculations.get(url)(body);
  });
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify({
    schemaVersion: 1, enemyMaxHp: 1e9, initialHpResolved: true, protagonistMaxHp: 10000,
    request: { schemaVersion: 1, deckConfig: {
      schemaVersion: 1, format: "gbf-helper-calculator-deck",
      protagonist: { jobId: "100101", jobLevel: 20, abilityIds: ["15"], elementCode: "4",
        attackOverride: 10000, hpOverride: 1000 },
      weapons: [], characters: [], summons: [],
    }, enemy: { name: "オールド・木人", elementCode: "3", defense: 10, maxHp: 1e9 } },
  }));
  await import("../../../dist/calculator-ui/battle.js?warrior-abilities");
  await wait(() => find(".ability-button") && !find(".ability-button").disabled);
  const buttons = () => [...document.querySelectorAll(".ability-button")];
  assert.deepEqual(buttons().map(b => b.textContent), ["ウェポンバースト", "レイジII", "アーマーブレイク", "レイジIII"]);
  assert.match(find(".auto-panel").textContent, /メイン武器の奥義は未対応/);
  assert.equal(document.querySelectorAll(".auto-members [role=switch]:enabled").length, 4);
  click(".ability-button");
  await wait(() => find(".charge-row").textContent.includes("100%") && find(".ability-button").disabled);
  assert.match(find(".ability-button").textContent, /あと5T/);
  click("#save-battle");
  await wait(() => !find("#restore-battle").disabled);
  click("#undo-action");
  await wait(() => !find(".ability-button").disabled);
  assert.doesNotMatch(find(".charge-row").textContent, /100%/);
  click("#restore-battle");
  await wait(() => find(".charge-row").textContent.includes("100%"));
  click("#auto-charge");
  await wait(() => !find(".auto-panel").textContent.includes("メイン武器の奥義は未対応"));
  click("#run-full-auto");
  await wait(() => find("#turn-number").textContent === "2" && find("#run-full-auto"));
  assert.deepEqual(casts, ["class2-warrior:fixed:1", "class2-warrior:fixed:2", "15", "class2-warrior:fixed:3"]);
  assert.ok(buttons().every(b => b.disabled && b.textContent.includes("あと4T")));
  assert.match(document.body.textContent, /攻撃UP（片面）30% あと2T/);
});

test("Sage can cast Heal All III+ and Medic manually, and only Drive Burst III is configurable for auto", async t => {
  const { find, click, wait } = mount(t, (url, body) =>
    url === "/api/catalog/jobs" ? createSelectableJobCatalog() : calculations.get(url)(body));
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify({
    schemaVersion: 1, enemyMaxHp: 1e9, initialHpResolved: true, protagonistMaxHp: 11251, protagonistInitialHp: 4439,
    request: { schemaVersion: 1, deckConfig: {
      schemaVersion: 1, format: "gbf-helper-calculator-deck",
      protagonist: { jobId: "120301", jobLevel: 20, masterLevel: 30, perfectionProofLevel: 6, elementCode: "1",
        abilityIds: ["2043", "3120"], completedJobIds: ["120001", "120101", "120201", "120301", "180301", "200201", "120401"],
        memorialItems: { includeExtinctionCrestInLocalResults: true, items: { "9009": { enabled: true, level: 18 } } },
        attackOverride: 10000, hpOverride: 1000 },
      weapons: [], characters: [], summons: [],
    }, enemy: { name: "ユーズド・木人", elementCode: "1", defense: 10, maxHp: 1e9 } },
  }));
  await import("../../../dist/calculator-ui/battle.js?sage-healing");
  const ability = name => [...document.querySelectorAll(".ability-button")].find(b => b.textContent.includes(name));
  await wait(() => ability("ヒールオールIII＋") && !ability("ヒールオールIII＋").disabled);
  const hasStatus = id => !!find('.member-effects img[src="/images/bufficon/status_' + id + '.png"]');
  assert.ok(hasStatus("1273"));
  assert.equal(document.querySelectorAll(".auto-members [role=switch]:enabled").length, 1);
  assert.equal(ability("ドライブバーストIII").disabled, false);
  click(".ability-button");
  await wait(() => ability("ヒールオールIII＋").textContent.includes("あと5T"));
  assert.ok(hasStatus("1119"));
  assert.match(find(".party-member").textContent, /10,678/);
  click("#undo-action");
  await wait(() => !ability("ヒールオールIII＋").disabled);
  assert.equal(hasStatus("1119"), false);
  ability("メディク").click();
  await wait(() => ability("メディク").textContent.includes("あと7T"));
  assert.match(find(".party-member").textContent, /6,509/);
});

test("Berserker auto uses Burst III+ and consumes its buff on a supported weapon charge", async t => {
  const { find, click, wait } = mount(t, (url, body) =>
    url === "/api/catalog/jobs" ? createSelectableJobCatalog() : calculations.get(url)(body));
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify({
    schemaVersion: 1, enemyMaxHp: 1e9, initialHpResolved: true, protagonistMaxHp: 10000,
    request: { schemaVersion: 1, deckConfig: {
      schemaVersion: 1, format: "gbf-helper-calculator-deck",
      protagonist: { jobId: "100301", jobLevel: 20, masterLevel: 30, elementCode: "1", attackOverride: 10000, hpOverride: 1000 },
      weapons: [{ weaponId: "1040016100", slot: 1, position: "main", level: 150, uncapLevel: 4, skillLevel: 15,
        attackOverride: 2000, hpOverride: 200 }], characters: [], summons: [],
    }, enemy: { name: "オールド・木人", elementCode: "3", defense: 10, maxHp: 1e9 } },
  }));
  await import("../../../dist/calculator-ui/battle.js?berserker");
  await wait(() => find(".ability-button")?.textContent === "ウェポンバーストIII＋");
  assert.doesNotMatch(find(".auto-panel").textContent, /メイン武器の奥義は未対応/);
  click("#run-full-auto");
  await wait(() => find("#turn-number").textContent === "2" && find("#run-full-auto"));
  assert.match(document.body.textContent, /ウシュムガル奥義/);
  assert.doesNotMatch(find(".party-member").textContent, /奥義ダメージ20%UP/);
});

test("Quick Strike displays its provisional rate increase and both icons until turn four", async t => {
  const { find, click, wait } = mount(t, (url, body) =>
    url === "/api/catalog/jobs" ? createSelectableJobCatalog() : calculations.get(url)(body));
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify({
    schemaVersion: 1, enemyMaxHp: 1e9, initialHpResolved: true, protagonistMaxHp: 10000,
    request: { schemaVersion: 1, deckConfig: {
      schemaVersion: 1, format: "gbf-helper-calculator-deck",
      protagonist: { jobId: "150101", jobLevel: 20, elementCode: "4", attackOverride: 10000, hpOverride: 1000 },
      weapons: [], characters: [], summons: [],
    }, enemy: { name: "オールド・木人", elementCode: "4", defense: 10, maxHp: 1e9 } },
  }));
  await import("../../../dist/calculator-ui/battle.js?quick-strike");
  const quick = () => [...document.querySelectorAll(".ability-button")].find(b => b.textContent.includes("クイック"));
  const rates = () => ["double", "triple"].map(k => parseFloat(find("#" + k + "-attack-rate").textContent));
  const icons = () => ["1004", "1044"].map(id => !!find('.member-effects img[src="/images/bufficon/status_' + id + '.png"]'));
  await wait(() => quick() && rates().every(Number.isFinite));
  const initial = rates();
  quick().click();
  await wait(() => quick().textContent.includes("あと7T"));
  assert.deepEqual(icons(), [true, true]);
  const boosted = [initial[0] + 10, initial[1] + 5];
  assert.deepEqual(rates(), boosted);
  assert.match(find("#multiattack-scope").textContent, /クイック込み.*暫定/);
  for (const turn of [2, 3, 4]) {
    click("#attack-ougi-off");
    await wait(() => find("#turn-number").textContent === String(turn));
    assert.deepEqual(icons(), [turn < 4, turn < 4]);
    assert.deepEqual(rates(), turn < 4 ? boosted : initial);
  }
});

test("Rampage II and Quick show independent icons and cap displayed DA at 100%", async t => {
  const { find, click, wait } = mount(t, (url, body) =>
    url === "/api/catalog/jobs" ? createSelectableJobCatalog() : calculations.get(url)(body));
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify({
    schemaVersion: 1, enemyMaxHp: 1e9, initialHpResolved: true, protagonistMaxHp: 10000,
    request: { schemaVersion: 1, deckConfig: {
      schemaVersion: 1, format: "gbf-helper-calculator-deck",
      protagonist: { jobId: "100301", jobLevel: 20, abilityIds: ["51", "220"], elementCode: "4", attackOverride: 10000, hpOverride: 1000 },
      weapons: [], characters: [], summons: [],
    }, enemy: { name: "オールド・木人", elementCode: "4", defense: 10, maxHp: 1e9 } },
  }));
  await import("../../../dist/calculator-ui/battle.js?rampage-ii");
  const ability = name => [...document.querySelectorAll(".ability-button")].find(b => b.textContent.includes(name));
  const icons = () => ["1004","1044","1077"].map(id =>
    document.querySelectorAll('.member-effects img[src="/images/bufficon/status_' + id + '.png"]').length);
  await wait(() => ability("ランページII") && Number.isFinite(parseFloat(find("#double-attack-rate").textContent)));
  ability("ランページII").click();
  await wait(() => ability("ランページII").textContent.includes("あと6T"));
  assert.deepEqual(icons(), [1,1,1]);
  assert.equal(find("#double-attack-rate").textContent, "100%");
  assert.doesNotMatch(find("#multiattack-scope").textContent, /クイック/);
  click("#attack-ougi-off");
  await wait(() => find("#turn-number").textContent === "2");
  ability("クイック").click();
  await wait(() => ability("クイック").textContent.includes("あと7T"));
  assert.deepEqual(icons(), [2,2,1]);
  assert.match(find("#multiattack-scope").textContent, /クイック・ランページII込み.*TA＋55/);
  for (const turn of [3,4,5]) {
    click("#attack-ougi-off");
    await wait(() => find("#turn-number").textContent === String(turn));
    assert.deepEqual(icons(), turn === 3 ? [2,2,1] : turn === 4 ? [1,1,0] : [0,0,0]);
  }
});

test("Battle Scar, Self Reflection and Vinland display independent statuses and actual charge", async t => {
  const { find, click, wait } = mount(t, (url, body) =>
    url === "/api/catalog/jobs" ? createSelectableJobCatalog() : calculations.get(url)(body));
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify({
    schemaVersion: 1, enemyMaxHp: 1e9, initialHpResolved: true, protagonistMaxHp: 17600,
    request: { schemaVersion: 1, deckConfig: {
      schemaVersion: 1, format: "gbf-helper-calculator-deck",
      protagonist: { jobId: "100301", jobLevel: 20, abilityIds: ["7010","4500","201631"], elementCode: "1",
        attackOverride: 10000, hpOverride: 17600 },
      weapons: [], characters: [], summons: [],
    }, enemy: { name: "オールド・木人", elementCode: "4", defense: 10, maxHp: 1e9 } },
  }));
  await import("../../../dist/calculator-ui/battle.js?vinland");
  const ability = name => [...document.querySelectorAll(".ability-button")].find(b => b.textContent.includes(name));
  const icons = () => ["1413_5","1083","1279","1001","1019"].map(id =>
    document.querySelectorAll('.member-effects img[src="/images/bufficon/status_' + id + '.png"]').length);
  for (const [name, ct, expected] of [
    ["ヴィンランド",10,[1,0,0,0,0]], ["パイルリベレーション",6,[1,1,0,1,1]], ["瞑想",1,[1,0,1,2,1]],
  ]) {
    await wait(() => ability(name) && !ability(name).disabled);
    ability(name).click();
    await wait(() => ability(name).textContent.includes("あと" + ct + "T"));
    assert.deepEqual(icons(), expected);
  }
  assert.equal(find(".charge-row strong").textContent, "70%");
  click("#attack-ougi-off");
  await wait(() => find("#turn-number").textContent === "2");
  assert.deepEqual(icons(), [1,0,0,1,1]);
  assert.equal(find(".charge-row strong").textContent, "100%");
  assert.equal(find(".party-values").textContent, "HP 17,600 / 17,600");
});

test("Splitting Spirit previews odd HP cost, shows gauge and cooldown, and undoes both", async t => {
  const { find, click, wait } = mount(t, (url, body) =>
    url === "/api/catalog/jobs" ? createSelectableJobCatalog() : calculations.get(url)(body));
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify({
    schemaVersion: 1, enemyMaxHp: 1e9, initialHpResolved: true, protagonistMaxHp: 11641,
    request: { schemaVersion: 1, deckConfig: {
      schemaVersion: 1, format: "gbf-helper-calculator-deck",
      protagonist: { jobId: "120301", jobLevel: 20, abilityIds: ["7233"], elementCode: "4",
        attackOverride: 10000, hpOverride: 11641,
        crewSupport: { copperGongEnabled: true, airshipEnabled: false, rainbowFurnaceEnabled: false, potionMakerEnabled: false } },
      weapons: [], characters: [], summons: [],
    }, enemy: { name: "オールド・木人", elementCode: "4", defense: 10, maxHp: 1e9 } },
  }));
  await import("../../../dist/calculator-ui/battle.js?splitting-spirit");
  const ability = () => [...document.querySelectorAll(".ability-button")].find(b => b.textContent.includes("他心陣"));
  await wait(() => ability() && !ability().disabled);
  assert.match(ability().title, /5820消費.*30%→99%/);
  ability().click();
  await wait(() => ability().textContent.includes("あと8T"));
  assert.equal(find(".party-values").textContent, "HP 5,821 / 11,641");
  assert.equal(find(".charge-row strong").textContent, "99%");
  assert.equal(find("#turn-number").textContent, "1");
  click("#undo-action");
  await wait(() => !ability().disabled);
  assert.equal(find(".party-values").textContent, "HP 11,641 / 11,641");
  assert.equal(find(".charge-row strong").textContent, "30%");
});

test("Brave Soul and Power Raise show separate self buffs for three turns", async t => {
  const { find, click, wait } = mount(t, (url, body) =>
    url === "/api/catalog/jobs" ? createSelectableJobCatalog() : calculations.get(url)(body));
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify({
    schemaVersion: 1, enemyMaxHp: 1e9, initialHpResolved: true, protagonistMaxHp: 25123,
    request: { schemaVersion: 1, deckConfig: {
      schemaVersion: 1, format: "gbf-helper-calculator-deck",
      protagonist: { jobId: "100301", jobLevel: 20, abilityIds: ["6184","462"], elementCode: "1", attackOverride: 10000, hpOverride: 1000 },
      weapons: [], characters: [], summons: [],
    }, enemy: { name: "オールド・木人", elementCode: "4", defense: 10, maxHp: 1e9 } },
  }));
  await import("../../../dist/calculator-ui/battle.js?brave-power");
  const ability = name => [...document.querySelectorAll(".ability-button")].find(b => b.textContent.includes(name));
  const icons = () => ["1240","1279"].map(id => document.querySelectorAll('.member-effects img[src="/images/bufficon/status_' + id + '.png"]').length);
  for (const name of ["ブレイブソウル","パワーレイズ"]) {
    await wait(() => ability(name) && !ability(name).disabled);
    ability(name).click();
    await wait(() => ability(name).textContent.includes("あと7T"));
  }
  assert.deepEqual(icons(), [1,1]);
  for (const turn of [2,3,4]) {
    click("#attack-ougi-off");
    await wait(() => find("#turn-number").textContent === String(turn));
    assert.deepEqual(icons(), turn === 4 ? [0,0] : [1,1]);
  }
});

test("The Sun and Elemental Focus II show separate durations and two automatic Fangs", async t => {
  const { find, click, wait } = mount(t, (url, body) =>
    url === "/api/catalog/jobs" ? createSelectableJobCatalog() : calculations.get(url)(body));
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify({
    schemaVersion: 1, enemyMaxHp: 1e9, initialHpResolved: true, protagonistMaxHp: 10000,
    request: { schemaVersion: 1, deckConfig: {
      schemaVersion: 1, format: "gbf-helper-calculator-deck",
      protagonist: { jobId: "100301", jobLevel: 20, masterLevel: 30, perfectionProofLevel: 6,
        abilityIds: ["202071", "200721", "201"], elementCode: "1", attackOverride: 10000, hpOverride: 1000 },
      weapons: [], characters: [],
      summons: [{ position: "grid", slot: 2, nameHint: "ザ・サン", summonId: "2040321000", level: 200, uncapLevel: 5 }],
    }, enemy: { name: "オールド・木人", elementCode: "4", defense: 10, maxHp: 1e9 } },
  }));
  await import("../../../dist/calculator-ui/battle.js?sun-fang");
  const ability = name => [...document.querySelectorAll(".ability-button")].find(b => b.textContent.includes(name));
  const icon = id => find('.member-effects img[src="/images/bufficon/status_' + id + '.png"]');
  await wait(() => ability("エレメンタルフォースII") && !ability("エレメンタルフォースII").disabled);
  ability("エレメンタルフォースII").click();
  await wait(() => icon("1066"));
  ability("ウェポンバーストIII＋").click();
  await wait(() => !ability("ウールヴヘジン").disabled);
  ability("ウールヴヘジン").click();
  await wait(() => ability("ビーストファング").textContent.includes("ウールヴ中"));
  click("#summon-actions button");
  await wait(() => icon("6107"));
  assert.match(find("#summon-actions button").textContent, /あと9T/);
  click("#attack-ougi-off");
  await wait(() => find("#turn-number").textContent === "2");
  assert.equal(icon("6107"), null);
  assert.ok(icon("1066"));
  assert.equal([...document.querySelectorAll(".log-entry")].filter(e => e.textContent.includes("ビーストファング（ウールヴヘジン）")).length, 2);
});

test("Manadiver UI: Aether Siphon alone exposes custom CT and drains a diamond", async t => {
  const {find,click,wait,input} = await mountJobBattle(t,"130401");
  const button = () => find(".party-member .ability-button");
  await wait(() => find("#weapon-enemyCtMax") && button().textContent.includes("エーテルサクション"));
  input("#weapon-enemyCtMax","2");
  input("#weapon-enemyCt","1");
  const gauge = () => parseInt(find(".charge-row strong").textContent);
  const initial = gauge();
  button().click();
  await wait(() => find("#enemy-ct-value").textContent === "CT 0/2");
  assert.equal(gauge(),initial + 30);
  assert.equal(find("#turn-number").textContent,"1");
  click("#undo-action");
  await wait(() => gauge() === initial);
  assert.equal(button().disabled,false);
});

test("Dark Fencer tracks Gravity and Delay on screen with a custom CT and no special weapon", async t => {
  const { find, click, wait, input } = mount(t, (url, body) =>
    url === "/api/catalog/jobs" ? createSelectableJobCatalog() : calculations.get(url)(body));
  sessionStorage.setItem(BATTLE_SETUP_STORAGE_KEY, JSON.stringify({
    schemaVersion: 1, enemyMaxHp: 1e9, initialHpResolved: true, protagonistMaxHp: 10000,
    request: { schemaVersion: 1, deckConfig: {
      schemaVersion: 1, format: "gbf-helper-calculator-deck",
      protagonist: { jobId: "150201", jobLevel: 20, abilityIds: ["2041"], elementCode: "4", attackOverride: 10000, hpOverride: 1000 },
      weapons: [], characters: [], summons: [],
    }, enemy: { name: "オールド・木人", elementCode: "3", defense: 10, maxHp: 1e9 } },
  }));
  await import("../../../dist/calculator-ui/battle.js?dark-fencer");
  const ability = name => [...document.querySelectorAll(".ability-button")].find(b => b.textContent.includes(name));
  await wait(() => find("#weapon-enemyCtMax") && ability("グラビティ"));
  assert.equal(ability("ドライブバーストII").disabled, false);
  ability("ドライブバーストII").click();
  await wait(() => ability("ドライブバーストII").textContent.includes("あと5T"));
  input("#weapon-enemyCtMax", "2");
  click("#attack-ougi-off");
  await wait(() => find("#enemy-ct-value").textContent === "CT 1/2");
  ability("グラビティ").click();
  await wait(() => find("#enemy-ct-value").textContent === "CT 1/3");
  assert.match(ability("グラビティ").textContent, /あと8T/);
  assert.match(find("#enemy-debuffs").textContent, /グラビティ/);
  ability("ディレイII").click();
  await wait(() => find("#enemy-ct-value").textContent === "CT 0/3");
  assert.match(ability("ディレイII").textContent, /あと4T/);
  click("#undo-action");
  await wait(() => find("#enemy-ct-value").textContent === "CT 1/3");
});

test("Spartan UI: Undauntable restores separate rates, blocks each hit of TA and clears blind on the next attack",async t=>{
  const {find,click,wait,input,calls}=await mountJobBattle(t,"110301",[],setup=>{
    Object.assign(setup.request.enemy,{name:"ユーズド・木人",attack:1000});
  });
  const cut="#reaction-undauntable", cleanse="#reaction-spartan-cleanse";
  assert.equal(find(cut).placeholder,"15（暫定）");
  assert.equal(find(cleanse).placeholder,"25（暫定）");
  input("#reaction-target","0");
  input("#reaction-dodge-0","0");
  input("#reaction-enemyTA","100");
  input("#debuff-incomingKind","blind");
  input("#debuff-incomingChance","100");
  input(cut,"100");
  input(cleanse,"0");
  click("#attack-ougi-off");
  await wait(()=>find("#turn-number").textContent==="2");
  const log=()=>[...document.querySelectorAll(".log-entry")].map(e=>e.textContent).join(" ");
  assert.equal(log().match(/窮地への抗拒50%カット/g)?.length,3);
  assert.match(find(".party-member:first-child").textContent,/暗闇/);
  assert.equal(calls[0].reactionSettings.spartanCleanse,0);
  click("#save-battle");
  await wait(()=>!find("#restore-battle").disabled);
  input(cut,"0");
  input(cleanse,"100");
  click("#restore-battle");
  await wait(()=>find(cut).value==="100"&&find(cleanse).value==="0");
  input("#debuff-incomingChance","0");
  input(cut,"0");
  input(cleanse,"100");
  click("#attack-ougi-off");
  await wait(()=>find("#turn-number").textContent==="3");
  assert.equal(calls[1].reactionSettings.undauntableChance,0);
  assert.match(log(),/攻撃開始時に暗闇.*解除/);
  assert.doesNotMatch(find(".party-member:first-child").textContent,/暗闇/);
});

test("Spartan UI: Molon Labe survives a lethal hit, triggers Thermopylae and undoes the whole turn", async t => {
  const {find,click,wait,input} = await mountJobBattle(t, "110301", ["202531","202561"], setup => {
    Object.assign(setup.request.deckConfig.protagonist, {masterLevel:30, perfectionProofLevel:6});
    setup.request.deckConfig.characters = [];
    setup.protagonistMaxHp = 10000;
    Object.assign(setup.request.enemy, {name:"ユーズド・木人", attack:180000});
  });
  const molon = () => [...document.querySelectorAll(".ability-button")].find(b => b.textContent.includes("モローン・ラベ"));
  await wait(() => molon() && !molon().disabled);
  input("#reaction-dodge-0", "0");
  input("#reaction-undauntable", "0");
  molon().click();
  await wait(() => molon().disabled && !find("#attack-ougi-off").disabled);
  const hp = () => find(".party-values").textContent;
  assert.equal(hp(), "HP 6,000 / 10,000");
  click("#attack-ougi-off");
  await wait(() => find("#turn-number").textContent === "2" || find("#battle-error").textContent);
  assert.equal(find("#battle-error").textContent, "");
  assert.equal(hp(), "HP 1 / 10,000");
  const log = () => [...document.querySelectorAll(".log-entry")].map(e=>e.textContent).join(" ");
  assert.match(log(), /テルモピュライ・バリア2000/);
  click("#undo-action");
  await wait(() => find("#turn-number").textContent === "1");
  assert.equal(hp(), "HP 6,000 / 10,000");
  assert.doesNotMatch(log(), /テルモピュライ/);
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
  assert.equal(find("#seconds-profile").value, "individual");
  assert.equal(find("#seconds-ability").value, "2.3");
  assert.equal(find("#seconds-specialExtra").value, "2.56");
  input("#seconds-profile", "uniform");
  input("#seconds-ability", "1.5");
  assert.equal(find("#reaction-undauntable").value, "");
  assert.equal(find("#reaction-undauntable").placeholder, "15（暫定）");
  assert.match(find("#reaction-spartan-cleanse").closest("label").textContent, /攻撃開始時/);
  assert.equal(find("#reaction-spartan-cleanse").placeholder, "25（暫定）");
  input("#reaction-spartan-cleanse", "0");
  input("#reaction-undauntable", "25");
  input("#reaction-dodge-0", "0");
  click("#save-battle");
  await wait(() => !find("#restore-battle").disabled);
  input("#time-mode", "turns");
  await wait(() => find("#seconds-per-turn"));
  input("#reaction-undauntable", "0");
  input("#reaction-spartan-cleanse", "100");
  input("#reaction-dodge-0", "");
  click("#restore-battle");
  await wait(() => find("#reaction-undauntable").value === "25" && find("#reaction-dodge-0").value === "0");
  assert.equal(find("#reaction-spartan-cleanse").value, "0");
  assert.equal(find("#seconds-ability").value, "1.5");
  assert.equal(find("#seconds-profile").value, "uniform");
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
  input("#seconds-profile", "individual");
  click(button(225941));
  await wait(() => find("#elapsed-time").textContent === "経過 3.04秒");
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
  input(".skill-search input", "基礎ステータス");
  await wait(() => find(".request-list")?.textContent.includes("十天衆・十賢者の超越段階別"));
  assert.match(find(".request-list").textContent, /途中Lv/);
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
async function checkFilteredExport(find, click, ids) {
  const downloads = [];
  window.HTMLAnchorElement.prototype.click = function () {
    downloads.push({ name: this.download, blob: resolveObjectURL(this.href) });
  };
  assert.equal(find("#export, #exportOptions"), null);
  assert.equal(find("#exportFiltered").textContent, "出力");
  click("#exportFiltered");
  assert.equal(downloads.length, 1);
  assert.match(downloads[0].name, /^gbf-network-recorder-filtered-export-\d+\.json$/);
  const result = JSON.parse(await downloads[0].blob.text());
  assert.deepEqual(result.apiCalls.map(row => row.id), ids);
  assert.deepEqual(result.assets, []);
}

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
  await checkFilteredExport(find, click, [1]);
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
  assert.equal(find('input[value="start.json"]').checked, true);
  input("#urlFilter", "other");
  await wait(() => find("#summary").textContent.includes("2 / 2"));
  click("#clearPresets");
  await wait(() => find("#summary").textContent.includes("1 / 2"));
  await checkFilteredExport(find, click, [2]);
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
