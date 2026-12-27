// IDs from free-slot-candidates.json and the existing job catalog's fixed-slot keys.
// A single use can qualify for multiple triggers (e.g. damage and dispel).
export interface WeaponAbilityAction {
  cooldown: number;
  damage?: boolean;
  healing?: boolean;
  dispel?: boolean;
  fixedJob?: string;
  mainWeapon?: string;
  minimumLevel?: number;
}

export const weaponAbilityActions: Readonly<Partial<Record<string, WeaponAbilityAction>>> = {
  "1000": { cooldown: 5, damage: true },
  "200491": { cooldown: 6, damage: true },
  "3050": { cooldown: 5, healing: true },
  "3021": { cooldown: 4, healing: true },
  "3040": { cooldown: 5, dispel: true },
  "203621": { cooldown: 6, damage: true, dispel: true },
  "203631": { cooldown: 9 },
  "203651": { cooldown: 6 },
  "class4-monk:fixed:1": { fixedJob: "430301", mainWeapon: "1040417400", cooldown: 5 },
  "class4-chrysaor:fixed:1": { fixedJob: "300301", mainWeapon: "1040018100", cooldown: 4 },
  "class5-manadiver:fixed:1": { fixedJob: "130401", cooldown: 6, damage: true },
  // knowledge/jobs/<tier>/<slug>.md, アビリティ1. These buttons simulate the weapon trigger only.
  "ex1-assassin:fixed:1": { fixedJob: "260201", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 1 },
  "class2-arcana-swordsman:fixed:1": { fixedJob: "150101", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 5 },
  "ex1-alchemist:fixed:1": { fixedJob: "200201", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 7 },
  "class1-wizard:fixed:1": { fixedJob: "130001", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 5 },
  "class4-warlock:fixed:1": { fixedJob: "130301", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 5 },
  "class4-elysian:fixed:1": { fixedJob: "180301", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 6 },
  "class1-enhancer:fixed:1": { fixedJob: "150001", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 5 },
  "class4-chaos-ruder:fixed:1": { fixedJob: "150301", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 5 },
  "class5-king:fixed:1": { fixedJob: "140401", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 5 },
  "class1-thief:fixed:1": { fixedJob: "140001", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 5 },
  "class3-superstar:fixed:1": { fixedJob: "180201", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 7 },
  "class2-sorcerer:fixed:1": { fixedJob: "130101", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 5 },
  "class3-dark-fencer:fixed:1": { fixedJob: "150201", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 5 },
  "ex1-dancer:fixed:1": { fixedJob: "280201", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 5 },
  "ex2-tormentor:fixed:1": { fixedJob: "260301", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 1 },
  "ex2-doctor:fixed:1": { fixedJob: "200301", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 6 },
  "class1-harpist:fixed:1": { fixedJob: "180001", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 7 },
  "class3-hermit:fixed:1": { fixedJob: "130201", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 5 },
  "class3-hawkeye:fixed:1": { fixedJob: "140201", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 5 },
  "ex2-masquerade:fixed:1": { fixedJob: "280301", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 7 },
  "class2-minstrel:fixed:1": { fixedJob: "180101", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 7 },
  "class2-raider:fixed:1": { fixedJob: "140101", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 5 },
  "class5-onmyoji:fixed:1": { fixedJob: "150401", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 10 },
  "class4-vigilante:fixed:1": { fixedJob: "140301", mainWeapon: "1040115700", minimumLevel: 220, cooldown: 5 },
  "200551": { cooldown: 8 },
  "201861": { cooldown: 6 },
  "class4-robin-hood:fixed:1": { fixedJob: "440301", mainWeapon: "1040703800", minimumLevel: 100, cooldown: 5, damage: true },
};

export function equippedWeaponAction(id: string, protagonist: { jobId?: string; abilityIds?: (string | null)[] },
  main?: { weaponId: string; level?: number }) {
  const action = Object.hasOwn(weaponAbilityActions, id) ? weaponAbilityActions[id] : undefined;
  if (id === "200551" && (protagonist.jobId !== "300301" || main?.weaponId !== "1040018100")) return;
  if (!action || (id === "203651" && protagonist.jobId !== "170401")) return;
  if (action.fixedJob) {
    if (protagonist.jobId !== action.fixedJob || (action.mainWeapon && main?.weaponId !== action.mainWeapon) ||
      (main?.level ?? 1) < (action.minimumLevel ?? 1)) return;
  } else if (!protagonist.abilityIds?.includes(id)) return;
  return action;
}
