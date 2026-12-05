import type { ReleaseView } from "@/types/view";
import type { useCrateMotion } from "./useCrateMotion";

export interface CrateRendererProps {
  releases: ReleaseView[];
  activeIndex: number;
  motion: ReturnType<typeof useCrateMotion>;
  onSelect: (i: number) => void;
  onActivate: (i: number) => void;
  reducedMotion: boolean;
}
