import type { Payload } from "@gbf/ui/payload";
import {
  getAllApiCalls,
  getApiCallById,
  clearJsonHistory,
  getInbox,
  setInbox,
} from "../db.js";
import { downloadBlob } from "@gbf/ui/download";
import {
  URL_FILTER_PRESETS,
  collectUrlFilters,
  filterRecordsByUrl,
} from "../viewer-filters.js";
import {
  createRecorderState,
  findRecordedWeaponSkills,
  registerRecorderWebMcpTools,
  searchRecordedApiCalls,
  serializeRecordedApiCall,
} from "../viewer-webmcp.js";

import { useState, useEffect, useRef, useLayoutEffect } from "react";
import { Button, Input, mount } from "./ui";
const groups = Array.from(new Set(URL_FILTER_PRESETS.map((p) => p.group)));
let currentFilters: string[] = [];
registerRecorderWebMcpTools({
  modelContext: (document as Document & {modelContext?: unknown}).modelContext,
  getRecorderState: async () => {
    return createRecorderState({
      apiCalls: await getAllApiCalls(),
      assets: [],
      filters: currentFilters,
    });
  },
  searchApiCalls: async (input: Payload) => searchRecordedApiCalls(await getAllApiCalls(), input),
  getApiCall: async ({ recordId }: {recordId: number}) => serializeRecordedApiCall(await getApiCallById(recordId)),
  findWeaponSkills: async (input: Payload) => findRecordedWeaponSkills(await getAllApiCalls(), input),
  onRegistrationError: (error: unknown) => console.warn("WebMCP tool registration failed", error),
});
function fmtTime(ts: number) {
  return new Date(ts).toLocaleString("ja-JP");
}

function baseNameFor(record: Payload) {
  try {
    const u = new URL(record.url);
    const last = u.pathname.split("/").filter(Boolean).pop() || "download";
    return last.replace(/\.[a-zA-Z0-9]+$/, "").replace(/[^a-zA-Z0-9_-]/g, "_") || "download";
  } catch {
    return "download";
  }
}

function exportRecord(record: Payload) {
  downloadBlob(new Blob([record.body], { type: "application/json" }), `${baseNameFor(record)}.json`);
}

function RecordRow({ record }: {record:Payload}) {
  const [open, toggle] = useState(false),
    [status, setStatus] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(record.body);
      setStatus("コピーしました");
    } catch (e) {
      setStatus("コピー失敗: " + (e instanceof Error ? e.message : String(e)));
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setStatus(""), 2500);
  }
  return (
    <>
      <tr
        className="row"
        tabIndex={0}
        aria-expanded={open}
        onClick={() => toggle(!open)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            toggle(!open);
          }
        }}
      >
        <td>{fmtTime(record.timestamp)}</td>
        <td>{record.status}</td>
        <td>{record.resourceType}</td>
        <td>{record.mimeType}</td>
        <td className="url">{record.url}</td>
      </tr>
      {open && (
        <tr className="detail">
          <td colSpan={5}>
            <div className="actions">
              <Button onClick={copy}>コピー</Button>
              <Button onClick={() => exportRecord(record)}>この項目をエクスポート</Button>
              <span className="action-status" role="status">
                {status}
              </span>
            </div>
            <pre>{record.body}</pre>
          </td>
        </tr>
      )}
    </>
  );
}
function exportList(apiCalls: Payload[], filtered: boolean) {
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), apiCalls, assets: [] })], {
    type: "application/json",
  });
  downloadBlob(
    blob,
    "gbf-network-recorder-" + (filtered ? "filtered-" : "") + "export-" + Date.now() + ".json",
  );
}
function Viewer() {
  const [query, setQuery] = useState(""),
    [selected, setSelected] = useState<string[]>([]),
    [records, setRecords] = useState<Payload[]>([]),
    [inbox, setInboxStatus] = useState(""),
    [error, fail] = useState("");
  const filters = collectUrlFilters(query, selected);
  useLayoutEffect(() => {
    currentFilters = filters;
  }, [filters]);
  const list = filterRecordsByUrl(records, filters);
  const revision = useRef(0);
  async function loadAll() {
    const token = ++revision.current;
    try {
      const calls = await getAllApiCalls();
      if (token === revision.current) {
        setRecords(calls.sort((a: Payload, b: Payload) => b.timestamp - a.timestamp));
        fail("");
      }
    } catch (e) {
      fail((e instanceof Error ? e.message : String(e)));
    }
  }
  async function showInbox() {
    const directory = await getInbox();
    setInboxStatus(
      directory
        ? "次回の記録先: " + directory.name
        : "未設定。記録開始前に専用の空フォルダーを選んでください。",
    );
  }
  useEffect(() => {
    loadAll();
    showInbox().catch((e) => setInboxStatus(e.message));
  }, []);
  async function chooseInbox() {
    try {
      const directory = await (window as unknown as {showDirectoryPicker: (options: {mode:string;id:string;startIn:string}) => Promise<FileSystemDirectoryHandle>}).showDirectoryPicker({
        id: "gbf-inbox",
        mode: "readwrite",
        startIn: "downloads",
      });
      await setInbox(directory);
      await showInbox();
    } catch (e) {
      if ((e instanceof Error ? e.name : undefined) !== "AbortError") setInboxStatus("フォルダーを設定できませんでした: " + (e instanceof Error ? e.message : String(e)));
    }
  }
  async function clear() {
    if (!confirm("ビューアー内のJSON履歴を削除します。一時フォルダーのJSONは残ります。よろしいですか？"))
      return;
    try {
      await clearJsonHistory();
      await loadAll();
    } catch (e) {
      fail((e instanceof Error ? e.message : String(e)));
    }
  }
  return (
    <main>
      <div className="toolbar">
        <Button variant="outline" id="chooseInbox" onClick={chooseInbox}>
          一時フォルダーを選択
        </Button>
        <span id="inboxStatus" role="status">
          {inbox}
        </span>
      </div>
      <div className="toolbar">
        <div className="filters" role="search" aria-label="URLのOR検索">
          <label htmlFor="urlFilter">URL検索（カンマ区切りでOR検索）</label>
          <Input
            id="urlFilter"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            type="search"
            placeholder="例: /party/deck, start.json, result.json"
            aria-describedby="filterHelp"
          />
          <p id="filterHelp" className="filter-help">
            入力した語とチェックした項目の、いずれかに一致するURLを表示します。未入力・未選択なら全件表示します。
          </p>
        </div>
        <Button variant="outline" id="export" onClick={() => exportList(records, false)}>
          全件をJSONでエクスポート
        </Button>
        <Button variant="outline" id="exportFiltered" onClick={() => exportList(list, true)}>
          絞り込み結果をエクスポート
        </Button>
        <Button variant="outline" className="danger-action" id="clear" onClick={clear}>
          ビューアーのJSON履歴を削除
        </Button>
        <Button variant="outline" id="reload" onClick={loadAll}>
          再読込
        </Button>
      </div>
      <div id="filterPresets" role="group" aria-label="よく使うURL（OR検索）">
        {groups.map((group) => (
          <fieldset key={group}>
            <legend>{group}</legend>
            {URL_FILTER_PRESETS.filter((p) => p.group === group).map((p) => (
              <label className="preset" key={p.value}>
                <input
                  type="checkbox"
                  value={p.value}
                  checked={selected.includes(p.value)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked ? [...selected, p.value] : selected.filter((v) => v !== p.value),
                    )
                  }
                />
                <span>
                  {p.label}
                  <code>{p.value}</code>
                </span>
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      <div id="summary" role="status">
        {error || "JSON履歴: " + list.length + " / " + records.length + "件"}
      </div>
      <table>
        <thead>
          <tr id="theadRow">
            <th>時刻</th>
            <th>status</th>
            <th>type</th>
            <th>mimeType</th>
            <th className="url">URL</th>
          </tr>
        </thead>
        <tbody id="tbody">
          {list.map((r: Payload) => (
            <RecordRow key={r.id} record={r} />
          ))}
        </tbody>
      </table>
    </main>
  );
}
mount(<Viewer />);
