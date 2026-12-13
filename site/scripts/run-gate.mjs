import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const PORT = 3015;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const SITE_DIR = path.resolve(import.meta.dirname, "..");

async function waitForServer(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        return;
      }
    } catch {
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`server did not become ready at ${url}`);
}

const env = {
  ...process.env,
  BETTER_AUTH_URL: BASE_URL,
  PLAYWRIGHT_BASE_URL: BASE_URL,
};

const isWin = process.platform === "win32";
const nextBin = path.join(SITE_DIR, "node_modules", ".bin", isWin ? "next.cmd" : "next");
const pwBin = path.join(SITE_DIR, "node_modules", ".bin", isWin ? "playwright.cmd" : "playwright");

const server = spawn(nextBin, ["start", "-p", String(PORT)], {
  cwd: SITE_DIR,
  env,
  stdio: "ignore",
  shell: isWin,
});

let exitCode = 0;
try {
  await waitForServer(BASE_URL, 25000);
  const pw = spawnSync(pwBin, ["test", "--reporter=list"], {
    cwd: SITE_DIR,
    env,
    stdio: "inherit",
    shell: isWin,
  });
  if (pw.status !== 0) {
    exitCode = pw.status ?? 1;
  }

  const lhOut = path.join(SITE_DIR, ".local", "lh.json");
  fs.mkdirSync(path.dirname(lhOut), { recursive: true });
  const lh = spawnSync(
    isWin ? "npx.cmd" : "npx",
    [
      "--yes",
      "lighthouse",
      BASE_URL,
      "--only-categories=performance,accessibility",
      "--chrome-flags=--headless=new --no-sandbox",
      "--output=json",
      `--output-path=${lhOut}`,
      "--quiet",
    ],
    {
      cwd: SITE_DIR,
      env,
      stdio: "inherit",
      shell: isWin,
    },
  );
  if (fs.existsSync(lhOut)) {
    const report = JSON.parse(fs.readFileSync(lhOut, "utf8"));
    const perf = Math.round((report.categories?.performance?.score ?? 0) * 100);
    const a11y = Math.round((report.categories?.accessibility?.score ?? 0) * 100);
    console.log(`LIGHTHOUSE performance=${perf} accessibility=${a11y}`);
    if (perf < 90 || a11y < 90) {
      exitCode = 1;
    }
  } else if (lh.status !== 0) {
    exitCode = lh.status ?? 1;
  }
} finally {
  if (isWin && server.pid) {
    spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    server.kill("SIGTERM");
  }
}

process.exit(exitCode);
