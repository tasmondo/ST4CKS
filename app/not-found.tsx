import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";

export default function NotFound() {
  return (
    <EmptyState title="Nothing in this crate" body="That page, week or record doesn’t exist.">
      <Link className="btn" href="/">
        Back to this week’s crate
      </Link>
    </EmptyState>
  );
}
