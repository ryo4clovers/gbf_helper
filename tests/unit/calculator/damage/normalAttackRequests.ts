export function request() {
  return {
    schemaVersion: 1,
    deckConfig: {
      schemaVersion: 1,
      format: "gbf-helper-calculator-deck",
      protagonist: { elementCode: "1", attackOverride: 19484, hpOverride: 3851 },
      weapons: [
        {
          slot: 1,
          position: "main",
          weaponId: "1040201400",
          skillLevel: 15,
          attackOverride: 2170,
          hpOverride: 241,
        },
        {
          slot: 2,
          position: "grid",
          weaponId: "1040218900",
          skillLevel: 15,
          attackOverride: 3609,
          hpOverride: 430,
        },
      ],
      summons: [],
      characters: [],
    },
    enemy: { elementCode: "1", defense: 10 },
    modifiers: {
      allElementAttackPercent: 3,
      elementAttackPercent: 10,
      shipAttackPercent: 10,
      furnaceAttackPercent: 10,
      jobNormalAttackDamagePercent: 3,
      damageDealtPercent: 3.6,
    },
  };
}

export function agniRequest() {
  return {
    schemaVersion: 1,
    deckConfig: {
      schemaVersion: 1,
      format: "gbf-helper-calculator-deck",
      protagonist: {
        elementCode: "1",
        jobId: "110001",
        jobNameHint: "ナイト",
        jobLevel: 20,
        masterLevel: 1,
        perfectionProofLevel: 0,
        jobCompletionDoubleAttackRate: 7,
        jobCompletionTripleAttackRate: 5,
        attackOverride: 22801,
        hpOverride: 4877,
      },
      weapons: [
        {
          slot: 1,
          position: "main",
          weaponId: "1040201400",
          level: 150,
          skillLevel: 15,
          plusMark: 0,
          attackOverride: 2170,
          hpOverride: 241,
        },
        {
          slot: 2,
          position: "grid",
          weaponId: "1040218900",
          level: 150,
          skillLevel: 15,
          plusMark: 0,
          attackOverride: 3114,
          hpOverride: 331,
        },
      ],
      summons: [
        {
          slot: 1,
          position: "main",
          summonId: "2040094000",
          level: 250,
          uncapLevel: 6,
          plusMark: 0,
          attackOverride: 4157,
          hpOverride: 1414,
        },
      ],
      characters: [],
    },
    enemy: { elementCode: "1", defense: 10 },
    modifiers: {
      allElementAttackPercent: 3,
      elementAttackPercent: 10,
      shipAttackPercent: 10,
      furnaceAttackPercent: 10,
      jobNormalAttackDamagePercent: 3,
      damageDealtPercent: 3.6,
      targetElementDamagePercent: 0,
    },
  };
}

export function derivedFrogaRequest(enemyElementCode: "1" | "4", targetElementDamagePercent: number) {
  return {
    schemaVersion: 1 as const,
    protagonistCurrentHpPercent: 100,
    supportSummon: { summonId: "2040094000", nameHint: "アグニス" },
    deckConfig: {
      schemaVersion: 1 as const,
      format: "gbf-helper-calculator-deck" as const,
      protagonist: {
        rank: 425,
        elementCode: "1",
        jobId: "110001",
        jobLevel: 20,
        masterLevel: 0,
        perfectionProofLevel: 0,
        jobCompletionDoubleAttackRate: 7,
        jobCompletionTripleAttackRate: 5,
        masterBonusAttackPercent: 24,
        masterBonusHpPercent: 20,
        mainWeaponCompletionAttackContribution: 4,
        attackOverride: 10885,
        hpOverride: 2885,
      },
      weapons: [
        {
          slot: 1,
          position: "main" as const,
          weaponId: "1010000400",
          isJobFallback: true,
          level: 1,
          attackOverride: 70,
          hpOverride: 6,
        },
        {
          slot: 2,
          position: "grid" as const,
          weaponId: "1040024600",
          level: 150,
          skillLevel: 15,
        },
      ],
      summons: [
        {
          slot: 1,
          position: "main" as const,
          summonId: "2040094000",
          level: 250,
          uncapLevel: 6,
        },
      ],
      characters: [],
    },
    enemy: { elementCode: enemyElementCode, defense: 10 },
    modifiers: {
      allElementAttackPercent: 3,
      elementAttackPercent: 10,
      shipAttackPercent: 10,
      furnaceAttackPercent: 10,
      jobNormalAttackDamagePercent: 3,
      damageDealtPercent: 3.6,
      targetElementDamagePercent,
    },
  };
}

export function fireAttackLimitBonusRequest(level: number, level2 = 0, level3 = 0) {
  return {
    schemaVersion: 1 as const,
    deckConfig: {
      schemaVersion: 1 as const,
      format: "gbf-helper-calculator-deck" as const,
      protagonist: {
        rank: 425, elementCode: "1", jobId: "110001", jobLevel: 20,
        masterLevel: 0, perfectionProofLevel: 0,
        masterBonusAttackPercent: 24, masterBonusHpPercent: 20,
        mainWeaponCompletionAttackContribution: 4,
        fireAttackLimitBonusLevel: level,
        fireAttackLimitBonus2Level: level2,
        fireAttackLimitBonus3Level: level3,
      },
      weapons: [{
        slot: 1, position: "main" as const, weaponId: "1010000400",
        isJobFallback: true, level: 1, attackOverride: 70, hpOverride: 6,
      }],
      summons: [{
        slot: 1, position: "main" as const, summonId: "2040094000", level: 250, uncapLevel: 6,
      }],
      characters: [],
    },
    enemy: { elementCode: "1", defense: 10 },
    modifiers: {
      allElementAttackPercent: 3, elementAttackPercent: 10,
      shipAttackPercent: 10, furnaceAttackPercent: 10,
      jobNormalAttackDamagePercent: 3, damageDealtPercent: 3.6,
      targetElementDamagePercent: 0,
    },
  };
}

export function derivedNilakanthaRequest(
  includeFroga: boolean,
  enemyElementCode: "1" | "4",
  protagonistCurrentHpPercent = 100,
  skillLevel = 15,
) {
  const request = derivedFrogaRequest(enemyElementCode, enemyElementCode === "4" ? 5 : 0);
  request.protagonistCurrentHpPercent = protagonistCurrentHpPercent;
  request.deckConfig.protagonist.attackOverride = includeFroga
    ? 22709
    : skillLevel === 1 ? 15380 : 18178;
  request.deckConfig.protagonist.hpOverride = includeFroga
    ? 4746
    : skillLevel === 1 ? 4111 : 4374;
  request.deckConfig.weapons = [
    request.deckConfig.weapons[0],
    {
      slot: 2,
      position: "grid" as const,
      weaponId: "1040417900",
      level: skillLevel === 1 ? 1 : 150,
      skillLevel,
      ...(skillLevel === 1 ? { attackOverride: 333, hpOverride: 41 } : {}),
    },
    ...(includeFroga ? [{
      slot: 3,
      position: "grid" as const,
      weaponId: "1040024600",
      level: 150,
      skillLevel: 15,
    }] : []),
  ];
  return request;
}
