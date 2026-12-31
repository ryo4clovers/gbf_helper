import { readFileSync } from "node:fs";
import { catalogPath } from "@gbf/shared/paths.mjs";
import { z } from "zod";
import { loadIncrementalWeaponCatalog } from "../weapon/weaponCatalog.js";
import { aggregateConnection, weaponSkillCoverage } from "./catalogCoverage.js";

export function createWeaponSkillDirectory() {
  const icons = z.object({ icons: z.record(z.string().regex(/^skill_[a-z0-9_]+\.png$/)) })
    .parse(JSON.parse(readFileSync(catalogPath("weapon-skill-icons.v1.json"), "utf8"))).icons;
  const { weapons, skills } = loadIncrementalWeaponCatalog();
  const bySkill = new Map<string, { id: string; name: string; element: string; weaponKindCode: string; selectable: boolean }[]>();
  for (const weapon of weapons.values()) {
    const ids = new Set(weapon.skillSlots.flatMap(s => s.upgrade ? [s.skillId, s.upgrade.skillId] : [s.skillId]));
    const lightOpus = ["1040017000", "1040017100"].includes(weapon.weaponId);
    if (lightOpus) ids.add("2228");
    for (const id of ids) {
      const list = bySkill.get(id) ?? [];
      list.push({ id: weapon.weaponId, name: weapon.name, element: weapon.elementCode ?? "",
        weaponKindCode: weapon.weaponKindCode, selectable: id === "2228" });
      bySkill.set(id, list);
    }
  }
  return [...skills.values()].map(skill => {
    const coverage = weaponSkillCoverage(skill, true);
    return { id: skill.skillId, name: skill.name, description: skill.description, status: skill.verificationStatus,
      ...(icons[skill.skillId] ? { imageUrl: "/images/skill/" + icons[skill.skillId] } : {}),
      source: skill.source, connection: aggregateConnection(coverage), weapons: bySkill.get(skill.skillId) ?? [],
      effectKinds: [...new Set(skill.effects.map(effect => effect.kind))],
      effects: coverage.map(({ name, scope, verificationStatus, connection, amounts, flow }) => ({
        name, scope, verificationStatus, connection, amounts, flow })),
      observations: skill.effects.filter(e => e.verificationStatus === "検証済み" && e.confirmedAt)
        .map(e => ({ level: e.skillLevel, date: e.confirmedAt, note: e.source })) };
  }).sort((a, b) => (Number(a.id) || Infinity) - (Number(b.id) || Infinity) || a.id.localeCompare(b.id));
}
