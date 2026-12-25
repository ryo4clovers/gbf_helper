import { Droplet, Flame, Moon, Mountain, Sun, Wind, type LucideIcon } from "lucide-react";

export const elementIcons: Readonly<Partial<Record<string, LucideIcon>>> = {
  火: Flame,
  水: Droplet,
  土: Mountain,
  風: Wind,
  光: Sun,
  闇: Moon,
};
