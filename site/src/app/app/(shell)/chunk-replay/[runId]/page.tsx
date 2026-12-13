import { DesktopRun } from "@/components/ui/DesktopRun";
import { ChunkReplayInteractive } from "@/components/ui/ChunkReplayInteractive";
import { findRecording, loadRecordings } from "@/server/runs/data";

export default async function ChunkReplayDetailPage({
  params,
}: {
  params: Promise<{ runId: string }>;
}) {
  const { runId } = await params;
  const rec = findRecording(runId);
  if (!rec) {
    return <DesktopRun runId={runId} feature="chunk-replay" />;
  }
  const recordings = loadRecordings();
  return <ChunkReplayInteractive recordings={recordings} initialRecordingId={rec.id} />;
}
