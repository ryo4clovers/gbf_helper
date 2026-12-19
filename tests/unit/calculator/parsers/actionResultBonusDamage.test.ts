import { test } from "node:test";
import assert from "node:assert/strict";
import { parseActionResultResponse } from "../../../../packages/calculator/parsers/actionResultParser.ts";

const baseStatus = { turn: "1", enemy_passive_effect: [] };

test("parses a bonus-damage SA as concurrent components of the same swing", () => {
  const result = parseActionResultResponse({
    scenario: [
      {
        cmd: "attack",
        pos: 0,
        total_attack_num: 1,
        damage: [
          [
            {
              attack_count: 0,
              concurrent_attack_count: 0,
              pos: 0,
              value: 2862,
              color: "1",
            },
            {
              attack_count: 0,
              concurrent_attack_count: 1,
              pos: 0,
              value: 159,
              color: 1,
            },
          ],
        ],
      },
    ],
    status: baseStatus,
  });

  assert.equal(result.actionKind, "normal-attack");
  assert.equal(result.totalDamage, 3021);
  assert.deepEqual(
    result.damage.map((damage) => [
      damage.hitIndex,
      damage.concurrentIndex,
      damage.normalAttackCount,
      damage.elementCode,
      damage.value,
    ]),
    [
      [0, 0, 1, "1", 2862],
      [0, 1, 1, "1", 159],
    ],
  );
});

test("parses bonus damage independently for each DA swing", () => {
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
              value: 2853,
              color: "1",
            },
            {
              attack_count: 0,
              concurrent_attack_count: 1,
              pos: 0,
              value: 160,
              color: 1,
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
              value: 2823,
              color: "1",
            },
            {
              attack_count: 1,
              concurrent_attack_count: 1,
              pos: 0,
              value: 164,
              color: 1,
            },
          ],
        },
      },
    ],
    status: baseStatus,
  });

  assert.equal(result.actionKind, "normal-attack");
  assert.equal(result.totalDamage, 6000);
  assert.deepEqual(
    result.damage.map((damage) => [damage.hitIndex, damage.concurrentIndex, damage.elementCode, damage.value]),
    [
      [0, 0, "1", 2853],
      [0, 1, "1", 160],
      [1, 0, "1", 2823],
      [1, 1, "1", 164],
    ],
  );
  assert.ok(result.damage.every((damage) => damage.normalAttackCount === 2));
});

test("parses bonus damage independently for each TA swing", () => {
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
              value: 2834,
              color: "1",
            },
            {
              attack_count: 0,
              concurrent_attack_count: 1,
              pos: 0,
              value: 165,
              color: 1,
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
              value: 2823,
              color: "1",
            },
            {
              attack_count: 1,
              concurrent_attack_count: 1,
              pos: 0,
              value: 153,
              color: 1,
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
              value: 2878,
              color: "1",
            },
            {
              attack_count: 2,
              concurrent_attack_count: 1,
              pos: 0,
              value: 168,
              color: 1,
            },
          ],
        },
      },
    ],
    status: baseStatus,
  });

  assert.equal(result.actionKind, "normal-attack");
  assert.equal(result.totalDamage, 9021);
  assert.deepEqual(
    result.damage.map((damage) => [damage.hitIndex, damage.concurrentIndex, damage.elementCode, damage.value]),
    [
      [0, 0, "1", 2834],
      [0, 1, "1", 165],
      [1, 0, "1", 2823],
      [1, 1, "1", 153],
      [2, 0, "1", 2878],
      [2, 1, "1", 168],
    ],
  );
  assert.ok(result.damage.every((damage) => damage.normalAttackCount === 3));
});
