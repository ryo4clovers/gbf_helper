import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createWeaponSkillDirectory } from "../../../../packages/calculator/catalog/weaponSkillDirectory.ts";

test("weapon skill icons distinguish stages and only use the lock icon for explicitly identified slots", () => {
  const { icons, unresolved } = JSON.parse(readFileSync(new URL("../../../../data/catalog/weapon-skill-icons.v1.json", import.meta.url), "utf8"));
  const directory = createWeaponSkillDirectory();
  const urls = new Map(directory.map(skill => [skill.id, skill.imageUrl]));
  assert.equal(urls.get("16"), "/images/skill/skill_atk_4_2.png");
  assert.equal(urls.get("25"), "/images/skill/skill_atk_1_3.png");
  assert.equal(urls.get("208"), "/images/skill/skill_atk_1_3_2.png");
  assert.equal(urls.get("1097"), "/images/skill/skill_deadly_5_3.png");
  assert.equal(urls.get("760"), "/images/skill/skill_special_limit.png");
  assert.equal(urls.get("2208"), "/images/skill/skill_normal_limit_3.png");
  assert.equal(urls.get("2209"), "/images/skill/skill_ability_limit_3.png");
  assert.equal(urls.get("2210"), "/images/skill/skill_special_limit_3.png");
  for (const id of [1452, 1726, 1810, 2049, 2050, 2051, 2052, 2054, 2213, 2214, 2215, 2228, 2229, 2656, 2658, 2660, 2666, 3005, 3019, 3033]) {
    assert.equal(urls.get(String(id)), "/images/skill/skill_job_weapon.png");
  }
  assert.equal(urls.get("1215"), "/images/skill/skill_whole_m_3_3.png");
  assert.equal(urls.get("1216"), "/images/skill/skill_whole_m_4_3.png");
  assert.equal(urls.get("1217"), "/images/skill/skill_whole_m_5_3.png");
  assert.deepEqual(Object.keys(icons).filter(id => icons[id] === "skill_blank.png"), ["1275", "2654"]);
  for (const { id, name, imageUrl } of directory) {
    if (imageUrl) {
      assert.equal(imageUrl, "/images/skill/" + icons[id]);
      assert.equal(unresolved[id], undefined);
    } else {
      assert.equal(unresolved[id], name, id);
    }
  }
});
