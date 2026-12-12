import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";
import { writeReplay } from "./scripts/demo-replay.mjs";

const root = fileURLToPath(new URL(".", import.meta.url));
const data = join(root, "viewer/public/data");
const work = join(root, "artifacts/demo");
const binary = join(root, `target/release/sensorlake${process.platform === "win32" ? ".exe" : ""}`);
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const usage = "Usage: node demo.mjs [--viewer-only | --data-only] [--no-open] [--port <1-65535>] [--help]";

export class DemoUsageError extends Error {}

function parsePort(raw) {
  if (raw === undefined || !/^\d+$/.test(raw)) {
    throw new DemoUsageError(`Invalid --port value: ${raw ?? "(missing)"}. Expected an integer 1..65535.`);
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new DemoUsageError(`Port out of range: ${raw}. Expected 1..65535.`);
  }
  return value;
}

export function parseDemoArgs(argv) {
  const options = { viewerOnly: false, dataOnly: false, noOpen: false, help: false, port: 5173 };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--viewer-only") options.viewerOnly = true;
    else if (arg === "--data-only") options.dataOnly = true;
    else if (arg === "--no-open") options.noOpen = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--port") {
      options.port = parsePort(argv[index + 1]);
      index += 1;
    } else if (arg.startsWith("--port=")) {
      options.port = parsePort(arg.slice("--port=".length));
    } else {
      throw new DemoUsageError(`Unknown argument: ${arg}. ${usage}`);
    }
  }
  if (options.viewerOnly && options.dataOnly) {
    throw new DemoUsageError(`Cannot combine --viewer-only and --data-only. ${usage}`);
  }
  return options;
}

export function viewerOrigin(port) {
  return ["http:", "", `127.0.0.1:${port}`].join("/");
}

function run(command, args, cwd = root) {
  const result = spawnSync(command, args, { cwd, stdio: "inherit", shell: command === "npm.cmd" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} failed with exit code ${result.status}`);
}

function generate() {
  mkdirSync(data, { recursive: true });
  mkdirSync(work, { recursive: true });
  run("cargo", ["build", "--release", "--locked", "-p", "sensorlake-cli"]);
  const recording = join(work, "seed7.mcap");
  const truthPath = join(work, "truth.json");
  run(binary, ["generate", "--seed", "7", "--duration-s", "60", "--out", recording, "--truth", truthPath]);
  run(binary, ["index", recording]);
  run(binary, ["inspect", recording, "--truth", truthPath, "--out", join(data, "overview.json")]);
  const truth = JSON.parse(readFileSync(truthPath, "utf8"));
  const start = Math.floor((truth.topics["/camera"].dropouts_ns[0][0] - truth.start_ns - 200_000_000) / 100_000_000) * 100_000_000;
  const spec = { start_ns: truth.start_ns + start, period_ns: 100_000_000, count: 20,
    topics: Object.entries(truth.topics).map(([topic, entry]) => ({ topic, method: topic === "/imu" ? "linear" : "nearest",
      tolerance_ns: (topic === "/imu" ? 20 : topic === "/lidar" ? 60 : 40) * 1_000_000, offset_ns: -entry.skew_ns })) };
  const query = join(work, "query.json");
  const reportPath = join(work, "report.json");
  writeFileSync(query, JSON.stringify(spec));
  run(binary, ["query", recording, "--spec", query, "--out", join(work, "result.arrow"), "--report", reportPath]);
  const report = JSON.parse(readFileSync(reportPath, "utf8"));
  writeFileSync(join(data, "reference.json"), JSON.stringify({ spec: { ...spec, start_ns: start }, report }, null, 2));
  writeReplay({
    overview: JSON.parse(readFileSync(join(data, "overview.json"), "utf8")),
    topics: spec.topics,
    work,
    output: join(data, "replay.json"),
    query: (specPath, arrowPath, tracePath) => run(binary, [
      "query", recording, "--spec", specPath, "--out", arrowPath, "--report", tracePath, "--include-chunks",
    ]),
  });
  run(binary, ["bench", "--seed", "7", "--duration-s", "60", "--repeats", "30", "--positions", "3",
    "--work-dir", work, "--out", join(data, "bench.json")]);
  run(process.execPath, ["scripts/demo-results.mjs"]);
}

function openBrowser(url) {
  const [command, args] = process.platform === "win32" ? ["rundll32.exe", ["url.dll,FileProtocolHandler", url]]
    : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  const child = spawn(command, args, { stdio: "ignore", windowsHide: true });
  child.on("error", () => console.log(`Open ${url} in your browser.`));
  child.unref();
}

async function serve(options) {
  if (!existsSync(join(root, "viewer/node_modules/vite/package.json"))) run(npm, ["ci"], join(root, "viewer"));
  const { createServer } = await import("./viewer/node_modules/vite/dist/node/index.js");
  const server = await createServer({
    root: join(root, "viewer"),
    server: { host: "127.0.0.1", port: options.port, strictPort: true },
  });
  await server.listen();
  server.printUrls();
  const shutdown = () => {
    server.close().finally(() => process.exit(0));
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  if (!options.noOpen) openBrowser(viewerOrigin(options.port));
}

async function main() {
  const options = parseDemoArgs(process.argv.slice(2));
  if (options.help) {
    console.log(usage);
    return;
  }
  if (!options.viewerOnly) generate();
  if (!options.dataOnly) await serve(options);
}

const isEntrypoint = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isEntrypoint) {
  main().catch((error) => {
    if (error instanceof DemoUsageError) {
      console.error(error.message);
      process.exitCode = 2;
      return;
    }
    console.error(`Demo failed: ${error.message}`);
    console.error("Prerequisites: Rust and Node.js. See README.md for the demo and verification commands.");
    process.exitCode = 1;
  });
}
