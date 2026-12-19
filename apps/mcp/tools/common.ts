import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

export const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

export function textResult(text: string): CallToolResult {
  return { content: [{ type: "text", text }] };
}
