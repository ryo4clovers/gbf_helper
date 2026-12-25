import * as React from "react";
import { Sparkle, Sword } from "lucide-react";
import { uncapLabel } from "@gbf/calculator/deck/equipmentUncap.js";

export function UncapStars({ level, maximum }: { level?: number; maximum?: number }) {
  if (level == null) return <span className="uncap-stars" title="上限解放未設定">☆ —</span>;
  const limit = maximum != null && maximum >= level ? maximum : undefined;
  const label = uncapLabel(level) + (limit == null ? "" : "（最大" + uncapLabel(limit) + "）");
  const count = limit ?? level;
  // Only draw empty stars when the catalog supplies a limit.
  if (!Number.isInteger(count) || count > 6 || !Number.isInteger(level) || level < 0) return <span>{uncapLabel(level)}</span>;
  return (
    <span className="uncap-stars" role="img" aria-label={label} title={label}>
      {count === 0 ? "0凸" : "★".repeat(level)}<span>{"☆".repeat(count - level)}</span>
    </span>
  );
}

export function CardStats({ hp = "—", attack = "—" }: { hp?: string; attack?: string }) {
  return (
    <span className="card-stats">
      <span className="card-hp" role="img" aria-label={"表示HP " + hp} title="表示HP">
        <Sparkle size={18} aria-hidden="true" />{hp}
      </span>
      <span className="card-attack" role="img" aria-label={"表示攻撃力 " + attack} title="表示攻撃力">
        <Sword size={18} aria-hidden="true" />{attack}
      </span>
    </span>
  );
}
