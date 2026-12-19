import type { IncomingMessage, ServerResponse } from "node:http";
import { createLocalImageStore } from "@gbf/storage/localImageStore.js";
import { imageDirectory } from "@gbf/storage/image-directory.mjs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { projectRoot } from "@gbf/shared/paths.mjs";
import { errorMessage, json, securityHeaders } from "../http.js";

const localImages = createLocalImageStore(imageDirectory(projectRoot));
const afAssets = path.join(projectRoot, "apps/connector/af-assets");
let approvedAfImages: Set<string> | undefined;

export async function serveImage(request: IncomingMessage, response: ServerResponse, pathname: string) {
  if (pathname.startsWith("/images/")) {
    securityHeaders(response);
    try {
      const image = await localImages.get(pathname.slice("/images/".length));
      if (!image) { json(response, 404, { error: "ローカル画像が未保存か、形式が不正です" }); return; }
      response.writeHead(200, { "Content-Type": image.contentType, "Content-Length": image.bytes.length,
        "Cache-Control": "private, max-age=3600" });
      response.end(request.method === "HEAD" ? undefined : image.bytes);
    } catch (error) {
      console.error("Local images:", errorMessage(error));
      json(response, 503, { error: "ローカル画像を読み取れませんでした" });
    }
    return;
  }

  const file = pathname.slice("/af-assets/".length);
  if (!approvedAfImages) {
    const manifest = await readFile(path.resolve(afAssets, "../af-images.json"), "utf8");
    approvedAfImages = new Set(Object.keys(JSON.parse(manifest).files));
  }
  if (!approvedAfImages.has(file)) { json(response, 404, { error: "未登録のAF画像です。" }); return; }
  const image = await readFile(path.join(afAssets, file));
  securityHeaders(response);
  response.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "private, max-age=86400" });
  response.end(image);
}
