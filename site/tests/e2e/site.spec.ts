import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR = path.resolve(process.cwd(), "docs", "screenshots");

async function expectNoSeriousAxeIssues(page: import("@playwright/test").Page): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
}

test.describe("SensorLake end-to-end", () => {
  test("home page renders, passes axe, and captures both themes on desktop and phone", async ({
    page,
  }) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /Decode only the robot data a query needs/i }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /Try the demo/i })).toBeVisible();

    await page.evaluate(() => {
      localStorage.setItem("sensorlake-theme", "dark");
      document.documentElement.dataset.theme = "dark";
    });
    await page.waitForTimeout(250);
    await expectNoSeriousAxeIssues(page);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "home-desktop-dark.png"), fullPage: true });

    await page.evaluate(() => {
      localStorage.setItem("sensorlake-theme", "light");
      document.documentElement.dataset.theme = "light";
    });
    await page.waitForTimeout(250);
    await expectNoSeriousAxeIssues(page);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "home-desktop-light.png"), fullPage: true });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
      localStorage.setItem("sensorlake-theme", "dark");
      document.documentElement.dataset.theme = "dark";
    });
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "home-phone-dark.png"), fullPage: true });

    await page.evaluate(() => {
      localStorage.setItem("sensorlake-theme", "light");
      document.documentElement.dataset.theme = "light";
    });
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "home-phone-light.png"), fullPage: true });
  });

  test("guest demo opens dashboard, library, all feature pages, and AI copilot", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.getByRole("button", { name: /Try the demo/i }).click();
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole("heading", { name: /Welcome back/i })).toBeVisible();
    await expectNoSeriousAxeIssues(page);

    for (const route of [
      "/app/library",
      "/app/recordings",
      "/app/recordings/rec-seed-7-60s",
      "/app/query-lab",
      "/app/chunk-replay",
      "/app/benchmarks",
      "/app/download",
      "/app/ask",
      "/app/settings",
    ]) {
      await page.goto(route);
      await expect(page.locator("h1")).toBeVisible();
      await expectNoSeriousAxeIssues(page);
    }

    await page.goto("/app/ask");
    await page.getByPlaceholder(/Describe a query window/i).fill("Draft a 2.0 s 10 Hz query spec");
    await page.getByRole("main").getByRole("button", { name: /^Ask$/i }).click();
    await expect(page.getByText(/query\.json/i)).toBeVisible();

    const guestWriteStatus = await page.evaluate(async () => {
      const res = await fetch("/api/library", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "create-folder", name: "Should fail" }),
      });
      return res.status;
    });
    expect(guestWriteStatus).toBe(403);
  });

  test("sign-up creates a personal workspace with Getting started folder and editable library", async ({
    page,
  }) => {
    const email = `engineer-${Date.now()}@sensorlake.test`;
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/sign-up");
    await expectNoSeriousAxeIssues(page);

    await page.getByLabel("Name").fill("Test Engineer");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("SensorLake2026!");
    await page.getByRole("button", { name: /Create account/i }).click();

    await expect(page).toHaveURL(/\/app$/);
    await page.goto("/app/library");
    await expect(page.getByRole("link", { name: "Getting started" })).toBeVisible();

    await page.getByLabel("New folder name").fill("Warehouse runs");
    await page.getByRole("button", { name: /Folder/i }).click();
    await expect(page.getByRole("link", { name: "Warehouse runs" })).toBeVisible();

    const deviceFlow = await page.evaluate(async () => {
      const initRes = await fetch("/api/device/code", { method: "POST" });
      const init = (await initRes.json()) as { userCode: string; deviceCode: string };
      const approveRes = await fetch("/api/device/approve", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userCode: init.userCode }),
      });
      const pollRes = await fetch(`/api/device/code?deviceCode=${init.deviceCode}`);
      const poll = (await pollRes.json()) as { status: string; accessToken: string };
      const pushRes = await fetch("/api/device/push", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${poll.accessToken}`,
        },
        body: JSON.stringify({
          name: "Desktop seed 99 (30 s)",
          runId: "desktop-seed-99-30s",
          metadata: {
            seed: 99,
            duration_s: 30,
            query_report: { decoded_chunks: [1], io: { bytes_decompressed: 316000 } },
          },
        }),
      });
      for (const feature of ["query-lab", "chunk-replay", "benchmarks"]) {
        const response = await fetch("/api/device/push", {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${poll.accessToken}` },
          body: JSON.stringify({
            name: `Desktop ${feature}`, feature, runId: "desktop-test",
            kind: feature === "benchmarks" ? "benchmark" : "query",
            metadata: { feature },
          }),
        });
        if (response.status !== 201) throw new Error(`Push failed for ${feature}`);
      }
      return {
        approveOk: approveRes.ok,
        pollStatus: poll.status,
        pushStatus: pushRes.status,
      };
    });
    expect(deviceFlow).toEqual({ approveOk: true, pollStatus: "approved", pushStatus: 201 });

    for (const feature of ["query-lab", "chunk-replay", "benchmarks"]) {
      await page.goto(`/app/${feature}/desktop-test`);
      await expect(page.getByRole("heading", { name: `Desktop ${feature}` })).toBeVisible();
    }
    await page.goto("/app/recordings/desktop-seed-99-30s");
    await expect(page.getByRole("heading", { name: "Desktop seed 99 (30 s)" })).toBeVisible();
  });
});
