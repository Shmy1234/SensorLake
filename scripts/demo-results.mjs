import { readFileSync, writeFileSync } from "node:fs";

const bench = JSON.parse(readFileSync(new URL("../viewer/public/data/bench.json", import.meta.url), "utf8"));
const rows = bench.cases.map((entry) => {
  const fraction = entry.indexed.io.bytes_decompressed / entry.naive.io.bytes_decompressed;
  return `| ${entry.window_s.toFixed(1)} | ${entry.start_s.toFixed(3)} | ${entry.indexed.latency_ms.median.toFixed(3)} | ${entry.naive.latency_ms.median.toFixed(3)} | ${(fraction * 100).toFixed(2)}% | ${entry.identical ? "yes" : "NO"} |`;
});
const environment = bench.environment;
const text = `# Demo measurements\n\nMeasured on generated data: seed ${bench.seed}, ${bench.duration_s} s. ${environment.os}/${environment.arch}, ${environment.logical_cpus} logical CPUs, ${environment.build} build. ${environment.repeats_per_case} timed repeats per case; ${environment.cache}. Latencies include query planning and decoding, excluding Arrow file serialization.\n\n| Window (s) | Start (s) | Indexed median (ms) | Full scan median (ms) | Decompressed vs full scan | Identical table and topic report |\n|---|---|---|---|---|---|\n${rows.join("\n")}\n\nAll values are measured by the Rust CLI; fractions are derived from measured I/O counters. This is a single-seed demonstration, not the full evaluation protocol in docs/spec.md. The baseline shares alignment logic with the indexed engine; independent correctness belongs to the Python acceptance suite. Regenerate with \`node demo.mjs --data-only\`. Raw distributions, I/O counters, alignment errors and environment: [bench.json](../viewer/public/data/bench.json).\n`;
writeFileSync(new URL("../docs/demo-results.md", import.meta.url), text);
console.log(text);
const readmeUrl = new URL("../README.md", import.meta.url);
const readme = readFileSync(readmeUrl, "utf8");
const sample = bench.cases.find((entry) => entry.window_s === 2);
const full = bench.cases.at(-1);
const summaryRows = [sample, full].filter(Boolean).map((entry) => `| Measured on generated data | ${entry.window_s.toFixed(1)} s | ${entry.indexed.latency_ms.median.toFixed(3)} ms | ${entry.naive.latency_ms.median.toFixed(3)} ms | ${(entry.indexed.io.bytes_decompressed / entry.naive.io.bytes_decompressed * 100).toFixed(2)}% | ${entry.identical ? "yes" : "NO"} |`);
const summary = `<!-- demo-results:start -->\n${environment.os}/${environment.arch}, ${environment.logical_cpus} logical CPUs, ${environment.build} build, warm cache. Seed ${bench.seed}, generated ${bench.duration_s} s recording, ${environment.repeats_per_case} timed repeats per case.\n\n| Evidence | Window | Indexed median | Full scan median | Decompressed vs full scan | Identical output |\n|---|---|---|---|---|---|\n${summaryRows.join("\n")}\n<!-- demo-results:end -->`;
writeFileSync(readmeUrl, readme.replace(/<!-- demo-results:start -->[\s\S]*?<!-- demo-results:end -->/, summary));
