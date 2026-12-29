import * as React from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@gbf/ui/components/ui/button";

export function CharacterSection({ title, icon, extra, onReset, className, children }: {
  title: string; onReset: () => void; icon: React.ReactNode; extra?: React.ReactNode; className: string; children: React.ReactNode;
}) {
  return <section className={"character-section " + className} aria-label={title}>
    <div className="limit-bonus-heading">
      <span className="limit-bonus-heading-icon" aria-hidden="true">{icon}</span>
      <h3 className="limit-bonus-heading-title">{title}</h3>
      {extra}
      <Button type="button" size="xs" variant="outline" className="character-reset"
        title={title + "をリセット"} aria-label={title + "をリセット"} onClick={onReset}>
        <RotateCcw aria-hidden="true" /><span>リセット</span>
      </Button>
    </div>
    {children}
  </section>;
}
