import type { Payload } from "@gbf/ui/payload";
import { useState, useRef, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "@gbf/ui/components/ui/button";
import { Thumbnail } from "@gbf/ui/Thumbnail";
import { useView, loadList, select, pageSize, describeScore, markDirty, submitReview } from "./store.js";
import { Filters, Modal } from "./Filters.js";
import { Weights } from "./Weights.js";
function scrollPageNumbers(event: WheelEvent) {
  if (!event.deltaY || event.deltaX || event.ctrlKey || event.shiftKey) return;
  const strip = event.currentTarget;
  if (!(strip instanceof HTMLElement)) return;
  const step = event.deltaMode === 0 ? 1 : event.deltaMode === 1 ? 16 : strip.clientWidth;
  const before = strip.scrollLeft;
  strip.scrollLeft += event.deltaY * step;
  if (strip.scrollLeft !== before) event.preventDefault();
}

function Pagination({ page, position }: {page:Payload;position:string}) {
  const ref = useRef<HTMLDivElement>(null);
  const count = Math.ceil(page.total / pageSize);
  useLayoutEffect(() => {
    const strip = ref.current;
    if (!strip) return;
    strip.addEventListener("wheel", scrollPageNumbers, { passive: false });
    return () => strip.removeEventListener("wheel", scrollPageNumbers);
  }, [count]);
  useLayoutEffect(() => {
    const strip = ref.current,
      active = strip?.children[page.page - 1];
    if (active) {
      active.setAttribute("aria-current", "page");
      const item = active.getBoundingClientRect();
      const viewport = strip.getBoundingClientRect();
      if (item.left < viewport.left) strip.scrollLeft += item.left - viewport.left - 4;
      else if (item.right > viewport.right) strip.scrollLeft += item.right - viewport.right + 4;
    }
  }, [page.page, count]);
  if (!count) return null;
  const arrows = [
    ["first", "最初", 1, "<<"],
    ["prev", "前", page.page - 1, "<"],
    ["next", "次", page.page + 1, ">"],
    ["last", "最後", count, ">>"],
  ];
  return (
    <nav className="pagination" aria-label={"一覧" + position + "のページ切り替え"}>
      <div className="page-numbers" ref={ref} role="group" aria-label="ページ番号">
        {Array.from({ length: count }, (_, i) => (
          <button
            key={i}
            aria-label={i + 1 + "ページ目"}
            aria-current={i + 1 === page.page ? "page" : undefined}
            onClick={() => loadList(i + 1)}
          >
            {i + 1}
          </button>
        ))}
      </div>
      <div className="page-arrows">
        {arrows.map(([name, label, n, icon]) => (
          <button
            key={name}
            name={name}
            aria-label={label + "のページ"}
            disabled={n < 1 || n > count || n === page.page}
            onClick={() => loadList(n)}
          >
            {icon}
          </button>
        ))}
      </div>
    </nav>
  );
}
function Skills({ skills }: {skills:Payload[]}) {
  return (
    <ul className="skill-list">
      {skills.map((s, i) => (
        <li key={i}>
          <span className="tier" data-tier={s.tier || ""}>
            Tier {s.tier || "不明"}
          </span>
          <span>{s.name}</span>
          <strong>{s.effect == null || s.effect === "" ? "—" : s.effect}</strong>
        </li>
      ))}
    </ul>
  );
}
function Artifact({ item }: {item:Payload}) {
  const title = [item.name || "名称不明", "ID " + item.id, item.level && "Lv." + item.level]
    .filter(Boolean)
    .join(" · ");
  return (
    <button className="artifact-button" title={title} aria-haspopup="dialog" onClick={() => select(item.id)}>
      <span className="af-sr">{title} 詳細を開く</span>
      <Thumbnail item={item} candidate={item.candidate} />
    </button>
  );
}
function Review({ record, saving }: {record:Payload;saving:boolean}) {
  const { artifact } = record;
  const [candidate, setCandidate] = useState(record.candidate || "");
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    submitReview({
      rating: Number(data.get("rating")),
      memo: data.get("memo"),
      candidate: candidate || null,
      reason: candidate ? String(data.get("reason") ?? "").trim() : null,
    });
  }
  return (
    <article id="detail">
      <h3 id="name">{artifact.name || "名称不明"}</h3>
      <p id="identity">
        {[
          artifact.level && "Lv." + artifact.level,
          "個体ID " + artifact.id,
          artifact.is_locked && "ロック中",
          artifact.is_unnecessary && "ゲーム内で不要",
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <div id="skills">
        <Skills skills={record.skills} />
      </div>
      <p id="customScore">カスタムスコア {describeScore(record.score)}</p>
      <form id="review" onSubmit={submit} onChange={markDirty}>
        <fieldset id="fields" disabled={saving}>
          <legend>個体の評価</legend>
          <div className="pair">
            <label>
              評価
              <select id="rating" name="rating" defaultValue={record.rating}>
                <option value="0">未評価</option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <label>
              管理内の分類
              <select id="candidate" value={candidate} onChange={(e) => setCandidate(e.target.value)}>
                <option value="">未分類</option>
                <option value="favorite">お気に入り</option>
                <option value="keep">キープ</option>
                <option value="unnecessary">不要品</option>
              </select>
            </label>
          </div>
          <label>
            候補の理由
            <input
              id="reason"
              name="reason"
              maxLength={1000}
              defaultValue={record.reason || ""}
              disabled={!candidate}
              required={!!candidate}
            />
          </label>
          <label>
            メモ
            <textarea id="memo" name="memo" rows={4} maxLength={2000} defaultValue={record.memo} />
          </label>
          <div className="bar">
            <Button className="primary" type="submit">
              変更を保存
            </Button>
            <Button variant="ghost" type="button" id="reload" onClick={() => select(artifact.id)}>
              保存済みの値を読み直す
            </Button>
          </div>
        </fieldset>
      </form>
    </article>
  );
}
function Artifacts() {
  const view: Payload = useView();
  const { page, record, selected, saving } = view;
  const close = () => select(null);
  return (
    <main>
      <Weights view={view} />
      <div className="workspace">
        <section className="card" aria-label="観測済みアーティファクト">
          <h2>観測済みのAF</h2>
          <Filters groups={view.groups} />
          <p id="listStatus" role="status">
            {page.status === "loading"
              ? "読み込み中…"
              : page.status === "error"
                ? page.message
                : page.total
                  ? page.total + "件中、" + page.page + "ページ目に" + page.items.length + "件を表示"
                  : "該当するAFはありません。"}
          </p>
          <Pagination page={page} position="上部" />
          <table>
            <thead>
              <tr>
                <th>AF</th>
                <th>スキル</th>
                <th>スコア</th>
                <th>評価</th>
              </tr>
            </thead>
            <tbody id="rows">
              {page.items?.map((item: Payload) => (
                <tr
                  key={item.id}
                  data-id={item.id}
                  className={item.id === record?.artifact.id ? "selected" : ""}
                >
                  <td>
                    <Artifact item={item} />
                  </td>
                  <td>{item.skills.length ? <Skills skills={item.skills} /> : "スキル未記録"}</td>
                  <td>{item.score}</td>
                  <td>{item.rating || "未評価"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination page={page} position="下部" />
        </section>
        {selected && (
          <Modal id="drawer" close={close} aria-labelledby="drawerTitle">
            <header className="drawer-heading">
              <h2 id="drawerTitle">個体詳細</h2>
              <button
                id="closeDrawer"
                className="icon-button"
                type="button"
                aria-label="閉じる"
                onClick={close}
              >
                ×
              </button>
            </header>
            {record ? (
              <Review key={record.revision} record={record} saving={saving} />
            ) : (
              !view.editStatus && <p id="selection">読み込み中…</p>
            )}
            <p id="editStatus" role="status">
              {view.editStatus}
            </p>
          </Modal>
        )}
      </div>
      <p id="toolStatus" role="status">
        {view.toolStatus}
      </p>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Artifacts />);
