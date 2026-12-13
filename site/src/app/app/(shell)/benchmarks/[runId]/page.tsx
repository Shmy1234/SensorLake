import { DesktopRun } from "@/components/ui/DesktopRun";
import BenchmarksPage from "../page";

export default async function BenchmarkDetailPage({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  if (runId !== "bench-seed-7-60s") {
    return <DesktopRun runId={runId} feature="benchmarks" />;
  }
  return <BenchmarksPage />;
}
