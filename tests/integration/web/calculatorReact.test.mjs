import assert from "node:assert/strict";
import test from "node:test";
import { windExample } from "../../../apps/web/battle/windExample.js";
import { createCalculatorFormation, serializeCalculatorFormation } from "../../../packages/storage/calculatorStateStorage.js";
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";
import { createSelectableJobCatalog } from "../../../packages/calculator/catalog/jobCatalogView.js";
import { createSelectableCharacterCatalog } from "../../../packages/calculator/character/characterCatalogView.js";
import { createSelectableWeaponCatalog } from "../../../packages/calculator/weapon/weaponCatalogView.js";
import { createJobFallbackWeaponCatalogView } from "../../../packages/calculator/catalog/jobFallbackWeaponCatalog.js";
import { createSelectableSummonCatalog } from "../../../packages/calculator/summon/summonCatalogView.js";
import { calculateNormalAttackFromRequest } from "../../../packages/calculator/damage/normal/normalAttackCalculationRequest.js";

// Exercise the shipped React bundle with in-memory storage and local fixtures only.
test("calculator bundle edits a party, recalculates and preserves independent slot changes", async (t) => {
  const dom = new JSDOM('<div id="calculator"></div>', { url: "https://calculator.invalid/", pretendToBeVisual: true });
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
    Node: window.Node,
    CustomEvent: window.CustomEvent,
    requestAnimationFrame: window.requestAnimationFrame,
    cancelAnimationFrame: window.cancelAnimationFrame,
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
  assert.equal(find(".result-pane .result-heading"), null);
  assert.equal(find(".prediction-group .calculate-button").form, find("#calculator-form"));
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
  assert.equal(battle.nextElementSibling, damage);
  assert.equal(damage.nextElementSibling, find(".actor-tabs"));
  assert.equal(battle.open, false);
  assert.equal(damage.open, false);
  await click("#battle-conditions-panel summary");
  assert.equal(battle.open, true);
  const enemyImage = () => find("#battle-conditions-panel .enemy-thumbnail");
  const changeEnemy = (selector, value) => {
    const select = find(selector);
    select.value = value;
    select.dispatchEvent(new window.Event("change", { bubbles: true }));
  };
  changeEnemy("#enemy-preset", "used-training-dummy");
  for (const code of ["2", "3", "4", "5", "6", "7", "1"]) {
    changeEnemy("#enemy-element", code);
    await wait(() => enemyImage()?.getAttribute("src") === "/images/enemy/training-dummy-" + code + ".png");
  }
  const trials = find('#enemy-preset optgroup[label="トライアルバトル"]');
  assert.equal(trials.children.length, 7);
  changeEnemy("#enemy-element", "7");
  changeEnemy("#enemy-preset", "training-turret-alpha");
  await wait(() => find("#turret-random") && find("#enemy-element").value === "1");
  assert.equal(find('#enemy-element option[value="7"]'), null);
  for (const code of ["1", "2", "3", "4", "5", "6"]) {
    changeEnemy("#enemy-element", code);
    await wait(() => enemyImage()?.getAttribute("src") === "/images/enemy/thumb_9903" + code + ".png");
  }
  await click("#turret-random");
  assert.equal(enemyImage().getAttribute("src"), "/images/enemy/thumb_99037.png");
  assert.equal(find("#enemy-element").value, "6");
  changeEnemy("#enemy-preset", "training-turret-beta");
  await wait(() => enemyImage()?.getAttribute("src") === "/images/enemy/thumb_99036.png");
  assert.equal(find("#turret-random").checked, false);
  changeEnemy("#enemy-preset", "swarm-training-dummy");
  await wait(() => enemyImage()?.getAttribute("src") === "/images/enemy/training-dummy-6.png");
  assert.ok(find('#enemy-element option[value="7"]'));
  const hell = find('#enemy-preset optgroup[label="古戦場HELL木人"]');
  assert.deepEqual(Array.from(hell.children, option => option.textContent),
    ["90HELL木人", "95HELL木人", "100HELL木人", "150HELL木人", "200HELL木人", "250HELL木人"]);
  const hellStats = [
    [50_000_000, 14], [131_250_000, 15], [288_750_000, 15],
    [288_750_000, 25], [877_800_000, 25], [2_326_170_000, 25],
  ];
  for (const [index, option] of Array.from(hell.children).entries()) {
    const [hp, defense] = hellStats[index];
    changeEnemy("#enemy-preset", option.value);
    await wait(() => find("#enemy-name").value === option.textContent);
    assert.equal(find("#enemy-element").value, "6");
    assert.equal(enemyImage().getAttribute("src"), "/images/enemy/training-dummy-6.png");
    await wait(() => request.enemy.name === option.textContent);
    assert.equal(find("#enemy-defense").value, String(defense));
    assert.equal(request.enemy.defense, defense);
    assert.equal(request.enemy.maxHp, hp);
    assert.ok(find(".trial-target").textContent.includes(hp.toLocaleString("ja-JP")));
  }
  const manifest = new URL("../../../knowledge/_image/enemy/manifest.json", import.meta.url);
  const bosses = JSON.parse(await readFile(manifest, "utf8")).images.filter(image => image.name);
  assert.equal(document.querySelectorAll("#enemy-preset optgroup option").length, bosses.length + trials.children.length + hell.children.length);
  for (const { name, elementCode: code, elementCodes, localPath } of bosses) {
    const id = localPath.split("/").at(-1).replace(".png", "");
    const previous = find("#enemy-element").value;
    changeEnemy("#enemy-preset", id);
    await wait(() => enemyImage()?.getAttribute("src") === "/images/enemy/" + id + ".png");
    assert.equal(find("#enemy-name").value, name);
    assert.equal(find("#enemy-element").value, elementCodes?.includes(previous) ? previous : code);
    for (const element of elementCodes ?? []) {
      changeEnemy("#enemy-element", element);
      await wait(() => find("#enemy-element").value === element);
      assert.equal(find("#enemy-preset").value, id);
      assert.equal(enemyImage().getAttribute("src"), "/images/enemy/" + id + ".png");
    }
  }
  changeEnemy("#enemy-preset", "300441");
  await wait(() => find("#enemy-element").value === "4");
  changeEnemy("#enemy-element", "1");
  await wait(() => !enemyImage());
  assert.equal(find("#enemy-preset").value, "custom");
  assert.equal(request.enemy.maxHp, undefined);
  changeEnemy("#enemy-preset", "old-training-dummy");
  await wait(() => find("#enemy-name").value === "オールド・木人");
  assert.equal(enemyImage().getAttribute("src"), "/images/enemy/training-dummy-1.png");
  await wait(() => request.enemy.defense === 10 && !find(".calculate-button").disabled);
  const initialDamage = find("#body-expected").textContent;
  const setDefense = async (value) => {
    const input = find("#enemy-defense");
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(input, value);
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
    input.dispatchEvent(new window.FocusEvent("focusout", { bubbles: true }));
    await wait(() => request.enemy.defense === Number(value) && !find(".calculate-button").disabled);
  };
  changeEnemy("#enemy-preset", "hell-training-dummy-90");
  await wait(() => request.enemy.name === "90HELL木人");
  assert.match(find(".trial-target").textContent, /残HP25%以下で防御値13/);
  await setDefense("17");
  assert.equal(request.enemy.maxHp, 50_000_000);
  assert.match(find(".trial-target").textContent, /手入力を優先/);
  changeEnemy("#enemy-preset", "old-training-dummy");
  await wait(() => request.enemy.name === "オールド・木人");
  assert.equal(request.enemy.maxHp, undefined);
  await wait(() => !find(".calculate-button").disabled && find("#body-expected").textContent === initialDamage);
  await setDefense("20");
  await wait(() => find("#body-expected").textContent !== initialDamage);
  const enemyElement = find("#enemy-element");
  enemyElement.value = "2";
  enemyElement.dispatchEvent(new window.Event("change", { bubbles: true }));
  await click("#battle-conditions-panel summary");
  assert.equal(battle.open, false);
  assert.equal(battle.querySelector(".condition-values").textContent, "敵属性 水・防御値 20");
  await click("#damage-conditions-panel summary");
  assert.equal(damage.open, true);
  assert.equal(battle.open, false);
  const hpSlider = find("#protagonist-hp-percent");
  const setHp = (value) => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(hpSlider, value);
    hpSlider.dispatchEvent(new window.Event("input", { bubbles: true }));
  };
  setHp("65");
  await click("#damage-conditions-panel summary");
  assert.equal(damage.querySelector(".condition-values").textContent, "現在HP 65%");
  await click("#damage-conditions-panel summary");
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
  await click("#result-drawer .prediction-group .calculate-button");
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
  const checkProficiency = async (first, second) => {
    assert.equal(find(".lb-import"), null);
    for (const id of [22, 30, 64, 23, 31, 65, 83, 97]) {
      const icon = find('[data-lb-id="' + id + '"] img');
      assert.equal(icon.getAttribute("src"), "/images/lb/" + id + ".png");
      icon.dispatchEvent(new window.Event("error"));
    }
    await wait(() => find('[data-lb-id="22"] svg'));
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
  const paladin = [...document.querySelectorAll("#job-results .catalog-weapon-name")]
    .findIndex(node => node.textContent === "パラディン");
  assert.ok(paladin >= 0);
  await click(`#job-results button:nth-child(${paladin + 1})`);
  await click(".job-choice", true);
  const shields = find('#protagonist-strengthening [aria-label="所持盾数"]');
  assert.equal(shields.value, "0");
  shields.value = "16";
  shields.dispatchEvent(new window.FocusEvent("focusout", { bubbles: true }));
  await wait(() => request.deckConfig.protagonist.shieldCount === 16);
  await click("dialog[open] .icon-button");
  await click(".job-choice");
  const commander = [...document.querySelectorAll("#job-results .catalog-weapon-name")]
    .findIndex(node => node.textContent === "シールドスウォーン");
  assert.ok(commander >= 0);
  await click(`#job-results button:nth-child(${commander + 1})`);
  await click(".job-choice", true);
  assert.equal(find('#protagonist-strengthening [aria-label="所持盾数"]').value, "16");
  await click("dialog[open] .icon-button");
  await click(".job-choice");
  const assassin = [...document.querySelectorAll("#job-results .catalog-weapon-name")]
    .findIndex(node => node.textContent === "アサシン");
  assert.ok(assassin >= 0);
  await click(`#job-results button:nth-child(${assassin + 1})`);
  await click(".job-choice", true);
  await checkProficiency("dagger", "dagger");
  assert.equal(find('#protagonist-strengthening [aria-label="所持盾数"]'), null);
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
  await checkProficiency("broad-sword", "battle-axe");
  assert.match(find('[data-lb-id="27"] select').options[3].textContent, /5%/);
  assert.match(find('[data-lb-id="83"]').title, /剣 \/ 斧/);
  for (const group of [2, 3, 5, 9]) assert.ok(find('[data-limit-bonus-group="' + group + '"] .limit-bonus-status.connected'));
  assert.match(find('[data-lb-id="6"]').title, /モードゲージ/);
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
  const weaponSearch = find("#weapon-search");
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(weaponSearch, "1040600500");
  weaponSearch.dispatchEvent(new window.Event("input", { bubbles: true }));
  await wait(() => find("#weapon-results button")?.textContent.includes("ティアマトガントレ・マグナ"));
  await click("#weapon-results button");
  await click("#weapon-grid button");
  assert.ok(find("#weapon-picker[open]"));
  await click("#close-picker");
  await click("#weapon-grid .slot-settings");
  assert.ok(find("#equipment-strengthening[open]"));
  for (const [max, value] of [["3.5", "2"], ["2", "1"]]) {
    const field = find('#equipment-strengthening input[max="' + max + '"]');
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(field, value);
    field.dispatchEvent(new window.Event("input", { bubbles: true }));
    field.dispatchEvent(new window.FocusEvent("focusout", { bubbles: true }));
    await wait(() => field.value === value);
  }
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
  await click('#character-rarity-filters [data-rarity="R"]');
  await click("#character-results button");
  assert.equal(find("#front-character-grid .character-level").textContent, "Lv50");
  assert.equal(find("#front-character-grid .uncap-stars").title, "3凸");
  assert.equal(find("#front-character-grid .card-hp").textContent, "—");
  await click("#front-character-grid button", true);
  assert.ok(find("#character-strengthening[open]"));
  const uncap = '#character-strengthening select[data-character-field="uncapLevel"]';
  const level = '#character-strengthening select[data-character-field="level"]';
  const statMode = '#character-strengthening select[aria-label$="HP・ATK計算"]';
  assert.deepEqual([...find(statMode).options].map(o => o.textContent), ["自動算出", "任意入力"]);
  assert.equal(find(statMode).options[0].disabled, true);
  changeEnemy(uncap, "0");
  await wait(() => request.deckConfig.characters[0].level === 20);
  assert.equal(find(level).options.length, 20);
  changeEnemy(uncap, "3");
  await wait(() => request.deckConfig.characters[0].level === 50);
  changeEnemy(level, "45");
  await wait(() => request.deckConfig.characters[0].level === 45);
  for (const [selector, value] of [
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
    assert.equal(find(grid + " .character-level").textContent, "Lv45");
    assert.equal(find(grid + " .uncap-stars").textContent, "★★★");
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
  const movedFist = request.deckConfig.weapons.find(w => w.slot === 3);
  assert.deepEqual([movedFist.axAttackPercent, movedFist.axAbilityCapPercent], [2,1]);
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
  changeEnemy("#enemy-preset", "hell-training-dummy-250");
  changeEnemy("#enemy-element", "3");
  await wait(() => request.enemy.name === "250HELL木人" &&
    enemyImage()?.getAttribute("src") === "/images/enemy/training-dummy-3.png");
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
  assert.equal(find("#enemy-preset").value, "hell-training-dummy-250");
  assert.equal(request.enemy.maxHp, 2_326_170_000);
  assert.equal(request.enemy.defense, 25);
  assert.equal(find("#enemy-element").value, "3");
  assert.equal(enemyImage().getAttribute("src"), "/images/enemy/training-dummy-3.png");
  assert.equal(request.deckConfig.characters.length, 1);
  assert.equal(request.deckConfig.characters[0].uncapLevel, 3);
  assert.equal(find("#back-character-grid .uncap-stars").textContent, "★★★");
  await click("#complete-all-jobs");
  assert.ok(request.deckConfig.protagonist.completedJobIds.length > 0);
  const summary = find("#job-completion-summary");
  for (const label of ["ダメージ上限", "弱体成功率", "弱体耐性", "回復力", "OD中被ダメ軽減", "回避率"]) {
    assert.ok([...summary.querySelectorAll(".connected")].some(node => node.textContent.startsWith(label + " +")), label);
  }
  assert.equal(summary.querySelector(".pending"), null);
  await click("#clear-completed-jobs");
  assert.equal(request.deckConfig.protagonist.completedJobIds.length, 0);
  assert.equal(summary.querySelector("span"), null);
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
  const previousDefense = find("#enemy-defense").value;
  changeEnemy("#enemy-preset", "300441");
  await wait(() => request.enemy.name === "ティアマト・マグナHL");
  assert.equal(find("#enemy-defense").value, previousDefense);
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
  assert.equal(find("#enemy-preset").value, "300441");
  assert.equal(enemyImage().getAttribute("src"), "/images/enemy/300441.png");
  assert.equal(find("#deck-state").classList.contains("error-text"), false, find("#deck-state").textContent);
  // A new bundle instance reads the same browser autosaves after F5.
  const rename = (kind, value) => {
    const input = find("#" + kind + "-name");
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(input, value);
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  };
  rename("profile", "検証編成(風)_1");
  await click("#save-profile");
  rename("setting", "setting_1");
  await click("#save-setting");
  assert.ok(profiles.has("formations-検証編成(風)_1"));
  assert.ok(profiles.has("settings-setting_1"));
  document.body.innerHTML = '<div id="calculator"></div>';
  await import("../../../dist/calculator-ui/app.js?reload");
  await wait(() => find("#save-profile") && !find("#save-profile").disabled && !find("#save-setting").disabled);
  const checkNames = (formation, setting) => {
    assert.equal(find("#profile-name").value, formation);
    assert.equal(find("#setting-name").value, setting);
  };
  checkNames("検証編成(風)_1", "setting_1");
  await click("#reset-formation");
  await click("#formation-confirm button[value=cancel]");
  checkNames("検証編成(風)_1", "setting_1");
  await click("#reset-formation");
  await click("#formation-confirm-action");
  checkNames("party_2", "setting_1");
  await click("#reset-setting");
  await click("#formation-confirm-action");
  checkNames("party_2", "setting_2");

  const wind = windExample("?example=rhomphaia-on").setup.request;
  // Older profiles contain attack totals only. Preserve them when opening a board.
  for (const member of wind.deckConfig.characters) delete member.limitBonuses.attackLevels;
  profiles.set("formations-wind", serializeCalculatorFormation(createCalculatorFormation(wind)));
  await click("#open-profiles");
  changeEnemy("#profile-select", "wind");
  await click("#load-profile");
  await wait(() => find("#actor-tab-3") && !find(".calculate-button").disabled);
  await click('#front-character-grid [aria-label="前衛1のキャラクターを選択"]', true);
  const nodes = () => [...document.querySelectorAll("#character-strengthening .limit-bonus-grid select")];
  const stars = () => nodes().map(node => Number(node.value));
  const checkBonusHelp = () => {
    const help = find(".character-lb .lb-help").textContent;
    assert.match(help, /通常は★18まで.*久遠の指輪で＋10（★28まで）/);
    assert.doesNotMatch(help, /ケージ|制限しません/);
    const headings = document.querySelectorAll("#character-strengthening-fields > .character-column > section > .limit-bonus-heading > h3");
    assert.deepEqual([...headings].map(node => node.textContent), ["基本情報", "リミットボーナス", "フルオート", "覚醒", "指輪", "耳飾り", "アーティファクト（AF）"]);
  };
  assert.match(find(".lb-support-note").textContent, /サポアビ.*再使用間隔/);
  checkBonusHelp();
  const anilaAuto = '[data-auto-key="3040288000/2"]';
  assert.equal(find(anilaAuto).checked, true);
  await click(anilaAuto);
  assert.equal(find(anilaAuto).checked, false);
  await click(anilaAuto);
  assert.deepEqual(stars(), [0,0,0,1,0, 3,0,0,0,0, 3,3,3,0,0]);
  assert.equal(find('#character-strengthening [aria-label$="LB攻撃力合計"]'), null);
  const anila = () => request.deckConfig.characters[0];
  const enhancement = label => '#character-strengthening select[aria-label$="' + label + '"]';
  assert.equal(find(uncap).options.length, 5);
  assert.equal(find(statMode).value, "auto");
  changeEnemy(level, "79");
  await wait(() => anila().level === 79 && anila().displayedStatMode === "manual");
  assert.equal(find(statMode).options[0].disabled, true);
  assert.equal(find('[data-character-field="hpOverride"]').value, "");
  changeEnemy(level, "80");
  await wait(() => anila().displayedStatMode === "auto");
  assert.equal(find(enhancement("指輪攻撃力")).options.length, 11);
  changeEnemy(enhancement("指輪攻撃力"), "3000");
  await wait(() => anila().mastery.ring.find(item => item.name === "HP").value === 1500);
  assert.equal(find(enhancement("指輪HP")).value, "1500");
  changeEnemy(enhancement("指輪HP"), "900");
  await wait(() => anila().mastery.ring.find(item => item.name === "攻撃力").value === 1800);
  assert.equal(find(enhancement("指輪の追加効果B")).value, "渾身");
  assert.equal(find(enhancement("指輪の追加効果C")).value, "回復性能");
  assert.equal(find(enhancement("耳飾りの効果量")).value, "20000");
  changeEnemy(enhancement("覚醒タイプ"), "3");
  await wait(() => anila().awakening.formCode === "3");
  assert.equal(anila().awakening.level, 10);
  changeEnemy(enhancement("覚醒タイプ"), "4");
  await wait(() => anila().awakening.formCode === "4");
  changeEnemy(enhancement("耳飾りの効果量"), "22000");
  await wait(() => anila().mastery.earring[0].value === 22000);
  assert.equal(anila().mastery.earring[0].bonusId, "140008");
  changeEnemy(enhancement("指輪の追加効果C"), "防御");
  await wait(() => anila().mastery.ring.some(b => b.name === "防御"));
  assert.equal(anila().mastery.ring.length, 4);
  assert.equal(anila().mastery.ring.find(b => b.name === "渾身").value, 10);
  changeEnemy(enhancement("耳飾り"), "");
  await wait(() => !anila().mastery.earring.length);
  assert.equal(anila().mastery.ring.length, 4);
  const afSlots = () => anila().artifact?.skills ?? [];
  const probes = ["attack_power", "normal_attack_supplemental_damage", "battle_start_random_buffs"];
  for (const [index, group] of [0, 0, 1, 2].entries()) {
    const picker = find(enhancement("AF" + (index + 1) + "枠目のスキル"));
    assert.equal(picker.querySelectorAll("optgroup").length, 1);
    assert.deepEqual([...picker.options].map(o => o.value).filter(v => probes.includes(v)), [probes[group]]);
  }
  changeEnemy(enhancement("AF3枠目のスキル"), "hp_up_defense_down_70");
  await wait(() => afSlots()[0]?.effectValue === "+8.8%");
  await wait(() => find("#character-strengthening-fields").textContent.includes("AF最大HP +8.8%"));
  assert.doesNotMatch(find(enhancement("AF3枠目のスキル")).closest(".af-skill-row").textContent, /保存のみ/);
  changeEnemy(enhancement("AF3枠目のスキル"), "normal_attack_supplemental_damage");
  await wait(() => afSlots()[0]?.slot === 3 && afSlots()[0].effectValue === "+8800");
  assert.equal(afSlots()[0].effectValue, "+8800");
  changeEnemy(enhancement("AF3枠目の効果量"), "+20000");
  await wait(() => afSlots()[0]?.effectValue === "+20000");
  changeEnemy(enhancement("AF1枠目のスキル"), "attack_power");
  await wait(() => afSlots().length === 2);
  changeEnemy(enhancement("AFのスキル構成"), "幻麗の玉石");
  await wait(() => afSlots().length === 4);
  assert.deepEqual(afSlots().map(s => s.slot), [1, 2, 3, 4]);
  assert.ok(afSlots().every(s => s.effectValue === "幻麗の玉石"));
  changeEnemy(enhancement("AFのスキル構成"), "");
  await wait(() => afSlots().length === 2);
  await click('[aria-label="AF1枠目を解除"]');
  await wait(() => afSlots().length === 1);
  assert.equal(afSlots()[0].slot, 3);
  assert.equal(afSlots()[0].effectValue, "+20000");
  await click('[aria-label="AF3枠目を解除"]');
  await wait(() => afSlots().length === 0);
  const attack = '#character-strengthening select[aria-label="攻撃力 1"]';
  changeEnemy(attack, "2");
  await wait(() => request.deckConfig.characters[0].limitBonuses?.attackFlatBonus === 1800);
  assert.deepEqual(request.deckConfig.characters[0].limitBonuses.attackLevels, [2, 3]);
  changeEnemy(attack, "0");
  await wait(() => request.deckConfig.characters[0].limitBonuses?.attackFlatBonus === 1000);
  const hpNode = '#character-strengthening select[aria-label="HP"]';
  changeEnemy(hpNode, "1");
  await wait(() => request.deckConfig.characters[0].limitBonuses?.hpFlatBonus === 250);
  changeEnemy(hpNode, "0");
  await wait(() => request.deckConfig.characters[0].limitBonuses?.hpFlatBonus === 0);
  const defenseLb = '#character-strengthening select[aria-label="防御力 2"]';
  assert.equal(find(defenseLb).closest("[data-storage-only]"), null);
  changeEnemy(defenseLb, "2");
  await wait(() => request.deckConfig.characters[0].limitBonuses?.defenseLevels?.[1] === 2);
  assert.deepEqual(request.deckConfig.characters[0].limitBonuses.defenseLevels, [0, 2]);
  const supportLb = '#character-strengthening select[aria-label="サポートアビリティ"]';
  for (const stars of [1, 2, 3, 0]) {
    changeEnemy(supportLb, String(stars));
    await wait(() => request.deckConfig.characters[0].limitBonuses?.supportLevel === stars);
    assert.equal(Boolean(find(supportLb).closest("[data-storage-only]")), stars === 1 || stars === 2);
  }
  const odLb = '#character-strengthening select[aria-label="対オーバードライブ時攻撃"]';
  assert.equal(find(odLb).value, "1");
  changeEnemy(odLb, "2");
  await wait(() => request.deckConfig.characters[0].limitBonuses?.overdriveAttackLevel === 2);
  changeEnemy(odLb, "1");
  await wait(() => request.deckConfig.characters[0].limitBonuses?.overdriveAttackLevel === 1);
  const taLb = '#character-strengthening select[aria-label="トリプルアタック確率"]';
  assert.equal(find(taLb).value, "3");
  changeEnemy(taLb, "1");
  await wait(() => request.deckConfig.characters[0].limitBonuses?.tripleAttackLevel === 1);
  changeEnemy(taLb, "3");
  await wait(() => request.deckConfig.characters[0].limitBonuses?.tripleAttackLevel === 3);
  const icon = find(".character-lb .lb-local img");
  assert.equal(icon.getAttribute("src"), "/images/lb/1.png");
  icon.dispatchEvent(new window.Event("error"));
  await wait(() => find(".character-lb .lb-art svg"));
  assert.equal(find(".character-lb .lb-import"), null);
  assert.equal(anila().limitBonuses.tripleAttackLevel, 3);
  await click("dialog[open] .icon-button");
  changeEnemy("#enemy-od", "1");
  await wait(() => request.battleEffects?.enemyInOverdrive);
  changeEnemy("#enemy-od", "none");
  await wait(() => request.enemy.hasModeGauge === false && !request.battleEffects?.enemyInOverdrive);
  changeEnemy("#enemy-od", "");
  await wait(() => request.enemy.hasModeGauge === undefined && !request.battleEffects?.enemyInOverdrive);
  await click('#front-character-grid [aria-label="前衛2のキャラクターを選択"]', true);
  assert.deepEqual(stars(), [3,0,0,0,0, 3,0,0,3,0, 0,3,3,3,0]);
  const capLb = '#character-strengthening select[aria-label="アビダメ上限"]';
  assert.equal(find(capLb).value, "3");
  changeEnemy(capLb, "2");
  await wait(() => request.deckConfig.characters[1].limitBonuses?.abilityCapLevels?.[0] === 2);
  changeEnemy(capLb, "3");
  await wait(() => request.deckConfig.characters[1].limitBonuses?.abilityCapLevels?.[0] === 3);
  const secondCritical = '#character-strengthening select[aria-label="クリティカル 2"]';
  assert.equal(find(secondCritical).value, "3");
  changeEnemy(secondCritical, "0");
  await wait(() => request.deckConfig.characters[1].limitBonuses?.criticalLevels?.[1] === 0);
  assert.deepEqual(request.deckConfig.characters[1].limitBonuses.criticalLevels, [3, 0]);
  changeEnemy(secondCritical, "3");
  await wait(() => request.deckConfig.characters[1].limitBonuses?.criticalLevels?.[1] === 3);
  await click("dialog[open] .icon-button");
  await click('#front-character-grid [aria-label="前衛3のキャラクターを選択"]', true);
  assert.deepEqual(stars(), [1,0,3,3,0, 1,0,0,3,0, 1,3,3,0,0]);
  const enmity = '#character-strengthening select[aria-label="背水"]';
  assert.equal(find(enmity).value, "3");
  assert.equal(find('#character-strengthening select[aria-label="クリティカル 3"]').value, "3");
  assert.equal(find(capLb), null);
  changeEnemy(enmity, "0");
  await wait(() => request.deckConfig.characters[2].limitBonuses?.enmityLevel === 0);
  changeEnemy(enmity, "3");
  await wait(() => request.deckConfig.characters[2].limitBonuses?.enmityLevel === 3);
  await click("dialog[open] .icon-button");
  const originalPrediction = find("#game-normal-prediction").textContent;
  const notices = find("#notice-panel");
  assert.equal(notices.open, false);
  assert.equal(notices.querySelector("summary").textContent, "確認事項（" + notices.querySelectorAll("li").length + "件）");
  await click("#notice-panel summary");
  assert.equal(notices.open, true);
  const sharedConditions = find("#damage-conditions-panel");
  sharedConditions.open = true;
  assert.ok(find('.actor-tabs [data-variant="browser"] #actor-tab-0'));
  assert.equal(find("#actor-tab-0").getAttribute("aria-selected"), "true");
  for (const [slot, attack, hp] of [[1, "29,943", "4,684"], [2, "32,153", "4,648"], [3, "32,868", "4,434"]]) {
    if (slot === 1) await click("#actor-tab-1");
    else {
      const previous = find("#actor-tab-" + (slot - 1));
      previous.focus();
      previous.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    }
    await wait(() => find('[data-character-result="' + slot + '"]') && find("[data-character-damage]"));
    assert.equal(find("#actor-tab-" + slot).getAttribute("aria-selected"), "true");
    assert.equal(find("#actor-results").parentElement.id, find("#actor-tab-" + slot).getAttribute("aria-controls"));
    assert.equal(find("#actor-results").parentElement.getAttribute("aria-labelledby"), "actor-tab-" + slot);
    assert.equal(find("#game-normal-prediction"), null);
    assert.equal(find("#damage-conditions-panel"), sharedConditions);
    assert.equal(sharedConditions.open, true);
    assert.equal(find("[data-character-result] .calculate-button").form, find("#calculator-form"));
    assert.equal(find(".character-breakdown tfoot td").textContent, attack);
    assert.equal(find(".character-breakdown tfoot td:last-child").textContent, hp);
    assert.equal(request.attacker.characterSlot, slot);
  }
  const sharedHp = find("#protagonist-hp-percent");
  const fullHpDamage = find("[data-character-damage]").textContent;
  for (const value of ["65", "100"]) {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(sharedHp, value);
    sharedHp.dispatchEvent(new window.Event("input", { bubbles: true }));
    await click("[data-character-result] .calculate-button");
    await wait(() => request.attacker?.currentHpPercent === Number(value) && find("[data-character-damage]"));
    assert.equal(request.attacker.characterSlot, 3);
    assert.match(find("#actor-results").textContent, new RegExp("HP" + value + "%・アビリティ未使用"));
    assert.equal(find("[data-character-damage]").textContent === fullHpDamage, value === "100");
  }
  await click("#actor-tab-0");
  assert.equal(find("#game-normal-prediction").textContent, originalPrediction);
  await click("#actor-tab-2");
  await click(".character-environment summary");
  await wait(() => find("#favorite-character"));
  changeEnemy("#favorite-character", "3040261000");
  await wait(() => find(".character-breakdown tfoot td")?.textContent === "32,403");
  assert.equal(find(".character-breakdown tfoot td:last-child").textContent, "4,748");
  assert.match(find(".character-breakdown").textContent, /お気に入りキャラ/);
  await click(".character-environment + .character-environment summary");
  await wait(() => find("#cross-fate-26030"));
  await click("#cross-fate-26030");
  await wait(() => request.deckConfig.protagonist.characterBonuses?.completedCrossFateIds?.includes("26030"));
  assert.equal(find('[data-character-summary-slot="1"] .card-attack').textContent, "29,943");
  await click("#reset-setting");
  await click("#formation-confirm-action");
  await wait(() => find(".character-breakdown tfoot td")?.textContent === "32,153");
  assert.equal(find("#favorite-character").value, "");
  assert.equal(find("#cross-fate-26030").checked, false);

  await click('#front-character-grid [aria-label="前衛1のキャラクターを選択"]', true);
  const resetSection = title => click('#character-strengthening [aria-label="' + title + 'をリセット"]');
  changeEnemy(enhancement("耳飾り"), "トリプルアタック確率");
  await wait(() => anila().mastery.earring.length === 1);
  changeEnemy(enhancement("AF3枠目のスキル"), "normal_attack_supplemental_damage");
  await wait(() => afSlots().length === 1);
  changeEnemy(enhancement("AFのスキル構成"), "幻麗の玉石");
  await wait(() => afSlots().length === 4);
  const others = structuredClone(request.deckConfig.characters.slice(1));
  await resetSection("アーティファクト（AF）");
  await wait(() => afSlots().length === 0);
  assert.equal(find(enhancement("AFのスキル構成")).value, "");
  assert.equal(find(enhancement("AF3枠目のスキル")).value, "");
  changeEnemy(enhancement("HP・ATK計算"), "manual");
  await wait(() => anila().displayedStatMode === "manual");
  await resetSection("基本情報");
  await wait(() => anila().displayedStatMode === "auto");
  assert.equal(anila().level, 80);
  assert.equal(anila().plusMark, 0);
  assert.equal(anila().uncapLevel, 4);
  assert.equal(anila().awakening.level, 10);
  await resetSection("覚醒");
  await wait(() => !anila().awakening);
  assert.equal(find(enhancement("覚醒Lv")).value, "1");
  assert.equal(find(enhancement("覚醒タイプ")).value, "1");
  assert.equal(anila().mastery.ring.length, 4);
  const perpetuity = '#character-strengthening .character-mastery input[type="checkbox"]';
  if (!find(perpetuity).checked) await click(perpetuity);
  await wait(() => anila().perpetuityRing);
  await resetSection("指輪");
  await wait(() => !anila().mastery.ring.length && !anila().perpetuityRing);
  assert.equal(anila().mastery.earring.length, 1);
  await resetSection("耳飾り");
  await wait(() => !anila().mastery.earring.length);
  assert.equal(anila().limitBonuses.tripleAttackLevel, 3);
  await resetSection("リミットボーナス");
  await wait(() => !anila().limitBonuses?.tripleAttackLevel);
  assert.ok(stars().every(level => level === 0));
  assert.deepEqual(request.deckConfig.characters.slice(1), others);
  await click("dialog[open] .icon-button");
  await click("#reset-formation");
  await click("#formation-confirm-action");
  await wait(() => !find("#actor-tab-2") && find("#game-normal-prediction"));
  assert.equal(find("#actor-tab-0").getAttribute("aria-selected"), "true");
  const dark = structuredClone(wind);
  dark.deckConfig.characters = [{ slot: 1, position: "front", characterId: "dark-ssr-ilsa-yukata",
    level: 80, elementCode: "6", limitBonuses: { criticalLevels: [1, 0, 3], elementAttackLevels: [2, 1] } }];
  profiles.set("formations-dark", serializeCalculatorFormation(createCalculatorFormation(dark)));
  await click("#open-profiles");
  changeEnemy("#profile-select", "dark");
  await click("#load-profile");
  await wait(() => anila().characterId === "dark-ssr-ilsa-yukata");
  await click("#front-character-grid button", true);
  assert.deepEqual(stars(), [0,0,1,0,0, 0,0,0,2,0, 0,0,3,1,0]);
  assert.match(nodes()[2].closest("label").title, /枠ごとに抽選/);
  assert.match(nodes()[3].closest("label").title, /戦闘時の奥義/);
  assert.ok(nodes()[14].closest("label").hasAttribute("data-storage-only"));
  changeEnemy('#character-strengthening select[aria-label="クリティカル確率（8枠目）"]', "2");
  await wait(() => anila().limitBonuses?.slotLevels?.[7] === 2);
  await click("dialog[open] .icon-button");
  await click("#front-character-grid button", true);
  assert.deepEqual(stars(), [0,0,1,0,0, 0,0,2,2,0, 0,0,3,1,0]);
  await click("dialog[open] .icon-button");
  await click("#actor-tab-1");
  await wait(() => find("[data-character-lb-summary]")?.textContent.includes("闇属性攻撃力 +13%"));
  const yuel = structuredClone(wind);
  yuel.deckConfig.characters = [
    { slot: 1, position: "front", characterId: "fire-ssr-yuel-fire", level: 80, elementCode: "1",
      displayedStatMode: "beforeBonuses", statsBeforeBonuses: { attack: 12000, hp: 2000 } },
    { slot: 2, position: "front", characterId: "3040036000", level: 100, elementCode: "4" },
    { slot: 3, position: "front", characterId: "earth-ssr-caim-normal", level: 100, elementCode: "3",
      artifact: { skills: [{ slot: 3, skillId: "0", name: "攻撃力", effectValue: "+1320" }] } },
  ];
  profiles.set("formations-yuel", serializeCalculatorFormation(createCalculatorFormation(yuel)));
  await click("#open-profiles");
  changeEnemy("#profile-select", "yuel");
  await click("#load-profile");
  await wait(() => find("#actor-tab-1"));
  await click("#front-character-grid button", true);
  assert.equal(nodes().length, 15);
  checkBonusHelp();
  assert.ok(nodes().every(node => node.value === "0"));
  assert.equal(find(".character-lb .lb-import"), null);
  changeEnemy('#character-strengthening select[aria-label="攻撃力（1枠目）"]', "2");
  await wait(() => anila().limitBonuses?.slotLevels?.[0] === 2);
  assert.equal(anila().limitBonuses.attackFlatBonus, 800);
  for (let i = 1; i < 10; i++) {
    changeEnemy('.character-lb select[aria-label$="（' + (i + 1) + '枠目）"]', "3");
    await wait(() => request.deckConfig.characters[0].limitBonuses.slotLevels[i] === 3);
  }
  await click("dialog[open] .icon-button");
  await click("#front-character-grid button", true);
  assert.equal(nodes()[0].value, "2");
  assert.equal(stars().reduce((sum, level) => sum + level, 0), 29);
  await resetSection("リミットボーナス");
  await wait(() => !anila().limitBonuses?.slotLevels);
  assert.ok(stars().every(level => level === 0));
  assert.equal(anila().limitBonuses?.attackFlatBonus, undefined);
  assert.equal(find(uncap).options.length, 6);
  changeEnemy(uncap, "5");
  await wait(() => anila().level === 100 && anila().uncapLevel === 5);
  assert.equal(find(level).options[0].value, "100");
  assert.equal(find(statMode).value, "manual");
  assert.equal(anila().displayedStatMode, "beforeBonuses");
  await click("dialog[open] .icon-button");
  await click('#front-character-grid [aria-label="前衛2のキャラクターを選択"]', true);
  assert.equal(find(uncap).options.length, 11);
  assert.equal(find(uncap).options[10].textContent, "超越⑤（Lv150）");
  changeEnemy(uncap, "10");
  await wait(() => request.deckConfig.characters[1].level === 150);
  assert.equal(find(statMode).value, "auto");
  assert.equal(find('[data-character-field="hpOverride"]').readOnly, true);
  assert.match(nodes()[15].options[3].textContent, /10%/);
  assert.match(nodes()[18].options[3].textContent, /5%/);
  assert.match(nodes()[19].options[3].textContent, /150,000/);
  changeEnemy('.character-lb select[aria-label="ダメージ上限（16枠目）"]', "3");
  await wait(() => request.deckConfig.characters[1].limitBonuses?.slotLevels[15] === 3);
  changeEnemy('.character-lb select[aria-label="ダメージ上限（19枠目）"]', "3");
  await wait(() => request.deckConfig.characters[1].limitBonuses?.slotLevels[18] === 3);
  changeEnemy(level, "140");
  await wait(() => request.deckConfig.characters[1].level === 140 && request.deckConfig.characters[1].uncapLevel === 10);
  assert.equal(find(statMode).value, "manual");
  assert.equal(find(statMode).options[0].disabled, true);
  assert.equal(find('[data-character-field="hpOverride"]').value, "");
  assert.match(find(".character-basics").textContent, /Lv80・Lv100・Lv150/);
  await click("dialog[open] .icon-button");
  assert.equal(find('#front-character-grid article:nth-child(2) .uncap-stars').textContent, "超越⑤");
  await click("#actor-tab-2");
  await wait(() => find("[data-character-lb-summary]")?.textContent.includes("ダメージ上限 +15%"));
  await click('#front-character-grid [aria-label="前衛3のキャラクターを選択"]', true);
  assert.equal(find(uncap).options.length, 8);
  assert.equal(find(uncap).options[7].textContent, "超越②（Lv120）");
  assert.equal(find(enhancement("AF3枠目のスキル")).value, "imported");
  assert.equal(find(enhancement("AF3枠目の効果量")).disabled, true);
  await click("dialog[open] .icon-button");
  await click("#actor-tab-1");
  await click("#cross-fate-26025");
  await wait(() => find(".character-breakdown tfoot td:last-child")?.textContent === "2,270");
  await click("#cross-fate-26011");
  await wait(() => find(".character-breakdown tfoot td")?.textContent === "12,360");
  assert.equal(find("#front-character-grid .card-attack").textContent, "12,360");
  await click("#front-character-grid button", true);
  const override = find('[data-character-field="attackOverride"]');
  assert.equal(override.value, "12360");
  override.value = "12500";
  override.dispatchEvent(new window.FocusEvent("focusout", { bubbles: true }));
  await wait(() => anila().displayedStatMode === "manual" && anila().attackOverride === 12500);
  assert.equal(anila().hpOverride, 2270);
  assert.equal(anila().statsBeforeBonuses, undefined);
  await click("dialog[open] .icon-button");
  await click("#weapon-grid button");
  for (const [id,name,job] of [["1040111900","ガロット","トーメンター"],["1040013500","カオスクリエイター","カオスルーダー"],["1040210000","ヘルムヴィーゲ","アプサラス"]]) {
    const search = find("#weapon-search");
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(search, id);
    search.dispatchEvent(new window.Event("input", { bubbles: true }));
    await wait(() => find("#weapon-results button")?.textContent.includes(name));
    await click("#weapon-results button");
    await click("#weapon-grid .slot-settings");
    const emblem = find("#weapon-emblem");
    assert.deepEqual([...emblem.options].map(o=>o.value), ["","英勇","天聖","魔獄"]);
    assert.ok(find("#equipment-strengthening").textContent.includes(job + "のメイン装備時のみ"));
    emblem.value = "天聖";
    emblem.dispatchEvent(new window.Event("change", {bubbles:true}));
    await wait(() => request.deckConfig.weapons.some(w=>w.weaponId===id && w.emblem==="天聖"));
    await click("#equipment-strengthening .icon-button");
    if (id !== "1040210000") await click("#weapon-grid button");
  }
  assert.deepEqual(errors, []);
});
