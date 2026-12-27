import { loadIncrementalWeaponCatalog } from "../weapon/weaponCatalog.js";
import { aggregateConnection, weaponSkillCoverage } from "./catalogCoverage.js";

export function createWeaponSkillDirectory() {
  const { weapons, skills } = loadIncrementalWeaponCatalog();
  const bySkill = new Map<string, { id: string; name: string; element: string; weaponKindCode: string; selectable: boolean }[]>();
  for (const weapon of weapons.values()) {
    const ids = new Set(weapon.skillSlots.map(s => s.skillId));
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
      source: skill.source, connection: aggregateConnection(coverage), weapons: bySkill.get(skill.skillId) ?? [],
      effectKinds: [...new Set(skill.effects.map(effect => effect.kind))],
      effects: coverage.map(({ name, scope, verificationStatus, connection, amounts, flow }) => ({
        name, scope, verificationStatus, connection, amounts, flow })),
      observations: skill.effects.filter(e => e.verificationStatus === "検証済み" && e.confirmedAt)
        .map(e => ({ level: e.skillLevel, date: e.confirmedAt, note: e.source })) };
  }).sort((a, b) => Number(a.id) - Number(b.id));
}
