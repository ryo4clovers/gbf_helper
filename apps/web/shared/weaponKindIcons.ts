import { createLucideIcon, type LucideIcon } from "lucide-react";

// Match the catalog's weaponKindCode. Each icon uses Lucide's 24-unit grid.
export const weaponKindIcons: Readonly<Partial<Record<string, LucideIcon>>> = {
  // 剣
  "1": createLucideIcon("BroadSword", [
    ["path", { key: "blade", d: "M3 3 9 2Q9 6 17 13L13 17Q6 9 2 9Z" }],
    ["path", { key: "hilt", d: "m11 19 8-8m-4 4 7 7" }],
  ]),
  // 短剣
  "2": createLucideIcon("Dagger", [
    ["path", { key: "blade", d: "m2 2 10 5 2 4-3 3-4-2Z" }],
    ["path", { key: "hilt", d: "m8 17 9-9m-4.5 4.5 8 8M19 22l3-3" }],
  ]),
  // 槍
  "3": createLucideIcon("Trident", [
    ["path", { key: "shaft", d: "M22 22 4 4m0 3V4h3" }],
    ["path", { key: "fork", d: "m2 11 3 3q3 3 7-2 5-4 2-7l-3-3" }],
  ]),
  // 斧
  "4": createLucideIcon("BattleAxe", [
    ["path", { key: "handle", d: "M7 4l2 2m3 3 10 10" }],
    ["path", { key: "head", d: "M2 10l2-3q3 1 5-1l4-4 3 3-4 4q-2 2 1 6l-2 3Q5 15 2 10Z" }],
  ]),
  // 杖
  "5": createLucideIcon("MagicStaff", [
    ["path", { key: "crook", d: "M5 8C2 10 1 5 4 4l6-2v7" }],
    ["path", { key: "staff", d: "M10 9 22 21M11 13l3-3" }],
  ]),
  // 銃
  "6": createLucideIcon("Pistol", [
    ["path", { key: "frame", d: "M7 2l14 14-4 4-2-2-8 4-3-3 8-4-9-9Z" }],
    ["path", { key: "detail", d: "M8 11q-3 4 1 5M16 12l-1 3M9 4l1-1" }],
  ]),
  // 格闘
  "7": createLucideIcon("RaisedFist", [
    ["path", { key: "outline", transform: "rotate(-45 12 12)", d: "M5 10V6a2 2 0 0 1 4 0V4a2 2 0 0 1 4 0v1a2 2 0 0 1 4 0v2a2 2 0 0 1 4 0v7l-3 5v2H7v-2l-4-5v-2q0-2 2-2h7q0 4-5 4" }],
    ["path", { key: "fingers", transform: "rotate(-45 12 12)", d: "M9 6v4m4-5v5m4-3v4" }],
  ]),
  // 弓
  "8": createLucideIcon("DrawnBow", [
    ["path", { key: "bow", d: "M4 22Q5 7 22 4L19 19Z" }],
    ["path", { key: "arrow", d: "M22 22 2 2m0 6V2h6" }],
  ]),
  // 楽器
  "9": createLucideIcon("Lyre", [
    ["path", { key: "frame", transform: "rotate(-45 12 12)", d: "M6 3C-3 17 7 18 12 18S27 17 18 3M4 6h16M7 21h10" }],
    ["path", { key: "strings", transform: "rotate(-45 12 12)", d: "M8 6v11m4-11v12m4-12v11" }],
  ]),
  // 刀
  "10": createLucideIcon("Katana", [
    ["path", { key: "blade", d: "M18 15Q9 8 3 2q0 5 12 16M13 20l7-7m-3.5 3.5L22 22" }],
    ["path", { key: "scabbard", d: "M12 8 20 2l2 2-7 7M7 13l-5 7 2 2 6-6" }],
  ]),
};
