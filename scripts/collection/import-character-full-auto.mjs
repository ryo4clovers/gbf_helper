import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

// Do not include the capture, its local path, or a parser's source excerpt in diagnostics.
function parseJson(text) {
  try { return JSON.parse(text.replace(/^\uFEFF/, "")); }
  catch { throw new Error("Invalid JSON in character input"); }
}

function* readExports(files) {
  for (const file of files) {
    let text;
    try { text = readFileSync(file, "utf8"); }
    catch { throw new Error("Cannot read character input"); }
    yield parseJson(text);
  }
}

export function characterFullAutoCatalog(exports, reviewedAt) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reviewedAt) || !Number.isFinite(Date.parse(reviewedAt))
    || new Date(reviewedAt).toISOString().slice(0, 10) !== reviewedAt) throw new Error("Expected --reviewed-at YYYY-MM-DD");
  const entries = {};
  for (const capture of exports) {
    if (!Array.isArray(capture?.apiCalls)) throw new Error("Expected recorder export");
    for (const call of capture.apiCalls) {
      if (typeof call?.url !== "string" || !/^https:\/\/game\.granbluefantasy\.jp\/npc\/npc\/\d+(?:\?[^#]*)?$/.test(call.url)) continue;
      const body = typeof call.body === "string" ? parseJson(call.body) : call.body;
      const id = body?.master?.id;
      const { style = 1 } = body ?? {};
      if (typeof id !== "string" || !/^30[234]\d{7}$/.test(id) || ![1, 2].includes(style)) {
        throw new Error("Invalid character master ID or style");
      }
      const key = style === 1 ? id : id + ":" + style;
      if (!body.ability || typeof body.ability !== "object" || Array.isArray(body.ability)) {
        throw new Error("Missing character ability slots");
      }
      // The top-level slot is the observation. Child actions and player toggles are not master data.
      for (const [slot, row] of Object.entries(body.ability)) {
        if (row === null) continue;
        const { action_id: actionId, icon_type: iconType, full_auto_setting_flag: fullAutoSettingFlag } = row;
        if (!/^[1-4]$/.test(slot) || !["1", "2", "3", "4", "5"].includes(iconType)
          || typeof fullAutoSettingFlag !== "boolean"
          || (actionId != null && (typeof actionId !== "string" || !/^[1-9]\d*$/.test(actionId)))) {
          throw new Error("Invalid character ability slot or metadata");
        }
        const slots = (entries[key] ??= {});
        const previous = slots[slot];
        if (previous && (previous.iconType !== iconType || previous.fullAutoSettingFlag !== fullAutoSettingFlag
          || (previous.actionId && actionId && previous.actionId !== actionId))) {
          throw new Error("Conflicting observations for character " + key + ", slot " + slot);
        }
        const observedId = actionId ?? previous?.actionId;
        slots[slot] = { ...(observedId && { actionId: observedId }), iconType, fullAutoSettingFlag };
      }
    }
  }
  const keys = Object.keys(entries).sort();
  if (!keys.length) throw new Error("No character ability observations");
  return {
    schemaVersion: 1,
    verificationStatus: "下書き",
    reviewedAt,
    source: "ユーザー提供のゲーム内キャラ詳細。観測時のスタイル・強化段階における直下のアビリティ枠のみ。",
    method: "master.id（別スタイルは末尾に :2）と枠番号に対応。fullAutoSettingFlag は設定可否であり、使用設定や戦闘中の発動可否ではない。未観測の枠・派生アビリティは補完しない。",
    entries: Object.fromEntries(keys.map(key => [key, entries[key]])),
  };
}

export function assertCoverage(previous, next) {
  for (const [key, slots] of Object.entries(previous.entries)) {
    for (const [slot, row] of Object.entries(slots)) {
      const replacement = next.entries[key]?.[slot];
      if (!replacement || (row.actionId && !replacement.actionId)) {
        throw new Error("Missing previously observed slot or action ID. Supply all character exports.");
      }
    }
  }
}

// Keep changes to a single character on one line, as in character-lb-layouts.v1.json.
function formatCatalog({ entries, ...metadata }) {
  const header = Object.entries(metadata).map(([key, value]) => "  " + JSON.stringify(key) + ": " + JSON.stringify(value) + ",");
  const rows = Object.entries(entries).map(([key, slots]) => "    " + JSON.stringify(key) + ": " + JSON.stringify(slots));
  return ["{", ...header, '  "entries": {', rows.join(",\n"), "  }", "}", ""].join("\n");
}

function main() {
  const { values, positionals } = parseArgs({
    options: { apply: { type: "boolean" }, "reviewed-at": { type: "string" } }, allowPositionals: true,
  });
  const catalog = characterFullAutoCatalog(readExports(positionals), values["reviewed-at"]);
  const slots = Object.values(catalog.entries).flatMap(Object.values);
  if (values.apply) {
    const target = new URL("../../data/catalog/character-full-auto.v1.json", import.meta.url);
    if (existsSync(target)) assertCoverage(parseJson(readFileSync(target, "utf8")), catalog);
    writeFileSync(target, formatCatalog(catalog));
  }
  console.log(JSON.stringify({
    styles: Object.keys(catalog.entries).length, slots: slots.length,
    configurable: slots.filter(row => row.fullAutoSettingFlag).length,
    actions: new Set(slots.map(row => row.actionId).filter(Boolean)).size,
  }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); }
  catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
