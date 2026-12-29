import type { Payload } from "@gbf/ui/payload";
type CatalogKind = keyof typeof placeholders;
import { Button } from "@gbf/ui/components/ui/button";
import * as React from "react";
import { characterLBLayout } from "./characterLBLayouts";
import {
  useFormation,
  closeEditor,
  elementMeta,
  rarityLabels,
  weaponForSlot,
  summonForSlot,
  summonSlotLabel,
} from "./formation";
import { Art, WeaponKindIcon } from "./Controls";
import { JOB_CLASS_FILTER_ORDER, filterAndSortJobs } from "./jobPickerFilter.js";
import {
  CATALOG_ELEMENT_ORDER,
  WEAPON_KIND_FILTER_OPTIONS,
  catalogRarityFilterOptions,
  filterAndSortCatalog,
} from "./catalogPickerFilter.js";

const labels = { job: "ジョブ", weapon: "武器", summon: "召喚石", character: "キャラクター" };
const placeholders = {
  job: "ジョブ名・クラス・得意武器・IDで検索",
  weapon: "武器名・スキル名・IDで検索",
  summon: "召喚石名・加護名・IDで検索",
  character: "名前・属性・レアリティ・IDで検索",
};
export function CatalogCard({ kind, item, onSelect }: {kind:CatalogKind;item:Payload;onSelect:(item:Payload)=>void}) {
  const element = elementMeta[item.elementCode];
  const job = kind === "job",
    character = kind === "character",
    weapon = kind === "weapon";
  const art = job
    ? "job-catalog-art"
    : (character ? "character-catalog-art " : "") + (element?.className ?? "unknown");
  const cls = job
    ? "catalog-job-card"
    : character
      ? "catalog-character-card"
      : weapon
        ? "catalog-equipment-card"
        : "catalog-equipment-card catalog-summon-card";
  const meta =
    job || character
      ? item.nameEn
      : (element?.name ?? "属性不明") + " ・ " + (rarityLabels[item.rarityCode] ?? "未設定");
  const description = job
    ? item.classTier + " ・ " + item.weaponKinds.map((w: Payload) => w.name).join(" / ")
    : character
      ? (element ? element.name + "属性" : "属性不明") + " ・ " + item.rarity
      : weapon
        ? item.skills.map((s: Payload) => s.name).join(" / ") || "武器スキルなし"
        : item.auraName + "：" + item.auraDescription;
  return (
    <button type="button" className={"catalog-weapon-card " + cls} onClick={() => onSelect(item)}>
      <Art
        job={job}
        className={"catalog-art " + art}
        fallback={
          job ? "◆" : character ? "♟" : weapon ? <WeaponKindIcon code={item.weaponKindCode} /> : "✦"
        }
        src={item.imageUrl}
        alt={item.name + "の" + labels[kind] + "画像"}
      />
      <span className="catalog-weapon-details">
        <span className="catalog-weapon-name">{item.name}</span>
        <span className="catalog-weapon-meta">
          {meta} ・ {item[kind + "Id"]}
        </span>
        <span className="catalog-skill-list">{description}</span>
      </span>
      <span
        className={"verification-chip " + (item.verificationStatus === "検証済み" ? "verified" : "draft")}
      >
        {item.verificationStatus}
      </span>
    </button>
  );
}
function Filter({ id, label, children }: {id:string;label:string;children:React.ReactNode}) {
  return (
    <div className="catalog-filter-row">
      <span className="catalog-filter-label">{label}</span>
      <div id={id} className="catalog-filter-options" role="group" aria-label={label + "で絞り込み"}>
        {children}
      </div>
    </div>
  );
}
export function catalogMatches(catalog: Payload[], kind: CatalogKind, query: string, element: string, rarity: string, group: string) {
  if (kind === "job") return filterAndSortJobs(catalog, query, group);
  const normalize = (value: string) => {
    const lower = value.toLocaleLowerCase("ja");
    return kind === "character" ? lower.replace(/[\s・･._-]/g, "") : lower;
  };
  const search = normalize(query.trim());
  return filterAndSortCatalog(
    catalog.filter((item) => {
      const fields =
        kind === "weapon"
          ? [item.name, item.nameEn, item.weaponId, ...item.skills.map((s: Payload) => s.name)]
          : kind === "character"
            ? [item.name, item.nameEn, item.characterId, item.masterId, elementMeta[item.elementCode]?.name, item.rarity]
            : [item.name, item.summonId, item.auraName, item.auraDescription];
      return normalize(fields.join(" ")).includes(search);
    }),
    element,
    rarity,
    kind + "Id",
    kind === "weapon" ? group : "",
  );
}
export function Catalog({ kind }: {kind:CatalogKind}) {
  const { dialog, catalogs, deck, support, actions } = useFormation();
  const active = dialog?.kind === kind;
  const ref = React.useRef<HTMLDialogElement>(null);
  const [query, search] = React.useState(""),
    [element, setElement] = React.useState(""),
    [rarity, setRarity] = React.useState(""),
    [group, setGroup] = React.useState("");
  const job = kind === "job",
    weapon = kind === "weapon",
    character = kind === "character";
  React.useLayoutEffect(() => {
    const node = ref.current!;
    if (!active) {
      if (node.open) node.close();
      return;
    }
    if (job) {
      search("");
      setGroup("");
    }
    node.showModal();
    node.querySelector("input")?.focus();
  }, [active, job]);
  const { slot = 1, position } = dialog ?? {};
  const isSupport = position === "support";
  const catalog = !active
    ? []
    : isSupport
      ? catalogs!.summon.filter((s) => s.supportSelectable)
      : catalogs![kind];
  const matches = active ? catalogMatches(catalog, kind, query, element, rarity, group) : [];
  const id = query.trim();
  if (active && character && !element && !rarity && !matches.length && characterLBLayout(id)) {
    matches.push({ characterId: id, name: "未登録キャラ " + id, nameEn: "LB収録・キャラ未登録", rarity: "—" });
  }
  const shown = weapon || character ? matches.slice(0, 100) : matches;
  const fighter = catalogs?.job.find((j) => j.jobId === "100001");
  const item = weapon
    ? weaponForSlot(deck, slot)
    : character
      ? deck.characters.find((c) => c.slot === slot)
      : isSupport
        ? support
        : summonForSlot(deck, position, slot);
  const disabled = job ? !fighter : !item || ("isJobFallback" in item && item.isJobFallback) || position === "main";
  const slotLabel = weapon
    ? slot === 1
      ? "メイン武器"
      : "武器枠 " + slot
    : character
      ? slot <= 3
        ? "前衛 " + slot
        : "サブ " + (slot - 3)
      : isSupport
        ? "クエスト開始前に選ぶサポート召喚石"
        : summonSlotLabel(position, slot);
  function select(entry: Payload | null | undefined) {
    actions!.select[kind](entry, dialog);
    closeEditor();
  }
  function toggle(value: string, current: string, set: (value:string)=>void) {
    return {
      type: "button" as const,
      "aria-pressed": current === value,
      onClick: () => set(current === value ? "" : value),
    };
  }
  const filters = [elementMeta[element]?.name ?? "全属性", rarity || "全レアリティ"];
  if (weapon) filters.push(WEAPON_KIND_FILTER_OPTIONS.find((w) => w.code === group)?.name ?? "全武器種");
  return (
    <dialog
      ref={ref}
      id={kind + "-picker"}
      className="weapon-picker"
      aria-labelledby={kind + "-picker-title"}
      onClose={() => {
        if (active && !ref.current?.open) closeEditor();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) closeEditor();
      }}
    >
      <div className="picker-header">
        <div>
          {!job && <p className="eyebrow">{kind.toUpperCase()} CATALOG</p>}
          <h2 id={kind + "-picker-title"}>{job ? "主人公ジョブ" : labels[kind] + "を選択"}</h2>
          {!job && (
            <p id={(weapon ? "" : kind + "-") + "picker-slot-label"} className="supporting-text">
              {slotLabel}を変更{item?.nameHint && "　現在：" + item.nameHint}
            </p>
          )}
        </div>
        <button
          type="button"
          id={weapon ? "close-picker" : "close-" + kind + "-picker"}
          className="icon-button"
          aria-label="閉じる"
          onClick={closeEditor}
        >
          ×
        </button>
      </div>
      <div className="search-field">
        <span aria-hidden="true">⌕</span>
        <input
          id={kind + "-search"}
          type="search"
          value={query}
          onChange={(e) => search(e.target.value)}
          placeholder={placeholders[kind]}
          aria-label={placeholders[kind]}
          autoComplete="off"
        />
        {(query || element || rarity || group) && (
          <button type="button" className="clear-filters" onClick={() => {
            search("");
            setElement("");
            setRarity("");
            setGroup("");
            ref.current?.querySelector("input")?.focus();
          }}>条件をクリア</button>
        )}
      </div>
      {job ? (
        <div className="job-class-filter-wrap">
          <div
            className="job-class-filters"
            id="job-class-filters"
            role="group"
            aria-label="クラスで絞り込み"
          >
            {JOB_CLASS_FILTER_ORDER.filter((name) => catalog.some((j) => j.classTier === name)).map(
              (name) => (
                <button key={name} className="job-class-filter" {...toggle(name, group, setGroup)}>
                  {name}
                </button>
              ),
            )}
          </div>
        </div>
      ) : (
        <div className="catalog-filter-wrap">
          <Filter id={kind + "-element-filters"} label="属性">
            {CATALOG_ELEMENT_ORDER.filter((code) => catalog.some((i) => String(i.elementCode) === code)).map(
              (code) => (
                <button
                  key={code}
                  className={"element-filter-button " + elementMeta[code].className}
                  {...toggle(code, element, setElement)}
                >
                  {elementMeta[code].name}
                </button>
              ),
            )}
          </Filter>
          <Filter id={kind + "-rarity-filters"} label="レアリティ">
            {catalogRarityFilterOptions(kind).map((r) => (
              <button
                key={r}
                className="rarity-filter-button"
                data-rarity={r}
                {...toggle(r, rarity, setRarity)}
              >
                {r}
              </button>
            ))}
          </Filter>
          {weapon && (
            <Filter id="weapon-kind-filters" label="武器種">
              {WEAPON_KIND_FILTER_OPTIONS.map((w) => (
                <button
                  key={w.code}
                  className="weapon-kind-filter-button"
                  {...toggle(w.code, group, setGroup)}
                >
                  {w.name}
                </button>
              ))}
            </Filter>
          )}
          <span className="supporting-text" id={kind + "-filter-status"}>
            {element || rarity || group
              ? "選択中: " + filters.join("・")
              : "すべての属性・レアリティ" + (weapon ? "・武器種" : "") + "を表示"}
          </span>
        </div>
      )}
      <div
        id={kind + "-results"}
        className={"weapon-results" + (weapon ? "" : " " + kind + "-results")}
        key={JSON.stringify([group, element, rarity, query])}
      >
        {shown.map((item: Payload) => (
          <CatalogCard key={item[kind + "Id"]} {...{ item, kind }} onSelect={select} />
        ))}
        {!shown.length && <p className="picker-empty">一致する{labels[kind]}がありません。</p>}
      </div>
      <div className="picker-footer">
        <Button
          type="button"
          variant="outline"
          className="danger-action"
          disabled={!!disabled}
          id={job ? "reset-job" : "remove-" + kind}
          title={position === "main" ? "メイン召喚石は外せません" : undefined}
          onClick={() => select(job ? fighter : null)}
        >
          {job ? "リセット" : character ? "この枠から外す" : "外す"}
        </Button>
        <span className="supporting-text" id={weapon ? "catalog-count" : kind + "-catalog-count"}>
          {shown.length < matches.length
            ? matches.length + "件中 " + shown.length + "件を表示（全" + catalog.length + "件）"
            : matches.length + " / " + catalog.length + "件"}
        </span>
      </div>
    </dialog>
  );
}
