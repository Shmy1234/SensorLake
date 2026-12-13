import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { getSessionContext } from "@/server/auth";
import { getAiUsageToday } from "@/server/ai/copilot";
import { loadRecordings } from "@/server/runs/data";

export default async function AppShellLayout({ children }: { children: ReactNode }) {
  const session = await getSessionContext();
  if (!session) {
    redirect("/sign-in");
  }

  const usage = await getAiUsageToday(session.userId, session.isGuest);
  const recordings = loadRecordings().map((r) => ({ id: r.id, label: r.label }));

  return (
    <AppShell
      user={{ name: session.name, email: session.email, isGuest: session.isGuest }}
      usage={usage}
      recordings={recordings}
      turnstileSiteKey={process.env.TURNSTILE_SITE_KEY ?? ""}
    >
      {children}
    </AppShell>
  );
}
