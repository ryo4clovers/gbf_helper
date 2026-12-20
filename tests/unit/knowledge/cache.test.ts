import { test } from "node:test";
import assert from "node:assert/strict";
import { cachedLoader } from "../../../packages/knowledge/cache.ts";

test("one load per snapshot, including concurrent requests, with explicit and automatic expiry", async () => {
  let calls = 0;
  const load = async () => ++calls;
  const read = cachedLoader(load);
  assert.deepEqual(await Promise.all([read(), read(), read()]), [1, 1, 1]);
  assert.equal(await read(), 1);
  assert.equal(await read(true), 2);
  assert.equal(await read(), 2);
  const expired = cachedLoader(load, 0);
  assert.equal(await expired(), 3);
  assert.equal(await expired(), 4);
  assert.equal(await read(), 2);
});

test("a failed refresh does not cache an error or silently return stale articles", async () => {
  let calls = 0;
  const read = cachedLoader(async () => {
    if (++calls === 2) throw new Error("read failed");
    return calls;
  });
  assert.equal(await read(), 1);
  await assert.rejects(read(true), /read failed/);
  assert.equal(await read(), 3);
});
