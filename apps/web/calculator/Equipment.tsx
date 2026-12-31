import { emblemWeapon, isWasserspeier } from "@gbf/calculator/protagonist/weaponAbilityActions.js";
import { secretGearWeapon } from "@gbf/calculator/protagonist/abilityCommands.js";
import { useFields } from "./screen";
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
import { legacySummonStage, stageCap, stageLabel, summonLevelCaps, transcendenceStages } from "@gbf/calculator/summon/supportSummonLevels.js";
import type { SelectableSummonCatalogEntry } from "@gbf/calculator/summon/summonCatalogView.js";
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
  const settings = occupied && (!support || master) ? () => openEditor("equipment", slot, position) : null;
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
              <UncapStars level={item.uncapLevel} maximum={support ? summonLevelCaps(master).length - 1 : position
                ? master?.levelStats?.points.reduce((max: number, point: Payload) => Math.max(max, point.uncapLevel), 0)
                : master?.uncaps?.maximum} />
              {[
                item.skillLevel != null && "SLv" + item.skillLevel,
                !position && weaponAwakeningSummary(item, master?.awakening),
                !position && (item.axAttackPercent || item.axAbilityCapPercent) && "EX",
                item.transcendenceStage && stageLabel(item.transcendenceStage),
                support ? !item.transcendenceStage && uncapLabel(item.uncapLevel) : "+" + (item.plusMark ?? 0),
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
      {settings && <SlotSettings label={label} open={settings} action={support ? "解放段階を設定" : undefined} />}
      {fallback && (
        <div className="weapon-slot-controls fallback-summary">
          <span className="fallback-label">仮武器を計算に反映</span>
        </div>
      )}
      {support && master && (
        <div className="support-summon-notes">
          {state.supportAura && <strong>{state.supportAura}</strong>}
          <span>HP・攻撃力、メイン限定効果、サブ加護は対象外</span>
        </div>
      )}
      <ChangeHighlight value={[item?.weaponId ?? item?.summonId, item?.level, item?.uncapLevel, item?.transcendenceStage, item?.skillLevel, item?.plusMark].join("/")} />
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
type SummonLevelProps = Omit<EquipmentProps, "master"> & { master: SelectableSummonCatalogEntry };
function chooseSummonStage(item: Payload, update: EquipmentProps["update"], support: boolean,
  uncapLevel: number, maximumLevel: number, transcendenceStage?: number) {
  const unlock = { uncapLevel, transcendenceStage };
  if (support) return update(unlock);
  const level = transcendenceStage
    ? Math.max(maximumLevel - 10, Math.min(item.level ?? maximumLevel, maximumLevel))
    : maximumLevel;
  update({ ...unlock, level });
}

function selectedSummonStage(item: Payload, master: SelectableSummonCatalogEntry) {
  const caps = summonLevelCaps(master);
  const uncap = item.uncapLevel ?? master.selectionDefaults?.uncapLevel ?? caps.length - 1;
  const stage = uncap === 6 ? item.transcendenceStage ?? legacySummonStage(item.level) : undefined;
  return { uncap, stage, caps };
}

function SummonLevelFields({ item, master, name, update, support }: SummonLevelProps & { support: boolean }) {
  const { uncap, stage, caps } = selectedSummonStage(item, master);
  const maximum = stage ? stageCap(stage) : caps[uncap];
  return <>
    <label className="summon-uncap">
      解放段階
      <select aria-label={name + "の上限解放段階"} value={stage ? "stage-" + stage : uncap}
        onChange={event => {
          const value = event.target.value;
          if (value.startsWith("stage-")) {
            const next = Number(value.slice(6));
            chooseSummonStage(item, update, support, 6, stageCap(next), next);
          } else {
            const uncap = Number(value);
            chooseSummonStage(item, update, support, uncap, caps[uncap]);
          }
        }}>
        {caps.map((max, uncap) => uncap === 6
          ? transcendenceStages.map(s => <option key={s} value={"stage-" + s}>{stageLabel(s)}（Lv{stageCap(s)}）</option>)
          : <option key={"uncap-" + uncap} value={uncap}>{uncapLabel(uncap)}（Lv{max}）</option>)}
      </select>
    </label>
    {!support && <NumberField label="Lv" aria-label={name + "のレベル"} min={stage ? maximum - 10 : 1} max={maximum}
      value={item.level} onValue={level => update({ level, uncapLevel: uncap, transcendenceStage: stage })} />}
  </>;
}
function SummonEffects({ item, master, support }: Pick<SummonLevelProps, "item" | "master"> & { support: boolean }) {
  const { uncap, stage: selected } = selectedSummonStage(item, master);
  const effects = master.stageEffects.find(stage => stage.uncapLevel === uncap && stage.transcendenceStage === selected);
  const aura = [effects?.mainAura, !support && effects?.mainOnly].filter(Boolean).join(" / ");
  return (
    <dl className="summon-effects" aria-live="polite">
      <div><dt>召喚効果</dt><dd>{effects?.call ?? "この段階の効果は未登録です"}{effects?.call && <small>（参考）</small>}</dd></div>
      <div><dt>メイン加護</dt><dd>{aura || "この段階の効果は未登録です"}{effects?.provisional && <small>（暫定）</small>}</dd></div>
      {!support && <div><dt>サブ加護</dt><dd>
        {effects ? effects.subAura ?? "なし" : "この段階の効果は未登録です"}
        {effects?.subAura && effects.provisional && <small>（暫定）</small>}
      </dd></div>}
    </dl>
  );
}
const measuredSkills: Record<string, [string, string]> = {
  "1040304200": ["321", "熱狂の弾音・OD減少率の増分"],
  "1040802100": ["826", "未完の錬金術・OD減少率の増分"],
  "1040400300": ["37", "癒しの力・回復量"],
  "1040300700": ["497", "暁の結界・発動率"],
  "1040003100": ["579", "血啜りの一閃・発動率"],
  "1040000300": ["808", "竜穿の一撃"],
  "1040001000": ["825", "雷迅卿の剣技"],
  "1040210300": ["833", "叛逆の烽火・暗闇時"],
  "1040802600": ["1064", "夢へのトビラ・魅了時"],
  "1040406800": ["1127", "日輪の御導き・フレア中"],
  "1040908800": ["913", "シャル・ウイ・デュエル"],
};

function SkillObservation({ item, update }: Pick<EquipmentProps, "item" | "update">) {
  const fields = useFields();
  const hpPercent = Number(fields("protagonist-hp-percent").value);
  const main = item.position === "main";
  const garrote = secretGearWeapon(item.weaponId) === "garrote";
  const hero = emblemWeapon(item.weaponId);
  const emblem = hero || garrote || isWasserspeier(item.weaponId);
  if (emblem || ["1040621200", "1040714700"].includes(item.weaponId)) {
    const key = emblem ? "emblem" : "anklet";
    const choices = emblem ? ["英勇","天聖","魔獄"] : ["神撃","神技","神奥"];
    const imported = emblem ? item.skill2Id : item.skill3Id;
    const unknown = imported && (hero || garrote || imported !== (emblem ? "1275" : "2654"));
    return <div>
      <label>{emblem ? "エンブレム" : "アンクレット"}
        <select id={"weapon-" + key} value={item[key] ?? ""} onChange={e => update({ [key]: e.target.value || undefined })}>
          <option value="">{unknown ? "未照合・加算なし" : "未装着"}</option>
          {choices.map(value => <option key={value}>{value}</option>)}
        </select>
      </label>
      <p className="settings-help">{unknown && "取込ID " + imported + " は保持し、手動選択を優先します。"}
        {garrote ? "トーメンターのメイン装備時のみ。英勇は無被弾時に執行Lv上昇、天聖は秘器使用時に累積攻防DOWN、魔獄は執行Lvに応じて追撃。"
          : hero === "originalSin" ? "カオスルーダーのメイン装備時のみ。英勇は敵の弱体数でDA率UP、天聖はブラッドソードを全体化・強化、魔獄はアップリフトにゲージ30%UPを追加。"
          : hero === "helmwige" ? "アプサラスのメイン装備時のみ。槍・斧の両効果を発動。天聖は水鳥の歌詠に奥義ダメージUP、魔獄は狂信演舞に追撃を追加。英勇の連撃率は未計算。"
          : hero === "pilgrimage" ? "セージのメイン装備時のみ。ヒールオールIIIを強化。英勇は弱体耐性、天聖はホワイトウォール、魔獄はホーリースパイク中の被ダメージ軽減。"
          : hero === "broom" ? "黒猫道士のメイン装備時のみ。ターン末MP＋1。英勇はゲージ上昇量＋20%、天聖は味方から受けた強化・回復アビでMP＋1、魔獄はブラックチャーム中に全体再生。"
          : hero === "tetra" ? "魔法戦士のメイン装備時のみ。ターン末に魔法陣を1個追加。英勇は属性攻撃UP時に追撃、天聖は魔法陣数で連撃率UP、魔獄は再使用間隔を1T短縮。"
          : hero === "demonic" ? "ウォーロックのメイン装備時のみ。ブラストIIIで弱点属性追撃。英勇はアビ上限、天聖はバウンスに防御DOWN、魔獄はチェイサーを延長。"
          : hero === "barrage" ? "ベルセルクのメイン装備時のみ。英勇は奥義上限、天聖はパワーレイズ全体化、魔獄はレイジIVのゲージ消費を免除。"
          : hero === "storyteller" ? "義賊・キングのメイン装備時のみ。英勇はOD削りとブレイク攻撃UP、天聖はトレハンIV全体化、魔獄は通常攻撃後に稀にトレハン。"
          : hero === "belt" ? "レスラーのメイン装備時のみ。ナイフハンドにかばう。英勇は通常上限、天聖はマイクにゲージ上昇量UP、魔獄はファイティングスピリットに被ダメージ無効。"
          : hero === "xiphos" ? "スパルタ・パラディンのメイン装備時に確率でかばう、ガッツ1回。英勇はHP＋20%、天聖はガーディアンにかばう、魔獄はセンチュリオンIIの指定先にバリア（暫定）。"
          : hero === "chanteuse" ? "エリュシオンのコンクルージョンに再生・弱体無効を追加。英勇は弱体耐性＋15%、天聖はアビスのゲージ低下を免除、魔獄は睡眠時に追撃（暫定）。"
          : hero === "maverick" ? "ハウンドドッグのチャフリリースにかばうとゲージ上昇を追加。英勇はアビ上限、天聖はスタディエイム時の追撃、魔獄はトワイライトゾーン中の連撃率UP。"
          : hero === "kaneshige" ? "剣豪のゲージ上昇量＋50%。奥義で全体ゲージ＋10%。英勇はCB性能、天聖は100%以上で追撃、魔獄は奥義で全体のゲージ上昇量UP。"
          : hero === "johnDoe" ? "奥義でゲージ＋30%・リロード。ソルジャーの英勇はガッツ1回、天聖は被ダメージなしで4回攻撃、魔獄は奥義直前の残弾に応じた追撃。"
          : hero === "rudolfina" ? "奥義で全体舞踏Lv＋1・TA率UP。英勇はボールルーム中ゲージ上昇量UP、天聖は舞踏Lvで追撃、魔獄は回避したターン末に4回攻撃。"
          : hero === "helmholtz" ? "開幕に全体の魂の解放＋1。英勇は魂の数でクリティカルと上限UP、天聖はモッシュ中の被弾ゲージ増加、魔獄はジェット中に追撃。"
          : hero === "syringe" ? "ポーション使用先に攻防UP・弱体耐性・活性。英勇はメディク上限、天聖は開幕弱体無効、魔獄は回復アビで攻撃UP・防御DOWN。"
          : emblem ? "クリュサオルのメイン装備時のみ。天聖はディプティクの装備が必要です。"
          : "加護280%以上で、Lv150から主人公、Lv200から同属性全員。奥義の追加効果は未反映。"}
      </p>
    </div>;
  }
  if (item.weaponId === "1040606200" && main && item.skillLevel) {
    const sample = item.feralObservation?.skillLevel === item.skillLevel ? item.feralObservation : undefined;
    return <div>
      <p className="settings-help">半獣の咆哮（SLv{item.skillLevel}）。狙われた後5ターン。DAは増分・上限の両方を指定。敵対心は基準100に加算。</p>
      <div className="weapon-slot-controls equipment-parameter-controls">
        {([["da","DA増分（%）"],["cap","DA上限（%）"],["hostility","敵対心加算"]] as const).map(([key,label]) =>
          <NumberField key={key} label={label} nullable step="any" max={key === "hostility" ? 10000 : 100} value={sample?.[key]}
            onValue={value => update({ feralObservation: { ...sample, skillLevel: item.skillLevel, [key]: value } })} />)}
      </div>
    </div>;
  }
  const da = item.weaponId === "1040508700";
  if ((da && main && item.level >= 120 || item.weaponId === "1040425700") && item.skillLevel) {
    const level = Number(fields("enemyBountyLevel").value);
    const skillId = da ? "859" : "2882";
    const old = item.bountyObservation;
    const sample = old?.skillId === skillId && old.skillLevel === item.skillLevel && old.level === level ? old : undefined;
    return <div>
      <p className="settings-help">{da ? "トレジャートリック" : "極金の輝き"}（SLv{item.skillLevel}）。
        {level ? "トレハンLv" + level + "の実測値を1件保存。入力時に以前の値を置き換えます。" : "戦闘条件で敵トレハンLvを指定してください。"}
      </p>
      {!!level && <div className="weapon-slot-controls equipment-parameter-controls">
        <NumberField label={da ? "DA差分（%）" : "攻撃差分（%）"} nullable step="any" max={100} value={sample?.amountPercent}
          onValue={value => update({ bountyObservation: value === undefined ? undefined :
            { ...sample, skillId, skillLevel: item.skillLevel, level, amountPercent: value } })} />
        {!da && <label>攻撃枠
          <select value={sample?.frame ?? ""} disabled={!sample}
            onChange={e => update({ bountyObservation: { ...sample, frame: e.target.value || undefined } })}>
            <option value="">未指定・加算なし</option><option value="normal-attack-up">通常攻刃</option><option value="ex-attack-up">EX攻刃</option>
          </select>
        </label>}
      </div>}
    </div>;
  }
  const entry = measuredSkills[item.weaponId];
  if (!entry || !item.skillLevel) return null;
  const [skillId, name] = entry;
  if (skillId === "37" && item.level > 100) return null;
  if (!["37","321"].includes(skillId) && (item.level < 120 || (skillId !== "497" && !main))) return null;
  const charge = skillId === "913";
  const multi = !charge && !["37","497","579","321","826"].includes(skillId);
  const key = charge ? "chargeDamageObservation" : multi ? "multiattackObservation" : "skillObservation";
  const skillLevel = item.skillLevel;
  const previous = item[key];
  const sample = previous?.skillId === skillId && previous.skillLevel === skillLevel && (!charge || previous.hpPercent === hpPercent)
    ? previous : undefined;
  const amount = multi ? "doubleAttackRatePercent" : "amountPercent";
  return <div>
    <p className="settings-help">{name}の実測値（SLv{skillLevel}{charge && "・HP" + hpPercent + "%"}）。
      武器ごとに1件保存。条件が違う値は使いません。{previous && !sample && "入力すると保存済みの値を置き換えます。"}
      {["833","1064","1127"].includes(skillId) && "敵の状態は戦闘条件で指定します。"}
    </p>
    <div className="weapon-slot-controls equipment-parameter-controls">
      <NumberField label={multi ? "DA差分（%）" : charge ? "奥義ダメージ差分（%）" : "効果量（%）"}
        nullable step="any" value={sample?.[amount]} max={charge ? 9999 : 100}
        onValue={value => update({ [key]: value === undefined ? undefined :
          { ...sample, skillId, skillLevel, ...(charge ? { hpPercent } : {}), [amount]: value } })} />
      {skillId === "825" && <NumberField label="TA差分（%）" nullable step="any" max={100} disabled={!sample}
        value={sample?.tripleAttackRatePercent}
        onValue={value => update({ [key]: { ...sample, tripleAttackRatePercent: value } })} />}
    </div>
  </div>;
}

export function EquipmentDialog() {
  const state = useFormation();
  const { slot, position } = state.dialog!;
  const { item, master, name, label, support } = equipment(state, slot, position);
  const update = (patch: Payload) => editEquipment(state.dialog, patch);
  const Fields = position ? SummonLevelFields : WeaponFields;
  const showAx = !position && !item.isJobFallback &&
    (master?.seriesId === "8" || item.axAttackPercent != null || item.axAbilityCapPercent != null);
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
      {!position && <p id="equipment-strengthening-help" className="settings-help">
        {label}。上限解放段階に応じて武器LvとSLvの上限が連動します。変更はすぐ計算へ反映されます。
      </p>}
      <div id="equipment-strengthening-fields" className="equipment-strengthening-fields">
        <div className="weapon-slot-controls equipment-parameter-controls">
          {(!position || master) && <Fields {...{ item, master, name, update, support }} />}
          {!support && <NumberField
            label="+"
            aria-label={name + "のプラスボーナス"}
            max={99}
            value={item.plusMark ?? 0}
            onValue={(plusMark) => update({ plusMark })}
          />}
          {!support && <span className="weapon-attack">
            {stats(item)}
            {position && item.level != null && master?.levelStats && !master.levelStats.points.some((point: Payload) => point.level === item.level) && "（補間値）"}
            {position === "sub" && "　編成のHP・攻撃力には加算されません"}
          </span>}
          {!position && <Awakening weapon={item} options={master?.awakening} update={update} />}
        </div>
        {position && master && <SummonEffects {...{ item, master, support }} />}
        {showAx && <div>
          <p className="settings-help">EXスキルはこの武器に付いている値だけを入力してください。攻撃力は久遠枠に加算し、アビ上限は暫定で武器枠に含めます。</p>
          <div className="weapon-slot-controls equipment-parameter-controls">
            <NumberField label="EX 攻撃力（%）" nullable step="any" max={3.5}
              value={item.axAttackPercent} onValue={axAttackPercent => update({ axAttackPercent })} />
            <NumberField label="EX アビダメ上限（%）" nullable step="any" max={2}
              value={item.axAbilityCapPercent} onValue={axAbilityCapPercent => update({ axAbilityCapPercent })} />
          </div>
        </div>}
        {!position && <SkillObservation item={item} update={update} />}
      </div>
    </EditorDialog>
  );
}
