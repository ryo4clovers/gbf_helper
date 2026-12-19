import type { Payload } from "@gbf/ui/payload";
import { Button } from "@gbf/ui/components/ui/button";
import { slots, editWeights, loadWeights, submitWeights } from "./store.js";
function changes(form: HTMLFormElement, settings: Payload) {
  const patch: Payload = {};
  for (const input of form.querySelectorAll<HTMLInputElement>("[data-field]")) {
    const { field, key } = input.dataset;
    if (!field || !key) throw Error('配点項目が不正です');
    if (!input.checkValidity()) throw Error("配点は入力欄の範囲内の整数で指定してください。");
    if (input.valueAsNumber !== settings[field][key]) (patch[field] ??= {})[key] = input.valueAsNumber;
  }
  const ideals = JSON.parse((form.elements.namedItem('ideals') as HTMLTextAreaElement).value);
  if (JSON.stringify(ideals) !== JSON.stringify(settings.ideals)) patch.ideals = ideals;
  if (!Object.keys(patch).length) throw Error("変更された採点項目はありません。");
  return patch;
}
function WeightForm({ profile, busy }: {profile:Payload;busy:boolean}) {
  const { settings, catalog } = profile;
  const groups = [
    ...Object.entries(slots).map(([id, title]) => [
      title,
      "skillScores",
      catalog.filter((s: Payload) => s.group === id),
      25,
    ]),
    [
      "品質別の減点",
      "tableRankPenalties",
      Array.from("abcde", (key) => ({ key, label: "品質 " + key.toUpperCase() })),
      25,
    ],
    [
      "理想構成の一致点",
      "idealMatchScores",
      Array.from("1234", (key) => ({ key, label: key + "枠一致" })),
      100,
    ],
  ];
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    submitWeights(() => changes(form, settings), (e.nativeEvent as SubmitEvent).submitter?.id === "previewWeights");
  }
  return (
    <form id="weights" onInput={editWeights} onSubmit={submit}>
      <fieldset id="weightFields" disabled={busy}>
        <div id="weightGroups">
          {groups.map(([title, field, entries, max]) => (
            <details key={title}>
              <summary>{title}</summary>
              <div className="weight-grid">
                {entries.map(({ key, label }: {key:string;label:string}) => (
                  <label key={key}>
                    {label}
                    <input
                      type="number"
                      required
                      min="0"
                      max={max}
                      id={"weight-" + field + "-" + key}
                      data-field={field}
                      data-key={key}
                      defaultValue={settings[field][key]}
                    />
                    <small>{key}</small>
                  </label>
                ))}
              </div>
            </details>
          ))}
        </div>
        <details>
          <summary>理想構成（属性・武器種別）</summary>
          <label>
            構成リスト（JSON）
            <textarea
              id="ideals"
              rows={10}
              spellCheck={false}
              defaultValue={JSON.stringify(settings.ideals, null, 2)}
            ></textarea>
          </label>
          <p>
            attributeKeys は火・水・土・風・光・闇の順に 1〜6、kindKeys
            は剣・短剣・槍・斧・杖・銃・格闘・弓・楽器・刀の順に 1〜10 の文字列です。slots
            に各枠のスキルキーを指定します。null は任意一致、空のリストは理想構成なしです。
          </p>
        </details>

        <div className="bar">
          <Button className="primary" type="submit">
            採点設定を保存
          </Button>
          <Button variant="ghost" type="submit" id="previewWeights">
            選択中のAFで比較
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
export function Weights({ view: { profile, busy, weightVersion, weightStatus, preview } }: {view:Payload}) {
  return (
    <details id="scoreEditor" className="card">
      <summary>カスタムスコア設定</summary>
      {profile && <WeightForm key={weightVersion + "-" + profile.revision} profile={profile} busy={busy} />}
      <Button variant="ghost" disabled={busy} id="reloadWeights" onClick={loadWeights}>
        設定を読み直す
      </Button>
      <p id="weightStatus" role="status">
        {weightStatus}
      </p>
      <div id="weightPreview">{preview}</div>
    </details>
  );
}
