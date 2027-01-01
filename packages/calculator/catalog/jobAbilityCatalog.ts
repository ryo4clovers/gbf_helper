import { readFileSync } from "node:fs";
import path from "node:path";
import { weaponAbilityActions } from "../protagonist/weaponAbilityActions.js";
import type { JobAbility, JobAbilityConfig } from "../protagonist/protagonistAbilities.js";

interface CandidateData {
  abilities: Record<string, { name: string; comment: string; category: JobAbility["filterCategory"] }>;
  jobs: Record<string, { slot_caps: { ex: number; base: number; zenith_limit: number }; ex_ability_ids: string[]; limit_ability_ids: string[]; base_ability_ids: string[] }>;
}
const cleanName = (name: string) => name.replace(/[（(].*$/, "").trim();
const normalizeName = (name: string) => cleanName(name).replace(/[＋+]$/, "");
function section(markdown: string, heading: string) {
  return markdown.split(`## ${heading}`)[1]?.split(/\n## /)[0] ?? "";
}

export function jobAbilityFile(knowledgeBasePath: string) {
  return path.join(knowledgeBasePath, "abilities", "free-slot-candidates.json");
}

/** Existing sanitized knowledge only; no account/capture files or new numeric combat claims. */
export function createJobAbilityConfigs(knowledgeBasePath: string, documents: { slug: string; jobId: string; classTier: string; markdown: string }[]): Map<string, JobAbilityConfig> {
  const data: CandidateData = JSON.parse(readFileSync(jobAbilityFile(knowledgeBasePath), "utf8"));
  // Resolve icons from existing Markdown evidence; ambiguous names keep the text fallback.
  const iconsByName = new Map<string, Set<string>>();
  const ownIcons = new Map<string, Map<string, Set<string>>>();
  for (const doc of documents) {
    const icons = new Map<string, Set<string>>();
    for (const match of doc.markdown.matchAll(/!\[([^\]]+)\]\((?:\.\.\/){1,2}_image\/ability\/([A-Za-z0-9_-]+\.png)\)/g)) {
      const name = normalizeName(match[1]);
      const url = "/images/ability/" + match[2];
      for (const map of [icons, iconsByName]) {
        const values = map.get(name) ?? new Set<string>(); values.add(url); map.set(name, values);
      }
    }
    ownIcons.set(doc.slug, icons);
  }
  const iconFor = (doc: { slug: string }, name: string) => {
    const values = ownIcons.get(doc.slug)?.get(normalizeName(name)) ?? iconsByName.get(normalizeName(name));
    return values?.size === 1 ? [...values][0] : undefined;
  };
  const configs = new Map<string, JobAbilityConfig>();
  const exIds = [...new Set(Object.values(data.jobs).flatMap(j => j.ex_ability_ids))];
  for (const doc of documents) {
    const fixedCount = doc.classTier === "ClassI" ? 2 : ["ClassII", "ClassIII", "エクストラ"].includes(doc.classTier) ? 3 : 1;
    const headers = [...section(doc.markdown, "アビリティ構成").matchAll(/^### アビリティ(\d+):\s*(.+)$/gm)];
    const fixed = headers.filter(m => Number(m[1]) <= fixedCount).map(m => ({
      id: `${doc.slug}:fixed:${m[1]}`, name: cleanName(m[2]),
      imageUrl: iconFor(doc, cleanName(m[2])),
      minimumJobLevel: Number(m[2].match(/Lv(\d+)で習得/)?.[1] ?? 1),
      battleStatus: weaponAbilityActions[`${doc.slug}:fixed:${m[1]}`]?.description ||
        (weaponAbilityActions[`${doc.slug}:fixed:${m[1]}`] ? "対応メイン武器で使用可能・一部効果未実装" :
        doc.jobId === "100501" && m[1] === "1" ? "即奥義、使用前の闘心Lvに応じて攻撃50〜100%・上限10〜60%・貫撃10〜35%（3T）。ジョブLv50で闘心＋1を追加" : "戦闘効果未実装"),
    }));
    if (fixed.length !== fixedCount) throw new Error(`${doc.slug}: fixed ability coverage is incomplete`);
    let entry = data.jobs[doc.slug];
    const derived = !entry;
    if (!entry && ["class1-fighter", "class1-lancer", "class1-wizard"].includes(doc.slug)) {
      const peer = documents.find(d => d.classTier === "ClassII" && d.jobId.slice(0, 2) === doc.jobId.slice(0, 2));
      const peerEntry = peer && data.jobs[peer.slug];
      if (!peerEntry) throw new Error(`${doc.slug}: missing series candidate evidence`);
      entry = { ...peerEntry, ex_ability_ids: exIds.filter(id => !fixed.some(a => normalizeName(a.name) === normalizeName(data.abilities[id].name))), base_ability_ids: [] };
    }
    const ranger = doc.jobId === "170501";
    if (!entry) throw new Error(`${doc.slug}: candidate coverage is incomplete`);
    const candidateRows: JobAbility[] = ([['ex', entry.ex_ability_ids], ['limit', entry.limit_ability_ids], ['base', entry.base_ability_ids]] as const)
      .flatMap(([category, ids]) => ids.map(id => {
        const a = data.abilities[id];
        if (!a) throw new Error(`unknown candidate: ${id}`);
        const action = weaponAbilityActions[id];
        const row: JobAbility = { id, name: a.name, imageUrl: iconFor(doc, a.name), description: a.comment, category,
          filterCategory: a.category,
          battleStatus: doc.jobId === "100501" && ["202071", "200721", "203961"].includes(id)
            ? id === "203961" ? "闘心Lv5で無窮の蒼剣を準備。次の行動で奥義・全回復・敵強化全消去、以降2回行動・確定TA・与ダメージ20%UP"
              : id === "200721" ? "奥義ゲージ100%消費。4T攻防50%UP・確定TA・追撃30%・弱体無効、アビリティ使用不可"
              : "4倍・攻防25%DOWN（命中指定時）、自身の上限50%UP（2T）。ウールヴ／無窮で自動発動" :
            action?.requiredJob && action.requiredJob !== doc.jobId ? "このジョブでの戦闘効果未実装" :
            action?.description || (action ? "武器連動と使用間隔に対応・一部効果未実装" : "戦闘効果未実装") };
        // Own explicit unlock levels only. Inherited source-job training is not represented in deck settings.
        const own = [...section(doc.markdown, "リミットアビリティ").matchAll(/^### (.+)$/gm)]
          .find(m => normalizeName(m[1]) === normalizeName(a.name));
        const level = own?.[1].match(/Lv(\d+)で習得/);
        if (level) row.minimumJobLevel = Number(level[1]);
        const perfection = [...section(doc.markdown, "極致の証").matchAll(/^### (.+)$/gm)]
          .find(m => normalizeName(m[1]) === normalizeName(a.name) && /段階6/.test(m[1]));
        if (perfection) row.minimumPerfectionProofLevel = 6;
        return row;
      }));
    configs.set(doc.jobId, {
      fixed, freeSlots: (doc.classTier === "ClassI" ? 3 : 4) - fixedCount,
      caps: { ex: entry.slot_caps.ex, limit: entry.slot_caps.zenith_limit, base: entry.slot_caps.base },
      ...(doc.classTier === "オリジン" ? { limitCapIncreaseLevel: doc.jobId === "130501" ? 40 : 30 } : {}),
      candidates: candidateRows, coverage: derived ? "同系列リミット候補・共通EXプールから導出（候補一覧未観測）" : "既存候補一覧を収録（習得済みアカウントの観測範囲）",
      verificationStatus: "下書き", observedOn: ranger ? "2026-12-31" : "2026-09-07",
      evidence: ranger ? "knowledge/jobs/origin1/origin1-ranger-origin.md、knowledge/abilities/README.md。実機ジョブLv50で自由枠8ページ、リミット2ページを照合。低Lv時の習得制限は別途確認。" : "knowledge/abilities/free-slot-candidates.json / knowledge/mechanics/abilities.md / 各ジョブMarkdown。ClassI自由1枠は要再検証。習得・源ジョブLv/極致・武器等の追加条件は別途確認。Origin枠上限増加Lv: clover公開調査2026-10-05 https://gbf.wiki/Fighter_Origin#Level_Bonuses / https://gbf.wiki/Lancer_Origin#Level_Bonuses / https://gbf.wiki/Wizard_Origin#Level_Bonuses（実機未再検証）。",
    });
  }
  return configs;
}
