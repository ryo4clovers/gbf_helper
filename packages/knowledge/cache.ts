// One snapshot per MCP server and category. Share in-flight reads, never cache failures.
export function cachedLoader<T>(load: () => Promise<T>, ttlMs = 30_000) {
  let snapshot: Promise<T> | undefined;
  let expires = 0;
  let pending: Promise<T> | undefined;

  return (refresh = false): Promise<T> => {
    if (pending) return pending;
    if (!refresh && snapshot && performance.now() < expires) return snapshot;
    snapshot = undefined;
    pending = load().then(value => {
      snapshot = Promise.resolve(value);
      expires = performance.now() + ttlMs;
      return value;
    }).finally(() => { pending = undefined; });
    return pending;
  };
}
