import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const ROOT = path.resolve(import.meta.dirname, "..");
const PLAYGROUND = path.join(ROOT, "playground");
const REF_VIDEO = path.join(ROOT, "refrence.mp4");
const OUT_DIR = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(ROOT, ".tmp-compare");

// Full 5.0s coverage across every choreography beat
const TIMES = [
  0.0, 0.25, 0.5, 0.75, 1.0, 1.25, 1.6, 2.0, 2.4,
  2.65, 2.8, 3.0, 3.3, 3.55, 3.65, 3.75, 4.0, 4.5,
];
const W = 640;
const H = 360;
const PORT = 5199;
const CDP_PORT = 9339;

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

async function waitForHttp(url, timeoutMs = 25000) {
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
    if (fs.existsSync(out) && process.argv.includes("--skip-ref")) continue;
    execFileSync(
      "ffmpeg",
      ["-y", "-loglevel", "error", "-ss", String(t), "-i", REF_VIDEO, "-frames:v", "1", "-vf", `scale=${W}:${H}`, out],
      { stdio: "inherit" },
    );
  }
}

function computeFrameMetrics(refPath, renPath) {
  const rawRef = execFileSync("ffmpeg", ["-loglevel", "error", "-i", refPath, "-vf", `scale=${W}:${H}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 10 * 1024 * 1024 });
  const rawRen = execFileSync("ffmpeg", ["-loglevel", "error", "-i", renPath, "-vf", `scale=${W}:${H}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 10 * 1024 * 1024 });
  const len = Math.min(rawRef.length, rawRen.length);
  let sumSq = 0;
  let sumAbs = 0;
  for (let i = 0; i < len; i++) {
    const d = rawRef[i] - rawRen[i];
    sumSq += d * d;
    sumAbs += Math.abs(d);
  }
  const mse = sumSq / len;
  const rmse = Math.sqrt(mse);
  const mae = sumAbs / len;
  const similarity = Math.max(0, 100 * (1 - mae / 255));
  return { rmse, mae, similarity };
}

function buildSideBySideSheet(pairs, outPath) {
  if (pairs.length === 0) return;
  const inputs = [];
  const filters = [];
  pairs.forEach(({ refPath, renPath }, i) => {
    inputs.push("-i", refPath, "-i", renPath);
    filters.push(`[${i * 2}:v]scale=480:270[l${i}];[${i * 2 + 1}:v]scale=480:270[r${i}];[l${i}][r${i}]hstack=inputs=2[row${i}]`);
  });
  if (pairs.length === 1) {
    filters.push("[row0]copy[out]");
  } else {
    filters.push(`${pairs.map((_, i) => `[row${i}]`).join("")}vstack=inputs=${pairs.length}[out]`);
  }
  execFileSync(
    "ffmpeg",
    ["-y", "-loglevel", "error", ...inputs, "-filter_complex", filters.join(";"), "-map", "[out]", outPath],
    { stdio: "inherit" },
  );
}

async function main() {
  const refDir = path.join(OUT_DIR, "reference");
  const renDir = path.join(OUT_DIR, "rendered");
  const sheetDir = path.join(OUT_DIR, "sheets");
  fs.mkdirSync(refDir, { recursive: true });
  fs.mkdirSync(renDir, { recursive: true });
  fs.mkdirSync(sheetDir, { recursive: true });

  extractRefFrames(refDir);

  const vite = spawn(
    process.platform === "win32" ? "cmd.exe" : "npx",
    process.platform === "win32"
      ? ["/c", "npx", "vite", "--port", String(PORT), "--strictPort"]
      : ["vite", "--port", String(PORT), "--strictPort"],
    { cwd: PLAYGROUND, stdio: "ignore" },
  );

  const userDataDir = path.join(OUT_DIR, "browser-profile");
  fs.mkdirSync(userDataDir, { recursive: true });
  const browser = spawn(
    findBrowser(),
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

  const results = [];
  try {
    await waitForHttp(`http://localhost:${PORT}/capture.html`, 25000);
    let page = null;
    const startT = Date.now();
    while (Date.now() - startT < 15000) {
      const listRes = await waitForHttp(`http://127.0.0.1:${CDP_PORT}/json/list`, 20000);
      const targets = await listRes.json();
      page = targets.find((t) => t.type === "page" && t.url.includes("capture.html")) ?? null;
      if (page?.webSocketDebuggerUrl) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    if (!page?.webSocketDebuggerUrl) throw new Error("No CDP capture.html page target found.");

    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      ws.addEventListener("open", res, { once: true });
      ws.addEventListener("error", rej, { once: true });
    });

    let msgId = 0;
    const pending = new Map();
    const consoleErrors = [];
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.method === "Runtime.consoleAPICalled" && msg.params?.type === "error") {
        consoleErrors.push(msg.params.args?.map((a) => a.value ?? a.description).join(" "));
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

    const evalJs = async (expression) => {
      const res = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (res.exceptionDetails) throw new Error(res.exceptionDetails.text);
      return res.result?.value;
    };
    for (let i = 0; i < 80; i++) {
      if (await evalJs("Boolean(window.__captureReady)")) break;
      await new Promise((r) => setTimeout(r, 200));
    }

    for (const t of TIMES) {
      const frame = await evalJs(`window.__captureAt(${t})`);
      const b64 = frame.dataUrl.replace(/^data:image\/png;base64,/, "");
      const renPath = path.join(renDir, `ren_t${t.toFixed(2)}.png`);
      const refPath = path.join(refDir, `ref_t${t.toFixed(2)}.png`);
      fs.writeFileSync(renPath, Buffer.from(b64, "base64"));
      const m = computeFrameMetrics(refPath, renPath);
      results.push({ t, refPath, renPath, ...m });
    }
    ws.close();

    // Print table
    let totalSim = 0;
    console.log("TIME   | SIMILARITY | RMSE   | MAE");
    console.log("-------+------------+--------+-------");
    for (const r of results) {
      totalSim += r.similarity;
      console.log(
        `${r.t.toFixed(2).padStart(5)}s | ${r.similarity.toFixed(2).padStart(9)}% | ${r.rmse.toFixed(2).padStart(6)} | ${r.mae.toFixed(2).padStart(5)}`,
      );
    }
    console.log("-------+------------+--------+-------");
    console.log(`AVG    | ${(totalSim / results.length).toFixed(2).padStart(9)}%`);
    if (consoleErrors.length) console.log("Console errors:", consoleErrors);

    // Build 3 side-by-side contact sheets (6 rows each)
    for (let s = 0; s < Math.ceil(results.length / 6); s++) {
      const slice = results.slice(s * 6, (s + 1) * 6);
      const out = path.join(sheetDir, `sheet_${s + 1}.png`);
      buildSideBySideSheet(slice, out);
      console.log("Wrote sheet:", out);
    }
  } finally {
    const killTree = (proc) => {
      if (!proc?.pid) return;
      try {
        if (process.platform === "win32") execFileSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" });
        else proc.kill("SIGKILL");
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
