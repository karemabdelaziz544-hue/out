import { ListPageSkeleton } from "@/components/ui";

export default function MessagesLoading() {
  return <ListPageSkeleton statsCount={3} cols={6} rows={6} />;
}
