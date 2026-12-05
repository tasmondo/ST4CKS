import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";
export const metadata = { title: "Offline" };
export default function Offline() {
  return (
    <EmptyState title="You’re offline" body="This page hasn’t been cached yet. Your collection and any crates you’ve opened before are still available.">
      <Link href="/collection" className="btn">
        Open collection
      </Link>
      <Link href="/" className="btn btn-ghost">
        Try this week’s crate
      </Link>
    </EmptyState>
  );
}
