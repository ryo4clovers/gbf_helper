type Skill = { group:number;name:string };
import { useRef, useState, useLayoutEffect } from "react";
import { Button } from "@gbf/ui/components/ui/button";
import { options, slots, loadList } from "./store.js";
export function Modal({ close, children, ...props }: React.ComponentProps<"dialog"> & {close:()=>void}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      {...props}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && e.clientX < e.currentTarget.getBoundingClientRect().left) close();
      }}
    >
      {children}
    </dialog>
  );
}
function SkillPicker({ groups, index, selected, close, apply }: {groups:string[][];index:number;selected:Skill[];close:()=>void;apply:(choices:Skill[])=>void}) {
  const [active, setActive] = useState((selected[0]?.group ?? 1) - 1);
  const [choices, setChoices] = useState(selected);
  function move(e: React.KeyboardEvent<HTMLElement>) {
    const target = { ArrowLeft: (active + 2) % 3, ArrowRight: (active + 1) % 3, Home: 0, End: 2 }[e.key];
    if (target === undefined) return;
    e.preventDefault();
    setActive(target);
    (e.currentTarget.children[target] as HTMLElement).focus();
  }
  return (
    <Modal id="skillPicker" aria-labelledby="skillPickerTitle" close={close}>
      <form
        id="skillPickerForm"
        onSubmit={(e) => {
          e.preventDefault();
          apply(choices);
        }}
      >
        <header className="drawer-heading">
          <h2 id="skillPickerTitle">条件セット{index + 1}のスキルを選択</h2>
          <button type="button" id="cancelSkills" className="icon-button" aria-label="閉じる" onClick={close}>
            ×
          </button>
        </header>
        <div className="skill-tabs" role="tablist" aria-label="スキルグループ" onKeyDown={move}>
          {Object.values(slots).map((label, i) => (
            <button
              key={label}
              type="button"
              id={"skillTab" + (i + 1)}
              role="tab"
              aria-selected={i === active}
              aria-controls={"skillGroup" + (i + 1)}
              tabIndex={i === active ? 0 : -1}
              onClick={() => setActive(i)}
            >
              グループ{i + 1}
              <small>{label}</small>
            </button>
          ))}
        </div>
        {groups.map((names, i) => (
          <div
            key={i}
            className="choices skill-options"
            id={"skillGroup" + (i + 1)}
            role="tabpanel"
            aria-labelledby={"skillTab" + (i + 1)}
            hidden={active !== i}
          >
            {names.length
              ? names.map((name) => {
                  const matches = (s: Skill) => s.group === i + 1 && s.name === name;
                  return (
                    <label key={name}>
                      <input
                        type="checkbox"
                        value={name}
                        checked={choices.some(matches)}
                        onChange={(e) =>
                          setChoices(
                            e.target.checked
                              ? [...choices, { group: i + 1, name }]
                              : choices.filter((s) => !matches(s)),
                          )
                        }
                      />
                      {name}
                    </label>
                  );
                })
              : "通常AFで記録済みのスキルはありません。"}
          </div>
        ))}
        <div className="bar">
          <Button type="button" variant="ghost" id="clearSkillSet" onClick={() => setChoices([])}>
            選択をクリア
          </Button>
          <Button type="submit" className="primary">
            適用
          </Button>
        </div>
      </form>
    </Modal>
  );
}
const labels:Record<string,string> = {
  attributes: "属性",
  kinds: "武器種",
  gameStates: "ゲーム内の分類",
  managementStates: "管理内の分類",
  artifactTypes: "AF種類",
};
export function Filters({ groups }: {groups:string[][]}) {
  const ref = useRef<HTMLFormElement>(null);
  const [sets, setSets] = useState<Skill[][]>([[], [], []]);
  const [index, edit] = useState<number|null>(null);
  function apply(skillSets = sets) {
    const form = new FormData(ref.current!);
    const filters = Object.fromEntries(Object.keys(options).map((key) => [key, form.getAll(key)]));
    loadList(1, { ...filters, query: String(form.get("query") ?? "").trim(), sort: form.get("sort"), skillSets });
  }
  return (
    <>
      <form
        ref={ref}
        id="search"
        onChange={(e) => {
          if (e.target.name !== "query") apply();
        }}
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
        onReset={() => {
          setSets([[], [], []]);
          loadList(1, {});
        }}
      >
        <div className="search-bar">
          <label>
            名前・個体ID
            <input id="query" name="query" type="search" maxLength={200} />
          </label>
          <Button type="submit" className="primary">
            検索
          </Button>
          <label>
            並び順
            <select id="sort" name="sort">
              <option value="id-asc">ID 昇順</option>
              <option value="id-desc">ID 降順</option>
              <option value="score-desc">スコア 降順</option>
              <option value="score-asc">スコア 昇順</option>
            </select>
          </label>
        </div>
        <details id="filters">
          <summary>絞り込み</summary>
          {Object.entries(options).map(([key, entries]) => (
            <fieldset key={key}>
              <legend>{labels[key]}</legend>
              <div id={key} className="choices">
                {entries.map(([value, label]:string[]) => (
                  <label key={value}>
                    <input type="checkbox" name={key} value={value} />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <fieldset>
            <legend>スキル内容</legend>
            <small>
              各セット内はいずれかに一致（OR）。指定したセットすべてに一致するAFを表示します（AND）。
            </small>
            <div id="skillSets">
              {sets.map((set, i) => (
                <div key={i}>
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-describedby={"skillSetSummary" + i}
                    onClick={() => edit(i)}
                  >
                    条件セット{i + 1}
                  </button>
                  <span id={"skillSetSummary" + i}>
                    {set.map((s) => "G" + s.group + " " + s.name).join(" ／ ") || "指定なし"}
                  </span>
                </div>
              ))}
            </div>
          </fieldset>
          <Button variant="ghost" type="reset">
            検索条件をリセット
          </Button>
        </details>
      </form>
      {index !== null && (
        <SkillPicker
          groups={groups}
          index={index}
          selected={sets[index]}
          close={() => edit(null)}
          apply={(choices) => {
            const next = sets.map((set, i) => i === index ? choices : set);
            setSets(next);
            edit(null);
            apply(next);
          }}
        />
      )}
    </>
  );
}
