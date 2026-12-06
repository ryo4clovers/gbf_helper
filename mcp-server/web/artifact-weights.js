const el = id => document.getElementById(id);
const routeLabels = { ideal: "理想構成", priority: "スキル別", quirk: "クァーキー固定" };
export function describeScore(score) {
  const reasons = score.reasons.map(r => r.label + " " + (r.delta >= 0 ? "+" : "") + r.delta);
  return score.total + "点（" + routeLabels[score.route] + "） · 理想構成 " + score.ideal + " / スキル別 " + score.priority + "\n" + reasons.join("、");
}

const slots = { firstSecondSlot: "第1・第2枠", thirdSlot: "第3枠", fourthSlot: "第4枠" };
const integerMap = maximum => ({ type: "object", minProperties: 1, additionalProperties: { type: "integer", minimum: 0, maximum } });
const keys = max => ({ type: "array", minItems: 1, uniqueItems: true, items: { enum: Array.from({ length: max }, (_, i) => String(i + 1)) } });
const changesSchema = { type: "object", minProperties: 1, additionalProperties: false, properties: {
  skillScores: { ...integerMap(25), description: "変更するスキルキーと配点だけを渡す。キー一覧は設定取得のcatalog。" },
  tableRankPenalties: { ...integerMap(25), description: "aからeまで単調非減少。aは0。" },
  idealMatchScores: { ...integerMap(100), description: "1〜4枠一致の点数。単調非減少。" },
  ideals: { type: "array", description: "属性・武器種別の理想構成リスト全体を置換。範囲の重複は不可。", maxItems: 60,
    items: { type: "object", additionalProperties: false, required: ["attributeKeys", "kindKeys", "slots"], properties: {
      attributeKeys: keys(6), kindKeys: keys(10), slots: { type: "array", minItems: 4, maxItems: 4, items: { type: ["string", "null"] } },
    } } },
} };

export function setupScoreEditor(request, selectedId, onSaved) {
  let catalog = [];
  let baseline;
  let dirty = false;
  let busy = false;
  let generation = 0;
  const status = message => { el("weightStatus").textContent = message; };
  const inputs = new Map();

  function group(title, entries, field, max) {
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = title;
    const grid = document.createElement("div");
    grid.className = "weight-grid";
    for (const [key, name] of entries) {
      const label = document.createElement("label");
      label.append(name);
      const input = document.createElement("input");
      input.type = "number"; input.min = 0; input.max = max; input.required = true;
      input.id = "weight-" + field + "-" + key;
      const caption = document.createElement("small");
      caption.textContent = key;
      label.append(input, caption);
      inputs.set(input, { field, key });
      grid.append(label);
    }
    details.append(summary, grid);
    el("weightGroups").append(details);
  }

  function render(profile) {
    if (!inputs.size) {
      for (const [id, title] of Object.entries(slots)) {
        group(title, catalog.filter(s => s.group === id).map(s => [s.key, s.label]), "skillScores", 25);
      }
      group("品質別の減点", Array.from("abcde", key => [key, "品質 " + key.toUpperCase()]), "tableRankPenalties", 25);
      group("理想構成の一致点", ["1","2","3","4"].map(k => [k, k + "枠一致"]), "idealMatchScores", 100);
    }
    for (const [input, { field, key }] of inputs) input.value = profile.settings[field][key];
    el("ideals").value = JSON.stringify(profile.settings.ideals, null, 2);
    el("weightPreview").textContent = "";
    baseline = profile;
    dirty = false;
    el("weightFields").disabled = false;
  }

  function edits() {
    const patch = {};
    for (const [input, { field, key }] of inputs) {
      if (!input.checkValidity()) throw Error("配点は入力欄の範囲内の整数で指定してください。");
      if (input.valueAsNumber !== baseline.settings[field][key]) (patch[field] ??= {})[key] = input.valueAsNumber;
    }
    const ideals = JSON.parse(el("ideals").value);
    if (JSON.stringify(ideals) !== JSON.stringify(baseline.settings.ideals)) patch.ideals = ideals;
    if (!Object.keys(patch).length) throw Error("変更された採点項目はありません。");
    return patch;
  }

  async function load() {
    const token = ++generation;
    try {
      const result = await request("settings", {});
      if (token !== generation) return;
      catalog = result.catalog;
      render(result);
      status("");
    } catch (error) { status(error.message); }
  }

  async function save(input, fromForm = false) {
    const result = await request("save-settings", input);
    if (baseline && result.revision >= baseline.revision) {
      ++generation;
      if (fromForm || !dirty) { render(result); status("採点設定を保存しました。"); }
      else status("別の設定が保存されました。編集中の値を控えてから設定を読み直してください。");
    }
    onSaved();
    return result;
  }
  el("weights").addEventListener("input", () => { dirty = true; ++generation; el("weightPreview").textContent = ""; });
  el("reloadWeights").addEventListener("click", () => {
    if (!busy && (!dirty || confirm("未保存の採点設定を破棄しますか？"))) void load();
  });
  el("weights").addEventListener("submit", async e => {
    e.preventDefault();
    if (!baseline || busy) return;
    try {
      const input = { expectedRevision: baseline.revision, changes: edits() };
      busy = true;
      el("weightFields").disabled = true;
      await save(input, true);
    } catch (error) { status(error.message); }
    finally { busy = false; el("weightFields").disabled = false; }
  });
  el("previewWeights").addEventListener("click", async () => {
    const id = selectedId();
    if (!id) { status("比較するAFを一覧から選んでください。"); return; }
    const token = generation;
    try {
      const { items: [item], revision } = await request("preview", { ids: [id], changes: edits() });
      if (token !== generation || id !== selectedId()) return;
      if (revision !== baseline.revision) throw Error("採点設定が更新されています。設定を読み直してください。");
      el("weightPreview").textContent = "個体 " + id + "\n変更前 " + describeScore(item.before) + "\n変更後 " + describeScore(item.after);
      status("保存前の比較");
    } catch (error) { status(error.message); }
  });
  void load();
  return [
    { name: "get_artifact_score_settings", description: "調整前に取得。guidanceの出典つきAF知識、用途別の判断例、全スキルのキー・枠・日本語名、設定とrevisionを返す。",
      inputSchema: { type: "object", properties: {}, additionalProperties: false }, annotations: { readOnlyHint: true }, execute: () => request("settings", {}) },
    { name: "preview_artifact_scores", description: "保存せず、指定個体の現在点・変更後の点数・内訳・点差と、比較に使った設定revisionを返す。",
      inputSchema: { type: "object", required: ["ids","changes"], additionalProperties: false, properties: {
        ids: { type: "array", minItems: 1, maxItems: 30, items: { type: "string", pattern: "^[1-9][0-9]*$" } }, changes: changesSchema } },
      annotations: { readOnlyHint: true }, execute: input => request("preview", input) },
    { name: "update_artifact_score_settings", description: "全所持AFに適用する配点の差分をSQLiteに保存する。比較時のrevisionを渡す。競合時は再取得して比較する。",
      inputSchema: { type: "object", required: ["expectedRevision","changes"], additionalProperties: false, properties: {
        expectedRevision: { type: "integer", minimum: 0 }, changes: changesSchema } },
      annotations: { readOnlyHint: false }, execute: input => save(input) },
  ];
}
