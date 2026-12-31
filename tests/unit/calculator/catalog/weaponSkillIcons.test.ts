import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createWeaponSkillDirectory } from "../../../../packages/calculator/catalog/weaponSkillDirectory.ts";

test("weapon skill icons distinguish stages and only use the lock icon for explicitly identified slots", () => {
  const { icons, unresolved } = JSON.parse(readFileSync(new URL("../../../../data/catalog/weapon-skill-icons.v1.json", import.meta.url), "utf8"));
  const directory = createWeaponSkillDirectory();
  const urls = new Map(directory.map(skill => [skill.id, skill.imageUrl]));
  assert.equal(urls.get("provisional:inferno-celere"), "/images/skill/skill_moment_1_3.png");
  for (const id of ["provisional:inferno-celere", "1422"]) {
    assert.equal(directory.find(skill => skill.id === id)?.weapons.filter(w => w.id === "1040612700").length, 1);
  }
  assert.equal(urls.get("16"), "/images/skill/skill_atk_4_2.png");
  assert.equal(urls.get("25"), "/images/skill/skill_atk_1_3.png");
  assert.equal(urls.get("208"), "/images/skill/skill_atk_1_3_2.png");
  assert.equal(urls.get("1097"), "/images/skill/skill_deadly_5_3.png");
  assert.equal(urls.get("760"), "/images/skill/skill_special_limit.png");
  assert.equal(urls.get("1726"), "/images/skill/skill_chain_falsehood.png");
  assert.equal(urls.get("1810"), "/images/skill/skill_charge_bar.png");
  assert.equal(urls.get("2208"), "/images/skill/skill_normal_limit_3.png");
  assert.equal(urls.get("2209"), "/images/skill/skill_ability_limit_3.png");
  assert.equal(urls.get("2210"), "/images/skill/skill_special_limit_3.png");
  for (const id of [1452, 2049, 2050, 2051, 2052, 2054, 3005, 3019, 3033]) {
    assert.equal(urls.get(String(id)), "/images/skill/skill_job_weapon.png");
  }
  for (const [id, suffix] of [[2213, "normal_2"], [2214, "normal_3"], [2215, "normal_4"], [2228, "ability_5"], [2229, "ability_6"]] as const) {
    assert.equal(urls.get(String(id)), "/images/skill/skill_divine_" + suffix + ".png");
  }
  for (const id of [2656, 2658, 2660, 2666]) {
    assert.equal(urls.get(String(id)), "/images/skill/skill_strife_normal_2.png");
  }
  assert.equal(urls.get("1201"), "/images/skill/skill_prog_3_3.png");
  assert.equal(urls.get("2356"), "/images/skill/skill_prog_2_1.png");
  assert.equal(urls.get("2357"), "/images/skill/skill_prog_3_1.png");
  for (const [index, id] of [1352, 1353, 1354, 1355, 1356, 1357].entries()) {
    assert.equal(urls.get(String(id)), "/images/skill/skill_prog_" + (index + 1) + "_2.png");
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

test("progression icons cover six elements and only documented sizes", () => {
  const { icons, additionalIcons } = JSON.parse(readFileSync(new URL("../../../../data/catalog/weapon-skill-icons.v1.json", import.meta.url), "utf8"));
  const files = new Set([...Object.values(icons), ...additionalIcons]);
  for (const prefix of ["skill_prog_", "skill_prog_m_"]) {
    for (let element = 1; element <= 6; element++) {
      for (let size = 1; size <= 3; size++) {
        const file = prefix + element + "_" + size + ".png";
        assert.ok(files.has(file), file);
      }
    }
  }
  assert.deepEqual([...files].filter(file => file.startsWith("skill_prog_k_")).sort(),
    [1, 2, 3, 4, 5, 6].map(element => "skill_prog_k_" + element + "_3.png"));
});
