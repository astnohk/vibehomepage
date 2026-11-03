"use strict";

import http from "node:http";
import { open, realpath } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pipeline } from "node:stream/promises";

const root = await realpath(fileURLToPath(new URL("../public/", import.meta.url)));
const portValue = process.env.PORT ?? "8000";
if (!/^\d+$/.test(portValue) || Number(portValue) < 1 || Number(portValue) > 65535) {
  console.error("PORT must be an integer from 1 to 65535.");
  process.exit(1);
}
const port = Number(portValue);
const types = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".webp", "image/webp"],
  [".ico", "image/x-icon"],
]);

function insideRoot(target) {
  const relative = path.relative(root, target);
  return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function reply(request, response, status, message, headers = {}) {
  response.writeHead(status, {
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Length": Buffer.byteLength(message),
    ...headers,
  });
  response.end(request.method === "HEAD" ? undefined : message);
}

const server = http.createServer(async (request, response) => {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Cache-Control", "no-store");
  let handle;
  try {
    let pathname;
    try {
      const rawPath = request.url?.split("?")[0];
      if (!rawPath?.startsWith("/") || /%(?![0-9a-f]{2})/i.test(request.url)) throw new Error("Invalid URL");
      pathname = decodeURIComponent(rawPath);
      if (/[\0\\]/.test(pathname) || pathname.split("/").some((part) => part.startsWith("."))) {
        throw new Error("Invalid path");
      }
    } catch {
      reply(request, response, 400, "Bad Request");
      return;
    }
    if (pathname === "/api" || pathname.startsWith("/api/")) {
      reply(request, response, 404, "Not Found");
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      reply(request, response, 405, "Method Not Allowed", { Allow: "GET, HEAD" });
      return;
    }
    const target = path.resolve(root, `.${pathname === "/" ? "/index.html" : pathname}`);
    const type = types.get(path.extname(target).toLowerCase());
    if (!insideRoot(target) || !type) {
      reply(request, response, 404, "Not Found");
      return;
    }
    const actual = await realpath(target);
    if (!insideRoot(actual)) {
      reply(request, response, 400, "Bad Request");
      return;
    }
    handle = await open(actual, "r");
    const stat = await handle.stat();
    if (!stat.isFile()) {
      reply(request, response, 404, "Not Found");
      return;
    }
    response.writeHead(200, { "Content-Type": type, "Content-Length": stat.size });
    if (request.method === "HEAD") {
      response.end();
      return;
    }
    await pipeline(handle.createReadStream({ autoClose: false }), response);
  } catch (error) {
    if (response.headersSent) {
      if (error.code !== "ERR_STREAM_PREMATURE_CLOSE") console.error(error);
      response.destroy();
    } else if (["ENOENT", "ENOTDIR", "EISDIR"].includes(error.code)) {
      reply(request, response, 404, "Not Found");
    } else {
      console.error(error);
      reply(request, response, 500, "Internal Server Error");
    }
  } finally {
    await handle?.close();
  }
});

server.on("error", (error) => {
  console.error(error);
  process.exit(1);
});
server.listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}/`));

process.on("SIGINT", () => {
  server.close(() => process.exit(0));
  setTimeout(() => {
    server.closeAllConnections();
    process.exit(0);
  }, 5000).unref();
});
