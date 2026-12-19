import { once } from "node:events";
import { runInventory } from "./af-inventory.mjs";

// Chrome native messaging uses little-endian length prefixes on Windows.
let pending = Buffer.alloc(0);
for await (const chunk of process.stdin) {
  pending = Buffer.concat([pending, chunk]);
  while (pending.length >= 4) {
    const size = pending.readUInt32LE();
    if (!size || size > 8 * 1024 * 1024) throw Error("Invalid AF message size");
    if (pending.length < size + 4) break;
    let id, reply;
    try {
      const request = JSON.parse(pending.toString("utf8", 4, 4 + size));
      id = request.requestId;
      reply = { id, result: runInventory(request) };
    } catch (error) { reply = { id, error: error.message }; }
    pending = pending.subarray(4 + size);
    const body = Buffer.from(JSON.stringify(reply));
    const header = Buffer.alloc(4);
    header.writeUInt32LE(body.length);
    if (!process.stdout.write(Buffer.concat([header, body]))) await once(process.stdout, "drain");
  }
}
