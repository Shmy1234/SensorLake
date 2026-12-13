import { ChunkReplayInteractive } from "@/components/ui/ChunkReplayInteractive";
import { loadRecordings } from "@/server/runs/data";

export default function ChunkReplayPage() {
  const recordings = loadRecordings();
  return <ChunkReplayInteractive recordings={recordings} />;
}
