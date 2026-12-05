"use client";
/** Modal record inspection over the crate. Uses <dialog> for focus trapping / Esc; returns focus on close. */
import { useEffect, useRef } from "react";
import type { ReleaseView } from "@/types/view";
import { Icon } from "@/components/shell/Icon";
import { ReleaseDetails } from "./ReleaseDetails";

export function ReleaseInspector({ release, onClose }: { release: ReleaseView | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (release && !d.open) d.showModal();
    if (!release && d.open) d.close();
  }, [release]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-labelledby="inspector-title"
      className="m-auto max-h-[92dvh] w-[min(1100px,96vw)] overflow-y-auto rounded-2xl border border-[#2f3235] bg-[#151617] p-0 text-sleeve shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm"
      data-testid="inspector"
    >
      {release && (
        <div className="p-4 md:p-6">
          <div className="mb-3 flex items-center justify-between">
            <span id="inspector-title" className="tag text-alloy">
              Inspecting record
            </span>
            <button type="button" className="btn btn-sm btn-ghost" onClick={onClose} aria-label="Close and return to crate" data-testid="inspector-close">
              <Icon name="close" className="h-5 w-5" /> Back to crate
            </button>
          </div>
          <ReleaseDetails release={release} />
        </div>
      )}
    </dialog>
  );
}
