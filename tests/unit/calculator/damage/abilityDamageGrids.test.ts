import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveAbilityDamageVariant } from "../../../../packages/calculator/damage/ability/abilityDamageProfile.js";
import { ABILITY_DAMAGE_PROFILES } from "../../../../packages/calculator/damage/ability/abilityDamageProfiles.js";
import { calculateDamageAttenuation, PROVISIONAL_STANDARD_DAMAGE_ATTENUATION_PROFILES } from "../../../../packages/calculator/damage/common/damageAttenuationCalculator.js";
import { observedDriveBurstMultiplier } from "./abilityProfileFixtures.ts";

test("reproduces grid 02 normal attacks and Drive Burst with one pre-attenuation base", () => {
  // The final ceil leaves an interval; its midpoint reproduces every observed hit.
  const inferredCommonPreDamage = (31_232.302529943638 + 31_232.307846757973) / 2;
  const normalObservations = [
    33_993, 33_794, 34_326, 34_459, 32_429, 34_160, 33_560, 32_029, 32_994, 33_094, 33_760,
  ];
  const normalRandomMultipliers = [
    1.021, 1.015, 1.031, 1.035, 0.974, 1.026, 1.008, 0.962, 0.991, 0.994, 1.014,
  ];
  const abilityObservations = [
    58_644, 59_715, 59_180, 62_395, 58_406, 58_406, 62_156, 60_311, 60_727, 61_561, 58_941,
  ];
  const abilityRandomMultipliers = [
    0.985, 1.003, 0.994, 1.048, 0.981, 0.981, 1.044, 1.013, 1.02, 1.034, 0.99,
  ];

  assert.deepEqual(
    normalRandomMultipliers.map((randomMultiplier) =>
      Math.ceil(inferredCommonPreDamage * randomMultiplier * 1.066),
    ),
    normalObservations,
  );
  assert.deepEqual(
    abilityRandomMultipliers.map((randomMultiplier) =>
      Math.ceil(inferredCommonPreDamage * observedDriveBurstMultiplier() * randomMultiplier * 1.036),
    ),
    abilityObservations,
  );
});

test("reproduces grid 03 normal attacks and Drive Burst with one pre-attenuation base", () => {
  // The final ceil leaves an interval; its midpoint reproduces every observed hit.
  const inferredCommonPreDamage = (51_773.72065159788 + 51_773.82748490804) / 2;
  const normalObservations = [
    53_039, 54_639, 56_074, 55_412, 53_812, 55_798, 56_019, 52_984, 55_467, 52_708, 54_419, 56_130,
    56_019,
  ];
  const normalRandomMultipliers = [
    0.961, 0.99, 1.016, 1.004, 0.975, 1.011, 1.015, 0.96, 1.005, 0.955, 0.986, 1.017, 1.015,
  ];
  const abilityObservations = [
    101_951, 98_891, 94_647, 102_148, 102_543, 96_424, 100_668, 102_247, 101_852, 101_260, 95_634,
    102_740, 94_549,
  ];
  const abilityRandomMultipliers = [
    1.033, 1.002, 0.959, 1.035, 1.039, 0.977, 1.02, 1.036, 1.032, 1.026, 0.969, 1.041, 0.958,
  ];

  assert.deepEqual(
    normalRandomMultipliers.map((randomMultiplier) =>
      Math.ceil(inferredCommonPreDamage * randomMultiplier * 1.066),
    ),
    normalObservations,
  );
  assert.deepEqual(
    abilityRandomMultipliers.map((randomMultiplier) =>
      Math.ceil(inferredCommonPreDamage * observedDriveBurstMultiplier() * randomMultiplier * 1.036),
    ),
    abilityObservations,
  );
});

test("reproduces grid 04 and identifies Drive Burst's first attenuation line", () => {
  // Any value in the normal-hit-derived interval reproduces both series; use one near its lower edge.
  const inferredCommonPreDamage = 81_089.311;
  const normalObservations = [
    82_379, 88_516, 88_949, 85_232, 82_898, 88_171, 87_911, 87_306, 83_589, 85_059, 82_984, 89_899,
    86_269, 88_862, 82_379,
  ];
  const normalRandomMultipliers = [
    0.953, 1.024, 1.029, 0.986, 0.959, 1.02, 1.017, 1.01, 0.967, 0.984, 0.96, 1.04, 0.998, 1.028,
    0.953,
  ];
  const abilityObservations = [
    145_868, 142_622, 139_747, 143_271, 137_706, 141_323, 141_416, 136_686, 141_602, 137_428,
    139_283, 143_642, 138_819, 140_211, 137_521,
  ];
  const abilityRandomMultipliers = [
    1.05, 1.015, 0.984, 1.022, 0.962, 1.001, 1.002, 0.951, 1.004, 0.959, 0.979, 1.026, 0.974, 0.989,
    0.96,
  ];
  const variant = resolveAbilityDamageVariant(ABILITY_DAMAGE_PROFILES["2040"], {
    enemyMode: "normal",
  });
  assert.equal(variant.attenuation.status, "partial");
  if (variant.attenuation.status !== "partial") return;

  assert.deepEqual(
    normalRandomMultipliers.map((randomMultiplier) =>
      Math.ceil(inferredCommonPreDamage * randomMultiplier * 1.066),
    ),
    normalObservations,
  );
  assert.deepEqual(
    abilityRandomMultipliers.map((randomMultiplier) => {
      const preAttenuationDamage =
        inferredCommonPreDamage * observedDriveBurstMultiplier() * randomMultiplier;
      const attenuated = calculateDamageAttenuation(
        preAttenuationDamage,
        variant.attenuation.profile,
        {
          damageCapUpPercent: 17,
        },
      );
      return Math.ceil(attenuated.damage * 1.036);
    }),
    abilityObservations,
  );
});

test("reproduces grid 05 within Drive Burst's first attenuation segment", () => {
  const inferredCommonPreDamage = (114_137.26619542827 + 114_137.31155278417) / 2;
  const normalObservations = [
    117_656, 119_116, 124_713, 121_914, 124_834, 116_561, 119_846, 118_994, 121_184, 124_591,
    117_899, 118_142, 117_291, 119_846, 119_846, 120_332,
  ];
  const normalRandomMultipliers = [
    0.967, 0.979, 1.025, 1.002, 1.026, 0.958, 0.985, 0.978, 0.996, 1.024, 0.969, 0.971, 0.964,
    0.985, 0.985, 0.989,
  ];
  const abilityObservations = [
    185_034, 185_034, 177_202, 173_024, 175_504, 175_766, 176_027, 179_682, 184_512, 183_729,
    179_551, 183_207, 173_024, 178_246, 176_157,
  ];
  const abilityRandomMultipliers = [
    1.046, 1.046, 0.986, 0.954, 0.973, 0.975, 0.977, 1.005, 1.042, 1.036, 1.004, 1.032, 0.954,
    0.994, 0.978,
  ];
  const variant = resolveAbilityDamageVariant(ABILITY_DAMAGE_PROFILES["2040"], {
    enemyMode: "normal",
  });
  assert.equal(variant.attenuation.status, "partial");
  if (variant.attenuation.status !== "partial") return;

  assert.deepEqual(
    normalRandomMultipliers.map((randomMultiplier) =>
      Math.ceil(inferredCommonPreDamage * randomMultiplier * 1.066),
    ),
    normalObservations,
  );
  assert.deepEqual(
    abilityRandomMultipliers.map((randomMultiplier) => {
      const preAttenuationDamage =
        inferredCommonPreDamage * observedDriveBurstMultiplier() * randomMultiplier;
      const attenuated = calculateDamageAttenuation(
        preAttenuationDamage,
        variant.attenuation.profile,
        {
          damageCapUpPercent: 17,
        },
      );
      return Math.ceil(attenuated.damage * 1.036);
    }),
    abilityObservations,
  );
});

test("fits grid 06 with the provisional second Drive Burst attenuation line", () => {
  const inferredCommonPreDamage = (150_942.68211580365 + 150_942.6934153595) / 2;
  const normalObservations = [
    167_342, 165_411, 167_503, 167_020, 159_457, 159_296, 153_986, 164_928, 156_239, 167_503,
    153_021, 163_480, 156_078, 157_205, 165_250, 159_457, 165_893, 158_170, 167_663,
  ];
  const normalRandomMultipliers = [
    1.04, 1.028, 1.041, 1.038, 0.991, 0.99, 0.957, 1.025, 0.971, 1.041, 0.951, 1.016, 0.97, 0.977,
    1.027, 0.991, 1.031, 0.983, 1.042,
  ];
  const abilityObservations = [
    203_993, 208_050, 209_863, 209_431, 207_360, 205_115, 208_396, 205_461, 205_720, 205_029,
    210_381, 207_619, 207_273, 208_568, 204_425, 209_172, 205_029, 205_547, 210_381,
  ];
  const abilityRandomMultipliers = [
    0.959, 1.006, 1.027, 1.022, 0.998, 0.972, 1.01, 0.976, 0.979, 0.971, 1.033, 1.001, 0.997, 1.012,
    0.964, 1.019, 0.971, 0.977, 1.033,
  ];
  const provisionalProfile = {
    id: "ability-2040-normal-second-line-hypothesis",
    name: "ドライブバースト 通常モード（第2ライン仮説）",
    lines: [
      { threshold: 100_000, passRate: 0.6 },
      { threshold: 200_000, passRate: 0.3 },
    ],
  } as const;

  assert.deepEqual(
    normalRandomMultipliers.map((randomMultiplier) =>
      Math.ceil(inferredCommonPreDamage * randomMultiplier * 1.066),
    ),
    normalObservations,
  );
  assert.deepEqual(
    abilityRandomMultipliers.map((randomMultiplier) => {
      const preAttenuationDamage =
        inferredCommonPreDamage * observedDriveBurstMultiplier() * randomMultiplier;
      const attenuated = calculateDamageAttenuation(preAttenuationDamage, provisionalProfile, {
        damageCapUpPercent: 17,
      });
      return Math.ceil(attenuated.damage * 1.036);
    }),
    abilityObservations,
  );
});

test("fits grid 07 with a provisional third Drive Burst attenuation line", () => {
  const inferredCommonPreDamage = (215_539.7349929809 + 215_539.7932605755) / 2;
  const normalObservations = [
    228_158, 221_494, 239_876, 223_332, 227_238, 238_037, 238_727, 224_711, 224_481, 240_565,
    227_928, 228_847,
  ];
  const normalRandomMultipliers = [
    0.993, 0.964, 1.044, 0.972, 0.989, 1.036, 1.039, 0.978, 0.977, 1.047, 0.992, 0.996,
  ];
  const abilityObservations = [
    233_055, 236_753, 233_918, 233_466, 233_301, 235_849, 234_370, 234_452, 235_479, 236_054,
    234_534, 236_383,
  ];
  const abilityRandomMultipliers = [
    0.952, 1.042, 0.973, 0.962, 0.958, 1.02, 0.984, 0.986, 1.011, 1.025, 0.988, 1.033,
  ];
  const provisionalProfile = {
    id: "ability-2040-normal-third-line-hypothesis",
    name: "ドライブバースト 通常モード（第3ライン仮説）",
    lines: [
      { threshold: 100_000, passRate: 0.6 },
      { threshold: 200_000, passRate: 0.3 },
      // 300,000 is the natural candidate but differs by at most one under unresolved rounding.
      { threshold: 300_000.855, passRate: 0.1 },
    ],
  } as const;

  assert.deepEqual(
    normalRandomMultipliers.map((randomMultiplier) =>
      Math.ceil(inferredCommonPreDamage * randomMultiplier * 1.066),
    ),
    normalObservations,
  );
  assert.deepEqual(
    abilityRandomMultipliers.map((randomMultiplier) => {
      const preAttenuationDamage =
        inferredCommonPreDamage * observedDriveBurstMultiplier() * randomMultiplier;
      const attenuated = calculateDamageAttenuation(preAttenuationDamage, provisionalProfile, {
        damageCapUpPercent: 17,
      });
      return Math.ceil(attenuated.damage * 1.036);
    }),
    abilityObservations,
  );
});

test("fits grid 08 just below normal attenuation and within provisional Drive Burst line four", () => {
  const inferredCommonPreDamage = (286_153.11039988225 + 286_153.1659704234) / 2;
  const normalObservations = [
    293_143, 290_398, 293_143, 302_904, 319_377, 291_313, 294_973, 314_191, 315_106, 311_141,
    307_175, 303_820, 309_615, 316_326, 299_854, 306_870,
  ];
  const normalRandomMultipliers = [
    0.961, 0.952, 0.961, 0.993, 1.047, 0.955, 0.967, 1.03, 1.033, 1.02, 1.007, 0.996, 1.015, 1.037,
    0.983, 1.006,
  ];
  const abilityObservations = [
    245_565, 245_811, 244_611, 246_138, 245_374, 244_856, 244_092, 245_729, 244_829, 244_311,
    246_138, 246_793, 245_593, 244_611, 246_520, 246_465,
  ];
  const abilityRandomMultipliers = [
    1.004, 1.013, 0.969, 1.025, 0.997, 0.978, 0.95, 1.01, 0.977, 0.958, 1.025, 1.049, 1.005, 0.969,
    1.039, 1.037,
  ];
  const provisionalProfile = {
    id: "ability-2040-normal-fourth-line-hypothesis",
    name: "ドライブバースト 通常モード（第4ライン仮説）",
    lines: [
      { threshold: 100_000, passRate: 0.6 },
      { threshold: 200_000, passRate: 0.3 },
      { threshold: 300_000, passRate: 0.1 },
      // 400,000 is the natural candidate; this offset is exact under unresolved rounding.
      { threshold: 400_003.42, passRate: 0.05 },
    ],
  } as const;

  assert.deepEqual(
    normalRandomMultipliers.map((randomMultiplier) =>
      Math.ceil(inferredCommonPreDamage * randomMultiplier * 1.066),
    ),
    normalObservations,
  );
  assert.ok(inferredCommonPreDamage * Math.max(...normalRandomMultipliers) < 300_000);
  assert.deepEqual(
    abilityRandomMultipliers.map((randomMultiplier) => {
      const preAttenuationDamage =
        inferredCommonPreDamage * observedDriveBurstMultiplier() * randomMultiplier;
      const attenuated = calculateDamageAttenuation(preAttenuationDamage, provisionalProfile, {
        damageCapUpPercent: 17,
      });
      return Math.ceil(attenuated.damage * 1.036);
    }),
    abilityObservations,
  );
});

test("fits grid 09 after normal attenuation and continues within provisional Drive Burst line four", () => {
  const inferredCommonPreDamage = (362_807.76151078026 + 362_807.85828386137) / 2;
  const normalObservations = [
    379_491, 383_823, 396_199, 380_419, 393_414, 391_558, 388_773, 381_348, 368_662, 390_320,
    379_182, 374_850, 390_011, 378_872, 371_756, 389_083, 383_204, 375_160, 388_154, 381_038,
    382_585, 373_613, 389_392, 388_464,
  ];
  const normalRandomMultipliers = [
    0.995, 1.009, 1.049, 0.998, 1.04, 1.034, 1.025, 1.001, 0.96, 1.03, 0.994, 0.98, 1.029, 0.993,
    0.97, 1.026, 1.007, 0.981, 1.023, 1, 1.005, 0.976, 1.027, 1.024,
  ];
  const abilityObservations = [
    254_388, 252_831, 252_209, 254_076, 252_970, 252_071, 252_935, 251_137, 252_105, 252_105,
    252_451, 251_725, 251_829, 251_656, 252_001, 251_068, 251_414, 251_552, 253_385, 253_558,
    252_451, 253_039, 252_866, 252_797,
  ];
  const abilityRandomMultipliers = [
    1.047, 1.002, 0.984, 1.038, 1.006, 0.98, 1.005, 0.953, 0.981, 0.981, 0.991, 0.97, 0.973, 0.968,
    0.978, 0.951, 0.961, 0.965, 1.018, 1.023, 0.991, 1.008, 1.003, 1.001,
  ];
  const provisionalAbilityProfile = {
    id: "ability-2040-normal-four-lines-hypothesis",
    name: "ドライブバースト 通常モード（第4ラインまでの仮説）",
    lines: [
      { threshold: 100_000, passRate: 0.6 },
      { threshold: 200_000, passRate: 0.3 },
      { threshold: 300_000, passRate: 0.1 },
      { threshold: 400_000, passRate: 0.05 },
    ],
  } as const;

  assert.deepEqual(
    normalRandomMultipliers.map((randomMultiplier) => {
      const attenuated = calculateDamageAttenuation(
        inferredCommonPreDamage * randomMultiplier,
        PROVISIONAL_STANDARD_DAMAGE_ATTENUATION_PROFILES.normalAttack,
        { damageCapUpPercent: 12 },
      );
      return Math.ceil(attenuated.damage * 1.066);
    }),
    normalObservations,
  );

  const abilityDifferences = abilityRandomMultipliers.map((randomMultiplier, index) => {
    const attenuated = calculateDamageAttenuation(
      inferredCommonPreDamage * observedDriveBurstMultiplier() * randomMultiplier,
      provisionalAbilityProfile,
      { damageCapUpPercent: 17 },
    );
    return Math.ceil(attenuated.damage * 1.036) - abilityObservations[index];
  });
  assert.ok(abilityDifferences.every((difference) => Math.abs(difference) <= 1));
  assert.ok(inferredCommonPreDamage * Math.min(...normalRandomMultipliers) > 336_000);
});
