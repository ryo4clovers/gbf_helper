import { abilityIssue, abilityCaps, validateAbilitySelection } from "./protagonist-abilities.js";

export function createProtagonistAbilityEditor(protagonist, config, onChange) {
  const section = document.createElement("section");
  section.className = "protagonist-ability-editor";
  const heading = document.createElement("h3"); heading.textContent = "アビリティ装備"; section.append(heading);
  if (!config) { section.append(document.createTextNode("候補未登録・装備条件未確認")); return section; }
  for (const [index, ability] of config.fixed.entries()) {
    const row = document.createElement("p");
    const issue = abilityIssue(ability, protagonist);
    row.textContent = `${index + 1}アビ（ジョブ固定）: ${ability.name} — ${issue || ability.battleStatus}`;
    section.append(row);
  }
  const selected = protagonist.abilityIds ?? [];
  const labels = { ex: "EX", limit: "リミット", base: "ベース" };
  for (let slot = 0; slot < config.freeSlots; slot++) {
    const label = document.createElement("label"); label.textContent = `${config.fixed.length + slot + 1}アビ（選択枠）`;
    const select = document.createElement("select"); select.dataset.abilitySlot = String(slot); select.setAttribute("aria-label", label.textContent);
    const empty = document.createElement("option"); empty.value = ""; empty.textContent = "未装備"; select.append(empty);
    for (const category of ["ex", "limit", "base"]) {
      const group = document.createElement("optgroup"); group.label = labels[category];
      for (const a of config.candidates.filter(a => a.category === category)) {
        const candidate = Array.from({ length: config.freeSlots }, (_, i) => i === slot ? a.id : selected[i] ?? null);
        let issue = "";
        try { validateAbilitySelection({ ...protagonist, abilityIds: candidate }, config); } catch (error) { issue = error.message; }
        const option = document.createElement("option"); option.value = a.id;
        option.textContent = `${a.name} — ${issue || a.battleStatus}`;
        option.disabled = !!issue; group.append(option);
      }
      if (group.children.length) select.append(group);
    }
    if (selected[slot] && !config.candidates.some(a => a.id === selected[slot])) {
      const unknown = document.createElement("option"); unknown.value = selected[slot]; unknown.textContent = `${selected[slot]}（装備不可・選び直してください）`; select.append(unknown);
    }
    select.value = selected[slot] ?? "";
    select.addEventListener("change", () => {
      const next = Array.from({ length: config.freeSlots }, (_, i) => i === slot ? select.value || null : selected[i] ?? null);
      onChange(next, slot);
    });
    const a = config.candidates.find(a => a.id === selected[slot]);
    const note = document.createElement("small"); note.textContent = a ? `${labels[a.category]} / ${a.description} / ${a.battleStatus}` : "未装備";
    label.append(select, note); section.append(label);
  }
  const caps = abilityCaps(protagonist, config);
  const note = document.createElement("p"); note.className = "supporting-text";
  note.textContent = `EX最大${caps.ex} / リミット最大${caps.limit} / ベース最大${caps.base}（自由枠計${config.freeSlots}）。${config.verificationStatus}・${config.observedOn}。${config.coverage}。習得済みかは別途確認してください。`;
  note.title = config.evidence; section.append(note);
  if (config.fixed.length > 1) {
    const uncertainty = document.createElement("small"); uncertainty.textContent = "固定枠・自由1枠は既存資料に基づく暫定設定（ClassIの自由枠数は要再検証）"; section.append(uncertainty);
  }
  return section;
}

/** Compact loadout display. Only a separate dialog contains selection controls. */
export function createProtagonistAbilitySummary(protagonist, config, onOpen) {
  const section = document.createElement("section");
  section.className = "protagonist-ability-summary";
  const header = document.createElement("div"); header.className = "ability-summary-heading";
  const heading = document.createElement("h3"); heading.textContent = "主人公アビリティ";
  const change = document.createElement("button"); change.type = "button"; change.className = "tonal-button";
  change.textContent = "アビリティを変更"; change.disabled = !config;
  change.setAttribute("aria-haspopup", "dialog"); change.setAttribute("aria-controls", "protagonist-ability-dialog");
  change.addEventListener("click", () => onOpen()); header.append(heading, change); section.append(header);
  if (!config) { section.append(document.createTextNode("候補未登録・装備条件未確認")); return section; }
  const list = document.createElement("div"); list.className = "ability-slot-list";
  const entries = [...config.fixed.map(ability => ({ ability, fixed: true })),
    ...Array.from({ length: config.freeSlots }, (_, slot) => ({
      ability: config.candidates.find(a => a.id === protagonist.abilityIds?.[slot]),
      unknownId: protagonist.abilityIds?.[slot], slot, fixed: false,
    }))];
  entries.forEach(({ ability, unknownId, slot, fixed }, index) => {
    const name = ability?.name ?? (unknownId ? `${unknownId}（装備不可）` : "未装備");
    const issue = ability ? abilityIssue(ability, protagonist) : "";
    const button = document.createElement("button"); button.type = "button"; button.className = "ability-slot";
    button.setAttribute("aria-label", `${index + 1}アビ: ${name}（${fixed ? "固定・確認" : "選択枠・変更"}）`);
    button.setAttribute("aria-haspopup", "dialog"); button.setAttribute("aria-controls", "protagonist-ability-dialog");
    button.title = [name, fixed ? "ジョブ固定" : "選択枠", issue].filter(Boolean).join(" / ");
    button.dataset.abilityIndex = String(index);
    button.addEventListener("click", () => onOpen(slot, index));
    const art = document.createElement("span"); art.className = "ability-slot-art"; art.setAttribute("aria-hidden", "true");
    const fallback = document.createElement("span"); fallback.className = "ability-art-fallback";
    fallback.textContent = ability || unknownId ? String(index + 1) : "+"; art.append(fallback);
    if (/^\/images\/ability\/[A-Za-z0-9_-]+\.png$/.test(ability?.imageUrl ?? "")) {
      const image = document.createElement("img"); image.src = ability.imageUrl; image.alt = "";
      image.width = 48; image.height = 48; image.loading = "lazy"; image.decoding = "async";
      image.addEventListener("load", () => art.classList.add("image-loaded"));
      image.addEventListener("error", () => image.remove()); art.append(image);
    }
    const label = document.createElement("span"); label.className = "ability-slot-name"; label.textContent = name;
    const meta = document.createElement("small"); meta.textContent = `${index + 1}アビ${fixed ? "・固定" : ""}${issue ? "・条件未達" : ""}`;
    button.append(art, label, meta); list.append(button);
  });
  section.append(list);
  return section;
}
