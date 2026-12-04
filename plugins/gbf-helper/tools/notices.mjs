import { readFile, readdir } from "node:fs/promises";

const query = process.argv[2]?.trim();
if (!query || process.argv.length !== 3) {
  console.error("引数に告知タイトルの検索語を1つ指定してください。");
  process.exitCode = 1;
} else {
  const archive = new URL("../docs/history/notice-archive/", import.meta.url);
  const matches = [];
  let total = 0;
  for (const year of (await readdir(archive)).filter(name => /^\d{4}\.json$/.test(name)).sort()) {
    const rows = JSON.parse(await readFile(new URL(year, archive), "utf8"));
    for (const { id, title, published_jst, source } of rows) {
      if (!title.includes(query)) continue;
      total++;
      if (matches.length < 30) matches.push({ year, id, title, published_jst, source });
    }
  }
  console.log(JSON.stringify({ total, matches, evidence: "ゲーム内告知の掲載内容" }, null, 2));
}
