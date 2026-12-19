export function isAfListPath(path) {
  return /^\/rest\/artifact\/list\/[1-9]\d*\/?$/.test(path);
}

// options.filter after using 「全てリセットする」 on the AF list (2026-12-06).
// A new or missing condition requires another observation before recording.
const clearedFilter = {
  6: "000000", 8: "0000000000", 25: 0, 26: 0, 39: 0, 40: 0, 47: 0, 48: 0,
  49: 0, 50: 0, 59: [], 60: [], 61: [], 62: 0, 63: 0,
};

function isUnfiltered(filter) {
  if (!filter || typeof filter !== "object" || Array.isArray(filter)) return false;
  const defaults = Object.entries(clearedFilter);
  return Object.keys(filter).length === defaults.length && defaults.every(([key, value]) => {
    const actual = filter[key];
    return Array.isArray(value) ? Array.isArray(actual) && actual.length === 0 : actual === value;
  });
}

export function readAfPage(body) {
  const { current, last, list, options } = JSON.parse(body);
  if (!Number.isInteger(current) || current < 1 || !Array.isArray(list)) {
    throw new Error("AF一覧の形式を確認できませんでした。");
  }
  // Keep duplicates and the response order, including after in-game sorting/filtering.
  const items = list.map((item) => {
    if (typeof item?.name !== "string" || !item.name) throw new Error("AF名を読み取れませんでした。");
    return {
      name: item.name,
      artifactTypeId: /^\d{9}$/.test(item.artifact_id) ? String(item.artifact_id) : "",
      attribute: /^[1-6]$/.test(item.attribute) ? String(item.attribute) : "",
      kind: /^(?:[1-9]|10)$/.test(item.kind) ? String(item.kind) : "",
      level: /^\d+$/.test(item.level) ? String(item.level) : "",
      locked: item.is_locked === true,
      unnecessary: item.is_unnecessary === true,
    };
  });
  return { current, last: Number.isInteger(last) && last >= current ? last : null, items, sort: options?.sort, unfiltered: isUnfiltered(options?.filter) };
}

// Keep IDs lossless. Chrome versions without JSON.parse source context can
// still read string IDs and safe integers, and must never index a rounded ID.
export function readOwnedArtifacts(body) {
  const { list } = JSON.parse(body, (_key, value, context) => {
    if (typeof value === "number" && Number.isInteger(value) && !Number.isSafeInteger(value)) {
      if (!context?.source || !/^-?\d+$/.test(context.source)) throw new Error("AFの数値を正確に取得できませんでした。");
      return context.source;
    }
    return value;
  });
  const ids = new Set();
  return list.map(item => {
    const id = String(item.id);
    if (!["number", "string"].includes(typeof item.id) || !/^[1-9]\d*$/.test(id) || ids.has(id)) {
      throw new Error("AFの個体IDが不明または重複しています。");
    }
    ids.add(id);
    return { ...item, id };
  });
}
