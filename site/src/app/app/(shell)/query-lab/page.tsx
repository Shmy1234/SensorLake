import { QueryLabInteractive } from "@/components/ui/QueryLabInteractive";
import { loadRecordings } from "@/server/runs/data";

export default function QueryLabPage() {
  const recordings = loadRecordings();
  return <QueryLabInteractive recordings={recordings} />;
}
