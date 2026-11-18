// A small Chrome DevTools Protocol harness for the browser tests: a static
// server for _site/, a headless Chrome, and pages that record console errors
// and failed requests. No npm packages: Node 22+ has WebSocket built in.
//
//   import {withBrowser} from "./harness.mjs";
//   await withBrowser("_site", async (browser) => {
//     const page = await browser.open("concepts/kangaroo.html");
//     console.log(await page.eval("document.title"));
//   });

import {spawn} from "node:child_process";
import {createServer} from "node:http";
import {existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {extname, join, normalize, resolve} from "node:path";
import {setTimeout as sleep} from "node:timers/promises";

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript",
  ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png",
  ".woff2": "font/woff2", ".woff": "font/woff", ".R": "text/plain", ".py": "text/plain", ".txt": "text/plain",
};

export function serve(dir) {
  const root = resolve(dir);
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    let path = normalize(join(root, decodeURIComponent(url.pathname)));
    if (!path.startsWith(root)) {
      res.writeHead(403).end();
      return;
    }
    if (existsSync(path) && statSync(path).isDirectory()) path = join(path, "index.html");
    if (!existsSync(path)) {
      res.writeHead(404).end("not found");
      return;
    }
    res.writeHead(200, {"content-type": TYPES[extname(path)] || "application/octet-stream"});
    res.end(readFileSync(path));
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok({
    base: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((r) => server.close(r)),
  })));
}

export function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const candidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ];
  const hit = candidates.find((p) => existsSync(p));
  if (!hit) throw new Error("Chrome not found; set CHROME to the browser binary");
  return hit;
}

class Connection {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Set();
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const {ok, fail} = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) fail(new Error(msg.error.message));
        else ok(msg.result);
      } else if (msg.method) {
        for (const l of this.listeners) l(msg);
      }
    });
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    const msg = {id, method, params};
    if (sessionId) msg.sessionId = sessionId;
    return new Promise((ok, fail) => {
      this.pending.set(id, {ok, fail});
      this.ws.send(JSON.stringify(msg));
    });
  }
}

export async function launch() {
  const profile = mkdtempSync(join(tmpdir(), "lx-chrome-"));
  const proc = spawn(findChrome(), [
    "--headless=new", "--disable-gpu", "--no-sandbox", "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--hide-scrollbars", "--mute-audio", `--user-data-dir=${profile}`,
    "--remote-debugging-port=0", "about:blank",
  ], {stdio: "ignore"});
  const portFile = join(profile, "DevToolsActivePort");
  for (let i = 0; i < 200 && !existsSync(portFile); i++) await sleep(50);
  let lines = [];
  for (let i = 0; i < 50; i++) {
    lines = existsSync(portFile) ? readFileSync(portFile, "utf8").trim().split("\n") : [];
    if (lines.length >= 2) break;
    await sleep(50);
  }
  if (lines.length < 2) throw new Error("Chrome did not start");
  const ws = new WebSocket(`ws://127.0.0.1:${lines[0]}${lines[1]}`);
  await new Promise((ok, fail) => {
    ws.addEventListener("open", ok, {once: true});
    ws.addEventListener("error", fail, {once: true});
  });
  const conn = new Connection(ws);
  return {
    conn,
    async close() {
      try {
        await conn.send("Browser.close");
      } catch {
        /* already gone */
      }
      ws.close();
      proc.kill();
      await sleep(200);
      try {
        rmSync(profile, {recursive: true, force: true, maxRetries: 10, retryDelay: 200});
      } catch {
        /* Windows can hold Chrome's files a moment longer; a leftover temp profile is harmless */
      }
    },
  };
}

export class Page {
  constructor(conn, sessionId, targetId) {
    this.conn = conn;
    this.sid = sessionId;
    this.targetId = targetId;
    this.errors = [];
    this.failed = [];
    this.requests = [];
    this.handler = (msg) => {
      if (msg.sessionId !== this.sid) return;
      const p = msg.params;
      if (msg.method === "Runtime.exceptionThrown") {
        const d = p.exceptionDetails;
        this.errors.push("exception: " + ((d.exception && d.exception.description) || d.text).split("\n")[0]);
      } else if (msg.method === "Runtime.consoleAPICalled" && p.type === "error") {
        this.errors.push("console.error: " + p.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 300));
      } else if (msg.method === "Network.requestWillBeSent") {
        this.requests.push(p.request.url);
      } else if (msg.method === "Network.loadingFailed" && !p.canceled) {
        this.failed.push(`${p.errorText} ${this.urls.get(p.requestId) || p.requestId}`);
      } else if (msg.method === "Network.responseReceived" && p.response.status >= 400) {
        this.failed.push(`HTTP ${p.response.status} ${p.response.url}`);
      }
      if (msg.method === "Network.requestWillBeSent") this.urls.set(p.requestId, p.request.url);
    };
    this.urls = new Map();
    conn.listeners.add(this.handler);
  }
  send(method, params) {
    return this.conn.send(method, params, this.sid);
  }
  async eval(expression, {timeout = 30000} = {}) {
    const res = await Promise.race([
      this.send("Runtime.evaluate", {expression, awaitPromise: true, returnByValue: true}),
      sleep(timeout).then(() => {
        throw new Error("evaluation timed out");
      }),
    ]);
    if (res.exceptionDetails) {
      const d = res.exceptionDetails;
      throw new Error((d.exception && d.exception.description) || d.text);
    }
    return res.result.value;
  }
  // Run an async function body in the page and return its JSON-able result.
  run(fnSource, arg, opts) {
    return this.eval(`(${fnSource})(${JSON.stringify(arg ?? null)})`, opts);
  }
  async waitFor(expression, timeout = 30000, interval = 100) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      try {
        if (await this.eval(expression)) return true;
      } catch {
        /* page still loading */
      }
      await sleep(interval);
    }
    throw new Error("timed out waiting for: " + expression.slice(0, 120));
  }
  async goto(url) {
    const loaded = new Promise((ok) => {
      const l = (msg) => {
        if (msg.sessionId === this.sid && msg.method === "Page.loadEventFired") {
          this.conn.listeners.delete(l);
          ok();
        }
      };
      this.conn.listeners.add(l);
    });
    await this.send("Page.navigate", {url});
    await Promise.race([loaded, sleep(45000)]);
  }
  async screenshot(path) {
    const {data} = await this.send("Page.captureScreenshot", {format: "png", captureBeyondViewport: false});
    writeFileSync(path, Buffer.from(data, "base64"));
  }
  async close() {
    this.conn.listeners.delete(this.handler);
    try {
      await this.conn.send("Target.closeTarget", {targetId: this.targetId});
      if (this.contextId) await this.conn.send("Target.disposeBrowserContext", {browserContextId: this.contextId});
    } catch {
      /* gone */
    }
  }
}

export async function openPage(conn, url, {width = 1280, height = 900, mobile = false, init = "", block = []} = {}) {
  // Each page gets its own browser context, so localStorage starts empty.
  const {browserContextId} = await conn.send("Target.createBrowserContext", {disposeOnDetach: true});
  const {targetId} = await conn.send("Target.createTarget", {url: "about:blank", browserContextId});
  const {sessionId} = await conn.send("Target.attachToTarget", {targetId, flatten: true});
  const page = new Page(conn, sessionId, targetId);
  page.contextId = browserContextId;
  await page.send("Page.enable");
  await page.send("Runtime.enable");
  await page.send("Network.enable");
  if (block.length) await page.send("Network.setBlockedURLs", {urls: block});
  await page.send("Emulation.setDeviceMetricsOverride", {width, height, deviceScaleFactor: 1, mobile});
  if (init) await page.send("Page.addScriptToEvaluateOnNewDocument", {source: init});
  await page.goto(url);
  return page;
}

export async function withBrowser(siteDir, fn) {
  const server = await serve(siteDir);
  const browser = await launch();
  try {
    return await fn({
      base: server.base,
      conn: browser.conn,
      open: (path, opts) => openPage(browser.conn, path.startsWith("http") ? path : `${server.base}/${path}`, opts),
    });
  } finally {
    await browser.close();
    await server.close();
  }
}

// Run tasks with a fixed number in flight.
export async function pool(items, size, worker) {
  const results = new Array(items.length);
  let next = 0;
  const lanes = Array.from({length: Math.min(size, items.length)}, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await worker(items[i], i);
    }
  });
  await Promise.all(lanes);
  return results;
}
