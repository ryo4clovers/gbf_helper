import { resolveCharacterLbSlots } from "../../character/characterLbSlots.js";
import { catalogCharacterLbLayout } from "../../character/characterCatalogView.js";
import { parseCalculatorDeckConfig } from "../calculatorDeckConfig.js";
import { applyCalculatorDeckEquipmentRules } from "../calculatorDeckEquipmentRules.js";
import { createSelectableJobCatalog } from "../../catalog/jobCatalogView.js";
import { calculateJobCompletionBonuses } from "../../protagonist/jobCompletionBonusConfig.js";
import { loadJobFallbackWeaponCatalog } from "../../catalog/jobFallbackWeaponCatalog.js";
import { loadIncrementalSummonCatalog } from "../../summon/summonCatalog.js";
import { destroyerEffects, destroyerStages, loadIncrementalWeaponCatalog, type IncrementalWeaponCatalog } from "../../weapon/weaponCatalog.js";
import type { CalculatorDeckConfig, DeckSkill } from "../../types/index.js";

interface WeaponSkillStage {
  excludedSkillsReason?: string;
  /** Undefined keeps the catalogued skill. Null excludes the first skill. */
  replacement?: DeckSkill | null;
  godshield?: DeckSkill | null;
  godstrike?: DeckSkill | null;
  godstrikeWarning?: string;
  opusThirdId?: string;
  telumaId?: string | null;
  telumaWarning?: string;
  warning?: string;
  maximumSkillLevel?: number;
}

function resolveWeaponSkillStages(config: CalculatorDeckConfig, catalog: IncrementalWeaponCatalog) {
  const result = new Map<number, WeaponSkillStage>();
  let hasOpus = false;
  let hasDestroyer = false;
  let hasDraconic = false;
  let hasZhuqueLyrewings = false;
  let hasManewhip = false;
  for (const weapon of [...config.weapons].sort((a, b) => a.slot - b.slot)) {
    if (weapon.weaponId === "1040008900") {
      if (hasManewhip) result.set(weapon.slot, {
        excludedSkillsReason: "青竜髭刃は編成に1本までです。後続の疾駆と攻刃を除外しました。",
      });
      hasManewhip = true;
      continue;
    }
    if (weapon.weaponId === "1040805100") {
      if (hasZhuqueLyrewings) result.set(weapon.slot, {
        excludedSkillsReason: "朱雀翼弦は編成に1本までです。先頭枠以外の呪印と紅蓮の攻刃を除外しました。",
      });
      hasZhuqueLyrewings = true;
      continue;
    }
    const slots = catalog.weapons.get(weapon.weaponId)?.skillSlots;
    const first = slots?.find(s => s.sourceKey === "skill1");
    const skill = first && catalog.skills.get(first.skillId);
    // The fixed Draconic first skill also identifies imports without a series ID.
    if (skill?.effects.some(effect => effect.exclusiveGroup === "draconic-ex")) {
      const second = slots?.find(s => s.sourceKey === "skill2");
      const selected = weapon.skill2Id ?? second?.skillId;
      // Barrier is interchangeable. Judgment belongs to the weapon's own element.
      const judgment = second && catalog.skills.get(second.skillId)?.effects.some(e => e.kind === "neutral-foe-damage-up");
      if (selected === "1452" || (judgment && selected === second?.skillId)) {
        result.set(weapon.slot, hasDraconic
          ? { telumaId: null, telumaWarning: "ドラゴニックウェポンは編成に1本までです。後続の第2スキルを除外しました。" }
          : { telumaId: selected });
      } else if (second?.skillId === "1452" || judgment) {
        result.set(weapon.slot, { telumaId: null,
          telumaWarning: `第2スキル（${selected}）が登録例と異なるため計算から除外しました。` });
      }
      hasDraconic = true;
      continue;
    }
    if (skill?.godblade) {
      if (hasDestroyer) {
        result.set(weapon.slot, { replacement: null, godshield: null, godstrike: null,
          warning: "破壊の標は編成に1本までです。先頭枠以外の神刃・神守・神撃を除外しました。" });
        continue;
      }
      hasDestroyer = true;
      if (weapon.level === undefined) {
        result.set(weapon.slot, { replacement: null, godshield: null, godstrike: null, warning: "武器Lv不明のため破壊の神刃・神守・神撃を除外しました。" });
        continue;
      }
      const cap = weapon.uncapLevel ?? 5;
      const level = Math.min(weapon.level, cap >= 5 ? 200 : cap === 4 ? 150 : 100);
      const resolved: WeaponSkillStage = {};
      const third = slots?.find(s => s.sourceKey === "skill3");
      const strike = third && catalog.skills.get(third.skillId);
      if (strike?.skillId === "2654") {
        // A blank ID cannot identify the chosen anklet. Keep its provenance and never synthesize a replacement ID.
        resolved.godstrike = null;
        if (weapon.anklet && level >= 150) {
          const wind = weapon.weaponId === "1040621200";
          const elementCode = wind ? "4" : "5";
          const common = { elementCode, protagonistOnly: level < 200, verificationStatus: "下書き" as const,
            activationCondition: { kind: "skill-boost-range" as const, boostGroup: "any" as const, minimumPercent: 280,
              targetSkillNamePrefixes: wind ? ["風","竜巻","乱気","嵐竜方陣","畏風禁呪"] : ["光","雷電","天光","騎解方陣","喪爛禁呪"] } };
          const effects: NonNullable<DeckSkill["effects"]> = [
            { ...common, kind: "elemental-superiority-damage-up", amountPercent: 30 },
            { ...common, kind: "elemental-damage-reduction", incomingElementCode: wind ? "3" : "6", amountPercent: 30 },
          ];
          if (weapon.anklet === "神撃") {
            effects.push({ ...common, kind: "normal-only-damage-cap-up", amountPercent: 10 },
              { ...common, kind: "separate-normal-supplemental-damage", amountFlat: 20000 });
          } else {
            effects.push({ ...common, kind: weapon.anklet === "神技" ? "ability-damage-cap-up" : "charge-damage-cap-up", amountPercent: 50 },
              { ...common, kind: "weapon-event" });
          }
          resolved.godstrike = { id: strike.skillId, name: "闘争の" + weapon.anklet + (level >= 200 ? "II" : "") + "（手動）",
            sourceKey: "skill3", verificationStatus: "下書き", source: strike.source, effects };
        }
      }
      if (strike?.godstrike) {
        if (weapon.skill3Id !== undefined && weapon.skill3Id !== strike.skillId) {
          resolved.godstrike = null;
          resolved.godstrikeWarning = `破壊の標の第3スキル（${weapon.skill3Id}）は登録構成と異なるため神撃を除外しました。`;
        } else if (level < 150) {
          resolved.godstrike = null;
        } else if (level < 200) {
          resolved.godstrike = { sourceKey: "skill3", name: "闘争の神撃", source: strike.source, verificationStatus: "下書き",
            effects: strike.effects.map(effect => ({ ...effect, protagonistOnly: true })) };
          resolved.godstrikeWarning = "闘争の神撃の強化前の本家IDは未照合です。主人公限定で暫定適用しました。";
        }
      }
      const stage = destroyerStages.find(s => level >= s.level);
      const second = slots?.find(s => s.sourceKey === "skill2");
      const shield = second && catalog.skills.get(second.skillId);
      const unconfirmed: string[] = [];
      for (const [kind, sourceKey, key, entry] of [
        ["godblade", "skill1", "replacement", skill],
        ["godshield", "skill2", "godshield", shield],
      ] as const) {
        const definition = entry?.[kind];
        if (!entry || !definition) continue;
        if (!stage) resolved[key] = null;
        else if (stage.tier !== definition.tier) {
          resolved[key] = { sourceKey, name: stage[kind], source: entry.source, verificationStatus: "下書き",
            effects: destroyerEffects(kind, stage, definition.elementCode, entry.source) };
          unconfirmed.push(stage[kind]);
        }
      }
      if (unconfirmed.length) {
        resolved.warning = `${unconfirmed.join("・")}のこの属性・段階の本家IDは未照合です。武器Lvに対応する効果を暫定適用しました。`;
      }
      result.set(weapon.slot, resolved);
      continue;
    }
    const stages = skill?.opusMajesty;
    if (!stages) continue;
    if (hasOpus) {
      result.set(weapon.slot, { replacement: null, warning: "終末の神器は編成に1本までです。先頭枠以外の第1スキルを除外しました。" });
      continue;
    }
    hasOpus = true;
    if (weapon.level === undefined) {
      result.set(weapon.slot, { replacement: null, warning: "武器Lv不明のため神威・神醒の段階を判定できず、第1スキルを除外しました。" });
      continue;
    }
    const level = weapon.uncapLevel !== undefined && weapon.uncapLevel < 6 ? Math.min(200, weapon.level) : weapon.level;
    // Transcendence 5 can be unlocked at Lv240, before reaching the new Lv250 cap.
    const stage: WeaponSkillStage = level < 240 ? { maximumSkillLevel: 20 } : {};
    // Falsehood is shared across elements. The light pendulum stays limited to the two light weapons.
    if (weapon.skill3Id === "1726" ||
        (weapon.skill3Id === "2228" && (weapon.weaponId === "1040017000" || weapon.weaponId === "1040017100"))) {
      stage.opusThirdId = weapon.skill3Id;
    }
    if (level < 230) {
      stage.replacement = level < 220 ? stages.initial : stages.upgraded;
      stage.warning = "神威の強化前後の本家IDは未照合です。武器Lvに対応する神威の攻撃・最大HPを暫定適用しました。";
    }
    result.set(weapon.slot, stage);
  }
  return result;
}

export function loadDeckContext(input: unknown) {
  const catalog = loadIncrementalWeaponCatalog();
  const fallbackWeaponCatalog = loadJobFallbackWeaponCatalog();
  const jobCatalog = createSelectableJobCatalog();
  const config: CalculatorDeckConfig = applyCalculatorDeckEquipmentRules(parseCalculatorDeckConfig(input), {
    jobs: jobCatalog,
    fallbackWeapons: fallbackWeaponCatalog,
    weapons: catalog,
  });
  for (const character of config.characters) {
    if (!character.limitBonuses?.slotLevels) continue;
    character.limitBonuses = resolveCharacterLbSlots(catalogCharacterLbLayout(character.characterId), character.limitBonuses);
  }
  const summonCatalog = loadIncrementalSummonCatalog();
  const selectedJob = jobCatalog.jobs.find((job) => job.jobId === config.protagonist.jobId);
  // Missing completion data is unknown, never the UI's default of all jobs.
  const completion = calculateJobCompletionBonuses(
    config.protagonist.completedJobIds ?? [],
    jobCatalog.jobs,
    selectedJob,
  );
  const weaponSkillStages = resolveWeaponSkillStages(config, catalog);
  return { config, catalog, fallbackWeaponCatalog, jobCatalog, summonCatalog, selectedJob, completion, weaponSkillStages };
}

export type DeckContext = ReturnType<typeof loadDeckContext>;
