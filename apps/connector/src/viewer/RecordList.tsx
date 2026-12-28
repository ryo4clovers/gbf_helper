import type { Payload } from "@gbf/ui/payload";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@gbf/ui/components/ui/tabs";
import { Copy, Database, Download, Funnel, RefreshCw, Square, SquareCheck, Trash2 } from "lucide-react";
import {
  getAllApiCalls,
  clearJsonHistory,
  getInbox,
  setInbox,
} from "../storage/db.js";
import { downloadBlob } from "@gbf/ui/download";
import { INBOX_ENABLED } from "../storage/inbox.js";
import {
  URL_FILTER_PRESETS,
  collectUrlFilters,
  filterRecordsByUrl,
} from "./filters.js";
import { useState, useEffect, useRef, useLayoutEffect } from "react";
import { Button, Input } from "../shared/ui";
const groups = Array.from(new Set(URL_FILTER_PRESETS.map((p) => p.group)));
const presetValues = URL_FILTER_PRESETS.map((p) => p.value);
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
              <Button size="icon-sm" onClick={copy} aria-label="コピー" title="コピー">
                <Copy aria-hidden />
              </Button>
              <Button size="icon-sm" onClick={() => exportRecord(record)}
                aria-label="この項目をエクスポート" title="この項目をエクスポート">
                <Download aria-hidden />
              </Button>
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
type RecordListProps = {
  panel?: boolean;
  recordCount?: number;
  onClear?: () => void;
  onFiltersChange?: (filters: string[]) => void;
};

export function RecordList({ panel = false, recordCount, onClear, onFiltersChange }: RecordListProps) {
  const [showExport, setShowExport] = useState(false);
  const [limit, setLimit] = useState(50);
  const [query, setQuery] = useState(""),
    [selected, setSelected] = useState<string[]>(presetValues),
    [records, setRecords] = useState<Payload[]>([]),
    [inbox, setInboxStatus] = useState(""),
    [error, fail] = useState("");
  const filters = collectUrlFilters(query, selected);
  useLayoutEffect(() => {
    onFiltersChange?.(filters);
  }, [filters]);
  const list = filterRecordsByUrl(records, filters);
  const revision = useRef(0);
  async function loadAll(incremental = false) {
    const token = ++revision.current;
    try {
      // IDs increase on insert, even when earlier responses finish saving out of order.
      const lastId = incremental ? records.reduce((max, row) => Math.max(max, row.id), 0) : 0;
      const calls = await getAllApiCalls(lastId);
      if (token === revision.current) {
        if (lastId && records.length + calls.length !== recordCount) {
          // Another window may have cleared the history while this panel was open.
          void loadAll();
          return;
        }
        const rows = lastId ? [...calls, ...records] : calls;
        setRecords(rows.sort((a: Payload, b: Payload) => b.timestamp - a.timestamp || b.id - a.id));
        fail("");
      }
    } catch (e) {
      if (token === revision.current) fail(e instanceof Error ? e.message : String(e));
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
    if (recordCount !== records.length || revision.current === 0) {
      void loadAll(recordCount != null && recordCount > records.length);
    }
  }, [recordCount]);
  useEffect(() => {
    if (INBOX_ENABLED) showInbox().catch((e) => setInboxStatus(e.message));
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
    if (!window.confirm("絞り込みに関係なく、ブラウザー内のJSON履歴をすべて削除します。保存済みのファイルは残ります。よろしいですか？"))
      return;
    try {
      await clearJsonHistory();
      onClear?.();
      await loadAll();
    } catch (e) {
      fail((e instanceof Error ? e.message : String(e)));
    }
  }
  const search = (
    <div className="toolbar">
      <div className="filters" role="search" aria-label="URLのOR検索">
        <label htmlFor="urlFilter">URL検索</label>
        <Input
          id="urlFilter"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          type="search"
          placeholder="例: start.json, result.json"
          aria-describedby="filterHelp"
        />
        <p id="filterHelp" className="filter-help">
          カンマ区切りの語や選択した項目のいずれかに一致するURLを表示します。条件がなければ全件表示します。
        </p>
      </div>
    </div>
  );
  const presetActions = (
    <div className="toolbar preset-actions" role="group" aria-label="定型URLの一括操作">
      <Button variant="outline" id="selectAllPresets" disabled={selected.length === presetValues.length}
        onClick={() => setSelected(presetValues)}>
        <SquareCheck aria-hidden />一括選択
      </Button>
      <Button variant="outline" id="clearPresets" disabled={!selected.length}
        onClick={() => setSelected([])}>
        <Square aria-hidden />一括解除
      </Button>
    </div>
  );
  const presets = (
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
  );
  const summary = (
    <div id="summary" role="status">
      {error || "JSON履歴: " + list.length + " / " + records.length + "件"}
    </div>
  );
  const rows = !list.length && !error ? (
    <p className="record-empty">{records.length ? "条件に一致する記録がありません。" : "JSONの記録はまだありません。"}</p>
  ) : (
    <>
      <table>
        <thead>
          <tr id="theadRow">
            <th>時刻</th>
            <th>状態</th>
            <th>種別</th>
            <th>MIMEタイプ</th>
            <th className="url">URL</th>
          </tr>
        </thead>
        <tbody id="tbody">
          {(panel ? list.slice(0, limit) : list).map((r: Payload) => (
            <RecordRow key={r.id} record={r} />
          ))}
        </tbody>
      </table>
      {panel && list.length > limit && (
        <Button variant="outline" onClick={() => setLimit((n) => n + 50)}>さらに表示（残り{list.length - limit}件）</Button>
      )}
    </>
  );
  const exportButtons = (
    <>
      <Button variant="outline" id="export" onClick={() => exportList(records, false)}>
        全件をJSONでエクスポート
      </Button>
      <Button variant="outline" id="exportFiltered" onClick={() => exportList(list, true)}>
        絞り込み結果をエクスポート
      </Button>
    </>
  );
  const tools = (
    <div className="record-tools">
      <Button variant="outline" id="reload" onClick={() => loadAll()}>
        <RefreshCw aria-hidden />更新
      </Button>
      <Button variant="outline" aria-expanded={showExport} aria-controls="exportOptions"
        onClick={() => setShowExport(!showExport)}>
        <Download aria-hidden />出力
      </Button>
      <Button variant="outline" className="danger-action" id="clear" onClick={clear} title="JSON履歴をすべて削除">
        <Trash2 aria-hidden />消去
      </Button>
    </div>
  );
  const exportOptions = (
    <div id="exportOptions" hidden={!showExport}>
      {showExport && <div className="toolbar">{exportButtons}</div>}
    </div>
  );
  const filterControls = <>{search}{presetActions}{presets}</>;
  return (
    <section className={`record-list ${panel ? "compact-records" : "viewer-layout"}`} aria-label="記録データ">
      {INBOX_ENABLED && (
        <div className="toolbar">
          <Button variant="outline" id="chooseInbox" onClick={chooseInbox}>
            一時フォルダーを選択
          </Button>
          <span id="inboxStatus" role="status">
            {inbox}
          </span>
        </div>
      )}
      {panel ? (
        <>
          {tools}
          {exportOptions}
          <Tabs defaultValue="data">
            <TabsList variant="line" aria-label="記録データの表示">
              <TabsTrigger value="data"><Database aria-hidden />データ</TabsTrigger>
              <TabsTrigger value="filters">
                <Funnel aria-hidden />絞り込み{filters.length > 0 && `（${filters.length}）`}
              </TabsTrigger>
            </TabsList>
            {summary}
            <TabsContent value="data">{rows}</TabsContent>
            <TabsContent value="filters">{filterControls}</TabsContent>
          </Tabs>
        </>
      ) : (
        <>
          <aside className="card viewer-filters" aria-label="絞り込み">
            <div className="section-row">
              <h2><Funnel aria-hidden />絞り込み</h2>
              <span>定型URL {selected.length} / {presetValues.length}</span>
            </div>
            {filterControls}
          </aside>
          <section className="card viewer-data" aria-label="データ">
            <div className="section-row">
              <h2><Database aria-hidden />データ</h2>
              {summary}
              {tools}
            </div>
            {exportOptions}
            <div className="record-scroll">{rows}</div>
          </section>
        </>
      )}
    </section>
  );
}
