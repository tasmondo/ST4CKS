"use client";
import { EmptyState } from "@/components/ui/EmptyState";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <EmptyState title="Something went wrong" body="This page could not be shown. Your collection is safe on this device.">
      <button type="button" className="btn" onClick={reset}>
        Try again
      </button>
    </EmptyState>
  );
}
