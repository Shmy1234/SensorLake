import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

test("changing inputs and failed retries invalidate local results", async () => {
  const html = readFileSync(new URL("src/index.html", import.meta.url), "utf8");
  const controls = {};
  const document = {
    getElementById(id) {
      return controls[id] ??= {
        addEventListener(event, callback) { this[event] = callback; },
      };
    },
  };
  let calls = 0;
  async function invoke(command, args) {
    assert.equal(command, "run_local_demo");
    assert.equal(args.startMs, 2000);
    if (++calls === 2) throw new Error("missing engine");
    return { query_report: { decoded_chunks: [3] } };
  }
  const window = { __TAURI__: { core: { invoke } } };
  runInNewContext(html.split("<script>")[1].split("</script>")[0], { document, window });
  const { seedInput, durationInput, startInput, runLocalBtn, engineOut, engineStatus, pushBtn } = controls;
  seedInput.valueAsNumber = 7;
  durationInput.valueAsNumber = 30;
  startInput.valueAsNumber = 2000;
  const pending = runLocalBtn.click();
  assert.equal(runLocalBtn.disabled, true);
  await pending;
  assert.match(engineOut.textContent, /decoded_chunks/);
  startInput.input();
  assert.doesNotMatch(engineOut.textContent, /decoded_chunks/);
  for (const bad of [NaN, -1, 1.5, 2 ** 53]) {
    seedInput.valueAsNumber = bad;
    await runLocalBtn.click();
    assert.match(engineStatus.textContent, /whole numbers/);
  }
  assert.equal(calls, 1);
  seedInput.valueAsNumber = 7;
  await runLocalBtn.click();
  assert.match(engineStatus.textContent, /missing engine/);
  assert.equal(pushBtn.disabled, true);
  assert.equal(runLocalBtn.disabled, false);
  await runLocalBtn.click();
  assert.match(engineOut.textContent, /decoded_chunks/);
});
