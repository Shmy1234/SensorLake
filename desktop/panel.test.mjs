import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

function panel(invoke) {
  const html = readFileSync(new URL("src/index.html", import.meta.url), "utf8");
  const controls = {};
  const document = {
    getElementById(id) {
      return controls[id] ??= {
        addEventListener(event, callback) { this[event] = callback; },
      };
    },
  };
  const window = { __TAURI__: { core: { invoke } } };
  runInNewContext(html.split("<script>")[1].split("</script>")[0], { document, window, URL });
  controls.siteUrl.value = "https://one.test";
  controls.webFrame.removeAttribute = () => {};
  controls.seedInput.valueAsNumber = 7;
  controls.durationInput.valueAsNumber = 30;
  controls.startInput.valueAsNumber = 2000;
  return controls;
}

test("changing inputs and failed retries invalidate local results", async () => {
  let calls = 0;
  async function invoke(command, args) {
    assert.equal(command, "run_local_demo");
    assert.equal(args.startMs, 2000);
    if (++calls === 2) throw new Error("missing engine");
    return { query_report: { decoded_chunks: [3] } };
  }
  const { seedInput, startInput, runLocalBtn, engineOut, engineStatus, pushBtn } = panel(invoke);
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

const code = { deviceCode: "fixture-code", userCode: "TEST" };
const approved = { status: "approved", accessToken: "fixture-session" };

function account() {
  const calls = [];
  const replies = {
    request_device_code: code,
    poll_device_code: approved,
    run_local_demo: { query_report: { rows: 10 } },
  };
  const ui = panel(async (command, args) => {
    calls.push({ command, args });
    return replies[command];
  });
  function edit(value) {
    ui.siteUrl.value = value;
    ui.siteUrl.input();
  }
  return { ...ui, calls, replies, edit };
}

test("equivalent origins preserve approval and changed destinations revoke it", async () => {
  const ui = account();
  await ui.runLocalBtn.click();
  await ui.deviceCodeBtn.click();
  ui.edit(" HTTPS://ONE.test:443/ ");
  await ui.pollCodeBtn.click();
  assert.equal(ui.pollCodeBtn.disabled, true);
  assert.equal(ui.pushBtn.disabled, false);
  await ui.pushBtn.click();
  assert.equal(ui.calls.at(-1).args.siteUrl, "https://one.test");
  assert.equal(ui.calls.at(-1).args.accessToken, approved.accessToken);
  ui.edit("https://one.test:444");
  ui.edit("https://one.test");
  await ui.pushBtn.click();
  assert.equal(ui.calls.length, 4);
  assert.equal(ui.pushBtn.disabled, true);
  assert.match(ui.engineOut.textContent, /rows/);
});

test("actions recheck the origin even without an input event", async () => {
  const ui = account();
  await ui.deviceCodeBtn.click();
  ui.siteUrl.value = "https://two.test";
  await ui.pollCodeBtn.click();
  assert.equal(ui.calls.length, 1);
  await ui.runLocalBtn.click();
  await ui.deviceCodeBtn.click();
  await ui.pollCodeBtn.click();
  ui.siteUrl.value = "https://one.test";
  await ui.pushBtn.click();
  assert.equal(ui.calls.length, 4);
  assert.equal(ui.pushBtn.disabled, true);
});

test("late approval cannot replace a new attempt after switching away and back", async () => {
  const ui = account();
  await ui.runLocalBtn.click();
  await ui.deviceCodeBtn.click();
  const late = Promise.withResolvers();
  ui.replies.poll_device_code = late.promise;
  const poll = ui.pollCodeBtn.click();
  ui.edit("https://two.test");
  ui.edit("https://one.test");
  await ui.deviceCodeBtn.click();
  late.resolve(approved);
  await poll;
  assert.equal(ui.pushBtn.disabled, true);
  assert.match(ui.deviceStatus.textContent, /TEST/);
  ui.replies.poll_device_code = approved;
  await ui.pollCodeBtn.click();
  assert.equal(ui.pushBtn.disabled, false);
});

test("cancel and retry ignore stale code and push responses", async () => {
  const ui = account();
  const late = Promise.withResolvers();
  ui.replies.request_device_code = late.promise;
  const request = ui.deviceCodeBtn.click();
  ui.cancelBtn.click();
  late.resolve(code);
  await request;
  assert.equal(ui.pollCodeBtn.disabled, true);
  ui.replies.request_device_code = code;
  await ui.deviceCodeBtn.click();
  await ui.pollCodeBtn.click();
  await ui.runLocalBtn.click();
  const push = Promise.withResolvers();
  ui.replies.push_to_library = push.promise;
  const sending = ui.pushBtn.click();
  await ui.deviceCodeBtn.click();
  push.reject(new Error("fixture-session"));
  await sending;
  assert.match(ui.deviceStatus.textContent, /TEST/);
  assert.equal(ui.pushBtn.disabled, true);
  assert.equal(ui.pollCodeBtn.disabled, false);
});

test("pending and transient failures allow retry, expiry requires a new code", async () => {
  const ui = account();
  await ui.deviceCodeBtn.click();
  for (const pending of [true, false]) {
    ui.replies.poll_device_code = pending ? { status: "pending" } : Promise.reject("fixture-code");
    await ui.pollCodeBtn.click();
    assert.equal(ui.pollCodeBtn.disabled, false);
    assert.match(ui.deviceStatus.textContent, /TEST/);
    assert.doesNotMatch(ui.deviceStatus.textContent, /fixture-code/);
  }
  ui.replies.poll_device_code = { status: "expired" };
  await ui.pollCodeBtn.click();
  assert.equal(ui.pollCodeBtn.disabled, true);
  await ui.deviceCodeBtn.click();
  ui.replies.poll_device_code = approved;
  await ui.pollCodeBtn.click();
  ui.cancelBtn.click();
  await ui.runLocalBtn.click();
  assert.equal(ui.pushBtn.disabled, true);
});

test("invalid sites cannot load or request a code and leave local queries usable", async () => {
  const ui = account();
  for (const value of ["javascript:void(0)", "https://user@one.test", "https://one.test/path", "http://one.test", ""]) {
    ui.edit(value);
    ui.loadSiteBtn.click();
    await ui.deviceCodeBtn.click();
  }
  assert.equal(ui.webFrame.src, undefined);
  await ui.runLocalBtn.click();
  assert.deepEqual(ui.calls.map(call => call.command), ["run_local_demo"]);
});

test("a rejected session and a failed replacement both require fresh approval", async () => {
  const ui = account();
  ui.edit("http://127.0.0.1:3000/");
  ui.loadSiteBtn.click();
  await ui.runLocalBtn.click();
  await ui.deviceCodeBtn.click();
  await ui.pollCodeBtn.click();
  ui.replies.push_to_library = Promise.reject("session-ended");
  await ui.pushBtn.click();
  assert.equal(ui.pushBtn.disabled, true);
  await ui.deviceCodeBtn.click();
  await ui.pollCodeBtn.click();
  assert.equal(ui.pushBtn.disabled, false);
  ui.replies.request_device_code = Promise.reject("fixture-code");
  await ui.deviceCodeBtn.click();
  assert.equal(ui.pushBtn.disabled, true);
  assert.equal(ui.pollCodeBtn.disabled, true);
  assert.doesNotMatch(ui.deviceStatus.textContent, /fixture/);
  ui.edit("https://two.test");
  assert.equal(ui.webFrame.src, "about:blank");
});

test("a late success cannot overwrite a replacement session on the same site", async () => {
  const ui = account();
  const late = Promise.withResolvers();
  ui.replies.request_device_code = late.promise;
  const first = ui.deviceCodeBtn.click();
  ui.replies.request_device_code = code;
  await ui.deviceCodeBtn.click();
  await ui.pollCodeBtn.click();
  late.resolve({ deviceCode: "old", userCode: "OLD" });
  await first;
  assert.equal(ui.pollCodeBtn.disabled, true);
  await ui.runLocalBtn.click();
  assert.equal(ui.pushBtn.disabled, false);
  const push = Promise.withResolvers();
  ui.replies.push_to_library = push.promise;
  const sending = ui.pushBtn.click();
  ui.cancelBtn.click();
  push.resolve({});
  await sending;
  assert.equal(ui.pushBtn.disabled, true);
  assert.match(ui.deviceStatus.textContent, /Disconnected/);
});
