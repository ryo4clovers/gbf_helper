import { characterLBLayout } from "../../../apps/web/calculator/characterLBLayouts.ts";
import { bonusGroups, jobBonusGroups } from "../../../apps/web/calculator/bonusGroups.ts";
import { Delta } from "../../../apps/web/calculator/Comparison.tsx";
import {normalizeWeapon,publish,currentFormation} from "../../../apps/web/calculator/formation.js";
import {WeaponFields,EquipmentDialog,EquipmentSlots} from "../../../apps/web/calculator/Equipment.tsx";
import {CatalogCard} from "../../../apps/web/calculator/Catalog.tsx";
import {Art} from "../../../apps/web/calculator/Controls.tsx";
import { JobCard } from "../../../apps/web/calculator/JobCard.tsx";
import { BonusField } from "../../../apps/web/calculator/Jobs.tsx";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Calculator } from "../../../apps/web/calculator/Calculator.tsx";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { resolveCalculatorDeckConfig } from "../../../packages/calculator/deck/calculatorDeckResolver.js";
import { DEFAULT_CALCULATOR_DECK } from "../../../apps/web/calculator/calculatorDefaultDeck.js";

import { localMetrics } from "../../../apps/web/calculator/computeLocalMetrics.js";
import { calculationBreakdownRows, currentTargetRequest } from "../../../apps/web/calculator/damageView.js";

const calculatorHtml = renderToStaticMarkup(createElement(Calculator));

test("comparison separates relative damage changes from rate points and handles zero or absent baselines", () => {
  const delta = (base, current, rate = false) => renderToStaticMarkup(createElement(Delta, { base, current, rate }));
  assert.match(delta(200, 150), /-50 \(-25.00%\)/);
  assert.match(delta(20, 30, true), /\+10 pt/);
  assert.match(delta(0, 10), /\+10<\/span>/);
  assert.equal(delta(undefined, 10), "—");
  assert.match(delta(100, 100), /変化なし/);
});

test("header shows the release version next to the wordmark", async () => {
  const { version } = JSON.parse(await readFile(new URL("../../../.codex-plugin/plugin.json", import.meta.url), "utf8"));
  assert.ok(calculatorHtml.includes(`<span class="app-version">v${version}</span>`));
});

test("calculator navigation indicates the current page and waits for battle setup", () => {
  const nav = calculatorHtml.match(/<nav class="page-navigation".*?<\/nav>/s)?.[0];
  assert.ok(nav);
  assert.equal(nav.match(/aria-current="page"/g)?.length, 1);
  assert.match(nav, /aria-current="page".*?編成・計算/s);
  assert.doesNotMatch(nav, /href="\/battle.html"/);
  assert.match(nav, /<button[^>]+disabled.*?戦闘シミュレート/s);
});

test("calculator has unique editor targets and shared shadcn controls", () => {
  const ids = Array.from(calculatorHtml.matchAll(/ id="([^"]+)"/g), match => match[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ["profile-name", "setting-name", "stage-rows", "job-editor"]) assert.ok(ids.includes(id));
  for (const slot of ["input", "button", "card"]) assert.ok(calculatorHtml.includes('data-slot="' + slot + '"'));
});

test("target adjustments leave the original modifiers intact and preserve legacy breakdown", () => {
  const request = { deckConfig: { protagonist: { elementCode: "1" } }, enemy: { elementCode: "2" }, modifiers: { targetElementDamagePercent: 7 } };
  assert.equal(currentTargetRequest(request).modifiers.targetElementDamagePercent, 0);
  assert.equal(request.modifiers.targetElementDamagePercent, 7);
  assert.equal(currentTargetRequest({ ...request, enemy: { elementCode: "4" } }).modifiers.targetElementDamagePercent, 7);
  assert.deepEqual(calculationBreakdownRows({ enemyDefense: 10, defenseAdjustedBaseAttack: 101, stages: [] }),
    [{ name: "敵防御 ÷ 10（切り上げ）", multiplier: 0.1, output: 101 }]);
});

test("local metrics switch between normal and critical damage without mutating inputs", () => {
  const result = {
    bodyDamageDistribution: { nominalDamage: 100, minimumDamage: 95, maximumDamage: 105 },
    criticalBodyDamage: {
      nominalDamage: 150, damageMultiplier: 1.5, effectiveWeaponSkillCriticalRatePercent: 50, weaponSkillCriticalRatePercent: 50,
      damageDistribution: { minimumDamage: 142, maximumDamage: 158 },
    },
    multiattackRates: { issues: [], doubleAttackRatePercent: 20, tripleAttackRatePercent: 5 },
    otherWeaponSkills: {
      damageDealt: { effectivePercent: 0 }, healingCap: { effectivePercent: 100, uncappedPercent: 120 },
      debuffResistance: { effectivePercent: 0 }, incomingDebuffSuccessRateAt100Percent: 100,
    },
  };
  const original = structuredClone(result);
  const normal = localMetrics(result, false, false);
  const critical = localMetrics(result, true, false);
  const defense = localMetrics({ ...result, incomingDamage: {
    baseDefensePercent: 40, weaponDefensePercent: 20, summonDefensePercent: 10, defensePercent: 70,
    nominalDamage: 5883, minimumDamage: 5589, maximumDamage: 6177, enemyAttack: 10000, effectiveElementalDamageReductionPercent: 0,
  } }, false, false);
  assert.equal(defense.values["protagonist-defense-note"], "基礎 +40%・武器スキル +20%・召喚石 +10%");
  assert.equal(normal.values["body-expected"], "100");
  assert.equal(critical.values["body-expected"], "150");
  assert.equal(critical.values["body-range"], "142 — 158");
  assert.equal(critical.values["da-rate"], "20%");
  assert.equal(critical.criticalMode, true);
  assert.deepEqual(result, original);
});

test("local result area exposes HP, critical rate, DA/TA, and the crest toggle", async () => {
  const [html, metrics] = await Promise.all([
    calculatorHtml,
    readFile(new URL("../../../apps/web/calculator/computeLocalMetrics.ts", import.meta.url), "utf8"),
  ]);

  for (const id of ["protagonist-hp", "critical-rate", "da-rate", "ta-rate", "limit-bonus-critical-toggle", "include-extinction-crest-local"]) {
    assert.match(html, new RegExp(`id=["']${id}["']`));
    if(!id.endsWith("toggle") && id!=="include-extinction-crest-local") assert.ok(metrics.includes('values["' + id + '"]'));
  }
  for (const id of [
    "ability-damage-prediction",
    "ability-damage-note",
    "healing-cap-rate",
    "debuff-resistance-rate",
    "protagonist-defense-rate",
    "incoming-damage",
  ]) {
    assert.match(html, new RegExp(`id=["']${id}["']`));
    if(!id.endsWith("toggle") && id!=="include-extinction-crest-local") assert.ok(metrics.includes('values["' + id + '"]'));
  }
  assert.match(html, /<h3 id="other-skill-results-title">その他スキル<\/h3>/u);
  assert.match(metrics, /incomingDebuffSuccessRateAt100Percent/u);
  assert.match(html, /<p>連撃率<\/p>/u);
  assert.match(html, /<p>アーマーブレイクダメージ<\/p>/u);
  assert.match(metrics, /減衰適用（暫定）/u);
  assert.match(html, /Rank基礎値から主人公の表示ATK・HPを自動計算します/u);
  assert.match(metrics, /武器スキル \+\$\{numberFormat\.format\(hp\.weaponSkillHpPercent\)\}%/u);
  assert.match(metrics, /otherSkills\.damageDealt\.effectivePercent/u);
  assert.match(metrics, /abilityDamage\.supplementalDamagePerHit/u);
  assert.match(metrics, /abilityDamage\.damageCapUpPercent/u);
  assert.match(html, /id="damage-dealt-rate"/u);
  assert.match(html, /id="enemy-preset"/u);
  assert.match(html, /ユーズド・木人/u);
  assert.match(metrics, /召喚石固定HP \+\$\{formatDamage\(hp\.summonAuraFlatHp\)\}/u);
  assert.match(metrics, /基礎HPの基準は要検証/u);
  const hpSliderPosition = html.indexOf('id="protagonist-hp-percent"');
  const withoutIcons = html.replace(/<svg\b[^>]*>.*?<\/svg>/gu, "");
  assert.match(withoutIcons, /<summary><h2>戦闘条件<\/h2><img [^>]*src="\/images\/enemy\/training-dummy-1\.png"[^>]*><span class="condition-values">敵属性 火・防御値 10<\/span><\/summary>/u);
  assert.match(withoutIcons, /<summary><h2>ダメージ計算条件<\/h2><span class="condition-values">現在HP 100%<\/span><\/summary>/u);
  const actorTab = html.indexOf('id="actor-tab-0"');
  assert.ok(hpSliderPosition >= 0 && hpSliderPosition < actorTab);
  assert.ok(html.indexOf('id="enemy-defense"') < hpSliderPosition);
  assert.ok(hpSliderPosition < html.indexOf('class="surface result-group prediction-group"'));
  assert.doesNotMatch(html, /編成比較|現在の結果を基準にする/u);
  assert.ok(hpSliderPosition < html.indexOf('id="weapon-critical-toggle"'));
  assert.match(html, /id="protagonist-hp-percent" type="range"(?=[^>]*value="100")(?=[^>]*min="1")(?=[^>]*max="100")(?=[^>]*step="1")/u);
  assert.match(html, /id="protagonist-hp-percent-value" for="protagonist-hp-percent">100%<\/output>/u);
  assert.ok(html.indexOf('id="weapon-critical-toggle"') < html.indexOf('id="limit-bonus-critical-toggle"'));
  assert.ok(html.indexOf('id="limit-bonus-critical-toggle"') < html.indexOf('id="include-extinction-crest-local"'));
  assert.ok(html.indexOf('id="include-extinction-crest-local"') < html.indexOf('class="metric-grid local-result-grid"'));
  assert.doesNotMatch(html, /<details class="advanced-settings memorial-settings" open>/u);
});

test("formation area contains support summon and reset control with the requested default", async () => {
  const [html, app, storage] = await Promise.all([
    calculatorHtml,
    readFile(new URL("../../../apps/web/calculator/services/profiles.ts", import.meta.url), "utf8"),
    readFile(new URL("../../../packages/storage/calculatorStateStorage.ts", import.meta.url), "utf8"),
  ]);

  const supportSummon = html.indexOf('id="support-summon-slot"');
  const battleConditions = html.indexOf('id="battle-conditions-panel"');
  assert.ok(supportSummon >= 0 && supportSummon < battleConditions);
  assert.match(html, /id="reset-formation"/u);
  assert.equal(DEFAULT_CALCULATOR_DECK.protagonist.jobId, "110001");
  assert.equal(DEFAULT_CALCULATOR_DECK.protagonist.attackOverride, 10885);
  assert.equal(DEFAULT_CALCULATOR_DECK.protagonist.hpOverride, 2885);
  assert.equal(DEFAULT_CALCULATOR_DECK.weapons[0].isJobFallback, true);
  assert.equal(DEFAULT_CALCULATOR_DECK.summons[0].summonId, "2030051000");
  assert.equal(DEFAULT_CALCULATOR_DECK.summons[0].attackOverride, 865);
  assert.equal(DEFAULT_CALCULATOR_DECK.summons[0].hpOverride, 433);
  assert.match(app, /deckConfig: structuredClone\(DEFAULT_CALCULATOR_DECK\),\s+supportSummon: undefined/u);
  assert.match(storage, /supportSummon: saved\.supportSummon/u);

  const resolution = resolveCalculatorDeckConfig(DEFAULT_CALCULATOR_DECK);
  assert.equal(resolution.deck.protagonist.attack, 10885);
  assert.equal(resolution.deck.summons[0].attack, 865);
  assert.equal(resolution.deck.summons[0].hp, 433);
  assert.equal(resolution.issues.some((issue) => issue.code === "missing-stat-override"), false);
});

test("catalog initialization never overwrites persisted job completion state after a restart failure", async () => {
  const app = await readFile(new URL("../../../apps/web/calculator/app.ts", import.meta.url), "utf8");
  const loadPosition = app.indexOf("await loadCalculatorCatalogs();");
  const restorePosition = app.indexOf("restorePersistedState();", loadPosition);
  const persistencePosition = app.indexOf("enablePersistence();", loadPosition);
  assert.ok(loadPosition >= 0 && loadPosition < restorePosition && restorePosition < persistencePosition);
  assert.match(await readFile(new URL("../../../apps/web/calculator/state/catalogs.ts", import.meta.url), "utf8"), /const CATALOG_LOAD_RETRY_DELAYS_MS = \[0, 250, 750\];/u);
  assert.match(app, /catch \(error\) \{[\s\S]*setPersistenceStatus\("カタログ未取得のため自動保存を停止しています", true\);[\s\S]*return;[\s\S]*\}\s+renderJobCompletionEditor/u);
});

test("weapon slots link uncap to integer equipment and skill level controls", async () => {

 const master={uncaps:{minimum:0,maximum:4},rarityCode:"4",skills:[{}],levelStats:{maximumLevel:150,points:[{level:1},{level:150}]}};
 const item={level:150,uncapLevel:3,skillLevel:15};
 normalizeWeapon(item,master);
 assert.equal(item.level,100);
 assert.equal(item.skillLevel,10);
 master.skillLevelCap={maximum:1};
 normalizeWeapon(item,master);
 const html=renderToStaticMarkup(createElement(WeaponFields,{item,master,name:"剣"}));
 assert.match(html,/解放/u);
 assert.match(html,/type="number"[^>]*step="1"[^>]*max="100"/);
 assert.match(html,/<input[^>]*max="1"[^>]*disabled/);
});

test("summon stars use the highest catalog stage for main, grid and sub slots", () => {
  const previous = currentFormation();
  try {
    const master = { levelStats: { points: [{ uncapLevel: 0 }, { uncapLevel: 5 }, { uncapLevel: 3 }] } };
    for (const [position, slot] of [["main", 1], ["grid", 2], ["sub", 1]]) {
      const deck = structuredClone(DEFAULT_CALCULATOR_DECK);
      deck.summons = [{ position, slot, summonId: "test", uncapLevel: 3 }];
      publish({ deck, catalogs: {}, actions: { catalogSummon: () => master } });
      const html = renderToStaticMarkup(createElement(EquipmentSlots, { position, slots: [slot] }));
      assert.match(html.replace(/<[^>]+>/g, ""), /★★★☆☆/);
    }
  } finally {
    publish(previous);
  }
});

test("weapon cards render the weapon kind and stars up to the catalog limit", () => {
  const previous = currentFormation();
  try {
    for (const [level, maximum, stars] of [[0, 3, "☆☆☆"], [1, 3, "★☆☆"], [3, 3, "★★★"], [4, 5, "★★★★☆"]]) {
      const deck = structuredClone(DEFAULT_CALCULATOR_DECK);
      deck.weapons = [{ position: "main", slot: 1, weaponId: "test", uncapLevel: level }];
      const master = { name: "剣", weaponKindCode: "1", uncaps: { maximum } };
      publish({ deck, catalogs: {}, actions: { catalogWeapon: () => master } });
      const html = renderToStaticMarkup(createElement(EquipmentSlots, { slots: [1] }));
      assert.match(html, /lucide-broad-sword/);
      assert.ok(html.includes(`aria-label="${level}凸（最大${maximum}凸）"`));
      assert.ok(html.replace(/<[^>]+>/g, "").includes(stars));
    }
  } finally {
    publish(previous);
  }
});

test("occupied equipment opens settings on click or context menu and supports replacement", async () => {
  const [html, app, styles] = await Promise.all([
    calculatorHtml,
    readFile(new URL("../../../apps/web/calculator/app.ts", import.meta.url), "utf8"),
    readFile(new URL("../../../apps/web/calculator/styles.css", import.meta.url), "utf8"),
  ]);

  const previous=currentFormation();
  publish({deck:DEFAULT_CALCULATOR_DECK,actions:{catalogSummon:()=>null},dialog:{kind:"equipment",slot:1,position:"main"}});
  const dialog=renderToStaticMarkup(createElement(EquipmentDialog));
  publish(previous);
  assert.match(dialog,/id="equipment-strengthening"/u);
  assert.match(dialog, /id="equipment-strengthening-fields"/u);
  assert.equal(html.match(/右クリックでLv・強化設定/gu)?.length, 4);
  assert.doesNotMatch(html + app, /weapon-count|summon-count|クエスト開始前の選択枠|編成保存の対象・加護のみ反映/u);
  assert.match(dialog, /id="equipment-replace"/u);
  assert.match(dialog,/召喚石を変更/u);
  assert.match(styles, /\.equipment-strengthening-fields \.weapon-slot-controls \{/u);
});

test("the protagonist thumbnail renders the LB icon and accessible name for each element", () => {
  const previous = currentFormation();
  try {
    for (const [code, name, icon] of [
      ["1", "火", "flame"], ["2", "水", "droplet"], ["3", "土", "mountain"],
      ["4", "風", "wind"], ["5", "光", "sun"], ["6", "闇", "moon"],
    ]) {
      const deck = structuredClone(DEFAULT_CALCULATOR_DECK);
      deck.protagonist.elementCode = code;
      publish({ deck, catalogs: {}, actions: { catalogJob: () => null } });
      const html = renderToStaticMarkup(createElement(JobCard));
      assert.ok(html.includes('aria-label="現在の主人公属性: ' + name + '"'));
      assert.ok(html.includes("lucide-" + icon));
    }
  } finally {
    publish(previous);
  }
});

test("the protagonist element badge stays above the loaded job thumbnail", async () => {
  const styles = await readFile(new URL("../../../apps/web/calculator/styles.css", import.meta.url), "utf8");
  assert.match(styles, /\.protagonist-element-chip \{[^}]*z-index: [1-9]\d*;/u);
});

test("job thumbnails retain the source image aspect ratio at larger sizes", async () => {
  const styles = await readFile(new URL("../../../apps/web/calculator/styles.css", import.meta.url), "utf8");
  assert.match(styles, /\.job-symbol \{[^}]*width: 140px;[^}]*height: 80px;[^}]*aspect-ratio: 7 \/ 4;/u);
  assert.match(styles, /\.job-catalog-art \{[^}]*width: 140px;[^}]*height: 80px;[^}]*aspect-ratio: 7 \/ 4;/u);
  assert.match(styles, /\.job-thumbnail \{[^}]*object-fit: contain;/u);
});

test("weapon and summon thumbnails retain the existing calculator art size", async () => {
  const styles = await readFile(new URL("../../../apps/web/calculator/styles.css", import.meta.url), "utf8");
  const art=renderToStaticMarkup(createElement(Art,{src:"/images/example.png",alt:"剣",className:"weapon-art"}));
  assert.match(art,/class="equipment-thumbnail"/);
  assert.match(styles, /\.equipment-thumbnail \{[^}]*position: absolute;[^}]*width: 100%;[^}]*height: 100%;[^}]*object-fit: contain;/u);
  assert.match(styles, /\.image-loaded \.equipment-art-fallback \{[^}]*visibility: hidden;/u);
});

test("only weapon and summon picker thumbnails use the source image aspect ratio", async () => {
  const styles = await readFile(new URL("../../../apps/web/calculator/styles.css", import.meta.url), "utf8");
  const card=kind=>renderToStaticMarkup(createElement(CatalogCard,{kind,item:{skills:[]}}));
  assert.match(card("weapon"),/catalog-weapon-card catalog-equipment-card"/);
  assert.match(card("summon"),/catalog-weapon-card catalog-equipment-card catalog-summon-card/);
  assert.match(styles, /\.catalog-equipment-card \.catalog-art \{[^}]*width: 119px;[^}]*height: 68px;[^}]*aspect-ratio: 7 \/ 4;/u);
  assert.doesNotMatch(styles, /\.weapon-art \{[^}]*aspect-ratio: 7 \/ 4;/u);
});

test("weapon and summon pickers expose remove actions while protecting the main summon", async () => {
  const [html, app, styles] = await Promise.all([
    calculatorHtml,
    readFile(new URL("../../../apps/web/calculator/state/selection.ts", import.meta.url), "utf8"),
    readFile(new URL("../../../apps/web/calculator/styles.css", import.meta.url), "utf8"),
  ]);
  assert.match(html, /id="remove-weapon"[^>]*>外す<\/button>/u);
  assert.match(html, /id="remove-summon"[^>]*>外す<\/button>/u);
  assert.match(app, /if \(position === "main"\) return;/u);
  assert.match(styles, /\.weapon-picker\[open\] \{[^}]*display: flex;[^}]*flex-direction: column;/u);
  assert.match(styles, /\.weapon-results \{[^}]*min-height: 0;[^}]*flex: 1 1 430px;[^}]*overflow-y: auto;/u);
  assert.match(styles, /\.picker-footer \{[^}]*flex: 0 0 auto;/u);
});

test("calculator dialogs each have one accessible close icon", () => {
  const html = calculatorHtml;
  const dialogs = html.match(/<dialog\b[\s\S]*?<\/dialog>/gu) ?? [];
  assert.ok(dialogs.length);
  for (const dialog of dialogs) {
    assert.equal(dialog.match(/<button\b[^>]*aria-label="閉じる"[^>]*>×<\/button>/gu)?.length, 1, dialog.split("\n")[0]);
  }
});

test("job picker exposes class filter controls below search", async () => {
  const html = calculatorHtml;
  const searchPosition = html.indexOf('id="job-search"');
  const filterPosition = html.indexOf('id="job-class-filters"');
  const resultPosition = html.indexOf('id="job-results"');
  assert.ok(searchPosition >= 0 && searchPosition < filterPosition && filterPosition < resultPosition);
  assert.match(html, /id="job-picker-title">主人公ジョブ<\/h2>/u);
  assert.doesNotMatch(html, /job-class-filter-status|JOB CATALOG|名前・クラス・得意武器から検索できます/u);
  assert.match(html, /id="reset-job"[^>]*>リセット<\/button>/u);
});

test("LB damage caps pair chevrons with the corresponding attack icon", () => {
  const icons = { 118: "sword", 84: "parallel-swords", 89: "parallel-swords", 85: "link-2", 105: "link-2" };
  const caps = bonusGroups.flatMap(group => group.entries).filter(entry => entry.label.includes("上限"));
  assert.equal(caps.length, 7);
  for (const definition of caps) {
    const html = renderToStaticMarkup(createElement(BonusField, { definition, value: 0, update() {} }));
    assert.ok(html.includes("lucide-chevrons-up"), definition.label);
    const icon = icons[definition.id];
    if (icon) assert.ok(html.includes("lucide-" + icon), definition.label);
    else assert.ok(!html.includes("lb-cap-icon"), definition.label);
  }
});

test("LB elemental reductions wrap each element in a shield only on defense", () => {
  const entries = bonusGroups.flatMap(group => group.entries);
  for (const [element, icon] of Object.entries({ 火: "flame", 水: "droplet", 土: "mountain", 風: "wind", 光: "sun", 闇: "moon" })) {
    const bonuses = entries.filter(entry => entry.label.startsWith(element + "属性"));
    assert.equal(bonuses.length, 6);
    for (const definition of bonuses) {
      const html = renderToStaticMarkup(createElement(BonusField, { definition, value: 0, update() {} }));
      assert.ok(html.includes("lucide-" + icon), definition.label);
      assert.equal(html.includes("lucide-shield"), definition.label.includes("軽減"), definition.label);
    }
  }
});

test("LB attack icons distinguish DA, TA and ability damage by blade count and angle", () => {
  const entries = bonusGroups.flatMap(group => group.entries);
  for (const [ids, count, angle] of [
    [["24", "33", "102"], 2, 0],
    [["34", "88"], 3, 0],
    [["5", "32"], 2, -45],
  ]) {
    for (const id of ids) {
      const definition = entries.find(entry => entry.id === id);
      const html = renderToStaticMarkup(createElement(BonusField, { definition, value: 0, update() {} }));
      assert.equal(html.split(`rotate(${angle} 12 12)`).length - 1, count, definition.label);
    }
  }
});

test("protagonist LB editor follows the ten in-game groups and preserves each unique save target", () => {
  const expected = [
    ["攻撃力・属性攻撃", "1,9,67,106,10,68,107,11,69,108,12,70,109,13,71,110,14,72,111"],
    ["アビリティ・奥義・チェインバースト", "5,32,21,35,41,91,37,74"],
    ["ダメージ上限", "36,39,118,84,89,85,105"],
    ["得意武器攻撃", "22,30,64,23,31,65,83,97"],
    ["連続攻撃確率・弱体成功率", "24,33,102,34,88,8,92"],
    ["クリティカル確率", "27,38,99"],
    ["防御力・属性軽減", "2,29,81,98,15,75,112,16,76,113,17,77,114,18,78,115,19,79,116,20,80,117"],
    ["HP", "3,103,28,40,73"],
    ["回復性能・弱体耐性", "4,90,101,7,104"],
    ["その他", "6,59,87,100"],
  ];
  assert.deepEqual(bonusGroups.map(({ label, entries }) => [label, entries.map(d => d.id).join(",")]), expected);
  const entries = bonusGroups.flatMap(g => g.entries);
  assert.equal(new Set(entries.map(d => d.field ?? d.id)).size, 88);
  assert.ok(entries.every(d => d.values.length === 4));
  assert.equal(entries.find(d => d.id === "103").field, "hp2LimitBonusLevel");
  assert.equal(entries.find(d => d.id === "87").connected, false);
});

test("LB layouts use master definitions without personal levels or unlocks", async () => {
  const catalog = JSON.parse(await readFile(new URL("../../../data/catalog/character-lb-layouts.v1.json", import.meta.url), "utf8"));
  assert.deepEqual(Object.keys(catalog).sort(), ["layouts", "schemaVersion", "source", "types"]);
  for (const definition of Object.values(catalog.types)) {
    assert.ok(Object.keys(definition).every(k => ["name", "icon", "values"].includes(k)));
    assert.ok(Number.isInteger(definition.icon));
    if (definition.values) assert.equal(definition.values.length, 4);
  }
  for (const [id, layout] of Object.entries(catalog.layouts)) {
    assert.match(id, /^30[234]\d{7}$/);
    assert.ok([15, 18, 20].includes(layout.length));
    assert.ok(layout.every(k => k === 0 || Object.hasOwn(catalog.types, k)));
  }
  assert.equal(characterLBLayout("3040030000").length, 20);
  assert.equal(characterLBLayout("3040288000")[8].icon, 27);
  assert.equal(characterLBLayout("unknown"), undefined);
  for (const [id, key] of [["230201","25"],["230301","82"],["240201","26"],["240301","86"]]) {
    const groups = jobBonusGroups(id);
    assert.deepEqual(groups.map(g => g.id), [1,2,3,4,5,6,7,8,9,10,11]);
    assert.equal(groups[9].entries[0].id, key);
  }
  assert.equal(jobBonusGroups("110301"), bonusGroups);
});

test("catalog pickers expose element and rarity filters below search", async () => {
  const html = calculatorHtml;
  for (const catalog of ["weapon", "summon", "character"]) {
    const searchPosition = html.indexOf(`id="${catalog}-search"`);
    const elementPosition = html.indexOf(`id="${catalog}-element-filters"`);
    const rarityPosition = html.indexOf(`id="${catalog}-rarity-filters"`);
    const resultPosition = html.indexOf(`id="${catalog}-results"`);
    assert.ok(
      searchPosition >= 0
      && searchPosition < elementPosition
      && elementPosition < rarityPosition
      && rarityPosition < resultPosition,
    );
    assert.match(html, new RegExp(`id="${catalog}-filter-status"`, "u"));
  }
});

test("weapon picker exposes weapon kind filters after rarity", async () => {
  const html = calculatorHtml;
  const rarityPosition = html.indexOf('id="weapon-rarity-filters"');
  const weaponKindPosition = html.indexOf('id="weapon-kind-filters"');
  const resultPosition = html.indexOf('id="weapon-results"');
  assert.ok(rarityPosition >= 0 && rarityPosition < weaponKindPosition && weaponKindPosition < resultPosition);
});

test("separates personal environment inputs from enemy battle conditions", async () => {
  const html = calculatorHtml;
  const section = (id, tag) => {
    const start = html.indexOf(`id="${id}"`);
    const end = html.indexOf(`</${tag}>`, start);
    assert.ok(start >= 0 && end > start);
    return html.slice(start, end);
  };
  const environment = section("personal-environment-panel", "section");
  const battle = section("battle-conditions-panel", "details");

  assert.match(environment, /<h2>環境設定<\/h2>/u);
  for (const id of [
    "setting-name", "save-setting", "reset-setting", "open-settings", "import-setting", "export-setting",
    "player-rank",
    "job-completion-editor",
    "job-completion-summary",
    "complete-all-jobs",
    "clear-completed-jobs",
    "crew-support-editor",
    "memorial-item-editor",
    "random-min",
    "random-max",
    "random-step",
  ]) {
    assert.match(environment, new RegExp(`id=["']${id}["']`));
    assert.doesNotMatch(battle, new RegExp(`id=["']${id}["']`));
  }
  assert.doesNotMatch(environment, /id=["']job-damage["']/u);
  assert.doesNotMatch(environment, /id=["'](?:ship|furnace)["']/u);
  assert.match(environment, /<details class="advanced-settings crew-support-settings">/u);
  assert.doesNotMatch(environment, /<details class="advanced-settings crew-support-settings" open>/u);
  for (const id of ["enemy-name", "enemy-defense", "enemy-element"]) {
    assert.match(battle, new RegExp(`id=["']${id}["']`));
    assert.doesNotMatch(environment, new RegExp(`id=["']${id}["']`));
  }
  assert.doesNotMatch(battle, /id=["']protagonist-hp-percent["']/u);
  assert.doesNotMatch(environment, /id=["']protagonist-hp-percent["']/u);
  assert.ok(html.indexOf('id="personal-environment-panel"') < html.indexOf('id="battle-conditions-panel"'));
});
