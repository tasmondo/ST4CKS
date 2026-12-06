"use client";
import { useCollection } from "@/stores/collection";
import { isTrackSaved, releaseStatus } from "@/features/collections/logic";
import type { ReleaseView, TrackView } from "@/types/view";
import { Icon } from "@/components/shell/Icon";

export function SaveTrackButton({ release, track, size = "sm" }: { release: ReleaseView; track: TrackView; size?: "sm" | "xs" }) {
  const data = useCollection((s) => s.data);
  const mutate = useCollection((s) => s.mutate);
  const saved = isTrackSaved(data, release.id, track.recordingId);
  return (
    <button
      type="button"
      aria-pressed={saved}
      onClick={() => void mutate(saved ? { kind: "remove_track", releaseId: release.id, recordingId: track.recordingId } : { kind: "save_track", release, track })}
      className={`btn btn-ghost ${size === "xs" ? "min-h-[40px] w-10 px-0" : "btn-sm w-11 px-0"} ${saved ? "text-amber" : "text-alloy hover:text-sleeve"}`}
      aria-label={saved ? `Remove ${track.title} from collection` : `Save ${track.title} to collection`}
      data-testid={`save-track-${track.position}`}
    >
      <Icon name="heart" filled={saved} className="h-[18px] w-[18px]" />
    </button>
  );
}

export function SaveReleaseButton({ release }: { release: ReleaseView }) {
  const data = useCollection((s) => s.data);
  const mutate = useCollection((s) => s.mutate);
  const st = releaseStatus(data, release.id, release.tracks.length);
  const whole = !!data.releases[release.id];
  const saving = useCollection((s) => s.pendingWrites > 0);
  const error = useCollection((s) => s.error);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        aria-pressed={whole}
        className={`btn ${whole ? "" : "btn-amber"}`}
        onClick={() => void mutate(whole ? { kind: "remove_release", releaseId: release.id } : { kind: "save_release", release })}
        data-testid="save-release"
      >
        <Icon name={whole ? "check" : "plus"} className="h-4 w-4" />
        {whole ? "Release saved" : "Save release"}
      </button>
      <span className="text-sm text-ink-muted" aria-live="polite" data-testid="release-save-status" data-saving={saving ? "true" : "false"}>
        {saving ? "Saving… " : ""}
        {st.state === "partial" ? `${st.saved} of ${st.total} tracks saved` : st.state === "complete" ? (whole ? `All ${st.total} tracks saved` : `All ${st.total} tracks saved individually`) : "Not in your collection"}
      </span>
      {error && (
        <p role="alert" className="w-full text-sm text-[#e59a85]" data-testid="collection-error">
          {error}
        </p>
      )}
    </div>
  );
}
