import { createServer } from "node:http";
import { json, readJsonBody, errorMessage } from "./http.js";
import { handleProfiles } from "./routes/profiles.js";
import { handleArtifacts } from "./routes/artifacts.js";
import { catalog } from "./routes/catalog.js";
import { calculations } from "./routes/calculations.js";
import { serveImage } from "./routes/images.js";
import { serveStatic } from "./staticFiles.js";

const HOST = "127.0.0.1";
const requestedPort = Number.parseInt(process.env.GBF_CALCULATOR_PORT ?? "4173", 10);
const PORT = Number.isInteger(requestedPort) && requestedPort > 0 && requestedPort <= 65535 ? requestedPort : 4173;
const authority = HOST + ":" + PORT;

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url ?? "/", `http://${authority}`);
    const { pathname } = url;
    if (pathname === "/api/calculator-profiles") {
      await handleProfiles(request, response, authority);
      return;
    }
    if (pathname.startsWith("/api/af/")) {
      await handleArtifacts(request, response, authority, pathname);
      return;
    }
    if (request.method === "POST") {
      const calculate = calculations.get(pathname);
      if (calculate) return json(response, 200, calculate(await readJsonBody(request)));
    }
    if (request.method === "GET") {
      const load = catalog.get(pathname);
      if (load) return json(response, 200, load());
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      json(response, 405, { error: "許可されていないメソッドです" });
      return;
    }
    if (pathname.startsWith("/images/") || pathname.startsWith("/af-assets/")) {
      await serveImage(request, response, pathname);
      return;
    }
    await serveStatic(request, response, url);
  } catch (error) {
    json(response, error instanceof Error && error.name === "AfReviewConflict" ? 409 : 400, { error: errorMessage(error) });
  }
});

server.listen(PORT, HOST, () => {
  console.error(`GBF Calculator: http://${HOST}:${PORT}`);
});
