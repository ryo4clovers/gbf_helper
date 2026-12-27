import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { createSelectableJobCatalog } from "../../../packages/calculator/catalog/jobCatalogView.js";
import { createSelectableCharacterCatalog } from "../../../packages/calculator/character/characterCatalogView.js";
import { createSelectableWeaponCatalog } from "../../../packages/calculator/weapon/weaponCatalogView.js";
import { createJobFallbackWeaponCatalogView } from "../../../packages/calculator/catalog/jobFallbackWeaponCatalog.js";
import { createSelectableSummonCatalog } from "../../../packages/calculator/summon/summonCatalogView.js";
import { calculateNormalAttackFromRequest } from "../../../packages/calculator/damage/normal/normalAttackCalculationRequest.js";

// Exercise the shipped React bundle with in-memory storage and local fixtures only.
test("calculator bundle edits a party, recalculates and preserves independent slot changes", async (t) => {
  const dom = new JSDOM('<div id="calculator"></div>', { url: "https://calculator.invalid/" });
  const { window } = dom;
  const { document } = window;
  const errors = [];
  const compact = new window.EventTarget();
  compact.matches = false;
  window.matchMedia = (media) => media === "(max-width: 900px)" ? compact : new window.EventTarget();
  const proto = window.HTMLDialogElement.prototype;
  proto.showModal = function () {
    this.open = true;
  };
  proto.close = function (value = "") {
    this.open = false;
    this.returnValue = value;
    this.dispatchEvent(new window.Event("close"));
  };
  // jsdom does not implement method="dialog"; emulate only its native submit behavior.
  document.addEventListener("submit", (event) => {
    const form = event.target;
    if (form.getAttribute("method") !== "dialog") return;
    event.preventDefault();
    form.closest("dialog").close(event.submitter?.value ?? "");
  });
  const profiles = new Map();
  const catalogs = {
    jobs: createSelectableJobCatalog,
    characters: createSelectableCharacterCatalog,
    weapons: createSelectableWeaponCatalog,
    summons: createSelectableSummonCatalog,
    "job-fallback-weapons": createJobFallbackWeaponCatalogView,
  };
  let request;
  async function fetch(url, opts) {
    const body = opts && JSON.parse(opts.body);
    let data;
    if (url.startsWith("/api/catalog/")) data = catalogs[url.split("/").pop()]();
    else if (url === "/api/calculator-profiles") {
      const key = body.kind + "-" + body.name;
      if (body.action === "list")
        data = {
          names: [...profiles.keys()]
            .filter((k) => k.startsWith(body.kind + "-"))
            .map((k) => k.slice(body.kind.length + 1)),
        };
      if (body.action === "save") {
        profiles.set(key, body.data);
        data = {};
      }
      if (body.action === "load") data = { data: profiles.get(key), revision: "1" };
      if (body.action === "delete") {
        profiles.delete(key);
        data = {};
      }
    } else if (url === "/api/calculate") {
      request = body;
      data = calculateNormalAttackFromRequest(body);
    } else throw new Error(url);
    return { ok: true, json: async () => data };
  }
  Object.assign(globalThis, {
    window,
    document,
    localStorage: window.localStorage,
    Option: window.Option,
    fetch,
  });
  window.addEventListener("error", (e) => errors.push(e.error));
  t.after(() => dom.window.close());
  const find = (selector) => document.querySelector(selector);
  async function wait(check) {
    for (let i = 0; i < 100; i++) {
      if (errors.length) throw errors[0];
      if (check()) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.fail(String(check) + " " + find("#deck-state")?.textContent);
  }
  async function click(selector, right = false) {
    const node = find(selector);
    assert.ok(node, selector);
    if (right) node.dispatchEvent(new window.MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    else node.click();
    await new Promise((resolve) => setTimeout(resolve, 15));
    if (errors.length) throw errors[0];
  }
  await import("../../../dist/calculator-ui/app.js");
  await wait(() => find("#stage-rows tr td:nth-child(2)"));
  const checkJobStats = () => {
    const { protagonistHp, attackPower } = calculateNormalAttackFromRequest(request).result;
    assert.equal(find(".job-level").textContent, "Lv" + request.deckConfig.protagonist.jobLevel);
    assert.equal(find(".job-card .card-hp").textContent, protagonistHp.baseHp.toLocaleString("ja-JP"));
    assert.equal(find(".job-card .card-attack").textContent, attackPower.baseAttack.toLocaleString("ja-JP"));
  };
  checkJobStats();
  function checkEquipmentCard(selector, item) {
    const card = find(selector);
    const fmt = value => value == null ? "—" : value.toLocaleString("ja-JP");
    assert.equal(card.querySelector(".equipment-level").textContent, "Lv" + (item.level ?? "—"));
    assert.equal(card.querySelector(".card-hp").textContent, fmt(item.hpOverride));
    assert.equal(card.querySelector(".card-attack").textContent, fmt(item.attackOverride));
  }
  checkEquipmentCard("#main-weapon-slot", request.deckConfig.weapons.find(w => w.slot === 1));
  checkEquipmentCard("#main-summon-slot", request.deckConfig.summons.find(s => s.position === "main"));
  assert.equal(find("#main-summon-slot .uncap-stars").textContent, "★★★");
  assert.equal(find("#weapon-grid .card-stats"), null);
  assert.equal(find(".job-card details").open, false);
  await click(".job-card summary");
  assert.ok(find(".job-card details").open);
  assert.match(find(".job-card details").textContent, /攻撃LB/);
  await click(".job-card summary");
  assert.equal(find(".job-card details").open, false);
  assert.equal(document.querySelectorAll(".weapon-slot:not(.summon-slot)").length, 10);
  assert.ok(find(".workspace > .result-pane"));
  assert.equal(find(".input-pane .calculate-button"), null);
  assert.equal(find(".result-pane .result-heading .calculate-button").form, find("#calculator-form"));
  const beforeRecalculate = request;
  await click(".calculate-button");
  await wait(() => request !== beforeRecalculate);
  assert.ok(find(".result-pane .primary-metrics #body-expected"));
  assert.equal(find(".breakdown-surface").open, false);
  await click(".breakdown-surface summary");
  assert.equal(find(".breakdown-surface").open, true);
  assert.equal(find(".result-pane #enemy-defense").form, find("#calculator-form"));
  assert.equal(find(".comparison"), null);
  const [battle, damage] = document.querySelectorAll(".result-pane > details.condition-panel");
  assert.equal(battle.open, false);
  assert.equal(damage.open, false);
  await click("#battle-conditions-panel summary");
  assert.equal(battle.open, true);
  const dummy = () => find("#battle-conditions-panel .training-dummy-thumbnail");
  const changeEnemy = (selector, value) => {
    const select = find(selector);
    select.value = value;
    select.dispatchEvent(new window.Event("change", { bubbles: true }));
  };
  changeEnemy("#enemy-preset", "used-training-dummy");
  for (const code of ["2", "3", "4", "5", "6", "7", "1"]) {
    changeEnemy("#enemy-element", code);
    await wait(() => dummy()?.getAttribute("src") === "/images/enemy/training-dummy-" + code + ".png");
  }
  changeEnemy("#enemy-preset", "old-training-dummy");
  await wait(() => find("#enemy-name").value === "オールド・木人");
  assert.equal(dummy().getAttribute("src"), "/images/enemy/training-dummy-1.png");
  const initialDamage = find("#body-expected").textContent;
  const setDefense = async (value) => {
    const input = find("#enemy-defense");
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(input, value);
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
    input.dispatchEvent(new window.FocusEvent("focusout", { bubbles: true }));
    await wait(() => request.enemy.defense === Number(value));
  };
  await setDefense("20");
  await wait(() => find("#body-expected").textContent !== initialDamage);
  const enemyElement = find("#enemy-element");
  enemyElement.value = "2";
  enemyElement.dispatchEvent(new window.Event("change", { bubbles: true }));
  await click("#battle-conditions-panel summary");
  assert.equal(battle.open, false);
  assert.equal(battle.querySelector(".condition-values").textContent, "敵属性 水・防御値 20");
  await click(".condition-panel + .condition-panel summary");
  assert.equal(damage.open, true);
  assert.equal(battle.open, false);
  const hpSlider = find("#protagonist-hp-percent");
  const setHp = (value) => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(hpSlider, value);
    hpSlider.dispatchEvent(new window.Event("input", { bubbles: true }));
  };
  setHp("65");
  await click(".condition-panel + .condition-panel summary");
  assert.equal(damage.querySelector(".condition-values").textContent, "現在HP 65%");
  await click(".condition-panel + .condition-panel summary");
  setHp("100");
  await click("#battle-conditions-panel summary");
  enemyElement.value = "1";
  enemyElement.dispatchEvent(new window.Event("change", { bubbles: true }));
  assert.equal(find("#enemy-defense").value, "20");
  await setDefense("10");
  await wait(() => find("#body-expected").textContent === initialDamage);
  compact.matches = true;
  compact.dispatchEvent(new window.Event("change"));
  await wait(() => find(".result-tab"));
  await click(".result-tab");
  assert.ok(find("#result-drawer[open] #stage-rows tr"));
  assert.equal(find("#result-drawer #battle-conditions-panel").open, false);
  const beforeDrawerRecalculate = request;
  await click("#result-drawer .result-heading .calculate-button");
  await wait(() => request !== beforeDrawerRecalculate);
  assert.ok(find("#result-drawer[open]"));
  await click("#result-drawer .drawer-close");
  assert.equal(find("#result-drawer[open]"), null);
  const defense = find("#result-drawer #enemy-defense");
  defense.value = "";
  assert.equal(find("#calculator-form").checkValidity(), false);
  assert.ok(find("#result-drawer[open]"));
  assert.equal(find("#battle-conditions-panel").open, true);
  defense.value = "10";
  await click("#result-drawer .drawer-close");
  find("#calculator-form").requestSubmit();
  assert.ok(find("#result-drawer[open]"));
  compact.matches = false;
  compact.dispatchEvent(new window.Event("change"));
  await wait(() => find(".workspace > .result-pane"));
  assert.equal(find("#result-drawer"), null);
  assert.equal(document.querySelectorAll("#stage-rows").length, 1);
  const checkProficiency = (first, second) => {
    for (const id of [22, 30, 64]) assert.ok(find(`[data-lb-id="${id}"] .lucide-${first}`));
    for (const id of [23, 31, 65]) assert.ok(find(`[data-lb-id="${id}"] .lucide-${second}`));
    for (const id of [83, 97]) {
      const icons = document.querySelectorAll(`[data-lb-id="${id}"] .lb-weapon-pair > svg`);
      assert.equal(icons.length, 2);
      assert.ok(icons[0].classList.contains("lucide-" + first));
      assert.ok(icons[1].classList.contains("lucide-" + second));
    }
  };
  await click(".job-choice");
  const assassin = [...document.querySelectorAll("#job-results .catalog-weapon-name")]
    .findIndex(node => node.textContent === "アサシン");
  assert.ok(assassin >= 0);
  await click(`#job-results button:nth-child(${assassin + 1})`);
  await click(".job-choice", true);
  checkProficiency("dagger", "dagger");
  await click("dialog[open] .icon-button");
  await click(".job-choice");
  await click("#reset-job");
  assert.equal(request.deckConfig.protagonist.jobId, "100001");
  await click(".ability-slot");
  assert.equal(find("dialog[open]"), null);
  await click("button.ability-slot");
  await click('[data-filter="ex-buff"]');
  await click(".ability-choice:enabled");
  assert.ok(request.deckConfig.protagonist.abilityIds.some(Boolean));
  await click(".job-choice", true);
  assert.equal(document.querySelectorAll(".limit-bonus-group").length, 10);
  assert.equal(document.querySelectorAll(".limit-bonus-field select").length, 88);
  checkProficiency("broad-sword", "battle-axe");
  assert.match(find('[data-lb-id="83"]').title, /剣 \/ 斧/);
  const mixedGroup = '[data-limit-bonus-group="5"]';
  await click(mixedGroup + " .lb-heading button");
  await click(mixedGroup + " .lb-confirm button");
  assert.equal(find(mixedGroup + " select").value, "0");
  await click(mixedGroup + " .lb-heading button");
  await click(mixedGroup + " .lb-confirm button:last-child");
  assert.equal(request.deckConfig.protagonist.doubleAttackRateLimitBonusLevel, 3);
  assert.equal(request.deckConfig.protagonist.otherLimitBonusLevels["92"], 3);
  assert.equal(find(mixedGroup + " .lb-heading button").disabled, true);
  const lb = find(".limit-bonus-field select");
  lb.value = "1";
  lb.dispatchEvent(new window.Event("change", { bubbles: true }));
  await click("dialog[open] .icon-button");
  assert.equal(request.deckConfig.protagonist.attackLimitBonusLevel, 1);
  checkJobStats();
  await click("#weapon-grid button");
  await click("#weapon-element-filters button");
  await click("#weapon-picker .clear-filters");
  assert.equal(find('#weapon-element-filters [aria-pressed="true"]'), null);
  await click("#weapon-results button");
  await click("#weapon-grid button");
  assert.ok(find("#weapon-picker[open]"));
  await click("#close-picker");
  await click("#weapon-grid .slot-settings");
  assert.ok(find("#equipment-strengthening[open]"));
  const plus = find('#equipment-strengthening input[max="99"]');
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(plus, "7");
  plus.dispatchEvent(new window.Event("input", { bubbles: true }));
  plus.dispatchEvent(new window.FocusEvent("focusout", { bubbles: true }));
  await click("#equipment-replace");
  assert.ok(find("#weapon-picker[open]"));
  await click("#close-picker");
  await click("#main-summon-slot button", true);
  await click("#equipment-replace");
  assert.equal(find("#remove-summon").disabled, true);
  await click("#close-summon-picker");
  await click("#front-character-grid button");
  await click("#character-results button");
  assert.equal(find("#front-character-grid .character-level").textContent, "Lv80");
  assert.equal(find("#front-character-grid .uncap-stars").title, "上限解放未設定");
  assert.equal(find("#front-character-grid .card-hp").textContent, "—");
  await click("#front-character-grid button", true);
  assert.ok(find("#character-strengthening[open]"));
  for (const [selector, value] of [
    ['input[aria-label$="のLv"]', "75"],
    ['input[data-character-field="uncapLevel"]', "0"],
    ['input[data-character-field="uncapLevel"]', "4"],
    ['input[data-character-field="hpOverride"]', "4321"],
    ['input[data-character-field="attackOverride"]', "23456"],
  ]) {
    const input = find("#character-strengthening " + selector);
    assert.equal(input.readOnly, false);
    input.value = value;
    input.dispatchEvent(new window.FocusEvent("focusout", { bubbles: true }));
    await wait(() => input.value === value && request.deckConfig.characters[0][input.dataset.characterField ?? "level"] === Number(value));
  }
  await click("dialog[open] .icon-button");
  function checkCharacterCard(grid) {
    assert.equal(find(grid + " .character-level").textContent, "Lv75");
    assert.equal(find(grid + " .uncap-stars").textContent, "★★★★");
    assert.equal(find(grid + " .card-hp").textContent, "4,321");
    assert.equal(find(grid + " .card-attack").textContent, "23,456");
  }
  checkCharacterCard("#front-character-grid");
  assert.equal(request.deckConfig.weapons.find((w) => w.slot === 2).plusMark, 7);
  checkEquipmentCard("#weapon-grid article", request.deckConfig.weapons.find(w => w.slot === 2));
  function drag(from, to) {
    const dataTransfer = { setData() {} };
    for (const [target, type] of [[from, "dragstart"], [to, "dragover"], [to, "drop"], [from, "dragend"]]) {
      const event = new window.Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, "dataTransfer", { value: dataTransfer });
      find(target).dispatchEvent(event);
    }
  }
  drag("#weapon-grid article", "#weapon-grid article:nth-child(2)");
  await wait(() => request.deckConfig.weapons.some((w) => w.slot === 3 && w.plusMark === 7));
  drag("#front-character-grid article", "#back-character-grid article");
  await wait(() => request.deckConfig.characters.some((c) => c.slot === 4 && c.position === "back"));
  await wait(() => find("#back-character-grid .card-hp"));
  checkCharacterCard("#back-character-grid");
  assert.equal(find("#front-character-grid .card-stats"), null);
  drag("#main-summon-slot article", "#summon-grid article");
  assert.ok(find("#main-summon-slot .occupied"));
  await click("#reset-formation");
  await click("#formation-confirm button[value=cancel]");
  assert.equal(request.deckConfig.characters.length, 1);
  assert.equal(find("dialog[open]"), null);
  await click("#save-profile");
  assert.ok(
    profiles.has("formations-party_1"),
    JSON.stringify([[...profiles.keys()], find("#profile-name").value, find("#profile-status").textContent]),
  );
  await click("#save-profile");
  assert.equal(find("#formation-confirm-action").textContent, "上書き");
  await click("#formation-confirm button[value=cancel]");
  await click("#save-setting");
  assert.ok(profiles.has("settings-setting_1"));
  await click("#reset-formation");
  await click("#formation-confirm-action");
  assert.equal(request.deckConfig.characters.length, 0);
  await click("#open-profiles");
  await click("#load-profile");
  assert.equal(request.deckConfig.characters.length, 1);
  assert.equal(request.deckConfig.characters[0].uncapLevel, 4);
  assert.equal(find("#back-character-grid .uncap-stars").textContent, "★★★★");
  await click("#complete-all-jobs");
  assert.ok(request.deckConfig.protagonist.completedJobIds.length > 0);
  await click("#clear-completed-jobs");
  assert.equal(request.deckConfig.protagonist.completedJobIds.length, 0);
  for (const [id, max] of [["9006", "25"], ["9011", "20"]]) {
    const input = find("#memorial-level-" + id);
    assert.equal(input.max, max);
    assert.equal(input.value, max);
  }
  const windLevel = find("#memorial-level-9006");
  const effect = () => find("#memorial-level-9006").closest(".memorial-item-row").querySelector(".memorial-effect").textContent;
  assert.match(effect(), /風属性攻撃力\+5%/);
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(windLevel, "24");
  windLevel.dispatchEvent(new window.Event("input", { bubbles: true }));
  await wait(() => request.deckConfig.protagonist.memorialItems.items["9006"].level === 24);
  assert.doesNotMatch(effect(), /風属性攻撃力/);
  const crest = find("#include-extinction-crest-local");
  const before = crest.checked;
  await click("#include-extinction-crest-local");
  assert.equal(request.deckConfig.protagonist.memorialItems.includeExtinctionCrestInLocalResults, !before);
  await click("#open-settings");
  await click("#load-setting");
  assert.equal(find("#include-extinction-crest-local").checked, before);
  assert.equal(find("#memorial-level-9006").value, "25");
  await click("#open-settings");
  await click("#delete-setting");
  await click("#formation-confirm-action");
  assert.equal(profiles.has("settings-setting_1"), false);
  assert.equal(profiles.has("formations-party_1"), true);
  await click("#setting-picker .icon-button");
  await click("#sub-summon-grid button");
  const subSearch = find("#summon-search");
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(subSearch, "バハムート");
  subSearch.dispatchEvent(new window.Event("input", { bubbles: true }));
  await wait(() => document.querySelectorAll("#summon-results button").length === 1);
  await click("#summon-results button");
  assert.ok(request.deckConfig.summons.some((s) => s.position === "sub"));
  checkEquipmentCard("#sub-summon-grid article", request.deckConfig.summons.find(s => s.position === "sub"));
  await click("#sub-summon-grid .slot-settings");
  assert.match(find(".summon-effects dd").textContent, /自属性20倍/);
  const subText = () => find(".summon-effects div:nth-child(3) dd").textContent;
  const setSummonNumber = (selector, value) => {
    const input = find("#equipment-strengthening " + selector);
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(input, String(value));
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
    input.dispatchEvent(new window.FocusEvent("focusout", { bubbles: true }));
  };
  assert.match(find(".summon-effects div:nth-child(2) dd").textContent, /全属性攻撃力が150%/);
  assert.match(subText(), /召喚の与ダメージ50%UP/);
  assert.equal(find("#equipment-strengthening select").value, "stage-5");
  const bahamut = () => request.deckConfig.summons.find(s => s.position === "sub");
  const originalAttack = request.deckConfig.protagonist.attackOverride;
  setSummonNumber('input[max="99"]', 7);
  await wait(() => bahamut().plusMark === 7);
  assert.equal(bahamut().attackOverride, 3940 + 35);
  assert.equal(bahamut().hpOverride, 1570 + 7);
  setSummonNumber('input[max="250"]', 242);
  await wait(() => bahamut().level === 242);
  assert.equal(bahamut().transcendenceStage, 5);
  assert.ok(bahamut().attackOverride < 3940 + 35);
  assert.match(subText(), /召喚の与ダメージ50%UP/);
  assert.equal(request.deckConfig.protagonist.attackOverride, originalAttack);
  await click("#equipment-strengthening .icon-button");
  await click("#support-summon-slot button");
  const searchSummon = find("#summon-search");
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(searchSummon, "ゼピュロス");
  searchSummon.dispatchEvent(new window.Event("input", { bubbles: true }));
  await wait(() => document.querySelectorAll("#summon-results button").length === 1);
  await click("#summon-results button");
  assert.equal(request.supportSummon.summonId, "2040098000");
  assert.equal(find("#support-summon-slot .card-stats"), null);
  assert.equal(find("#support-summon-slot .equipment-level"), null);
  const summonsBefore = structuredClone(request.deckConfig.summons);
  await click("#support-summon-slot .slot-settings");
  const stage = find("#equipment-strengthening select");
  const selectedStage = () => stage.options[stage.selectedIndex].textContent;
  const stages = ["超越①（Lv210）", "超越②（Lv220）",
    "超越③（Lv230）", "超越④（Lv240）", "超越⑤（Lv250）"];
  assert.deepEqual(Array.from(stage.options, option => option.textContent).slice(6), stages);
  assert.equal(selectedStage(), "超越⑤（Lv250）");
  assert.equal(find('#equipment-strengthening input[max="99"]'), null);
  const changeStage = (label, select = stage) => {
    select.selectedIndex = Array.from(select.options).findIndex(option => option.textContent === label);
    assert.notEqual(select.selectedIndex, -1, label);
    select.dispatchEvent(new window.Event("change", { bubbles: true }));
  };
  const callText = () => find(".summon-effects dd").textContent;
  const mainText = () => find(".summon-effects div:last-child dd").textContent;
  assert.equal(find(".optimus-stages"), null);
  assert.equal(find(".summon-effects div:nth-child(3)"), null);
  assert.match(callText(), /12倍.*弱体効果を1つ回復/);
  assert.match(mainText(), /170%/);
  assert.doesNotMatch(mainText(), /サブ|メイン召喚石|30%/);
  changeStage("5凸（Lv200）");
  const preview = () => find("#support-summon-slot .support-summon-notes").textContent;
  await wait(() => preview().includes("150%"));
  assert.match(callText(), /4倍.*25%/);
  assert.equal(request.supportSummon.level, undefined);
  assert.equal(find("#equipment-strengthening input"), null);
  assert.equal(request.supportSummon.uncapLevel, 5);
  for (const [index, label] of stages.entries()) {
    changeStage(label);
    await wait(() => request.supportSummon.transcendenceStage === index + 1 && request.supportSummon.uncapLevel === 6);
    assert.equal(selectedStage(), label);
    if (index === 0) {
      assert.match(callText(), /8倍/);
      assert.doesNotMatch(callText(), /弱体効果/);
    }
  }
  await wait(() => preview().includes("170%"));
  assert.equal(request.supportSummon.level, undefined);
  assert.deepEqual(request.deckConfig.summons, summonsBefore);
  const closeSettings = () => click("#equipment-strengthening .icon-button");
  changeStage(stages[1]);
  await wait(() => preview().includes("150%"));
  assert.equal(selectedStage(), "超越②（Lv220）");
  assert.match(callText(), /8倍.*弱体効果を1つ回復/);
  assert.match(mainText(), /150%/);
  await closeSettings();
  for (const [selector, position, level] of [
    ["#main-summon-slot", "main", 200], ["#summon-grid", "grid", 210], ["#sub-summon-grid", "sub", 240],
  ]) {
    await click(selector + " .weapon-choice");
    const field = find("#summon-search");
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(field, "ゼピュロス");
    field.dispatchEvent(new window.Event("input", { bubbles: true }));
    await wait(() => document.querySelectorAll("#summon-results button").length === 1);
    await click("#summon-results button");
    await click(selector + " .slot-settings");
    const equipped = () => request.deckConfig.summons.find(s => s.position === position && s.summonId === "2040098000");
    const choose = label => changeStage(label, find("#equipment-strengthening select"));
    choose("5凸（Lv200）");
    await wait(() => equipped().uncapLevel === 5);
    assert.equal(equipped().uncapLevel, 5);
    assert.equal(subText(), "なし");
    changeStage(stages[(level - 200) / 10], find("#equipment-strengthening select"));
    await wait(() => equipped().level === level && equipped().uncapLevel === 6);
    const unlocked = (level - 200) / 10 + 1;
    assert.equal(equipped().transcendenceStage, unlocked);
    assert.match(subText(), unlocked === 5 ? /風属性攻撃力が20%.*HPが20%/ : /風属性攻撃力が10%.*HPが10%/);
    assert.equal(find("#equipment-strengthening select").value, "stage-" + unlocked);
    const levelInput = find('#equipment-strengthening input[min="' + level + '"]');
    assert.equal(levelInput.max, String(level + 10));
    if (position === "main") {
      assert.match(callText(), /8倍/);
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(levelInput, "210");
      levelInput.dispatchEvent(new window.Event("input", { bubbles: true }));
      levelInput.dispatchEvent(new window.FocusEvent("focusout", { bubbles: true }));
      await wait(() => equipped().level === 210);
      assert.equal(equipped().transcendenceStage, 1);
      choose(stages[1]);
      await wait(() => equipped().transcendenceStage === 2);
      assert.equal(equipped().level, 210);
      assert.equal(equipped().transcendenceStage, 2);
      choose("5凸（Lv200）");
      await wait(() => equipped().uncapLevel === 5);
      choose(stages[0]);
      await wait(() => equipped().transcendenceStage === 1);
      assert.equal(equipped().level, 200);
    }
    assert.equal(equipped().uncapLevel, 6);
    assert.equal(equipped().level, level);
    assert.ok(equipped().attackOverride >= 3653 && equipped().attackOverride < 4121);
    setSummonNumber('input[max="99"]', 9);
    await wait(() => equipped().plusMark === 9);
    await closeSettings();
  }
  const savedSummons = structuredClone(request.deckConfig.summons);
  await click("#save-profile");
  if (find("#formation-confirm[open]")) await click("#formation-confirm-action");
  await click("#reset-formation");
  await click("#formation-confirm-action");
  await click("#open-profiles");
  await click("#load-profile");
  assert.equal(request.supportSummon.level, undefined);
  assert.equal(request.supportSummon.transcendenceStage, 2);
  assert.equal(request.supportSummon.uncapLevel, 6);
  assert.deepEqual(request.deckConfig.summons, savedSummons);
  assert.equal(find("#deck-state").classList.contains("error-text"), false, find("#deck-state").textContent);
  assert.deepEqual(errors, []);
});
