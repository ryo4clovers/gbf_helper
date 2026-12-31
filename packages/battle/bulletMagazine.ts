// Standard six-round magazine for testing until weapon-specific bullet slots are modeled.
// https://gbf.wiki/Soldier#Gameplay_Notes
type Magazine = { left: number; beltUntil?: number };

export function fireRounds(ammo: Magazine, requested: number, turn: number) {
  const used = Math.min(ammo.left, requested);
  ammo.left -= used;
  if (used > 0 && !ammo.left && (ammo.beltUntil ?? 0) > turn) ammo.left = 6;
  return used;
}

// Early Shot rolls the normal attack count. Forced volleys spend their exact
// share of the magazine. An empty magazine always uses the normal reload path.
export function shotGroups(id: string, remaining: number): number[] | undefined {
  if (id === "200581") return remaining > 3 ? [Math.floor(remaining / 2), Math.ceil(remaining / 2)] : [remaining];
  if (id === "ex1-gunslinger:fixed:1") return [];
  if (id === "ex2-soldier:fixed:1") return [Math.min(3, remaining)];
  return undefined;
}
