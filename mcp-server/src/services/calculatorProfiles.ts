import { createHash, randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  parseCalculatorEnvironment, serializeCalculatorEnvironment,
  parseCalculatorFormation, serializeCalculatorFormation,
} from "../../web/calculator-state-storage.js";

const profileName = z.string().trim().min(1).max(80)
  .refine(name => !/[<>:"/\\|?*\x00-\x1f]|[. ]$|^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name),
    "ファイル名に使用できない文字または予約名です");
const requestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("list") }),
  z.object({ action: z.literal("load"), name: profileName }),
  z.object({ action: z.literal("save"), name: profileName, data: z.string(), revision: z.string().optional() }),
  z.object({ action: z.literal("delete"), name: profileName, revision: z.string() }),
]);

function stat(file: string) {
  return lstatSync(file, { throwIfNoEntry: false });
}

// Serialize the revision check and replacement within the local server's event loop.
export function calculatorProfiles(root: string, input: unknown) {
  const request = requestSchema.parse(input);
  const { kind } = z.object({ kind: z.enum(["settings", "formations"]) }).parse(input);
  const parse = kind === "settings" ? parseCalculatorEnvironment : parseCalculatorFormation;
  const serialize = kind === "settings" ? serializeCalculatorEnvironment : serializeCalculatorFormation;
  const dir = path.join(root, kind);
  const info = stat(dir);
  if (info && !info.isDirectory()) throw Error("保存先フォルダを確認してください");
  if (request.action === "list") {
    const names = info ? readdirSync(dir, { withFileTypes: true })
      .filter(entry => entry.isFile() && entry.name.endsWith(".json"))
      .map(entry => entry.name.slice(0, -5))
      .filter(name => profileName.safeParse(name).success)
      .sort((a, b) => a.localeCompare(b, "ja", { numeric: true })) : [];
    return { names };
  }

  const file = path.join(dir, request.name + ".json");
  const current = stat(file);
  if (current && (!current.isFile() || current.size > 1048576)) throw Error("保存ファイルを確認してください");
  const raw = current ? readFileSync(file, "utf8") : undefined;
  const revision = raw === undefined ? undefined : createHash("sha256").update(raw).digest("hex");
  if (raw !== undefined) parse(raw);
  if (request.action === "load") {
    if (raw === undefined) throw Error("保存ファイルが見つかりません");
    return { data: raw, revision };
  }
  if (request.revision !== revision) throw Error("保存内容が変わりました。もう一度操作してください");
  if (request.action === "delete") {
    unlinkSync(file);
    return {};
  }

  const data = serialize(parse(request.data));
  mkdirSync(dir, { recursive: true });
  const temp = path.join(dir, randomUUID() + ".tmp");
  writeFileSync(temp, data, { flag: "wx", mode: 0o600 });
  try {
    renameSync(temp, file);
  } finally {
    if (stat(temp)) unlinkSync(temp);
  }
  return {};
}
