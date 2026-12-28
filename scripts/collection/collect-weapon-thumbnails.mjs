// Offline inventory: node scripts/collection/collect-weapon-thumbnails.mjs
// Prefix arguments with --character, --summon or --skill for those catalogs (default: weapons).
// For observed character ability class_name values: --ability 123_1,456_3 [--collect all] [--low].
// Use --ability-item instead for select_display_action_ability_info choices (JPEG).
// Append --collect 1040620900 or --collect all. Run only one collector at a time.
// Append --low for the low-resolution variant (including offline inventory).
// Create .weapon-collection.stop in the image directory to pause, remove it to resume.
import { setTimeout as sleep } from "node:timers/promises";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { imageDirectory } from "../../packages/storage/image-directory.mjs";
import { localImagePath, validImage } from "./localize-knowledge-images.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const interval = 1500;
const day = 86_400_000;

async function download(source, filename, request) {
  const mime = filename.endsWith(".png") ? "image/png" : "image/jpeg";
  const response = await request(source, {
    redirect: "error", signal: AbortSignal.timeout(15000), headers: { Accept: mime },
  });
  if (response.status !== 200 || response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== mime) {
    await response.body?.cancel();
    if (response.status === 404) return null;
    throw new Error(`HTTP ${response.status} or unexpected content type`);
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 1_048_576) throw new Error("Image exceeds 1 MiB");
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  if (!validImage(bytes, filename)) throw new Error("Invalid image");
  return bytes;
}

async function thumbnailIds(category) {
  const catalog = async name => JSON.parse(await fs.readFile(path.join(root, "data/catalog", name + ".v1.json"), "utf8"));
  if (category === "skill") {
    const active = new Set((await catalog("weapons")).weapons.map(w => w.weaponId));
    const wiki = JSON.parse(await fs.readFile(path.join(root, "data/sources/weapons/wiki-catalog.v1.json"), "utf8"));
    const ids = new Set();
    for (const weapon of wiki.weapons) {
      if (!active.has(weapon.weaponId)) continue;
      for (const { initial, upgraded } of weapon.skills) {
        for (const stage of [initial, upgraded]) {
          for (const icon of stage?.icon?.split(";") ?? []) {
            // Wiki prefix: ws_skill_atk_4_2.png corresponds to skill_atk_4_2.png.
            const match = /^ws_([a-z0-9_]+)\.png$/.exec(icon.trim().toLowerCase().replaceAll(" ", "_"));
            if (match) ids.add(match[1]);
          }
        }
      }
    }
    // Include icons observed on equipped weapons, even when the Wiki shows a locked slot.
    const { icons, additionalIcons = [] } = await catalog("weapon-skill-icons");
    for (const file of [...Object.values(icons), ...additionalIcons]) {
      if (!/^skill_[a-z0-9_]+\.png$/.test(file)) throw new Error("Invalid weapon skill icon");
      ids.add(file.slice(0, -4));
    }
    return ids;
  }
  if (category === "character") {
    const { entries } = await catalog("character-images");
    return new Set(Object.values(entries).map(({ masterId, styleId }) =>
      masterId + "_01" + (styleId ? "_st" + styleId : "")));
  }
  if (category === "summon") return new Set((await catalog("summons")).summons.map(s => s.summonId));
  return new Set((await catalog("weapons")).weapons.map(w => w.weaponId));
}

export async function run(args, dir = imageDirectory(root), request = fetch, now = Date.now, wait = sleep) {
  const category = ["--character", "--summon", "--skill", "--ability", "--ability-item"].includes(args[0]) ? args[0].slice(2) : "weapon";
  if (category !== "weapon") args = args.slice(1);
  // Keep observations local. Never expand numeric ranges or guess icon variants.
  const itemIcon = category === "ability-item";
  const ability = category === "ability" || itemIcon;
  const ids = ability ? new Set((args[0] ?? "").split(",")) : await thumbnailIds(category);
  if (ability) {
    const iconName = itemIcon ? /^\d+_\d+$/ : /^\d+(?:_\d+)?$/;
    if ([...ids].some(id => !iconName.test(id))) throw new Error("Expected observed ability icon names");
    args = args.slice(1);
  }
  const folder = path.join(dir, category);
  const asset = category === "character" ? "npc" : category;
  const low = args.at(-1) === "--low";
  if (low) args = args.slice(0, -1);
  const suffix = (low ? "_low" : "") + (category === "skill" || category === "ability" ? ".png" : ".jpg");
  if (!args.length) {
    const files = new Set(await fs.readdir(folder).catch(error => {
      if (error.code !== "ENOENT") throw error;
      return [];
    }));
    const missing = [...ids].filter(id => !files.has(id + suffix));
    return { total: ids.size, missing: missing.length, examples: missing.slice(0, 5) };
  }
  const [flag, target] = args;
  if (args.length !== 2 || flag !== "--collect" || (target !== "all" && !ids.has(target))) {
    throw new Error("Specify --collect and one catalog thumbnail ID or all");
  }
  const targets = target === "all" ? [...ids] : [target];
  const pattern = category === "skill" ? /^(?:skill_[a-z0-9_]+|(?:rosetta|io|eugen|diantha)_atk_def)$/ : category === "character" ? /^30[234]\d{7}_01(?:_st2)?$/ : /^\d{10}$/;
  if (!ability && targets.some(id => !pattern.test(id))) throw new Error("Invalid thumbnail ID");
  await fs.mkdir(folder, { recursive: true });
  const lock = path.join(dir, ".weapon-collection.lock");
  const state = path.join(dir, ".weapon-collection.json");
  const stop = path.join(dir, ".weapon-collection.stop");
  const summary = { saved: 0, skipped: 0, notFound: 0 };
  await fs.mkdir(lock);
  try {
    const history = await fs.readFile(state, "utf8").then(JSON.parse).catch(error => {
      if (error.code !== "ENOENT") throw error;
      return [];
    });
    const last = history.at(-1);
    if (last && !last.saved && !last.notFound && now() - last.start < day) {
      throw new Error("Collection paused for 24h after failure");
    }
    let next = last ? last.start + interval : 0;
    let consecutiveMissing = 0;
    for (const id of targets) {
      const relative = itemIcon ? `assets/item/ability/s/${id}.jpg`
        : ability ? `ui/icon/ability/m/${id}.png`
        : category === "skill" ? `ui/icon/skill/${id}.png` : `assets/${asset}/m/${id}.jpg`;
      const source = `https://prd-game-a-granbluefantasy.akamaized.net/assets/${low ? "img_low" : "img"}/sp/${relative}`;
      const filename = path.join(folder, itemIcon || category === "skill" ? id + suffix : path.basename(localImagePath(source)));
      try {
        const existing = await fs.readFile(filename);
        if (!validImage(existing, filename)) throw new Error(`Invalid existing file: ${filename}`);
        summary.skipped++;
        continue;
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
      while (now() < next) await wait(next - now());
      if (await fs.stat(stop).catch(error => {
        if (error.code !== "ENOENT") throw error;
      })) return { ...summary, stopped: true };

      const item = { start: now(), source, saved: false };
      await fs.writeFile(state, JSON.stringify([item]));
      try {
        const pending = download(source, filename, request);
        next = now() + interval;
        const bytes = await pending;
        if (bytes) {
          await fs.writeFile(filename, bytes, { flag: "wx" });
          item.saved = true;
          summary.saved++;
          consecutiveMissing = 0;
        } else {
          summary.notFound++;
          if (++consecutiveMissing >= 3) throw new Error("Three consecutive HTTP 404 responses");
          item.notFound = true;
        }
      } finally {
        item.start = next - interval;
        await fs.writeFile(state, JSON.stringify([item]));
        await fs.appendFile(path.join(dir, ".weapon-collection.jsonl"), JSON.stringify(item) + "\n");
      }
    }
    return summary;
  } finally {
    await fs.rmdir(lock);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(await run(process.argv.slice(2)));
}
