import * as React from "react";
import { CharacterSection } from "./CharacterSection";
import { Gem, X } from "lucide-react";
import { artifactSlots, effectValues, findOption, groups, options, quirks, type Skill } from "./artifactOptions";
import { isCalculatedArtifact } from "@gbf/calculator/character/characterArtifact.js";

function ArtifactRow({ slot, skill, auto, onChange }: {
  slot: number; skill?: Skill; auto: boolean; onChange: (next?: Skill) => void;
}) {
  const label = "AF" + slot + "枠目";
  const [group, groupName] = slot <= 2 ? groups[0] : slot === 3 ? groups[1] : groups[2];
  const choices = options.filter(item => item.group === group);
  const saved = findOption(skill);
  const option = saved?.group === group ? saved : undefined;
  const values = option ? effectValues(option.key) : [];
  const fixedStat = option?.key === "attack_power" || option?.key === "hp";
  const note = !skill ? "" : saved && !option ? "旧設定（対象グループ外）" : !option || !isCalculatedArtifact(option.key) ? "保存のみ" :
    fixedStat && !auto ? "入力済みの表示値に含めてください" :
    option.key === "battle_start_random_buffs" && skill.effectValue !== "5個" ? "戦闘画面で攻撃UP・上限UPを指定" : "";
  return <div className="af-skill-row">
    <span className="af-slot-index">{slot}</span>
    <select aria-label={label + "のスキル"} title={skill?.name} value={option?.key ?? (skill ? "imported" : "")}
      onChange={event => {
        const selected = choices.find(item => item.key === event.currentTarget.value);
        if (!selected) return onChange();
        const skillId = selected.key === "battle_start_random_buffs" ? "50211" : "0";
        onChange({ slot, name: selected.label, skillId, effectValue: effectValues(selected.key)[0][0] });
      }}>
      <option value="">未設定</option>
      {skill && !option && <option value="imported" disabled>{skill.name}</option>}
      <optgroup label={groupName}>
        {choices.map(o => <option value={o.key} key={o.key}>{o.label}</option>)}
      </optgroup>
    </select>
    <select aria-label={label + "の効果量"} value={skill?.effectValue ?? ""} disabled={!option}
      onChange={event => skill && onChange({ ...skill, effectValue: event.currentTarget.value })}>
      {!skill && <option value="">—</option>}
      {skill && !values.flat().includes(skill.effectValue) &&
        <option value={skill.effectValue}>{skill.effectValue || "取込値"}</option>}
      {values.map((row, i) => row.length === 1
        ? <option key={i} value={row[0]}>{row[0].startsWith("Lv") ? row[0] : "Lv" + (i + 1) + "  " + row[0]}</option>
        : <optgroup key={i} label={"Lv" + (i + 1)}>{row.map(value =>
          <option key={value} value={value}>Lv{i + 1}　{value}</option>)}</optgroup>)}
    </select>
    <button type="button" className="icon-button" aria-label={label + "を解除"} title="解除"
      disabled={!skill} onClick={() => onChange()}><X size={15} /></button>
    {skill && (skill.name.length > 14 || note) && <small>
      {skill.name.length > 14 && skill.name}{note && <strong>{note}</strong>}
    </small>}
  </div>;
}

export function CharacterArtifactSettings({ skills, auto, onChange }: {
  skills: Skill[]; auto: boolean; onChange: (skills: Skill[]) => void;
}) {
  const slots = artifactSlots(skills);
  const preset = quirks.find(q => slots.every(skill => skill?.effectValue === q.name));
  const manual = React.useRef<Skill[]>([]);
  function setSlot(index: number, skill?: Skill) {
    const next = slots.slice();
    next[index] = skill;
    onChange(next.flatMap((item, i) => item ? [{ ...item, slot: i + 1 }] : []));
  }
  return <CharacterSection className="character-stat-settings character-af" title="アーティファクト（AF）"
    onReset={() => { manual.current = []; onChange([]); }}
    icon={<Gem size={17} />} extra={<span className="limit-bonus-heading-note">{skills.length} / 4</span>}>
    <label>スキル構成
      <select aria-label="AFのスキル構成" value={preset?.name ?? ""} onChange={event => {
        const next = quirks.find(q => q.name === event.currentTarget.value);
        if (!preset) manual.current = skills;
        onChange(next ? next.effects.map((name, i) => ({ slot: i + 1, skillId: "0", name, effectValue: next.name })) : manual.current);
      }}>
        <option value="">任意設定</option>
        <optgroup label="クァーキー（固定4枠）">
          {quirks.map(q => <option key={q.name} value={q.name}>{q.name}</option>)}
        </optgroup>
      </select>
    </label>
    {preset ? <>
      <p className="supporting-text">クァーキー・Lv1固定。戦闘で発動します。未実測の効果量・抽選率は暫定です。</p>
      {preset.effects.map((effect, i) => <div className="af-fixed-row" key={i}>
        <span className="af-slot-index">{i + 1}</span>{effect}
      </div>)}
    </> : <>
      <p className="supporting-text">1・2枠目はグループⅠ、3枠目はⅡ、4枠目はⅢから選択。</p>
      {slots.map((skill, i) => <ArtifactRow key={i} slot={i + 1} skill={skill} auto={auto}
        onChange={next => setSlot(i, next)} />)}
    </>}
  </CharacterSection>;
}
