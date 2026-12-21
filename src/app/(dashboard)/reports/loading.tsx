import { ListPageSkeleton } from "@/components/ui";

export default function ReportsLoading() {
  return <ListPageSkeleton statsCount={4} cols={5} rows={5} />;
}
