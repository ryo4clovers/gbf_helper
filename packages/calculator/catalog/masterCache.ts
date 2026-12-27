import { statSync } from "node:fs";

// Master records are shared by calculations. Keep request state out of these objects.
// Map indexes are private to loaders, which return independent maps to callers.
function freezeRecords(value: unknown): void {
  if (value === null || typeof value !== "object" || Object.isFrozen(value)) return;
  Object.freeze(value);
  for (const child of value instanceof Map ? value.values() : Object.values(value)) freezeRecords(child);
}

function version(file: string): string {
  const stat = statSync(file, { bigint: true });
  return [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(":");
}

/**
 * One validated snapshot per loader, shared by Web, MCP and direct calculations.
 * Enumerate Markdown paths before calling so additions and removals are visible.
 * Check synchronously: an edit followed immediately by a calculation must not
 * depend on a watcher callback, polling interval, or a running event loop.
 */
export function createMasterCache<T>() {
  let current: { files: string[]; versions: string[]; value: T } | undefined;
  return (files: readonly string[], build: () => T): T => {
    const versions = files.map(version);
    const previous = current;
    if (previous && previous.files.length === files.length &&
        files.every((file, i) => file === previous.files[i] && versions[i] === previous.versions[i])) {
      return previous.value;
    }

    // Publish only after a successful parse and validation. Propagate failures
    // instead of calculating with an obsolete master. Retry on the next call.
    const value = build();
    freezeRecords(value);
    current = { files: [...files], versions, value };
    return value;
  };
}
