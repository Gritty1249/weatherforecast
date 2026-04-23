const http = require("node:http");
const https = require("node:https");
const fs = require("node:fs");
const path = require("node:path");
const { URL } = require("node:url");

const HOST = "127.0.0.1";
const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
};

const server = http.createServer(async (req, res) => {
  try {
    const requestUrl = new URL(req.url, `http://${req.headers.host}`);

    if (requestUrl.pathname === "/api/weather") {
      await handleWeatherProxy(requestUrl, res);
      return;
    }

    await serveStatic(requestUrl.pathname, res);
  } catch (error) {
    res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: error.message || "Server error" }));
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Weather app is running at http://${HOST}:${PORT}`);
});

async function handleWeatherProxy(requestUrl, res) {
  const lat = requestUrl.searchParams.get("lat");
  const lon = requestUrl.searchParams.get("lon");

  if (!lat || !lon) {
    writeJson(res, 400, { error: "Missing lat/lon query params." });
    return;
  }

  if (!process.env.MSN_API_KEY || !process.env.MSN_OCID) {
    writeJson(res, 503, {
      error: "MSN_API_KEY 或 MSN_OCID 未配置。请先设置环境变量后再访问天气接口。",
      hint: "可选：也可以设置 MSN_UPSTREAM_TEMPLATE，自定义完整的 MSN 请求地址模板。",
    });
    return;
  }

  const upstream = buildUpstreamUrl(lat, lon);
  const data = await fetchJson(upstream);
  writeJson(res, 200, data);
}

function buildUpstreamUrl(lat, lon) {
  const template = process.env.MSN_UPSTREAM_TEMPLATE;
  if (template) {
    return template.replaceAll("{lat}", String(lat)).replaceAll("{lon}", String(lon));
  }

  const url = new URL(`https://api.msn.com/${process.env.MSN_API_PATH || "weather/overview"}`);
  url.searchParams.set("apikey", process.env.MSN_API_KEY);
  url.searchParams.set("ocid", process.env.MSN_OCID);
  url.searchParams.set("lat", String(lat));
  url.searchParams.set("lon", String(lon));
  url.searchParams.set("locale", process.env.MSN_LOCALE || "zh-cn");
  url.searchParams.set("units", process.env.MSN_UNITS || "metric");
  return url.toString();
}

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    const request = https.get(
      url,
      {
        headers: {
          Accept: "application/json, text/plain, */*",
          "User-Agent": "CodexWeatherDemo/1.0",
        },
      },
      (response) => {
        let body = "";

        response.on("data", (chunk) => {
          body += chunk;
        });

        response.on("end", () => {
          if (response.statusCode < 200 || response.statusCode >= 300) {
            reject(new Error(`MSN weather upstream returned ${response.statusCode}: ${body.slice(0, 180)}`));
            return;
          }

          try {
            resolve(JSON.parse(body));
          } catch (error) {
            reject(new Error(`MSN weather upstream returned invalid JSON: ${error.message}`));
          }
        });
      }
    );

    request.on("error", reject);
  });
}

async function serveStatic(requestPath, res) {
  const safePath = requestPath === "/" ? "/index.html" : requestPath;
  const filePath = path.join(ROOT, path.normalize(safePath));

  if (!filePath.startsWith(ROOT)) {
    writeJson(res, 403, { error: "Forbidden" });
    return;
  }

  try {
    const stat = await fs.promises.stat(filePath);
    if (stat.isDirectory()) {
      await serveStatic(path.join(safePath, "index.html"), res);
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const stream = fs.createReadStream(filePath);
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
    stream.pipe(res);
  } catch (error) {
    if (error.code === "ENOENT") {
      writeJson(res, 404, { error: "Not found" });
      return;
    }
    throw error;
  }
}

function writeJson(res, statusCode, payload) {
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}
