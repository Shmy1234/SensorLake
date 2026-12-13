import { notFound } from "next/navigation";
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
    notFound();
  }
  const recordings = loadRecordings();
  return <ChunkReplayInteractive recordings={recordings} initialRecordingId={rec.id} />;
}
