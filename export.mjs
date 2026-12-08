/* Export the film to MP4: drives headless Chrome over the DevTools protocol, renders each frame with
   FILM.render(t), screenshots it and pipes the frames into ffmpeg (the binary bundled with imageio-ffmpeg).
   Needs the local server running: node serve.mjs (port 3120).
   Usage: node export.mjs [story|post|showcase] [fps]   ->  exports/ai-wrapped-<format>.mp4 (or the folder in AIW_OUT)
   showcase is the 16:9 LinkedIn layout (showcase.html): the Summary card and the whole film in two phones. */
import { spawn } from "node:child_process";
import os from "node:os";
import fs from "node:fs";
const FORMAT = process.argv[2] || "story", FPS = +(process.argv[3] || 30);
const SHOWCASE = FORMAT === "showcase";
const Wd = SHOWCASE ? 1920 : 1080, H = SHOWCASE ? 1080 : FORMAT === "story" ? 1920 : 1350, PORT = SHOWCASE ? 9334 : 9333;
const API = SHOWCASE ? "SHOW" : "FILM";
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const FFMPEG = os.homedir() + "/Library/Python/3.9/lib/python/site-packages/imageio_ffmpeg/binaries/ffmpeg-macos-aarch64-v7.1";
const BASE = process.env.AIW_BASE || "http://localhost:3120";        // the local server (node serve.mjs)
const URL = SHOWCASE ? `${BASE}/showcase.html?t=0` : `${BASE}/cards/index.html?format=${FORMAT}&play&t=0`;
import path from "node:path";
const DIR = process.env.AIW_OUT ? path.resolve(process.env.AIW_OUT) : new globalThis.URL("./exports/", import.meta.url).pathname;   // git-ignored
fs.mkdirSync(DIR, { recursive: true });
const OUT = path.join(DIR, "ai-wrapped-" + FORMAT + ".mp4");

const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
  "--hide-scrollbars", "--force-device-scale-factor=1", `--window-size=${Wd},${H}`, `--user-data-dir=${os.tmpdir()}/aiw-export-${FORMAT}`, URL], { stdio: "ignore" });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let target;
for (let k = 0; k < 50 && !target; k++) {
  await sleep(300);
  try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === "page" && t.url.includes(SHOWCASE ? "showcase.html" : "index.html")); } catch {}
}
if (!target) { chrome.kill(); throw new Error("Chrome did not start"); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener("open", r, { once: true }));
let id = 0; const waiting = new Map();
ws.addEventListener("message", e => { const m = JSON.parse(e.data); if (waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } });
const send = (method, params = {}) => new Promise(r => { const i = ++id; waiting.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async expr => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;

await send("Emulation.setDeviceMetricsOverride", { width: Wd, height: H, deviceScaleFactor: 1, mobile: false });
for (let k = 0; k < 100 && !(await evaluate("document.body.dataset.ready === '1'")); k++) await sleep(200);
const total = await evaluate(`${API}.total`);
const SECONDS = process.env.AIW_SECONDS ? parseFloat(process.env.AIW_SECONDS) : total;   // AIW_SECONDS=10 exports a short test clip
const frames = Math.round(Math.min(SECONDS, total) * FPS);
const ff = spawn(FFMPEG, ["-y", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
  "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "26", "-preset", "slow", "-movflags", "+faststart", OUT], { stdio: ["pipe", "ignore", "inherit"] });
const t0 = Date.now();
for (let f = 0; f < frames; f++) {
  await evaluate(`new Promise(r => { ${API}.render(${f / FPS}); requestAnimationFrame(() => requestAnimationFrame(r)); })`);
  const shot = await send("Page.captureScreenshot", { format: "jpeg", quality: 94 });
  if (!ff.stdin.write(Buffer.from(shot.result.data, "base64"))) await new Promise(r => ff.stdin.once("drain", r));
  if (f % 150 === 0) console.log(`frame ${f}/${frames}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
ff.stdin.end(); await new Promise(r => ff.on("close", r));
ws.close(); chrome.kill();
console.log("wrote", OUT, `${total.toFixed(1)}s at ${FPS}fps`);
