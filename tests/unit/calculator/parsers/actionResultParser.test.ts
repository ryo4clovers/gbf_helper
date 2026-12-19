import { test } from "node:test";
import assert from "node:assert/strict";
import { parseActionResultResponse } from "../../../../packages/calculator/parsers/actionResultParser.ts";

const baseStatus = { turn: "1", enemy_passive_effect: [] };

test("parses an ability damage event without treating split as hit damage", () => {
  const result = parseActionResultResponse({
    scenario: [
      { cmd: "ability", name: "テストアビリティ" },
      {
        cmd: "damage",
        list: [{ pos: 0, value: "1234", hp: 8766, split: ["1", "2", "3", "4"], critical: 0 }],
      },
      { cmd: "boss_gauge", pos: 0, hp: "8766", attr: 2 },
    ],
    status: baseStatus,
  });

  assert.equal(result.actionKind, "ability");
  assert.equal(result.actionName, "テストアビリティ");
  assert.equal(result.damage.length, 1);
  assert.equal(result.damage[0].value, 1234);
  assert.equal(result.totalDamage, 1234);
  assert.equal("split" in result.damage[0], false);
  assert.equal(result.enemyGaugeEvents[0].hp, 8766);
});

test("flattens the nested normal attack damage arrays", () => {
  const result = parseActionResultResponse({
    scenario: [
      {
        cmd: "attack",
        pos: 0,
        total_attack_num: 1,
        damage: [
          [
            {
              pos: 0,
              value: 500,
              hp: 9500,
              color: "1",
              attack_count: 0,
              concurrent_attack_count: 0,
              miss: false,
              guard: "0",
            },
          ],
        ],
      },
    ],
    status: baseStatus,
  });

  assert.equal(result.actionKind, "normal-attack");
  assert.equal(result.damage[0].sourceCommand, "attack");
  assert.equal(result.damage[0].guarded, false);
  assert.equal(result.damage[0].normalAttackCount, 1);
  assert.equal(result.damage[0].hitIndex, 0);
  assert.equal(result.damage[0].concurrentIndex, 0);
  assert.equal(result.damage[0].elementCode, "1");
  assert.equal(result.damage[0].randomAttack, undefined);
});

test("separates enemy normal and special attacks as incoming damage", () => {
  const result = parseActionResultResponse({
    scenario: [
      {
        cmd: "attack",
        from: "player",
        pos: 0,
        total_attack_num: 1,
        damage: [[{ pos: 0, value: 5000, hp: 995000, attr: 1, miss: 0 }]],
      },
      {
        cmd: "attack",
        from: "boss",
        pos: 0,
        total_attack_num: 1,
        damage: [[{ pos: 0, value: 900, hp: 82072, attr: 4, miss: 0, guard: 0 }]],
      },
      {
        cmd: "super",
        pos: 0,
        name: { ja: "遠距離攻撃" },
        list: [{ damage: [{ pos: 0, value: 1800, hp: 80272, attr: 4, miss: 0, guard: false }] }],
      },
      {
        cmd: "attack",
        from: "boss",
        pos: 0,
        total_attack_num: 1,
        damage: [[{ pos: 0, value: 0, hp: 80272, attr: 4, miss: 4, guard: 0 }]],
      },
    ],
    status: baseStatus,
  });

  assert.deepEqual(result.damage.map((damage) => damage.value), [5000]);
  assert.equal(result.totalDamage, 5000);
  assert.deepEqual(
    result.incomingDamage.map((damage) => [
      damage.sourceCommand,
      damage.sourceName,
      damage.sourcePosition,
      damage.targetPosition,
      damage.value,
      damage.missed,
    ]),
    [
      ["attack", undefined, 0, 0, 900, false],
      ["super", "遠距離攻撃", 0, 0, 1800, false],
      ["attack", undefined, 0, 0, 0, true],
    ],
  );
  assert.equal(result.totalIncomingDamage, 2700);
});

test("parses numbered later-swing objects and normal-attack packet metadata", () => {
  const result = parseActionResultResponse({
    scenario: [
      {
        cmd: "attack",
        pos: 1,
        total_attack_num: "2",
        damage: [[{ pos: 0, value: 500, color: 1, attack_count: 0, concurrent_attack_count: 0 }]],
      },
      {
        cmd: "attack",
        pos: 1,
        total_attack_num: 2,
        damage: {
          "1": [
            {
              pos: 0,
              value: "600",
              color: 98,
              attack_count: "1",
              concurrent_attack_count: "2",
              is_random_attack: true,
            },
          ],
        },
      },
    ],
    status: baseStatus,
  });

  assert.equal(result.damage.length, 2);
  assert.deepEqual(
    result.damage.map((damage) => [
      damage.sourcePosition,
      damage.hitIndex,
      damage.concurrentIndex,
      damage.normalAttackCount,
      damage.elementCode,
      damage.randomAttack,
      damage.value,
    ]),
    [
      [1, 0, 0, 2, "1", undefined, 500],
      [1, 1, 2, 2, "98", true, 600],
    ],
  );
});

test("parses a normal attack without bonus damage as two distinct DA swings", () => {
  const result = parseActionResultResponse({
    scenario: [
      {
        cmd: "attack",
        pos: 0,
        total_attack_num: 2,
        damage: [
          [
            {
              attack_count: 0,
              concurrent_attack_count: 0,
              pos: 0,
              value: 1529,
              color: "1",
            },
          ],
        ],
      },
      {
        cmd: "attack",
        pos: 0,
        total_attack_num: 2,
        damage: {
          "1": [
            {
              attack_count: 1,
              concurrent_attack_count: 0,
              pos: 0,
              value: 1648,
              color: "1",
            },
          ],
        },
      },
    ],
    status: baseStatus,
  });

  assert.equal(result.actionKind, "normal-attack");
  assert.equal(result.totalDamage, 3177);
  assert.deepEqual(
    result.damage.map((damage) => [
      damage.hitIndex,
      damage.concurrentIndex,
      damage.normalAttackCount,
      damage.elementCode,
      damage.value,
    ]),
    [
      [0, 0, 2, "1", 1529],
      [1, 0, 2, "1", 1648],
    ],
  );
});

test("parses a normal attack without bonus damage as three distinct TA swings", () => {
  const result = parseActionResultResponse({
    scenario: [
      {
        cmd: "attack",
        pos: 0,
        total_attack_num: 3,
        damage: [
          [
            {
              attack_count: 0,
              concurrent_attack_count: 0,
              pos: 0,
              value: 1566,
              color: "1",
            },
          ],
        ],
      },
      {
        cmd: "attack",
        pos: 0,
        total_attack_num: 3,
        damage: {
          "1": [
            {
              attack_count: 1,
              concurrent_attack_count: 0,
              pos: 0,
              value: 1582,
              color: "1",
            },
          ],
        },
      },
      {
        cmd: "attack",
        pos: 0,
        total_attack_num: 3,
        damage: {
          "2": [
            {
              attack_count: 2,
              concurrent_attack_count: 0,
              pos: 0,
              value: 1620,
              color: "1",
            },
          ],
        },
      },
    ],
    status: baseStatus,
  });

  assert.equal(result.actionKind, "normal-attack");
  assert.equal(result.totalDamage, 4768);
  assert.deepEqual(
    result.damage.map((damage) => [
      damage.hitIndex,
      damage.concurrentIndex,
      damage.normalAttackCount,
      damage.elementCode,
      damage.value,
    ]),
    [
      [0, 0, 3, "1", 1566],
      [1, 0, 3, "1", 1582],
      [2, 0, 3, "1", 1620],
    ],
  );
});
