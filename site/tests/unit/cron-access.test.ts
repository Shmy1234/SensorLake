import { afterEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/cron/reset-guest/route";

const reset = vi.hoisted(() => vi.fn());
vi.mock("@/server/auth", () => ({ resetGuestWorkspace: reset }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it("rejects missing and incorrect credentials before resetting", async () => {
  const url = "https://example.org";
  vi.stubEnv("BETTER_AUTH_URL", url);
  vi.stubEnv("CRON_SECRET", "");
  expect((await GET(new Request(url))).status).toBe(401);
  vi.stubEnv("CRON_SECRET", "test-only");
  expect((await GET(new Request(url, { headers: { authorization: "Bearer incorrect" } }))).status).toBe(401);
  expect((await POST(new Request(url, { method: "POST", headers: { origin: url } }))).ok).toBe(false);
  expect(reset).not.toHaveBeenCalled();
});

it("allows the scheduled GET with a matching credential", async () => {
  vi.stubEnv("CRON_SECRET", "test-only");
  const request = new Request("https://example.org", { headers: { authorization: "Bearer test-only" } });
  expect((await GET(request)).ok).toBe(true);
  expect(reset).toHaveBeenCalledTimes(1);
});
