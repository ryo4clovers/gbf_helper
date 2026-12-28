// Keep the saved preference and directory intact while automatic collection is unavailable.
export const INBOX_ENABLED = false;

export function isJsonMime(mimeType) {
  const mime = (mimeType || "").split(";")[0].trim().toLowerCase();
  return mime.endsWith("/json") || mime.endsWith("+json");
}

export function jsonResponsePath(response, type, allowAfText = false) {
  if (!response || !["XHR", "Fetch", "Document"].includes(type)) return null;
  const url = new URL(response.url);
  if (url.origin !== "https://game.granbluefantasy.jp") return null;
  if (isJsonMime(response.mimeType)) return url.pathname;
  // Only the separate AF reader can inspect text responses on its list endpoint.
  if (!allowAfText || type === "Document") return null;
  const mime = (response.mimeType || "").split(";")[0].trim().toLowerCase();
  return ["text/plain", "text/html", "application/octet-stream", ""].includes(mime) ? url.pathname : null;
}

export function jsonBody(result) {
  try {
    let body = result.body;
    if (result.base64Encoded) {
      const bytes = Uint8Array.from(atob(body), (char) => char.charCodeAt(0));
      body = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    }
    body = body.replace(/^\uFEFF/, "");
    JSON.parse(body);
    return body; // Preserve numeric literals, including IDs beyond JS integer precision.
  } catch {
    return null;
  }
}

async function windowsSegment(segment, isDirectory) {
  if (!segment) return "~empty";
  // Keep ordinary URL components readable. Reserve "~" for escaped names so
  // case folding, device names, and a directory named like a JSON file cannot collide.
  if (/^[a-z0-9_-][a-z0-9_.-]{0,119}$/.test(segment) && !segment.endsWith(".") &&
      !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/.test(segment) &&
      !(isDirectory && segment.endsWith(".json"))) return segment;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(segment));
  return "~" + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function inboxPath(record) {
  if (record.status < 200 || record.status >= 300) return ["~http-error.json"];
  const path = new URL(record.url).pathname.slice(1).replace(/\/+$/, "");
  if (!path) return ["~root.json"];
  const parts = path.split("/");
  const result = await Promise.all(parts.map((part, i) => windowsSegment(part, i < parts.length - 1)));
  result[result.length - 1] += ".json";
  return result;
}

// Serialize replacements of each filename. Body retrieval may complete out of receive order.
const slots = new Map();

export async function writeInboxFile(directory, record, sequence) {
  const parts = await inboxPath(record);
  const name = parts.join("/");
  let slot = slots.get(name);
  if (!slot) {
    slot = { latest: 0, finished: Promise.resolve() };
    slots.set(name, slot);
  }
  if (sequence <= slot.latest) return;
  slot.latest = sequence;
  const write = slot.finished.then(() => {
    if (sequence === slot.latest) return replaceFile(directory, parts, record.body);
  });
  // A failed write is reported to its caller and must not block the next response.
  slot.finished = write.catch(() => {});
  await write;
}

async function replaceFile(directory, parts, body) {
  for (const part of parts.slice(0, -1)) {
    directory = await directory.getDirectoryHandle(part, { create: true });
  }
  const file = await directory.getFileHandle(parts.at(-1), { create: true });
  const stream = await file.createWritable({ keepExistingData: false });
  try {
    await stream.write(body);
    await stream.close();
  } catch (error) {
    await stream.abort().catch(() => {});
    throw error;
  }
}
