import type { IncomingMessage, ServerResponse } from "node:http";
import { calculatorProfiles } from "@gbf/storage/calculatorProfiles.js";
import { homedir } from "node:os";
import path from "node:path";
import { errorMessage, isJsonPost, isLocalRequest, json, readJsonBody } from "../http.js";

export async function handleProfiles(request: IncomingMessage, response: ServerResponse, authority: string) {
  if (!isLocalRequest(request, authority) || !isJsonPost(request)) {
    json(response, 403, { error: "ローカル計算機から操作してください" });
    return;
  }
  const root = path.join(process.env.LOCALAPPDATA || path.join(homedir(), ".local", "share"), "GBFHelper", "user");
  try {
    json(response, 200, calculatorProfiles(root, await readJsonBody(request)));
  } catch (error) {
    json(response, 400, { error: error instanceof Error && "syscall" in error ? "保存先の読み書きに失敗しました" : errorMessage(error) });
  }
}
