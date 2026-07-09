const http = require("http");
const fs = require("fs");
const path = require("path");

const dashboardDir = path.join(__dirname, "dashboard");
const defaultPort = Number(process.env.PORT || 8080);
const argPortIndex = process.argv.indexOf("--port");
const port =
  argPortIndex >= 0 && process.argv[argPortIndex + 1]
    ? Number(process.argv[argPortIndex + 1])
    : defaultPort;
const host = process.env.HOST || "0.0.0.0";
const ingestToken = process.env.INGEST_TOKEN || "";

const clients = new Set();
let lastHit = "";
let receivedCount = 0;

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  setCors(res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === "GET" && url.pathname === "/health") {
    sendJson(res, 200, {
      ok: true,
      clients: clients.size,
      received: receivedCount,
      hasLastHit: Boolean(lastHit),
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/events") {
    handleEvents(req, res);
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/hit") {
    if (!isAuthorized(req, url)) {
      sendJson(res, 401, { ok: false, error: "unauthorized" });
      return;
    }

    try {
      const body = await readBody(req, 64 * 1024);
      const lines = String(body)
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

      if (!lines.length) {
        sendJson(res, 400, { ok: false, error: "empty body" });
        return;
      }

      for (const line of lines) {
        publishHit(line);
      }

      sendJson(res, 200, {
        ok: true,
        accepted: lines.length,
        clients: clients.size,
      });
    } catch (error) {
      sendJson(res, 413, { ok: false, error: error.message });
    }
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/hit") {
    if (!isAuthorized(req, url)) {
      sendJson(res, 401, { ok: false, error: "unauthorized" });
      return;
    }

    const line = url.searchParams.get("data") || url.searchParams.get("line");
    if (!line) {
      sendJson(res, 400, { ok: false, error: "missing data" });
      return;
    }

    publishHit(line);
    sendJson(res, 200, { ok: true, accepted: 1, clients: clients.size });
    return;
  }

  serveStatic(url.pathname, res);
});

server.listen(port, host, () => {
  console.log(`Dashboard server listening on http://${host}:${port}`);
  if (ingestToken) console.log("INGEST_TOKEN is enabled for upload endpoints.");
});

function handleEvents(req, res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });

  const client = { res };
  clients.add(client);

  sendEvent(res, "hello", JSON.stringify({ ok: true, clients: clients.size }));
  if (lastHit) sendEvent(res, "hit", lastHit);

  const keepAlive = setInterval(() => {
    sendEvent(res, "ping", String(Date.now()));
  }, 25000);

  req.on("close", () => {
    clearInterval(keepAlive);
    clients.delete(client);
  });
}

function publishHit(line) {
  lastHit = String(line).trim();
  receivedCount += 1;
  for (const client of clients) {
    sendEvent(client.res, "hit", lastHit);
  }
}

function sendEvent(res, event, data) {
  res.write(`event: ${event}\n`);
  String(data)
    .split(/\r?\n/)
    .forEach((line) => {
      res.write(`data: ${line}\n`);
    });
  res.write("\n");
}

function serveStatic(requestPath, res) {
  let cleanPath = decodeURIComponent(requestPath.split("?")[0]);
  if (cleanPath === "/" || cleanPath === "") {
    cleanPath = "/index.html";
  }
  if (cleanPath.startsWith("/dashboard/")) {
    cleanPath = cleanPath.slice("/dashboard".length);
  }

  const filePath = path.normalize(path.join(dashboardDir, cleanPath));
  if (!filePath.startsWith(dashboardDir)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return;
  }

  fs.stat(filePath, (statError, stat) => {
    if (statError || !stat.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": mimeTypes[ext] || "application/octet-stream",
      "Cache-Control": "no-cache",
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > limit) {
        reject(new Error("body too large"));
        req.destroy();
      }
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function isAuthorized(req, url) {
  if (!ingestToken) return true;
  return req.headers["x-ingest-token"] === ingestToken || url.searchParams.get("token") === ingestToken;
}

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,X-Ingest-Token");
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}
