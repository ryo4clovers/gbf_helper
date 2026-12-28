import { resolveCharacterModelId } from "@gbf/calculator/character/characterIdentity.js";
import { ANILA, GRIMNIR, NARMAYA } from "@gbf/calculator/character/windSupport.js";
import { abilityCapByStars, criticalByStars, overdriveAttackByStars } from "@gbf/calculator/character/characterLimitBonuses.js";
import { slotDrag } from "./slotDrag";
import type { Payload } from "@gbf/ui/payload";
import * as React from "react";
import { useFormation, elementMeta, characterPlusBonus, editDeck, openEditor } from "./formation";
import { Art, EditorDialog, NumberField, settingsEvents, SlotSettings, ChangeHighlight } from "./Controls";
import { numberFormat } from "./damageView";
import { CardStats, UncapStars } from "./CardStats";

export function statModeLabel(mode?: string) {
  return mode === "auto" ? "自動算出" : mode === "beforeBonuses" ? "環境補正を加算" : "直接入力";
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
              <UncapStars level={character.uncapLevel} />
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
    ? `戦闘最大HP（暫定）: ${numberFormat.format(hp.hp)}\n表示HP ${hp.baseHp} / 武器HP ${hp.weaponSkillHpPercent}%${hp.hpOverskillPercent === undefined ? "" : `（400%上限・オーバースキル ${hp.hpOverskillPercent}%）`}${hp.weaponHpReductionPercent ? ` / 武器HP減少 ${hp.effectiveWeaponHpReductionPercent}%（別乗算・要検証）` : ""} / 加護HP ${hp.summonAuraPercent}%${hp.summonHpReductionPercent ? `（減少 ${hp.summonHpReductionPercent}%を含む・要検証）` : ""} / 久遠 ${entry.perpetuityRingPercent}% / 御朱印帳 ${entry.divineStampBookPercent}%${entry.ringOfDeathHpPercent ? ` / リング・オブ・デス ${entry.ringOfDeathHpPercent}%（暫定）` : ""} / 固定加算 ${hp.summonAuraFlatHp ?? 0}`
    : "戦闘最大HP: 表示HPを設定してください";
}
function AutoStats({ character, update, name }: {character:Payload;update:(change:(character:Payload)=>void)=>void;name:string}) {
  const { stats, battleHp } = useFormation();
  const ringValue = (name: string) =>
    (character.mastery?.ring ?? [])
      .filter((b: Payload) => b.name === name && b.unit === "flat")
      .reduce((sum: number, b: Payload) => sum + b.value, 0);
  const setRingValue = (c: Payload, name: string, value: number) => {
    c.mastery ??= { ring: [], earring: [] };
    const bonusId = (c.mastery.ring ?? []).find((b: Payload) => b.name === name)?.bonusId ?? "10001";
    c.mastery.ring = [
      ...(c.mastery.ring ?? []).filter((b: Payload) => b.name !== name),
      { bonusId, name, value, unit: "flat" },
    ];
  };
  const fields: [string, number, number, (character: Payload, value: number) => void][] = [
    [
      "LB攻撃力合計",
      character.limitBonuses?.attackFlatBonus ?? 0,
      10000,
      (c: Payload, v: number) => {
        (c.limitBonuses ??= {}).attackFlatBonus = v;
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
    ["指輪攻撃力", ringValue("攻撃力"), 10000, (c: Payload, v: number) => setRingValue(c, "攻撃力", v)],
    ["指輪HP", ringValue("HP"), 10000, (c: Payload, v: number) => setRingValue(c, "HP", v)],
    [
      "覚醒Lv",
      character.awakening?.level ?? 1,
      10,
      (c: Payload, v: number) => {
        c.awakening = { formCode: c.awakening?.formCode ?? "1", level: v };
      },
    ],
  ];

  return (
    <details className="character-stat-settings" open>
      <summary>キャラ強化・ステータス内訳</summary>
      <p className="supporting-text">
        未設定の強化は0として計算。指輪・アーティファクトの登録済み固定値も反映します。久遠の別枠攻撃は表示ATKへ重複加算しません。
      </p>
      <div className="character-stat-fields">
        {fields.map(([label, value, max, set]) => (
          <NumberField
            key={label}
            label={label}
            aria-label={name + "の" + label}
            value={value}
            min={label === "覚醒Lv" ? 1 : 0}
            max={max}
            onValue={(v) => update((c) => set(c, v))}
          />
        ))}
        <label>
          覚醒タイプ
          <select
            aria-label={name + "の覚醒タイプ"}
            value={character.awakening?.formCode ?? "1"}
            onChange={(e) =>
              update((c) => (c.awakening = { level: c.awakening?.level ?? 1, formCode: e.target.value }))
            }
          >
            {["バランス", "攻撃", "防御", "連続攻撃"].map((n, i) => (
              <option key={n} value={i + 1}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="supporting-text">{breakdown(stats.find((s) => s.slot === character.slot))}</p>
      <p className="supporting-text">{battle(battleHp.find((s) => s.slot === character.slot))}</p>
    </details>
  );
}
export function CharacterDialog() {
  const { deck, dialog, actions } = useFormation();
  if (!dialog) return null;
  const character = deck.characters.find((c) => c.slot === dialog.slot);
  if (!character) return null;
  const name =
    actions!.catalogCharacter(character.characterId)?.name ?? character.nameHint ?? character.characterId;
  const auto = character.displayedStatMode === "auto";
  const model = resolveCharacterModelId(character.characterId);
  const before = character.displayedStatMode === "beforeBonuses";
  const update = (change: (character: Payload) => void) => editDeck((d: Payload) => change(d.characters.find((c: Payload) => c.slot === dialog.slot)));
  return (
    <EditorDialog
      id="character-strengthening"
      title={name + "のキャラクター情報"}
      data-character-slot={dialog.slot}
    >
      <div id="character-strengthening-fields">
        <div className="character-slot-controls">
          <NumberField
            label="Lv"
            aria-label={name + "のLv"}
            value={character.level}
            min={1}
            max={150}
            nullable
            onValue={(v) => update((c: Payload) => (c.level = v))}
          />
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
          <NumberField
            label="上限解放（凸・表示用）"
            aria-label={name + "の上限解放段階"}
            data-character-field="uncapLevel"
            value={character.uncapLevel}
            nullable
            onValue={(v) => update((c: Payload) => (c.uncapLevel = v))}
          />
          {(["hp", "attack"] as const).map(stat => {
            const key = `${stat}Override` as const;
            const label = (before ? "環境補正前の" : "表示") + (stat === "hp" ? "HP" : "ATK");
            return (
              <NumberField
                key={key + character.displayedStatMode}
                label={label}
                value={before ? character.statsBeforeBonuses?.[stat] : character[key]}
                aria-label={name + "の" + label}
                data-character-field={key}
                readOnly={auto}
                nullable
                onValue={(v) => update((c: Payload) => {
                  if (before) c.statsBeforeBonuses = { ...c.statsBeforeBonuses, [stat]: v };
                  else c[key] = v;
                })}
              />
            );
          })}
          <label>
            HP・ATK計算{" "}
            <select
              aria-label={name + "のHP・ATK計算"}
              value={character.displayedStatMode ?? "manual"}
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
              <option value="manual">表示値を直接入力</option>
              <option value="beforeBonuses">補正前の値にクロスフェイト・お気に入りを加算</option>
              <option value="auto">装備・強化から自動算出（対応キャラのLv80）</option>
            </select>
          </label>
        </div>
        {auto && <AutoStats {...{ character, name, update }} />}
        {(model === ANILA || model === GRIMNIR || model === NARMAYA) && <fieldset className="character-stat-fields">
          <legend>ダメージ計算のLB</legend>
          {model === ANILA && <label>対オーバードライブ時攻撃
            <select aria-label="対オーバードライブ時攻撃" value={character.limitBonuses?.overdriveAttackLevel ?? 0}
              onChange={event => {
                const stars = Number(event.target.value);
                update(c => { (c.limitBonuses ??= {}).overdriveAttackLevel = stars; });
              }}>
              {overdriveAttackByStars.map((percent, stars) =>
                <option key={stars} value={stars}>{stars ? "★" + stars + "（+" + percent + "%）" : "未取得"}</option>)}
            </select>
          </label>}
          {model === NARMAYA && <label>背水
            <select aria-label="背水" value={character.limitBonuses?.enmityLevel ?? 0}
              onChange={event => {
                const stars = Number(event.target.value);
                update(c => { (c.limitBonuses ??= {}).enmityLevel = stars; });
              }}>
              {[0, 1, 2, 3].map(stars => <option key={stars} value={stars}>{stars ? "★" + stars : "未取得"}</option>)}
            </select>
          </label>}
          {Array.from({ length: model === NARMAYA ? 4 : model === GRIMNIR ? 3 : 2 }, (_, i) => {
            if (!i && model === NARMAYA) return null;
            const label = !i ? "アビダメ上限" : model === ANILA ? "クリティカル" : "クリティカル " + i;
            const key = i ? "criticalLevels" : "abilityCapLevels";
            const slot = i ? i - 1 : 0;
            return <label key={label}>{label}
              <select aria-label={label} value={character.limitBonuses?.[key]?.[slot] ?? 0}
                onChange={event => {
                  const stars = Number(event.target.value);
                  update(c => {
                    const levels = ((c.limitBonuses ??= {})[key] ??= []);
                    while (levels.length <= slot) levels.push(0);
                    levels[slot] = stars;
                  });
                }}>
                {(i ? criticalByStars : abilityCapByStars).map((value, stars) =>
                  <option key={stars} value={stars}>{stars ? "★" + stars + "（+" + value + "%）" : "未取得"}</option>)}
              </select>
            </label>;
          })}
        </fieldset>}
        {before && <p className="supporting-text">クロスフェイトとお気に入りの加算分だけを除いた値を入力してください。装備・強化を変更した場合は入力値も見直してください。</p>}
      </div>
    </EditorDialog>
  );
}
