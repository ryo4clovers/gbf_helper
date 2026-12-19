import type { IncomingMessage, ServerResponse } from "node:http";
import { ZodError } from "zod";

const MAX_BODY_BYTES = 1_048_576;

// SHA-256 of the Codex in-app browser's annotation shadow DOM stylesheet (2026-12-15).
// Review the stylesheet again if Codex changes it. Keep other inline styles blocked.
const codexAnnotationStyle = "'sha256-ZzewhgBFITQeUHvM5w6+OEK1cxiNvPd1ERZK8Kga1C8='";

export function securityHeaders(response: ServerResponse, contentType = ""): void {
  const styleElements = contentType.startsWith("text/html") ? `; style-src-elem 'self' ${codexAnnotationStyle}` : "";
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'" + styleElements,
  );
}

export function json(response: ServerResponse, status: number, body: unknown): void {
  securityHeaders(response);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(body));
}

export async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > MAX_BODY_BYTES) throw new Error("リクエストが1 MiBを超えています");
    chunks.push(buffer);
  }
  if (chunks.length === 0) throw new Error("JSONが空です");
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ZodError) {
    return error.issues.map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`).join(" / ");
  }
  return error instanceof Error ? error.message : "計算中に不明なエラーが発生しました";
}

export function isLocalRequest(request: IncomingMessage, authority: string): boolean {
  return request.headers.host === authority && request.headers.origin === "http://" + authority;
}

export function isJsonPost(request: IncomingMessage): boolean {
  return request.method === "POST" && request.headers["content-type"]?.split(";")[0] === "application/json";
}
