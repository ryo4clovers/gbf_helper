import type { DragEvent } from "react";
import { rebaseProtagonistForSummonChange } from "@gbf/calculator/protagonist/summonStatContribution.js";
import { currentFormation, readDeckConfig, writeDeckConfig } from "./formation";
import { normalizeFormation } from "./state/equipment";

type Slot = { kind: "character" | "weapon" | "summon"; slot: number; position: string };
let source: Slot | null = null;

function move(from: Slot, to: Slot) {
  const deck = readDeckConfig();
  const items = from.kind === "character" ? deck.characters : from.kind === "weapon" ? deck.weapons : deck.summons;
  const find = (key: Slot) => items.find(item => item.slot === key.slot && item.position === key.position);
  const a = find(from);
  const b = find(to);
  if (!a || a === b || (from.kind === "summon" && from.position === "main" && !b)) return;
  const previous = deck.summons.map(item => ({ ...item }));
  Object.assign(a, { slot: to.slot, position: to.position });
  if (b && "isJobFallback" in b && b.isJobFallback) {
    deck.weapons = deck.weapons.filter(item => item !== b);
  } else if (b) {
    Object.assign(b, { slot: from.slot, position: from.position });
  }
  if (from.kind === "summon") rebaseProtagonistForSummonChange(deck, previous);
  writeDeckConfig(deck);
  if (from.kind === "weapon") normalizeFormation();
  currentFormation().actions!.calculate();
}

export function slotDrag(target: Slot, occupied: boolean) {
  const accepts = () => source?.kind === target.kind &&
    !(source.kind === "summon" && source.position === "main" && !occupied);
  return {
    draggable: occupied,
    onDragStart(event: DragEvent) {
      if (!occupied) return event.preventDefault();
      source = target;
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", String(target.slot));
    },
    onDragOver(event: DragEvent) {
      if (!accepts()) return;
      event.preventDefault();
      event.currentTarget.classList.add("drop-target");
    },
    onDragLeave(event: DragEvent) {
      event.currentTarget.classList.remove("drop-target");
    },
    onDragEnd() {
      source = null;
      document.querySelectorAll(".drop-target").forEach(node => node.classList.remove("drop-target"));
    },
    onDrop(event: DragEvent) {
      event.currentTarget.classList.remove("drop-target");
      if (!source || !accepts()) return;
      event.preventDefault();
      const from = source;
      source = null;
      move(from, target);
    },
  };
}
