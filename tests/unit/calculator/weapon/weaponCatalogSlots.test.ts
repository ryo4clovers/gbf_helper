import { test } from "node:test";
import assert from "node:assert/strict";
import { loadIncrementalWeaponCatalog } from "../../../../packages/calculator/weapon/weaponCatalog.ts";

test("matches weapon slots and confirmed skill effects across elements", () => {
  const catalog = loadIncrementalWeaponCatalog();

  const scarletConvergence = catalog.skills.get("1913");
  assert.equal(scarletConvergence?.verificationStatus, "検証済み");
  assert.equal(scarletConvergence?.confirmedAt, "2026-09-21");
  assert.deepEqual(
    scarletConvergence?.effects.map((effect) => [
      effect.kind,
      effect.amountPercent,
      effect.activationCondition,
      effect.verificationStatus,
    ]),
    [
      ["ex-attack-up", 40, { kind: "minimum-same-weapon-kind-count", count: 4 }, "検証済み"],
      ["weapon-defense-up", 25, { kind: "minimum-same-weapon-kind-count", count: 4 }, "検証済み"],
      ["special-frame-damage-cap-up", 7, { kind: "minimum-same-weapon-kind-count", count: 4 }, "検証済み"],
    ],
  );
  assert.equal(scarletConvergence?.unsupportedEffects, undefined);
  const brahmanMusou = catalog.skills.get("928");
  assert.equal(brahmanMusou?.unsupportedEffects, undefined);
  assert.deepEqual(
    brahmanMusou?.effects
      .filter((effect) => effect.skillLevel === 15)
      .map((effect) => [effect.kind, effect.amountPercent, effect.boostGroup, effect.verificationStatus]),
    [
      ["magna-attack-up", 14.5, "magna", "検証済み"],
      ["double-attack-rate-up", 5, "magna", "検証済み"],
    ],
  );
  assert.deepEqual(
    catalog.skills.get("2198")?.effects
      .filter((effect) => effect.skillLevel === 25)
      .map((effect) => [effect.kind, effect.amountPercent, effect.boostGroup, effect.verificationStatus]),
    [
      ["magna-attack-up", 24, "magna", "検証済み"],
      ["magna-hp-up", 24, "magna", "検証済み"],
      ["damage-dealt-up", 2, "magna", "検証済み"],
    ],
  );
  assert.deepEqual(catalog.weapons.get("1040310700")?.selectionDefaults, {
    level: 250,
    hp: 318,
    attack: 4440,
    uncapLevel: 6,
    skillLevel: 25,
  });
  assert.deepEqual(catalog.weapons.get("1040611800")?.skillSlots, [
    { sourceKey: "skill1", skillId: "1089" },
    { sourceKey: "skill2", skillId: "1337" },
  ]);
  assert.equal(catalog.weapons.get("1040611800")?.name, "ニーベルン・グラス");
  assert.equal(catalog.weapons.get("1040320100")?.name, "アイナ・アラカイ");
  assert.equal(catalog.weapons.get("1040622200")?.name, "神狼暗牙");
  assert.equal(catalog.skills.get("1089")?.confirmedAt, "2026-09-13");
  assert.deepEqual(catalog.weapons.get("1040009400")?.skillSlots, [
    { sourceKey: "skill1", skillId: "89" },
    { sourceKey: "skill2", skillId: "385" },
  ]);
  assert.deepEqual(catalog.weapons.get("1040426100")?.skillSlots, [
    { sourceKey: "skill1", skillId: "514" },
    { sourceKey: "skill2", skillId: "1499" },
  ]);
  assert.equal(catalog.weapons.get("1040112200")?.name, "タミン・サリ");
  assert.equal(catalog.weapons.get("1040426100")?.name, "サンセットライドリークス");
  assert.equal(catalog.weapons.get("1040622100")?.name, "第五辰行肌護油");
  assert.equal(catalog.skills.get("385")?.confirmedAt, "2026-09-13");
  assert.equal(catalog.skills.get("1499")?.confirmedAt, "2026-09-13");
  assert.deepEqual(catalog.weapons.get("1040022100")?.skillSlots, [
    { sourceKey: "skill1", skillId: "776" },
    { sourceKey: "skill2", skillId: "79" },
  ]);
  assert.deepEqual(catalog.weapons.get("1040221300")?.skillSlots, [
    { sourceKey: "skill1", skillId: "769" },
    { sourceKey: "skill2", skillId: "419" },
  ]);
  assert.equal(catalog.weapons.get("1040022100")?.name, "ライトニング・シュヴァルツ");
  assert.equal(catalog.weapons.get("1040221300")?.name, "マッシブ・メンター・ドリル");
  assert.equal(catalog.skills.get("213")?.confirmedAt, "2026-09-13");
  assert.deepEqual(catalog.weapons.get("1040201400")?.skillSlots, [
    { sourceKey: "skill1", skillId: "25" },
    { sourceKey: "skill2", skillId: "74" },
  ]);
  assert.deepEqual(catalog.weapons.get("1040218900")?.skillSlots, [
    { sourceKey: "skill1", skillId: "2025" },
    { sourceKey: "skill2", skillId: "845" },
    { sourceKey: "skill3", skillId: "2174" },
  ]);
  assert.deepEqual(catalog.weapons.get("1040007100")?.skillSlots, [
    { sourceKey: "skill1", skillId: "322" },
    { sourceKey: "skill2", skillId: "118" },
  ]);
  assert.deepEqual(catalog.weapons.get("1040915300")?.skillSlots, [
    { sourceKey: "skill1", skillId: "510" },
    { sourceKey: "skill2", skillId: "80" },
    { sourceKey: "skill3", skillId: "1" },
  ]);
  assert.deepEqual(catalog.weapons.get("1040206800")?.skillSlots, [
    { sourceKey: "skill1", skillId: "335" },
    { sourceKey: "skill2", skillId: "396" },
  ]);
  const sharedWeaponSkillSlots = new Map([
    ["1040023700", [["skill1", "1913"], ["skill2", "375"]]],
    ["1040024600", [["skill1", "19"], ["skill2", "1296"], ["skill3", "1506"]]],
    ["1040314900", [["skill1", "1664"], ["skill2", "764"]]],
    ["1040117800", [["skill1", "1789"], ["skill2", "1842"], ["skill3", "1781"]]],
    ["1040618200", [["skill1", "1790"], ["skill2", "1846"], ["skill3", "1782"]]],
    ["1040116800", [["skill1", "1791"], ["skill2", "1842"], ["skill3", "1783"]]],
    ["1040814500", [["skill1", "1792"], ["skill2", "1848"], ["skill3", "1784"]]],
    ["1040314300", [["skill1", "1793"], ["skill2", "1794"], ["skill3", "1785"]]],
    ["1040315900", [["skill1", "1788"], ["skill2", "1794"], ["skill3", "1780"]]],
    ["1040410100", [["skill1", "770"], ["skill2", "771"]]],
    ["1040418900", [["skill1", "1228"], ["skill2", "7"]]],
    ["1040612700", [["skill1", "provisional:inferno-celere"], ["skill2", "632"]]],
    ["1040805100", [["skill1", "494"], ["skill2", "25"]]],
    ["1040906700", [["skill1", "208"], ["skill2", "601"]]],
  ]);
  for (const [weaponId, expected] of sharedWeaponSkillSlots) {
    assert.deepEqual(
      catalog.weapons.get(weaponId)?.skillSlots.map(({ sourceKey, skillId }) => [sourceKey, skillId]),
      expected,
      `skill slots for weapon ${weaponId}`,
    );
  }
  assert.deepEqual(catalog.weapons.get("1040314900")?.selectionDefaults, {
    level: 150,
    uncapLevel: 4,
    attack: 3618,
    hp: 231,
  });
  assert.equal(catalog.skills.get("1664")?.unsupportedEffects, undefined);
  assert.equal(catalog.skills.get("1664")?.effects.find(e => e.skillLevel === 15)?.amountFlat, 105_000);
  assert.equal(catalog.weapons.get("1040315900")?.confirmedAt, "2026-09-21");
  assert.match(catalog.skills.get("1788")?.source ?? "", /CBは減衰後に1回/);
  assert.deepEqual(catalog.skills.get("1788")?.effects, [{
    kind: "supplemental-damage",
    elementCode: "1",
    amountFlat: 50_000,
    verificationStatus: "検証済み",
    source: "実機編成・バトル表示（2026-09-21）",
    confirmedAt: "2026-09-21",
  }]);
  const axeVoltage = catalog.skills.get("1794")?.effects;
  assert.equal(axeVoltage?.length, 1);
  assert.equal(axeVoltage?.[0].kind, "special-ex-attack-up");
  assert.equal(axeVoltage?.[0].elementCode, undefined, "the shared fire/dark skill is not fire-only");
  assert.equal(axeVoltage?.[0].amountPercent, 8);
  assert.deepEqual(axeVoltage?.[0].gridScaling, { kind: "same-weapon-kind-count" });
  assert.equal(axeVoltage?.[0].verificationStatus, "検証済み");
  assert.match(axeVoltage?.[0].source ?? "", /2026-10-02/);
  assert.equal(catalog.skills.get("1794")?.unsupportedEffects, undefined);
  assert.equal(catalog.skills.get("1780")?.effects[0]?.kind, "normal-frame-damage-cap-up");
  assert.equal(catalog.skills.get("1780")?.effects[0]?.amountPercent, 7);
  assert.equal(catalog.skills.get("601")?.effects[0]?.kind, "normal-frame-damage-cap-up");
  assert.equal(catalog.skills.get("601")?.effects[0]?.amountPercent, 10);
  const sharedWaterWeaponSkillSlots = new Map([
    ["1040004600", [["skill1", "627"], ["skill2", "633"]]],
    ["1040011200", [["skill1", "209"], ["skill2", "783"]]],
    ["1040201200", [["skill1", "32"], ["skill2", "2"]]],
    ["1040217800", [["skill1", "1651"], ["skill2", "119"], ["skill3", "14"]]],
    ["1040420100", [["skill1", "268"], ["skill2", "765"], ["skill3", "415"]]],
    ["1040518100", [["skill1", "1507"], ["skill2", "2466"], ["skill3", "2558"]]],
    ["1040606000", [["skill1", "336"], ["skill2", "81"]]],
    ["1040703800", [["skill1", "370"], ["skill2", "1009"], ["skill3", "846"]]],
    ["1040708700", [["skill1", "26"], ["skill2", "2"]]],
    ["1040918400", [["skill1", "2915"], ["skill2", "2481"], ["skill3", "2175"]]],
  ]);
  for (const [weaponId, expected] of sharedWaterWeaponSkillSlots) {
    assert.deepEqual(
      catalog.weapons.get(weaponId)?.skillSlots.map(({ sourceKey, skillId }) => [sourceKey, skillId]),
      expected,
      `skill slots for water weapon ${weaponId}`,
    );
  }
  const sharedEarthWeaponSkillSlots = new Map([
    ["1040020900", [["skill1", "1646"], ["skill2", "869"]]],
    ["1040028500", [["skill1", "2572"], ["skill2", "2578"], ["skill3", "2584"]]],
    ["1040110600", [["skill1", "1031"], ["skill2", "1037"]]],
    ["1040116400", [["skill1", "1947"], ["skill2", "376"]]],
    ["1040208100", [["skill1", "210"], ["skill2", "779"]]],
    ["1040305800", [["skill1", "27"], ["skill2", "120"]]],
    ["1040312900", [["skill1", "1201"], ["skill2", "766"]]],
    ["1040506100", [["skill1", "337"], ["skill2", "371"]]],
    ["1040615800", [["skill1", "324"], ["skill2", "1316"], ["skill3", "1658"]]],
    ["1040803600", [["skill1", "376"], ["skill2", "384"]]],
    ["1040910000", [["skill1", "628"], ["skill2", "916"]]],
  ]);
  for (const [weaponId, expected] of sharedEarthWeaponSkillSlots) {
    assert.deepEqual(
      catalog.weapons.get(weaponId)?.skillSlots.map(({ sourceKey, skillId }) => [sourceKey, skillId]),
      expected,
      `skill slots for earth weapon ${weaponId}`,
    );
  }
  const sharedLightWeaponSkillSlots = new Map([
    ["1040007200", [["skill1", "306"], ["skill2", "5"]]],
    ["1040017000", [["skill1", "2196"], ["skill2", "2210"], ["skill3", "1726"]]],
    ["1040025900", [["skill1", "2029"], ["skill2", "849"], ["skill3", "2286"]]],
    ["1040112500", [["skill1", "1426"], ["skill2", "1432"]]],
    ["1040115700", [["skill1", "3015"], ["skill2", "3017"], ["skill3", "1232"], ["skill4", "3019"]]],
    ["1040207000", [["skill1", "630"], ["skill2", "918"]]],
    ["1040207900", [["skill1", "212"], ["skill2", "610"]]],
    ["1040418600", [["skill1", "1668"], ["skill2", "326"]]],
    ["1040504900", [["skill1", "339"], ["skill2", "1007"], ["skill3", "1264"]]],
    ["1040513700", [["skill1", "1832"], ["skill2", "1961"], ["skill3", "378"]]],
    ["1040703500", [["skill1", "29"], ["skill2", "122"]]],
    ["1040813700", [["skill1", "1648"], ["skill2", "871"]]],
    ["1040906800", [["skill1", "621"], ["skill2", "611"]]],
  ]);
  for (const [weaponId, expected] of sharedLightWeaponSkillSlots) {
    assert.deepEqual(
      catalog.weapons.get(weaponId)?.skillSlots.map(({ sourceKey, skillId }) => [sourceKey, skillId]),
      expected,
      `skill slots for light weapon ${weaponId}`,
    );
  }
  const sharedWindWeaponSkillSlots = new Map([
    ["1040008900", [["skill1", "493"], ["skill2", "28"]]],
    ["1040022000", [["skill1", "1413"], ["skill2", "16"], ["skill3", "1659"]]],
    ["1040024200", [["skill1", "1954"], ["skill2", "377"]]],
    ["1040105400", [["skill1", "211"], ["skill2", "774"]]],
    ["1040108200", [["skill1", "211"], ["skill2", "377"]]],
    ["1040109000", [["skill1", "338"], ["skill2", "513"]]],
    ["1040117200", [["skill1", "2028"], ["skill2", "870"], ["skill3", "2034"]]],
    ["1040207600", [["skill1", "211"], ["skill2", "83"]]],
    ["1040212500", [["skill1", "2195"], ["skill2", "2209"], ["skill3", "2215"]]],
    ["1040217400", [["skill1", "1929"], ["skill2", "1930"], ["skill3", "1231"], ["skill4", "3005"]]],
    ["1040313100", [["skill1", "1509"], ["skill2", "139"], ["skill3", "1754"]]],
    ["1040700900", [["skill1", "34"], ["skill2", "4"]]],
    ["1040705200", [["skill1", "325"], ["skill2", "429"]]],
    ["1040912400", [["skill1", "1551"], ["skill2", "1552"]]],
  ]);
  for (const [weaponId, expected] of sharedWindWeaponSkillSlots) {
    assert.deepEqual(
      catalog.weapons.get(weaponId)?.skillSlots.map(({ sourceKey, skillId }) => [sourceKey, skillId]),
      expected,
      `skill slots for wind weapon ${weaponId}`,
    );
  }
  const sharedDarkWeaponSkillSlots = new Map([
    ["1040008700", [["skill1", "631"], ["skill2", "850"]]],
    ["1040106500", [["skill1", "340"], ["skill2", "401"]]],
    ["1040113200", [["skill1", "1828"], ["skill2", "1962"], ["skill3", "379"]]],
    ["1040216900", [["skill1", "1649"], ["skill2", "872"]]],
    ["1040307100", [["skill1", "769"], ["skill2", "782"]]],
    ["1040408700", [["skill1", "30"], ["skill2", "278"]]],
    ["1040605900", [["skill1", "135"], ["skill2", "6"]]],
    ["1040706000", [["skill1", "615"], ["skill2", "616"]]],
    ["1040911000", [["skill1", "2197"], ["skill2", "2209"], ["skill3", "2229"]]],
  ]);
  for (const [weaponId, expected] of sharedDarkWeaponSkillSlots) {
    assert.deepEqual(
      catalog.weapons.get(weaponId)?.skillSlots.map(({ sourceKey, skillId }) => [sourceKey, skillId]),
      expected,
      `skill slots for dark weapon ${weaponId}`,
    );
  }
  assert.deepEqual(catalog.weapons.get("1040812900")?.skillSlots, [
    { sourceKey: "skill1", skillId: "1506" },
    { sourceKey: "skill2", skillId: "639" },
  ]);
  const sharedFireGachaWeaponSkillSlots = new Map([
    ["1040000000", [["skill1", "25"], ["skill2", "498"]]],
    ["1040004400", [["skill1", "25"], ["skill2", "241"], ["skill3", "824"]]],
    ["1040915800", [["skill1", "1171"]]],
  ]);
  for (const [weaponId, expected] of sharedFireGachaWeaponSkillSlots) {
    assert.deepEqual(
      catalog.weapons.get(weaponId)?.skillSlots.map(({ sourceKey, skillId }) => [sourceKey, skillId]),
      expected,
      `skill slots for fire gacha weapon ${weaponId}`,
    );
  }
  assert.equal(catalog.skills.get("498")?.confirmedAt, "2026-09-13");
  const sharedWaterGachaWeaponSkillSlots = new Map([
    ["1040000100", [["skill1", "26"], ["skill2", "81"]]],
    ["1040122900", [["skill1", "323"], ["skill2", "1657"], ["skill3", "2949"]]],
    ["1040918900", [["skill1", "652"], ["skill2", "1286"], ["skill3", "778"]]],
  ]);
  for (const [weaponId, expected] of sharedWaterGachaWeaponSkillSlots) {
    assert.deepEqual(
      catalog.weapons.get(weaponId)?.skillSlots.map(({ sourceKey, skillId }) => [sourceKey, skillId]),
      expected,
      `skill slots for water gacha weapon ${weaponId}`,
    );
  }
  assert.equal(catalog.skills.get("2949")?.confirmedAt, "2026-09-13");
  assert.deepEqual(catalog.weapons.get("1040220800")?.skillSlots, [
    { sourceKey: "skill1", skillId: "2801" },
    { sourceKey: "skill2", skillId: "2807" },
  ]);
  assert.deepEqual(catalog.weapons.get("1040401500")?.levelStats, {
    maximumLevel: 200,
    points: [
      { level: 1, attack: 325, hp: 40 },
      { level: 100, attack: 1960, hp: 258 },
      { level: 150, attack: 2290, hp: 302 },
      { level: 200, attack: 2450, hp: 324 },
    ],
  });
  assert.deepEqual(catalog.weapons.get("1040101500")?.levelStats, {
    maximumLevel: 200,
    points: [
      { level: 1, attack: 340, hp: 37 },
      { level: 100, attack: 2155, hp: 219 },
      { level: 150, attack: 2520, hp: 255 },
      { level: 200, attack: 2700, hp: 273 },
    ],
  });
  assert.deepEqual(catalog.weapons.get("1040808200")?.levelStats, {
    maximumLevel: 150,
    points: [
      { level: 1, attack: 322, hp: 65 },
      { level: 100, attack: 2044, hp: 226 },
      { level: 150, attack: 2390, hp: 260 },
    ],
  });
  assert.deepEqual(catalog.weapons.get("1040808200")?.skillSlots, [
    { sourceKey: "skill1", skillId: "64" },
    { sourceKey: "skill2", skillId: "932" },
  ]);
  assert.deepEqual(
    catalog.skills.get("510")?.effects
      .filter((effect) => effect.skillLevel === 15)
      .map((effect) => [effect.kind, effect.amountPercent]),
    [
      ["double-attack-rate-up", 7],
      ["triple-attack-rate-up", 7],
    ],
  );
  assert.equal(catalog.skills.get("2025")?.verificationStatus, "検証済み");
  assert.equal(catalog.skills.get("845")?.verificationStatus, "検証済み");
  assert.equal(catalog.skills.get("2174")?.verificationStatus, "下書き");
  assert.equal(catalog.skills.get("396")?.verificationStatus, "検証済み");
  assert.deepEqual(
    catalog.skills.get("322")?.effects
      .filter((effect) => effect.skillLevel === 15)
      .map((effect) => [effect.kind, effect.amountPercent]),
    [
      ["normal-attack-up", 14.5],
      ["critical-rate-up", 6.5],
    ],
  );
  assert.equal(catalog.skills.get("1506")?.verificationStatus, "下書き");
  assert.equal(catalog.skills.get("2801")?.verificationStatus, "下書き");
  assert.equal(catalog.skills.get("94")?.verificationStatus, "下書き");
  assert.equal(catalog.skills.get("66")?.verificationStatus, "下書き");
  assert.equal(catalog.skills.get("64")?.verificationStatus, "下書き");
  assert.equal(catalog.skills.get("932")?.verificationStatus, "下書き");
  assert.deepEqual(
    catalog.skills.get("74")?.effects
      .filter((effect) => effect.kind === "critical-rate-up")
      .filter((effect) => [1, 10, 15, 20].includes(effect.skillLevel ?? -1))
      .map((effect) => [effect.skillLevel, effect.amountPercent, effect.verificationStatus]),
    [
      [15, 3, "検証済み"],
      [10, 2, "下書き"],
      [20, 4, "下書き"],
      [1, 1.1, "下書き"],
    ],
  );
  assert.equal(
    catalog.skills.get("1547")?.effects[0]?.source,
    "ユーザー提供の攻略Wiki表画像（2026-09-09）",
  );

});
