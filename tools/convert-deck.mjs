import { readFile } from "node:fs/promises";
import { convertDeckResponseToCalculatorDeckConfig } from "../dist/packages/calculator/deck/calculatorDeckConfig.js";

try {
  if (process.argv.length !== 3) throw new Error();
  const raw = await readFile(process.argv[2], "utf8");
  const result = convertDeckResponseToCalculatorDeckConfig(JSON.parse(raw.replace(/^\uFEFF/, "")));
  console.log(JSON.stringify(result, null, 2));
} catch {
  console.error("ゲーム編成JSONを変換できません。引数に読み取り可能な編成詳細JSONのパスを1つ指定してください。");
  process.exitCode = 1;
}
