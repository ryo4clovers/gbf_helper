import type { BattleState } from "./battleState.js";

export const swapAbilities = ["6200", "6205", "203111", "202751"] as const;
export function hasRevive(hero: {jobId?: string; abilityIds?: readonly (string | null)[]}) {
  return hero.jobId === "120201" || !!hero.abilityIds?.includes("3030");
}
export type Rotation = {
  fallen?: Member[];
  front: number[];
  away?: { id: string; hp: number; replacement: number; until?: number };
};
type Member = BattleState["party"][number];
export type Exchange = { id: string; slots: number[] };

export function activeParty(state: BattleState) {
  return state.rotation?.front.map(s => state.party.find(m => m.slot === s)!) ?? state.party;
}

function buff(state: BattleState, slot: number, frame: string, expiresOnTurn = Number.MAX_SAFE_INTEGER) {
  (state.actionState!.statBuffs ??= []).push({ slot, frame, status: "", amount: 1, expiresOnTurn });
}

function enter(state: BattleState, member: Member) {
  if (member.hasStats === false) throw Error("交代するサブのHP・ATKを編成画面で設定してください");
  if (member.af?.entry) member.entryUntil = state.turn + 2;
  state.party.push(member);
}

function leave(state: BattleState, member: Member) {
  state.party.splice(state.party.indexOf(member), 1);
  delete member.entryUntil;
  const action = state.actionState!;
  if (action.gale?.slot === member.slot) delete action.gale;
  if (["3040456000", "dark-ssr-ilsa-yukata"].includes(member.id)) delete action.ilsa;
}

// Keep actor slots stable through every move. Position in front determines attack order.
// Slot zero remains the MC record for the calculator, excluded from actions while away.
export function exchangeMembers(state: BattleState, { id, slots }: Exchange) {
  const rotation = state.rotation;
  const reserves = state.reserves;
  if (!rotation || rotation.away || !reserves || !state.party[0].hp) throw Error("現在は交代できません");
  const [a,b] = slots;
  const front = rotation.front;
  const i = front.indexOf(a), j = front.indexOf(b);
  const x = reserves.findIndex(m => m.slot === a), y = reserves.findIndex(m => m.slot === b);
  const first = [...state.party,...reserves].find(m => m.slot === a);
  const second = [...state.party,...reserves].find(m => m.slot === b);
  if (!first?.hp || !second?.hp || a === b || (id !== "6205" && (a !== 0 || y < 0)))
    throw Error("交代できる生存メンバーを選択してください");
  if (i >= 0 && j >= 0) [front[i],front[j]] = [b,a];
  else if (x >= 0 && y >= 0) throw Error("サブ同士は交代できません");
  else {
    const [outgoing, incoming, position, sub] = i >= 0 ? [first,second,i,y] as const : [second,first,j,x] as const;
    if (position < 0 || sub < 0) throw Error("交代位置が不正です");
    enter(state, incoming);
    front[position] = incoming.slot;
    if (state.selectedPartyId === outgoing.id) state.selectedPartyId = incoming.id;
    if (id !== "202751") {
      // Moving to the back clears status effects but retains charge and cooldowns.
      const action = state.actionState!;
      action.statBuffs = action.statBuffs?.filter((b: Member) => b.slot !== outgoing.slot);
      for (const map of [action.allyBuffs, action.healingEchoes, action.assassin?.counterUntil])
        if (map) delete map[outgoing.slot];
      outgoing.buffs = [];
      outgoing.debuffs = [];
      delete outgoing.shield;
      delete outgoing.veil;
    }
    if (outgoing.slot) {
      leave(state, outgoing);
      reserves[sub] = outgoing;
      // Tactical Relocation preserves original formation priority, even for the second reserve.
      if (id === "6205") reserves.sort((a, b) => a.slot - b.slot);
    } else {
      reserves.splice(sub, 1);
      rotation.away = { id, hp: outgoing.hp, replacement: incoming.slot,
        ...(id === "203111" ? { until: state.turn + 5 } : {}) };
      outgoing.hp = 0;
      const action = state.actionState!;
      if (id === "202751") {
        action.statBuffs = action.statBuffs?.filter((b: Member) => b.slot !== 0);
        if (action.allyBuffs) delete action.allyBuffs[0];
        outgoing.charge = 0;
        outgoing.debuffs = [];
        buff(state,incoming.slot,"successor");
      } else {
        // A regular move is not a new knockout for Ilsa or death-triggered weapons.
        action.defeatedPositions = [...new Set([...(action.defeatedPositions ?? []),0])];
        if (id === "203111") for (const slot of front) {
          if (state.party.find(m => m.slot === slot)?.hp)
            buff(state,slot,slot === incoming.slot ? "backingLead" : "backing",state.turn + 5);
        }
      }
    }
  }
  return first.name + "と" + second.name + "の位置を交代";
}

// Keep the original slot and charge. A KO is neither a living reserve nor a new actor.
function retire(state: BattleState, member: Member) {
  leave(state, member);
  if (!member.hp && state.rotation!.fallen) state.rotation!.fallen.push(member);
}

export function reviveAlly(state: BattleState, slot: number, percent: number) {
  const fallen = state.rotation?.fallen;
  const ally = state.party.find(m => m.slot === slot) ?? fallen?.find(m => m.slot === slot);
  if (!slot || !ally || ally.hp > 0 || ally.quirk?.noRevive) throw Error("復活対象が不正です");
  ally.hp = Math.min(ally.maxHp, Math.max(1, Math.ceil(ally.maxHp * percent / 100)));
  if (fallen?.includes(ally)) {
    fallen.splice(fallen.indexOf(ally), 1);
    state.reserves!.push(ally);
  }
  return ally;
}

export function rotateAfterTurn(state: BattleState, log: (message: string) => void) {
  const rotation = state.rotation!;
  const reserves = state.reserves!;
  const action = state.actionState!;
  const front = rotation.front;
  for (const slot of [...front]) {
    const member = state.party.find(m => m.slot === slot)!;
    const away = rotation.away;
    const due = away?.until !== undefined && state.turn >= away.until && slot === away.replacement;
    if (member.hp && !due) continue;
    if (away && (away.id === "6205" || away.id === "6200" || due || slot === away.replacement || !reserves.length)) {
      retire(state, member);
      if (member.hp) reserves.unshift(member);
      const hero = state.party[0];
      hero.hp = away.hp;
      front[front.indexOf(slot)] = 0;
      action.statBuffs = action.statBuffs?.filter((b:Member) => !["successor","backing","backingLead"].includes(b.frame));
      if (away.id === "202751") buff(state, 0, "trueHeir");
      delete rotation.away;
      if (state.selectedPartyId === member.id) state.selectedPartyId = hero.id;
      log(hero.name + "が前衛に復帰" + (away.id === "202751" ? "・真の継承者" : ""));
    } else if (slot && reserves.length) {
      const replacement = reserves.shift()!;
      retire(state, member);
      enter(state, replacement);
      front[front.indexOf(slot)] = replacement.slot;
      if (state.selectedPartyId === member.id) state.selectedPartyId = replacement.id;
      log(replacement.name + "がサブから登場");
    }
  }
  action.defeatedPositions = state.party.filter(m => !m.hp).map(m => m.slot);
}
