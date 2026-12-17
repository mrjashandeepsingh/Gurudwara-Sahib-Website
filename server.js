const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");

const ROOT = __dirname;
const PAGE_FILES = new Set([
  "index.html",
  "about.html",
  "gallery.html",
  "contact.html",
  "donations.html",
  "events.html",
  "admin.html",
]);
const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

function loadLocalEnvironment() {
  const envFile = path.join(ROOT, ".env.local");
  if (!fs.existsSync(envFile)) return;
  const content = fs.readFileSync(envFile, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (match && !Object.prototype.hasOwnProperty.call(process.env, match[1])) {
      process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
    }
  }
}

loadLocalEnvironment();
const apiHandler = require("./api/[...path].js");

function resolveStaticPath(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }

  const relative = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
  const absolute = path.resolve(ROOT, relative);
  if (!absolute.startsWith(`${ROOT}${path.sep}`)) return null;

  if (PAGE_FILES.has(relative)) return absolute;
  if (relative === "src/output.css" || relative === "js/main.js" || relative === "js/admin.js") return absolute;
  if (relative.startsWith("assets/") && !relative.split(/[\\/]/).some((part) => part.startsWith("."))) {
    return absolute;
  }
  return null;
}

function serveStatic(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" });
    res.end("Method not allowed");
    return;
  }

  const pathname = new URL(req.url, "http://localhost").pathname;
  const filePath = resolveStaticPath(pathname);
  if (!filePath) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }

  fs.stat(filePath, (statError, stat) => {
    if (statError || !stat.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }

    const extension = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": CONTENT_TYPES[extension] || "application/octet-stream",
      "Content-Length": stat.size,
      "Cache-Control": [".html", ".css", ".js"].includes(extension) ? "no-cache" : "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  });
}

function createSiteServer() {
  return http.createServer((req, res) => {
    if (new URL(req.url, "http://localhost").pathname.startsWith("/api/")) {
      apiHandler(req, res);
      return;
    }
    serveStatic(req, res);
  });
}

function listen(server, host, port, fallbackAttempted = false) {
  function onError(error) {
    server.removeListener("listening", onListening);
    server.removeListener("error", onError);
    if (error.code === "EADDRINUSE" && !fallbackAttempted && !process.env.PORT) {
      console.warn(`Port ${port} is busy; selecting an available local port.`);
      listen(server, host, 0, true);
      return;
    }
    throw error;
  }

  function onListening() {
    server.removeListener("error", onError);
    console.log(`Nirmal Kutiya site available at http://${host}:${server.address().port}`);
  }

  server.once("error", onError);
  server.once("listening", onListening);
  server.listen(port, host);
}

if (require.main === module) {
  const server = createSiteServer();
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || "127.0.0.1";
  listen(server, host, port);
}

module.exports = { createSiteServer, resolveStaticPath };
