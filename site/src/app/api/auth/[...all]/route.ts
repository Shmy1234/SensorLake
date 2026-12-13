import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/server/auth";
import { ensureDbReady } from "@/server/db";

const handler = toNextJsHandler(auth);

export async function GET(request: Request): Promise<Response> {
  await ensureDbReady();
  return handler.GET(request);
}

export async function POST(request: Request): Promise<Response> {
  await ensureDbReady();
  return handler.POST(request);
}
