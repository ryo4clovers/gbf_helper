import { slotDrag } from "./slotDrag";
import type { Payload } from "@gbf/ui/payload";
type EquipmentProps = {item:Payload;master:Payload;name:string;update:(patch:Payload)=>void};
import { Button } from "@gbf/ui/components/ui/button";
import * as React from "react";
import {
  useFormation,
  elementMeta,
  rarityLabels,
  editEquipment,
  normalizeWeapon,
  openEditor,
  weaponForSlot,
  summonForSlot,
  summonSlotLabel,
} from "./formation";
import { uncapLabel } from "@gbf/calculator/deck/equipmentUncap.js";
import { createEquipmentLevelOptions } from "@gbf/calculator/deck/equipmentLevelOptions.js";
import { Awakening, weaponAwakeningSummary } from "./Awakening";
import { Art, EditorDialog, NumberField, settingsEvents, SlotSettings, ChangeHighlight, WeaponKindIcon } from "./Controls";
import { formatDamage } from "./damageView";
import { CardStats, UncapStars } from "./CardStats";

const stats = (item: Payload) => "HP " + formatDamage(item.hpOverride) + " / ATK " + formatDamage(item.attackOverride);
function equipment(state: Payload, slot: number, position: string) {
  const { deck, actions } = state;
  const support = position === "support";
  const item = support
    ? state.support
    : position
      ? summonForSlot(deck, position, slot)
      : weaponForSlot(deck, slot);
  const fallback = item?.isJobFallback;
  const master =
    item &&
    (position
      ? actions.catalogSummon(item.summonId)
      : fallback
        ? actions.catalogFallbackWeapon(item.weaponId)
        : actions.catalogWeapon(item.weaponId));
  const name = master?.name ?? item?.nameHint ?? item?.weaponId ?? item?.summonId;
  const label = support
    ? "サポート召喚石"
    : position
      ? summonSlotLabel(position, slot)
      : slot === 1
        ? "メイン武器"
        : "武器枠 " + slot;
  return { item, master, fallback, name, label, support };
}
export function EquipmentSlots({ position = "", slots }: {position?:string;slots:number[]}) {
  const state = useFormation();
  if (!state.catalogs) return null;
  return slots.map((slot) => <EquipmentSlot key={slot} state={state} slot={slot} position={position} />);
}
function EquipmentSlot({ state, slot, position }: {state:Payload;slot:number;position:string}) {
  const { item, master, fallback, name, label, support } = equipment(state, slot, position);
  const occupied = !!item && !fallback;
  const element = elementMeta[master?.elementCode];
  const badge = support ? "SUPPORT" : position === "sub" ? "SUB " + slot : slot === 1 ? "MAIN" : slot;
  const size = support
    ? "support-summon-card"
    : position === "sub"
      ? "sub-slot"
      : slot === 1
        ? "main-slot"
        : "grid-slot";
  const target = position ? "summon" : "weapon";
  const rarity = fallback ? undefined : rarityLabels[master?.rarityCode];
  const pick = () => openEditor(target, slot, position);
  const settings = occupied && !support ? () => openEditor("equipment", slot, position) : null;
  const title = occupied ? name : (support ? "サポート召喚石" : position ? "召喚石" : "武器") + "を選択";
  return (
    <article
      className={[
        "weapon-slot",
        position && "summon-slot",
        size,
        occupied ? "occupied" : "empty",
        fallback && "job-fallback",
      ]
        .filter(Boolean)
        .join(" ")}
      {...(!support && slotDrag({
        kind: position ? "summon" : "weapon", slot, position: position || (slot === 1 ? "main" : "grid"),
      }, occupied))}
      {...settingsEvents(settings)}
    >
      <button
        type="button"
        className="weapon-choice"
        aria-haspopup="dialog"
        aria-label={label + "を選択"}
        onClick={pick}
      >
        <Art
          className={
            "weapon-art " +
            (position ? "summon-art " : "") +
            (fallback ? "unknown" : (element?.className ?? "unknown"))
          }
          src={occupied ? master?.imageUrl : null}
          alt={title + (position ? "の召喚石画像" : "の武器画像")}
          fallback={!occupied ? "+" : position ? "✦" : <WeaponKindIcon code={master?.weaponKindCode} />}
        >
          <span className="slot-badge">{badge}</span>
          <span className="rarity-badge" data-rarity={rarity}>
            {fallback ? "未選択" : (rarity ?? "—")}
          </span>
        </Art>
        <span className="weapon-slot-info">
          <span className="equipment-title">
            <span className="weapon-slot-name" title={title}>{title}</span>
            {item && !support && <span className="equipment-level">Lv{item.level ?? "—"}</span>}
          </span>
          {item && (
            <span className="weapon-slot-meta">
              {fallback
                ? "仮メイン: " + name
                : (element?.name ?? "属性不明") +
                  "・" +
                  (support ? master?.auraName : master ? "登録済み" : "未登録")}
            </span>
          )}
          {settings && (
            <span className="weapon-slot-parameters">
              <UncapStars level={item.uncapLevel} maximum={position
                ? master?.levelStats?.points.reduce((max: number, point: Payload) => Math.max(max, point.uncapLevel), 0)
                : master?.uncaps?.maximum} />
              {[
                item.skillLevel != null && "SLv" + item.skillLevel,
                !position && weaponAwakeningSummary(item, master?.awakening),
                "+" + (item.plusMark ?? 0),
              ]
                .filter(Boolean)
                .join("・")}
            </span>
          )}
          {item && !support && (
            <CardStats hp={formatDamage(item.hpOverride)} attack={formatDamage(item.attackOverride)} />
          )}
        </span>
      </button>
      {settings && <SlotSettings label={label} open={settings} />}
      {fallback && (
        <div className="weapon-slot-controls fallback-summary">
          <span className="fallback-label">仮武器を計算に反映</span>
        </div>
      )}
      {support && master && (
        <div className="support-summon-notes">
          <span>1ターン目から召喚可能</span>
          <span>ステータス・サブ効果なし</span>
          <span>メイン装備時のみの効果なし</span>
        </div>
      )}
      <ChangeHighlight value={[item?.weaponId ?? item?.summonId, item?.level, item?.uncapLevel, item?.skillLevel, item?.plusMark].join("/")} />
    </article>
  );
}
export function WeaponFields({ item, master, name, update }: EquipmentProps) {
  const { stages, max, skillMax } = normalizeWeapon({ ...item }, master);
  return (
    <>
      {!!stages.length && (
        <label>
          解放
          <select
            value={item.uncapLevel}
            title={master?.uncaps?.source}
            aria-label={name + "の上限解放段階"}
            onChange={(e) => update({ uncapLevel: Number(e.target.value) })}
          >
            {stages.map((s) => (
              <option key={s.uncapLevel} value={s.uncapLevel}>
                {uncapLabel(s.uncapLevel)}（Lv{s.maximumLevel}）
              </option>
            ))}
          </select>
        </label>
      )}
      {master?.levelStats && (
        <NumberField
          label="Lv"
          aria-label={name + "のレベル"}
          min={master.levelStats.points[0]?.level ?? 1}
          max={max}
          value={item.level}
          onValue={(level) => update({ level })}
        />
      )}
      {item.skillLevel != null && (
        <NumberField
          label="SLv"
          aria-label={name + "のスキルレベル"}
          min={1}
          max={skillMax}
          value={item.skillLevel}
          disabled={skillMax === 1}
          title={master?.skillLevelCap?.source}
          onValue={(skillLevel) => update({ skillLevel })}
        />
      )}
    </>
  );
}
function SummonFields({ item, master, name, update }: EquipmentProps) {
  const level = item.level ?? master?.levelStats?.maximumLevel;
  const options = createEquipmentLevelOptions(master?.levelStats, level);
  if (!options.length && level != null) options.push({ level, verified: false });
  return (
    <label>
      Lv
      <select
        value={level ?? ""}
        disabled={!master?.levelStats}
        aria-label={name + "の検証済みレベル"}
        onChange={(e) => update({ level: Number(e.target.value) })}
      >
        {options.map((o) => (
          <option key={o.level} value={o.level} disabled={!o.verified}>
            {o.level}
            {!o.verified && "（未検証）"}
          </option>
        ))}
      </select>
    </label>
  );
}
export function EquipmentDialog() {
  const state = useFormation();
  const { slot, position } = state.dialog!;
  const { item, master, name, label } = equipment(state, slot, position);
  const update = (patch: Payload) => editEquipment(state.dialog, patch);
  const Fields = position ? SummonFields : WeaponFields;
  return (
    <EditorDialog
      id="equipment-strengthening"
      title={name + "のパラメータ設定"}
      action={
        <Button
          type="button"
          id="equipment-replace"
          variant="outline"
          onClick={() => openEditor(position ? "summon" : "weapon", slot, position)}
        >
          {position ? "召喚石" : "武器"}を変更
        </Button>
      }
    >
      <p id="equipment-strengthening-help" className="settings-help">
        {label}。
        {position
          ? "収集済みの境界Lvと＋値を変更できます。サブ加護枠のHP・ATKは計算へ加算しません。"
          : "上限解放段階に応じて武器LvとSLvの上限が連動します。変更はすぐ計算へ反映されます。"}
      </p>
      <div id="equipment-strengthening-fields" className="equipment-strengthening-fields">
        <div className="weapon-slot-controls equipment-parameter-controls">
          <Fields {...{ item, master, name, update }} />
          <NumberField
            label="+"
            aria-label={name + "のプラスボーナス"}
            max={99}
            value={item.plusMark ?? 0}
            onValue={(plusMark) => update({ plusMark })}
          />
          <span className="weapon-attack">{stats(item)}</span>
          {!position && <Awakening weapon={item} options={master?.awakening} update={update} />}
        </div>
      </div>
    </EditorDialog>
  );
}
