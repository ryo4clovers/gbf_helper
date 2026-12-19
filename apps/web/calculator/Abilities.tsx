import type { Payload } from "@/payload";
import { Button } from "@/components/ui/button";
import * as React from "react";
import { Art, EditorDialog } from "./Controls";
import { useFormation, openEditor, editDeck, closeEditor } from "./formation";
import { abilityIssue, abilityCaps, validateAbilitySelection } from "../../../packages/calculator/protagonist/protagonist-abilities.js";

const filterLabels:Record<string,string> = {
  all: "すべて",
  "ex-damage": "ダメージ",
  "ex-debuff": "弱体",
  "ex-buff": "強化",
  "ex-heal": "回復",
  limit: "リミット",
  base: "ベース",
};

export function Abilities({ protagonist, config }: {protagonist:Payload;config:Payload}) {
  if (!config) return <section className="protagonist-ability-summary">候補未登録・装備条件未確認</section>;
  const entries = [
    ...config.fixed.map((ability: Payload) => ({ ability, fixed: true })),
    ...Array.from({ length: config.freeSlots }, (_, slot) => ({
      ability: config.candidates.find((a: Payload) => a.id === protagonist.abilityIds?.[slot]),
      unknownId: protagonist.abilityIds?.[slot],
      fixed: false,
    })),
  ];

  return (
    <section className="protagonist-ability-summary" aria-label="主人公アビリティ">
      <div className="ability-slot-list">
        {entries.map(({ ability, fixed, unknownId }, index) => {
          const name = ability?.name ?? (unknownId ? unknownId + "（装備不可）" : "未装備");
          const issue = ability ? abilityIssue(ability, protagonist) : "";
          const Tag = fixed ? "div" : "button";
          return (
            <Tag
              key={index}
              className="ability-slot"
              aria-label={index + 1 + "アビ: " + name + (fixed ? "（固定）" : "（選択枠・変更）")}
              title={[name, fixed ? "ジョブ固定" : "選択枠", issue].filter(Boolean).join(" / ")}
              {...(fixed
                ? { role: "group" }
                : {
                    type: "button",
                    "aria-haspopup": "dialog",
                    "data-ability-index": index,
                    onClick: () => openEditor("ability", index - config.fixed.length),
                  })}
            >
              <Art
                ability
                className="ability-slot-art"
                src={ability?.imageUrl}
                alt=""
                fallback={ability || unknownId ? index + 1 : "+"}
              />
              <span className="ability-slot-name">{name}</span>
              {issue && <small>条件未達</small>}
            </Tag>
          );
        })}
      </div>
    </section>
  );
}
export function AbilityDialog() {
  const {
    deck: { protagonist },
    actions,
    dialog,
  } = useFormation();
  const slot = dialog!.slot;
  const config = actions!.catalogJob(protagonist.jobId).abilities;
  const [category, setCategory] = React.useState("all");
  const selected = protagonist.abilityIds ?? [];
  const replace = (id: string | null) =>
    Array.from({ length: config.freeSlots }, (_, i) => (i === slot ? id : (selected[i] ?? null)));
  function choose(id: string | null) {
    editDeck((d: Payload) => (d.protagonist.abilityIds = replace(id)));
    closeEditor();
  }
  const matches = config.candidates.filter((a: Payload) => category === "all" || a.filterCategory === category);
  const caps = abilityCaps(protagonist, config);
  return (
    <EditorDialog
      id="protagonist-ability-dialog"
      className="protagonist-ability-dialog"
      title="主人公アビリティ"
    >
      <div className="protagonist-ability-dialog-body">
        <div id="protagonist-ability-fields">
          <section className="protagonist-ability-editor">
            <div className="job-class-filters" role="group" aria-label="アビリティの絞り込み">
              {Object.entries(filterLabels).map(([key, label]) =>
                key === "base" && !config.candidates.some((a: Payload) => a.filterCategory === key) ? null : (
                  <button
                    key={key}
                    type="button"
                    data-filter={key}
                    className="job-class-filter"
                    aria-pressed={category === key}
                    onClick={() => setCategory(key)}
                  >
                    {label}
                  </button>
                ),
              )}
            </div>
            <div className="ability-list-actions">
              <small role="status" className="supporting-text">
                {matches.length ? "候補 " + matches.length + "件" : "該当するアビリティはありません"}
              </small>
              {selected[slot] && (
                <Button type="button" variant="outline" onClick={() => choose(null)}>
                  外す
                </Button>
              )}
            </div>
            <div className="ability-choices" key={category}>
              {matches.map((a: Payload) => {
                let issue;
                try {
                  validateAbilitySelection({ ...protagonist, abilityIds: replace(a.id) }, config);
                } catch (error) {
                  issue = (error instanceof Error ? error.message : String(error));
                }
                const equipped = a.id === selected[slot];
                return (
                  <button
                    type="button"
                    key={a.id}
                    className="ability-choice"
                    title={a.battleStatus}
                    disabled={!!issue || equipped}
                    onClick={() => choose(a.id)}
                  >
                    {a.imageUrl && (
                      <img
                        width={40}
                        height={40}
                        src={a.imageUrl}
                        alt=""
                        loading="lazy"
                        onError={(e) => (e.currentTarget.hidden = true)}
                      />
                    )}
                    <span>
                      <strong>{a.name}</strong>
                      <small>{a.description}</small>
                      {issue && <small className="ability-warning">{issue}</small>}
                    </span>
                    <small>{equipped ? "装備中" : filterLabels[a.filterCategory]}</small>
                  </button>
                );
              })}
            </div>
            <small className="supporting-text">
              EX最大{caps.ex} / リミット最大{caps.limit} / ベース最大{caps.base}　選択すると自動保存されます。
            </small>
            <details className="supporting-text" title={config.evidence}>
              <summary>装備条件と確認状況</summary>
              <small>
                {config.verificationStatus}・{config.observedOn}。{config.coverage}
                。習得済みかは別途確認してください。
              </small>
              {config.fixed.length > 1 && (
                <p>固定枠・自由1枠は既存資料に基づく暫定設定（ClassIの自由枠数は要再検証）</p>
              )}
            </details>
          </section>
        </div>
      </div>
    </EditorDialog>
  );
}
