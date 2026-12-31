import { resolveCharacterModelId } from "@gbf/calculator/character/characterIdentity.js";
import type { CalculatorDeckCharacterConfig } from "@gbf/calculator/types/index.js";
import { FastForward, UserRound } from "lucide-react";
import { AutoSwitches } from "../shared/AutoSwitches.js";
import { characterAutoSlots, setAutoEnabled } from "../shared/fullAuto.js";
import { CharacterSection } from "./CharacterSection";
import { characterDefaults, characterLevelCaps, characterStage, characterStageName } from "./characterLevels";
import { CharacterArtifactSettings } from "./CharacterArtifact";
import { CharacterEnhancements } from "./CharacterEnhancements";
import { characterLBLayout } from "./characterLBLayouts";
import { characterBoard, CharacterBonusGrid, StandardBonusGrid } from "./CharacterLimitBonuses";
import { slotDrag } from "./slotDrag";
import type { Payload } from "@gbf/ui/payload";
import * as React from "react";
import { useFormation, elementMeta, characterPlusBonus, editDeck, openEditor } from "./formation";
import { Art, EditorDialog, NumberField, settingsEvents, SlotSettings, ChangeHighlight } from "./Controls";
import { numberFormat } from "./damageView";
import { CardStats, UncapStars } from "./CardStats";

export function statModeLabel(mode?: string) {
  return mode === "auto" ? "自動算出" : "任意入力";
}

export function Characters({ slots }: {slots:number[]}) {
  const { catalogs, deck, actions } = useFormation();
  if (!catalogs) return null;
  return slots.map((slot) => {
    const character = deck.characters.find((c) => c.slot === slot);
    const master = character && actions!.catalogCharacter(character.characterId);
    const element = elementMeta[master?.elementCode];
    const name = master?.name ?? character?.nameHint ?? character?.characterId ?? "キャラクターを選択";
    const front = slot <= 3;
    const stage = character && characterStage(characterLevelCaps(master ?? character), character);
    return (
      <article
        key={slot}
        className={"character-slot " + (character ? "occupied" : "empty")}
        title={character ? "右クリックでキャラクター情報を設定" : undefined}
        {...slotDrag({ kind: "character", slot, position: front ? "front" : "back" }, !!character)}
        {...settingsEvents(character && (() => openEditor("character-settings", slot)))}
      >
        <button
          type="button"
          className="character-choice"
          aria-label={(front ? "前衛" + slot : "サブ" + (slot - 3)) + "のキャラクターを選択"}
          onClick={() => openEditor("character", slot)}
        >
          <Art
            className={"character-art " + (element?.className ?? "unknown")}
            src={master?.imageUrl}
            alt={name + "のキャラクター画像"}
            fallback={character ? "♟" : "+"}
          >
            <span className="slot-badge">{front ? "FRONT " + slot : "SUB " + (slot - 3)}</span>
            <span className="rarity-badge" data-rarity={master?.rarity}>{master?.rarity ?? "—"}</span>
          </Art>
          <span className="character-slot-info">
            <span className="character-title">
              <span className="character-slot-name" title={name}>{name}</span>
              {character && <span className="character-level">Lv{character.level ?? "—"}</span>}
            </span>
            {character && (
              <span className="character-slot-meta">
                {element?.name ?? "属性不明"}・{master?.rarity ?? "未登録"}
              </span>
            )}
          </span>
        </button>
        {character && <SlotSettings label={name} open={() => openEditor("character-settings", slot)} />}
        {character && (
          <p className="character-parameter-summary" data-character-summary-slot={slot}>
            <span className="character-enhancements">
              {stage != null && stage > 5 ? <span className="uncap-stars">{characterStageName(stage)}</span> : <UncapStars level={stage} />}
              <span>+{character.plusMark ?? 0}・{statModeLabel(character.displayedStatMode)}</span>
            </span>
            <CardStats
              hp={character.hpOverride == null ? undefined : numberFormat.format(character.hpOverride)}
              attack={character.attackOverride == null ? undefined : numberFormat.format(character.attackOverride)}
            />
          </p>
        )}
        <ChangeHighlight value={character?.characterId ?? ""} />
      </article>
    );
  });
}
export const characterStatNames: Record<string, string> = {
  beforeBonuses: "環境補正前",
  base: "キャラ基礎",
  plus: "+",
  awakening: "覚醒",
  limitBonus: "LB",
  ring: "指輪",
  artifact: "アーティファクト",
  equipment: "装備",
  proficiency: "得意武器",
  partyLimitBonus: "主人公の全体HP LB",
  crossFate: "クロスフェイト",
  favorite: "お気に入りキャラ",
};
function breakdown(stats: Payload | undefined) {
  if (!stats) return "";
  return stats.breakdown
    ? ["attack", "hp"]
        .map(
          (key) =>
            `${key === "attack" ? "ATK" : "HP"}: ` +
            Object.entries(stats.breakdown[key])
              .map(([name, value]) => `${characterStatNames[name]} ${value}`)
              .join(" / "),
        )
        .join("\n")
    : stats.issues.join("\n");
}
function battle(entry: Payload | undefined) {
  if (!entry) return "戦闘最大HPを計算中…";
  const hp = entry.result;
  return hp
    ? `戦闘最大HP（暫定）: ${numberFormat.format(hp.hp)}\n表示HP ${hp.baseHp} / 武器HP ${hp.weaponSkillHpPercent}%${hp.hpOverskillPercent === undefined ? "" : `（400%上限・オーバースキル ${hp.hpOverskillPercent}%）`}${hp.weaponHpReductionPercent ? ` / 武器HP減少 ${hp.effectiveWeaponHpReductionPercent}%（別乗算・要検証）` : ""} / 加護HP ${hp.summonAuraPercent}%${hp.summonHpReductionPercent ? `（減少 ${hp.summonHpReductionPercent}%を含む・要検証）` : ""} / 久遠 ${entry.perpetuityRingPercent}% / 御朱印帳 ${entry.divineStampBookPercent}%${entry.artifactHpPercent ? ` / AF最大HP +${entry.artifactHpPercent}%（暫定）` : ""}${entry.ringOfDeathHpPercent ? ` / リング・オブ・デス ${entry.ringOfDeathHpPercent}%（暫定）` : ""} / 固定加算 ${hp.summonAuraFlatHp ?? 0}`
    : "戦闘最大HP: 表示HPを設定してください";
}
function AutoStats({ character, update, name, hasBoard }: {hasBoard:boolean;character:Payload;update:(change:(character:Payload)=>void)=>void;name:string}) {
  const { stats, battleHp } = useFormation();
  const fields: [string, number, number, (character: Payload, value: number) => void][] = [
    [
      "LB攻撃力合計",
      character.limitBonuses?.attackFlatBonus ?? 0,
      10000,
      (c: Payload, v: number) => {
        (c.limitBonuses ??= {}).attackFlatBonus = v;
        delete c.limitBonuses.attackLevels;
      },
    ],
    [
      "LBHP合計",
      character.limitBonuses?.hpFlatBonus ?? 0,
      10000,
      (c: Payload, v: number) => {
        (c.limitBonuses ??= {}).hpFlatBonus = v;
      },
    ],
  ];

  return (
    <details className="character-stat-settings" open={!hasBoard}>
      <summary>キャラ強化・ステータス内訳</summary>
      <p className="supporting-text">
        未設定の強化は0として計算。指輪・アーティファクトの登録済み固定値も反映します。久遠の別枠攻撃は表示ATKへ重複加算しません。
      </p>
      {!hasBoard && <CharacterSection className="character-lb" title="リミットボーナス" icon="★"
        onReset={() => update(c => { delete c.limitBonuses; })}>
        <div className="character-stat-fields">
          {fields.map(([label, value, max, set]) => (
            <NumberField
              key={label}
              label={label}
              aria-label={name + "の" + label}
              value={value}
              min={0}
              max={max}
              onValue={(v) => update((c) => set(c, v))}
            />
          ))}
        </div>
      </CharacterSection>}
      <p className="supporting-text">{breakdown(stats.find((s) => s.slot === character.slot))}</p>
      <p className="supporting-text">{battle(battleHp.find((s) => s.slot === character.slot))}</p>
    </details>
  );
}
export function CharacterDialog() {
  const { deck, dialog, actions } = useFormation();
  const character = deck.characters.find((c) => c.slot === dialog?.slot);
  const master = character && actions!.catalogCharacter(character.characterId);
  const id = master?.masterId ?? (character && resolveCharacterModelId(character.characterId));
  const layout = characterLBLayout(id);
  if (!dialog || !character) return null;
  const name = master?.name ?? character.nameHint ?? character.characterId;
  const auto = character.displayedStatMode === "auto";
  const board = characterBoard(resolveCharacterModelId(character.characterId));
  const autoSlots = characterAutoSlots(id ?? character.characterId, master?.styleId);
  const before = character.displayedStatMode === "beforeBonuses";
  const defaults = characterDefaults(master ?? character);
  const caps = characterLevelCaps(master ?? character);
  const stage = characterStage(caps, character);
  const maximum = caps[stage];
  const minimum = stage >= 5 ? caps[stage - 1] : 1;
  const autoLevels: number[] = master?.autoStatLevels ?? [];
  const canAuto = character.level != null && autoLevels.includes(character.level);
  const update = (change: (character: CalculatorDeckCharacterConfig & Payload) => void) => editDeck((d: Payload) => change(d.characters.find((c: Payload) => c.slot === dialog.slot)));
  function setGrowth(uncapLevel: number, level: number) {
    update(c => {
      c.uncapLevel = uncapLevel;
      c.level = level;
      if (auto && !autoLevels.includes(level)) {
        c.displayedStatMode = "manual";
        delete c.attackOverride;
        delete c.hpOverride;
      } else if (autoLevels.includes(level) && !before && c.attackOverride == null && c.hpOverride == null) {
        c.displayedStatMode = "auto";
      }
    });
  }
  return (
    <EditorDialog
      id="character-strengthening"
      title={<>
        <Art className={"character-art " + (elementMeta[master?.elementCode]?.className ?? "unknown")}
          src={master?.imageUrl} alt="" fallback={<UserRound size={22} />} />
        <span><small>キャラクター強化設定</small>{name}</span>
      </>}
      action={<CardStats hp={character.hpOverride?.toLocaleString("ja-JP")} attack={character.attackOverride?.toLocaleString("ja-JP")} />}
      data-character-slot={dialog.slot}
    >
      <div id="character-strengthening-fields">
        <div className="character-column">
          <CharacterSection className="character-basics" title="基本情報" icon={<UserRound size={17} />}
            onReset={() => update(c => {
              Object.assign(c, defaults);
              delete c.statsBeforeBonuses;
              delete c.attackOverride;
              delete c.hpOverride;
            })}>
            <div className="character-slot-controls">
              <label>上限解放
                <select aria-label={name + "の上限解放段階"} data-character-field="uncapLevel" value={stage}
                  onChange={event => {
                    const next = Number(event.currentTarget.value);
                    setGrowth(next, caps[next]);
                  }}>
                  {!maximum && <option disabled value={stage}>取込値（{stage}）</option>}
                  {caps.map((cap, index) => <option key={index} value={index}>
                    {characterStageName(index)}（Lv{cap}）
                  </option>)}
                </select>
              </label>
              <label>Lv
                <select aria-label={name + "のLv"} data-character-field="level" disabled={!maximum}
                  value={character.level ?? ""} onChange={event => setGrowth(stage, Number(event.currentTarget.value))}>
                  {character.level == null && <option disabled value="">未設定</option>}
                  {character.level != null && (!maximum || character.level < minimum || character.level > maximum) &&
                    <option disabled value={character.level}>Lv{character.level}（取込値）</option>}
                  {maximum && Array.from({ length: maximum - minimum + 1 }, (_, i) =>
                    <option key={i} value={maximum - i}>Lv{maximum - i}</option>)}
                </select>
              </label>
              <NumberField
                label="+"
                aria-label={name + "のプラスボーナス"}
                value={character.plusMark ?? 0}
                max={characterPlusBonus.maximum}
                onValue={(v) =>
                  update((c: Payload) => {
                    const delta = v - (c.plusMark ?? 0);
                    c.plusMark = v;
                    if (before) {
                      if (c.statsBeforeBonuses?.attack != null) c.statsBeforeBonuses.attack += delta * characterPlusBonus.attackPerMark;
                      if (c.statsBeforeBonuses?.hp != null) c.statsBeforeBonuses.hp += delta * characterPlusBonus.hpPerMark;
                      return;
                    }
                    if (c.attackOverride != null) c.attackOverride += delta * characterPlusBonus.attackPerMark;
                    if (c.hpOverride != null) c.hpOverride += delta * characterPlusBonus.hpPerMark;
                  })
                }
              />
              {(["hp", "attack"] as const).map(stat => {
                const key = `${stat}Override` as const;
                const label = "表示" + (stat === "hp" ? "HP" : "ATK");
                return (
                  <NumberField
                    key={key + character.displayedStatMode}
                    label={label}
                    value={character[key]}
                    aria-label={name + "の" + label}
                    data-character-field={key}
                    readOnly={auto}
                    nullable
                    onValue={(v) => update((c: Payload) => {
                      if (before) {
                        c.displayedStatMode = "manual";
                        delete c.statsBeforeBonuses;
                      }
                      c[key] = v;
                    })}
                  />
                );
              })}
              <label>
                HP・ATK計算{" "}
                <select
                  aria-label={name + "のHP・ATK計算"}
                  value={auto ? "auto" : "manual"}
                  onChange={(e) =>
                    update((c: Payload) => {
                      c.displayedStatMode = e.target.value;
                      delete c.statsBeforeBonuses;
                      if (c.displayedStatMode !== "manual") {
                        delete c.attackOverride;
                        delete c.hpOverride;
                      }
                    })
                  }
                >
                  <option value="auto" disabled={!canAuto}>自動算出</option>
                  <option value="manual">任意入力</option>
                </select>
              </label>
            </div>
            {before && <p className="supporting-text">旧設定の環境補正を含む表示値です。HP・ATKを編集すると両方とも入力値で固定します。</p>}
            {!canAuto && autoLevels.length > 0 && <p className="supporting-text">自動算出に対応しているのは{autoLevels.map(level => "Lv" + level).join("・")}です。現在のLvでは表示HP・ATKを入力してください。</p>}
          </CharacterSection>
          {!board && layout && <StandardBonusGrid model={resolveCharacterModelId(character.characterId)} layout={layout} lb={character.limitBonuses} auto={auto}
            onChange={lb => update(c => { c.limitBonuses = lb; })} />}
          {board && <CharacterBonusGrid board={board} layout={layout} lb={character.limitBonuses} auto={auto}
            onChange={lb => update(c => { c.limitBonuses = lb; })} />}
          {!!autoSlots.length && <CharacterSection title="フルオート" className="character-auto"
            icon={<FastForward size={16} />} onReset={() => autoSlots.forEach(slot => setAutoEnabled(slot, true))}>
            <AutoSwitches owner={name} slots={autoSlots} />
            <p className="supporting-text">この端末で全編成に共通です。「設定のみ」は戦闘効果が未実装です。</p>
          </CharacterSection>}
        </div>
        <div className="character-column">
          <CharacterEnhancements character={character} name={name} update={update} />
          <CharacterArtifactSettings key={character.slot + "-" + character.characterId} auto={auto}
            skills={character.artifact?.skills ?? []} onChange={skills => update(c => { c.artifact = { skills }; })} />
        </div>
        {auto && <AutoStats {...{ character, name, update }} hasBoard={!!board || !!layout} />}
      </div>
    </EditorDialog>
  );
}
