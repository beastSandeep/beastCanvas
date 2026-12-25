import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const ROOT = path.resolve(import.meta.dirname, "..");
const PLAYGROUND = path.join(ROOT, "playground");
const REF_VIDEO = path.join(ROOT, "refrence.mp4");
const OUT_DIR = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(ROOT, ".tmp-capture");

const TIMES = [0.25, 1.0, 2.0, 2.8, 3.0, 3.62, 4.0, 4.5];
const PORT = 5197;
const CDP_PORT = 9337;

const EDGE_PATHS = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
];

function findBrowser() {
  for (const p of EDGE_PATHS) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error("No Chromium/Edge executable found.");
}

async function waitForHttp(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function extractRefFrames(refDir) {
  fs.mkdirSync(refDir, { recursive: true });
  for (const t of TIMES) {
    const out = path.join(refDir, `ref_t${t.toFixed(2)}.png`);
    execFileSync(
      "ffmpeg",
      ["-y", "-loglevel", "error", "-ss", String(t), "-i", REF_VIDEO, "-frames:v", "1", "-vf", "scale=960:540", out],
      { stdio: "inherit" },
    );
  }
  console.log(`Extracted ${TIMES.length} reference frames to ${refDir}`);
}

async function main() {
  const renDir = path.join(OUT_DIR, "rendered");
  const refDir = path.join(OUT_DIR, "reference");
  fs.mkdirSync(renDir, { recursive: true });
  fs.mkdirSync(refDir, { recursive: true });

  if (fs.existsSync(REF_VIDEO) && !process.argv.includes("--skip-ref")) {
    extractRefFrames(refDir);
  }

  const vite = spawn(
    process.platform === "win32" ? "cmd.exe" : "npx",
    process.platform === "win32"
      ? ["/c", "npx", "vite", "--port", String(PORT), "--strictPort"]
      : ["vite", "--port", String(PORT), "--strictPort"],
    { cwd: PLAYGROUND, stdio: ["ignore", "pipe", "pipe"] },
  );
  vite.stderr.on("data", (d) => {
    const s = d.toString();
    if (s.includes("Error")) process.stderr.write(s);
  });

  const browserPath = findBrowser();
  const userDataDir = path.join(OUT_DIR, "browser-profile");
  fs.mkdirSync(userDataDir, { recursive: true });

  const browser = spawn(
    browserPath,
    [
      "--headless=new",
      "--disable-gpu-sandbox",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-sync",
      "--disable-features=msSyncConsentDialog,msEdgeFRE",
      "--enable-webgl",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--ignore-gpu-blocklist",
      "--window-size=1280,800",
      `--user-data-dir=${userDataDir}`,
      `--remote-debugging-port=${CDP_PORT}`,
      `http://localhost:${PORT}/capture.html`,
    ],
    { stdio: "ignore" },
  );

  try {
    console.log("Waiting for Vite...");
    await waitForHttp(`http://localhost:${PORT}/capture.html`, 25000);
    console.log("Vite ready. Waiting for CDP...");
    let page = null;
    const targetWaitStart = Date.now();
    while (Date.now() - targetWaitStart < 15000) {
      const listRes = await waitForHttp(`http://127.0.0.1:${CDP_PORT}/json/list`, 20000);
      const targets = await listRes.json();
      page = targets.find((t) => t.type === "page" && t.url.includes("capture.html")) ?? null;
      if (page?.webSocketDebuggerUrl) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    if (!page?.webSocketDebuggerUrl) {
      throw new Error("No CDP capture.html page target found.");
    }
    console.log("CDP connected:", page.url);

    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener("error", reject, { once: true });
    });

    let msgId = 0;
    const pending = new Map();
    const consoleErrors = [];

    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.method === "Runtime.consoleAPICalled" && msg.params?.type === "error") {
        consoleErrors.push(msg.params.args?.map((a) => a.value ?? a.description).join(" "));
      } else if (msg.method === "Runtime.exceptionThrown") {
        consoleErrors.push(msg.params?.exceptionDetails?.text ?? "exception");
      } else if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });

    const cdp = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = ++msgId;
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });

    await cdp("Runtime.enable");
    await cdp("Page.enable");

    const evalJs = async (expression) => {
      const res = await cdp("Runtime.evaluate", {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (res.exceptionDetails) {
        throw new Error(res.exceptionDetails.text + ": " + (res.exceptionDetails.exception?.description ?? ""));
      }
      return res.result?.value;
    };

    // Wait for __captureReady
    const start = Date.now();
    while (Date.now() - start < 25000) {
      const ready = await evalJs("Boolean(window.__captureReady)");
      if (ready) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    const isReady = await evalJs("Boolean(window.__captureReady)");
    if (!isReady) throw new Error("Capture page did not become ready in time.");

    // Give initial WebGL shader compilation a brief moment
    await new Promise((r) => setTimeout(r, 400));

    for (const t of TIMES) {
      const frame = await evalJs(`window.__captureAt(${t})`);
      const b64 = frame.dataUrl.replace(/^data:image\/png;base64,/, "");
      const outPath = path.join(renDir, `ren_t${t.toFixed(2)}.png`);
      fs.writeFileSync(outPath, Buffer.from(b64, "base64"));
      console.log(`Captured t=${t.toFixed(2)}s (${frame.width}x${frame.height}) -> ${outPath}`);
    }

    if (consoleErrors.length) {
      console.log("Browser console errors:");
      for (const e of consoleErrors) console.log("  !", e);
    } else {
      console.log("No browser console errors.");
    }

    ws.close();
  } finally {
    const killTree = (proc) => {
      if (!proc?.pid) return;
      try {
        if (process.platform === "win32") {
          execFileSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
        } else {
          proc.kill("SIGKILL");
        }
      } catch {}
    };
    killTree(browser);
    killTree(vite);
  }
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
