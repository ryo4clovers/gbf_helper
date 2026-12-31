import { BadgeInfo, ChevronDown, Repeat2, Shield } from "lucide-react";
import { useState } from "react";

export type StatusEffectInfo = { status?: string | number; label: string };

/** Use the exact observed status, including variants. Different effects can share an icon. */
function StatusEffect({ status, label, expanded }: StatusEffectInfo & { expanded: boolean }) {
  const id = String(status ?? "");
  const Fallback = id === "1314" ? Shield : id === "6107" ? Repeat2 : BadgeInfo;
  const icon = /^\d+(?:_\d+)*$/.test(id) ? "/images/bufficon/status_" + id : undefined;
  return (
    <span className="effect-chip" title={expanded ? undefined : label}>
      {icon && <img key={icon} src={icon + ".png"} alt="" width="24" height="24" onError={event => {
        const image = event.currentTarget;
        if (image.src.endsWith("_low.png")) image.hidden = true;
        else image.src = icon + "_low.png";
      }} />}
      <Fallback className="effect-fallback" size={22} aria-hidden />
      <span className="effect-description" hidden={!expanded}>{label}</span>
    </span>
  );
}

export function StatusEffects({ name, effects }: { name: string; effects: StatusEffectInfo[] }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <button type="button" className="effect-toggle" aria-expanded={expanded}
      aria-label={name + "（" + effects.length + "件）" + (expanded ? " " + effects.map(e => e.label).join("、") : "")}
      onClick={() => setExpanded(open => !open)}>
      <span className="effect-list">
        {effects.map((effect, i) => <StatusEffect key={i} {...effect} expanded={expanded} />)}
      </span>
      <ChevronDown className="effect-chevron" size={15} aria-hidden />
    </button>
  );
}
