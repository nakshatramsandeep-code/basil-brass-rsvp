/**
 * Voice studio: record your own narration over the silent demo video.
 *   npm run demo:studio        (then open http://localhost:3400)
 * Serves scripts/voice-studio.html, streams demo/basil-brass-demo-silent.mp4, receives the recording and
 * mixes it into demo/basil-brass-demo-my-voice.mp4 with ffmpeg. Listens on 127.0.0.1 only.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const DEMO = path.resolve(here, "..", "demo");
const PORT = Number(process.env.PORT || 3400);
const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
const F = {
  html: path.join(here, "voice-studio.html"),
  silent: path.join(DEMO, "basil-brass-demo-silent.mp4"),
  timeline: path.join(DEMO, "timeline.json"),
  out: path.join(DEMO, "basil-brass-demo-my-voice.mp4"),
};

function serveFile(req, res, file, type) {
  if (!fs.existsSync(file)) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    return res.end("Not found: " + path.basename(file));
  }
  const { size } = fs.statSync(file);
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
  if (range) {
    const start = range[1] ? parseInt(range[1], 10) : 0;
    const end = Math.min(range[2] ? parseInt(range[2], 10) : size - 1, size - 1);
    if (start >= size || start > end) {
      res.writeHead(416, { "Content-Range": `bytes */${size}` });
      return res.end();
    }
    res.writeHead(206, { "Content-Type": type, "Content-Range": `bytes ${start}-${end}/${size}`, "Accept-Ranges": "bytes", "Content-Length": end - start + 1, "Cache-Control": "no-store" });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { "Content-Type": type, "Content-Length": size, "Accept-Ranges": "bytes", "Cache-Control": "no-store" });
  fs.createReadStream(file).pipe(res);
}

const json = (res, code, body) => {
  res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
};

function save(req, res, url) {
  const offset = Math.max(0, Math.min(5, parseFloat(url.searchParams.get("offset") || "0") || 0));
  const type = (req.headers["content-type"] || "").toLowerCase();
  const ext = type.includes("ogg") ? "ogg" : type.includes("mp4") || type.includes("aac") ? "m4a" : type.includes("wav") ? "wav" : "webm";
  const chunks = [];
  let bytes = 0;
  req.on("data", (c) => {
    bytes += c.length;
    if (bytes > 300 * 1024 * 1024) req.destroy();
    else chunks.push(c);
  });
  req.on("end", () => {
    if (bytes < 2000) return json(res, 400, { ok: false, error: "The recording is empty. Check your microphone and try again." });
    fs.mkdirSync(DEMO, { recursive: true });
    const audio = path.join(DEMO, `my-voice.${ext}`);
    fs.writeFileSync(audio, Buffer.concat(chunks));
    const args = [
      "-y", "-i", F.silent, "-ss", String(offset), "-i", audio,
      "-map", "0:v", "-map", "1:a", "-c:v", "copy",
      "-af", "loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,apad",
      "-c:a", "aac", "-b:a", "160k",
      "-shortest", // audio is padded (apad) so the output always ends exactly when the video ends
      "-movflags", "+faststart", F.out,
    ];
    const p = spawn(FFMPEG, args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("error", () => json(res, 500, { ok: false, error: "ffmpeg was not found. Install it or set FFMPEG_PATH." }));
    p.on("close", (code) => {
      if (code !== 0) return json(res, 500, { ok: false, error: "Mixing failed: " + err.slice(-300) });
      json(res, 200, { ok: true, file: F.out, voice: audio, bytes: fs.statSync(F.out).size });
    });
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", "http://localhost");
  try {
    if (req.method === "POST" && url.pathname === "/save") return save(req, res, url);
    if (url.pathname === "/") return serveFile(req, res, F.html, "text/html; charset=utf-8");
    if (url.pathname === "/video") return serveFile(req, res, F.silent, "video/mp4");
    if (url.pathname === "/timeline.json") return serveFile(req, res, F.timeline, "application/json");
    if (url.pathname === "/final") return serveFile(req, res, F.out, "video/mp4");
    res.writeHead(404);
    res.end("Not found");
  } catch (e) {
    json(res, 500, { ok: false, error: String(e && e.message) });
  }
});

server.listen(PORT, "127.0.0.1", () => {
  const ok = fs.existsSync(F.silent) && fs.existsSync(F.timeline);
  const ff = spawnSync(FFMPEG, ["-version"], { stdio: "ignore" });
  console.log(`\nVoice studio ready:  http://localhost:${PORT}\n`);
  if (!ok) console.log("! demo/basil-brass-demo-silent.mp4 or demo/timeline.json is missing. Run: npm run demo:record\n");
  if (ff.error) console.log("! ffmpeg was not found on PATH; mixing will fail. Set FFMPEG_PATH.\n");
  console.log("Press Ctrl+C to stop.");
});
