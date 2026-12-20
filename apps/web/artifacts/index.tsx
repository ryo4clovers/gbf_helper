import { PageNavigation } from "../shared/PageNavigation";
import type { Payload } from "@gbf/ui/payload";
import { createRoot } from "react-dom/client";
import { useView, select } from "./store.js";
import { Filters, Modal } from "./Filters.js";
import { Weights } from "./Weights.js";
import { Pagination } from "./Pagination";
import { Review, Artifact, Skills } from "./Review";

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
                <tr key={item.id} data-id={item.id} className={item.id === record?.artifact.id ? "selected" : ""}>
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
              <button id="closeDrawer" className="icon-button" type="button" aria-label="閉じる" onClick={close}>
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
createRoot(document.getElementById("page-navigation")!).render(<PageNavigation current="/artifacts.html" />);
createRoot(document.getElementById("root")!).render(<Artifacts />);
