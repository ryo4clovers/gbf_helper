import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { run } from "./collect-weapon-thumbnails.mjs";

async function setup(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "weapon-images-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}
const args = i => ["--collect", String(1010000000 + i * 100)];
const all = ["--collect", "all"];
const jpeg = () => new Response(Buffer.from([255, 216, 255, 217]), { headers: { "Content-Type": "image/jpeg" } });

test("offline inventory, strict input, skip saved IDs, pace across runs and stop", async t => {
  const dir = await setup(t);
  const starts = [];
  let clock = 0;
  const request = async (url, options) => {
    assert.equal(options.redirect, "error");
    assert.match(url, /\/img\/sp\/assets\/weapon\/m\/\d{10}\.jpg$/);
    starts.push(clock);
    await Promise.resolve(); // Network latency elapses after dispatch.
    clock += starts.length === 2 ? 2000 : 50;
    if (starts.length === 4) await fs.writeFile(path.join(dir, ".weapon-collection.stop"), "");
    return jpeg();
  };
  const collect = input => run(input, dir, request, () => clock, async ms => { clock += ms; });
  await collect([]);
  await assert.rejects(collect(args(0).concat("extra")), /one catalog/);
  await assert.rejects(collect(args(999999)), /one catalog/);
  assert.equal(starts.length, 0);
  await collect(args(0));
  assert.equal((await collect(args(0))).skipped, 1);
  assert.deepEqual(await collect(all), { saved: 3, skipped: 1, notFound: 0, stopped: true });
  assert.deepEqual(starts, [0, 1500, 3500, 5000]);
});

for (const status of [403, 429, 503, 404]) {
  test(`shared lock, stop and cooldown on HTTP ${status}`, async t => {
    const dir = await setup(t);
    let calls = 0;
    let clock = 0;
    const request = async () => {
      calls++;
      await assert.rejects(run(args(1), dir, request), { code: "EEXIST" });
      return new Response(null, { status });
    };
    await assert.rejects(run(all, dir, request, () => clock, async ms => { clock += ms; }), /HTTP/);
    await assert.rejects(run(args(1), dir, request, () => 86399999), /paused/);
    assert.equal(calls, status === 404 ? 3 : 1);
    assert.deepEqual(await fs.readdir(path.join(dir, "weapon")), []);
  });
}

test("low variant uses separate URL and file, skips cached low and respects shared interval", async t => {
  const dir = await setup(t);
  let clock = 0;
  const calls = [];
  const collect = input => run(input, dir, async url => {
    calls.push([url, clock]);
    return jpeg();
  }, () => clock, async ms => { clock += ms; });
  const low = [...args(0), "--low"];
  const before = await collect(["--low"]);
  await collect(args(0));
  assert.deepEqual(await collect(["--low"]), before);
  assert.equal((await collect(low)).saved, 1);
  assert.equal((await collect(low)).skipped, 1);
  assert.equal((await collect(["--low"])).missing, before.missing - 1);
  assert.equal(calls.length, 2);
  assert.match(calls[1][0], /\/img_low\/sp\/assets\/weapon\/m\/1010000000\.jpg$/);
  assert.equal(calls[1][1], 1500);
  assert.deepEqual((await fs.readdir(path.join(dir, "weapon"))).sort(), ["1010000000.jpg", "1010000000_low.jpg"]);
});

test("character styles and summons share the rate limit and use distinct asset paths", async t => {
  const dir = await setup(t);
  const calls = [];
  let clock = 0;
  const collect = input => run(input, dir, async url => {
    calls.push([new URL(url).pathname, clock]);
    return jpeg();
  }, () => clock, async ms => { clock += ms; });
  for (const [flag, id, folder, asset] of [
    ["--character", "3020066000_01", "character", "npc"],
    ["--character", "3040377000_01_st2", "character", "npc"],
    ["--summon", "2030016000", "summon", "summon"],
  ]) {
    for (const low of [false, true]) {
      const input = [flag, "--collect", id, ...(low ? ["--low"] : [])];
      assert.equal((await collect(input)).saved, 1);
      assert.equal((await collect(input)).skipped, 1);
      assert.deepEqual(calls.at(-1), [
        `/assets/${low ? "img_low" : "img"}/sp/assets/${asset}/m/${id}.jpg`, (calls.length - 1) * 1500,
      ]);
      await fs.access(path.join(dir, folder, id + (low ? "_low.jpg" : ".jpg")));
    }
  }
  await assert.rejects(collect(["--summon", "--collect", "3020066000_01"]), /one catalog/);
  assert.equal(calls.length, 6);
});

test("weapon skill icons use catalog PNG names and independent variants", async t => {
  const dir = await setup(t);
  const calls = [];
  let clock = 0;
  const collect = input => run(["--skill", ...input], dir, async (url, options) => {
    assert.equal(options.headers.Accept, "image/png");
    calls.push(new URL(url).pathname);
    return new Response(Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"), { headers: { "Content-Type": "image/png" } });
  }, () => clock, async ms => { clock += ms; });
  const input = ["--collect", "skill_atk_4_2"];
  const before = await collect([]);
  assert.equal((await collect(input)).saved, 1);
  assert.equal((await collect(input)).skipped, 1);
  assert.equal((await collect([])).missing, before.missing - 1);
  assert.equal((await collect([...input, "--low"])).saved, 1);
  await assert.rejects(collect(["--collect", "skill_../other"]), /one catalog/);
  assert.deepEqual(calls, ["img", "img_low"].map(v => `/assets/${v}/sp/ui/icon/skill/skill_atk_4_2.png`));
  assert.deepEqual((await fs.readdir(path.join(dir, "skill"))).sort(), ["skill_atk_4_2.png", "skill_atk_4_2_low.png"]);
  assert.equal((await collect(["--collect", "skill_normal_limit_3"])).saved, 1);
  assert.equal(calls.at(-1), "/assets/img/sp/ui/icon/skill/skill_normal_limit_3.png");
  assert.equal((await collect(["--collect", "skill_divine_special_6", "--low"])).saved, 1);
  assert.equal((await collect(["--collect", "skill_strife_ability_1"])).saved, 1);
  await assert.rejects(collect(["--collect", "skill_strife_normal_3"]), /one catalog/);
});

test("ability icons use only explicit names and share cached job images", async t => {
  const dir = await setup(t);
  const calls = [];
  let clock = 0;
  const collect = (...args) => run(["--ability", ...args], dir, async (url, options) => {
    assert.equal(options.headers.Accept, "image/png");
    calls.push([clock, new URL(url).pathname]);
    return new Response(Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"), { headers: { "Content-Type": "image/png" } });
  }, () => clock, async ms => { clock += ms; });
  for (const bad of ["", "all", "12_3,../1", "12_3_low", "12-14"]) {
    await assert.rejects(collect(bad, "--collect", "all"), /observed ability/);
  }
  const names = "12_3,12_3,45";
  assert.equal((await collect(names)).missing, 2);
  await assert.rejects(collect(names, "--collect", "12_4"), /one catalog/);
  assert.equal((await collect(names, "--collect", "all")).saved, 2);
  assert.equal((await collect(names, "--collect", "all")).skipped, 2);
  assert.equal((await collect(names, "--collect", "45", "--low")).saved, 1);
  assert.deepEqual(calls, [
    [0, "/assets/img/sp/ui/icon/ability/m/12_3.png"],
    [1500, "/assets/img/sp/ui/icon/ability/m/45.png"],
    [3000, "/assets/img_low/sp/ui/icon/ability/m/45.png"],
  ]);
  assert.deepEqual((await fs.readdir(path.join(dir, "ability"))).sort(), ["12_3.png", "45.png", "45_low.png"]);
});

test("selectable ability icons use separate JPEG files and the shared limiter", async t => {
  const dir = await setup(t);
  const calls = [];
  let clock = 0;
  const collect = (name, ...args) => run(["--ability-item", name, ...all, ...args], dir, async (url, options) => {
    assert.equal(options.headers.Accept, "image/jpeg");
    calls.push([clock, new URL(url).pathname]);
    return jpeg();
  }, () => clock, async ms => { clock += ms; });
  await assert.rejects(collect("16"), /observed ability/);
  await assert.rejects(collect("../16_1"), /observed ability/);
  assert.equal((await collect("16_1")).saved, 1);
  assert.equal((await collect("16_1")).skipped, 1);
  assert.equal((await collect("16_1", "--low")).saved, 1);
  assert.deepEqual(calls, [
    [0, "/assets/img/sp/assets/item/ability/s/16_1.jpg"],
    [1500, "/assets/img_low/sp/assets/item/ability/s/16_1.jpg"],
  ]);
  assert.deepEqual((await fs.readdir(path.join(dir, "ability-item"))).sort(), ["16_1.jpg", "16_1_low.jpg"]);
});
