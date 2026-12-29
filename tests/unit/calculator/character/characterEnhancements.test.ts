import { test } from "node:test";
import assert from "node:assert/strict";
import { options, effectValues, quirks } from "../../../../apps/web/calculator/artifactOptions.ts";
import { artifactSummary, isCalculatedArtifact } from "../../../../packages/calculator/character/characterArtifact.ts";
import {
  abilityEnhancements, characterDebuffAccuracy, characterHealingBonus, defensiveEnhancements,
  fixedEnhancements, multiattackEnhancements, reactionEnhancements,
} from "../../../../packages/calculator/character/characterEnhancements.ts";

const percent = (name: string, value: number) => ({ name, value, unit: "percent" as const, bonusId: "0" });
const skill = (name: string, effectValue: string) => ({ name, effectValue, skillId: "0" });

test("AFの対応表示と計算側の判定が全候補・全効果量で一致する", () => {
  assert.equal(options.filter(o => isCalculatedArtifact(o.key)).length, 63);
  for (const { label, key } of options) {
    for (const value of effectValues(key).flat()) {
      const entry = skill(label, value);
      if (key === "battle_start_random_buffs") entry.skillId = "50211";
      const { unsupportedSkills } = artifactSummary({ artifact: { skills: [entry] } });
      assert.equal(!unsupportedSkills.length, isCalculatedArtifact(key), label + value);
    }
  }
  for (const q of quirks) {
    const skills = q.effects.map(effect => skill(effect, q.name));
    assert.deepEqual(artifactSummary({ artifact: { skills } }).unsupportedSkills, []);
    assert.equal(artifactSummary({ artifact: { skills } }).quirk, q.key);
    assert.equal(artifactSummary({ artifact: { skills: skills.slice(1) } }).quirk, undefined);
  }
});

test("固定値・連撃率・HP条件は強化元を問わず一度ずつ反映する", () => {
  const member = {
    awakening: { level: 10, formCode: "4" },
    mastery: { ring: [{ ...percent("攻撃力", 1800), unit: "flat" as const }, percent("ダブルアタック確率", 7)],
      earring: [percent("トリプルアタック確率", 6)] },
    artifact: { skills: [skill("攻撃力", "+1500"), skill("ダブルアタック確率", "+7.2%"),
      skill("HPが50%以上の時、トリプルアタック確率UP", "+9%")] },
  };
  assert.deepEqual(fixedEnhancements(member, "attack"), { awakening: 3000, ring: 1800, artifact: 1500 });
  assert.deepEqual(multiattackEnhancements(member, 50), { da: 24.2, ta: 20 });
  assert.deepEqual(multiattackEnhancements(member, 49), { da: 24.2, ta: 11 });
});

test("被ダメ軽減は属性・HP別の独立枠を維持し、旧名も解釈する", () => {
  const member = {
    awakening: { level: 10, formCode: "3" },
    mastery: { ring: [percent("防御力", 8)], earring: [percent("土属性ダメージ軽減", 9)] },
    artifact: { skills: [skill("防御力", "+12%"), skill("有利属性軽減", "+6%"), skill("HPが50%以下の時、被ダメージを軽減", "+10%")] },
  };
  const atHalf = defensiveEnhancements(member, 50);
  assert.equal(atHalf.defense, 40);
  assert.deepEqual(atHalf.reductions("3", true), [5, 6, 10, 9]);
  assert.deepEqual(atHalf.reductions("2", false), [5, 10]);
  assert.deepEqual(defensiveEnhancements(member, 51).reductions("3", true), [5, 6, 9]);
});

test("回復・弱体・耐性は各効果の加算先を区別する", () => {
  const member = {
    limitBonuses: { extraLevels: { 回復性能: [3], 弱体成功率: [2] } },
    mastery: { ring: [percent("回復性能", 15), percent("弱体成功率", 10)], earring: [percent("カウンター(回避)", 8)] },
    artifact: { skills: [skill("回復性能", "+18%"), skill("弱体耐性", "+12%")] },
  };
  assert.equal(characterHealingBonus(member), 53);
  assert.equal(characterDebuffAccuracy(member, 1), 18);
  assert.deepEqual(reactionEnhancements(member), { resistance: 12, earringDodge: 8, earringCounter: 0 });
  assert.equal(characterDebuffAccuracy(undefined, 1), 0);
});

test("奥義とアビリティで上限・ダメージ・固定加算を分離し、単位不正を検出する", () => {
  const member = {
    awakening: { level: 10, formCode: "2" },
    mastery: { ring: [percent("奥義ダメージ上限", 12)], earring: [] },
    artifact: { skills: [skill("アビリティダメージ", "+13.2%"), skill("奥義ダメージ", "+18%"), skill("アビリティ与ダメージ上昇", "+15000")] },
  };
  const charge = abilityEnhancements(member, true);
  assert.equal(charge.awakening.chargeCapPercent, 15);
  assert.equal(charge.artifactAbilityPercent, 18);
  assert.equal(charge.ringCapPercent, 12);
  assert.equal(charge.artifactSupplemental, 0);
  const ability = abilityEnhancements(member, false);
  assert.equal(ability.artifactAbilityPercent, 13.2);
  assert.equal(ability.ringCapPercent, 0);
  assert.equal(ability.artifactSupplemental, 15000);
  member.artifact.skills[0].effectValue = "+13";
  assert.throws(() => abilityEnhancements(member, false), /効果量/);
});
