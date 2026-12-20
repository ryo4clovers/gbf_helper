import { readdirSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";

// Keep paths portable for Markdown links, but preserve the old ID order for search ties.
/** @param {string} entriesRoot @param {import("node:fs").Dirent[]} entries */
function articles(entriesRoot, entries) {
  return entries
    .filter(entry => entry.isFile() && entry.name.endsWith(".md") && entry.name !== "README.md")
    .map(entry => path.relative(entriesRoot, path.join(entry.parentPath, entry.name)).split(path.sep).join("/"))
    .filter(file => !file.split("/").some(part => part.startsWith("_") || part.startsWith(".")))
    .sort((a, b) => {
      const left = path.basename(a);
      const right = path.basename(b);
      return left < right ? -1 : left > right ? 1 : 0;
    });
}

/** @param {string} directory */
export function knowledgeFilesSync(directory) {
  return articles(directory, readdirSync(directory, { recursive: true, withFileTypes: true }));
}

/** @param {string} directory */
export async function knowledgeFiles(directory) {
  return articles(directory, await readdir(directory, { recursive: true, withFileTypes: true }));
}
