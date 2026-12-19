import type { Payload } from "@gbf/ui/payload";
import { useState } from "react";
import { Button } from "@gbf/ui/components/ui/button";
import { Thumbnail } from "@gbf/ui/Thumbnail";
import { select, describeScore, markDirty, submitReview } from "./store.js";
import * as React from "react";

export function Skills({ skills }: { skills: Payload[] }) {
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
export function Artifact({ item }: { item: Payload }) {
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
export function Review({ record, saving }: { record: Payload; saving: boolean }) {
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
