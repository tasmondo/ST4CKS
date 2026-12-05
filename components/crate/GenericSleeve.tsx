import type { ReleaseView } from "@/types/view";

/** Original generic die-cut sleeve, used when no permitted artwork exists. */
export function GenericSleeve({ release, className = "" }: { release: Pick<ReleaseView, "artists" | "title" | "label" | "catalogueNumber">; className?: string }) {
  return (
    <div className={`generic-sleeve relative h-full w-full overflow-hidden rounded-[2px] ${className}`} role="img" aria-label={`${release.artists.join(" & ")} – ${release.title} (generic sleeve, artwork unavailable)`}>
      <div className="absolute left-[7%] top-[6%] font-sans text-[clamp(8px,4.5cqw,22px)] font-bold uppercase leading-none tracking-wide text-[#2b2118]/80">
        {release.label?.name ?? "Independent"}
      </div>
      <div className="absolute bottom-[6%] right-[7%] max-w-[70%] text-right font-mono text-[clamp(7px,3cqw,13px)] leading-tight text-[#2b2118]">
        {release.artists.join(" & ")}
        <br />
        {release.title}
      </div>
      <div className="absolute bottom-[6%] left-[7%] font-mono text-[clamp(6px,2.4cqw,11px)] text-[#2b2118]/70">{release.catalogueNumber}</div>
    </div>
  );
}
