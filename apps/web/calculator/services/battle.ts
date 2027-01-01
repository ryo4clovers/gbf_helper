import type { Payload } from "@gbf/ui/payload";
import { updateScreen } from "../screen";
import { currentTargetRequest } from "../damageView.js";
import { BATTLE_SETUP_STORAGE_KEY, battleEnemyMaxHp, battleSetupStatIssues } from "@gbf/battle/battleState.js";
import { applyCharacterStats } from "../state/equipment.js";
import { classFiveCompanion } from "@gbf/calculator/protagonist/weaponAbilityActions.js";
import { panaceaPair } from "@gbf/calculator/protagonist/panacea.js";
import { catalogCharacter, catalogFallbackWeapon, catalogWeapon } from "../state/catalogs.js";
import { buildRequest } from "../state/request.js";
import { persistRequest } from "./persistence.js";
import { postJson } from "./http.js";

export async function openBattle() {
  updateScreen({ openingBattle: true });
  try {
    let configuredRequest = buildRequest();
    const response = await postJson("/api/calculate", currentTargetRequest(configuredRequest));
    if (JSON.stringify(buildRequest()) !== JSON.stringify(configuredRequest))
      throw new Error("計算中に編成が変更されました。もう一度戦闘シミュレートを押してください");
    applyCharacterStats(response);
    configuredRequest = buildRequest();
    const statIssues = battleSetupStatIssues(configuredRequest.deckConfig);
    if (statIssues.length) {
      updateScreen({ message: statIssues.join("\n"), error: true });
      document.getElementById("deck-state")?.scrollIntoView({ block: "center" });
      return;
    }
    const request = currentTargetRequest(configuredRequest);
    const deck = request.deckConfig;
    const companion = deck.weapons.find((w: Payload) => w.position === "grid" && w.slot === 2);
    const second = companion && (companion.isJobFallback ? catalogFallbackWeapon : catalogWeapon)(companion.weaponId);
    const main = deck.weapons.find((w: Payload) => w.position === "main");
    const mainKind = main && (main.isJobFallback ? catalogFallbackWeapon : catalogWeapon)(main.weaponId)?.weaponKindCode;
    const panacea = deck.protagonist.jobId === "120401" && second?.elementCode === deck.protagonist.elementCode
      ? panaceaPair(mainKind, second?.weaponKindCode) : undefined;
    const hasCompanion = !!panacea || !!second && second.elementCode === deck.protagonist.elementCode &&
      (["140401","180401"].includes(deck.protagonist.jobId ?? "")
        ? classFiveCompanion(deck.protagonist.jobId, mainKind, second.weaponKindCode) : ["1", "10"].includes(second.weaponKindCode ?? ""));
    const autoCharacters = Object.fromEntries(deck.characters.flatMap(({ characterId }: Payload) => {
      const master = catalogCharacter(characterId);
      return master?.masterId ? [[characterId, { masterId: master.masterId, styleId: master.styleId }]] : [];
    }));
    persistRequest(configuredRequest);
    sessionStorage.setItem(
      BATTLE_SETUP_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 1,
        autoCharacters,
        harpMembers: response.harpMembers,
        swordOrKatanaMembers: response.swordOrKatanaMembers,
        doctorChargeModifiers: response.doctorChargeModifiers,
        hasCompanion,
        mainWeaponKind: mainKind,
        panacea,
        initialLancerLevel: deck.protagonist.jobId === "190501" && (deck.protagonist.jobLevel ?? 1) >= 20 ? Math.min(5, deck.weapons.filter((w: Payload) =>
          ["3", "4"].includes((w.isJobFallback ? catalogFallbackWeapon : catalogWeapon)(w.weaponId)?.weaponKindCode ?? "")).length) : 0,
        request: { ...request, attacker: undefined },
        protagonistMaxHp: response.battleHp.protagonist?.hp,
        initialHpResolved: true,
        initialShields: Object.fromEntries([
          [0, response.battleHp.protagonistStart?.shield],
          ...response.battleHp.characters.map((entry: Payload) => [entry.slot, entry.start?.shield]),
        ]),
        protagonistInitialHp: response.battleHp.protagonistStart?.hp,
        characterInitialHp: Object.fromEntries(
          response.battleHp.characters.map((entry: Payload) => [entry.slot, entry.start?.hp]),
        ),
        characterMaxHp: Object.fromEntries(
          response.battleHp.characters.map((entry: Payload) => [entry.slot, entry.result?.hp]),
        ),
        enemyMaxHp: battleEnemyMaxHp(request.enemy),
      }),
    );
    window.location.href = "/battle.html";
  } catch (error) {
    updateScreen({
      message: error instanceof Error ? error.message : "編成を計算できませんでした",
      error: true,
    });
  } finally {
    updateScreen({ openingBattle: false });
  }
}
