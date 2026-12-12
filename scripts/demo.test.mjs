import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import net from "node:net";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { DemoUsageError, parseDemoArgs, viewerOrigin } from "../demo.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));

function freePort() {
  return new Promise((resolvePort, rejectPort) => {
    const server = net.createServer();
    server.unref();
    server.on("error", rejectPort);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close(() => rejectPort(new Error("Could not allocate loopback port")));
        return;
      }
      const { port } = address;
      server.close((error) => (error ? rejectPort(error) : resolvePort(port)));
    });
  });
}

async function waitForHttp(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return response;
    } catch {
      await new Promise((done) => setTimeout(done, 150));
    }
  }
  throw new Error(`Timed out waiting for ${url}`);
}

test("parseDemoArgs validates flags and port ranges", () => {
  assert.deepEqual(parseDemoArgs([]), {
    viewerOnly: false,
    dataOnly: false,
    noOpen: false,
    help: false,
    port: 5173,
  });
  assert.deepEqual(parseDemoArgs(["--viewer-only", "--no-open", "--port", "5190"]), {
    viewerOnly: true,
    dataOnly: false,
    noOpen: true,
    help: false,
    port: 5190,
  });
  assert.equal(parseDemoArgs(["--port=5191"]).port, 5191);
  assert.throws(() => parseDemoArgs(["--unknown"]), DemoUsageError);
  assert.throws(() => parseDemoArgs(["--viewer-only", "--data-only"]), DemoUsageError);
  assert.throws(() => parseDemoArgs(["--port", "abc"]), DemoUsageError);
  assert.throws(() => parseDemoArgs(["--port", "0"]), DemoUsageError);
  assert.throws(() => parseDemoArgs(["--port", "70000"]), DemoUsageError);
});

test("demo.mjs CLI exits with code 2 on invalid flags and 0 on --help", () => {
  const help = spawnSync(process.execPath, ["demo.mjs", "--help"], { cwd: root, encoding: "utf8" });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage: node demo\.mjs/);

  for (const args of [
    ["demo.mjs", "--bad-flag"],
    ["demo.mjs", "--viewer-only", "--data-only"],
    ["demo.mjs", "--port", "not-a-number"],
  ]) {
    const result = spawnSync(process.execPath, args, { cwd: root, encoding: "utf8" });
    assert.equal(result.status, 2);
    assert.ok(result.stderr.length > 0);
  }
});

test("demo.mjs --viewer-only --no-open serves HTTP 200 for dashboard and demo JSON", async () => {
  const port = await freePort();
  const origin = viewerOrigin(port);
  const child = spawn(
    process.execPath,
    ["demo.mjs", "--viewer-only", "--no-open", "--port", String(port)],
    { cwd: root, stdio: "pipe" },
  );
  try {
    const indexResponse = await waitForHttp(origin);
    assert.equal(indexResponse.status, 200);
    const html = await indexResponse.text();
    assert.match(html, /SensorLake viewer/i);

    for (const fixture of ["/data/overview.json", "/data/bench.json", "/data/reference.json", "/data/replay.json"]) {
      const response = await fetch(new URL(fixture, origin));
      assert.equal(response.status, 200, `expected 200 for ${fixture}`);
      const payload = await response.json();
      assert.equal(typeof payload, "object");
      assert.notEqual(payload, null);
    }
  } finally {
    child.kill();
    await new Promise((done) => child.once("exit", done));
  }
});

test("README and docs/demo-results.md match viewer/public/data/bench.json exactly", () => {
  const bench = JSON.parse(readFileSync(new URL("../viewer/public/data/bench.json", import.meta.url), "utf8"));
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const report = readFileSync(new URL("../docs/demo-results.md", import.meta.url), "utf8");

  const sample = bench.cases.find((entry) => entry.window_s === 2);
  const full = bench.cases.at(-1);
  assert.ok(sample, "expected a 2.0 s benchmark case");
  assert.ok(full, "expected a near-full benchmark case");

  for (const entry of [sample, full]) {
    const share = `${((entry.indexed.io.bytes_decompressed / entry.naive.io.bytes_decompressed) * 100).toFixed(2)}%`;
    const row = `| Measured on generated data | ${entry.window_s.toFixed(1)} s | ${entry.indexed.latency_ms.median.toFixed(3)} ms | ${entry.naive.latency_ms.median.toFixed(3)} ms | ${share} | ${entry.identical ? "yes" : "NO"} |`;
    assert.ok(readme.includes(row), `README missing measured row: ${row}`);
  }

  assert.ok(readme.includes(`Seed ${bench.seed}, generated ${bench.duration_s} s recording, ${bench.environment.repeats_per_case} timed repeats per case.`));

  for (const entry of bench.cases) {
    const share = `${((entry.indexed.io.bytes_decompressed / entry.naive.io.bytes_decompressed) * 100).toFixed(2)}%`;
    const row = `| ${entry.window_s.toFixed(1)} | ${entry.start_s.toFixed(3)} | ${entry.indexed.latency_ms.median.toFixed(3)} | ${entry.naive.latency_ms.median.toFixed(3)} | ${share} | ${entry.identical ? "yes" : "NO"} |`;
    assert.ok(report.includes(row), `docs/demo-results.md missing measured row: ${row}`);
  }
});
