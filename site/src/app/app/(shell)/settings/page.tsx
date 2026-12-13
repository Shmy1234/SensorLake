import { SettingsClient } from "@/components/ui/SettingsClient";
import { getSessionContext } from "@/server/auth";
import { getAiUsageToday } from "@/server/ai/copilot";

export default async function SettingsPage() {
  const session = await getSessionContext();
  if (!session) {
    return null;
  }
  const usage = await getAiUsageToday(session.userId, session.isGuest);
  return (
    <SettingsClient
      user={{ name: session.name, email: session.email, isGuest: session.isGuest }}
      usage={usage}
    />
  );
}
