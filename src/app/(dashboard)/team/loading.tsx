import { ListPageSkeleton } from "@/components/ui";

export default function TeamLoading() {
  return <ListPageSkeleton statsCount={0} cols={5} rows={5} />;
}
