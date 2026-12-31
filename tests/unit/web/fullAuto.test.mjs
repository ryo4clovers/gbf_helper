import assert from "node:assert/strict";
import { test } from "node:test";
import { autoAction, fullAutoOrder, memberAutoSlots } from "../../../apps/web/battle/fullAuto.js";
import { characterAutoSlots } from "../../../apps/web/shared/fullAuto.js";

const member = (id, slot) => ({ id, slot, hp: 100, charge: 0 });
const formation = (party, overrides = {}) => ({
  deck: {
    weapons: [], protagonist: {},
    characters: party.map(({ slot }) => ({ slot, level: 80 })),
  },
  protagonistAbilities: [], fighterEnabled: false, formationFighterLoadout: [], ...overrides,
});
const battle = party => ({ party, enemy: { hp: 100 }, turn: 1, actionState: {} });

test("full auto checks live links, resources, seals and front-line replacements in category order", () => {
  const party = [member("wind-ssr-grimnir-valentine", 1), member("dark-ssr-ilsa-yukata", 2)];
  const context = formation(party);
  const state = battle(party);
  const order = fullAutoOrder(party, context);
  assert.deepEqual(order.map(s => s.key), ["3040456000/1", "3040456000/3", "3040261000/2", "3040261000/1", "3040456000/2"]);
  const [war, , tempest, flash, sin] = order;
  const use = slot => autoAction(state, context, slot);
  assert.equal(use(war).ability, 1);
  assert.equal(use(tempest), undefined);
  assert.equal(use(flash).abilityId, "220161");
  state.actionState.gale = { level: 7 };
  assert.equal(use(tempest).abilityId, "220181");
  state.actionState.windReady = { grimnir: 2 };
  assert.equal(use(flash), undefined);
  state.actionState.ilsa = { readyOnTurn: [3, 2, 3] };
  assert.equal(use(sin), undefined);
  state.turn++;
  assert.equal(use(sin).ability, 2);
  party[1].af = { quirk: "fang" };
  assert.equal(use(sin), undefined);
  party[1] = member("3040288000", 2);
  assert.equal(use(sin), undefined);
  party[0].hp = 0;
  assert.equal(use(flash), undefined);
});

test("catalog style keys stay separate, and unknown or settings-only slots are never cast", () => {
  const party = [member("water-ssr-yngwie-shift", 1), member("unknown", 2), member("wind-ssr-lena-wind", 3)];
  const context = formation(party, { autoCharacters: { [party[0].id]: { masterId: "3040088000", styleId: 2 } } });
  const slots = memberAutoSlots(party[0], context);
  assert.equal(slots[0].key, "3040088000:2/1");
  assert.notEqual(slots[0].key, characterAutoSlots("3040088000")[0].key);
  assert.equal(slots[0].configurable, true);
  assert.equal(slots[0].supported, false);
  assert.deepEqual(fullAutoOrder(party, context), []);
});

test("full auto skips Chrysaor companion skills on missing gear and rechecks charge", () => {
  const party = [member("protagonist", 0)];
  const state = battle(party);
  const context = formation(party, {
    hasCompanion: false,
    deck: { protagonist: { jobId: "300301", abilityIds: ["200551"] },
      weapons: [{ position: "main", weaponId: "1040018100" }] },
    protagonistAbilities: [{ id: "class4-chrysaor:fixed:1" }, { id: "200551" }],
  });
  const [swap, diptych] = fullAutoOrder(party, context);
  const use = slot => autoAction(state, context, slot);
  state.turn = 3;
  party[0].charge = 20;
  assert.equal(use(swap), undefined);
  assert.equal(use(diptych), undefined);
  context.hasCompanion = true;
  assert.equal(use(swap).abilityId, "class4-chrysaor:fixed:1");
  assert.equal(use(diptych).abilityId, "200551");
  party[0].charge = 19;
  assert.equal(use(diptych), undefined);
});

test("Fighter Origin checks gauge after Weapon Burst and respects the ensuing skill lock", () => {
  const party = [member("protagonist", 0)];
  const context = formation(party, {
    fighterEnabled: true,
    formationFighterLoadout: ["beast-fang", "ulfhedinn"],
    protagonistAbilities: ["weapon-burst", "beast-fang", "ulfhedinn"].map(engineId => ({ engineId })),
  });
  const [burst, wool, fang] = fullAutoOrder(party, context);
  const state = battle(party);
  const use = slot => autoAction(state, context, slot);
  assert.equal(use(burst).ability, "weapon-burst");
  assert.equal(use(wool), undefined);
  party[0].charge = 100;
  assert.equal(use(wool).ability, "ulfhedinn");
  assert.equal(use(fang).ability, "beast-fang");
  state.actionState.fighterOrigin = { abilities: { readyOnTurn: [6, 1, 6], woolExpiresOnTurn: 5 } };
  assert.equal(use(fang), undefined);
});
