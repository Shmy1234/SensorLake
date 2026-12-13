import { DesktopRun } from "@/components/ui/DesktopRun";
import { QueryLabInteractive } from "@/components/ui/QueryLabInteractive";
import { findQueryRun, loadRecordings } from "@/server/runs/data";

export default async function QueryLabDetailPage({
  params,
}: {
  params: Promise<{ runId: string }>;
}) {
  const { runId } = await params;
  const match = findQueryRun(runId);
  if (!match) {
    return <DesktopRun runId={runId} feature="query-lab" />;
  }
  const recordings = loadRecordings();
  return (
    <QueryLabInteractive
      recordings={recordings}
      initialRecordingId={match.recording.id}
      initialPreset={match.query.preset}
    />
  );
}
