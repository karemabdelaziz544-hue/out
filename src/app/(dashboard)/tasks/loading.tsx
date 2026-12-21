import { ListPageSkeleton } from "@/components/ui";

export default function TasksLoading() {
  return <ListPageSkeleton statsCount={4} cols={5} rows={6} />;
}
