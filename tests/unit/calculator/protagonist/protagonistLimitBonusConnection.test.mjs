import { trialPresetById } from "../../../../apps/web/shared/trialPresets.js";
import { stripTypeScriptTypes } from "node:module";
import {BonusField,updateOtherBonus} from "../../../../apps/web/calculator/Jobs.tsx";
import {editDeck,publish,readDeckConfig} from "../../../../apps/web/calculator/formation.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { PROTAGONIST_OTHER_LIMIT_BONUS_DEFINITIONS as definitions } from "../../../../packages/calculator/protagonist/protagonistLimitBonusCatalog.js";
import { calculateWeaponChargeDamage } from "../../../../packages/calculator/weapon/weaponChargeAttack.js";
import { calculateNormalAttackFromRequest } from "../../../../packages/calculator/damage/normal/normalAttackCalculationRequest.js";

const app = readFileSync(new URL("../../../../apps/web/calculator/state/request.ts", import.meta.url), "utf8");
function functionSource(name) {
  const start = app.indexOf(`function ${name}(`);
  assert.ok(start >= 0);
  return stripTypeScriptTypes(app.slice(start, app.indexOf("\n}", start) + 2));
}

function chargeRequest() {
  return {
    schemaVersion: 1,
    deckConfig: {
      schemaVersion: 1, format: "gbf-helper-calculator-deck",
      protagonist: { elementCode: "6", jobId: "110001", jobLevel: 20, attackOverride: 10000, hpOverride: 1000 },
      weapons: [{ slot: 1, position: "main", weaponId: "1040014300", level: 150, uncapLevel: 4, skillLevel: 15 }],
      summons: [], characters: [],
    },
    enemy: { elementCode: "5", defense: 10 },
  };
}

test("each charge LB change saves and immediately recalculates the new level, including removal", () => {
  for (const id of ["21", "35", "41", "91"]) {
    const definition = definitions.find(entry => entry.id === id);
    assert.equal(definition.connected, true);
    assert.match(definition.connectionScope, /メイン武器.*主人公奥義.*下書き/u);
    const request = chargeRequest();
    let config = request.deckConfig, calculationCount = 0, latestCharge;
    publish({deck:config,actions:{calculate(){
      calculationCount++;
      config=readDeckConfig();
      latestCharge=calculateWeaponChargeDamage({...request,deckConfig:config});
    }}});
    const field=BonusField({definition,value:0,update:level=>editDeck(deck=>updateOtherBonus(deck.protagonist,id,level))});
    const select=field.props.children.find(child=>child.type==="select");
    assert.equal(select.props["aria-label"],definition.label+"（計算接続済み）");
    const change=level=>select.props.onChange({target:{value:String(level)}});
    const base = calculateWeaponChargeDamage(request);
    const normal = calculateNormalAttackFromRequest(request).result.bodyDamageDistribution;
    for (let level = 1; level <= 3; level++) {
      change(level);
      assert.equal(calculationCount, level);
      assert.equal(config.protagonist.otherLimitBonusLevels[id], level);
      assert.equal(latestCharge.trace.damageContributions.limitBonus, definition.values[level]);
      assert.ok(latestCharge.perHit.mean > base.perHit.mean);
      assert.deepEqual(calculateNormalAttackFromRequest({ ...request, deckConfig: config }).result.bodyDamageDistribution, normal);
    }
    change(0);
    assert.equal(calculationCount, 4);
    assert.equal(config.protagonist.otherLimitBonusLevels, undefined);
    assert.equal(latestCharge.perHit.mean, base.perHit.mean);
  }
  for (const id of ["37", "74", "85", "105"]) assert.equal(definitions.find(entry => entry.id === id).connected, false);
});

test("Web sends only non-LB corrections in additional mode; API equals the former composed total", () => {
  const request = chargeRequest();
  request.deckConfig.protagonist.otherLimitBonusLevels = { "2": 3, "29": 3, "20": 3, "80": 2, "117": 1 };
  const elements = {
    "enemy-element": { value: "6" }, "enemy-name": { value: "test" }, "enemy-preset": { value: "custom" },
  };
  const numberValues = { "player-rank": 425, "protagonist-hp-percent": 100, "enemy-defense": 10, "random-min": .95, "random-max": 1.05, "random-step": .001 };
  const buildRequest = runInNewContext(`${functionSource("buildRequest")}\nbuildRequest`, {
    trialPresetById,
    readDeckConfig: () => structuredClone(request.deckConfig), numberValue: id => numberValues[id],
    rebaseProtagonistForRankChange() {}, applyEquipmentRules() {}, catalogJob() {}, normalizeJobGrowthLevels() {},
    calculateJobGrowthBonuses: () => ({ totals: { defensePercent: 20, attack: 0, hp: 0 } }),
    readMemorialItemSettings() {}, readCrewSupportSettings() {}, readCompletedJobIds: () => [],
    renderJobCompletionSummary: () => {
      const selectedJobIds = request.deckConfig.protagonist.completedJobIds ?? [];
      const fullHpDefensePercent = selectedJobIds.includes("200301") ? 3 : 0;
      return { selectedJobIds, fullHpDefensePercent,
        totals: { defense: 30 + (numberValues["protagonist-hp-percent"] === 100 ? fullHpDefensePercent : 0) } };
    },
    rebaseProtagonistForCompletionBonusChange() {}, mainWeaponCompletionAttackContribution: () => 0, writeDeckConfig() {},
    calculateMemorialItemModifiers: () => ({ defensePercent: 13, incomingElementalDamageReductionPercents: [10] }),
    calculateCrewSupportEffects: () => ({}), PROTAGONIST_OTHER_LIMIT_BONUS_DEFINITIONS: definitions,
    currentFormation:()=>({}), screenState:()=>({fields:Object.fromEntries(Object.entries(elements).map(([id,entry])=>[id,entry.value]))}),
  });
  const webRequest = buildRequest();
  assert.equal(webRequest.modifiers.incomingDamageModifierMode, "additional");
  assert.equal(webRequest.modifiers.protagonistDefensePercent, 63);
  assert.deepEqual(Array.from(webRequest.modifiers.incomingElementalDamageReductionPercents), [10]);
  const result = calculateNormalAttackFromRequest(webRequest).result.incomingDamage;
  const legacy = calculateNormalAttackFromRequest({ ...webRequest, modifiers: {
    protagonistDefensePercent: 73, incomingElementalDamageReductionPercents: [5, 3, 1, 10],
  } }).result.incomingDamage;
  assert.deepEqual(result, legacy);
  request.deckConfig.protagonist.completedJobIds = ["200301"];
  assert.equal(buildRequest().modifiers.protagonistDefensePercent, 63);
  assert.equal(calculateNormalAttackFromRequest(buildRequest()).result.incomingDamage.baseDefensePercent, 76);
  numberValues["protagonist-hp-percent"] = 99;
  assert.equal(calculateNormalAttackFromRequest(buildRequest()).result.incomingDamage.baseDefensePercent, 73);
  elements["enemy-element"].value = "1";
  assert.deepEqual(calculateNormalAttackFromRequest(buildRequest()).result.incomingDamage.elementalDamageReductionPercents, [10]);
});
