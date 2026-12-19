import * as React from "react";
import { useFormation } from "./formation";
import { JobDialog } from "./Jobs";
import { AbilityDialog } from "./Abilities";
import { CharacterDialog } from "./Characters";
import { EquipmentDialog } from "./Equipment";
import { Catalog } from "./Catalog";
export function EditorDialogs() {
  const { dialog } = useFormation();
  const kind = (dialog as { kind: string } | null)?.kind;
  return (
    <>
      {(["job", "weapon", "summon", "character"] as const).map((kind) => (
        <Catalog key={kind} kind={kind} />
      ))}
      {kind === "equipment" && <EquipmentDialog />}
      {kind === "character-settings" && <CharacterDialog />}
      {kind === "ability" && <AbilityDialog />}
      {kind === "job-settings" && <JobDialog />}
    </>
  );
}
