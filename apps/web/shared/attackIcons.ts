import { createLucideIcon, type IconNode } from "lucide-react";

// Separate the guards enough to keep three blades legible on a 24px grid.
function swordRow(centers: number[], angle = 0): IconNode {
  return centers.map((x) => [
    "path",
    {
      key: String(x),
      transform: `rotate(${angle} 12 12) translate(${x} 0)`,
      d: "M0 2 1.7 6v8L0 17l-1.7-3V6Z M-2.4 17h4.8 M0 17v5",
    },
  ]);
}

export const ParallelSwords = createLucideIcon("ParallelSwords", swordRow([7.5, 16.5], -45));
export const DoubleStrike = createLucideIcon("DoubleStrike", swordRow([7.5, 16.5]));
export const TripleStrike = createLucideIcon("TripleStrike", swordRow([4, 12, 20]));
